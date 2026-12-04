import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useStyles2, Button, IconButton, Tooltip } from '@grafana/ui';
import { css } from '@emotion/css';
import type { GrafanaTheme2 } from '@grafana/data';
import rrwebPlayer from 'rrweb-player';
import 'rrweb-player/dist/style.css';
import type { Analysis, Recording, Row } from '../replay/types';
import { fmt } from '../replay/fmt';
import { pageOf } from '../replay/page';

interface Props {
  recording: Recording;
  analysis: Analysis;
  context: Row[];
  width: number;
  /** Called with the playhead position, so the lists can follow it. */
  onTime: (ms: number) => void;
  /** Handed back so a row click can move the playhead. */
  onSeeker: (seek: (ms: number) => void) => void;
}

/**
 * rrweb-player, plus a strip of the moments worth jumping to.
 *
 * The markers come from both detectors. Faro decides in the browser with a
 * wall clock and is the authority; the local analysis decides afterwards
 * from the events and can only judge what the recording outlived. Measured
 * side by side on one six-second session: Faro found four dead clicks and
 * the local pass found none, because every click sat inside the seven
 * seconds a post-hoc detector has to refuse.
 */
export function Player({ recording, analysis, context, width, onTime, onSeeker }: Props) {
  const styles = useStyles2(getStyles);
  const host = useRef<HTMLDivElement>(null);
  const player = useRef<any>(null);

  useEffect(() => {
    if (!host.current) {
      return;
    }
    host.current.innerHTML = '';
    lastTime.current = 0;
    player.current = new rrwebPlayer({
      target: host.current,
      props: {
        events: recording.events as any,
        width: Math.max(280, Math.min(width - 24, 1120)),
        autoPlay: false,
        skipInactive: true,
        showController: true,
        mouseTail: false,
      },
    });
    player.current.addEventListener('ui-update-current-time', (e: any) => {
      const ms = typeof e?.payload === 'number' && e.payload >= 0 ? e.payload : 0;
      lastTime.current = ms;
      onTime(ms);
    });

    return () => {
      try {
        player.current?.$destroy();
      } catch {
        // A player that will not tear down cleanly must not take the panel
        // with it on every re-render.
      }
      player.current = null;
    };
    // `onTime` is in here and is required to be stable -- the panel
    // memoises it. A new function each render would tear the player down
    // and rebuild it on every frame it reported.
  }, [recording, width, onTime]);

  /// The playhead, as last reported by the player.
  ///
  /// Not `getReplayer().getCurrentTime()`, which was the first attempt:
  /// before anything has been played it returns a number derived from the
  /// wall clock, and sharing produced `t=-1796358582996`. The value the
  /// player emits is the one the controls and the lists already agree on.
  const lastTime = useRef(0);
  const now = useCallback(() => lastTime.current, []);

  const seek = useCallback((ms: number) => {
    try {
      player.current?.goto(Math.max(0, ms));
    } catch {
      // Seeking a player that has gone away is not worth an error boundary.
    }
  }, []);

  // Published upward once, so the feed and the network list can move the
  // playhead without either of them knowing what a player is.
  useEffect(() => {
    onSeeker(seek);
  }, [onSeeker, seek]);

  // A shared link lands on the moment it was taken from. `t` rides on the
  // dashboard URL alongside the variables, so one link carries the session
  // and the position without a second mechanism.
  useEffect(() => {
    const t = Number(new URLSearchParams(window.location.search).get('t'));
    if (Number.isFinite(t) && t > 0) {
      seek(t);
    }
  }, [recording, seek]);

  // `null` is idle; the string is what just happened, shown for a moment.
  const [said, setSaid] = useState<string | null>(null);
  const say = (what: string) => {
    setSaid(what);
    setTimeout(() => setSaid(null), 2500);
  };

  /// Copy, and always say what happened.
  ///
  /// Three outcomes, and the first version handled one. `writeText`
  /// rejects when the document is not focused -- but it can also simply
  /// never settle, which is what Chrome does for an unfocused tab, and the
  /// button then sat there having done nothing and said nothing. The race
  /// against a timeout removes the silent case.
  const copy = (text: string, ok: string) => {
    if (!navigator.clipboard?.writeText) {
      say('Clipboard unavailable');
      return;
    }
    const timeout = new Promise<'timeout'>((r) => setTimeout(() => r('timeout'), 1500));
    Promise.race([navigator.clipboard.writeText(text).then(() => 'ok' as const), timeout]).then(
      (outcome) => say(outcome === 'ok' ? ok : 'Clipboard blocked — select it instead'),
      () => say('Clipboard blocked — select it instead')
    );
  };

  /// Put the moment in the address bar first, then try the clipboard.
  ///
  /// The link exists whether or not the copy is allowed: the URL in the
  /// bar is the shareable thing and the clipboard is a convenience on top.
  /// Saying so immediately means the button always reports something true,
  /// even when the clipboard never answers.
  const share = () => {
    const url = new URL(window.location.href);
    url.searchParams.set('t', String(Math.round(now())));
    window.history.replaceState(null, '', url.toString());
    say('Link in address bar');
    copy(url.toString(), 'Copied');
  };

  const page = pageOf(recording.events);

  const marks = [
    ...analysis.rage.map((r) => ({ at: r.at, kind: 'rage' as const, title: `${r.count} clicks in a row` })),
    ...analysis.dead.map((d) => ({ at: d.at, kind: 'dead' as const, title: 'click with no response' })),
    ...context
      .filter((r) => r.kind === 'rage' || r.kind === 'dead')
      .map((r) => ({ at: r.at, kind: r.kind as 'rage' | 'dead', title: `Faro: ${r.text}` })),
  ];

  return (
    <div>
      {(page.title || page.url) && (
        <div className={styles.header}>
          {page.title && <span className={styles.pageTitle}>{page.title}</span>}
          {page.url && (
            <>
              <span className={styles.pageUrl} title={page.url}>
                {page.url}
              </span>
              <Tooltip content={said ?? 'Copy URL'}>
                <IconButton
                  name={said === 'URL copied' ? 'check' : 'copy'}
                  aria-label="Copy URL"
                  size="sm"
                  onClick={() => copy(page.url!, 'URL copied')}
                />
              </Tooltip>
            </>
          )}
        </div>
      )}
      <div ref={host} className={styles.stage} />
      <div className={styles.controls}>
        <Button size="sm" variant="secondary" icon="backward" onClick={() => seek(now() - 10000)}>
          10s
        </Button>
        <Button size="sm" variant="secondary" icon="forward" onClick={() => seek(now() + 10000)}>
          10s
        </Button>
        <Button
          size="sm"
          variant="secondary"
          icon={said === 'Copied' ? 'check' : 'share-alt'}
          onClick={share}
        >
          {said ?? 'Share this moment'}
        </Button>
      </div>
      {marks.length > 0 && analysis.duration > 0 && (
        <>
          <div className={styles.markers}>
            {marks.map((m, i) => (
              <button
                key={i}
                type="button"
                title={`${m.title} @ ${fmt(m.at)}`}
                aria-label={`${m.title} at ${fmt(m.at)}`}
                className={m.kind === 'rage' ? styles.rage : styles.dead}
                // Clamped: a verdict Faro reached after its own timeout can
                // land past the last frame, and an unclamped marker walks
                // off the strip.
                style={{ left: `${Math.max(0, Math.min(100, (m.at / analysis.duration) * 100))}%` }}
                onClick={() => seek(m.at)}
              />
            ))}
          </div>
          <div className={styles.legend}>
            <span className={styles.rageKey} /> rage click
            <span className={styles.deadKey} /> dead click
          </div>
        </>
      )}
    </div>
  );
}

