# REST API & Server-Sent Events (SSE) Reference

LocalModelMatrix exposes a comprehensive RESTful API alongside a real-time Server-Sent Events (SSE) streaming endpoint for automated benchmark orchestration, model management, task routing, and telemetry collection.

---

## 1. System Health & Status

### `GET /api/health`
Returns server operational status, database connectivity, and configured LM Studio target.

**Response `200 OK`**:
```json
{
  "status": "healthy",
  "timestamp": "2026-08-18T16:20:00.000Z",
  "lmStudioUrl": "http://127.0.0.1:1234/v1"
}
```

---

## 2. Model Management Endpoints (`/api/models`)

### `GET /api/models`
Fetches all discovered models from LM Studio and historical evaluated models from the dual-store persistence layer. Returns deduplicated and canonicalized models with cluster tier metadata.

**Response `200 OK`**:
```json
{
  "success": true,
  "total": 12,
  "lmsEndpoint": "http://127.0.0.1:1234/v1",
  "models": [
    {
      "id": "qwen2.5-coder-7b-instruct",
      "modelId": "qwen2.5-coder-7b-instruct",
      "name": "Qwen 2.5 Coder 7B Instruct",
      "family": "Qwen",
      "parameterSize": "7B",
      "clusterTier": "EXTRA_SMALL",
      "clusterLabel": "Extra Small (<10B)",
      "isMoe": false,
      "isLoaded": true
    }
  ]
}
```

### `POST /api/models/load`
Instructs LM Studio to load specific model weights into GPU VRAM using the `lms` CLI.

**Request Body**:
```json
{
  "modelId": "qwen2.5-coder-7b-instruct"
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "modelId": "qwen2.5-coder-7b-instruct",
  "message": "Model 'qwen2.5-coder-7b-instruct' loaded into VRAM"
}
```

### `POST /api/models/unload`
Unloads all or a specific model from GPU VRAM to free hardware resources.

**Request Body**:
```json
{
  "modelId": "qwen2.5-coder-7b-instruct"
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Model(s) unloaded from VRAM."
}
```

### `POST /api/models/refresh`
Forces a fresh probe of LM Studio, cleans up uninstalled models with zero historical runs, and updates database records.

---

## 3. Test Suites & Benchmarks (`/api/suites`)

### `GET /api/suites`
Lists all available test suites, test case counts, categories, and tags.

**Response `200 OK`**:
```json
{
  "success": true,
  "suites": [
    {
      "id": "suite-core-coding",
      "slug": "core-coding",
      "name": "Core Coding & Software Engineering",
      "category": "Coding",
      "description": "Deterministic unit tests in Python, JavaScript, and Bash.",
      "testCasesCount": 20,
      "tags": ["python", "deterministic", "level-3"]
    }
  ]
}
```

### `GET /api/suites/:id`
Retrieves full details of a test suite including all constituent test cases, system prompts, verifier configs, and difficulty ratings.

### `POST /api/suites/ingest-real-datasets`
Ingests official datasets (HumanEval, GSM8K, IFEval, BFCL, AIME 2024, ClassEval, LongBench) from `data/benchmarks/`.

---

## 4. Benchmark Execution & Streaming (`/api/benchmarks`)

### `GET /api/benchmarks/events` (Server-Sent Events)
Establishes a persistent SSE connection for real-time token streaming, assertion updates, and progress telemetry.

**Headers**:
- `Accept: text/event-stream`

**Event Stream Payloads**:
```
data: {"type":"CONNECTED","data":{"timestamp":"2026-08-18T16:22:00.000Z"}}

data: {"type":"BENCHMARK_STARTED","data":{"runId":"run-uuid","modelId":"qwen2.5-coder-7b-instruct","totalTests":25}}

data: {"type":"TEST_STARTED","data":{"testIndex":1,"testName":"syntax-python-reverse-string","category":"Coding"}}

data: {"type":"TOKEN_STREAM","data":{"token":"def","accumulatedLength":3}}

data: {"type":"TEST_COMPLETED","data":{"testName":"syntax-python-reverse-string","isPassed":true,"score":100,"executionTimeMs":450,"tps":48.2,"ttftMs":120,"failureDiagnostic":null}}

data: {"type":"BENCHMARK_COMPLETED","data":{"runId":"run-uuid","passRate":96.0,"avgScore":97.2,"avgTps":46.5}}
```

