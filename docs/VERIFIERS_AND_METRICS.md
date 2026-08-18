# Deterministic Verifiers, Metrics & Failure Autopsy Engine

A defining differentiator of **LocalModelMatrix** is its **Zero-Hallucination Verification Architecture**. Rather than grading model outputs using another subjective LLM ("LLM-as-a-Judge")—which introduces non-deterministic hallucinations, temperature drift, and self-preference bias—LocalModelMatrix uses **100% deterministic ground-truth verifiers** coupled with a **7-Factor Failure Autopsy Engine**.

---

## 1. The 9 Deterministic Verifiers

```mermaid
graph LR
    subgraph Execution ["1. Code Execution"]
        V1["CODE_SANDBOX<br/>(Subprocess Python/JS/Bash)"]
    end

    subgraph Symbolic ["2. Formal & Symbolic Logic"]
        V2["MATH_EXACT<br/>(LaTeX & Symbolic Solver)"]
        V3["JSON_SCHEMA<br/>(Ajv Schema Validator)"]
        V4["IFEVAL_RULES<br/>(20+ Negative Constraints)"]
    end

    subgraph Knowledge ["3. Knowledge & Context"]
        V5["NIAH_RETRIEVAL<br/>(Needle In Haystack)"]
        V6["SEMANTIC_FACTS<br/>(S-P-O Relations & Checklists)"]
        V7["KG_TRIPLES<br/>(Triple Extraction & Cypher)"]
        V8["RAG_FAITHFULNESS<br/>(Context Groundedness)"]
    end

    subgraph Qualitative ["4. Qualitative Panel"]
        V9["CONSENSUS_JUDGE<br/>(Multi-Judge Rubrics)"]
    end
```

### 1.1 `CODE_SANDBOX` (Code Execution Sandbox)
- **Source**: [`src/evaluators/code-sandbox.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/code-sandbox.ts)
- **Supported Languages**: Python (`python3`), JavaScript (`node`), Bash (`bash`).
- **How it works**:
  1. Extracts generated code from markdown code fences (` ```python ... ``` `) or raw completions.
  2. Synthesizes a standalone test script combining the model's implementation with pre-compiled assertion suites (`assert entry_point(args) == expected`).
  3. Executes the script in an isolated subprocess with rigid execution timeouts (default: 120s) and memory caps.
  4. Returns `isPassed: true` and `score: 100` only if the subprocess exits with returncode `0` and stdout confirms all assertions passed.
- **Safety**: Subprocess runs under non-root unprivileged isolation with timeout termination.

### 1.2 `MATH_EXACT` (Mathematical & Symbolic Verifier)
- **Source**: [`src/evaluators/math-verifier.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/math-verifier.ts)
- **How it works**:
  1. **Robust Answer Extraction**: Automatically isolates the final answer from `\boxed{...}` or final conclusion lines (`Answer: ...`).
  2. **LaTeX Normalization**: Strips formatting wrappers (`\text{...}`, `\mathrm{...}`, `\mathbf{...}`, `\textbf{...}`, `\textit{...}`, `\displaystyle`, `\quad`, etc.) and math formatting (`$`, `\left`, `\right`, `\times`, `\cdot`).
  3. **Multiple-Choice Prefix Normalization**: Normalizes `(A)`, `Option A:`, `Choice B`, `\text{(A)}`, `\mathbf{A}` $\rightarrow$ `A`.
  4. **Fraction & Numerical Solver**: Resolves LaTeX fractions (`\frac{a}{b}`, `\dfrac{a}{b}`) to decimal equivalents and compares against the ground truth with a strict numerical tolerance ($\le 10^{-4}$).
- **Adjudication Rule**: Zero False Negatives. Never fail a model due to minor formatting whitespace if the mathematical value or choice letter is semantically identical.