const getStyles = (theme: GrafanaTheme2) => ({
  header: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    padding: theme.spacing(0, 0, 1),
    minWidth: 0,
  }),
  pageTitle: css({ fontWeight: theme.typography.fontWeightMedium, flex: 'none' }),
  pageUrl: css({
    color: theme.colors.text.secondary,
    fontFamily: theme.typography.fontFamilyMonospace,
    fontSize: theme.typography.bodySmall.fontSize,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
    minWidth: 0,
  }),
  controls: css({ display: 'flex', gap: theme.spacing(1), marginTop: theme.spacing(1), flexWrap: 'wrap' }),
  stage: css({ overflowX: 'auto' }),
  markers: css({
    position: 'relative',
    height: 20,
    marginTop: theme.spacing(1),
    borderRadius: theme.shape.radius.default,
    background: theme.colors.background.secondary,
  }),
  rage: css({
    position: 'absolute',
    top: 3,
    width: 3,
    height: 14,
    border: 'none',
    padding: 0,
    cursor: 'pointer',
    borderRadius: 2,
    background: theme.colors.error.main,
  }),
  dead: css({
    position: 'absolute',
    top: 3,
    width: 3,
    height: 14,
    border: 'none',
    padding: 0,
    cursor: 'pointer',
    borderRadius: 2,
    background: theme.colors.warning.main,
  }),
  legend: css({
    display: 'flex',
    alignItems: 'center',
    gap: theme.spacing(1),
    marginTop: theme.spacing(0.5),
    color: theme.colors.text.secondary,
    fontSize: theme.typography.bodySmall.fontSize,
  }),
  rageKey: css({ width: 8, height: 8, borderRadius: 2, background: theme.colors.error.main }),
  deadKey: css({ width: 8, height: 8, borderRadius: 2, background: theme.colors.warning.main, marginLeft: 8 }),
});
