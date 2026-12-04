Only `ci.yml` is kept.

`create-plugin` also scaffolds `bundle-stats`, `is-compatible`, `release`
and `cp-update`. They were removed rather than left red:

- `bundle-stats` compares against an artifact from main that does not exist
  on a repository whose first push *is* main.
- `release` signs and publishes to Grafana's catalog, which this plugin does
  not go through.
- `cp-update` opens PRs to bump the scaffolder.
- `is-compatible` checks against Grafana's latest API. Worth having, and
  worth having green: bring it back when it passes rather than keeping a
  permanently failing badge, which teaches everyone to ignore the badges.
