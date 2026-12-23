# Unfold — Predictive Process Intelligence

**Developed by Dilara Işık** · MIS 233 — Fall 2026 (Boğaziçi University)

**Unfold** (`unfold.`) is a reusable Grafana panel plugin (technical ID: `paypulselabs-paypulseai-panel`) and PostgreSQL analytics stack for sequential business process intelligence. It computes process overview KPIs, stage transition rates, sequential drop-offs, threshold alerts, statistical uncertainty bounds, deterministic what-if projections, and early-session purchase predictions from any schema-compliant Grafana `DataFrame`.

---

## Table of Contents

- [Architecture](#architecture)
- [Provisioned Dashboards](#provisioned-dashboards)
- [Installation & Reproducible Setup](#installation--reproducible-setup)
- [Verification & Automated Tests](#verification--automated-tests)
- [Real-World GA4 Dataset Documentation](#real-world-ga4-dataset-documentation)
- [Predictive Intelligence & ML Evaluation](#predictive-intelligence--ml-evaluation)
- [Implemented Bonus Features](#implemented-bonus-features)
- [Limitations & Scope](#limitations--scope)
- [Synthetic Data Disclosure](#synthetic-data-disclosure)

---

## Architecture

1. **Grafana Panel Plugin (`src/`)**
   - `src/module.ts`: Registers panel modes (`Sequential funnel`, `Purchase prediction`, `Scenario Lab`) and editor options (`accentColor`, `dropoffWarningThreshold`, `showReliability`, `lowSampleSizeThreshold`).
   - `src/components/UnfoldPanel.tsx`: Top-level `PanelProps<UnfoldOptions>` container with persistent `unfold.` header (`BrandHeader.tsx`), `Developed by Dilara Işık` attribution footer (`BrandFooter.tsx`), and mode routing.
   - `src/utils/processAnalytics.ts`, `src/components/ProcessOverviewCards.tsx`, `src/components/DynamicFlowFunnel.tsx`, `src/components/ValidationState.tsx`: Pure TypeScript validation and sequential funnel engine accepting `stage_order`, `stage_name`, and `entry_count`.
   - `src/ml/` & `src/components/PredictionPanel.tsx`: In-browser leakage-safe dataset splitting, preprocessing, L2-regularized logistic regression, held-out evaluation, precision–recall chart, and interactive session scoring.
   - `src/utils/scenarioAnalytics.ts` & `src/components/ScenarioLab.tsx`: Deterministic multi-stage what-if scenario simulator.
   - `src/utils/reliability.ts` & `src/components/StatisticalReliability.tsx`: Two-sided 95% Wilson score confidence intervals and low-sample warnings.
2. **PostgreSQL Analytics Layer (`db/`)**
   - `db/init/01_schema.sql`: Normalized process schema (`processes`, `process_stages`, `process_instances`, `stage_events`).
   - `db/init/02_views.sql`: Process-agnostic views (`vw_case_stage_progression`, `vw_process_stage_funnel`, `vw_process_overview_summary`, `vw_case_ml_features`).
   - `db/init/03_seed_synthetic.sql`: Deterministic synthetic development fixtures (`ecommerce_journey`, `recruitment_process`).
   - `db/init/04_readonly_role.sh`: Least-privilege read-only PostgreSQL role (`unfold_reader`) with `DEFAULT PRIVILEGES` for Grafana.
   - `db/init/05_ga4_schema_extensions.sql`: Idempotent Phase 3 extensions (`raw_ga4_events` raw storage table + `user_id`, `device_category`, `first_user_source`, `outcome_detail` on `process_instances`).
   - `db/init/06_ga4_views.sql`: GA4 stage funnel, device comparison, first-user source comparison, daily performance, and data quality diagnostics views.
   - `db/init/07_ga4_ml_features_60s.sql`: Leakage-safe 60-second early-session ML feature view (`vw_ga4_ml_case_features_60s`).
   - `db/scripts/import_ga4.sh` & `db/scripts/derive_ga4_process.sql`: Idempotent CSV ingestion and strict sequential cohort derivation pipeline.
3. **Docker & Provisioning (`docker-compose.yaml`, `provisioning/`)**
   - Private `unfold-net` Docker bridge network connecting `grafana` (`grafana:13.2.4`) and `postgres` (`postgres:16-alpine`) with no public PostgreSQL port exposure.
   - Provisioned data sources: `Unfold PostgreSQL` (`uid: unfold-postgres`, connecting as `unfold_reader` using `secureJsonData` password injection) and `TestData DB` (`uid: trlxrdZVk`).

---

## Provisioned Dashboards

All dashboards are automatically provisioned in Grafana (`http://localhost:3000`):

| Dashboard | UID | Purpose |
| --- | --- | --- |
| **Unfold — Real-World Analytics** | `unfold-real-world-analytics` | GA4 December 2020 sequential funnel (`10,000 → 2,122 → 648 → 226 → 122`), transition timing, device & first-user source breakdown, daily trends, and data quality diagnostics with dynamic filters. |
| **Unfold — Predictive Intelligence** | `unfold-predictive-intelligence` | In-browser early-session (60s) purchase prediction trained on `vw_ga4_ml_case_features_60s`, held-out evaluation against constant baseline, PR curve, feature coefficients, and interactive session scorer. |
| **Unfold — Scenario Lab** | `unfold-scenario-lab` | Deterministic multi-transition what-if simulator with real-time completion impact and 95% Wilson reliability intervals over filtered GA4 cohorts. |
| **Unfold — Process Intelligence Demo** | `unfold-process-intelligence-demo` | Process-agnostic PostgreSQL demo switching between synthetic `E-Commerce Customer Journey` and `Recruitment Process` plus `GA4 — Real E-commerce Journey`. |
| **Unfold — TestData Demo** | `a538aeff-5a8a-42a5-901c-938d896fdd6f` | Synthetic TestData funnel and empty-data validation state verification. |

Top-of-dashboard links connect the four main analytical dashboards while preserving compatible time-range and GA4 segment filter selections.

---

## Installation & Reproducible Setup

### Prerequisites

- Node.js `>= 24.5` and `npm`
- Docker and Docker Compose (`docker compose`)

### First-Time Setup (From Scratch)

1. **Create your local environment file** (`.env` is gitignored and never committed):
   ```bash
   cp .env.example .env
   ```
   Edit `.env` to set non-empty local values for `POSTGRES_PASSWORD` and `POSTGRES_READONLY_PASSWORD`.

2. **Install dependencies and build the production plugin bundle:**
   ```bash
   npm install
   npm run build
   ```

3. **Start PostgreSQL and Grafana via Docker Compose:**
   ```bash
   docker compose up -d --build
   ```
   On first initialization, PostgreSQL automatically executes `db/init/01_*.sql` through `07_*.sql`, creates the least-privilege `unfold_reader` role, and seeds the synthetic demo processes.

4. **Import the real-world GA4 dataset idempotently:**
   ```bash
   ./db/scripts/import_ga4.sh
   ```
   This loads `data/unfold_ga4_events.csv` into `raw_ga4_events`, derives sequential stage cohorts for `ga4_real_ecommerce`, refreshes GA4 views, and verifies `SELECT` grants for `unfold_reader`. Re-running the script is safe and idempotent (`ON CONFLICT DO NOTHING`).
   > **Note for GitHub clones:** `data/*.csv` is excluded from Git via `.gitignore` (see [Real-World GA4 Dataset Documentation](#real-world-ga4-dataset-documentation) for the BigQuery source table and required CSV schema). The course submission archive includes `data/unfold_ga4_events.csv` for offline reproducibility.

5. **Open Grafana:**
   Navigate to `http://localhost:3000` → **Dashboards**:
   - Open **Unfold — Real-World Analytics**, **Unfold — Predictive Intelligence**, or **Unfold — Scenario Lab** (provisioned with the December 2020 UTC window `2020-12-01` to `2020-12-31`).
   - Open **Unfold — Process Intelligence Demo** for synthetic multi-process switching (`ecommerce_journey`, `recruitment_process`).

### Updating an Existing Running Stack

If containers and volumes already exist and you rebuild the plugin or update SQL views:

```bash
npm run typecheck && npm run test:ci && npm run lint && npm run build
docker compose exec -T postgres sh -c 'psql -X -v ON_ERROR_STOP=1 -U "$POSTGRES_USER" -d "$POSTGRES_DB"' < db/init/07_ga4_ml_features_60s.sql
docker compose restart grafana
```

---

## Verification & Automated Tests

Run static analysis, unit/component tests, and production build checks from the repository root:

```bash
npm run typecheck   # TypeScript compiler check (tsc --noEmit)
npm run lint        # ESLint across src/ and config
npm run test:ci     # Jest suite (5 test files, 37 tests)
npm run build       # Production Webpack build into dist/
```

End-to-end Playwright tests (`tests/panel.spec.ts`) target `@grafana/plugin-e2e` against `http://localhost:3000` and require Chromium binaries installed via `npx playwright install chromium` before running `npm run e2e`.

---

## Real-World GA4 Dataset Documentation

- **Official Source:** [Google Analytics 4 Obfuscated Sample E-commerce Dataset (December 2020) on BigQuery](https://developers.google.com/analytics/bigquery/web-ecommerce-demo-dataset) (`bigquery-public-data.ga4_obfuscated_sample_ecommerce.events_202012*`).
- **Local Export Path:** `data/unfold_ga4_events.csv` (excluded from Git via `.gitignore` pending redistribution review; included in the course submission archive).
- **Sample Scope & Schema:**
  - `10,000` sessions across `9,704` unique obfuscated users and `61,614` raw events spanning `2020-12-02 00:13:32 UTC` to `2020-12-30 23:53:06 UTC`.
  - Columns: `user_id`, `case_id`, `event_time`, `event_name`, `device_category`, `first_user_source`.
- **Canonical Funnel Stage Mapping (`ga4_real_ecommerce`):**
  1. `session_start` → **Session Start** (`10,000`)
  2. `view_item` → **Product View** (`2,122`)
  3. `add_to_cart` → **Add to Cart** (`648`)
  4. `begin_checkout` → **Checkout** (`226`)
  5. `purchase` → **Purchase** (`122` strict sequential completions)
  - `page_view` and all raw timestamps are retained in `raw_ga4_events` for behavioral ML feature extraction.
- **Timestamp Ties & Sequential Cohort Rules (`db/scripts/derive_ga4_process.sql`):**
  - Primary sort order is `event_time ASC`; identical timestamps are broken by canonical funnel order (`1 → 2 → 3 → 4 → 5`).
  - `9,121` sessions contain at least one timestamp tie across raw events (typically `page_view` and `session_start`), and `394` sessions contain ties across mapped funnel stages.
  - Strict sequential progression requires stage $k$ at `event_time >= stage_{k-1}`. Sessions that skip stages (`78`) or exhibit out-of-order stage timestamps (`35`) do not advance past the broken link in `stage_events`, yielding `122` sequential completions out of `171` total sessions with an observed `purchase` event (`49` non-sequential purchases). All anomalies are preserved and surfaced in `vw_ga4_data_quality_diagnostics`.
- **Attribution & Outcome Semantics:**
  - `first_user_source` records initial user acquisition rather than session-level marketing attribution.
  - Sessions without an observed `purchase` (`9,829`) are labeled `observed_non_completion` (no purchase observed in the sampled window), **not** confirmed customer abandonment.
  - Monetary revenue, ad spend, and missing intermediate events are never imputed or fabricated.

---

## Predictive Intelligence & ML Evaluation

The **Unfold — Predictive Intelligence** dashboard tests whether observed activity in the **first 60 seconds** of a GA4 session predicts a **subsequent purchase** occurring after 60 seconds and within **24 hours** of `session_start`.

### Leakage Prevention & Feature Engineering (`vw_ga4_ml_case_features_60s` & `src/ml/sessionData.ts`)

1. **Extract-End Outcome Censoring:** Excludes sessions whose 24-hour observation window extends past the latest timestamp in `raw_ga4_events` (proxy for extract end).
2. **Pre-Cutoff Purchase Exclusion:** Excludes sessions that already recorded a `purchase` at or before 60 seconds, leaving **`9,713` eligible sessions** (`170` purchases / `1.75%`, `9,543` non-purchases).
3. **Strict Pre-Cutoff Features (6 inputs):**
   - `page_view_count`, `product_view_count`, `add_to_cart_count`, `checkout_event_count`, `total_event_count` (all strictly within `[cohort_started_at, cohort_started_at + 60s]` and excluding `purchase`), and `highest_sequential_stage` (`0–4` from `stage_events` up to 60s).
   - `device_category` is intentionally omitted because the existing instance column summarizes full-session metadata.
4. **Chronological Split, Embargo & User Deduplication:**
   - Sessions are ordered chronologically and split at the timestamp boundary closest to **70% train / 30% test** (keeping identical timestamps together).
   - **`399` training sessions** whose 24-hour label windows remain open at the first test prediction (`firstTestStart + 60s`) are embargoed.
   - **`21` test sessions** belonging to users present in the retained training set are removed to prevent cross-session user leakage.
   - Final partitions: **`6,400` training sessions** (`138` purchases / `2.16%`) and **`2,893` held-out test sessions** (`30` purchases / `1.04%`).

### Model Training & Held-Out Results

Training runs deterministically in the browser using `log1p` count scaling, training-only z-score standardization, full-batch L2-regularized logistic regression (`L2 = 0.01`, inverse-prevalence balanced class weights), and log-odds prior restoration. Both the model and a constant baseline predicting training prevalence (`2.16%`) are evaluated on the held-out test set at the shared unrounded training prevalence threshold (`>= 2.15625%`):

| Metric | Logistic Regression | Constant Baseline | Notes |
| --- | ---: | ---: | --- |
| **ROC-AUC** | **0.9124** | 0.5000 | Strong ranking separation from early activity |
| **Average Precision (PR-AUC)** | **0.2760** | 0.0104 | ~26.6× lift over `1.04%` held-out base rate |
| **Brier Score** (lower is better) | **0.0093** | 0.0104 | Improved probability accuracy over constant prior |
| **Precision** | **0.0542** (5.42%) | 0.0104 (1.04%) | Evaluated at shared `2.16%` threshold |
| **Recall** | **0.8667** (86.67%) | 1.0000 (100.00%) | Captures `26 / 30` test purchases |
| **F1 Score** | **0.1020** | 0.0205 | ~5.0× F1 improvement over baseline |
| **Confusion Matrix (TP / FP / TN / FN)** | `26 / 454 / 2,409 / 4` | `30 / 2,863 / 0 / 0` | Baseline flags every test row as positive at shared threshold |

- **Standardized Feature Coefficients (log-odds per 1 SD, holding other inputs fixed):** `total_event_count` (`+0.612`), `page_view_count` (`+0.482`), `highest_sequential_stage` (`+0.299`), `checkout_event_count` (`+0.064`), `product_view_count` (`+0.028`), and `add_to_cart_count` (`-0.011`, reflecting collinearity with `total_event_count` and `highest_sequential_stage`).

---

## Implemented Bonus Features

1. **In-Browser Predictive Intelligence (`Unfold — Predictive Intelligence`, Phase 4)**
   - End-to-end leakage-safe ML workflow inside the Grafana panel: chronological split with 24-hour label embargo and user-overlap guard, deterministic L2 logistic regression, held-out comparison against a constant baseline, interactive keyboard-navigable precision–recall curve, signed coefficient visualization, and validated what-if early-session purchase probability scoring.
2. **Interactive What-If Scenario Lab (`Unfold — Scenario Lab`, Phase 5)**
   - Multi-transition deterministic funnel simulator allowing users to adjust any transition rate (`0–100%`) via synchronized slider/numeric inputs, immediately inspect projected completion rate, expected completions, case delta, percentage-point change, and relative change, and compare stage-by-stage bars against the observed cohort across `Device Category`, `First-User Source`, and time-range filters.
3. **Statistical Reliability & Confidence Bounds (`StatisticalReliability.tsx`, Phase 6)**
   - Collapsible **Statistical reliability · Observed rates** drawer available in both Funnel and Scenario Lab modes, computing exact two-sided **95% Wilson score confidence intervals** (`z = 1.959964`) with 0–100% interval plots for overall completion, transition rates, and drop-off rates, plus configurable low-sample-size heuristic warnings (`lowSampleSizeThreshold`, default `30`).
4. **Cross-Dashboard Investigation & Accessibility Polish (Phase 7)**
   - Preserved filter/time-range links across all four core dashboards, locally bundled `Plus Jakarta Sans` font (SIL OFL 1.1), responsive container queries, dark/light Grafana theme contrast adjustments, and keyboard-accessible interactive charts.

---

## Limitations & Scope

- **Sampled & Obfuscated Data:** The GA4 dataset is a `10,000`-session December 2020 BigQuery sample; temporal purchase prevalence shifts between training (`2.16%`) and later test sessions (`1.04%`), which affects threshold calibration and precision.
- **No Causal Claims:** Logistic regression coefficients measure conditional associations within collinear early-session counts; Scenario Lab assumes all unedited transition rates remain constant and does not model causal elasticity or cannibalization.
- **Independence Assumption in Wilson Intervals:** Repeat sessions by the same user (`10,000` sessions across `9,704` users) can slightly violate binomial independence and narrow Wilson confidence bands.
- **Browser-Memory Model State:** The ML model trains on demand in browser memory (~ms) and resets if the panel reloads or the underlying DataFrame changes; it is intended as an exploratory analytical tool rather than a persisted production scoring service.
- **E2E Browser Dependencies:** Jest unit/integration tests run offline out of the box, whereas Playwright E2E tests (`npm run e2e`) require downloading Playwright's Chromium headless browser (`npx playwright install chromium`).

---

## Synthetic Data Disclosure

All datasets in `db/init/03_seed_synthetic.sql` (`ecommerce_journey`, `recruitment_process`) and `provisioning/dashboards/dashboard.json` (`Unfold — TestData Demo`) are **deterministic synthetic development fixtures** created solely for local testing, validation-state verification, and multi-process demonstration. They coexist cleanly alongside the real GA4 dataset (`ga4_real_ecommerce`).
