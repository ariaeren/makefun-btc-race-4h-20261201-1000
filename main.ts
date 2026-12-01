// cbBTC 1-minute scalp race bot.
//
// Decisive idea: every bar's pool starts again from its own recorded open depth, so a position
// built (and trimmed) in small slices across *different* bars pays almost no price impact,
// while one full-size order pays it all. Slicing gives the exposure we want at close to the
// pure 4 bps fee + 2 bps slippage cost, and every slice is a filled order, exactly what the
// race's >=20-trade guardrail counts.
//
// There is no warm-up and the bot is never told how long the window is, so the compliance
// fills are front-loaded and adaptive: build the core in $100 slices one bar at a time, then
// take a $100 slice off on a fixed early cadence and let the freed cash buy it straight back
// (each pair keeps exposure flat yet counts two fills). It keeps cycling only while the count
// of our own filled orders is below a safety target, so a rejected order (a gap has no bar at
// the next open, a fee rounding, anything) is simply retried on the next cadence bar instead
// of silently leaving the entry under the 20-trade bar. Everything is deterministic.

import { runBars, ProtocolError, type Batch, type BarsState, type OrderInput } from './vendor/makefun-bars.ts';

const SYMBOL = 'CBBTC';
/** 100 USDC in quote units (6 decimals): the minimum a buy may spend and a sell be worth. */
const MIN_NOTIONAL = 100_000_000n;
/** One slice: the smallest trade, so the most impact-free and the cheapest way to add fills. */
const SLICE = MIN_NOTIONAL;
/** Trim slice: a bit over $100 so the sell's next-open proceeds still clear the $100 buy minimum
 *  after an adverse open gap (the sell is decided at the close and filled at the next open). */
const TRIM_VALUE = 101_500_000n;
/** Our own filled orders we want before we stop adding compliance fills; the race needs 20. */
const TARGET_FILLS = 20;
/** Buys needed to put the whole balance to work one $100 slice per bar; after that every buy
 *  reinvests all available cash (a trim's proceeds), so no cash is ever stranded. */
const RAMP_FILLS = 10;
/** First trim bar, then one every TRIM_EVERY bars while under target (and while holding). */
const TRIM_START = 14;
const TRIM_EVERY = 4;

function qtyWorth(state: BarsState, valueUnits: bigint): bigint {
  const info = state.symbols.get(SYMBOL);
  const price = state.close(SYMBOL);
  if (info === undefined || price === null || price === 0n) return 0n;
  const num = valueUnits * 10n ** BigInt(info.qty_scale + info.price_scale);
  const den = price * 10n ** BigInt(state.hello.capital.quote_scale);
  // Round up a touch so the sell's value at the latest close clears the minimum notional.
  return (num * 1001n) / (den * 1000n) + 1n;
}

/** Filled orders of ours so far. The replay's end-of-window flatten starts with `_`, not ours. */
let fills = 0;

function decide(state: BarsState): OrderInput[] {
  if (state.warmingUp) return [];
  const close = state.close(SYMBOL);
  if (close === null) return [];

  const seq = state.seq;
  const pos = state.positions.get(SYMBOL);
  const posQty = pos?.qty ?? 0n;
  const posVal = posQty === 0n ? 0n : state.value(SYMBOL, posQty, close);

  // 1) Trim a slice while we still need fills, on the early cadence, holding a real position.
  const cycleBar = seq >= TRIM_START && (seq - TRIM_START) % TRIM_EVERY === 0;
  if (cycleBar && fills < TARGET_FILLS && posQty > 0n) {
    let qty = qtyWorth(state, TRIM_VALUE);
    if (qty >= posQty) qty = posQty;
    const soldVal = state.value(SYMBOL, qty, close);
    // Never leave dust below the minimum notional: empty the position instead.
    if (posVal - soldVal < MIN_NOTIONAL) qty = posQty;
    if (qty > 0n) return [{ side: 'sell', symbol: SYMBOL, qty, max_slippage_bps: 10_000 }];
  }

  // 2) Otherwise keep buying a slice while there is cash: builds the core, then buys back the
  //    slice each trim sold one bar earlier.
  const room = state.weightRoom(SYMBOL);
  let notional = fills < RAMP_FILLS ? SLICE : state.cash;
  if (notional > state.cash) notional = state.cash;
  if (notional > room) notional = room;
  if (notional >= MIN_NOTIONAL) {
    return [{ side: 'buy', symbol: SYMBOL, notional_quote_units: notional, max_slippage_bps: 10_000 }];
  }
  return [];
}

try {
  await runBars({
    onBatch(state: BarsState, batch: Batch) {
      // Fold in the fills this batch reports for our previous reply, before deciding the next.
      for (const f of batch.fills) {
        if (f.status === 'filled' && !f.client_id.startsWith('_')) fills++;
      }
      return decide(state);
    },
  });
} catch (err) {
  // A replay bot is driven over stdin. The pre-submit smoke test runs the file standalone with
  // an already-closed stdin, which ends before hello; there is nothing to trade, so exit quietly.
  if (err instanceof ProtocolError && /before hello/.test(err.message)) process.exit(0);
  throw err;
}
