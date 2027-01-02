# MomentumVelo early-jump research v0 — 2027-01-02
Status: experimental / offline / not a public signal. Existing application files,
production and existing detector models are untouched.

## Scientific rationale and limitations
- "Predicting intraday jumps in stock prices using liquidity measures
  and technical indicators", Journal of Forecasting 40 (2021), 416–438,
  https://ideas.repec.org/a/wly/jforec/v40y2021i3p416-438.html :
  evaluates arrival and direction in following 5-minute intervals from level-2
  data on 1,271 Shenzhen stocks. This is the closest target discovered; evidence
  at that horizon is not proof of daily or retail-actionable prediction.
- Xu et al., "Ascertaining price formation in financial markets with machine
  learning: Evidence from Chinese stocks",
  https://doi.org/10.1016/j.pacfin.2025.103029 : engineered order book features
  and transition/persistence regimes; candidate for separately licensed L2 data.
- Cont, Kukanov, Stoikov, https://arxiv.org/abs/1011.6402 : short-term relation
  between order-flow imbalance and price changes dependent on depth. Not proof
  of future jump prediction. Actual imbalance requires order/trade data.
- Zhang, Zohren, Roberts, DeepLOB, https://arxiv.org/abs/1808.03668 : benchmark
  direction prediction on limit order books, including London stocks.
- Huth and Abergel, https://doi.org/10.1016/j.jempfin.2014.01.003 :
  lead/lag across instruments, especially for strong moves; observed predictive
  signal was not enough for a naive market-order strategy because of spread.
- Johnson, Medeiros, Paye, https://doi.org/10.1016/j.finmar.2022.100708 :
  jump incidence varies; unexpected news limits predictability.

## Frozen initial candidate (before new market input)
Original two-stage L2-regularized logistic baseline with price/volume only.
The first stage estimates the score for a timely directional barrier crossing;
the second estimates conditional upside versus downside. Scores are not
validated calibrated probabilities. Do not equate candle position or trading
volume with buy/sell imbalance. Future distinct candidates should compare
genuine signed order flow, depth, lead/lag and public point-in-time catalysts
where data are authorized and synchronized. This v0 does not implement these.

Daily-bar initial specification, 20-bar lookback, 5 future bars, 3% upper
and lower barriers relative to the origin's close. A recent 3-bar range over
75% of the barrier disqualifies an alert. First hit in the next bar is 'too
soon'; same-bar double hits (after the minimum wait) are ambiguous. A timely
directional hit requires a first crossing in bars 2–5. The minimum lead is
one complete intervening bar, ignoring feed/processing latency. Lead is to
the threshold observation, NOT evidence of time before a price move starts.
No inference about intra-bar ordering. Do not label all price barrier hits
statistical jumps. Fixed grid stride 6, no overlapping outcome windows, and
fit/calibration/test cuts purge outcomes that cross cut boundaries. Metrics
count missed and excluded targets, and count immediate/ambiguous alerts as
false for this specific objective. Calibration grid and class-support gates
are fixed in source; if training support or calibration minimums fail, stop
or abstain, never force a signal. Compare momentum3, eligible always-up,
eligible always-down, and no alert on identical windows.

## Real experiment procedure — not executed
1. Specify instrument universe (tradable assets), source/license, data
   resolution, calendar, timestamp convention, corporate actions, cut dates
   (training/calibration/untouched evaluation), source hashes and independent
   prospective collection plan before accessing reserved records. Do not
   reuse TAIEX 2026 as untouched evidence. This code does not perform
   calendar checks, corporate-action adjustments, license verification or
   point-in-time cross-asset alignment; these are mandatory upstream.
2. Use eligible real, authorized OHLCV; no synthetic/demo/personal-use-only
   data for market claims. Validate missing sessions, split adjustment, data
   version, and true traded volume. Do not send raw series to GitHub.
3. For each predeclared daily instrument, input a local private JSON file
   with numeric millisecond timestamps for completed bars, ISO-date calendars
   translated to those timestamps, and bounds:
   {"bars":[{"t":1700000000000,"open":100,"high":101,"low":99,"close":100,
   "volume":12345}],"bounds":{"calStart":1700000000000,
   "testStart":1710000000000,"endExclusive":1720000000000}}
   The example is illustrative, not a valid complete dataset. Fit on pre-cal
   only; select thresholds on cal only; scores on untouched holdout. Run
   `node early-jump.cjs /private/input.json`. Console outputs aggregates
   and input/code hashes, never individual rows.
4. Predeclare dates and assets; do not compare and select thresholds, assets
   or horizons using holdout. Require a meaningful independent sample (at
   least 100 test windows, 10 timely targets and 10 alerts per direction),
   positive relative improvement versus momentum3 in each direction (at
   least 5 percentage points precision uplift; report unresolved/undefined
   comparisons as inconclusive), >=15% recall in each direction including
   excluded targets, and report baseline coverage, false alerts, costs /
   feasible execution and regime stability. These are exploratory criteria,
   not statistical proof. No profitability claim without a separate
   execution study. Report uncertainty; confirm across new markets/assets
   and then in silent prospective evaluation with no real orders or alerts.
5. Freeze a new distinct protocol if testing intraday L2, new horizons, or
   alternative targets. Do not pool incompatible instruments/time horizons,
   force direction or infer that a daily bar hit was a genuine price jump.

## Software checks
`node --test early-jump.test.cjs` — 8 tests; synthetic fixtures only. They
validate prefix-only features, embargo boundaries, labels, two-stage
abstention, aggregate metrics, fit/calibration determinism and execution.
No predictive result, real historical data, expenses or production changes.
