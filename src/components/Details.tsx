import React from 'react';
import { useStyles2, IconButton } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';

/**
 * One row's attributes, opened.
 *
 * Shared by all three tabs so "view event details" means the same thing
 * and looks the same wherever it is used -- the console grew its own
 * stack-trace expander first, and two spellings of one idea is how panels
 * start feeling assembled rather than designed.
 */
export function Details({ attrs, text }: { attrs?: Array<[string, string]>; text?: string }) {
  const styles = useStyles2(getStyles);
  if (!attrs?.length && !text) {
    return null;
  }
  return (
    <div className={styles.wrap}>
      {attrs?.length ? (
        <dl className={styles.list}>
          {attrs.map(([k, v]) => (
            <React.Fragment key={k}>
              <dt className={styles.key}>{k}</dt>
              <dd className={styles.value}>{v}</dd>
            </React.Fragment>
          ))}
        </dl>
      ) : null}
      {text ? <pre className={styles.pre}>{text}</pre> : null}
    </div>
  );
}

/** The control that opens it, so every tab uses the same affordance. */
export function DetailsToggle({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <IconButton
      name={open ? 'angle-down' : 'angle-right'}
      size="sm"
      aria-label={open ? 'Hide event details' : 'View event details'}
      tooltip={open ? 'Hide event details' : 'View event details'}
      onClick={onClick}
    />
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  wrap: css({
    padding: theme.spacing(0.5, 1, 1, 5),
    background: theme.colors.background.canvas,
  }),
  list: css({
    display: 'grid',
    gridTemplateColumns: 'minmax(70px, auto) minmax(0, 1fr)',
    gap: theme.spacing(0.25, 1),
    margin: 0,
  }),
  key: css({
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    fontSize: 11,
  }),
  value: css({
    margin: 0,
    fontFamily: theme.typography.fontFamilyMonospace,
    fontSize: 11,
    overflowWrap: 'anywhere',
  }),
  pre: css({
    margin: theme.spacing(0.5, 0, 0),
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    fontSize: 11,
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
  }),
});
