import React, { useMemo, useState } from 'react';
import { useStyles2, RadioButtonGroup } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import type { Row } from '../replay/types';
import { fmt } from '../replay/fmt';
import { activeIndex } from '../replay/useThrottled';
import { useFollow } from '../replay/useFollow';

/**
 * The console, the way a browser's own panel reads it.
 *
 * Separate from the activity feed on purpose, and duplicated into it on
 * purpose too. Watching a replay, an error matters because of the click
 * that preceded it, so it belongs in the timeline; reading what the page
 * complained about, the clicks are noise. DevTools makes the same split.
 *
 * What lands here: `console.info` and `console.warn` as log lines, and
 * every exception as an error. `console.error` arrives as an exception
 * rather than a log -- the SDK converts it, prefixed "console.error:" --
 * so the error level holds things nothing ever threw.
 *
 * Which levels arrive is the app's decision, not this panel's. Faro
 * disables debug and trace by default, and log unless the app re-enables
 * it -- webcaldav does. A level the app does not send looks exactly like a
 * quiet session from here, which is why the empty state says so.
 */
type Level = 'all' | 'error' | 'warn' | 'log';

export function Console({
  rows,
  currentMs,
  onSeek,
  query,
  follow,
}: {
  rows: Row[];
  currentMs: number;
  onSeek: (ms: number) => void;
  query: string;
  follow: boolean;
}) {
  const styles = useStyles2(getStyles);
  const [level, setLevel] = useState<Level>('all');
  const [open, setOpen] = useState<Record<number, boolean>>({});

  const counts = useMemo(() => {
    const c = { error: 0, warn: 0, log: 0 };
    rows.forEach((r) => {
      if (r.kind === 'error' || r.kind === 'warn' || r.kind === 'log') {
        c[r.kind] += 1;
      }
    });
    return c;
  }, [rows]);

  const needle = query.trim().toLowerCase();
  const shown = useMemo(() => {
    const byLevel = level === 'all' ? rows : rows.filter((r) => r.kind === level);
    return needle
      ? byLevel.filter((r) => `${r.text} ${r.detail ?? ''}`.toLowerCase().includes(needle))
      : byLevel;
  }, [rows, level, needle]);
  const active = useMemo(
    () => activeIndex(shown.map((r) => r.at), currentMs),
    [shown, currentMs]
  );
  const { container, rows: rowEls } = useFollow(active, follow);

  if (!rows.length) {
    // Naming what is not collected, because an empty console reads as
    // "nothing happened" and the usual cause is a level the app chose not
    // to send. Someone looking at this tab will not read a README to find
    // that out.
    return (
      <p className={styles.empty}>
        Nothing was captured in this recording.
        <br />
        <br />
        Which levels arrive is the app&apos;s choice. Faro disables <code>debug</code> and{' '}
        <code>trace</code> by default, and <code>log</code> unless the app re-enables it.
      </p>
    );
  }

  return (
    <>
      <div className={styles.head}>
        <RadioButtonGroup
          size="sm"
          value={level}
          onChange={(v) => setLevel(v as Level)}
          options={[
            { label: `All ${rows.length}`, value: 'all' },
            { label: `Errors ${counts.error}`, value: 'error' },
            { label: `Warnings ${counts.warn}`, value: 'warn' },
            { label: `Info ${counts.log}`, value: 'log' },
          ]}
        />
      </div>
      <div className={styles.list} ref={container}>
        {shown.length === 0 && (
          <p className={styles.empty}>{needle ? 'Nothing matches.' : 'Nothing at this level.'}</p>
        )}

        {shown.map((r, i) => {
          // Only offer the expander when the detail says more than the
          // message already did -- most of these stack traces are one line
          // repeating the message, and a chevron that reveals nothing is
          // worse than no chevron.
          const stack = r.detail && r.detail.trim() !== r.text.trim() ? r.detail : undefined;
          return (
            <div key={i} className={i === active ? styles.rowNow : styles.row}>
              <button
                type="button"
                className={styles.main}
                ref={(el) => {
                  rowEls.current[i] = el;
                }}
                onClick={() => onSeek(r.at)}
                title="Jump to this moment"
              >
                <span className={styles.at}>{fmt(r.at)}</span>
                <span className={levelStyle(styles, r.kind)}>{label(r.kind)}</span>
                <span className={styles.text}>{r.text}</span>
              </button>
              {stack && (
                <button
                  type="button"
                  className={styles.chevron}
                  aria-expanded={!!open[i]}
                  aria-label={open[i] ? 'Hide stack trace' : 'Show stack trace'}
                  onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))}
                >
                  {open[i] ? '⌄' : '›'}
                </button>
              )}
              {stack && open[i] && <pre className={styles.stack}>{stack}</pre>}
            </div>
          );
        })}
      </div>
    </>
  );
}

const label = (kind: string) => (kind === 'log' ? 'info' : kind);

function levelStyle(styles: ReturnType<typeof getStyles>, kind: string) {
  if (kind === 'error') {
    return styles.levelError;
  }
  if (kind === 'warn') {
    return styles.levelWarn;
  }
  return styles.level;
}

const rowGrid = (theme: GrafanaTheme2) => ({
  display: 'grid',
  gridTemplateColumns: '42px 52px minmax(0,1fr)',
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
  row: css({
    position: 'relative',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    '&:hover': { background: theme.colors.background.secondary },
  }),
  rowNow: css({
    position: 'relative',
    borderBottom: `1px solid ${theme.colors.border.weak}`,
    background: theme.colors.background.secondary,
    boxShadow: `inset 2px 0 0 ${theme.colors.primary.border}`,
  }),
  main: css(rowGrid(theme)),
  at: css({ color: theme.colors.text.secondary, fontFamily: theme.typography.fontFamilyMonospace }),
  level: css({
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  levelWarn: css({
    color: theme.colors.warning.text,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  levelError: css({
    color: theme.colors.error.text,
    fontFamily: theme.typography.fontFamilyMonospace,
    textTransform: 'uppercase',
    fontSize: 10,
  }),
  text: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  chevron: css({
    position: 'absolute',
    right: theme.spacing(0.5),
    top: theme.spacing(0.5),
    border: 'none',
    background: 'none',
    color: theme.colors.text.secondary,
    cursor: 'pointer',
    lineHeight: 1,
  }),
  stack: css({
    margin: 0,
    padding: theme.spacing(0.5, 1, 1, 7),
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    fontSize: 11,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  }),
  empty: css({ padding: theme.spacing(2), color: theme.colors.text.secondary }),
});
