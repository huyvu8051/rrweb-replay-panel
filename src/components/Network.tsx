import React, { useMemo, useState } from 'react';
import { useStyles2 } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import type { Row } from '../replay/types';
import { bytes, fmt } from '../replay/fmt';
import { activeIndex } from '../replay/useThrottled';
import { useFollow } from '../replay/useFollow';
import { Details, DetailsToggle } from './Details';

/**
 * The requests, as close to a network panel as the data allows.
 *
 * Two things it will not show, and says so rather than leaving columns that
 * are always empty:
 *
 * The HTTP method, and request or response headers and bodies. Resource
 * Timing does not carry them; DevTools has them because it is the network
 * stack.
 *
 * The phase breakdown and the sizes, for any cross-origin response whose
 * origin does not send `Timing-Allow-Origin`. That is a privacy default,
 * not a gap in this panel.
 */
interface Props {
  rows: Row[];
  currentMs: number;
  onSeek: (ms: number) => void;
  query: string;
  follow: boolean;
}

export function Network({ rows: all, currentMs, onSeek, query, follow }: Props) {
  const styles = useStyles2(getStyles);
  const needle = query.trim().toLowerCase();
  // Matched on the full URL, not the shortened path: searching for a host
  // that every row shares would otherwise find nothing.
  const rows = useMemo(
    () =>
      needle
        ? all.filter((r) => `${r.net?.url ?? ''} ${r.net?.initiator ?? ''} ${r.net?.status ?? ''}`.toLowerCase().includes(needle))
        : all,
    [all, needle]
  );
  const nets = rows.map((r) => r.net!).filter(Boolean);
  const active = useMemo(() => activeIndex(rows.map((r) => r.at), currentMs), [rows, currentMs]);
  const { container, rows: rowEls } = useFollow(active, follow);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  if (!nets.length) {
    return (
      <p className={styles.empty}>{needle ? 'Nothing matches.' : 'No requests in this recording.'}</p>
    );
  }
  const slowest = nets.reduce((m, n) => Math.max(m, n.ms || 0), 1);
  const transferred = nets.reduce((a, n) => a + (n.transfer || n.encoded || 0), 0);
  const anyDetail = nets.some((n) => n.detailed);

  return (
    <>
      <div className={styles.note}>
        {nets.length} requests · {transferred ? `${bytes(transferred)} transferred` : 'sizes hidden'}
        {!anyDetail && (
          <div>These origins send no Timing-Allow-Origin, so the browser zeroes dns/tcp/tls/wait and the sizes.</div>
        )}
        <div>No method and no headers: Resource Timing does not carry them.</div>
      </div>
      <div className={styles.list} ref={container}>
        {rows.map((r, i) => {
          const n = r.net!;
          const slow = (n.ms || 0) >= slowest * 0.6;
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
              <span className={styles.path}>{n.path || n.url}</span>
              <span className={styles.dim}>{n.initiator === 'xmlhttprequest' ? 'xhr' : n.initiator}</span>
              <span className={n.status >= 400 ? styles.bad : styles.ok}>{n.status || '—'}</span>
              <span className={styles.dim}>{n.transfer || n.encoded ? bytes(n.transfer || n.encoded) : '—'}</span>
              <span className={slow ? styles.slow : styles.dim}>{n.ms}ms</span>
              <span className={styles.wf}>
                {n.detailed ? (
                  phases(n).map((p, j) => (
                    <span
                      key={j}
                      title={`${p.name} ${Math.round(p.ms)}ms`}
                      className={styles.phase}
                      style={{ width: `${Math.max(0.5, (p.ms / slowest) * 100)}%`, background: p.colour }}
                    />
                  ))
                ) : (
                  // One flat bar, never six segments of zero width claiming
                  // a breakdown that is not in the data.
                  <span
                    className={styles.phase}
                    style={{ width: `${Math.max(1.5, ((n.ms || 0) / slowest) * 100)}%`, background: slow ? '#d8a757' : '#5fc0d6' }}
                  />
                )}
              </span>
              </button>
              <span className={styles.toggle}>
                <DetailsToggle open={!!open[i]} onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} />
              </span>
              {open[i] && <Details attrs={detailsOf(n)} />}
            </div>
          );
        })}
      </div>
    </>
  );
}

