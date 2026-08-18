# LocalModelMatrix User & Operations Guide

This guide provides a comprehensive visual and operational walkthrough of every screen, tool, and workflow in **LocalModelMatrix**.

---

## 1. Interface & View Navigation

LocalModelMatrix features an Apple-inspired, high-density interface with frosted glass surfaces, hairline borders, and full Solarized Dark theme support.

```mermaid
graph TD
    NAV["Top Navigation Bar"] --> V1["1. Recommendations & Routing"]
    NAV --> V2["2. Model Deepdive (Dossiers)"]
    NAV --> V3["3. Live Benchmark Runner"]
    NAV --> V4["4. Matrix, Leaderboard & Radars"]
    NAV --> V5["5. Side-by-Side Diff & Remediation"]
    NAV --> V6["6. Visual Test Studio"]
    NAV --> V7["7. System Settings & DB"]
    NAV --> V8["8. Interactive About Guide"]
```

---

## 2. View-by-View Walkthrough

### View 1: Model Recommendations & Task Routing (`#view-recommendations`)
- **Purpose**: High-level decision intelligence. Tells you immediately which local model in your library is the best choice for specific tasks.
- **Key Features**:
  - **Cluster Filter Bar**: Filter recommendations across parameter sizes (`All Models`, `<10B`, `10B–20B`, `21B–40B`, `41B–80B`, `>80B`).
  - **Top Champion Cards**: Highlight the absolute leader in Coding, Structured JSON, Math Reasoning, Instruction Following, Life Sciences, Knowledge Graphs, RAG Search, and Low-Latency Chat.
  - **Domain Capability Routing Matrix**: Detailed cards displaying the winning model, runner-up rankings, key strengths, known weaknesses, and recommended production use-cases.

### View 2: Model Deepdive (Dossiers) (`#view-dossiers`)
- **Purpose**: Exhaustive single-model diagnostics, capability profiles, and deployment traffic lights.
- **Key Features**:
  - **Executive Summary & Radar Chart**: Visualizes the model's 7-axis capability radar and Pareto Efficiency Index.
  - **Deployment Traffic Light**: Categorizes model readiness into:
    - 🟢 `GREEN (Production Ready)`: Suitable for autonomous pipelines and user-facing workflows.
    - 🟡 `YELLOW (Guarded Usage)`: Requires system prompt guardrails and retry logic.
    - 🔴 `RED (Unsuitable)`: High risk of hallucinations, infinite loops, or syntax errors.
  - **5-Level Stress Ladder Cards**: Collapsible cards summarizing pass rates across Level 1 (Syntax) through Level 5 (32K Scale).
  - **Fine-Grained Failure Autopsy Panel**: Plain-English explanations of why specific tests failed and how to remediate prompts.
  - **Prompting Cookbook**: Model-specific recommended temperatures, system prompt templates, few-shot requirements, and stop tokens.
  - **Export Deepdive Report**: One-click export of the complete dossier to a publication-ready Markdown file.

### View 3: Live Benchmark Runner (`#view-runner`)
- **Purpose**: Real-time test execution terminal powered by Server-Sent Events (SSE).
- **Key Features**:
  - **Target Configuration**: Select Model, Test Battery (Level 1–5, HumanEval, GSM8K, IFEval, BFCL, AIME, ClassEval, LongBench), or Multi-Model Batch Sweep.
  - **Batch Run Preview**: Pre-checks which models in a batch are already completed and estimates sweep duration.
  - **Live Token Stream Terminal**: Displays tokens as they are emitted from LM Studio with sub-millisecond precision.
  - **Real-Time Assertions Table**: Live table showing Pass/Fail status, execution latency, TTFT, TPS, and instant verifier diagnostics for each test case.
  - **Controls**: Pause, Stop, and Restart buttons.

