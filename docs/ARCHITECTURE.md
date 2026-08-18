# LocalModelMatrix Architecture & System Design

**LocalModelMatrix** is an enterprise-grade, zero-hallucination benchmark orchestration and task routing platform designed specifically for local Large Language Models (LLMs) running via LM Studio. 

This document outlines the core architectural principles, data flows, persistence strategies, and component interactions that govern the platform.

---

## 1. High-Level System Architecture

LocalModelMatrix connects a high-performance Express/Node.js backend with an interactive, responsive front-end dashboard and LM Studio's local inference engine.

```mermaid
graph TB
    subgraph Frontend ["Frontend Web Dashboard (Vanilla JS + CSS)"]
        UI_REC["Executive Recommendations<br/>& Task Router"]
        UI_DOSSIER["Model Deepdive<br/>& Failure Autopsy"]
        UI_RUNNER["Live SSE Runner<br/>& Test Terminal"]
        UI_MATRIX["Leaderboard, Radars<br/>& 5-Level Breakdown"]
        UI_DIFF["Side-by-Side Diff<br/>& Remediation Hub"]
        UI_STUDIO["Visual Test Studio<br/>& Verifier Sandbox"]
    end

    subgraph Backend ["Backend Engine (Node.js / Express / TypeScript)"]
        SERVER["Express App Server<br/>(Port 3010)"]
        SSE_BUS["Event Bus & SSE Streamer<br/>(EventEmitter)"]
        ORCHESTRATOR["Benchmark Orchestrator<br/>(Execution & Scheduling)"]
        CANONICALIZER["Model Canonicalizer<br/>& Cluster Tiering"]
        REC_ENGINE["Recommendation Engine<br/>& Capability Router"]
        DOSSIER_ENGINE["Model Dossier Engine<br/>& Traffic Light Matrix"]
        AUTOPSY_ENGINE["7-Factor Failure<br/>Diagnostic Engine"]
    end

    subgraph Verifiers ["Deterministic Verifier Harness"]
        V_CODE["Code Sandbox<br/>(Python/JS Subprocesses)"]
        V_MATH["Math Verifier<br/>(LaTeX & Symbolic Solver)"]
        V_JSON["JSON Schema<br/>(Ajv Validator & Repair)"]
        V_IFEVAL["IFEval Engine<br/>(20+ Rule Verifiers)"]
        V_NIAH["NIAH Engine<br/>(Needle Retrieval & Distraction)"]
        V_SEM["Semantic Verifier<br/>(Fact Checklists & ROUGE-L)"]
        V_KG["Knowledge Graph<br/>(Triple Extraction & Cypher)"]
        V_RAG["RAG Faithfulness<br/>(Context Groundedness)"]
        V_JUDGE["Consensus Judge<br/>(Multi-Judge Rubrics)"]
    end

    subgraph Persistence ["Dual-Store Persistence Layer"]
        PG_DB[("PostgreSQL Database<br/>(Prisma ORM)")]
        JSON_CACHE[("In-Memory Store Cache<br/>(store_cache.json)")]
    end

    subgraph LMS ["Inference Layer (LM Studio)"]
        LMS_API["LM Studio REST API<br/>(http://127.0.0.1:1234/v1)"]
        LMS_CLI["LM Studio CLI<br/>(lms load / lms ps / lms unload)"]
    end

    %% Connections
    Frontend <-->|REST APIs & SSE Stream| SERVER
    SERVER --> ORCHESTRATOR
    ORCHESTRATOR --> SSE_BUS
    SSE_BUS -.->|SSE Events| UI_RUNNER
    ORCHESTRATOR --> LMS_API
    ORCHESTRATOR --> LMS_CLI
    ORCHESTRATOR --> Verifiers
    ORCHESTRATOR --> AUTOPSY_ENGINE
    ORCHESTRATOR --> Persistence
    REC_ENGINE <--> Persistence
    DOSSIER_ENGINE <--> Persistence
    CANONICALIZER <--> Persistence
```

---

## 2. Core Subsystems & Components