/**
 * Everything the browser was willing to say about one request.
 *
 * Phases appear only when the origin allowed them to be read, with a line
 * saying so when it did not -- six zeroes would read as a measurement
 * rather than as a refusal.
 */
function detailsOf(n: NonNullable<Row['net']>): Array<[string, string]> {
  const out: Array<[string, string]> = [['url', n.url]];
  if (n.status) {
    out.push(['status', String(n.status)]);
  }
  out.push(['duration', `${n.ms}ms`]);
  if (n.initiator) {
    out.push(['initiator', n.initiator]);
  }
  if (n.cache) {
    out.push(['cache', n.cache]);
  }
  if (n.blocking) {
    out.push(['render blocking', n.blocking]);
  }
  if (n.detailed) {
    phases(n).forEach((p) => out.push([p.name, `${Math.round(p.ms)}ms`]));
    if (n.transfer) {
      out.push(['transferred', bytes(n.transfer)]);
    }
    if (n.encoded) {
      out.push(['encoded body', bytes(n.encoded)]);
    }
    if (n.decoded) {
      out.push(['decoded body', bytes(n.decoded)]);
    }
  } else {
    out.push(['breakdown', 'hidden — this origin sends no Timing-Allow-Origin']);
  }
  out.push(['method', 'not available — Resource Timing carries no method']);
  return out;
}

/** Phases in the order a request spends the time in. */
function phases(n: NonNullable<Row['net']>) {
  return [
    { name: 'redirect', ms: n.redirect, colour: '#8a6bbf' },
    { name: 'dns', ms: n.dns, colour: '#6f8fd0' },
    { name: 'tcp', ms: n.tcp, colour: '#d08f3c' },
    { name: 'tls', ms: n.tls, colour: '#c2562f' },
    { name: 'wait', ms: n.request, colour: '#4a9e6f' },
    { name: 'receive', ms: n.response, colour: '#5fc0d6' },
  ].filter((p) => p.ms > 0);
}

const netRowBase = (theme: GrafanaTheme2) => ({
  display: 'grid',
  gridTemplateColumns: '40px minmax(0,1fr) 44px 32px 48px 48px',
  gap: theme.spacing(0.5),
  alignItems: 'center',
  width: '100%',
  textAlign: 'left' as const,
  border: 'none',
  background: 'none',
  color: theme.colors.text.primary,
  cursor: 'pointer',
  padding: theme.spacing(0.75, 1),
  fontFamily: theme.typography.fontFamilyMonospace,
  fontSize: 11,
});

const getStyles = (theme: GrafanaTheme2) => ({
  note: css({
    padding: theme.spacing(1),
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
    borderBottom: `1px solid ${theme.colors.border.weak}`,
  }),
  list: css({ maxHeight: 420, overflowY: 'auto' }),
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
  row: css(netRowBase(theme)),
  toggle: css({ position: 'absolute', right: 0, top: theme.spacing(0.25) }),
  at: css({ color: theme.colors.text.secondary }),
  path: css({ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }),
  dim: css({ color: theme.colors.text.secondary, textAlign: 'right' }),
  ok: css({ color: theme.colors.success.text, textAlign: 'right' }),
  bad: css({ color: theme.colors.error.text, textAlign: 'right' }),
  slow: css({ color: theme.colors.warning.text, textAlign: 'right' }),
  wf: css({ gridColumn: '2 / 7', display: 'flex', height: 4, borderRadius: 2, overflow: 'hidden' }),
  phase: css({ height: '100%' }),
  empty: css({ padding: theme.spacing(2), color: theme.colors.text.secondary }),
});
