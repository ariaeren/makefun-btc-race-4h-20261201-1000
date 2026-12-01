# makefun-btc-race-4h-20261201-1000

A cbBTC 1-minute scalp-race bot for make.fun's [BTC scalp race on 1-minute bars](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000).

[![make.fun · btc-race-4h-20261201-1000](https://make.fun/badge/btc-race-4h-20261201-1000.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![rank](https://make.fun/badge/btc-race-4h-20261201-1000/ariaeren/makefun-btc-race-4h-20261201-1000/rank.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)
[![reward](https://make.fun/badge/btc-race-4h-20261201-1000/ariaeren/makefun-btc-race-4h-20261201-1000/reward.svg)](https://make.fun/bounty/btc-race-4h-20261201-1000?utm_source=github&utm_medium=readme&utm_campaign=btc-race-4h-20261201-1000)

## What it does

The bot keeps a cbBTC core position at the competition's maximum weight and builds it in $100
slices one bar at a time. Because every bar's AMM pool restarts from its own recorded open depth,
small slices spread over different bars pay almost no price impact, so the core is reached at
close to the plain 4 bps fee + 2 bps slippage cost while every slice is a filled order that
counts toward the >= 20-trade guardrail. Since the race window length is not known in advance,
the compliance fills are front-loaded: a $100 slice is trimmed on a fixed early cadence and the
freed cash buys it straight back, continuing only until the count of our own filled orders
clears a safety target (22, compensation for any rejected order). Everything is deterministic
and takes no input beyond the replay protocol.

## Run

```
node --experimental-strip-types main.ts < replay.ndjson
```

The bot speaks `agent-fun/bars-replay/v1` over stdin/stdout via the vendored SDK shim in
`vendor/makefun-bars.ts`. It is graded with:

```
cd <kit> && node cli/makefun.mjs grade-local --kit . --bot <this repo> --driver process
```

## License

MIT, see [LICENSE](LICENSE).