### 2.1 Benchmark Orchestrator (`src/services/benchmark-orchestrator.ts`)
The central execution brain of LocalModelMatrix. Responsible for:
- **Test Battery Execution**: Running single test cases, full test suites, or unattended multi-model batch sweeps.
- **Dynamic Model Loading**: Coordinating with the LM Studio CLI (`lms load`, `lms unload`) to automatically switch model weights in VRAM during batch sweeps.
- **Real-Time Streaming**: Parsing chunk-by-chunk token streams from LM Studio, recording Time To First Token (TTFT), tracking Tokens Per Second (TPS), and dispatching live updates over Server-Sent Events (SSE).
- **Evaluation Dispatch**: Routing model completions to the designated deterministic verifier.
- **Autopsy Generation**: Triggering the 7-Factor Failure Diagnostic Engine whenever a test fails or scores $< 100\%$.
- **Dual-Store Synchronization**: Committing execution records atomically to both PostgreSQL and the disk-backed JSON cache.

### 2.2 Model Canonicalization & Cluster Tiering (`src/utils/model-canonicalizer.ts`)
Local models often report inconsistent identifiers across quantization formats, GGUF publishers, and LM Studio releases. The Model Canonicalizer guarantees:
- **Strict Canonical Keying**: Normalizes paths such as `lmstudio-community/qwen2.5-coder-7b-instruct-gguf/qwen2.5-coder-7b-instruct-q4_k_m.gguf` into `qwen2.5-coder-7b-instruct`.
- **Parameter Tier Clustering**: Groups models into standardized parameter clusters:
  - `EXTRA_SMALL` (<10B): Ultra-low memory, fast edge models.
  - `SMALL` (10B–20B): Mid-sized efficient instruction models.
  - `MEDIUM` (21B–40B): High-capability desktop workhorses.
  - `LARGE` (41B–80B): Server-grade reasoning models.
  - `EXTRA_LARGE` (>80B): Frontier-scale local models.
- **MoE vs. Dense Classification**: Identifies Mixture-of-Experts (MoE) architectures (e.g., Mixtral 8x7B, DeepSeek V3, Qwen 2.5 MoE) and isolates **active parameters** from **total parameters** to prevent unfair cluster distortion.

### 2.3 Dual-Store Persistence Layer (`src/utils/db.ts`)
To balance ultra-fast local development with enterprise relational query capabilities, LocalModelMatrix implements a resilient **Dual-Store Persistence Architecture**:

```mermaid
sequenceDiagram
    participant Orch as Benchmark Orchestrator
    participant Cache as In-Memory Cache (store_cache.json)
    participant Prisma as Prisma ORM Layer
    participant PG as PostgreSQL Database

    Orch->>Cache: Update In-Memory Maps (Models, Runs, Results)
    Orch->>Cache: Debounced Atomic Write to data/store_cache.json
    
    alt PostgreSQL is Reachable
        Orch->>Prisma: Upsert Model, BenchmarkRun, TestResult
        Prisma->>PG: Commit Transaction
    else PostgreSQL is Unreachable / Standalone Mode
        Orch->>Orch: Log Standalone Mode Warning
        Note over Orch,Cache: All reads/writes seamlessly served from In-Memory Cache
    end
```

- **In-Memory Cache (`data/store_cache.json`)**: Provides zero-latency reads for dashboard renders and allows the entire platform to operate completely standalone without requiring PostgreSQL.
- **PostgreSQL (`prisma/schema.prisma`)**: Enables relational analytics, complex SQL joins, indexing across millions of test results, and cross-session persistence.
- **Automatic Fallback & Sync**: If PostgreSQL is offline, all operations continue uninterrupted using the JSON cache. When PostgreSQL is restored, `scripts/sync-cache-to-db.mjs` synchronizes all records bidirectionally.

### 2.4 Server-Sent Events (SSE) Bus (`src/routes/benchmark-routes.ts`)
Real-time token streaming and execution logs are broadcast to the browser using Server-Sent Events:
- **Endpoint**: `GET /api/benchmarks/events`
- **Event Types**:
  - `BENCHMARK_STARTED`: Signals test battery initiation.
  - `TEST_STARTED`: Indicates active model, test case name, and input prompt.
  - `TOKEN_STREAM`: Emits individual generated tokens in real time.
  - `TEST_COMPLETED`: Delivers execution timing, TTFT, TPS, Pass@1 status, verifier logs, and failure autopsy.
  - `BENCHMARK_PROGRESS`: Emits percentage completion, elapsed time, and remaining test count.
  - `BENCHMARK_COMPLETED`: Emits overall suite score, aggregate TPS, and summary metrics.
  - `MODEL_LOAD_STATUS`: Emits LM Studio model loading/unloading progress during batch sweeps.

