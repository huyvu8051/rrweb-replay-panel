export interface ReplayOptions {
  /** Base URL of faro-replay-store, e.g. https://replay.opendiy.vn */
  storeUrl: string;
  /** App name, or a dashboard variable such as `$app`. */
  app: string;
  /** Session id, or a dashboard variable such as `$session`. */
  session: string;
  /** Ask the store what else happened during the session. */
  showContext: boolean;
}
