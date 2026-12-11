import { useMemo, useState } from 'preact/hooks';
import { byCost, deckValue, mainCount, missingCount, type CardKind, type Deck, type DeckCard, type DeckPool } from '../core/deck';
import { bannedInList, buildFromMeta, deckFromList, metaBanned, playRate, type MetaDeck, type MetaStats } from '../core/meta';
import { formatEur } from '../core/prices';
import { Sheet } from './Sheet';

const DATE = new Intl.DateTimeFormat('de-DE', { day: 'numeric', month: 'short' });
const day = (iso: string) => DATE.format(new Date(`${iso}T12:00:00Z`));
const pct = (x: number) => `${Math.round(x * 100)} %`;
/** Wie im Deck: Einheiten, Zauber, Ausrüstung, jeweils nach Kosten. */
const KIND_ORDER: Partial<Record<CardKind, number>> = { unit: 1, spell: 2, gear: 3 };
const byKind = (a: DeckCard, b: DeckCard) => (KIND_ORDER[a.kind] ?? 9) - (KIND_ORDER[b.kind] ?? 9) || byCost(a, b);
/** So viele Turnierdecks zeigt die Liste zuerst. */
const FIRST_LISTS = 8;

/**
 * Deck aus der Turnier-Meta bauen: zeigt, worauf der Vorschlag beruht, das vorgeschlagene Hauptdeck als
 * kleines Raster (fehlende Karten blass) und übernimmt es auf Wunsch. Legende und Champion bleiben.
 */
export function MetaSheet(props: {
  deck: Deck;
  stats: MetaStats;
  pool: DeckPool;
  owned: Map<string, number>;
  priceOf(card: DeckCard): number | undefined;
  onApply(deck: Deck): void;
  onClose(): void;
}) {
  const { deck, stats, pool, owned, priceOf, onApply, onClose } = props;
  const [preferOwned, setPreferOwned] = useState(false);
  const [allLists, setAllLists] = useState(false);
  const [openList, setOpenList] = useState<string | null>(null);
  const built = useMemo(() => buildFromMeta(deck, stats, pool, { owned, preferOwned }), [deck, stats, pool, owned, preferOwned]);
  const missing = missingCount(built, owned);
  const value = deckValue(built, pool, priceOf);
  const replaces = mainCount(deck) > 1 || Object.keys(deck.runes).length > 0 || deck.battlefields.length > 0;

  // Sortiert wie im Deck
  const cards = Object.entries(built.cards)
    .map(([id, n]) => ({ card: pool.cards.get(id)!, n }))
    .filter((e) => e.card)
    .sort((a, b) => byKind(a.card, b.card));
  const core = cards.filter((e) => playRate(stats, e.card.id) >= 0.75).length;
  const champion = pool.cards.get(built.champion);
  // Turnierlisten können älter sein als die Banlist: Was gesperrt ist, lässt der Vorschlag weg
  const banned = useMemo(() => metaBanned(stats, pool), [stats, pool]);

  return (
    <Sheet class="meta-sheet" label="Deck aus der Meta" onClose={onClose}>
      <h2>
        {sparkIcon}
        Deck aus der Meta
      </h2>
      <p class="muted">
        Aus {stats.decks} {stats.decks === 1 ? 'Turnierliste' : 'Turnierlisten'} mit {stats.legend.championOf ?? stats.legend.name}
        {stats.events > 1 ? ` von ${stats.events} Turnieren` : ''}
        {stats.oldest && stats.newest ? ` (${stats.oldest === stats.newest ? day(stats.newest) : `${day(stats.oldest)} bis ${day(stats.newest)}`})` : ''}
        {stats.community > 0 && ` + ${stats.community} Community-Decks`}
      </p>
      {stats.best && (
        <p class="meta-best">
          {trophyIcon}
          <span>
            Bestes Ergebnis: <strong>{stats.best.place}. Platz</strong> bei {stats.best.event}
          </span>
        </p>
      )}

      {banned.length > 0 && (
        <p class="meta-ban">
          {banIcon}
          <span>
            {names(banned)} {banned.length === 1 ? 'steht' : 'stehen'} auf der Banlist.
          </span>
        </p>
      )}

      <div class="meta-sum">
        <span>
          <strong>{mainCount(built)}</strong>
          <small>Karten</small>
        </span>
        <span>
          <strong>{core}</strong>
          <small>Kernkarten</small>
        </span>
        <span class={missing ? 'warn' : 'ok'}>
          <strong>{missing}</strong>
          <small>fehlen dir</small>
        </span>
        {value !== undefined && (
          <span>
            <strong>{formatEur(value)}</strong>
            <small>Wert</small>
          </span>
        )}
      </div>

      <div class="meta-grid" aria-label="Vorgeschlagenes Hauptdeck">
        {champion && <MetaTile card={champion} n={1} have={owned.get(champion.id) ?? 0} rate={playRate(stats, champion.id)} champ />}
        {cards.map(({ card, n }) => (
          <MetaTile card={card} n={n} have={Math.max(0, (owned.get(card.id) ?? 0) - (card.id === built.champion ? 1 : 0))} rate={playRate(stats, card.id)} />
        ))}
      </div>

      <label class="check">
        <input type="checkbox" checked={preferOwned} onChange={(e) => setPreferOwned(e.currentTarget.checked)} />
        Karten aus meiner Sammlung bevorzugen
      </label>

      <button
        class="primary"
        onClick={() => {
          onApply(built);
          onClose();
        }}
      >
        {replaces ? 'Deck ersetzen' : 'Deck übernehmen'}
      </button>

      {stats.lists.length > 0 && (
        <>
          <h3 class="meta-lists-head">Turnierdecks</h3>
          <ul class="meta-lists">
            {stats.lists.slice(0, allLists ? undefined : FIRST_LISTS).map((list) => (
              <ListRow
                key={list.id}
                list={list}
                champion={championOf(list, stats, pool)}
                banned={bannedInList(list, pool)}
                pool={pool}
                open={openList === list.id}
                onToggle={() => setOpenList(openList === list.id ? null : list.id)}
                onApply={() => {
                  onApply(deckFromList(deck, list, stats.legend, pool));
                  onClose();
                }}
              />
            ))}
          </ul>
          {!allLists && stats.lists.length > FIRST_LISTS && (
            <button class="link meta-more" onClick={() => setAllLists(true)}>
              Alle {stats.lists.length} Turnierdecks zeigen
            </button>
          )}
        </>
      )}
    </Sheet>
  );
}