---

## 3. The 5-Level Stress Ladder Architecture

LocalModelMatrix evaluates models along a calibrated 5-Level Stress Ladder that separates surface-level text generation from deep reasoning and long-context capabilities.

```mermaid
flowchart TD
    L1["Level 1: Syntax & Baseline Grammar<br/>(Basic arithmetic, string manipulation, hello-world functions)"]
    L2["Level 2: Schema & Strict Constraints<br/>(IFEval negative rules, Ajv JSON Schema, strict formatting)"]
    L3["Level 3: Multi-Step Logic & Algorithms<br/>(HumanEval algorithmic code, GSM8K math word problems)"]
    L4["Level 4: Frontier Engineering & Olympiad Math<br/>(BFCL v3 Tool Calling, AIME 2024 Math, ClassEval Multi-Method OOP)"]
    L5["Level 5: Scale & 32K Context Retrieval<br/>(LongBench Multi-Doc QA, RULER Multi-Needle Aggregation)"]

    L1 --> L2 --> L3 --> L4 --> L5

    style L1 fill:#1e3a8a,stroke:#3b82f6,color:#fff
    style L2 fill:#065f46,stroke:#10b981,color:#fff
    style L3 fill:#92400e,stroke:#f59e0b,color:#fff
    style L4 fill:#7c2d12,stroke:#ea580c,color:#fff
    style L5 fill:#581c87,stroke:#a855f7,color:#fff
```