### 1.3 `JSON_SCHEMA` (JSON Schema & Tool-Call Validator)
- **Source**: [`src/evaluators/json-validator.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/json-validator.ts)
- **How it works**:
  1. Extracts JSON payloads enclosed in markdown backticks or searches for outermost `{ ... }` and `[ ... ]` delimiters.
  2. Evaluates the parsed JSON against formal Draft-07 JSON Schemas using **Ajv**.
  3. Checks required properties, data types (integer, string, array, object), string regex patterns, and enum constraints.
  4. If invalid, generates fine-grained schema error logs detailing exact property paths and missing fields.

### 1.4 `IFEVAL_RULES` (Verifiable Instruction Following Engine)
- **Source**: [`src/evaluators/ifeval-verifier.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/ifeval-verifier.ts)
- **How it works**: Evaluates strict positive, negative, and structural rules without ambiguity:
  - **Negative Constraints**: Forbidden words, forbidden characters, banned letters (e.g., "Do not use the letter 'e'").
  - **Length & Boundaries**: Exact word counts, word intervals `[min, max]`, exact sentence counts, exact paragraph counts.
  - **Wrappers & Delimiters**: Complete double-quote wrapping, markdown headers (`#`, `##`), XML tag enclosing (`<response>...</response>`), JSON block wrapping.
  - **Case Constraints**: All uppercase, all lowercase, title case, capitalized sentences.
  - **Structural Formats**: Bullet point count, numbered list formatting, table structure.
- **Scoring**: Computes proportional scores based on independent rule evaluation (e.g., 2 out of 3 rules satisfied = 67% score). Violations of hard negative constraints yield an immediate 0% penalty.

### 1.5 `NIAH_RETRIEVAL` (Needle-In-A-Haystack Engine)
- **Source**: [`src/evaluators/niah-engine.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/niah-engine.ts)
- **How it works**:
  1. Places a target factual "needle" (e.g., `"The special magic secret code is 948291"`) at specific depth percentages ($0\%, 25\%, 50\%, 75\%, 100\%$) within large context corpora (2K to 32K tokens).
  2. Inserts adversarial distractor facts to evaluate needle confusion.
  3. Prompts the model to extract the secret code.
  4. Validates exact token extraction and measures retrieval degradation across context depths.

### 1.6 `SEMANTIC_FACTS` (Semantic & Fact Checklist Verifier)
- **Source**: [`src/evaluators/semantic-verifier.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/semantic-verifier.ts)
- **How it works**:
  1. Breaks ground truth into mandatory atomic Subject-Predicate-Object (S-P-O) relations and factual claims.
  2. Verifies presence and relational binding of each fact in the model completion.
  3. Computes ROUGE-L and BLEU scores for lexical overlap while penalizing hallucinated contradictory claims.
  4. Includes a Repetition Loop Detector that flags degenerate token loops.

### 1.7 `KG_TRIPLES` (Knowledge Graph Relation Verifier)
- **Source**: [`src/evaluators/kg-verifier.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/kg-verifier.ts)
- **How it works**:
  1. Extracts RDF/JSON-LD/Cypher graph representations from model completions.
  2. Validates graph syntax and schema entity-type linkages.
  3. Computes Precision, Recall, and F1 score against canonical knowledge graph triples.

### 1.8 `RAG_FAITHFULNESS` (RAG & Vector Search Evaluator)
- **Source**: [`src/evaluators/rag-evaluator.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/rag-evaluator.ts)
- **How it works**:
  1. Verifies that every assertion made by the model is directly attributable to the provided context document.
  2. Applies severe hallucination penalties when the model introduces external facts not present in the prompt context.

### 1.9 `CONSENSUS_JUDGE` (Multi-Judge Rubric Panel)
- **Source**: [`src/evaluators/consensus-judge.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/consensus-judge.ts)
- **How it works**:
  - Reserved for qualitative and creative tasks.
  - Grades completions across four weighted dimensions: **Factuality (40%)**, **Completeness (30%)**, **Clarity (15%)**, and **Conciseness (15%)**.

---

## 2. The 7-Factor Root-Cause Failure Autopsy Engine

Whenever a test fails or scores $< 100\%$, the **Failure Diagnostic Engine** ([`src/evaluators/failure-diagnostics.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/failure-diagnostics.ts)) automatically executes a root-cause autopsy:

