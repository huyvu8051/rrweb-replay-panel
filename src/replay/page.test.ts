import type { eventWithTime } from '@rrweb/types';
import { pageOf } from './page';

const T0 = 1_700_000_000_000;
const meta = (href: string) =>
  ({ type: 4, timestamp: T0, data: { href, width: 800, height: 600 } }) as unknown as eventWithTime;
const title = (text: string) => ({
  type: 2,
  id: 3,
  tagName: 'title',
  attributes: {},
  childNodes: [{ type: 3, id: 4, textContent: text }],
});
const snapshot = (head: any[]) =>
  ({
    type: 2,
    timestamp: T0 + 1,
    data: { node: { type: 1, id: 1, childNodes: [{ type: 2, id: 2, tagName: 'head', attributes: {}, childNodes: head }] } },
  }) as unknown as eventWithTime;

describe('pageOf', () => {
  it('takes the url from the Meta event and the title from the snapshot', () => {
    expect(pageOf([meta('https://x.test/calendar'), snapshot([title('Calendar')])])).toEqual({
      url: 'https://x.test/calendar',
      title: 'Calendar',
    });
  });

  it('drops a masked title rather than showing asterisks', () => {
    // With the SDK's default masking every text node is a run of `*`,
    // including the title. A header of asterisks is worse than no header.
    expect(pageOf([meta('https://x.test/'), snapshot([title('********')])]).title).toBeUndefined();
  });

  it('finds the title however deep it sits', () => {
    const nested = snapshot([{ type: 2, id: 9, tagName: 'div', attributes: {}, childNodes: [title('Deep')] }]);
    expect(pageOf([meta('https://x.test/'), nested]).title).toBe('Deep');
  });

  it('returns nothing rather than throwing on a recording with neither', () => {
    expect(pageOf([])).toEqual({ url: undefined, title: undefined });
  });
});
