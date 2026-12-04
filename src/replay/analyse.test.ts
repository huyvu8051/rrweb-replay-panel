import type { eventWithTime } from '@rrweb/types';
import { analyse } from './analyse';

// The same cases as `static/analyse.test.mjs` in faro-replay-store, for the
// same reason as the assembler's: a port held to the original's tests is a
// port, and one that is not is a fork.
//
// The window is Sentry's seven seconds. The first version of this logic used
// one second and a real recording proved it wrong: a Leptos page answered
// 1.7s after the click and six honest clicks were reported dead.
const T0 = 1_700_000_000_000;
const WINDOW = 7000;

const el = (id: number, tag: string, attrs: Record<string, string> = {}, childNodes: any[] = []) => ({
  type: 2,
  id,
  tagName: tag,
  attributes: attrs,
  childNodes,
});
const meta = (ms: number, href = 'https://x.test/a') =>
  ({ type: 4, timestamp: T0 + ms, data: { href, width: 800, height: 600 } }) as unknown as eventWithTime;
const snapshot = (ms: number, nodes: any[] = []) =>
  ({ type: 2, timestamp: T0 + ms, data: { node: { type: 1, id: 1, childNodes: nodes } } }) as unknown as eventWithTime;
const click = (ms: number, id: number) =>
  ({ type: 3, timestamp: T0 + ms, data: { source: 2, type: 2, id, x: 10, y: 10 } }) as unknown as eventWithTime;
const mutation = (ms: number) =>
  ({ type: 3, timestamp: T0 + ms, data: { source: 0, adds: [] } }) as unknown as eventWithTime;
const input = (ms: number, id: number) =>
  ({ type: 3, timestamp: T0 + ms, data: { source: 5, id, text: '***' } }) as unknown as eventWithTime;
const scroll = (ms: number) =>
  ({ type: 3, timestamp: T0 + ms, data: { source: 3, id: 1, x: 0, y: 100 } }) as unknown as eventWithTime;

const base = (extra: eventWithTime[] = []) => [
  meta(0),
  snapshot(10, [el(5, 'BUTTON', { 'aria-label': 'Connect' })]),
  ...extra,
];

describe('dead clicks', () => {
  it('does not flag a click the page answers', () => {
    const r = analyse(base([click(1000, 5), mutation(1100), mutation(20000)]));
    expect(r.dead).toHaveLength(0);
    expect(r.rage).toHaveLength(0);
  });

  it('accepts a slow answer inside the window', () => {
    const r = analyse(base([click(1000, 5), mutation(1000 + 1700), mutation(30000)]));
    expect(r.dead).toHaveLength(0);
  });

  it('flags a click nothing answers within the window', () => {
    const r = analyse(base([click(1000, 5), mutation(1000 + WINDOW + 500), mutation(40000)]));
    expect(r.dead).toEqual([{ at: 1000, id: 5 }]);
  });

  it('counts a navigation as an answer', () => {
    const r = analyse(base([click(1000, 5), meta(1200, 'https://x.test/b'), mutation(40000)]));
    expect(r.dead).toHaveLength(0);
  });

  it('counts a scroll as an answer', () => {
    const r = analyse(base([click(1000, 5), scroll(1300), mutation(40000)]));
    expect(r.dead).toHaveLength(0);
  });

  it('refuses to judge a click in the last seven seconds', () => {
    const tail = { type: 3, timestamp: T0 + 1500, data: { source: 1, positions: [] } } as unknown as eventWithTime;
    expect(analyse(base([click(1000, 5), tail])).dead).toHaveLength(0);
  });

  it('ignores a click on a plain div entirely', () => {
    const events = [meta(0), snapshot(10, [el(7, 'DIV', { class: 'backdrop' })]), click(1000, 7), mutation(40000)];
    const r = analyse(events);
    expect(r.dead).toHaveLength(0);
    expect(r.rage).toHaveLength(0);
  });

  it('judges a click on the span inside a button as the button', () => {
    const button = el(5, 'BUTTON', { 'aria-label': 'Connect' }, [el(6, 'SPAN', { class: 'icon' }), el(7, 'SPAN')]);
    const r = analyse([meta(0), snapshot(10, [button]), click(1000, 6), mutation(40000)]);
    expect(r.dead).toHaveLength(1);
    expect(r.rows.find((x) => x.kind === 'click')!.text).toBe('button Connect');
  });
});

