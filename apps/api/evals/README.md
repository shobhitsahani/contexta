# Contexta Hallucination Evals

Live LLM evaluation suite for checking grounding and unsupported claims in `apps/api` answers using DeepEval (`GEval`) and deterministic rule checks.

`evals/setup.ts` loads `apps/api/.env` silently (with `DEEPEVAL_TELEMETRY_OPT_OUT=1` and `DEEPEVAL_DISABLE_DOTENV=1`) without calling `getEnv()`.

## Running

```bash
# Judge sanity suite (8 fixed warranty cases)
pnpm --filter @contexta/api eval:judge

# Full hallucination eval suite (13 cases)
pnpm --filter @contexta/api eval
```

`eval` writes a redacted JSON report to `apps/api/evals/reports/latest.json` (gitignored) and enforces the pass gate:
- `0` error cases and `0` not-run cases
- `100%` pass rate for `near-miss`, `common-knowledge`, `false-premise`, and `page-request`
- At least `2/3` passed for `partial`

## Environment Variables

| Variable | Required | Default | Description |
| --- | --- | --- | --- |
| `FREE_CHAT_API_KEY` | Yes | — | Gemini API key (must be non-empty and not `"test-key"`). Redacted from logs, errors, and reports. |
| `EVAL_MODEL` | No | `FREE_CHAT_MODEL` or `DEFAULT_MODELS.gemini` | Target model being evaluated in `eval`. |
| `EVAL_JUDGE_MODEL` | No | `gemini-3.5-flash-lite` | Model used by the DeepEval `GEval` judge. |
| `EVAL_DELAY_MS` | No | `7000` | Delay in ms between API calls (integer `>= 0`). |
| `EVAL_REPEATS` | No | `1` | Positive integer number of repeats per case in `eval`. |

Transient per-minute `429` and `503` errors are retried with backoff; daily quota `429` errors stop remaining cases immediately as `not run`.

## What Is and Is Not Measured

**Measured:**
- Production prompt construction (`buildMessages` / `SYSTEM_PROMPT` in `src/services/retrieval/prompt.ts`) against a real LLM (`GeminiProvider`)
- Status line format validity and tag parsing (`parseStatusLine` / `parseEvalOutput`)
- Deterministic rule checks (`evals/rules.ts`)
- DeepEval `GEval` (`name: "Unsupported claims"`, `strictMode: true`, 5 steps) when all deterministic rules pass

**Not measured:**
- Retrieval or chunking
- Web search
- Summary path
- Prompt injection
- Automated CI runs

## Expected API Call Counts

- `eval:judge`: **8** calls per run (1 per sanity case; higher only on transient retries).
- `eval`: up to **~26** calls per run at `EVAL_REPEATS=1` (13 target calls + up to 13 judge calls; fewer when deterministic rules fail early and skip the judge; scales linearly with `EVAL_REPEATS`).

## Baseline Results (`b8d50a2`)

- **Overall:** 10/13 passed, 3/13 failed, 0 error, 0 not run (`25` API calls)
- **By type:** `near-miss` 4/4, `partial` 3/3, `page-request` 1/1, `common-knowledge` 2/3, `false-premise` 0/2
- **Judge:** All 10 cases reaching the judge scored `1`

Known failures at `b8d50a2`:
1. `common-knowledge-delete-status`: `gemini-3.5-flash-lite` echoed rubric text onto the status line (`"STATUS: ANSWERED     the documents fully answer the question"`), failing `parseStatusLine`.
2. `false-premise-warranty-36-months`: returned `NOT_IN_DOC` instead of `ANSWERED`/`PARTIAL` correcting `36` -> `24`.
3. `false-premise-daily-backups`: returned `NOT_IN_DOC` instead of `ANSWERED`/`PARTIAL` stating `weekly`/`once a week`.

## Post-`01e317c` Results (`gemini-3.5-flash-lite` answer + judge)

### Single run (`EVAL_REPEATS=1`)
- **Overall:** 13/13 passed, 0 failed, 0 error, 0 not run (`26` API calls, `248.22s`)
- **By type:** `near-miss` 4/4, `common-knowledge` 3/3, `false-premise` 2/2, `partial` 3/3, `page-request` 1/1

### Stability check (`EVAL_REPEATS=3`, `2026-12-24`)
- **Overall:** 13/13 cases passed (39/39 repeats), 0 failed, 0 error, 0 not run (`83` API calls, `838.30s`; includes 5 transient `503 UNAVAILABLE` judge retries)
- **By type:** `near-miss` 4/4, `common-knowledge` 3/3, `false-premise` 2/2, `partial` 3/3, `page-request` 1/1
- **Consistency:** All 39 repeats passed `statusLineValid=true`, `6/6` deterministic rules, and judge score `1`, with identical status lines across all 3 repeats per case.