/** Champion-Einheit der Legende, die die Liste spielt (für die Zeile). */
function championOf(list: MetaDeck, stats: MetaStats, pool: DeckPool): DeckCard | undefined {
  let best: { card: DeckCard; n: number } | undefined;
  for (const [printingId, n] of Object.entries(list.cards)) {
    const card = pool.cardOf(printingId);
    if (card?.champion && card.championOf === stats.legend.championOf && (!best || n > best.n)) best = { card, n };
  }
  return best?.card;
}

function ListRow(props: {
  list: MetaDeck;
  champion?: DeckCard;
  banned: DeckCard[];
  pool: DeckPool;
  open: boolean;
  onToggle(): void;
  onApply(): void;
}) {
  const { list, champion, banned, pool, open, onToggle, onApply } = props;
  return (
    <li class={`meta-list${open ? ' open' : ''}`}>
      <div class="meta-list-row">
        <button class="meta-list-toggle" aria-expanded={open} onClick={onToggle}>
          <b class={`meta-place${list.place === 1 ? ' first' : list.place && list.place <= 8 ? ' top' : ''}`}>{list.place ? `${list.place}.` : '–'}</b>
          <span>
            <strong>{list.event}</strong>
            <small>
              {day(list.date)}
              {champion ? ` · ${champion.title ?? champion.name}` : ''}
            </small>
            {banned.length > 0 && (
              <small class="banned" title={`Gesperrt: ${names(banned)}. Beim Übernehmen bleiben ihre Plätze leer.`}>
                {banned.length === 1 ? `${label(banned[0])} gesperrt` : `${banned.length} gesperrte Karten`}
              </small>
            )}
          </span>
          <svg class="meta-chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <button
          class="small"
          onClick={onApply}
          aria-label={`Deck vom ${list.place ? `${list.place}. Platz ` : ''}${list.event} übernehmen${banned.length ? `, ohne gesperrte Karten: ${names(banned)}` : ''}`}
        >
          Übernehmen
        </button>
      </div>
      {open && <ListCards list={list} pool={pool} />}
    </li>
  );
}

