import React, { useState } from 'react';
import { useStyles2, Input } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import type { Row } from '../replay/types';
import { fmt } from '../replay/fmt';

/**
 * Everything that happened, in one list.
 *
 * Errors, console lines and web vitals sit beside clicks and navigations
 * rather than in tabs of their own: watching a replay, the question is what
 * happened next, not which subsystem recorded it.
 */
export function Feed({ rows }: { rows: Row[] }) {
  const styles = useStyles2(getStyles);
  const [q, setQ] = useState('');
  const needle = q.trim().toLowerCase();
  const shown = needle
    ? rows.filter((r) => `${r.kind} ${r.text} ${r.detail ?? ''}`.toLowerCase().includes(needle))
    : rows;

  return (
    <>
      <div className={styles.head}>
        <Input value={q} onChange={(e) => setQ(e.currentTarget.value)} placeholder="search this session…" />
      </div>
      <div className={styles.list}>
        {shown.length === 0 && <p className={styles.empty}>Nothing matches.</p>}
        {shown.map((r, i) => (
          <div key={i} className={styles.row} title={r.detail || r.text}>
            <span className={styles.at}>{fmt(r.at)}</span>
            <span className={kindStyle(styles, r)}>{r.flag ?? r.kind}</span>
            <span className={styles.text}>{r.text}</span>
          </div>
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

const getStyles = (theme: GrafanaTheme2) => ({
  head: css({ padding: theme.spacing(1), borderBottom: `1px solid ${theme.colors.border.weak}` }),
  list: css({ maxHeight: 420, overflowY: 'auto' }),
  row: css({
    display: 'grid',
    gridTemplateColumns: '42px 56px minmax(0,1fr)',
    gap: theme.spacing(1),
    alignItems: 'baseline',
    padding: theme.spacing(0.75, 1),
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    fontSize: theme.typography.bodySmall.fontSize,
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
