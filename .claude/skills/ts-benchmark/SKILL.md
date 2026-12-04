---
name: ts-benchmark
description: Test the Time Series forecasting models against public benchmark datasets (the Monash archive with M1, M3 and M4; M5; fev) and decide, out of sample, whether a change helps. Use after any change to forecasting code (src/data/timeseries/models.ts, ets.ts, arima*.ts, benchmarks.ts, Auto's pick, bands, transforms), when the owner asks to benchmark or compare models, or to test a proposed rule (a tie-break, a new default) before it ships.
---

# Time Series benchmark

fpp3 and the Monash archive are the yardstick for this project (memory: fpp3 is the north star). A change to how
models forecast or how Auto picks ships only when it holds up on data the change was not tuned on. This skill runs
the benchmarks, reports per dataset and overall, and gives a verdict.

## Where the data is

`C:\Users\mrjay\python\data_sets\benchmark_timeseries` (never in the repo):

| Folder | What | Format | Harness |
|---|---|---|---|
| `monash/` | The Monash archive (forecastingdata.org): M1, M3, M4 (all frequencies), tourism, NN5, CIF 2016, FRED-MD, hospital, traffic, electricity, pedestrians, weather, solar, wind and more | `.tsf` | ready |
| `m5/` | M5 (Walmart daily sales, 30,490 series, mostly zeros): the original competition CSVs | `.csv` | loader to build |
| `fev/` | fev-bench (AutoGluon 2025): 100 tasks, many with extra columns (covariates) | `.parquet` | loader to build |
| `fpppy/data/` | The datasets of *Forecasting: Principles and Practice, the Pythonic Way* (otexts.com/fpppy): fpp3's classics (AirPassengers, aus_retail, tourism, vic_elec, PBS, ...) plus electricity prices with future covariates (`EPF_FR_BE*`, `electricity_future_vars`) | `.csv` | loader to build; use to check results against the book's worked examples |

Not downloaded (too large for a 300-series sample): Monash `kaggle_web_traffic_dataset_with_missing_values`
(146 MB) and `london_smart_meters_dataset_with_missing_values` (220 MB). Zenodo records are listed in
`monash/` file names; re-download with `https://zenodo.org/api/records/<id>`.

## The three runs

1. **Gate (seconds).** `npm run bench:accuracy`: fixed series in `test/fixtures/accuracy`, compared with
   `baseline.json`. Auto and the Combination may not get more than 2% worse on any dataset. Always run it.
2. **Monash comparison (minutes).** Same protocol as the archive (train on all but the last h, forecast h, MASE
   against the training data's seasonal naive), set beside R's forecast package's published scores:
   `npx tsx tools/ts-eval/monash.ts C:/Users/mrjay/python/data_sets/benchmark_timeseries/monash 300 [filter]`
   - `300` caps series per dataset (evenly spaced, so repeatable). `[filter]` is a file-name substring, e.g. `m4_`.
   - Datasets at frequencies the harness has no rule for (4 seconds, 10 minutes) are skipped and said so.
3. **Variant test (minutes).** For a proposed rule, write `tools/ts-eval/<rule>.ts` on the pattern of
   `tools/ts-eval/tiebreak.ts`: run `setup()` from `lib.ts` per series, compute what the rule would pick from
   `snap.models` (selection-fold and lockbox metrics, `auto`, `autoPolicy`), score both picks on the held-out h
   with `mase()`, and print per dataset: mean MASE today, with the rule, % change, how often it switched and to
   what, better / worse counts; then the geometric mean of (rule / today) over datasets.
   The rule may only use what the page has before the held-out h: never the test values.

`readTsf` reads a file whole: `wind_farms_minutely_dataset_with_missing_values.tsf` (560 MB) is too large for a Node
string and ends the run, so leave it out with the filter, or run the files before it. Its frequency is skipped anyway.

Run 2 and 3 in the background (`run_in_background`) and write their output to
`C:\Users\mrjay\python\data_sets\benchmark_timeseries\results\<yyyy-mm-dd>-<name>.txt`. They load the CPU:
timing-sensitive unit tests (`worker-deferred-stats`, `worker-multifile`) fail while they run, so rerun those alone.

## The verdict

A rule or model change is accepted only if, over the Monash datasets it touches:
- the geometric mean of (new / today) is below 1.000, and
- it is better on more datasets than it is worse on, and
- no dataset gets more than 2% worse (the gate's rule),
and `npm run bench:accuracy` still passes. Otherwise it is rejected, and the result is still recorded: a rejected
idea with numbers stops it being tried again.

Report to the owner in plain words first (better or worse, by how much, on how many datasets), then the table.
The owner is wary of overfitting: say when a gain comes from a few datasets, or from switching often on noisy folds.

## Record it

- Add the result to `09_CHANGE_LOG.md` (what was tried, the numbers, the verdict) and, for a rejected idea, a line
  in `next_steps.md` so it is not retried.
- An accepted change that moves the gate's numbers is accepted with `npm run bench:accuracy -- --update`, and the
  changelog says why.

## Comparing with the archive's published scores

The archive's own code (github.com/rakshitha123/TSForecasting, experiments/fixed_horizon.R) differs from a naive reading
in two ways, both now built into `monash.ts`:
- **Gap-filled files.** For datasets "with missing values" it forecasts and scores the "without missing values"
  twin (car parts: gaps filled with 0; vehicle trips: last value carried forward). Both twins are in `monash/`;
  `monash.ts` gives a twin the same horizon and published scores.
- **Rounded forecasts.** On 11 count datasets (`ROUNDED` in `monash.ts`) forecasts are rounded to whole numbers
  before scoring. On mostly-zero data this changes everything: car parts SES 1.07 unrounded, 0.89 rounded (archive
  0.897).

With both, our SES, ETS and Theta match the archive's within about 1% on car parts. Still unexplained: vehicle
trips, where both our engine and an independent Python SES score about 2.3 against the archive's 1.224.

The published scores cover every series; with a cap of 300 per dataset ours are close but not exact. Compare runs
of our own at the same cap exactly; compare with the archive at a cap above the dataset's size when it matters.

## Past results

- 2026-12-04, `tiebreak.ts`: "prefer a simpler-tier model within 5% of Auto's pick and no worse on the lockbox".
  25 datasets, about 5,400 series: +2.2% worse overall (geometric mean), better on 4, worse on 15. Rejected.
- 2026-12-04, `monash.ts` baseline (cap 300): Auto beat all five of R's published methods on 18 of 29 datasets
  with published scores. Results in `benchmark_timeseries/results/`.
- 2026-12-04, `nnar.ts` (fpp3 12.4's NNAR, plain TypeScript, 20 nets averaged): 43 datasets. Alone, 47% worse than
  Auto (better on 2, worse on 41); as a fourth Combination member, 6% worse (better on 12, worse on 30). Rejected.
  It helps only on long regular high-frequency series (electricity and traffic hourly, pedestrians).
- 2026-12-04, lead from the same runs: for seasons over 24 (hourly), Auto's "backtest winner" policy loses to the
  plain Combination: traffic hourly 1.179 against 0.903, oikolab weather 0.734 against 0.265. Not yet investigated.
- 2026-12-04, car parts investigated: the gap to R was the archive's rounding, not our models. Rounded, Auto 0.880
  against R's best 0.897 (all 2,674 series).

## Still to build

- `tools/ts-eval/m5.ts`: read `m5/sales_train_evaluation.csv` (one row per item, columns d_1 ... d_1941) and
  `calendar.csv` for dates; sample 300 items evenly; horizon 28 days; score with MASE (seasonality 7). Tests the
  intermittent methods (Croston, SBA, TSB, IMAPA) at scale.
- `tools/ts-eval/fev.ts`: the parquet files need a reader. Convert once with Python (pandas + pyarrow) to CSV per
  task, then run on the archive protocol; use the tasks with covariates to test the Trend, seasons and drivers model.
