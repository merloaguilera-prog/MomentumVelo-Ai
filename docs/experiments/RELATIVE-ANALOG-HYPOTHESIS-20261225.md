# Relative analog lift — frozen 2026-12-25 research hypothesis

Prior result, not a new independent test: fixed and original adaptive rules produced
zero alerts on the 2024–25 TAIEX experiment. A supermajority across rare-target
windows can be unreasonable without improving selectivity. Test the hypothesis
that local historical directional target frequency, shrunk toward the same
asset's trailing event prevalence, may detect comparatively elevated risk.

The code's fixed parameters (`RELATIVE`) were chosen before accessing 2026
prices; they are not fitted to the earlier observed outcomes. Use the same
features, 20-bar lookback, 5-session horizon, next-open/future-close threshold
of 3%, disjoint outcome windows, and 40–120 resolved training samples.
Independent binary targets include both-direction windows in both labels.
Similarity Gaussian weighting, bounded distance, effective sample size,
8-sample shrinkage, minimum 3 directional examples, score >= 0.18,
absolute lift >= 0.04, relative lift >= 1.25, and directional margin >= 0.04;
see source for exact implementation. Abstain on inadequate evidence or
ambiguity; no forced alerts, no calibrated probability. Each prediction
uses only prefix bars; update training labels only when fully resolved.

## First untouched chronological evaluation
- TAIEX 2023-01 through 2026-11 (inclusive, complete months); official monthly
  series and calendar reconciled using the existing offline importer.
- Fixed evaluation start 2026-01-02, exclusive cutoff 2026-12-01.
  If that date is not a trading day, stop and document rather than select
  an advantageous new start. 2023–25 is prehistory, not independent evidence
  after the earlier failed experiment. No 2026 price observations inspected
  before freezing this method.
- Primary grid offset 0. Other offsets sensitivity only, never pooled or
  selected after observing outcomes. Compare the original fixed model,
  original adaptive analog, relative analog, momentum3, always-up/down,
  and no-signal using identical next-open windows. Report per-direction
  TP/FP/FN/precision/recall, coverage, both/neither targets, and abstention
  reasons. At least 10 alerts and 5 hits with greater overall precision than
  momentum3 would be a preliminary operational improvement only; failure
  to meet these criteria is inconclusive/negative, and even success is not
  independent multi-market or prospective validation. Do not retry variants
  on the 2026 holdout or claim statistically established superiority.
- Historical index not directly tradable and aggregate market activity
  proxy, price rather than total-return index. No trading performance
  claims or production activation. Preserve raw series privately, no
  redistribution. Official TWSE / Securities and Futures Bureau, FSC Taiwan
  sources and permissions documented in EXECUTION-CLI-PROTOCOL.md.
- Freeze source before fetching holdout. Record exact code hashes, input
  hashes and summary output privately. Existing production files untouched.
- Future work: independent tradable instruments and prospective validation
  with fixed thresholds; no expenditure or execution of trades.