describe('rage clicks', () => {
  it('flags three clicks on one button inside the window', () => {
    const r = analyse(base([click(1000, 5), click(2500, 5), click(4000, 5), mutation(40000)]));
    expect(r.rage).toHaveLength(1);
    expect(r.rage[0].count).toBe(3);
    expect(r.dead).toHaveLength(0);
  });

  it('does not flag two clicks', () => {
    expect(analyse(base([click(1000, 5), click(1400, 5), mutation(40000)])).rage).toHaveLength(0);
  });

  it('does not flag three clicks on three different buttons', () => {
    const nodes = [
      el(5, 'BUTTON', { 'aria-label': 'A' }),
      el(6, 'BUTTON', { 'aria-label': 'B' }),
      el(7, 'BUTTON', { 'aria-label': 'C' }),
    ];
    const r = analyse([meta(0), snapshot(10, nodes), click(1000, 5), click(1080, 6), click(1150, 7), mutation(40000)]);
    expect(r.rage).toHaveLength(0);
  });

  it('does not flag clicks spread beyond the window', () => {
    const r = analyse(
      base([click(1000, 5), click(1000 + WINDOW + 1, 5), click(1000 + 2 * WINDOW + 2, 5), mutation(60000)])
    );
    expect(r.rage).toHaveLength(0);
  });

  it('groups clicks on different spans of one button into one run', () => {
    const button = el(5, 'BUTTON', { 'aria-label': 'Connect' }, [el(6, 'SPAN'), el(7, 'SPAN')]);
    const r = analyse([
      meta(0),
      snapshot(10, [button]),
      click(1000, 6),
      click(1200, 7),
      click(1400, 6),
      mutation(40000),
    ]);
    expect(r.rage).toHaveLength(1);
    expect(r.rage[0].count).toBe(3);
  });
});

describe('the feed', () => {
  it('names a control from its attributes, not from masked text', () => {
    const r = analyse(base([click(1000, 5), mutation(1100), mutation(40000)]));
    expect(r.rows.find((x) => x.kind === 'click')!.text).toBe('button Connect');
  });

  it('names a button with only a type once, not twice', () => {
    const events = [meta(0), snapshot(10, [el(5, 'BUTTON', { type: 'button' })]), click(1000, 5), mutation(40000)];
    expect(analyse(events).rows.find((x) => x.kind === 'click')!.text).toBe('button[button]');
  });

  it('names a node a mutation added', () => {
    const add = {
      type: 3,
      timestamp: T0 + 500,
      data: { source: 0, adds: [{ parentId: 1, node: el(9, 'INPUT', { placeholder: 'App password' }) }] },
    } as unknown as eventWithTime;
    const r = analyse(base([add, input(900, 9)]));
    expect(r.rows.find((x) => x.kind === 'input')!.text).toBe('input App password');
  });

  it('collapses a burst of scrolls into one row', () => {
    const r = analyse(base([scroll(1000), scroll(1200), scroll(1400), scroll(5000)]));
    expect(r.rows.filter((x) => x.kind === 'scroll')).toHaveLength(2);
  });

  it('orders rows by offset, starting at zero', () => {
    const ats = analyse(base([click(3000, 5), mutation(3100), scroll(1000)])).rows.map((x) => x.at);
    expect(ats).toEqual([...ats].sort((a, b) => a - b));
    expect(ats[0]).toBe(0);
  });

  it('does not throw on an empty recording', () => {
    expect(analyse([])).toEqual({ rows: [], rage: [], dead: [], duration: 0 });
  });
});

describe('event details', () => {
  it('keeps the full href on a navigation row, not just the path', () => {
    // The row shows the path because the host repeats on every line; the
    // detail has to carry what the recording actually held.
    const r = analyse([meta(0, 'https://x.test/calendar?view=month'), snapshot(10)]);
    const nav = r.rows.find((x) => x.kind === 'nav')!;
    expect(nav.text).toBe('/calendar');
    expect(nav.attrs).toContainEqual(['url', 'https://x.test/calendar?view=month']);
  });

  it('says when a click was not judged, and why', () => {
    const events = [meta(0), snapshot(10, [el(7, 'DIV', { class: 'backdrop' })]), click(1000, 7), mutation(40000)];
    const row = analyse(events).rows.find((x) => x.kind === 'click')!;
    expect(row.attrs).toContainEqual(['actionable', 'no — not judged for dead or rage']);
  });

  it('names the inner node a click landed on alongside the control', () => {
    const button = el(5, 'BUTTON', { 'aria-label': 'Connect' }, [el(6, 'SPAN', { class: 'icon' })]);
    const row = analyse([meta(0), snapshot(10, [button]), click(1000, 6), mutation(40000)]).rows.find(
      (x) => x.kind === 'click'
    )!;
    expect(row.attrs).toContainEqual(['clicked node', '#6 inside #5']);
    expect(row.attrs).toContainEqual(['aria-label', 'Connect']);
  });

  it('never puts an input value in the details', () => {
    const add = {
      type: 3,
      timestamp: T0 + 500,
      data: { source: 0, adds: [{ parentId: 1, node: el(9, 'INPUT', { placeholder: 'App password' }) }] },
    } as unknown as eventWithTime;
    const row = analyse(base([add, input(900, 9)])).rows.find((x) => x.kind === 'input')!;
    expect(row.attrs).toContainEqual(['value', 'masked by the recorder']);
    expect(JSON.stringify(row.attrs)).not.toContain('***');
  });

  it('leaves attrs undefined rather than empty when there is nothing to show', () => {
    const r = analyse(base([{ type: 1, timestamp: T0 + 20, data: {} } as unknown as eventWithTime]));
    const load = r.rows.find((x) => x.kind === 'load')!;
    expect(load.attrs).toBeUndefined();
  });
});
