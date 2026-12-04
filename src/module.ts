import { PanelPlugin } from '@grafana/data';
import { ReplayOptions } from './types';
import { ReplayPanel } from './components/ReplayPanel';

export const plugin = new PanelPlugin<ReplayOptions>(ReplayPanel).setPanelOptions((builder) =>
  builder
    .addTextInput({
      path: 'storeUrl',
      name: 'Replay store URL',
      description: 'Base URL of faro-replay-store, e.g. https://replay.opendiy.vn',
      defaultValue: '',
    })
    .addTextInput({
      path: 'app',
      name: 'App',
      // Variables are the point: a table of sessions sets them with a data
      // link, and this panel plays whatever the dashboard is pointing at.
      description: 'App name, or a dashboard variable such as $app',
      defaultValue: '$app',
    })
    .addTextInput({
      path: 'session',
      name: 'Session',
      description: 'Session id, or a dashboard variable such as $session',
      defaultValue: '$session',
    })
    .addBooleanSwitch({
      path: 'showContext',
      name: 'Show errors, console and network',
      description: 'Asks the store what else happened during the session',
      defaultValue: true,
    })
);
