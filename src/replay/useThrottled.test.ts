import { activeIndex } from './useThrottled';

// The row the lists highlight while a recording plays. Pure, so it gets
// tested rather than eyeballed in a browser.
describe('activeIndex', () => {
  const times = [0, 1000, 2500, 2500, 9000];

  it('is nothing before the first row', () => {
    expect(activeIndex(times, -1)).toBe(-1);
  });

  it('is the row exactly on the playhead', () => {
    expect(activeIndex(times, 1000)).toBe(1);
  });

  it('is the last row at or before the playhead', () => {
    expect(activeIndex(times, 1700)).toBe(1);
    expect(activeIndex(times, 8999)).toBe(3);
  });

  it('takes the later of two rows sharing a timestamp', () => {
    // Several events land on the same millisecond -- vitals arrive in a
    // batch -- and highlighting the first of them would leave the rest
    // looking unreached.
    expect(activeIndex(times, 2500)).toBe(3);
  });

  it('stays on the last row past the end', () => {
    expect(activeIndex(times, 999999)).toBe(4);
  });

  it('is nothing in an empty list', () => {
    expect(activeIndex([], 500)).toBe(-1);
  });
});
