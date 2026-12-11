import { useEffect, useMemo, useState } from 'preact/hooks';
import { bannedNames, BUILTIN_BANLISTS, loadBanlist, newerBanlist, type BanlistFile } from '../core/banlist';
import { DECK_GAMES, deckPool, type DeckCard } from '../core/deck';
import { loadMeta, type MetaFile } from '../core/meta';
import { byGain, byRate, cardMeta, metaLegends, type CardMeta } from '../core/metaCards';
import type { Catalogs } from './App';
import { Sheet } from './Sheet';

interface Props {
  catalogs: Catalogs;
  gameId: string;
}

type Sort = 'rate' | 'gain';

const PERIODS: { days: number | null; label: string }[] = [
  { days: 30, label: '1 M' },
  { days: 90, label: '3 M' },
  { days: null, label: 'Alle' },
];
/** So viele Karten zeigt die Liste zuerst. */
const FIRST = 40;
/** So viele meistgespielte Karten kommen ins Streudiagramm. */
const PLOT = 40;

const PCT = new Intl.NumberFormat('de-DE', { style: 'percent', maximumFractionDigits: 0 });
const ONE = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const SIGNED = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 1, maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const legendTitle = (c: DeckCard) => c.championOf ?? c.name;
const trend = (gain?: number) => (gain === undefined ? 'none' : gain >= 0.25 ? 'up' : gain <= -0.25 ? 'down' : 'flat');

/**
 * Tab „Meta“: welche Karten in Turnierdecks (Top 8) am häufigsten stecken und wie die Listen mit ihnen
 * abschneiden. Die Quelle kennt nur Platzierungen, keine Winrates; „Platz“ ist der Ersatz dafür.
 */
