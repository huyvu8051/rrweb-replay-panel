import type { eventWithTime } from '@rrweb/types';
import type { Analysis, Row } from './types';

/**
 * What a recording can say about itself, from the rrweb events alone.
 *
 * A port of `static/analyse.js` in faro-replay-store. The thresholds are
 * Sentry's, and the reasons they are Sentry's rather than invented are
 * written down there and worth repeating here:
 *
 *   dead  -- a click on an actionable element with no DOM update, no
 *            navigation and no scroll within 7 seconds
 *   rage  -- 3 or more clicks on the same element inside that window
 *
 * A one-second window called six honest clicks dead on a page whose DOM
 * updated 1.7s later, and a pixel-radius rage rule nearly flagged five
 * different buttons clicked quickly as one frustrated person.
 */
const E = { DomContentLoaded: 0, Load: 1, FullSnapshot: 2, Incremental: 3, Meta: 4, Custom: 5 } as const;
const S = { Mutation: 0, MouseMove: 1, MouseInteraction: 2, Scroll: 3, ViewportResize: 4, Input: 5 } as const;
const M = { MouseUp: 0, MouseDown: 1, Click: 2, ContextMenu: 3, DblClick: 4 } as const;

const WINDOW_MS = 7000;
const RAGE_MIN = 3;
const SCROLL_GAP_MS = 1200;
const ACTIONABLE = new Set(['BUTTON', 'A', 'INPUT', 'SELECT', 'TEXTAREA', 'LABEL']);

interface Node {
  tag?: string;
  attrs: Record<string, string>;
  parent?: number;
}

/**
 * Readable names for the nodes a click or input refers to.
 *
 * Parents are recorded because a click reports the deepest element under the
 * pointer and a real button is not a leaf -- see `actionableTarget`.
 */
export function labelIndex(events: eventWithTime[]): Map<number, Node> {
  const byId = new Map<number, Node>();

  function walk(node: any, parent?: number) {
    if (!node || typeof node !== 'object') {
      return;
    }
    const id = typeof node.id === 'number' ? node.id : undefined;
    if (node.type === 2 && id !== undefined) {
      byId.set(id, { tag: node.tagName, attrs: node.attributes || {}, parent });
    }
    if (Array.isArray(node.childNodes)) {
      node.childNodes.forEach((k: any) => walk(k, id === undefined ? parent : id));
    }
  }

  for (const e of events) {
    const data = e.data as any;
    if (e.type === E.FullSnapshot) {
      walk(data?.node, undefined);
    } else if (e.type === E.Incremental && data?.source === S.Mutation) {
      (data.adds || []).forEach((a: any) => walk(a.node, a.parentId));
    }
  }
  return byId;
}

/**
 * The control a click was really aimed at.
 *
 * A browser reports the deepest element under the pointer, and a real button
 * wraps an icon span and a label span -- so the clicked node is almost never
 * the actionable one. Without this every icon button goes unjudged, which is
 * how a deliberately dead button in an e2e suite came back clean.
 */
export function actionableTarget(byId: Map<number, Node>, id: number): number | undefined {
  let at: number | undefined = id;
  for (let i = 0; i < 5 && at !== undefined; i++) {
    const n = byId.get(at);
    if (!n) {
      return undefined;
    }
    if (ACTIONABLE.has((n.tag || '').toUpperCase())) {
      return at;
    }
    at = n.parent;
  }
  return undefined;
}

export function describe(byId: Map<number, Node>, id: number): string {
  const n = byId.get(id);
  if (!n) {
    return `#${id}`;
  }
  const a = n.attrs || {};
  const tag = (n.tag || '?').toLowerCase();
  let name = a['aria-label'] || a.title || a.alt || a.placeholder || a.name || a.id;
  if (!name && typeof a.class === 'string' && a.class.trim()) {
    name = '.' + a.class.trim().split(/\s+/)[0];
  }
  // `type` already reads as a kind of element, so it replaces the tag rather
  // than being appended -- otherwise a plain button is "button button[button]".
  if (!name && a.type) {
    return `${tag}[${a.type}]`;
  }
  return name ? `${tag} ${name}` : tag;
}

/** Drops the pairs with nothing to say, so a detail view is never padding. */
function attrsOf(pairs: Array<[string, string | undefined]>): Array<[string, string]> | undefined {
  const kept = pairs.filter((p): p is [string, string] => Boolean(p[1]));
  return kept.length ? kept : undefined;
}

function pathOf(href: string): string {
  try {
    return new URL(href).pathname || href;
  } catch {
    return href;
  }
}