### View 4: Benchmark Leaderboard, Radars & Domain Matrix (`#view-matrix`)
- **Purpose**: Global fleet analytics, multi-model comparisons, and historical run records.
- **Key Features**:
  - **Fleet Leaderboard**: Sortable rankings by Composite Score, Pass@1 Rate, Tokens/Sec, Time to First Token, and Total Tests Executed.
  - **Comparative Capability Radars**: Multi-series radar charts comparing up to 5 models simultaneously across all task domains.
  - **5-Level Domain Breakdown Matrix**: Sticky-header table showing exact pass percentages across Level 1 Syntax, Level 2 Schema, Level 3 Logic, Level 4 Frontier, and Level 5 Scale, with a dedicated **Breaking Point** indicator.
  - **Historical Benchmark Runs Table**: Full log of all previous benchmark executions with exportable CSV and JSON data.

### View 5: Side-by-Side Model Diff & Remediation Hub (`#view-diff`)
- **Purpose**: Direct prompt-for-prompt comparative analysis and one-click test remediation.
- **Key Features**:
  - **Model A vs. Model B Comparator**: Select any two models to inspect how both responded to the exact same prompt, with side-by-side completions, execution metrics, and verifier logs.
  - **Remediation Hub**: Filter test results to show **Infrastructure Faults (0 tok/s)** or **False Negatives**. Re-run single failed tests with one click to update model scores without re-running the entire benchmark suite.

### View 6: Visual Test Studio (`#view-studio`)
- **Purpose**: Create custom benchmark test cases and test them live in a sandbox playground.
- **Key Features**:
  - **Test Case Creator**: Define test name, domain, difficulty, system prompt, user prompt, and verifier type.
  - **Interactive Verifier Sandbox**: Live preview of `CODE_SANDBOX`, `MATH_EXACT`, `JSON_SCHEMA`, `IFEVAL_RULES`, and `NIAH_RETRIEVAL` verifiers against sample outputs.
  - **Rule Builder**: Point-and-click interface to add negative constraints, word count boundaries, and XML wrappers.

### View 7: System Settings & Database (`#view-settings`)
- **Purpose**: Infrastructure management, cache backups, and database synchronization.
- **Key Features**:
  - **PostgreSQL Database Sync**: Check DB connection status, push schema migrations, and synchronize `store_cache.json` with PostgreSQL.
  - **Cache Backup & Restore**: Download timestamped JSON backups of the entire benchmark registry or restore previous snapshots.
  - **LM Studio Target Configuration**: Modify target URL (default: `http://127.0.0.1:1234/v1`) and probe local endpoints.

### View 8: Interactive About Guide (`#view-about`)
- **Purpose**: Comprehensive on-board encyclopedia with 7 sub-modules covering Architecture, the 5-Level Stress Ladder, Tab Tour, Verifier Philosophy, Performance Metrics, Developer Playbook, and FAQ.

---

## 3. Common Operational Workflows

### Workflow A: Benchmarking a Newly Downloaded Model
1. Open LM Studio and download your desired GGUF model (e.g., `google/gemma-4-e2b`).
2. Start the LM Studio Local Server (`http://127.0.0.1:1234`).
3. In LocalModelMatrix, navigate to **Live Runner**.
4. Click **Scan / Refresh Models**. Your new model will appear in the Model Selector.
5. Choose **Level 1 to Level 3 Standard Battery** (or a specific suite like **HumanEval Coding**).
6. Click **Launch Benchmark Run**. Watch the live token stream and real-time assertions table.
7. Once completed, navigate to **Model Deepdive** to review the generated capability radar and traffic light profile.

### Workflow B: Unattended Multi-Model Batch Sweep
1. Navigate to **Live Runner** and click the **Batch Sweep** toggle.
2. Select multiple candidate models (e.g., all models under 10B).
3. Choose the target test battery.
4. Click **Preview Batch**. The system displays which models have already been benchmarked and which are pending.
5. Click **Start Batch Sweep**. LocalModelMatrix automatically uses `lms load` and `lms unload` to cycle models sequentially through VRAM, logging results without requiring manual intervention.

### Workflow C: Remediation of Infrastructure & VRAM Drops
1. If a model was benchmarked while VRAM was constrained or LM Studio was restarting, the test will be classified under `INFRASTRUCTURE_HARNESS_FAULT (0 tok/s)`.
2. Navigate to **Side-by-Side Diff & Remediation Hub**.
3. Select the affected model and filter by **Infrastructure Faults**.
4. Click **Re-Run Test**. The test executes against the live model, updates `store_cache.json` and PostgreSQL, and recalculates the model's composite score.