export function MetaView({ catalogs, gameId }: Props) {
  const [banlist, setBanlist] = useState<BanlistFile | null>(BUILTIN_BANLISTS[gameId] ?? null);
  const [meta, setMeta] = useState<MetaFile | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    setMeta(undefined);
    loadBanlist(import.meta.env.BASE_URL, gameId).then((b) => alive && b && setBanlist(newerBanlist(b, BUILTIN_BANLISTS[gameId])));
    loadMeta(import.meta.env.BASE_URL, gameId).then((m) => alive && setMeta(m));
    return () => {
      alive = false;
    };
  }, [gameId]);
  const bans = useMemo(() => bannedNames(banlist), [banlist]);
  const pool = useMemo(
    () => (DECK_GAMES.includes(gameId) ? deckPool(gameId, catalogs.ordered.get(gameId) ?? [], catalogs.sets.get(gameId) ?? [], bans) : null),
    [catalogs, gameId, bans],
  );

  const [legend, setLegend] = useState<string | null>(null);
  const [days, setDays] = useState<number | null>(90);
  const [sort, setSort] = useState<Sort>('rate');
  const [all, setAll] = useState(false);
  const [picking, setPicking] = useState(false);
  const [shown, setShown] = useState<CardMeta | null>(null);

  const legends = useMemo(() => (pool ? metaLegends(meta ?? null, pool) : []), [meta, pool]);
  const result = useMemo(() => (pool ? cardMeta(meta ?? null, pool, { legend: legend ?? undefined, days: days ?? undefined }) : null), [meta, pool, legend, days]);
  const cards = useMemo(() => (result ? [...result.cards].sort(sort === 'gain' ? byGain : byRate) : []), [result, sort]);
  const chosen = legend ? legends.find((l) => l.legend.id === legend)?.legend : undefined;

  if (meta === undefined && pool) {
    return (
      <section class="meta">
        <header>
          <h1>Meta</h1>
        </header>
        <p class="loading" role="status">
          <span class="spinner" />
        </p>
      </section>
    );
  }
  if (!pool || !result || !legends.length) {
    return (
      <section class="meta">
        <header>
          <h1>Meta</h1>
        </header>
        <div class="empty-state">
          {trophyIcon}
          <strong>Keine Turnierdaten</strong>
        </div>
      </section>
    );
  }

  const max = Math.max(...cards.map((c) => c.rate), 0.01);
  return (
    <section class="meta">
      <header>
        <h1>Meta</h1>
      </header>

      <div class="value-card meta-head">
        <button class="meta-legend" onClick={() => setPicking(true)} aria-haspopup="dialog" aria-label={`Legende: ${chosen ? legendTitle(chosen) : 'Alle Legenden'}`}>
          {chosen ? <img src={chosen.printing.thumbUrl ?? chosen.printing.imageUrl} alt="" /> : <span class="meta-legend-all">{trophyIcon}</span>}
          <span>
            <strong>{chosen ? legendTitle(chosen) : 'Alle Legenden'}</strong>
            <small class="muted">
              {result.lists} {result.lists === 1 ? 'Liste' : 'Listen'} · {result.events} {result.events === 1 ? 'Turnier' : 'Turniere'}
            </small>
          </span>
          <svg class="meta-chevron" viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M6 9l6 6 6-6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
        <Scatter cards={result.cards.slice(0, PLOT)} onPick={setShown} />
        <div class="segmented" role="radiogroup" aria-label="Zeitraum">
          {PERIODS.map((p) => (
            <button role="radio" aria-checked={days === p.days} class={days === p.days ? 'active' : ''} onClick={() => setDays(p.days)}>
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div class="segmented icons meta-sort" role="radiogroup" aria-label="Sortieren">
        <button role="radio" aria-checked={sort === 'rate'} aria-label="Meistgespielt" title="Meistgespielt" class={sort === 'rate' ? 'active' : ''} onClick={() => setSort('rate')}>
          {flameIcon}
        </button>
        <button role="radio" aria-checked={sort === 'gain'} aria-label="Beste Platzierung" title="Beste Platzierung" class={sort === 'gain' ? 'active' : ''} onClick={() => setSort('gain')}>
          {trophyIcon}
        </button>
      </div>

      {cards.length === 0 ? (
        <div class="empty-state">
          {trophyIcon}
          <strong>Keine Listen in diesem Zeitraum</strong>
        </div>
      ) : (
        <ol class="meta-cards">
          {cards.slice(0, all ? undefined : FIRST).map((c, i) => (
            <li key={c.card.id}>
              <button class="meta-card" onClick={() => setShown(c)}>
                <span class="meta-rank">{i + 1}</span>
                <img class={c.card.kind === 'battlefield' ? 'field' : ''} src={c.card.printing.thumbUrl ?? c.card.printing.imageUrl} alt="" loading="lazy" />
                <span class="meta-card-name">
                  <strong>{c.card.id}</strong>
                  <span class="meta-bar" aria-hidden="true">
                    <i style={{ width: `${(c.rate / max) * 100}%` }} />
                  </span>
                  <small>
                    {PCT.format(c.rate)} · Ø {ONE.format(c.copies)}×{c.place !== undefined ? ` · Platz ${ONE.format(c.place)}` : ''}
                  </small>
                </span>
                <Gain gain={c.gain} />
              </button>
            </li>
          ))}
        </ol>
      )}
      {!all && cards.length > FIRST && (
        <button class="link meta-more" onClick={() => setAll(true)}>
          Alle {cards.length} Karten zeigen
        </button>
      )}

      {picking && (
        <Sheet class="meta-legends" label="Legende wählen" onClose={() => setPicking(false)}>
          <h2>Legende</h2>
          <ul>
            <li>
              <button class={legend === null ? 'active' : ''} onClick={() => (setLegend(null), setAll(false), setPicking(false))}>
                <span class="meta-legend-all">{trophyIcon}</span>
                <strong>Alle Legenden</strong>
              </button>
            </li>
            {legends.map(({ legend: l, lists }) => (
              <li key={l.id}>
                <button class={legend === l.id ? 'active' : ''} onClick={() => (setLegend(l.id), setAll(false), setPicking(false))}>
                  <img src={l.printing.thumbUrl ?? l.printing.imageUrl} alt="" loading="lazy" />
                  <strong>{legendTitle(l)}</strong>
                  <small class="muted">{lists}</small>
                </button>
              </li>
            ))}
          </ul>
        </Sheet>
      )}
      {shown && <CardSheet stat={shown} legend={chosen} onClose={() => setShown(null)} />}
    </section>
  );
}

function Gain({ gain }: { gain?: number }) {
  const t = trend(gain);
  if (gain === undefined)
    return (
      <span class="meta-gain none" aria-label="Zu wenige Listen für einen Vergleich">
        –
      </span>
    );
  return (
    <span class={`meta-gain ${t}`} aria-label={`${ONE.format(Math.abs(gain))} Plätze ${gain >= 0 ? 'besser' : 'schlechter'} als ohne die Karte`}>
      {t === 'up' ? '▲' : t === 'down' ? '▼' : ''} {SIGNED.format(gain)}
    </span>
  );
}

/** Spielrate (rechts = häufiger) gegen Platzierung (oben = besser als ohne die Karte). */
function Scatter({ cards, onPick }: { cards: CardMeta[]; onPick(c: CardMeta): void }) {
  const dots = cards.filter((c) => c.gain !== undefined);
  if (dots.length < 3) return null;
  const W = 320;
  const H = 150;
  const PAD = 10;
  const maxRate = Math.max(...dots.map((c) => c.rate));
  const minRate = Math.min(...dots.map((c) => c.rate));
  const range = Math.max(1, ...dots.map((c) => Math.abs(c.gain!)));
  const x = (r: number) => PAD + ((r - minRate) / (maxRate - minRate || 1)) * (W - 2 * PAD);
  const y = (g: number) => H / 2 - (g / range) * (H / 2 - PAD);
  return (
    <div class="meta-scatter">
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Spielrate und Platzierung der meistgespielten Karten">
        <rect class="meta-zone" x={W / 2} y={0} width={W / 2} height={H / 2} rx="8" />
        <line x1={0} x2={W} y1={H / 2} y2={H / 2} class="meta-axis" />
        {dots.map((c) => (
          <circle
            key={c.card.id}
            cx={x(c.rate)}
            cy={y(c.gain!)}
            r={4 + 3 * Math.sqrt(c.rate / maxRate)}
            class={`meta-dot ${trend(c.gain)}`}
            tabIndex={0}
            role="button"
            aria-label={c.card.id}
            onClick={() => onPick(c)}
            onKeyDown={(e) => (e.key === 'Enter' || e.key === ' ') && onPick(c)}
          >
            <title>{c.card.id}</title>
          </circle>
        ))}
      </svg>
      <span class="meta-axis-y" aria-hidden="true">
        Platz ↑
      </span>
      <span class="meta-axis-x" aria-hidden="true">
        Spielrate →
      </span>
    </div>
  );
}

function CardSheet({ stat, legend, onClose }: { stat: CardMeta; legend?: DeckCard; onClose(): void }) {
  const c = stat.card;
  return (
    <Sheet class="meta-card-sheet" label={c.id} onClose={onClose}>
      <img class={`meta-card-big${c.kind === 'battlefield' ? ' field' : ''}`} src={c.printing.imageUrl ?? c.printing.thumbUrl} alt={c.id} />
      <h2>{c.id}</h2>
      <div class="meta-sum">
        <span>
          <strong>{PCT.format(stat.rate)}</strong>
          <small>Spielrate</small>
        </span>
        <span>
          <strong>Ø {ONE.format(stat.copies)}×</strong>
          <small>Kopien</small>
        </span>
        <span>
          <strong>{stat.lists}</strong>
          <small>Listen</small>
        </span>
      </div>
      <div class="meta-sum">
        <span class={`gain ${trend(stat.gain)}`}>
          <strong>{stat.place !== undefined ? ONE.format(stat.place) : '–'}</strong>
          <small>Ø Platz mit</small>
        </span>
        <span>
          <strong>{stat.placeWithout !== undefined ? ONE.format(stat.placeWithout) : '–'}</strong>
          <small>Ø Platz ohne</small>
        </span>
        <span>
          <strong>{stat.wins}</strong>
          <small>Siege</small>
        </span>
      </div>
      {!legend && stat.legends.length > 0 && (
        <ul class="meta-card-legends" aria-label="Legenden">
          {stat.legends.slice(0, 8).map((l) => (
            <li key={l.legend.id}>
              <img src={l.legend.printing.thumbUrl ?? l.legend.printing.imageUrl} alt="" loading="lazy" />
              <strong>{legendTitle(l.legend)}</strong>
              <span class="meta-bar" aria-hidden="true">
                <i style={{ width: `${l.rate * 100}%` }} />
              </span>
              <small>{PCT.format(l.rate)}</small>
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

export const trophyIcon = (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M8 4h8v5a4 4 0 0 1-8 0V4zM8 6H5a3 3 0 0 0 3 4M16 6h3a3 3 0 0 1-3 4M12 13v4M9 20h6M10 17h4" />
  </svg>
);

const flameIcon = (
  <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">
    <path d="M12 21c-3.9 0-7-2.8-7-6.6 0-3.1 2-5 3.6-6.9.4 1.6 1.3 2.7 2.4 3.1C11 7 12.6 4.4 15 3c-.3 2.6.8 4.1 2.1 5.7C18.3 10.2 19 11.8 19 14.4 19 18.2 15.9 21 12 21z" />
  </svg>
);
