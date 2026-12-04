import React, { useMemo, useState } from 'react';
import { useStyles2 } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import type { Row } from '../replay/types';
import { fmt } from '../replay/fmt';
import { activeIndex } from '../replay/useThrottled';
import { useFollow } from '../replay/useFollow';
import { Details, DetailsToggle } from './Details';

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
  /** "Find in session", shared across the tabs rather than per list. */
  query: string;
  follow: boolean;
}

export function Feed({ rows, currentMs, onSeek, query, follow }: Props) {
  const styles = useStyles2(getStyles);
  const needle = query.trim().toLowerCase();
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
  const { container, rows: rowEls } = useFollow(active, follow);
  const [open, setOpen] = useState<Record<number, boolean>>({});

  return (
    <>
      <div className={styles.list} ref={container}>
        {shown.length === 0 && <p className={styles.empty}>Nothing matches.</p>}
        {shown.map((r, i) => {
          const hasDetails = Boolean(r.attrs?.length || r.detail);
          return (
            <div key={i} className={i === active ? styles.lineNow : styles.line}>
              <button
                type="button"
                ref={(el) => {
                  rowEls.current[i] = el;
                }}
                className={styles.row}
                title="Jump to this event"
                onClick={() => onSeek(r.at)}
              >
                <span className={styles.at}>{fmt(r.at)}</span>
                <span className={kindStyle(styles, r)}>{r.flag ?? r.kind}</span>
                <span className={styles.text}>{r.text}</span>
              </button>
              {hasDetails && (
                <span className={styles.toggle}>
                  <DetailsToggle open={!!open[i]} onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} />
                </span>
              )}
              {hasDetails && open[i] && <Details attrs={r.attrs} text={r.detail} />}
            </div>
          );
        })}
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
  fontSize: theme.typography.bodySmall.fontSize,
});

const getStyles = (theme: GrafanaTheme2) => ({
  head: css({ padding: theme.spacing(1), borderBottom: `1px solid ${theme.colors.border.weak}` }),
  list: css({ maxHeight: 420, overflowY: 'auto' }),
  // The clickable part is the row; the line wraps it with the toggle and
  // the opened details, so expanding does not move the seek target.
  line: css({
    position: 'relative',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    '&:hover': { background: theme.colors.background.secondary },
  }),
  lineNow: css({
    position: 'relative',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    background: theme.colors.background.secondary,
    boxShadow: `inset 2px 0 0 ${theme.colors.primary.border}`,
  }),
  row: css(rowBase(theme)),
  toggle: css({ position: 'absolute', right: theme.spacing(0.5), top: theme.spacing(0.25) }),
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
