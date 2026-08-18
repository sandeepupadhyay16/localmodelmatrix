# LocalModelMatrix 🧠⚡

> **Enterprise-Grade Local LLM Benchmark Suite, Zero-Hallucination Evaluation Engine & Task Routing Platform for LM Studio**

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/badge/node-%3E%3D18.0.0-brightgreen.svg)](https://nodejs.org)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.7-blue.svg)](https://www.typescriptlang.org/)
[![Prisma](https://img.shields.io/badge/Prisma-5.22-darkblue.svg)](https://www.prisma.io/)
[![LM Studio Compatible](https://img.shields.io/badge/LM%20Studio-v0.3%2B-purple.svg)](https://lmstudio.ai/)
[![Deterministic Verifiers](https://img.shields.io/badge/Verifiers-100%25%20Deterministic-success.svg)](#-zero-hallucination-deterministic-verifiers)
[![Stress Ladder](https://img.shields.io/badge/Stress%20Ladder-5%20Levels-orange.svg)](#-the-5-level-stress-ladder)

---

## 📖 Table of Contents

- [Overview](#-overview)
- [Key Features](#-key-features)
- [The 5-Level Stress Ladder](#-the-5-level-stress-ladder)
- [Zero-Hallucination Deterministic Verifiers](#-zero-hallucination-deterministic-verifiers)
- [7-Factor Root Cause Failure Autopsy](#-7-factor-root-cause-failure-autopsy)
- [System Architecture](#-system-architecture)
- [Quick Start](#-quick-start)
- [Interface Tour](#-interface-tour)
- [Exhaustive Documentation Index](#-exhaustive-documentation-index)
- [Testing & Quality Assurance](#-testing--quality-assurance)
- [Contributing](#-contributing)
- [License](#-license)

---

## 🌟 Overview

**LocalModelMatrix** is a full-stack benchmark orchestration, performance analysis, and task-routing platform built specifically for local Large Language Models (LLMs) running via **LM Studio**.

Traditional LLM evaluation relies heavily on "LLM-as-a-Judge" prompts, which introduce non-deterministic circular hallucinations, prompt drift, and subjective bias. LocalModelMatrix solves this by enforcing **100% deterministic ground-truth verification**:
- Code is executed in sandboxed Python/JS subprocesses against automated unit test suites (`assert`).
- Math is verified symbolically using LaTeX parsers, fraction solvers, and floating-point tolerance ($\le 10^{-4}$).
- Structured JSON and function calling are validated using rigid **Ajv Draft-07 schemas**.
- Instruction adherence is measured via **20+ verifiable rule checkers (IFEval)**.
- Context retention is evaluated with **Needle-In-A-Haystack (NIAH)** across 2K to 32K token windows.
- In-depth **7-Factor Failure Autopsies** explain exactly *why* a model failed and how to remediate prompts.

---

## ✨ Key Features

1. **Deterministic Ground-Truth Verification**: 9 specialized verifiers executing real assertions without subjective LLM grading.
2. **5-Level Calibrated Stress Ladder**: Evaluates models from Level 1 (Syntax & Grammar) through Level 5 (32K Scale & Multi-Document Synthesis).
3. **Official Industry Datasets**: Pre-integrated with OpenAI HumanEval, GSM8K, Google IFEval, Berkeley Function Calling Leaderboard v3 (BFCL), AIME 2024 Competition Math, ClassEval, LongBench, and RULER.
4. **Real-Time Token Streaming (SSE)**: Server-Sent Events bus streaming completions with sub-millisecond TTFT (Time to First Token) and TPS (Tokens Per Second) profiling.
5. **LM Studio `lms` CLI Integration**: Unattended multi-model batch sweeps that automatically load, benchmark, and unload model weights from GPU VRAM.
6. **Model Dossier & Deployment Traffic Lights**: Comprehensive capability dossiers featuring 7-axis radar charts, failure breakdown, prompting cookbooks, and deployment readiness statuses (🟢 Green, 🟡 Yellow, 🔴 Red).
7. **Side-by-Side Model Diff & Remediation Hub**: Direct prompt-for-prompt output comparison and one-click re-evaluation of failed tests.
8. **Dual-Store Persistence**: Zero-configuration standalone mode with in-memory JSON cache (`store_cache.json`) alongside full PostgreSQL/Prisma relational sync.
9. **Parameter Clustering & Pareto Efficiency**: Normalizes GGUF naming variations, classifies MoE vs. Dense models, and ranks hardware efficiency via the **Pareto Efficiency Index**.

---

## 🪜 The 5-Level Stress Ladder

```mermaid
flowchart LR
    L1["Level 1<br/><b>Syntax & Grammar</b><br/>Basic math & syntax"]
    L2["Level 2<br/><b>Schema & Rules</b><br/>JSON & IFEval constraints"]
    L3["Level 3<br/><b>Multi-Step Logic</b><br/>HumanEval & GSM8K"]
    L4["Level 4<br/><b>Frontier & Olympiad</b><br/>BFCL, AIME 2024, ClassEval"]
    L5["Level 5<br/><b>Scale & 32K Context</b><br/>LongBench & RULER"]

    L1 --> L2 --> L3 --> L4 --> L5
```

| Level | Benchmark Suite | Verification Method | Primary Capability Measured |
| :--- | :--- | :--- | :--- |
| **Level 1** | Syntax & Baseline Grammar | Deterministic Parser & Regex | Zero-shot formatting, single-step arithmetic, clean markdown |
| **Level 2** | Schema & Negative Constraints | Ajv Schema & IFEval Engine | Rigid JSON schemas, forbidden words, exact word boundaries |
| **Level 3** | Multi-Step Logic & Algorithms | Sandboxed Unit Tests & Solver | HumanEval algorithms, GSM8K multi-step math, Life Sciences |
| **Level 4** | Frontier Engineering & Olympiad | Subprocess Harness & Symbolic | Berkeley Function Calling, AIME 2024 Math, ClassEval OOP |
| **Level 5** | Scale & 32K Context Retrieval | NIAH Engine & RAG Evaluator | LongBench multi-document QA, RULER needle aggregation |

*For complete details, see [docs/STRESS_LADDER_AND_BENCHMARKS.md](docs/STRESS_LADDER_AND_BENCHMARKS.md).*

---

## 🔬 Zero-Hallucination Deterministic Verifiers

| Evaluator Engine | Target Modality | Execution & Verification Details |
| :--- | :--- | :--- |
| **`CODE_SANDBOX`** | Python / JS / Bash | Sandboxed subprocess running automated assertions (`assert func(input) == expected`). |
| **`MATH_EXACT`** | Mathematics & Logic | LaTeX `\boxed{}` extraction, fraction reduction, and floating-point tolerance ($\le 10^{-4}$). |
| **`JSON_SCHEMA`** | Structured Tool Calling | Ajv Draft-07 JSON schema validation, required properties, and enum boundary checks. |
| **`IFEVAL_RULES`** | Instruction Adherence | 20+ verifiable rule checkers (forbidden words, word counts, case rules, XML wrappers). |
| **`NIAH_RETRIEVAL`** | Long-Context Needle | Target needle extraction across 2K to 32K token windows with distractor injection. |
| **`SEMANTIC_FACTS`** | Fact Extraction & RAG | Atomic Subject-Predicate-Object relation verification, ROUGE-L, and repetition loop detection. |
| **`KG_TRIPLES`** | Knowledge Graphs | RDF/JSON-LD/Cypher relation extraction precision, recall, and schema linking. |
| **`RAG_FAITHFULNESS`**| Context Groundedness | Attribution checking with strict penalties for hallucinated out-of-context claims. |
| **`CONSENSUS_JUDGE`** | Qualitative Text | 4-dimension rubric panel (Factuality, Completeness, Clarity, Conciseness) for open creative tasks. |

*For complete details, see [docs/VERIFIERS_AND_METRICS.md](docs/VERIFIERS_AND_METRICS.md).*

---

## 🩺 7-Factor Root Cause Failure Autopsy

When a test fails, LocalModelMatrix automatically classifies the failure into one of seven root-cause categories:

1. **`INFRASTRUCTURE_HARNESS_FAULT`**: 0 tok/s or connection drop; flagged for re-run without distorting reasoning scores.
2. **`REASONING_BUDGET_EXHAUSTED`**: Model exceeded the 8,192 token limit in infinite reasoning loops.
3. **`FORMAT_SCHEMA_VIOLATION`**: Malformed JSON or unescaped characters.
4. **`PROMPT_BRITTLENESS`**: Model violated a negative constraint, case rule, or word boundary.
5. **`LOGIC_FACTUAL_DEFICIT`**: Python assertion error or wrong mathematical result.
6. **`REASONING_DRIFT`**: Degradation over long generation chains or token repetition loops.
7. **`EVALUATOR_INFLEXIBILITY`**: Evaluator auto-adjusts normalization to grant full credit for semantically identical answers.

---

## 🏛️ System Architecture

```mermaid
graph TB
    subgraph UI ["Web Dashboard (Vanilla JS + CSS)"]
        DASH["Leaderboard, Radars, Live Runner, Dossiers & Test Studio"]
    end

    subgraph API ["Express Server (Port 3010)"]
        ROUTES["REST Endpoints & SSE Streamer"]
        ORCH["Benchmark Orchestrator"]
        DIAG["Failure Autopsy Engine"]
        CANON["Model Canonicalizer"]
    end

    subgraph VERIFY ["Deterministic Harness"]
        SANDBOX["Code Sandbox"]
        SOLVER["Math Solver"]
        AJV["Ajv Schema Validator"]
        IFEVAL["IFEval Rule Engine"]
    end

    subgraph PERSIST ["Dual-Store Persistence"]
        PG[("PostgreSQL / Prisma")]
        JSON[("store_cache.json")]
    end

    subgraph INFER ["LM Studio Engine"]
        LMS_REST["REST API (:1234)"]
        LMS_CLI["lms CLI"]
    end

    UI <-->|REST / SSE| API
    API --> ORCH
    ORCH --> INFER
    ORCH --> VERIFY
    ORCH --> DIAG
    ORCH --> PERSIST
```

*For complete details, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).*

---

## 🚀 Quick Start

### 1. Prerequisites
- **Node.js**: v18+ (Tested on v20 and v22 LTS)
- **Python**: v3.9+ (`python3` available in terminal)
- **LM Studio**: Running locally with API Server on `http://127.0.0.1:1234`

### 2. Installation
```bash
git clone https://github.com/sandeepupadhyay16/localmodelmatrix.git
cd localmodelmatrix
npm install
```

### 3. Configure Environment
```bash
cp .env.example .env
```
*(Default settings connect automatically to `http://127.0.0.1:1234/v1` and use local cache persistence).*

### 4. Launch Application
```bash
npm run dev
```
Open your browser to: **`http://localhost:3010`**

---

## 🖥️ Interface Tour

LocalModelMatrix features 8 dedicated views designed for maximum operational clarity:

| Tab | View Name | Key Utility |
| :--- | :--- | :--- |
| **1** | **Recommendations & Task Routing** | Instant executive model recommendations for Coding, JSON, Math, IFEval, Life Sciences, and RAG. |
| **2** | **Model Deepdive (Dossiers)** | 7-axis radar charts, deployment traffic lights (🟢/🟡/🔴), failure autopsies, and prompting cookbooks. |
| **3** | **Live Benchmark Runner** | Real-time token streaming terminal with sub-millisecond TTFT, TPS, and live assertion tracking. |
| **4** | **Matrix, Leaderboard & Radars** | Global model rankings, multi-model radar overlays, and 5-Level Stress Ladder breakdown matrix. |
| **5** | **Side-by-Side Diff & Remediation** | Direct prompt-by-prompt model comparator and one-click test case remediation hub. |
| **6** | **Visual Test Studio** | Visual rule builder and live sandbox playground to create and preview custom benchmark tests. |
| **7** | **System Settings & Database** | PostgreSQL sync, JSON cache backups, and LM Studio endpoint diagnostics. |
| **8** | **Interactive About Guide** | On-board architecture guide, stress ladder playbook, verifier specifications, and FAQs. |

*For complete details, see [docs/USER_GUIDE.md](docs/USER_GUIDE.md).*

---

## 📚 Exhaustive Documentation Index

Dive deeper into every component of LocalModelMatrix:

- 🏗️ **[System Architecture & Design](docs/ARCHITECTURE.md)**: Deep dive into the orchestrator, dual-store persistence, SSE event bus, and model canonicalization.
- 🪜 **[5-Level Stress Ladder & Benchmark Datasets](docs/STRESS_LADDER_AND_BENCHMARKS.md)**: Specifications of Levels 1–5, dataset sources (HumanEval, GSM8K, IFEval, BFCL, AIME, ClassEval, LongBench), and ingestion pipelines.
- 🔬 **[Deterministic Verifiers & Metrics](docs/VERIFIERS_AND_METRICS.md)**: Detailed algorithms for all 9 verifiers, 7-factor failure taxonomy, TTFT, TPS, and Pareto Efficiency Index formulas.
- 📡 **[REST API & SSE Reference](docs/API_REFERENCE.md)**: Complete endpoint documentation, request/response schemas, SSE event protocols, and curl examples.
- 📘 **[User & Operations Guide](docs/USER_GUIDE.md)**: Step-by-step user tutorials, batch sweeping workflows, failure debugging, and dossier export.
- ⚙️ **[Deployment, Hardware & Automation](docs/DEPLOYMENT_AND_CONFIGURATION.md)**: Hardware sizing (VRAM/RAM), LM Studio CLI setup, PostgreSQL configuration, and headless CLI batch scripts.
- 🤝 **[Contributing & Development Guide](docs/CONTRIBUTING.md)**: Coding standards, adding new datasets/verifiers, adhering to `GEMINI.md` guidelines, and testing.

---

## 🧪 Testing & Quality Assurance

LocalModelMatrix includes automated verification suites covering all evaluators, failure diagnostics, and frontend scripts:

```bash
npm test
```

Test output:
```
> local-model-matrix@1.0.0 test
> npm run check:frontend && npm run test:evaluators && tsc --noEmit

[PASS] Code Sandbox (Python) passed!
[PASS] Math Verifier passed (including LaTeX \text{(A)} and \mathbf{A} formats)!
[PASS] JSON Schema Validator passed!
[PASS] IFEval Verifier passed!
[PASS] Semantic Verifier passed!
[PASS] NIAH Long-Context Evaluator passed!
[PASS] Failure Diagnostic Engine passed (including Reasoning Budget Exhaustion)!
[PASS] Level 4: BFCL Tool Calling Evaluator passed!
[PASS] Level 4: AIME 2024 Integer Evaluator passed!
[PASS] Level 4: ClassEval Sandbox Execution passed!
[PASS] Level 5: LongBench Fact Evaluator passed!
=== Test Summary: 11 passed, 0 failed ===
```

---

## 🤝 Contributing

Contributions are welcome! Please review [docs/CONTRIBUTING.md](docs/CONTRIBUTING.md) and [GEMINI.md](GEMINI.md) before submitting pull requests.

---

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