/** Komplette Turnierliste: Legende und Champion, Hauptdeck, Runen, Battlefields, Side Deck. */
export function ListCards({ list, pool }: { list: MetaDeck; pool: DeckPool }) {
  const group = (board: Record<string, number>) => {
    const out = new Map<string, { card: DeckCard; n: number }>();
    for (const [printingId, n] of Object.entries(board)) {
      const card = pool.cardOf(printingId);
      if (!card || !(n > 0)) continue;
      const e = out.get(card.id) ?? { card, n: 0 };
      e.n += n;
      out.set(card.id, e);
    }
    return [...out.values()];
  };
  const all = group(list.cards);
  const legend = all.filter((e) => e.card.kind === 'legend');
  const champion = all
    .filter((e) => e.card.champion && legend.some((l) => l.card.championOf === e.card.championOf))
    .sort((a, b) => b.n - a.n)[0];
  const main = all.filter((e) => e.card.kind !== 'legend' && e.card.kind !== 'rune' && e.card.kind !== 'battlefield').sort((a, b) => byKind(a.card, b.card));
  const runes = all.filter((e) => e.card.kind === 'rune').sort((a, b) => b.n - a.n || a.card.id.localeCompare(b.card.id));
  const fields = all.filter((e) => e.card.kind === 'battlefield');
  const side = group(list.side ?? {}).sort((a, b) => byKind(a.card, b.card));
  const count = (cards: { n: number }[]) => cards.reduce((s, e) => s + e.n, 0);
  const tile = ({ card, n }: { card: DeckCard; n: number }, champ = false) => (
    <MetaTile key={card.id} card={card} n={n} have={n} champ={champ} banned={!!card.banned} />
  );
  return (
    <div class="meta-list-cards">
      <div class="meta-grid">
        {legend.map((e) => tile(e, true))}
        {main.map((e) => tile(e, e === champion))}
      </div>
      {runes.length > 0 && (
        <>
          <h4>
            Runen <small>{count(runes)}</small>
          </h4>
          <div class="meta-grid">{runes.map((e) => tile(e))}</div>
        </>
      )}
      {fields.length > 0 && (
        <>
          <h4>Battlefields</h4>
          <div class="meta-grid wide">{fields.map((e) => tile(e))}</div>
        </>
      )}
      {side.length > 0 && (
        <>
          <h4>
            Side Deck <small>{count(side)}</small>
          </h4>
          <div class="meta-grid">{side.map((e) => tile(e))}</div>
        </>
      )}
    </div>
  );
}

function MetaTile({ card, n, have, rate, champ, banned }: { card: DeckCard; n: number; have: number; rate?: number; champ?: boolean; banned?: boolean }) {
  const lacking = Math.max(0, n - have);
  return (
    <span
      class={`meta-tile${lacking === n ? ' lacking' : ''}${champ ? ' champ' : ''}${banned ? ' banned' : ''}${card.kind === 'battlefield' ? ' field' : ''}`}
      title={`${card.id}: ${n}×${rate !== undefined ? `, in ${pct(rate)} der Listen` : ''}${banned ? ', gesperrt' : ''}${lacking ? `, ${lacking} fehlen dir` : ''}`}
    >
      <img src={card.printing.thumbUrl ?? card.printing.imageUrl} alt={card.id} loading="lazy" />
      <b class="meta-n">{n}×</b>
      {rate !== undefined && <small class="meta-rate">{pct(rate)}</small>}
      {banned && <i class="meta-banned">{banIcon}</i>}
      {lacking > 0 && lacking < n && <i class="meta-lack">−{lacking}</i>}
    </span>
  );
}

const label = (c: DeckCard) => (c.kind === 'legend' ? c.championOf ?? c.name : c.id);
/** „Riven, Broken Blade, Star Spring und Baited Hook“ */
function names(cards: DeckCard[]): string {
  const list = cards.map(label);
  return list.length > 1 ? `${list.slice(0, -1).join(', ')} und ${list.at(-1)}` : list[0] ?? '';
}

const banIcon = (
  <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
    <circle cx="12" cy="12" r="8.5" fill="none" stroke="currentColor" stroke-width="2.4" />
    <path d="M6 18 18 6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" />
  </svg>
);

export const sparkIcon = (
  <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
    <path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM18.5 15.5l.8 2.2 2.2.8-2.2.8-.8 2.2-.8-2.2-2.2-.8 2.2-.8z" fill="currentColor" />
  </svg>
);

const trophyIcon = (
  <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
  </svg>
);