export function analyse(events: eventWithTime[]): Analysis {
  const rows: Row[] = [];
  if (!events.length) {
    return { rows, rage: [], dead: [], duration: 0 };
  }
  const t0 = events[0].timestamp;
  const byId = labelIndex(events);

  const clicks: Array<{ at: number; id: number; actionable: boolean }> = [];
  const mutationTimes: number[] = [];
  const navTimes: number[] = [];
  const scrollTimes: number[] = [];
  let lastScrollEnd = -Infinity;

  for (const e of events) {
    const at = e.timestamp - t0;
    const d = e.data as any;
    if (e.type === E.Meta) {
      navTimes.push(at);
      // The row shows the path because the host repeats on every line; the
      // detail keeps the href the recording actually carried.
      rows.push({
        at,
        kind: 'nav',
        text: pathOf(d?.href || ''),
        attrs: attrsOf([
          ['url', d?.href],
          ['viewport', d?.width && d?.height ? `${d.width}×${d.height}` : undefined],
        ]),
      });
    } else if (e.type === E.Load) {
      rows.push({ at, kind: 'load', text: 'page load' });
    } else if (e.type === E.Custom) {
      rows.push({ at, kind: 'custom', text: String(d?.tag || 'custom') });
    } else if (e.type === E.Incremental && d) {
      if (d.source === S.Mutation) {
        mutationTimes.push(at);
      } else if (d.source === S.MouseInteraction && d.type === M.Click) {
        const target = actionableTarget(byId, d.id);
        clicks.push({ at, id: target ?? d.id, actionable: target !== undefined });
        const node = byId.get(target ?? d.id);
        rows.push({
          at,
          kind: 'click',
          text: describe(byId, target ?? d.id),
          attrs: attrsOf([
            ['element', node?.tag?.toLowerCase()],
            ['actionable', target !== undefined ? 'yes' : 'no — not judged for dead or rage'],
            ['clicked node', target !== undefined && target !== d.id ? `#${d.id} inside #${target}` : `#${d.id}`],
            ['position', d.x !== undefined ? `${d.x}, ${d.y}` : undefined],
            ...Object.entries(node?.attrs ?? {})
              .filter(([k]) => ['id', 'class', 'aria-label', 'title', 'placeholder', 'name', 'type', 'href'].includes(k))
              .map(([k, v]) => [k, v] as [string, string | undefined]),
          ]),
        });
      } else if (d.source === S.MouseInteraction && d.type === M.DblClick) {
        rows.push({ at, kind: 'click', text: `double click · ${describe(byId, d.id)}` });
      } else if (d.source === S.Input) {
        // The value is masked by the recorder. Which field was typed into is
        // the useful half and the safe half.
        rows.push({
          at,
          kind: 'input',
          text: describe(byId, d.id),
          // Never the value: the recorder masks it, and re-deriving it here
          // would undo that.
          attrs: attrsOf([
            ['element', byId.get(d.id)?.tag?.toLowerCase()],
            ['value', 'masked by the recorder'],
          ]),
        });
      } else if (d.source === S.Scroll) {
        scrollTimes.push(at);
        if (at - lastScrollEnd > SCROLL_GAP_MS) {
          rows.push({ at, kind: 'scroll', text: 'scroll' });
        }
        lastScrollEnd = at;
      } else if (d.source === S.ViewportResize) {
        rows.push({
          at,
          kind: 'resize',
          text: `${d.width}×${d.height}`,
          attrs: attrsOf([['width', String(d.width)], ['height', String(d.height)]]),
        });
      }
    }
  }

  const duration = events[events.length - 1].timestamp - t0;
  const responses = [...mutationTimes, ...navTimes, ...scrollTimes].sort((a, b) => a - b);

  // A click in the last seven seconds cannot be judged: the page may have
  // answered after the recorder stopped, and reporting that as dead is a
  // guess dressed as a finding.
  const decidable = (at: number) => at + WINDOW_MS <= duration;
  const answered = (at: number) => responses.some((t) => t > at && t <= at + WINDOW_MS);

  const rage: Analysis['rage'] = [];
  let run: typeof clicks = [];
  const flushRun = () => {
    if (run.length >= RAGE_MIN) {
      rage.push({ at: run[0].at, count: run.length, id: run[0].id, until: run[run.length - 1].at });
    }
    run = [];
  };
  for (const c of clicks) {
    if (!c.actionable) {
      flushRun();
      continue;
    }
    const first = run[0];
    if (!first || first.id !== c.id || c.at - first.at > WINDOW_MS) {
      flushRun();
    }
    run.push(c);
  }
  flushRun();

  const inRage = new Set<number>();
  for (const r of rage) {
    for (const c of clicks) {
      if (c.id === r.id && c.at >= r.at && c.at <= r.until) {
        inRage.add(c.at);
      }
    }
  }

  const dead = clicks
    .filter((c) => c.actionable && !inRage.has(c.at) && decidable(c.at) && !answered(c.at))
    .map((c) => ({ at: c.at, id: c.id }));

  const rageAt = new Set(rage.map((r) => r.at));
  const deadAt = new Set(dead.map((d) => d.at));
  for (const r of rows) {
    if (r.kind !== 'click') {
      continue;
    }
    if (rageAt.has(r.at)) {
      r.flag = 'rage';
    } else if (deadAt.has(r.at)) {
      r.flag = 'dead';
    }
  }

  rows.sort((a, b) => a.at - b.at);
  return { rows, rage, dead, duration };
}