Detailed specifications of test suites, dataset sources, and grading thresholds are covered in [STRESS_LADDER_AND_BENCHMARKS.md](file:///home/supadhyay/AI-Projects/LocalModelTesting/docs/STRESS_LADDER_AND_BENCHMARKS.md).

---

## 4. Deterministic Verification & Diagnostics Engine

Unlike traditional benchmark suites that rely on another LLM ("LLM-as-a-Judge") to score outputs—introducing circular hallucinations, temperature variance, and bias—LocalModelMatrix utilizes **100% deterministic ground-truth verification**:

1. **Subprocess Isolation**: Code sandboxes execute model-generated Python, JavaScript, and Bash code in isolated child processes with rigid CPU/memory timeouts.
2. **Symbolic Mathematical Equivalence**: Solvers extract LaTeX `\boxed{}` expressions, normalize fractions, and apply floating-point tolerance ($\le 10^{-4}$).
3. **Formal Grammar & Schema Validation**: Ajv validates JSON output against formal schemas, checking mandatory properties and enum boundaries.
4. **Rule Engine**: IFEval engines evaluate 20+ constraint types (forbidden words, capitalization, exact line counts, XML delimiters).
5. **7-Factor Failure Autopsy Engine**: Automatically classifies every failure into:
   - `INFRASTRUCTURE_HARNESS_FAULT`
   - `REASONING_BUDGET_EXHAUSTED`
   - `FORMAT_SCHEMA_VIOLATION`
   - `PROMPT_BRITTLENESS`
   - `LOGIC_FACTUAL_DEFICIT`
   - `REASONING_DRIFT`
   - `EVALUATOR_INFLEXIBILITY`

For complete details on verifier mechanics, refer to [VERIFIERS_AND_METRICS.md](file:///home/supadhyay/AI-Projects/LocalModelTesting/docs/VERIFIERS_AND_METRICS.md).

---

## 5. Security & Isolation Model

- **Local Execution**: All model inference occurs entirely on the local machine via LM Studio. No prompts, model weights, or benchmark results are sent to external cloud APIs.
- **Code Execution Sandbox**: Python unit tests and user-submitted code snippets are executed in sandboxed subprocesses with memory limits and rigid timeouts (default: 120 seconds).
- **Input Sanitization**: Web dashboard requests and API inputs are validated and sanitized to prevent command injection and unauthorized filesystem operations.

---

## 6. Directory Structure & Key Files

```
LocalModelTesting/
├── .env.example                      # Environment configuration template
├── package.json                      # Dependencies and npm scripts
├── tsconfig.json                     # TypeScript compilation config
├── GEMINI.md                         # Core system & coding guidelines
├── prisma/
│   └── schema.prisma                 # PostgreSQL database schema & Prisma models
├── public/
│   ├── index.html                    # Web application frontend
│   ├── css/
│   │   └── styles.css                # Solarized Dark theme & responsive design system
│   └── js/
│       ├── app.js                    # Main controller, state management, table sorting
│       ├── about.js                  # Interactive system guide & architecture tour
│       ├── charts.js                 # Chart.js radar charts & comparative bar charts
│       ├── live-runner.js            # SSE stream listener & real-time assertions renderer
│       ├── modal.js                  # Dynamic modal dialogs for test inspection
│       └── test-studio.js            # Visual test creator & verifier sandbox playground
├── src/
│   ├── server.ts                     # Express server entry point & static asset host
│   ├── config.ts                     # Task domain definitions & system configuration
│   ├── evaluators/
│   │   ├── code-sandbox.ts           # Python/JS/Bash sandboxed unit tests
│   │   ├── math-verifier.ts          # LaTeX & exact symbolic math checker
│   │   ├── json-validator.ts         # Ajv JSON schema & tool-calling validator
│   │   ├── ifeval-verifier.ts        # Instruction-following & negative constraint engine
│   │   ├── semantic-verifier.ts      # Fact checklists, ROUGE-L & repetition detector
│   │   ├── niah-engine.ts            # Needle-In-A-Haystack long-context evaluator
│   │   ├── kg-verifier.ts            # Knowledge Graph triple extraction validator
│   │   ├── rag-evaluator.ts          # RAG context faithfulness & groundedness
│   │   ├── consensus-judge.ts        # Multi-judge rubric panel for qualitative text
│   │   ├── performance-profiler.ts   # Hardware metrics, TTFT & TPS profiler
│   │   ├── failure-diagnostics.ts    # 7-Factor failure autopsy diagnostic engine
│   │   └── evaluator.test.ts         # Standalone unit tests for all evaluators
│   ├── services/
│   │   ├── lm-studio.ts              # LM Studio API client & lms CLI manager
│   │   ├── benchmark-orchestrator.ts # Execution scheduler & SSE event broadcaster
│   │   ├── default-suites.ts         # Built-in benchmark test batteries
│   │   ├── real-dataset-loader.ts    # Official dataset ingestion (HumanEval, GSM8K, IFEval, BFCL, AIME, ClassEval, LongBench, RULER)
│   │   ├── model-dossier-engine.ts   # Comprehensive model deepdive & traffic light generator
│   │   ├── recommendation-engine.ts  # Multi-domain Pareto routing & ranking matrix
│   │   ├── task-router.ts            # Dynamic runtime task-to-model dispatcher
│   │   └── seed-database.ts          # Database test suite seeder
│   ├── routes/
│   │   ├── model-routes.ts           # Model discovery, loading, and scanning APIs
│   │   ├── test-suite-routes.ts      # Test suite and test case management APIs
│   │   ├── benchmark-routes.ts       # Benchmark execution, SSE events, and reporting APIs
│   │   └── recommendation-routes.ts  # Domain recommendation & task routing APIs
│   └── utils/
│       ├── db.ts                     # Prisma client, dual-store cache, and persistence layer
│       ├── model-canonicalizer.ts    # Identifier normalization & cluster tiering
│       └── logger.ts                 # Formatted console logger
├── scripts/
│   ├── init-db.sh                    # PostgreSQL database initializer
│   ├── sync-cache-to-db.mjs          # Bidirectional cache <-> database sync utility
│   ├── batch-sweep-l4-l5.mjs         # Headless Level 4 & Level 5 benchmark sweep
│   ├── execute-level4-level5.mjs     # Single-model Level 4 & Level 5 executor
│   ├── adjudicate-model.mjs          # Model re-adjudication and scoring tool
│   ├── re-evaluate-all.mjs           # Batch test re-evaluator
│   └── test-verifiers.mjs            # Quick verifier smoke tester
└── data/
    ├── store_cache.json              # In-memory persistence fallback cache
    └── benchmarks/                   # Local dataset cache (HumanEval, GSM8K, IFEval, BFCL, AIME, ClassEval, LongBench)
```
