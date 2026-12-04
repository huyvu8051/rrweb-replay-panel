import type { eventWithTime } from '@rrweb/types';

export interface PageInfo {
  /** The recorded page's own <title>, when the snapshot carries one. */
  title?: string;
  /** The href from the Meta event, which is what rrweb records as the page. */
  url?: string;
}

/**
 * What page was being recorded.
 *
 * Both halves come out of the recording rather than from the session
 * metadata: a session can navigate, and the Meta event is what the player
 * is actually rendering.
 *
 * The title may be masked. When the app records with `maskTextSelector`
 * set -- which is the SDK's default -- every text node including the title
 * arrives as asterisks, and a header of asterisks is worse than no header,
 * so it is dropped rather than displayed.
 */
export function pageOf(events: eventWithTime[]): PageInfo {
  const meta = events.find((e) => e.type === 4) as any;
  const snapshot = events.find((e) => e.type === 2) as any;
  return {
    url: typeof meta?.data?.href === 'string' ? meta.data.href : undefined,
    title: titleOf(snapshot?.data?.node),
  };
}

function titleOf(node: any): string | undefined {
  if (!node || typeof node !== 'object') {
    return undefined;
  }
  if (node.type === 2 && String(node.tagName).toLowerCase() === 'title') {
    const text = (node.childNodes || [])
      .filter((c: any) => c.type === 3)
      .map((c: any) => c.textContent)
      .join('')
      .trim();
    // Masked titles are a run of asterisks and say nothing.
    return text && !/^\*+$/.test(text) ? text : undefined;
  }
  for (const child of node.childNodes || []) {
    const found = titleOf(child);
    if (found) {
      return found;
    }
  }
  return undefined;
}
