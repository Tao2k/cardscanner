import type { DeckCard, DeckPool } from './deck';
import type { MetaDeck, MetaFile } from './meta';

/**
 * Kartenstatistik über alle Turnierlisten: wie oft eine Karte gespielt wird und wie die Listen mit ihr
 * abschneiden. Echte Winrates (Spiele gewonnen/verloren) liefert die Quelle nicht, nur die Platzierung im
 * Turnier; deshalb vergleicht die Statistik Platzierungen. Sie nimmt nur Listen aus den Top 8: Wie groß ein Turnier
 * war, weiß die Quelle nicht, ein 40. Platz sagt also wenig; unter den Top 8 heißt ein besserer Platz dagegen,
 * dass die Liste im Turnier weiter gekommen ist.
 *
 * Damit eine Karte nicht nur deshalb gut aussieht, weil ihre Legende stark ist, vergleicht „ohne“ mit Listen
 * derselben Legenden, die die Karte nicht spielen (gewichtet nach den Listen mit der Karte).
 */
export interface CardMeta {
  card: DeckCard;
  /** Listen mit der Karte (Haupt- oder Side Deck zählt nicht, nur Hauptdeck inkl. Champion). */
  lists: number;
  /** Anteil an allen Listen der Auswahl. */
  rate: number;
  /** Mittlere Anzahl Kopien in den Listen, die sie spielen. */
  copies: number;
  /** Turniersiege mit der Karte. */
  wins: number;
  /** Durchschnittliche Platzierung (1–8) der Listen mit der Karte. */
  place?: number;
  /** Dasselbe für Listen derselben Legenden ohne die Karte. */
  placeWithout?: number;
  /** Plätze besser (positiv) oder schlechter (negativ) als ohne die Karte; nur bei genug Listen auf beiden Seiten. */
  gain?: number;
  /** Legenden, die die Karte spielen: Legende → Anteil ihrer Listen mit der Karte. */
  legends: { legend: DeckCard; rate: number; lists: number }[];
}

export interface CardMetaResult {
  /** Turnierlisten der Auswahl. */
  lists: number;
  events: number;
  cards: CardMeta[];
}

export interface CardMetaOptions {
  /** Nur Listen dieser Legende (Karten-ID). */
  legend?: string;
  /** Nur Listen der letzten n Tage (ab der neuesten Liste gezählt). */
  days?: number;
  /** Erst ab so vielen Listen mit und ohne die Karte gibt es einen Vergleich. */
  minLists?: number;
}

/** Unter so vielen Listen ist ein Vergleich der Platzierung Zufall. */
export const MIN_LISTS = 10;
/** Nur Listen bis zu diesem Platz zählen (siehe oben). */
export const TOP_PLACE = 8;

interface Row {
  deck: MetaDeck;
  legend: string;
  /** Platzierung 1–8. */
  lp: number;
  counts: Map<string, number>;
}

/** Top-8-Turnierlisten (ohne Community-Decks) als Karten des Deckbaus. */
function rows(meta: MetaFile, pool: DeckPool): Row[] {
  const out: Row[] = [];
  for (const deck of meta.decks) {
    if (deck.community || !deck.place || deck.place < 1 || deck.place > TOP_PLACE) continue;
    const counts = new Map<string, number>();
    let legend: string | undefined;
    for (const [printingId, n] of Object.entries(deck.cards)) {
      const card = pool.cardOf(printingId);
      if (!card || !(n > 0)) continue;
      if (card.kind === 'legend') legend = card.id;
      else if (card.kind !== 'rune') counts.set(card.id, (counts.get(card.id) ?? 0) + n);
    }
    if (!legend) continue;
    out.push({ deck, legend, lp: deck.place, counts });
  }
  return out;
}

const DAY = 864e5;

