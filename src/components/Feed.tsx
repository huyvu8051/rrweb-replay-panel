import React, { useMemo, useState } from 'react';
import { useStyles2, Input } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import type { Row } from '../replay/types';
import { fmt } from '../replay/fmt';
import { activeIndex } from '../replay/useThrottled';
import { useFollow } from '../replay/useFollow';

/**
 * Everything that happened, in one list.
 *
 * Errors, console lines and web vitals sit beside clicks and navigations
 * rather than in tabs of their own: watching a replay, the question is what
 * happened next, not which subsystem recorded it.
 */
interface Props {
  rows: Row[];
  /** The playhead, so the row being played is the one highlighted. */
  currentMs: number;
  onSeek: (ms: number) => void;
}

export function Feed({ rows, currentMs, onSeek }: Props) {
  const styles = useStyles2(getStyles);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = useMemo(
    () =>
      needle
        ? rows.filter((r) => `${r.kind} ${r.text} ${r.detail ?? ''}`.toLowerCase().includes(needle))
        : rows,
    [rows, needle]
  );
  // Computed against what is on screen, not against every row: filtering the
  // list and then highlighting a hidden row would highlight nothing.
  const active = useMemo(() => activeIndex(shown.map((r) => r.at), currentMs), [shown, currentMs]);
  const { container, rows: rowEls } = useFollow(active);

  return (
    <>
      <div className={styles.head}>
        <Input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="search this session…" />
      </div>
      <div className={styles.list} ref={container}>
        {shown.length === 0 && <p className={styles.empty}>Nothing matches.</p>}
        {shown.map((r, i) => (
          <button
            key={i}
            type="button"
            ref={(el) => {
              rowEls.current[i] = el;
            }}
            className={i === active ? styles.rowNow : styles.row}
            title={r.detail || r.text}
            onClick={() => onSeek(r.at)}
          >
            <span className={styles.at}>{fmt(r.at)}</span>
            <span className={kindStyle(styles, r)}>{r.flag ?? r.kind}</span>
            <span className={styles.text}>{r.text}</span>
          </button>
        ))}
      </div>
    </>
  );
}

function kindStyle(styles: ReturnType<typeof getStyles>, r: Row) {
  const k = r.flag ?? r.kind;
  if (k === 'error') {
    return styles.kindError;
  }
  if (k === 'rage') {
    return styles.kindRage;
  }
  if (k === 'dead' || k === 'warn') {
    return styles.kindWarn;
  }
  return styles.kind;
}

const rowBase = (theme: GrafanaTheme2) => ({
  display: 'grid',
  gridTemplateColumns: '42px 56px minmax(0,1fr)',
  gap: theme.spacing(1),
  alignItems: 'baseline',
  width: '100%',
  textAlign: 'left' as const,
  border: 'none',
  background: 'none',
  color: theme.colors.text.primary,
  cursor: 'pointer',
  padding: theme.spacing(0.75, 1),
  borderBottom: `1px solid ${theme.colors.border.weak}`,
  fontSize: theme.typography.bodySmall.fontSize,
  '&:hover': { background: theme.colors.background.secondary },
});

const getStyles = (theme: GrafanaTheme2) => ({
  head: css({ padding: theme.spacing(1), borderBottom: `1px solid ${theme.colors.border.weak}` }),
  list: css({ maxHeight: 420, overflowY: 'auto' }),
  row: css(rowBase(theme)),
  rowNow: css({
    ...rowBase(theme),
    background: theme.colors.background.secondary,
    boxShadow: `inset 2px 0 0 ${theme.colors.primary.border}`,
  }),
  at: css({ color: theme.colors.text.secondary, fontFamily: theme.typography.fontFamilyMonospace }),
  kind: css({
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  kindError: css({
    color: theme.colors.error.text,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  kindWarn: css({
    color: theme.colors.warning.text,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  kindRage: css({
    color: theme.colors.error.text,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  text: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  empty: css({ padding: theme.spacing(2), color: theme.colors.text.secondary }),
});
