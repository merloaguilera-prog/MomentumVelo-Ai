# MomentumVelo: reproducible offline execution research

**Experimental, unvalidated; never connected to live alerts or trading.**
Do not interpret software tests as predictive evidence.

## Frozen input

Use a dedicated local directory containing one CSV per asset and a JSON manifest.
The script does not download data or infer rights. Obtain data from a legitimate
source permitting the intended research, check corporate-action treatment,
market calendars, coverage and point-in-time validity, and record those checks.
Do not upload third-party raw market data to the app or repository without rights.

CSV is intentionally a small canonical format:

    date,open,close,volume

or:

    date,open,high,low,close,volume

Use plain decimal numbers, positive prices, nonnegative volume, strict ascending
unique YYYY-MM-DD dates, 100–10,000 rows per asset, completed daily bars only,
and consistent price/volume definitions. No synthetic prices to fill missing
data. Missing days, rights, symbol identity, and adjustment policy still require
external verification. The source manifest identifies a single shared evaluation
start date; each asset begins at its first trading bar on or after that date.
The tool requires a full lookback before the first origin and at least 30 future
bars after it. Sessions are counted as rows, not calendar days.

Example manifest (replace every placeholder; the hash must be the actual SHA-256):

    {
      "version": 1,
      "mode": "historical",
      "asOf": "2026-12-20",
      "evaluationStart": "2025-01-02",
      "assets": [{
        "symbol": "EXAMPLE",
        "file": "example.csv",
        "sha256": "<64 lowercase hexadecimal characters>",
        "source": "https://example.invalid/replace-with-verified-source",
        "permission": "<actual licence/permission reference and scope>",
        "priceBasis": "consistent-adjusted"
      }]
    }

For generated fixtures, explicitly use mode and priceBasis "synthetic".
For historical data, priceBasis must be "consistent-adjusted" or
"raw-no-corporate-actions", meaning a documented check, not an assertion that
the program automatically detects splits, dividends, missing sessions or
other corporate events. The manifest asOf is an exclusive UTC-date cutoff;
the latest data date must be earlier. The tool rejects altered CSV bytes,
duplicate content hashes/symbols and paths outside the manifest directory.

Calculate the hash with:

    sha256sum example.csv

Before examining outcomes, record the manifest hash, exact code commit, asset
universe, evaluation cutoff, inclusion criteria and source checks outside the
data file. This is a research procedure, not enforced preregistration. A hash
establishes byte identity, not integrity of the original provider or independence
of the evaluation. A snapshot of old data is not prospective evidence.

## Run

    node scripts/research-execution-cli.cjs /path/to/manifest.json > report.json
    node --test tests/research-execution-cli.test.js

The CLI reuses the established experimental candidate, default configuration
(20-bar lookback, five-bar horizon, 3% target, proximity 1%, relative volume
1.5) and fixed execution cost scenarios (0, 10, 25 and 50 basis points per side).
Entry is at the next open; exit is the fixed-horizon close. No selection of
parameters or offsets after observing results.

Inspect offset 0 as the **primary** grid. Other offsets are sensitivity analyses
with overlapping outcomes, not extra independent samples. Asset reports also
remain separate; correlated stock and index movements cannot be pooled as
independent evidence. Read counts as well as precision/recall, including false
alarms, missed movements, volume and volatility strata. Compare the candidate
with momentum3, alwaysUp, alwaysDown and noSignal in exactly the same windows.

Results are sums of entry-notional returns, not portfolio performance.
Each model and baseline now reports an explicit execution policy:
- `longOnly` is the primary execution accounting. Up signals simulate a long
  entry and exit, and down signals are counted as alerts, not trades. Down
  target classification remains intact (including false alarms and misses).
- `hypotheticalShort` is separate diagnostic accounting, not an available
  trade. It reports trade count, gross returns, borrowed calendar days and
  net returns for every existing transaction cost and fixed hypothetical
  borrowing surcharge of 0, 5 or 20 basis points per calendar day, inclusive
  of the entry and exit dates (so a Friday to Monday window charges four days).
  Surcharges apply to fixed entry notional without compounding. The rates
  are stress tests, not observed loan rates or derivatives funding.
- Legacy top-level strategy fields `trades`, `grossSum` and `netSum` remain
  friction-only bidirectional diagnostics for compatibility. They exclude
  borrowing, cannot be called executable performance, and are not the
  primary policy. Do not mix them with the new long-only return columns.
- `targetCounts` reports up-only, down-only, both and neither separately
  so that ambiguous whipsaw windows are visible. The confusion matrices are
  still inclusive per direction, whereas the adaptive learner labels the
  two-target windows neutral. This is intentional and makes differences
  in what the metrics and training labels mean explicit.

The stress scenarios do not establish short availability or actual costs:
rates and funding cash flows, collateral, liquidation, dividends, execution
delays, spread, impact and taxes are not modelled. No calibrated probability
or investment recommendation is implied.

## Before any live integration

Require independent, representative market datasets, a frozen holdout and
prospective evaluation using only values known at each origin. Inspect source
rights and corporate actions independently. Compare out-of-sample results with
simple baselines, costs, false alarms, missed opportunities, sample sizes,
uncertainty and market regimes. Run the entire application's CI before any
integration. Keep experimental outputs out of the public app until validated
and separately authorised.

## Alternative hypothesis: adaptive-analogs-v1

