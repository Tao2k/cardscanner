import { describe, expect, it } from 'vitest';
import { deckPool } from '../src/core/deck';
import type { MetaDeck, MetaFile } from '../src/core/meta';
import { byGain, cardMeta, metaLegends } from '../src/core/metaCards';
import type { CardSet, Printing } from '../src/core/types';

const SETS: CardSet[] = [{ setId: 'OGN', code: 'OGN', name: 'Origins', releaseDate: '2025-10-31' }];
const card = (id: string, name: string, type: string, domains: string[], tags: string[] = []): Printing => ({
  printingId: id,
  cardName: name,
  setCode: 'OGN',
  collectorNumber: id,
  variant: 'normal',
  type,
  imageUrl: `https://cdn.test/${id}.png`,
  attributes: { domains, supertypes: [], tags, subtitle: null, energy: 2 },
});
const pool = deckPool(
  'riftbound',
  [
    card('lj', 'Loose Cannon', 'Legend', ['Fury', 'Chaos'], ['Jinx']),
    card('la', 'Nine-Tailed Fox', 'Legend', ['Calm', 'Mind'], ['Ahri']),
    card('good', 'Good Card', 'Spell', ['Fury']),
    card('meh', 'Meh Card', 'Spell', ['Fury']),
    card('calm', 'Calm Card', 'Spell', ['Calm']),
    card('rune', 'Fury Rune', 'Rune', ['Fury']),
  ],
  SETS,
);

let n = 0;
const list = (legend: string, place: number | undefined, cards: Record<string, number>, extra: Partial<MetaDeck> = {}): MetaDeck => ({
  id: `d${++n}`,
  event: `E${n % 5}`,
  date: '2026-12-01',
  cards: { [legend]: 1, rune: 6, ...cards },
  ...(place ? { place } : {}),
  ...extra,
});

// Jinx: Listen mit „Good Card“ landen auf 1–2, ohne auf 7–8; „Meh Card“ spielen alle
const decks: MetaDeck[] = [
  ...Array.from({ length: 10 }, (_, i) => list('lj', 1 + (i % 2), { good: 3, meh: 2 })),
  ...Array.from({ length: 10 }, (_, i) => list('lj', 7 + (i % 2), { meh: 2 })),
  // Ahri ist ohnehin stark (Platz 1), soll Jinx-Karten aber nicht verzerren
  ...Array.from({ length: 5 }, () => list('la', 1, { calm: 3 })),
  // zählt nicht: außerhalb der Top 8, ohne Platz, Community, zu alt
  list('lj', 20, { meh: 3 }),
  list('lj', undefined, { meh: 3 }),
  list('lj', 1, { meh: 3 }, { community: true }),
  list('lj', 1, { calm: 3 }, { date: '2026-06-01' }),
];
const meta: MetaFile = { gameId: 'riftbound', source: 'test', sourceUrl: '', builtAt: '', maxPlace: 8, decks };

describe('Kartenstatistik der Turnierlisten', () => {
  it('zählt Spielrate, Kopien und Siege nur aus Top-8-Listen', () => {
    const r = cardMeta(meta, pool, { days: 30 });
    expect(r.lists).toBe(25);
    const meh = r.cards.find((c) => c.card.id === 'Meh Card')!;
    expect(meh.lists).toBe(20);
    expect(meh.rate).toBeCloseTo(20 / 25);
    expect(meh.copies).toBe(2);
    expect(meh.wins).toBe(5);
    // Runen und Legenden sind keine Karten der Statistik
    expect(r.cards.map((c) => c.card.id)).not.toContain('Fury Rune');
    expect(r.cards[0].card.id).toBe('Meh Card');
  });

  it('vergleicht die Platzierung mit Listen derselben Legende ohne die Karte', () => {
    const r = cardMeta(meta, pool, { days: 30 });
    const good = r.cards.find((c) => c.card.id === 'Good Card')!;
    expect(good.place).toBeCloseTo(1.5);
    expect(good.placeWithout).toBeCloseTo(7.5);
    expect(good.gain).toBeCloseTo(6);
    // Alle Jinx-Listen spielen „Meh Card“: kein Vergleich möglich
    expect(r.cards.find((c) => c.card.id === 'Meh Card')!.gain).toBeUndefined();
    expect([...r.cards].sort(byGain)[0].card.id).toBe('Good Card');
  });

  it('filtert nach Legende und Zeitraum', () => {
    const jinx = cardMeta(meta, pool, { legend: 'Loose Cannon', days: 30 });
    expect(jinx.lists).toBe(20);
    expect(jinx.cards.find((c) => c.card.id === 'Calm Card')).toBeUndefined();
    // Ohne Zeitraum zählt die alte Liste mit
    expect(cardMeta(meta, pool).lists).toBe(26);
    expect(metaLegends(meta, pool).map((l) => [l.legend.id, l.lists])).toEqual([
      ['Loose Cannon', 21],
      ['Nine-Tailed Fox', 5],
    ]);
  });

  it('kommt ohne Daten aus', () => {
    expect(cardMeta(null, pool)).toEqual({ lists: 0, events: 0, cards: [] });
  });
});