export function cardMeta(meta: MetaFile | null, pool: DeckPool, options: CardMetaOptions = {}): CardMetaResult {
  if (!meta) return { lists: 0, events: 0, cards: [] };
  const min = options.minLists ?? MIN_LISTS;
  let all = rows(meta, pool);
  if (options.legend) all = all.filter((r) => r.legend === options.legend);
  if (options.days) {
    const newest = Math.max(...all.map((r) => Date.parse(r.deck.date)));
    all = all.filter((r) => newest - Date.parse(r.deck.date) <= options.days! * DAY);
  }

  // Je Legende: Listen und Summe der Plätze, um „ohne die Karte“ abzuziehen
  const byLegend = new Map<string, { n: number; placed: number; sum: number }>();
  for (const r of all) {
    const l = byLegend.get(r.legend) ?? { n: 0, placed: 0, sum: 0 };
    l.n++;
    l.placed++;
    l.sum += r.lp;
    byLegend.set(r.legend, l);
  }

  interface Acc {
    lists: number;
    copies: number;
    wins: number;
    placed: number;
    sum: number;
    /** Je Legende: Listen, platzierte Listen, Summe der Plätze mit der Karte. */
    legends: Map<string, { n: number; placed: number; sum: number }>;
  }
  const acc = new Map<string, Acc>();
  for (const r of all) {
    for (const [id, n] of r.counts) {
      const a = acc.get(id) ?? { lists: 0, copies: 0, wins: 0, placed: 0, sum: 0, legends: new Map() };
      a.lists++;
      a.copies += n;
      if (r.deck.place === 1) a.wins++;
      const l = a.legends.get(r.legend) ?? { n: 0, placed: 0, sum: 0 };
      l.n++;
      a.placed++;
      a.sum += r.lp;
      l.placed++;
      l.sum += r.lp;
      a.legends.set(r.legend, l);
      acc.set(id, a);
    }
  }

  const cards: CardMeta[] = [];
  for (const [id, a] of acc) {
    const card = pool.cards.get(id);
    if (!card) continue;
    const place = a.placed ? a.sum / a.placed : undefined;
    // „Ohne“: je Legende der Mittelwert der Listen ohne die Karte, gewichtet mit den platzierten Listen mit ihr
    let withoutLists = 0;
    let weight = 0;
    let sum = 0;
    for (const [legend, l] of a.legends) {
      const total = byLegend.get(legend)!;
      const placed = total.placed - l.placed;
      if (!placed || !l.placed) continue;
      withoutLists += placed;
      weight += l.placed;
      sum += l.placed * ((total.sum - l.sum) / placed);
    }
    const placeWithout = weight ? sum / weight : undefined;
    const enough = a.placed >= min && withoutLists >= min && place !== undefined && placeWithout !== undefined;
    cards.push({
      card,
      lists: a.lists,
      rate: a.lists / all.length,
      copies: a.copies / a.lists,
      wins: a.wins,
      ...(place !== undefined ? { place } : {}),
      ...(placeWithout !== undefined ? { placeWithout } : {}),
      ...(enough ? { gain: placeWithout! - place! } : {}),
      legends: [...a.legends]
        .map(([legend, l]) => ({ legend: pool.cards.get(legend)!, rate: l.n / byLegend.get(legend)!.n, lists: l.n }))
        .filter((l) => l.legend)
        .sort((x, y) => y.lists - x.lists || y.rate - x.rate),
    });
  }
  cards.sort(byRate);
  return { lists: all.length, events: new Set(all.map((r) => r.deck.event)).size, cards };
}

/** Meistgespielte zuerst. */
export function byRate(a: CardMeta, b: CardMeta): number {
  return b.lists - a.lists || b.copies - a.copies || a.card.id.localeCompare(b.card.id);
}

/** Größter Vorsprung bei der Platzierung zuerst; Karten ohne Vergleich ans Ende. */
export function byGain(a: CardMeta, b: CardMeta): number {
  return (b.gain ?? -Infinity) - (a.gain ?? -Infinity) || byRate(a, b);
}

/** Legenden mit Turnierlisten, meistgespielte zuerst. */
export function metaLegends(meta: MetaFile | null, pool: DeckPool): { legend: DeckCard; lists: number }[] {
  if (!meta) return [];
  const counts = new Map<string, number>();
  for (const r of rows(meta, pool)) counts.set(r.legend, (counts.get(r.legend) ?? 0) + 1);
  return [...counts]
    .map(([id, lists]) => ({ legend: pool.cards.get(id)!, lists }))
    .filter((l) => l.legend)
    .sort((a, b) => b.lists - a.lists || a.legend.id.localeCompare(b.legend.id));
}
