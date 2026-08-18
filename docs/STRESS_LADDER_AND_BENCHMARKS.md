# The 5-Level Stress Ladder & Benchmark Suites

LocalModelMatrix evaluates local models across an incrementally challenging **5-Level Stress Ladder**. This prevents evaluating models solely on simple conversational prompts, exposing the exact complexity ceiling where a model's reasoning, schema conformity, or context retention collapses.

---

## 1. The 5-Level Stress Ladder Overview

| Level | Tier Name | Primary Evaluation Focus | Target Datasets / Suites | Verifier Engines |
| :--- | :--- | :--- | :--- | :--- |
| **Level 1** | **Syntax & Baseline Grammar** | Fundamental formatting, basic arithmetic, single-function Python, string reversal | Core Coding, Basic Math, Simple Syntax | `CODE_SANDBOX`, `MATH_EXACT` |
| **Level 2** | **Schema & Strict Constraints** | Rigid JSON schemas, negative constraints, word boundaries, XML/Markdown wrappers | IFEval, JSON Tool Calling, Strict Formatting | `JSON_SCHEMA`, `IFEVAL_RULES` |
| **Level 3** | **Multi-Step Logic & Algorithms** | Multi-step mathematical reasoning, algorithmic logic, dynamic programming, biomedical extraction | HumanEval, GSM8K, Life Sciences, Knowledge Graphs | `CODE_SANDBOX`, `MATH_EXACT`, `KG_TRIPLES` |
| **Level 4** | **Frontier Engineering & Olympiad Math** | Berkeley Function Calling, AIME 2024 competition math, ClassEval multi-method OOP | BFCL v3, AIME 2024, ClassEval, STEM Proofs | `CODE_SANDBOX`, `MATH_EXACT`, `JSON_SCHEMA` |
| **Level 5** | **Scale & 32K Context Limits** | Multi-document synthesis, needle retrieval at 16K–32K, complex cross-document QA | LongBench (QASPER, MultiField), RULER, NIAH | `NIAH_RETRIEVAL`, `RAG_FAITHFULNESS`, `SEMANTIC_FACTS` |

---

## 2. Level-by-Level Deep Dive

### Level 1: Syntax & Baseline Grammar
- **Goal**: Verify that the model can understand baseline system instructions, maintain standard syntax, and produce clean code or numerical results without conversational fluff.
- **Representative Tests**:
  - `syntax-python-reverse-string`: Reverse a string in Python using slice notation.
  - `syntax-basic-arithmetic`: Compute arithmetic expressions with order of operations ($48 \div 2(9+3)$).
  - `syntax-markdown-table`: Generate a markdown table with specific columns and rows.
- **Passing Criteria**: 100% exact numerical match, zero syntax errors, and successful subprocess unit test pass.

### Level 2: Schema & Strict Constraints
- **Goal**: Test adherence to explicit negative constraints, strict JSON schemas, and exact boundary requirements (IFEval & Ajv).
- **Representative Tests**:
  - `ifeval-negative-forbidden-words`: Write a paragraph about artificial intelligence without using the letter `e` or specific forbidden words (`AI`, `robot`, `future`).
  - `ifeval-word-count-range`: Write a 120-to-150-word product review wrapped completely in double quotes.
  - `json-toolcall-api-payload`: Output valid JSON matching a strict schema with required parameters, enum validation, and nested arrays.
- **Passing Criteria**: Proportional credit for independent rule satisfaction (e.g., 3/3 rules passed = 100%, 2/3 = 67%). Zero credit if a hard negative constraint is violated.

### Level 3: Multi-Step Logic & Algorithms
- **Goal**: Evaluate deep algorithmic problem solving and multi-step reasoning without prompting hints.
- **Representative Benchmarks**:
  - **OpenAI HumanEval**: 164 Python algorithmic challenges executed against automated unit test suites (`assert func(args) == expected`).
  - **OpenAI GSM8K**: Multi-step grade-school mathematical word problems requiring intermediate step deductions and exact `\boxed{}` integer/fraction results.
  - **Life Sciences Suite**: Biomedical relation extraction from PubMed abstracts, clinical genomic variant interpretations, and drug mechanism classifications.
  - **Knowledge Graphs Suite**: Transforming unstructured clinical and technical paragraphs into structured Cypher queries, SPARQL queries, or JSON-LD triples.
- **Passing Criteria**: All unit tests in the sandbox pass cleanly without runtime exceptions or assertion errors; mathematical answer matches canonical ground truth.

### Level 4: Frontier Engineering & Olympiad Math
- **Goal**: Evaluate model performance on cutting-edge, industrial-grade engineering tasks and national competition-level mathematics.
- **Representative Benchmarks**:
  - **BFCL (Berkeley Function Calling Leaderboard v3)**: Complex function calling with nested JSON parameters, multiple candidate tools, parameter type coercion, and strict error handling.
  - **AIME 2024 (American Invitational Mathematics Examination)**: Competition-level integer-answer mathematics problems requiring deep, multi-phase symbolic reasoning.
  - **ClassEval**: Class-level software engineering benchmarks where models must generate entire Python classes with multiple interdependent methods, state management, and class invariants.
  - **STEM & Advanced Proofs**: Calculus, differential equations, and organic chemistry reaction mechanisms.
