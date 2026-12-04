import { assemble } from './recording';
import type { Chunk } from './types';

// The same cases as `static/recording.test.mjs` in faro-replay-store. This
// is a port, and a port that is not held to the original's tests is a fork
// that drifts in silence.
const T0 = 1_700_000_000_000;
const chunk = (rec: string, seq: number, event: unknown): Chunk => ({
  attributes: { recording_id: rec, seq: String(seq), event: JSON.stringify(event) },
});
const meta = (ms: number) => ({ type: 4, timestamp: T0 + ms, data: { href: 'https://x.test/', width: 800, height: 600 } });
const snap = (ms: number) => ({ type: 2, timestamp: T0 + ms, data: { node: { type: 1, id: 1, childNodes: [] } } });
const inc = (ms: number) => ({ type: 3, timestamp: T0 + ms, data: { source: 0, adds: [] } });

const good = (rec = 'recA', base = 0): Chunk[] => [
  chunk(rec, base + 0, meta(0)),
  chunk(rec, base + 1, snap(10)),
  chunk(rec, base + 2, inc(100)),
  chunk(rec, base + 3, inc(200)),
];

describe('assemble', () => {
  it('assembles a complete recording and keeps its order', () => {
    const [r] = assemble(good());
    expect(r.error).toBeNull();
    expect(r.events.map((e) => e.type)).toEqual([4, 2, 3, 3]);
    expect(r.ms).toBe(200);
  });

  it('orders chunks that arrived out of order', () => {
    const g = good();
    const [r] = assemble([g[2], g[0], g[3], g[1]]);
    expect(r.events.map((e) => e.type)).toEqual([4, 2, 3, 3]);
  });

  it('keeps two recordings of one session apart, oldest first', () => {
    const later = good('recB').map((c, i) => ({
      attributes: {
        ...c.attributes,
        event: JSON.stringify({ ...JSON.parse(c.attributes!.event!), timestamp: T0 + 60_000 + i }),
      },
    }));
    expect(assemble([...later, ...good('recA')]).map((r) => r.id)).toEqual(['recA', 'recB']);
  });

  it('does not treat an identical retry as a conflict', () => {
    const [r] = assemble([...good(), good()[2]]);
    expect(r.conflict).toBe(false);
    expect(r.events).toHaveLength(4);
  });

  it('reports two different events at one sequence', () => {
    const [r] = assemble([...good(), chunk('recA', 2, inc(999))]);
    expect(r.conflict).toBe(true);
  });

  it('flags a missing sequence but still plays the rest', () => {
    const [r] = assemble([...good(), chunk('recA', 7, inc(700))]);
    expect(r.gap).toBe(true);
    expect(r.error).toBeNull();
  });

  it('drops events recorded before the full snapshot', () => {
    const [r] = assemble([chunk('recA', 0, inc(0)), ...good('recA', 1)]);
    expect(r.events[0].type).toBe(4);
    expect(r.events[1].type).toBe(2);
  });

  it('errors with an empty event list when there is no full snapshot', () => {
    const [r] = assemble([chunk('recA', 0, meta(0)), chunk('recA', 1, inc(10))]);
    expect(r.error).toMatch(/full snapshot/i);
    expect(r.events).toEqual([]);
  });

  it('survives one unreadable chunk', () => {
    const broken = { attributes: { recording_id: 'recA', seq: '9', event: '{not json' } };
    expect(assemble([...good(), broken]).at(0)!.events).toHaveLength(4);
  });

  it('ignores chunks with no event or no sequence', () => {
    const junk: Chunk[] = [
      { attributes: { recording_id: 'recA', seq: 'x', event: JSON.stringify(inc(1)) } },
      { attributes: { recording_id: 'recA', seq: '5' } },
      {},
    ];
    expect(assemble([...good(), ...junk]).at(0)!.events).toHaveLength(4);
  });

  it('assembles an empty list to nothing', () => {
    expect(assemble([])).toEqual([]);
  });
});
