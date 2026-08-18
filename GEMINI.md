# LocalModelTesting System & Coding Guidelines

This document codifies hard-learned lessons, architectural rules, and evaluation standards derived from project development, benchmark audits, and failure autopsies. All future agent turns and automated tasks must adhere to these guidelines.

---

## 1. Benchmark Verifier Robustness & Adjudication Rules

### A. Mathematical & Exact Reasoning Verifiers (`MATH_EXACT`)
- **Robust Answer Extraction**:
  - Always extract the final answer from `\boxed{...}`, ignoring prompt placeholders (`x`, `number`, `letter`, `answer`).
  - Strip LaTeX formatting wrappers (`\text{...}`, `\mathrm{...}`, `\mathbf{...}`, `\textbf{...}`, `\textit{...}`, `\displaystyle`, `\quad`, etc.) and math formatting (`$`, `\left`, `\right`, `\times`, `\cdot`) before comparison.
  - Handle multiple-choice prefix variations (e.g., `(A)`, `Option A:`, `Choice B`, `\text{(A)}` $\rightarrow$ normalized to `A`).
  - Support LaTeX fraction parsing (`\frac{a}{b}`, `\dfrac{a}{b}`) and floating-point numeric tolerance checks (e.g., $\le 10^{-4}$).
- **Zero False Negatives**: Never fail a model simply because its formatting differs slightly from the ground-truth string if the mathematical value or choice letter is semantically and numerically identical.

### B. Instruction Following Verifiers (`IFEVAL_RULES`)
- **Strict Rule Enforcement**:
  - Measure individual constraints independently with proportional credit (e.g., 2/3 rules satisfied = 67% score).
  - Verify case constraints strictly (All Caps, All Lowercase, Title Case).
  - Check wrapper constraints (e.g., wrapped completely in double quotes, markdown headers, JSON blocks).
  - Check negative constraints (forbidden words, prohibited punctuation, word limits `[min, max]`).
- **Zero False Positives**: Never award 100% score to a response that violated an explicit negative or formatting constraint.

### C. Semantic & RAG Verifiers (`SEMANTIC_FACTS`, `RAG_FAITHFULNESS`)
- Prevent keyword-stuffing / anti-co-occurrence exploits: Ensure evaluation verifies subject-predicate-object relations, not just loose token presence.

---

## 2. Infrastructure Fault vs. Model Reasoning Discrimination

- **Never Blame the Model for Harness/Host Failures**:
  - If output tokens = 0, elapsed time = 0ms, or an error contains `ECONNREFUSED`, `socket hang up`, `CUDA out of memory`, or `[ERROR: LM Studio]`, categorize the failure as `INFRASTRUCTURE_HARNESS_FAULT`.
  - Infrastructure faults must **never** be counted as a 0% reasoning failure on model leaderboards or capability radars.
  - Flag these results for automated or manual re-run in the Remediation Hub.
- **Reasoning Budget Exhaustion**:
  - When `finish_reason === 'length'` or output tokens reach the generation ceiling (8,192 tokens), classify as `REASONING_BUDGET_EXHAUSTED`.
  - Maintain the generation ceiling at $\ge 8,192$ tokens to avoid truncating deep reasoning models (e.g., DeepSeek R1, Olmo Think, Qwen Coder).

---

## 3. Model Identification & Registry Canonicalization

- **Strict Canonical Keying**:
  - LM Studio and external harnesses emit inconsistent identifier paths (e.g., `lmstudio-community/gemma-4-e2b-it-gguf`, `google/gemma-4-e2b`, `gemma-4-e2b`).
  - Always resolve model IDs through `normalizeModelIdentifier()` and `model-canonicalizer.ts` before creating database entries, caching results, or rendering charts.
  - Never allow duplicate records for the same physical model.
- **MoE vs Dense Parameter Classification**:
  - Classify MoE models by active parameters alongside total parameters to ensure fair parameter-tier clustering (`<10B`, `10-20B`, `21-40B`, `41-80B`, `>80B`).

---

## 4. State Synchronization & Persistence Integrity

- **Dual-Store Parity**:
  - The in-memory cache (`data/store_cache.json`) and PostgreSQL database (`prisma/schema.prisma`) must remain strictly synchronized.
  - Any re-evaluation, score update, or benchmark run must update both stores or trigger `scripts/sync-cache-to-db.mjs`.
  - Always maintain timestamped backups of `store_cache.json` before batch mutations.

---

## 5. UI/UX Standards & Interaction Friction Prevention

- **Eliminate Clutter & Favor Progressive Disclosure**:
  - Keep analytical dashboards focused on data intelligence, performance matrices, and granular failure autopsies. Avoid gimmicky prompt wizards or static cookbooks.
  - All large tables and deep-dive panels must use collapsible cards and collapsible test suite groups.
- **Viewport & Overflow Resilience**:
  - Large matrices must feature sticky/frozen table headers, resizable columns, and auto-clamped widths to eliminate horizontal page scrolling on standard displays.
  - Modals must compute bounding box dimensions dynamically to prevent clipping on small or vertically constrained viewports.
- **Consistent Visual Language**:
  - Adhere to the established Solarized Dark theme.
  - Never use forbidden design clichés (untracked huge fonts, purple-on-dark, colored border glows, unstyled tables).