The same manifest now evaluates a second original research candidate in
`assets[].adaptiveAudit`, alongside the existing range/volume rule. It compares
six bounded, scale-normalized features (three-bar and ten-bar price momentum,
current open-to-close movement, position within the trailing close range,
relative volume and trailing volatility) with past examples. Each example's
label is a next-open target reached by future closes; examples hitting both
targets or neither vote neutral. The model learns only from labels resolved
on or before the current close. Historical outcome windows are spaced by the
horizon and the rolling sample contains at most 120 such windows; features
may still overlap and observations are not statistically independent.

The parameters are fixed before market evaluation: minimum 40 valid examples,
15 nearest examples within distance 1.5, 10 same-direction votes and a
five-vote advantage over the opposite direction. These heuristic thresholds
are unvalidated. In the absence of support, the model abstains; vote counts
are not calibrated probabilities. The CLI reports decision reasons for each
offset separately. The minimum prehistory for learning with the default
20/5-bar settings is 220 prior bars, and may be longer if data is invalid.
Do not compare learner precision without also inspecting missed moves and
abstentions. Training may use resolved earlier evaluation windows in this
walk-forward procedure; it must never use unresolved or future outcomes.

Both candidates are evaluated on the identical frozen origins, targets,
costs and simple baselines. Do not select the better model on this same
holdout and then claim independent efficacy; retain a further untouched
period and prospective evaluation. The tests deliberately generate recurring
synthetic up/down patterns, flat histories, missing data and future
perturbations. Success demonstrates algorithmic behavior only; it is not
market accuracy or a claim of profitability.

## 2026-12-24 laboratory checkpoint

The six anticipation/research test files pass locally (52 tests on Node 24).
The seeded negative control uses 1,000 generated daily bars, an evaluation
start of 2021-01-01, and the same fixed default settings. On the primary grid
of 126 windows, the range/volume rule gives no alerts and the learner gives
six false alarms (one up, five down), zero true positives; it misses 59 up
targets and 48 down targets. The target windows are 53 up-only, 42 down-only,
6 both and 25 neither. This is deliberately synthetic, not an estimate of
actual trading performance. See the regression in the CLI tests to reproduce
the figures. No model parameters changed.

Historical evaluation remains blocked: a read-only request to the documented
Reirex daily candle endpoint produced HTTP 503 for BTC, ETH and SOL; the official
Kaggle file-specific download for the declared CC0 stock dataset returned
HTTP 404 (the catalog endpoint did respond). Neither response provides usable,
verified historical bars. Do not retry the same endpoints repeatedly or
substitute synthetic volumes. For any alternative source, preserve the
permission evidence and acquisition record, check market/session coverage,
price adjustments and volume basis, then run the existing CLI with the
frozen manifest. Never commit raw third-party data or publish experimental
signals. A retrospective run, even on valid historical files, does not
replace a timestamped prospective test. For prospective testing, record
each origin, the input history hash, exact code commit and both fixed
decisions in private timestamped storage before the next open; later compare
only resolved windows and reconcile against the same primary policy.

## 24 December follow-up: published price-index input

For a non-tradable market index, use explicit manifest declarations:
`priceBasis: "published-price-index"`, `instrumentType: "non-tradable-index"`,
`volumeBasis: "market-wide-share-volume-proxy"`. These are not adjusted
equity prices or true instrument volume. The report marks all index return
diagnostics non-executable; neither simulated longs nor shorts imply a
tradable investment. Cash distributions of constituents can affect a
published price index; do not describe it as a total-return index.

The offline importer `scripts/research-import-twse.py` prepares a TAIEX
manifest from local official monthly index OHLC (MI_5MINS_HIST), exchange
market share volume and close (FMTQIK), and annual holiday schedules. It
requires exact month, field and calendar checks, matching closing values and
dates across both tables, and explicit HTTPS-source declarations for
additional market closures. It fails instead of inventing prices or filling
volume gaps. It writes the canonical CSV hash and a separate source hash
record; verify permissions and any extra closure evidence independently.

Private own-use research sources (no raw third-party data in the repository):
- TWSE official index historical data:
  https://www.twse.com.tw/en/indices/taiex/mi-5min-hist.html
- TWSE historical daily market trading:
  https://www.twse.com.tw/en/trading/historical/fmtqik.html
- Annual calendar: https://www.twse.com.tw/en/holidaySchedule/holidaySchedule
- Government open-data entries 11755 and 11672, Securities and Futures Bureau,
  FSC, Taiwan: https://data.gov.tw/dataset/11755 and
  https://data.gov.tw/en/datasets/11672; attribution/license:
  https://data.gov.tw/en/license
- TWSE own-use policy: https://www.twse.com.tw/en/products/information/qa.html

Obtain monthly JSON and calendar JSON from the official sources without
bypassing rate limits, label files `MI_5MINS_HIST-YYYYMM.json`,
`FMTQIK-YYYYMM.json` and `calendar-YYYY.json`. Provide documented additional
closures as JSON array of objects with ISO `date` and evidence `source`.
For a previously frozen plan:

```sh
python3 scripts/research-import-twse.py /private/source /private/new-prepared 202301 202512 2024-01-02 --extra-closures /private/closures.json
node scripts/research-execution-cli.cjs /private/new-prepared/manifest.json > /private/new-prepared/report.json
node --test tests/research-import-twse.test.js tests/research-execution-cli.test.js
```

This does not change the model settings or replace independent, representative,
tradable-market and prospective evaluation. The index is suitable only for
directional research using its market-wide activity proxy.