### `POST /api/benchmarks/run`
Launches an asynchronous benchmark run for a specific model against a suite or custom test cases.

**Request Body**:
```json
{
  "modelId": "qwen2.5-coder-7b-instruct",
  "suiteId": "suite-core-coding"
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "message": "Benchmark started for model: qwen2.5-coder-7b-instruct"
}
```

### `POST /api/benchmarks/batch-preview`
Pre-checks a list of models against a test battery to identify which models have already been evaluated vs. pending.

**Request Body**:
```json
{
  "modelIds": ["qwen2.5-coder-7b-instruct", "llama-3.1-8b-instruct"],
  "suiteId": "suite-core-coding"
}
```

### `POST /api/benchmarks/batch-run`
Executes an unattended batch sweep across multiple models. Automatically handles sequential loading and unloading via the `lms` CLI.

**Request Body**:
```json
{
  "modelIds": ["qwen2.5-coder-7b-instruct", "llama-3.1-8b-instruct", "mistral-7b-instruct-v0.3"],
  "suiteId": "suite-core-coding",
  "skipCompleted": true
}
```

### `GET /api/benchmarks/leaderboard`
Computes the global multi-domain leaderboard, ranking models by Composite Score, Pass@1, TPS, TTFT, and parameter cluster.

**Query Parameters**:
- `cluster`: `ALL` | `EXTRA_SMALL` | `SMALL` | `MEDIUM` | `LARGE` | `EXTRA_LARGE`

### `GET /api/benchmarks/dossiers/:modelId`
Generates a complete Model Deepdive Dossier including:
- 5-Level Stress Ladder breakdown
- Suite-by-suite performance metrics
- Traffic Light Deployment Status (`GREEN_PRODUCTION`, `YELLOW_GUARDED`, `RED_UNSUITABLE`)
- 7-Factor failure autopsy summaries
- Prompting cookbook recommendations (Temperature, System Prompts, Stop Tokens)
- Hardware efficiency profiling (Pareto Efficiency Index, VRAM footprint)

---

## 5. Recommendations & Routing (`/api/recommendations`)

### `GET /api/recommendations`
Generates executive routing recommendations for all task domains (Coding, Structured JSON, Math Reasoning, Instruction Following, Life Sciences, Knowledge Graphs, RAG Search, Low-Latency Chat).

**Query Parameters**:
- `cluster`: Optional cluster filter.

### `POST /api/recommendations/route`
Analyzes an incoming task prompt and automatically dispatches it to the optimal local model based on historical benchmark performance.

**Request Body**:
```json
{
  "prompt": "Write a Python script that parses FASTA files and calculates GC content with unit tests.",
  "domainOverride": "Coding"
}
```

**Response `200 OK`**:
```json
{
  "success": true,
  "selectedModelId": "qwen2.5-coder-7b-instruct",
  "selectedModelName": "Qwen 2.5 Coder 7B Instruct",
  "domain": "Coding",
  "confidenceScore": 98.4,
  "justification": "Ranked #1 in Python unit test assertions with 100% Pass@1 on Level 3 HumanEval."
}
```

---

## 6. Error Handling

LocalModelMatrix uses standard HTTP status codes:
- `200 OK`: Request processed successfully.
- `400 Bad Request`: Missing mandatory parameters or invalid JSON body.
- `404 Not Found`: Model, Test Suite, or Benchmark Run ID does not exist.
- `500 Internal Server Error`: Server exception (includes detailed error diagnostics).
