import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanelProps, type GrafanaTheme2 } from '@grafana/data';
import { useStyles2, Alert, Combobox, LoadingPlaceholder, Input, IconButton, Tooltip } from '@grafana/ui';
import { css } from '@emotion/css';
import { ReplayOptions } from '../types';
import { assemble } from '../replay/recording';
import { analyse } from '../replay/analyse';
import { fetchChunks, fetchContext } from '../replay/store';
import type { Analysis, Recording, Row } from '../replay/types';
import { useThrottledSetter } from '../replay/useThrottled';
import { Player } from './Player';
import { Console } from './Console';
import { Feed } from './Feed';
import { Network } from './Network';

interface Loaded {
  key: string;
  recordings: Recording[];
  context: Row[];
  error?: string;
}

/** An uninterpolated `$session` means the dashboard has not picked one yet. */
const ready = (store: string, app: string, session: string) =>
  Boolean(store) && Boolean(app) && Boolean(session) && !app.startsWith('$') && !session.startsWith('$');

export function ReplayPanel({ options, width, height, replaceVariables }: PanelProps<ReplayOptions>) {
  const styles = useStyles2(getStyles);
  // Interpolated, so `$app` and `$session` follow the dashboard rather than
  // pinning the panel to one recording.
  const app = replaceVariables(options.app ?? '');
  const session = replaceVariables(options.session ?? '');
  const store = (options.storeUrl ?? '').trim();

  const key = `${store}|${app}|${session}|${options.showContext}`;
  // One state object keyed by what produced it, and only ever set from an
  // async callback. Resetting it synchronously at the top of the effect --
  // which is the obvious way to write this -- cascades a second render on
  // every session change, and React's own lint rule says so.
  const [loaded, setLoaded] = useState<Loaded>({ key: '', recordings: [], context: [] });
  const [picked, setPicked] = useState(0);
  const [tab, setTab] = useState<'feed' | 'console' | 'net'>('feed');
  // One search over whichever list is open, rather than a box per tab --
  // "find in session" is a question about the session, not about a tab.
  const [query, setQuery] = useState('');
  // Following is on by default and can be turned off, because a list that
  // scrolls itself is wrong for anyone reading rather than watching.
  const [follow, setFollow] = useState(true);
  // The playhead, throttled: the player reports it every frame and the
  // lists only need it often enough to move a highlight.
  const [currentMs, setCurrentMs] = useThrottledSetter(250);
  const seekRef = useRef<(ms: number) => void>(() => undefined);
  const onSeeker = useCallback((fn: (ms: number) => void) => {
    seekRef.current = fn;
  }, []);
  const seek = useCallback((ms: number) => seekRef.current(ms), []);
  // Guards a slow fetch for a session the dashboard has already moved on
  // from landing on top of a newer one.
  const wanted = useRef('');

  useEffect(() => {
    wanted.current = key;
    if (!ready(store, app, session)) {
      return;
    }
    fetchChunks(store, app, session)
      .then(async (chunks) => {
        const recordings = assemble(chunks);
        const first = recordings.find((r) => !r.error);
        let context: Row[] = [];
        if (first && options.showContext) {
          context = await fetchContext(
            store,
            app,
            session,
            first.events[0].timestamp,
            first.events[first.events.length - 1].timestamp
          );
        }
        if (wanted.current === key) {
          setLoaded({ key, recordings, context });
          setPicked(0);
        }
      })
      .catch((e: Error) => {
        if (wanted.current === key) {
          setLoaded({ key, recordings: [], context: [], error: e.message });
        }
      });
  }, [key, store, app, session, options.showContext]);

  const fresh = loaded.key === key;
  const recordings = fresh ? loaded.recordings : null;
  const context = fresh ? loaded.context : [];
  const error = fresh ? loaded.error : undefined;
  const rec = recordings?.[picked];
  const analysis: Analysis | null = useMemo(
    () => (rec && !rec.error ? analyse(rec.events) : null),
    [rec]
  );

  if (!store) {
    return <Alert severity="info" title="No replay store configured">Set the store URL in the panel options.</Alert>;
  }
  if (!ready(store, app, session)) {
    return (
      <Alert severity="info" title="Waiting for a session">
        This panel plays {`$app`} / {`$session`}. Pick a session, or set them in the panel options.
      </Alert>
    );
  }
  if (error) {
    return <Alert severity="warning" title="Nothing to play">{error}</Alert>;
  }
  if (!recordings) {
    return <LoadingPlaceholder text="Loading recording…" />;
  }
  if (!recordings.length) {
    return <Alert severity="warning" title="Nothing to play">No readable chunks in this session.</Alert>;
  }

  const nets = context.filter((r) => r.kind === 'network');
  // Console lines stay in the feed as well as having a tab of their own.
  // An error matters in the timeline because of the click before it, and
  // matters in the console without the clicks; DevTools makes the same
  // split.
  const logs = context.filter((r) => r.kind === 'log' || r.kind === 'warn' || r.kind === 'error');
  // Network rows are kept out of the feed: one real session carried 61 of
  // them against 14 of everything else. A feed they outnumber is not a feed.
  const feedRows = [...(analysis?.rows ?? []), ...context.filter((r) => r.kind !== 'network')].sort(
    (a, b) => a.at - b.at
  );
  const wide = width > 900;

  return (
    <div className={styles.wrap} style={{ height }}>
      {recordings.length > 1 && (
        <Combobox
          width={40}
          value={picked}
          onChange={(v) => setPicked(Number(v?.value ?? 0))}
          options={recordings.map((r, i) => ({
            value: i,
            label: `${r.id} · ${r.events.length} events${r.error ? ' · error' : ''}`,
          }))}
        />
      )}
      {rec?.error ? (
        <Alert severity="warning" title="Cannot play this recording">{rec.error}</Alert>
      ) : (
        <div className={wide ? styles.cols : styles.rowsOnly}>
          <Player
            recording={rec!}
            analysis={analysis!}
            context={context}
            width={wide ? width - 390 : width}
            onTime={setCurrentMs}
            onSeeker={onSeeker}
          />
          <div className={styles.side}>
            <div className={styles.tabs} role="tablist">
              {(
                [
                  ['feed', 'activity', 0],
                  ['console', 'console', logs.length],
                  ['net', 'network', nets.length],
                ] as const
              ).map(([id, name, count]) => (
                <button
                  key={id}
                  className={tab === id ? styles.tabOn : styles.tab}
                  onClick={() => setTab(id)}
                  aria-selected={tab === id}
                  role="tab"
                >
                  {name} {count ? count : ''}
                </button>
              ))}
            </div>
            <div className={styles.find}>
              <Input
                value={query}
                onChange={(e) => setQuery(e.currentTarget.value)}
                placeholder="find in session…"
              />
              <Tooltip content={follow ? 'Following playback' : 'Not following playback'}>
                <IconButton
                  name={follow ? 'link' : 'link-broken'}
                  aria-label="Follow playback"
                  onClick={() => setFollow((f) => !f)}
                />
              </Tooltip>
            </div>
            {tab === 'feed' && (
              <Feed rows={feedRows} currentMs={currentMs} onSeek={seek} query={query} follow={follow} />
            )}
            {tab === 'console' && (
              <Console rows={logs} currentMs={currentMs} onSeek={seek} query={query} follow={follow} />
            )}
            {tab === 'net' && (
              <Network rows={nets} currentMs={currentMs} onSeek={seek} query={query} follow={follow} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  wrap: css({ display: 'flex', flexDirection: 'column', gap: theme.spacing(1), overflow: 'auto' }),
  cols: css({ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 370px', gap: theme.spacing(2), alignItems: 'start' }),
  rowsOnly: css({ display: 'flex', flexDirection: 'column', gap: theme.spacing(2) }),
  side: css({
    border: `1px solid ${theme.colors.border.weak}`,
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.primary,
    overflow: 'hidden',
  }),
  tabs: css({ display: 'flex', borderBottom: `1px solid ${theme.colors.border.weak}` }),
  find: css({
    display: 'flex',
    gap: theme.spacing(1),
    alignItems: 'center',
    padding: theme.spacing(1),
    borderBottom: `1px solid ${theme.colors.border.weak}`,
  }),
  tab: css({
    flex: 1,
    border: 'none',
    background: 'none',
    color: theme.colors.text.secondary,
    padding: theme.spacing(1),
    cursor: 'pointer',
    font: theme.typography.bodySmall.fontFamily,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
  tabOn: css({
    flex: 1,
    border: 'none',
    background: 'none',
    color: theme.colors.text.primary,
    padding: theme.spacing(1),
    cursor: 'pointer',
    boxShadow: `inset 0 -2px 0 ${theme.colors.primary.border}`,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
});
