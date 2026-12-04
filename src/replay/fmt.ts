/** `m:ss`, the way a player writes a position. */
export function fmt(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** Sizes the way a network panel writes them. */
export function bytes(n: number): string {
  if (!n) {
    return '—';
  }
  if (n < 1024) {
    return `${n}B`;
  }
  if (n < 1024 * 1024) {
    return `${(n / 1024).toFixed(n < 10240 ? 1 : 0)}KB`;
  }
  return `${(n / 1048576).toFixed(1)}MB`;
}
