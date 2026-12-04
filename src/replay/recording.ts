import type { eventWithTime } from '@rrweb/types';
import type { Chunk, Recording } from './types';

/**
 * Chunks back into recordings.
 *
 * A port of `static/recording.js` in faro-replay-store, which is where this
 * logic was written and measured. It is pure on purpose -- no DOM, no
 * player -- which is what made it portable to here at all.
 */
export function assemble(chunks: Chunk[]): Recording[] {
  const byRec = new Map<string, Map<number, string | null>>();
  for (const c of chunks) {
    const a = c.attributes;
    if (!a?.event) {
      continue;
    }
    const id = a.recording_id || 'unknown';
    const seq = Number(a.seq);
    if (!Number.isFinite(seq)) {
      continue;
    }
    const rows = byRec.get(id) ?? new Map<number, string | null>();
    // Identical retries are expected: the SDK re-sends on failure and the
    // object store accepts the same key twice. Conflicting ones are not.
    if (rows.has(seq) && rows.get(seq) !== a.event) {
      rows.set(seq, null);
    } else if (!rows.has(seq)) {
      rows.set(seq, a.event);
    }
    byRec.set(id, rows);
  }

  const out: Recording[] = [];
  byRec.forEach((rows, id) => {
    let events: eventWithTime[] = [];
    let conflict = false;
    let gap = false;
    let prev: number | undefined;

    for (const seq of Array.from(rows.keys()).sort((a, b) => a - b)) {
      const raw = rows.get(seq);
      if (raw === null) {
        conflict = true;
        continue;
      }
      if (prev !== undefined && seq !== prev + 1) {
        gap = true;
      }
      prev = seq;
      try {
        const e = JSON.parse(raw!) as eventWithTime;
        if (Number.isFinite(e?.timestamp) && Number.isInteger(e.type) && e.data) {
          events.push(e);
        }
      } catch {
        // One unreadable chunk must not lose the recording.
      }
    }

    // A recording has to start at a full DOM snapshot; anything before it
    // describes changes to a page the player never built. Keep the Meta
    // immediately preceding it, which carries width/height/href.
    const snap = events.findIndex((e) => e.type === 2);
    let error: string | null = null;
    if (snap === -1) {
      error = 'No full snapshot — this recording is missing its first frame.';
    } else {
      const start = snap > 0 && events[snap - 1].type === 4 ? snap - 1 : snap;
      events = events.slice(start);
      if (events.length < 2) {
        error = 'Not enough events to play.';
      }
    }
    // `error` set means `events` is empty, always: leaving half a recording
    // behind an error flag is a trap for any reader that does not check it.
    if (error) {
      events = [];
    }

    out.push({
      id,
      events,
      error,
      gap,
      conflict,
      start: events.length ? events[0].timestamp : 0,
      ms: events.length ? events[events.length - 1].timestamp - events[0].timestamp : 0,
    });
  });

  out.sort((a, b) => a.start - b.start);
  return out;
}
