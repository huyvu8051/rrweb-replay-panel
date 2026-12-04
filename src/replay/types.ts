import type { eventWithTime } from '@rrweb/types';

/** One chunk as `GET /replay/{app}/{session}` returns it. */
export interface Chunk {
  attributes?: {
    recording_id?: string;
    seq?: string;
    gen?: string;
    /** One rrweb event, as a JSON string. */
    event?: string;
  };
}

/** One rrweb recording, assembled and ready to play. */
export interface Recording {
  id: string;
  events: eventWithTime[];
  /** Set when the recording cannot be played; `events` is then empty. */
  error: string | null;
  /** A sequence number was missing. The rest still plays. */
  gap: boolean;
  /** Two different events claimed one sequence number. */
  conflict: boolean;
  start: number;
  ms: number;
}

/** A line in the activity feed. Milliseconds are from the first frame. */
export interface Row {
  at: number;
  kind: string;
  text: string;
  detail?: string;
  flag?: 'rage' | 'dead';
  net?: Net;
  /**
   * What the row says when opened. Label/value pairs rather than a blob,
   * because every tab renders them the same way and a blob would have to
   * be parsed back apart to do that.
   */
  attrs?: Array<[string, string]>;
}

export interface Net {
  url: string;
  host: string;
  path: string;
  status: number;
  ms: number;
  initiator: string;
  cache: string;
  blocking: string;
  redirect: number;
  worker: number;
  dns: number;
  tcp: number;
  tls: number;
  request: number;
  ttfb: number;
  response: number;
  transfer: number;
  encoded: number;
  decoded: number;
  detailed: boolean;
}

export interface Analysis {
  rows: Row[];
  rage: Array<{ at: number; count: number; id: number; until: number }>;
  dead: Array<{ at: number; id: number }>;
  duration: number;
}
