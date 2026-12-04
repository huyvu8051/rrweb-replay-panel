# Session Replay (rrweb) — Grafana panel

Plays a browser session recorded by
[`@grafana/faro-instrumentation-replay`](https://github.com/grafana/faro-web-sdk)
and stored by [faro-replay-store](https://github.com/huyvu8051/faro-replay-store),
with the errors, console lines, web vitals and network calls from the same
session beside it.

Grafana Cloud Frontend Observability offers session replay as a hosted
feature. The two open-source attempts at the same thing both read the
recording out of Loki; this one reads it from object storage, because
replay is ~99% of the bytes a browser sends and 0% of what an alert fires
on, and a log index is an expensive place to keep it.

## What it shows

**The player** — rrweb-player, so play/pause, seek, 1-8x, skip-inactive and
fullscreen come for free. On top: skip back and forward ten seconds, the
recorded page's title and URL with a copy button, and a share link that
carries the playhead as `?t=` on the dashboard URL.

Share writes the address bar first and tries the clipboard second, because
`navigator.clipboard.writeText` does not merely reject on an unfocused
tab -- it can hang, and the first version of the button then did nothing
and said nothing. The label reports the part that definitely happened and
upgrades if the copy lands.

**Find in session** sits above the tabs and filters whichever list is
open, and **follow playback** can be turned off: the highlight stays, the
list stops scrolling itself away from someone reading it.

**A strip of moments worth jumping to.** Rage and dead clicks, from two
detectors that fail differently. Faro decides in the browser with a wall
clock; this panel decides afterwards from the events and can only judge
what the recording outlived. Measured side by side on one six-second
session: Faro found four dead clicks and the local pass found none, because
every click sat inside the seven seconds a post-hoc detector has to refuse.
Both are shown — Faro's carry the verdict, the local pass carries which
control it was, because Faro reports the raw event target and an icon click
reads as `div`.

**A console tab**, the way a browser's own panel reads it: level filters
with counts, and a stack trace behind a chevron where there is one worth
showing. The lines also stay in the activity feed, deliberately — an error
matters in the timeline because of the click before it, and matters in the
console without the clicks. DevTools makes the same split.

Which levels arrive is the app's decision, not the panel's. Faro disables
`debug` and `trace` by default, and `log` unless the app re-enables it;
a level the app does not send looks exactly like a quiet session from
here, so the empty state says so rather than showing nothing.

`console.error` arrives as an exception rather than a log, so the error
level holds entries nothing ever threw.

**An activity feed** — navigations, clicks, inputs, scroll bursts, plus the
exceptions, console lines and web vitals the store fetches from Loki. One
list rather than tabs: watching a replay, the question is what happened
next, not which subsystem recorded it.

**View event details** on every row in every tab, behind the same chevron
and rendered by the same component — a click opens the element, the node
it landed on and whether it was judged for rage or dead; a navigation
opens the full href the row shortened; a request opens its phases, sizes
and cache state. An input opens which field it was and says the value is
masked, because it is and re-deriving it here would undo that.

Where something is not available the details say so rather than omitting
the row — a request shows `method: not available` and, cross-origin,
`breakdown: hidden`. An absent field reads as a gap in this panel; a
stated one reads as a limit of the data, which is what it is.

**A network tab** — path, initiator type, status, size, duration, and a
waterfall. Separate from the feed because one real session carried 61
requests against 14 of everything else.

## What it does not show, and will not

The HTTP **method**, and request or response headers and bodies. Resource
Timing does not carry them; DevTools has them because it is the network
stack. The panel says so rather than leaving columns that are always empty.

The **phase breakdown and sizes** for a cross-origin response whose origin
does not send `Timing-Allow-Origin`. That is a browser privacy default, not
a gap here. Measured before and after adding the header to one backend: the
breakdown went from 0 of 27 requests to 20 of 27, and the sizes from hidden
to 29KB.

Also not DevTools' **Initiator** column, which names the line of script that
fired a request. What is shown is `initiatorType` — fetch, xhr, script, img.

## Options

| | |
|---|---|
| Replay store URL | base URL of faro-replay-store, e.g. `https://replay.opendiy.vn` |
| App | app name, or a dashboard variable such as `$app` |
| Session | session id, or `$session` |
| Show errors, console and network | asks the store for the rest of the session |

Variables are the point: a table of sessions sets them with a data link and
this panel plays whatever the dashboard is pointing at.

The panel fetches from the store directly rather than through a datasource,
because the chunks are objects in S3-compatible storage and no datasource
can reach them. The consequence is worth stating: requests carry no Grafana
credential, so the store's own access control is the only one in play.

## The logic is shared, not forked

`src/replay/recording.ts` and `src/replay/analyse.ts` are ports of the pure
modules in faro-replay-store, which is where they were written and
measured. They are held to the same 30 tests, because a port that is not
held to the original's tests is a fork that drifts in silence.

## Development

```sh
npm install
npm run dev          # build and watch
docker compose up    # a Grafana with the plugin and a dashboard
```

Then open <http://localhost:3000/d/rrweb-replay> and paste a session id into
the Session variable. Ids come from `GET /sessions` on the store.

```sh
npm run typecheck && npm run lint && npm test
```