| Failure Category | Root Cause Description | Production Risk | Automated Mitigation Suggestion |
| :--- | :--- | :--- | :--- |
| `INFRASTRUCTURE_HARNESS_FAULT` | 0 tokens emitted, 0ms elapsed time, `ECONNREFUSED`, CUDA OOM, or model unallocated in VRAM. | False 0% score distorts leaderboards and model selection. | Re-load model into VRAM and re-run via Remediation Hub. |
| `REASONING_BUDGET_EXHAUSTED` | `finish_reason === 'length'` or generation hit 8,192 token limit in infinite reasoning loop. | Unbounded latency, hanging API calls, and runaway compute costs. | Add explicit output length caps (e.g. "Answer in under 300 words") or adjust temperature. |
| `FORMAT_SCHEMA_VIOLATION` | Invalid JSON syntax, unescaped quotes, missing required schema properties, or missing markdown fences. | Downstream API parsers will throw fatal runtime exceptions. | Add JSON Schema definition to system prompt or use JSON mode / grammars. |
| `PROMPT_BRITTLENESS` | Model violated a rigid negative constraint, case rule, or exact word count boundary. | Model cannot follow strict business logic or compliance rules. | Use few-shot exemplars and place negative constraints at the very end of the prompt. |
| `LOGIC_FACTUAL_DEFICIT` | Code failed unit test assertion, math solver yielded wrong number, or hallucinated false claim. | Catastrophic logical errors in production software and calculation tools. | Select a higher parameter model or specialized reasoning model (e.g., Qwen Coder, DeepSeek R1). |
| `REASONING_DRIFT` | Model started solving problem correctly but drifted off-topic, lost context, or entered token repetition loops. | Degradation on long-horizon reasoning tasks. | Lower temperature ($\le 0.2$), adjust repetition penalty, or break task into smaller steps. |
| `EVALUATOR_INFLEXIBILITY` | Model produced semantically correct answer but differed on whitespace or unessential wrapper formatting. | Benchmark false negative. | Verifier automatically adjusts normalization to grant full credit. |

---

## 3. Performance Profiling & Hardware Metrics

During test execution, the Performance Profiler ([`src/evaluators/performance-profiler.ts`](file:///home/supadhyay/AI-Projects/LocalModelTesting/src/evaluators/performance-profiler.ts)) measures:

### 3.1 Time to First Token (TTFT)
$$\text{TTFT (ms)} = t_{\text{first\_token\_received}} - t_{\text{prompt\_dispatched}}$$
- Critical for interactive UI chat responsiveness.
- Captures prompt evaluation speed and KV cache prefill latency.

### 3.2 Tokens Per Second (TPS)
$$\text{TPS} = \frac{\text{Total Completion Tokens}}{\text{Generation Duration (seconds)}}$$
- Measures sustained auto-regressive generation speed on local hardware.

### 3.3 Pass@1 Accuracy
$$\text{Pass@1} = \frac{\sum_{i=1}^{N} \mathbb{I}(\text{test}_i = \text{passed})}{N} \times 100\%$$
- Percentage of test cases where the model succeeded on the very first generation attempt without retries.

### 3.4 Pareto Efficiency Index (PEI)
To evaluate the true hardware efficiency of local models, LocalModelMatrix computes the **Pareto Efficiency Index**:

$$\text{PEI} = \frac{\text{Composite Score}}{\text{VRAM Footprint (GB)}} \times \left(\frac{\text{Avg TPS}}{30}\right)$$

This metric rewards models that deliver frontier-level accuracy with minimal VRAM utilization and high token throughput.
