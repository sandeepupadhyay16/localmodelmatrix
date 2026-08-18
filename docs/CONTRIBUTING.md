# Contributing to LocalModelMatrix

We welcome contributions to **LocalModelMatrix**! Whether you are adding new benchmark datasets, refining deterministic verifiers, optimizing UI analytics, or expanding LM Studio integrations, this guide will help you get started.

---

## 1. Development Setup

### Prerequisites
- **Node.js**: v18.0.0+ (Tested on v20 and v22 LTS)
- **Python**: v3.9+ with `python3` accessible on system PATH
- **LM Studio**: Running locally with API Server on `http://127.0.0.1:1234`

### Installation
```bash
# Clone repository
git clone https://github.com/sandeepupadhyay16/localmodelmatrix.git
cd localmodelmatrix

# Install dependencies
npm install

# Start development server with hot-reloading
npm run dev
```

The web dashboard will be available at `http://localhost:3010`.

---

## 2. Core Architectural & Adjudication Rules (`GEMINI.md`)

All contributions must strictly adhere to the guidelines codified in [`GEMINI.md`](file:///home/supadhyay/AI-Projects/LocalModelTesting/GEMINI.md):

### Rule 1: Zero False Negatives in Deterministic Verifiers
- **Math Verifiers (`MATH_EXACT`)**: Always extract answers from `\boxed{...}`, strip LaTeX wrappers (`\text`, `\mathbf`, `\mathrm`, `\displaystyle`), handle multiple-choice prefixes (`(A)`, `Choice A:`, `\text{(A)}` $\rightarrow$ `A`), and apply floating-point tolerance ($\le 10^{-4}$). Never fail a model for formatting whitespace if the value is semantically identical.
- **IFEval Verifiers (`IFEVAL_RULES`)**: Enforce proportional scoring for independent rules (e.g. 2/3 rules satisfied = 67%). Hard negative constraints must never award full credit on violations.

### Rule 2: Infrastructure Fault vs. Model Reasoning Discrimination
- Never penalize a model's score for test harness failures. If output tokens = 0, elapsed time = 0ms, or an error contains `ECONNREFUSED`, `CUDA out of memory`, or `[ERROR: LM Studio]`, categorize as `INFRASTRUCTURE_HARNESS_FAULT`.
- Do not let infrastructure faults count as 0% reasoning failures on leaderboards or capability radars. Flag them for remediation.
- For generation timeouts reaching 8,192 tokens or `finish_reason === 'length'`, classify as `REASONING_BUDGET_EXHAUSTED`.

### Rule 3: Strict Canonical Keying & Cluster Classification
- Always resolve model IDs through `normalizeModelIdentifier()` and [`src/utils/model-canonicalizer.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/utils/model-canonicalizer.ts) before creating database records or caching results.
- Classify MoE models by **active parameters** alongside **total parameters** to prevent unfair parameter-tier clustering.

### Rule 4: Dual-Store Synchronization Parity
- Keep `data/store_cache.json` and PostgreSQL in strict synchronization. Any batch mutation or re-evaluation script must update both stores or trigger `scripts/sync-cache-to-db.mjs`.

### Rule 5: UI/UX & Design Standards
- Adhere to the established **Solarized Dark** theme with frosted glass cards, hairline borders, and Action Blue accents.
- Large data matrices must feature frozen headers, resizable columns, and auto-clamped widths. Avoid horizontal page scrolling on standard displays.

---

## 3. How to Add a New Benchmark Dataset

1. Open [`src/services/real-dataset-loader.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/services/real-dataset-loader.ts).
2. Add a new loader method adhering to the `RawBenchmarkItem` interface:
   ```typescript
   export async function loadMyCustomBenchmark(limit: number = 10): Promise<RawBenchmarkItem[]> {
     // 1. Download or read local JSON/JSONL dataset
     // 2. Map items to RawBenchmarkItem format
     return items.map(item => ({
       name: `CustomSuite/${item.id}`,
       category: 'Coding',
       prompt: item.prompt,
       expectedOutput: item.groundTruth,
       verifierType: 'CODE_SANDBOX',
       verifierConfig: {
         language: 'python',
         unitTest: item.unitTest
       },
       stressLevel: 3,
       difficulty: 'HARD',
       weight: 1.5
     }));
   }
   ```
3. Register the new suite in [`src/services/default-suites.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/services/default-suites.ts).
4. Add a unit test in [`src/evaluators/evaluator.test.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/evaluator.test.ts).

---

## 4. How to Implement a New Verifier

1. Create a new verifier file in `src/evaluators/my-verifier.ts`.
2. Implement the evaluation function:
   ```typescript
   export interface MyVerifierConfig {
     // Specific configuration fields
   }

   export interface MyVerifierResult {
     isPassed: boolean;
     score: number; // 0 to 100
     logs: any;
     error?: string;
   }

   export async function evaluateMyVerifier(
     rawOutput: string,
     config: MyVerifierConfig
   ): Promise<MyVerifierResult> {
     // Deterministic verification logic
   }
   ```
3. Integrate the verifier into [`src/services/benchmark-orchestrator.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/services/benchmark-orchestrator.ts).
4. Add corresponding failure diagnostic hooks in [`src/evaluators/failure-diagnostics.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/failure-diagnostics.ts).
5. Update [`src/evaluators/evaluator.test.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/evaluator.test.ts) to cover both positive and edge-case negative assertions.

---

## 5. Running the Test Suite

Before opening a pull request, ensure all test suites pass cleanly:

```bash
# Runs frontend syntax checks, evaluator unit tests, and TypeScript typecheck
npm test
```

Expected output:
```
> local-model-matrix@1.0.0 test
> npm run check:frontend && npm run test:evaluators && tsc --noEmit

[PASS] Code Sandbox (Python) passed!
[PASS] Math Verifier passed!
[PASS] JSON Schema Validator passed!
[PASS] IFEval Verifier passed!
[PASS] Semantic Verifier passed!
[PASS] NIAH Long-Context Evaluator passed!
[PASS] Failure Diagnostic Engine passed!
[PASS] Level 4: BFCL Tool Calling Evaluator passed!
[PASS] Level 4: AIME 2024 Integer Evaluator passed!
[PASS] Level 4: ClassEval Sandbox Execution passed!
[PASS] Level 5: LongBench Fact Evaluator passed!
=== Test Summary: 11 passed, 0 failed ===
```

---

## 6. Pull Request Guidelines

1. Fork the repository and create a feature branch (`git checkout -b feature/my-new-verifier`).
2. Commit your changes with clear, descriptive commit messages.
3. Verify that `npm test` passes without any errors.
4. Push to your branch and open a Pull Request against `main`.
