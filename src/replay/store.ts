import type { Chunk, Row } from './types';

/**
 * The replay store's read API.
 *
 * Fetched straight from the browser rather than through a datasource,
 * because the chunks live in object storage behind this service and no
 * datasource can reach them. The service already answers CORS for any
 * origin, which is what makes this work from a Grafana page.
 *
 * The consequence is worth stating plainly: requests carry no Grafana
 * credential, so the store's own access control is the only one in play.
 * Today it has none.
 */
export async function fetchChunks(store: string, app: string, session: string): Promise<Chunk[]> {
  const url = `${trim(store)}/replay/${encodeURIComponent(app)}/${encodeURIComponent(session)}`;
  const res = await fetch(url);
  if (res.status === 404) {
    throw new Error(`No recording for ${app}/${session}`);
  }
  if (!res.ok) {
    throw new Error(`${url} answered ${res.status}`);
  }
  return ((await res.json()) as { chunks?: Chunk[] }).chunks ?? [];
}

/**
 * Errors, console lines, web vitals, network calls and Faro's own
 * frustration verdicts for the same session.
 *
 * Best effort: a replay without its context still plays, so a failure here
 * returns nothing rather than failing the panel.
 */
export async function fetchContext(
  store: string,
  app: string,
  session: string,
  from: number,
  to: number
): Promise<Row[]> {
  try {
    const url =
      `${trim(store)}/context/${encodeURIComponent(app)}/${encodeURIComponent(session)}` +
      `?from=${from}&to=${to}`;
    const res = await fetch(url);
    if (!res.ok) {
      return [];
    }
    return ((await res.json()) as { rows?: Row[] }).rows ?? [];
  } catch {
    return [];
  }
}

const trim = (s: string) => s.replace(/\/+$/, '');
