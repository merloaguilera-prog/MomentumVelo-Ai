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
Simulated down positions exclude borrowing/financing, and transaction cost
scenarios do not model execution delays, spread, market impact or all taxes.
No calibrated probability or investment recommendation is implied.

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