- **Passing Criteria**: Subprocess test harness executes the entire class definition against dozens of unit tests; AIME numerical answer matches canonical integer value ($0 \le n \le 999$).

### Level 5: Scale & 32K Context Limits
- **Goal**: Stress test context window limits, long-range dependency tracking, needle retrieval, and document groundedness from 4K up to 32K+ tokens.
- **Representative Benchmarks**:
  - **LongBench (QASPER, MultiFieldQA)**: Multi-page research papers and technical documentation stuffed into context, requiring precise factual question answering.
  - **RULER**: Needle-in-a-haystack retrieval and multi-needle aggregation distributed across large token buffers (4K, 8K, 16K, 32K tokens).
  - **RAG Vector Faithfulness Suite**: Retrieval-Augmented Generation faithfulness checks to guarantee that the model answers strictly using retrieved context without hallucinating external knowledge.
- **Passing Criteria**: Exact match on extracted needle facts; RAG faithfulness score $\ge 90\%$; zero hallucinated facts outside the stuffed context.

---

## 3. Domain-Specific Capability Suites

In addition to the 5-Level Stress Ladder, LocalModelMatrix provides dedicated industry domain suites:

```mermaid
pie title Benchmark Domain Distribution
    "Coding & Software Engineering" : 25
    "Mathematical & Symbolic Reasoning" : 20
    "Structured JSON & Tool Calling" : 15
    "Instruction Following (IFEval)" : 15
    "Life Sciences & Clinical Literature" : 10
    "Knowledge Graphs & Relation Extraction" : 5
    "Long Context & RAG Search" : 10
```

### 1. Coding & Software Engineering (`Coding`)
- **Focus**: Algorithmic problem solving, refactoring, bug fixing, test writing, and class-level architecture.
- **Evaluators**: `CODE_SANDBOX` (Python, JavaScript, Bash).
- **Metric**: Pass@1 unit test execution rate.

### 2. Structured JSON & Agent Tool Calling (`Structured_JSON`)
- **Focus**: Function calling, REST API payload generation, schema-constrained data extraction.
- **Evaluators**: `JSON_SCHEMA` (Ajv validator).
- **Metric**: Strict schema conformity, enum validation, required key presence.

### 3. Mathematical & Logical Reasoning (`Math_Reasoning`)
- **Focus**: Arithmetic, algebra, geometry, combinatorics, competition math, and symbolic derivations.
- **Evaluators**: `MATH_EXACT`.
- **Metric**: LaTeX `\boxed{}` token extraction, numeric tolerance ($\le 10^{-4}$), fraction reduction.

### 4. Instruction Adherence & Negative Constraints (`Instruction_Following`)
- **Focus**: Zero false positives on negative constraints, forbidden keywords, exact formatting wrappers.
- **Evaluators**: `IFEVAL_RULES`.
- **Metric**: Proportional constraint satisfaction percentage.

### 5. Life Sciences & Biomedical Literature (`Life_Sciences`)
- **Focus**: PubMed abstract synthesis, gene-variant effect predictions, clinical trial protocol queries.
- **Evaluators**: `SEMANTIC_FACTS`, `CONSENSUS_JUDGE`.
- **Metric**: Subject-predicate-object relation accuracy, factual checklist adherence.

### 6. Knowledge Graphs & Relation Extraction (`Knowledge_Graphs`)
- **Focus**: Unstructured text $\rightarrow$ RDF / JSON-LD / Cypher / SPARQL graphs.
- **Evaluators**: `KG_TRIPLES`.
- **Metric**: Triple precision, recall, schema linking conformity.

### 7. RAG & Semantic Vector Search (`RAG_Search`)
- **Focus**: Groundedness, citation accuracy, anti-hallucination defense.
- **Evaluators**: `RAG_FAITHFULNESS`.
- **Metric**: Grounded fact count vs. hallucinated claim penalty.

---

## 4. Dataset Ingestion & Caching (`src/services/real-dataset-loader.ts`)

Official benchmark datasets are automatically cached locally under `data/benchmarks/` to ensure offline reproducibility and high-speed benchmark execution.

```typescript
// Example: Ingesting official OpenAI HumanEval
const humanEvalTasks = await realDatasetLoader.loadOfficialHumanEval(20);

// Example: Ingesting official Berkeley Function Calling Leaderboard v3
const bfclTasks = await realDatasetLoader.loadOfficialBFCL(10);

// Example: Ingesting official AIME 2024 Competition Math
const aimeTasks = await realDatasetLoader.loadOfficialAIME2024(5);
```

### Supported Dataset Formats:
- `.jsonl`: Standard newline-delimited JSON (HumanEval, GSM8K, IFEval, LongBench Qasper).
- `.json`: Structured object dictionaries (ClassEval, BFCL v3).
- `.txt`: Raw context corpora for custom needle stuffing (Paul Graham essays, legal contracts).
