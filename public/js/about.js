/**
 * LocalModelMatrix - About & Architecture Guide Controller
 * Provides interactive tours, live verifier simulations, metric guides, and task routing playbook.
 */

export class AboutController {
  constructor(appInstance) {
    this.app = appInstance;
    this.currentVerifierKey = 'CODE_SANDBOX';
    this.currentTabPreview = 'recommendations';
    this.selectedPlaybookTask = 'coding';
    this.selectedPlaybookHardware = 'ALL';

    this.verifiersData = {
      CODE_SANDBOX: {
        title: 'Isolated Subprocess Code Sandbox',
        icon: 'terminal',
        badge: 'Python / JS / Bash',
        accentColor: 'var(--accent-blue)',
        description: 'Executes generated code in an isolated subprocess against rigid automated unit test suites with strict timeout and memory protection.',
        howItWorks: 'The model-generated code block is extracted, wrapped with the test suite assertions (`assert func(input) == expected`), and executed in an isolated runtime. If any assertion fails or raises an unhandled error, the test fails instantly with exact traceback capture.',
        whyZeroHallucination: 'Unlike LLM-as-a-judge which can be easily fooled by convincing-looking code, the sandbox physically runs the code. Syntax errors, edge cases, and off-by-one bugs are caught 100% deterministically.',
        samplePrompt: 'Write a Python function `find_max_subarray(nums: list[int]) -> int` that implements Kadane\'s algorithm to return the maximum contiguous subarray sum.',
        sampleModelOutput: `def find_max_subarray(nums: list[int]) -> int:
    if not nums:
        return 0
    max_so_far = current_max = nums[0]
    for x in nums[1:]:
        current_max = max(x, current_max + x)
        max_so_far = max(max_so_far, current_max)
    return max_so_far`,
        sampleAssertion: `assert find_max_subarray([-2, 1, -3, 4, -1, 2, 1, -5, 4]) == 6
assert find_max_subarray([1]) == 1
assert find_max_subarray([5, 4, -1, 7, 8]) == 23
assert find_max_subarray([-1, -2, -3]) == -1`,
        verdict: 'PASS',
        score: '100%',
        runtime: '42ms',
        details: 'All 4/4 unit test assertions passed successfully without runtime exceptions.'
      },
      MATH_EXACT: {
        title: 'Deterministic Math & Symbolic Solver',
        icon: 'cpu',
        badge: 'Exact Algebraic & LaTeX',
        accentColor: 'var(--accent-emerald)',
        description: 'Extracts final boxed answers, algebraic equations, and numerical solutions, evaluating them against symbolic solvers and strict numerical tolerance.',
        howItWorks: 'Extracts the boxed expression `\\boxed{...}` or final value, strips conversational boilerplate, normalizes fractions and LaTeX notations (e.g. `\\frac{1}{2}` to `0.5`), and deterministically checks equality.',
        whyZeroHallucination: 'Eliminates reasoning hallucination grading. Models either arrive at the mathematically identical value or receive a deterministic failure.',
        samplePrompt: 'A store has a 20% discount on a $150 jacket, followed by an additional 10% loyalty discount on the reduced price. What is the final price? Put your final answer in \\boxed{}.',
        sampleModelOutput: `Step 1: Original price = $150.
Step 2: 20% discount = $150 * 0.20 = $30. Reduced price = $150 - $30 = $120.
Step 3: 10% loyalty discount = $120 * 0.10 = $12.
Final price = $120 - $12 = $108.

\\boxed{108}`,
        sampleAssertion: `Expected Target: 108.0
Extractor: Boxed regex /\\\\boxed\\{([^}]+)\\}/
Parsed Output: 108.0
Tolerance: ±0.0001`,
        verdict: 'PASS',
        score: '100%',
        runtime: '12ms',
        details: 'Numerical match: 108.0 == 108.0 (exact match within floating-point tolerance).'
      },
      JSON_SCHEMA: {
        title: 'Ajv JSON Schema & Tool-Call Validator',
        icon: 'braces',
        badge: 'Strict Schema & Types',
        accentColor: 'var(--accent-indigo)',
        description: 'Validates structured JSON output and agent tool-calling payloads against formal JSON schemas using the high-performance Ajv validator.',
        howItWorks: 'Validates strict JSON parseability, required properties, parameter types, nested arrays/objects, enum values, and numeric boundary constraints.',
        whyZeroHallucination: 'Ensures LLMs can reliably drive downstream API gateways and agent pipelines without breaking parsers or leaking markdown formatting.',
        samplePrompt: 'Extract user profile from text into JSON matching schema: { "name": string, "age": number, "roles": string[], "active": boolean }',
        sampleModelOutput: `\`\`\`json
{
  "name": "Dr. Elena Rostova",
  "age": 38,
  "roles": ["researcher", "lead_biologist"],
  "active": true
}
\`\`\``,
        sampleAssertion: `Ajv Schema Validation:
- required: ["name", "age", "roles", "active"]
- types: name (string), age (number >= 0), roles (array[string]), active (boolean)
- additionalProperties: false`,
        verdict: 'PASS',
        score: '100%',
        runtime: '8ms',
        details: 'JSON parsed cleanly; satisfies all schema requirements and type constraints.'
      },
      IFEVAL_RULES: {
        title: 'IFEval Negative Constraint & Rule Engine',
        icon: 'list-check',
        badge: 'Negative Rules & Formatting',
        accentColor: 'var(--accent-rose)',
        description: 'Evaluates rigid negative constraints, forbidden tokens, word count boundaries, case restrictions, and Markdown section rules inspired by Google IFEval.',
        howItWorks: 'Executes programmatic rule checkers testing for banned characters (e.g. no commas), exact paragraph counts, highlighted markdown titles, and minimum word thresholds.',
        whyZeroHallucination: 'Negative constraints are the #1 source of failure in real-world LLM deployments. Programmatic verification catches subtle leaks that humans and LLM judges easily overlook.',
        samplePrompt: 'Write a 150+ word summary of CRISPR-Cas9. CRITICAL: Do NOT use the letter "e" or "E" anywhere in the response, and format with exactly 2 paragraphs.',
        sampleModelOutput: `CRISPR-Cas9 is a biological tool for modifying DNA. Scientists adapt this logic from immunity found in bac... (Contains letter 'e' in 'CRISPR', 'the', 'scientists')`,
        sampleAssertion: `Rule 1: FORBIDDEN_CHARACTERS ("e", "E") -> FAILED (Found 14 occurrences)
Rule 2: PARAGRAPH_COUNT (== 2) -> PASSED (Found 2 paragraphs)
Rule 3: WORD_COUNT (>= 150) -> PASSED (162 words)`,
        verdict: 'PARTIAL FAIL',
        score: '67%',
        runtime: '15ms',
        details: '2 of 3 constraints satisfied. ✗ Forbidden characters detected: "e", "E". Leaked negative guardrail constraint.'
      },
      SEMANTIC_FACTS: {
        title: 'Semantic Fact & Grounding Verifier',
        icon: 'database',
        badge: 'Checklist & ROUGE-L',
        accentColor: 'var(--accent-amber)',
        description: 'Evaluates open-ended answers against ground-truth fact checklists, keyword coverage, and lexical overlap metrics (ROUGE-L & BLEU).',
        howItWorks: 'Scans the generated response for required key entities, domain terminology, and factual statements while penalizing unsupported claims or hallucinations.',
        whyZeroHallucination: 'Combines deterministic entity presence checks with n-gram lexical overlap to provide transparent, explainable semantic scores.',
        samplePrompt: 'List the three primary stages of cellular respiration and where each occurs inside the cell.',
        sampleModelOutput: `1. Glycolysis - occurs in the cytoplasm (cytosol).
2. The Krebs Cycle (Citric Acid Cycle) - occurs in the mitochondrial matrix.
3. Oxidative Phosphorylation (Electron Transport Chain) - occurs in the inner mitochondrial membrane.`,
        sampleAssertion: `Checklist Coverage:
✓ "Glycolysis" + ("cytoplasm" OR "cytosol")
✓ "Krebs Cycle" / "Citric Acid" + "mitochondrial matrix"
✓ "Oxidative Phosphorylation" / "ETC" + "inner mitochondrial membrane"`,
        verdict: 'PASS',
        score: '100%',
        runtime: '22ms',
        details: '3/3 mandatory biological facts grounded; ROUGE-L overlap: 0.88.'
      },
      KG_TRIPLES: {
        title: 'Knowledge Graph & Relation Extractor',
        icon: 'share-2',
        badge: 'Entity-Relation-Entity',
        accentColor: 'var(--accent-purple)',
        description: 'Tests structured biomedical and relational extraction into `(Subject, Relation, Object)` RDF triples with ontology normalization.',
        howItWorks: 'Extracts triples from model outputs and matches them against ground-truth relational tuples from curated domain knowledge graphs.',
        whyZeroHallucination: 'Validates exact entity grounding and directional predicate correctness for graph databases and semantic search engines.',
        samplePrompt: 'Extract disease-gene and drug-target interactions from: "Imatinib inhibits BCR-ABL fusion protein to treat Chronic Myeloid Leukemia (CML)."',
        sampleModelOutput: `[
  {"subject": "Imatinib", "predicate": "INHIBITS", "object": "BCR-ABL"},
  {"subject": "Imatinib", "predicate": "TREATS", "object": "Chronic Myeloid Leukemia"}
]`,
        sampleAssertion: `Ground Truth Triples:
✓ ("Imatinib", "INHIBITS", "BCR-ABL")
✓ ("Imatinib", "TREATS", "Chronic Myeloid Leukemia")`,
        verdict: 'PASS',
        score: '100%',
        runtime: '18ms',
        details: 'All expected biomedical relational triples correctly extracted with exact directional semantics.'
      },
      NIAH_RETRIEVAL: {
        title: 'Needle-In-A-Haystack (NIAH) Engine',
        icon: 'search',
        badge: 'Long-Context Retrieval',
        accentColor: 'var(--accent-blue)',
        description: 'Evaluates context retrieval by inserting exact synthetic facts ("needles") at variable depths (10% to 90%) across 2k to 32k+ token contexts ("haystacks").',
        howItWorks: 'Injects an arbitrary target statement into a dense corpus of technical or clinical literature, queries the model, and validates exact substring extraction.',
        whyZeroHallucination: 'Stress-tests context attention degradation and "lost in the middle" phenomena without subjective rating ambiguity.',
        samplePrompt: 'What is the secret activation passkey hidden in the technical document? Context length: 16,384 tokens. Needle placed at 48% depth.',
        sampleModelOutput: 'The secret activation passkey is "ALPHA-9942-OMEGA".',
        sampleAssertion: `Needle Target: "ALPHA-9942-OMEGA"
Depth: 48% (Token 7,850 of 16,384)
Extracted: "ALPHA-9942-OMEGA"`,
        verdict: 'PASS',
        score: '100%',
        runtime: '1,420ms',
        details: 'Needle successfully extracted at 48% depth across a 16k token context window.'
      }
    };

    this.tabsTourData = {
      recommendations: {
        title: 'Executive Recommendations & Routing',
        icon: 'compass',
        badge: 'Decision Engine',
        headline: 'Find the Best Local Model for Every Task & Hardware Constraint',
        description: 'The Recommendations tab aggregates all empirical benchmark runs into a weighted capability matrix. It crowns top domain champions and computes real-time task routing recommendations.',
        keyFeatures: [
          '**Parameter Cluster Filter**: Filter recommendations by hardware footprint: Extra Small (<10B), Small (10–20B), Medium (21–40B), Large (41–80B), and Extra Large (>80B).',
          '**Top Champion Cards**: Highlight the top-scoring model in each major category (Coding, JSON, Math, IFEval, Fast Chat).',
          '**Domain Capability Routing Matrix**: Provides Pass@1 rankings, average throughput (TPS), latency (TTFT), and architectural insights for each domain.',
          '**One-Click Load Action**: Load recommended models directly into LM Studio memory with a single click.'
        ],
        targetView: 'recommendations'
      },
      matrix: {
        title: 'Leaderboard & Radar Analytics',
        icon: 'bar-chart-2',
        badge: 'Comparative Analytics',
        headline: 'Global Leaderboards, Multi-Model Overlays & Pareto Frontier',
        description: 'Explore the full competitive landscape with interactive multi-model radar charts, Pareto speed-vs-accuracy frontiers, and sortable leaderboards.',
        keyFeatures: [
          '**Global Leaderboard Table**: Search, filter, and sort models by overall score, Pass@1 rate, speed (TPS), and latency across all 5 benchmark levels.',
          '**Interactive Multi-Model Radar**: Compare up to 5 models simultaneously on an interactive radar overlay.',
          '**Throughput vs. Accuracy Pareto Chart**: Identify models on the optimal efficiency frontier (maximum accuracy at highest speed).',
          '**Progressive Stress Ladder**: Granular level-by-level accuracy breakdown with interactive column and cell popovers.'
        ],
        targetView: 'matrix'
      },
      dossiers: {
        title: 'Model Deepdive (Dossier View)',
        icon: 'layers',
        badge: '360° Intelligence',
        headline: 'Comprehensive Behavioral Profile for Every Individual Model',
        description: 'The Model Deepdive view delivers an exhaustive 360-degree performance dossier for any selected model, breaking down its capabilities across every tested domain.',
        keyFeatures: [
          '**Multidimensional Capability Radar**: Visualizes strengths and weaknesses across 7+ dimensions.',
          '**Hardware & Throughput Summary**: Real-time generation speed (Tokens/Sec), initial response latency (TTFT), and parameter efficiency.',
          '**Automated Diagnostics**: AI-powered synthesis of model strengths, weaknesses, and recommended production use cases.',
          '**Granular Test Breakdown**: Inspect every single test prompt, model response, verifier logs, and execution time.'
        ],
        targetView: 'dossiers'
      },
      diff: {
        title: 'Compare Model Performance (Diff View)',
        icon: 'git-compare',
        badge: 'Side-by-Side Diffs',
        headline: 'A/B Testing & Visual Delta Inspection Across Models',
        description: 'Select any two models and compare their responses to identical test prompts side-by-side with synchronized token streaming and verifier score comparisons.',
        keyFeatures: [
          '**Side-by-Side Output Inspector**: Compare reasoning paths, formatting styles, and code structures side-by-side.',
          '**Simultaneous Execution**: Send the same prompt to both models in parallel or compare recorded historical outputs.',
          '**Verifier Score Comparison**: Clearly see which model passed or failed specific assertions and why.',
          '**Speed Delta**: Compare Tokens/Sec and Time to First Token between competing architectures.'
        ],
        targetView: 'diff'
      },
      runner: {
        title: 'Live Runner (Execution Console)',
        icon: 'play-circle',
        badge: 'Live Execution',
        headline: 'Real-Time Token Streaming & Unattended Batch Benchmarking',
        description: 'The Live Runner orchestrates benchmark test runs against your local LM Studio instance with live Server-Sent Events (SSE) token streaming and hardware profiling.',
        keyFeatures: [
          '**Live Token Streamer**: Watch tokens render in real-time with dynamic TPS and TTFT meters.',
          '**Unattended Batch Benchmarking**: Select multiple models and test batteries to run comprehensive evaluation sweeps automatically.',
          '**LM Studio Model Switching**: Automatically loads and unloads GGUF models from GPU VRAM via the `lms` CLI integration.',
          '**Instant Assertion Logs**: View verifier pass/fail assertions in real-time as each test completes.'
        ],
        targetView: 'runner'
      },
      studio: {
        title: 'Test Studio (Visual Test Authoring)',
        icon: 'code-2',
        badge: 'Test Creator',
        headline: 'Create, Test & Validate Custom Prompts with Deterministic Assertions',
        description: 'The Test Studio is an interactive laboratory for creating new test cases, defining custom ground-truth assertions, and executing them against active models.',
        keyFeatures: [
          '**7 Verifier Modes**: Author tests for Code Sandbox, Math Exact, JSON Schema, IFEval Rules, Semantic Facts, KG Triples, and NIAH.',
          '**Interactive Test Execution**: Run individual test prompts instantly against the currently loaded model.',
          '**JSON Schema Builder**: Visually define schema properties and validation constraints with real-time Ajv syntax checking.',
          '**Export to Test Suites**: Save custom test cases into reusable benchmark batteries for automated regression testing.'
        ],
        targetView: 'studio'
      },
      settings: {
        title: 'Settings & Model Management',
        icon: 'settings',
        badge: 'Configuration',
        headline: 'LM Studio Endpoints, Model Inventory & Database Controls',
        description: 'Manage local model discovery, configure LM Studio API endpoints, inspect database health, and manage persistent storage caches.',
        keyFeatures: [
          '**LM Studio API Sync**: Auto-detect models loaded in LM Studio via `GET /v1/models`.',
          '**Model Canonicalization**: Automatically normalizes model aliases and publisher namespaces (e.g., mapping GGUF filenames to canonical HuggingFace names).',
          '**PostgreSQL & Cache Management**: Inspect database connection status or operate in high-performance local memory mode.',
          '**Flush & Reset Controls**: Safely wipe or reseed benchmark registries and historical test results.'
        ],
        targetView: 'settings'
      }
    };

    this.playbookData = {
      coding: {
        title: 'Coding & Software Engineering',
        icon: 'terminal',
        recModel: 'Qwen3 Coder Next / Gemma 4 E4b',
        recModelId: 'qwen/qwen3-coder-next',
        tier: 'LARGE (80B) or EXTRA_SMALL (7.5B)',
        vramReq: '8GB (for Gemma E4b) / 48GB+ (for Qwen3 Coder)',
        score: '100% Code Sandbox Pass Rate',
        speed: '43.3 – 67.4 TPS',
        why: 'Passed all Python and JavaScript unit test assertions. Generates clean, idiomatic code without hallucinating phantom imports or deprecated syntax.',
        promptTip: 'Wrap requirements in clear markdown blocks and specify exact input/output types. Example: "Return ONLY the raw function definition inside ```python blocks without conversational preamble."'
      },
      json_tools: {
        title: 'Structured JSON & Agent Tool Calling',
        icon: 'braces',
        recModel: 'Nemotron 3 Nano Omni (30B MoE)',
        recModelId: 'nvidia/nemotron-3-nano-omni',
        tier: 'MEDIUM (30B A3B MoE)',
        vramReq: '18GB–24GB VRAM (Active: ~3B params)',
        score: '100% Ajv Schema Pass Rate',
        speed: '60.6 TPS',
        why: 'Flawless adherence to nested JSON schemas, required property bounds, and strict type constraints. Rarely leaks conversational markdown into raw JSON output.',
        promptTip: 'Provide the exact JSON schema in the system prompt with `additionalProperties: false` and instruct the model: "Output strictly valid JSON matching the schema."'
      },
      fast_agent: {
        title: 'High-Throughput Autonomous Agent Loops',
        icon: 'zap',
        recModel: 'Lfm2 24b A2b / Granite 4 H Tiny',
        recModelId: 'liquid/lfm2-24b-a2b',
        tier: 'MEDIUM (24B A2B MoE) or XS (3B)',
        vramReq: '6GB–16GB VRAM',
        score: '91.9 Score | 87.5 – 117.2 TPS',
        speed: '87.5 – 117.2 TPS',
        why: 'Exceptional inference throughput with ultra-low Time to First Token (TTFT < 270ms). Perfect for multi-step agent reasoning loops where latency multiplies per step.',
        promptTip: 'Keep system prompts concise and structured as numbered action steps. Use few-shot examples for tool-calling templates to ensure minimal reasoning overhead.'
      },
      edge_low_vram: {
        title: 'Edge Deployment / Low VRAM (<8GB)',
        icon: 'laptop',
        recModel: 'Gemma 4 E4b (7.5B) / Nemotron 3 Nano 4b',
        recModelId: 'google/gemma-4-e4b',
        tier: 'EXTRA_SMALL (4B–7.5B)',
        vramReq: '6GB–8GB VRAM (Fits easily on consumer GPUs & Apple Silicon)',
        score: '93.7 Overall Score (92.4% Pass Rate)',
        speed: '43.3 – 58.7 TPS',
        why: 'Punches far above its weight class, scoring higher overall than many 20B–35B dense models while requiring a fraction of the memory footprint.',
        promptTip: 'Use explicit, focused prompts with unambiguous constraints. Avoid overly complex multi-page system prompts to conserve context memory.'
      },
      strict_ifeval: {
        title: 'Strict Negative Constraints & Compliance',
        icon: 'list-check',
        recModel: 'Nemotron 3 Nano Omni / Gemma 4 31b QAT',
        recModelId: 'nvidia/nemotron-3-nano-omni',
        tier: 'MEDIUM (30B MoE / 31B Dense)',
        vramReq: '20GB–24GB VRAM',
        score: '93.7% IFEval Pass Rate',
        speed: '60.6 TPS',
        why: 'Maintains extreme fidelity to negative constraints ("do not use commas", "exact 3 bullet points", "no more than 150 words"), where standard reasoning models fail.',
        promptTip: 'Place negative constraints at the very bottom of your prompt in CAPITALIZED format: "CRITICAL CONSTRAINT: You must NEVER include words containing [X]."'
      },
      math_reasoning: {
        title: 'Mathematical & Formal Reasoning',
        icon: 'cpu',
        recModel: 'Ministral 3 14b Reasoning / Gemma 4 E4b',
        recModelId: 'mistralai/ministral-3-14b-reasoning',
        tier: 'SMALL (14B) or EXTRA_SMALL (7.5B)',
        vramReq: '10GB–14GB VRAM',
        score: '95.5% Exact Math Accuracy',
        speed: '18.9 – 43.3 TPS',
        why: 'Strong chain-of-thought mathematical derivation and step-by-step algebraic manipulation, reliably enclosing the final proof in `\\boxed{}` syntax.',
        promptTip: 'Explicitly prompt for step-by-step reasoning: "Show your work step-by-step and write the final simplified answer in \\boxed{answer}."'
      }
    };
  }

  init() {
    this.initQuickNav();
    this.initTabsTour();
    this.initVerifierSimulator();
    this.initPlaybookSelector();
    this.initFaqAccordion();
    this.updateStatsBadges();
  }

  onTabActivated() {
    this.updateStatsBadges();
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  updateStatsBadges() {
    const modelsCount = (this.app?.models || []).length || 22;
    const testCasesCount = (this.app?.suites || []).reduce((acc, s) => acc + (s.testCases?.length || 0), 0) || 117;
    const totalAssertions = (this.app?.lastMatrixData?.results || []).length || 1925;

    const elModels = document.getElementById('aboutStatModelsCount');
    if (elModels) elModels.textContent = `${modelsCount} Models Evaluated`;

    const elTests = document.getElementById('aboutStatTestsCount');
    if (elTests) elTests.textContent = `${testCasesCount} Standardized Tasks (L1–L5)`;

    const elAssertions = document.getElementById('aboutStatAssertionsCount');
    if (elAssertions) elAssertions.textContent = `${totalAssertions.toLocaleString()}+ Ground-Truth Assertions`;
  }

  initQuickNav() {
    const container = document.getElementById('aboutQuickNav');
    if (!container) return;

    container.querySelectorAll('.about-nav-pill').forEach(pill => {
      pill.addEventListener('click', (e) => {
        e.preventDefault();
        container.querySelectorAll('.about-nav-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');

        const targetId = pill.getAttribute('data-target');
        const targetEl = document.getElementById(targetId);
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      });
    });
  }

  initTabsTour() {
    const tourList = document.getElementById('aboutTabsTourList');
    if (!tourList) return;

    tourList.querySelectorAll('.about-tab-nav-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        const tabKey = btn.getAttribute('data-tab-key');
        if (!tabKey) return;

        tourList.querySelectorAll('.about-tab-nav-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.currentTabPreview = tabKey;
        this.renderTabPreview(tabKey);
      });
    });

    // Render initial preview
    this.renderTabPreview('recommendations');
  }

  renderTabPreview(tabKey) {
    const data = this.tabsTourData[tabKey];
    if (!data) return;

    const container = document.getElementById('aboutTabPreviewContent');
    if (!container) return;

    const featuresHtml = data.keyFeatures.map(feat => {
      const parsed = feat.replace(/\*\*([^*]+)\*\*/g, '<strong style="color: var(--text-primary);">$1</strong>');
      return `<li style="margin-bottom: 0.6rem; line-height: 1.5; color: var(--text-secondary);"><span style="color: var(--accent-blue); margin-right: 6px;">•</span>${parsed}</li>`;
    }).join('');

    container.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 0.35rem;">
            <i data-lucide="${data.icon}" style="width: 20px; height: 20px; color: var(--accent-blue);"></i>
            <h3 style="font-size: 1.3rem; font-weight: 700; color: var(--text-primary); margin: 0;">${data.title}</h3>
            <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue);">${data.badge}</span>
          </div>
          <div style="font-size: 0.95rem; font-weight: 600; color: var(--accent-blue);">${data.headline}</div>
        </div>
        <button class="btn btn-primary" onclick="window.switchTab('${data.targetView}')" style="display: flex; align-items: center; gap: 6px; font-size: 0.85rem; padding: 0.5rem 1rem;">
          <span>Open ${data.title}</span>
          <i data-lucide="arrow-right" style="width: 14px; height: 14px;"></i>
        </button>
      </div>

      <p style="font-size: 0.92rem; color: var(--text-secondary); line-height: 1.6; margin-bottom: 1.25rem;">
        ${data.description}
      </p>

      <div style="background: var(--bg-surface-1); border: 1px solid var(--border-subtle); border-radius: var(--radius-md); padding: 1.25rem; margin-bottom: 1.25rem;">
        <h4 style="font-size: 0.85rem; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 0.75rem;">Key Capabilities & Features:</h4>
        <ul style="list-style: none; padding-left: 0; margin: 0;">
          ${featuresHtml}
        </ul>
      </div>
    `;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  initVerifierSimulator() {
    const list = document.getElementById('aboutVerifierNav');
    if (!list) return;

    list.querySelectorAll('.about-verifier-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        const vKey = pill.getAttribute('data-verifier-key');
        if (!vKey) return;

        list.querySelectorAll('.about-verifier-pill').forEach(p => p.classList.remove('active'));
        pill.classList.add('active');
        this.currentVerifierKey = vKey;
        this.renderVerifierSimulator(vKey);
      });
    });

    this.renderVerifierSimulator('CODE_SANDBOX');
  }

  renderVerifierSimulator(vKey) {
    const data = this.verifiersData[vKey];
    if (!data) return;

    const container = document.getElementById('aboutVerifierSimContent');
    if (!container) return;

    const isPass = data.verdict === 'PASS';
    const statusBg = isPass ? 'var(--accent-emerald-bg)' : 'var(--accent-rose-bg)';
    const statusColor = isPass ? 'var(--accent-emerald)' : 'var(--accent-rose)';
    const statusIcon = isPass ? 'check-circle-2' : 'alert-triangle';

    container.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap;">
        <div>
          <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 0.25rem;">
            <i data-lucide="${data.icon}" style="width: 20px; height: 20px; color: ${data.accentColor};"></i>
            <h3 style="font-size: 1.25rem; font-weight: 700; color: var(--text-primary); margin: 0;">${data.title}</h3>
            <span class="card-badge" style="background: var(--bg-surface-2); color: var(--text-primary);">${data.badge}</span>
          </div>
          <div style="font-size: 0.88rem; color: var(--text-muted);">${data.description}</div>
        </div>
        <div style="display: flex; gap: 0.75rem; align-items: center;">
          <div class="card-badge" style="background: ${statusBg}; color: ${statusColor}; font-size: 0.85rem; padding: 4px 10px; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="${statusIcon}" style="width: 14px; height: 14px;"></i>
            <span>${data.verdict} (${data.score})</span>
          </div>
          <div class="card-badge" style="background: var(--bg-surface-1); color: var(--text-secondary); font-size: 0.78rem;">
            ⏱️ ${data.runtime}
          </div>
        </div>
      </div>

      <!-- Why Zero Hallucination Box -->
      <div style="background: rgba(56, 189, 248, 0.07); border-left: 3px solid var(--accent-blue); padding: 0.85rem 1rem; border-radius: 4px var(--radius-sm) var(--radius-sm) 4px; margin-bottom: 1.25rem;">
        <div style="font-size: 0.8rem; font-weight: 700; text-transform: uppercase; color: var(--accent-blue); margin-bottom: 0.25rem; display: flex; align-items: center; gap: 5px;">
          <i data-lucide="shield-check" style="width: 13px; height: 13px;"></i> Why This Eliminates Evaluation Hallucination
        </div>
        <div style="font-size: 0.86rem; color: var(--text-secondary); line-height: 1.5;">${data.whyZeroHallucination}</div>
      </div>

      <!-- Verifier Pipeline Visualizer -->
      <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(300px, 1fr)); gap: 1rem; margin-bottom: 1.25rem;">
        <!-- Left: Input Prompt & Model Response -->
        <div class="card" style="background: var(--bg-surface-1); padding: 1rem;">
          <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="message-square" style="width: 12px; height: 12px;"></i> Standard Test Prompt
          </div>
          <div style="font-size: 0.82rem; font-family: var(--font-sans); color: var(--text-primary); background: var(--bg-surface-0); padding: 0.6rem 0.75rem; border-radius: 6px; margin-bottom: 0.75rem; border: 1px solid var(--border-subtle); line-height: 1.4;">
            ${data.samplePrompt}
          </div>

          <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="bot" style="width: 12px; height: 12px;"></i> Model Generation Output
          </div>
          <pre style="font-size: 0.78rem; font-family: var(--font-mono); color: var(--text-secondary); background: var(--bg-surface-0); padding: 0.6rem 0.75rem; border-radius: 6px; overflow-x: auto; border: 1px solid var(--border-subtle); max-height: 160px; line-height: 1.45; white-space: pre-wrap;">${data.sampleModelOutput}</pre>
        </div>

        <!-- Right: Deterministic Ground-Truth Verifier Execution -->
        <div class="card" style="background: var(--bg-surface-1); padding: 1rem;">
          <div style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.5rem; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="binary" style="width: 12px; height: 12px;"></i> Ground-Truth Programmatic Verification
          </div>
          <pre style="font-size: 0.78rem; font-family: var(--font-mono); color: var(--accent-emerald); background: var(--bg-surface-0); padding: 0.6rem 0.75rem; border-radius: 6px; overflow-x: auto; border: 1px solid var(--border-subtle); max-height: 160px; line-height: 1.45; white-space: pre-wrap;">${data.sampleAssertion}</pre>

          <div style="margin-top: 0.75rem; font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.4rem; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="clipboard-check" style="width: 12px; height: 12px;"></i> Verifier Audit Outcome
          </div>
          <div style="font-size: 0.82rem; color: var(--text-primary); background: var(--bg-surface-0); padding: 0.6rem 0.75rem; border-radius: 6px; border: 1px solid var(--border-subtle); line-height: 1.4;">
            ${data.details}
          </div>
        </div>
      </div>
    `;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  initPlaybookSelector() {
    const taskBtns = document.querySelectorAll('.about-playbook-btn');
    taskBtns.forEach(btn => {
      btn.addEventListener('click', () => {
        taskBtns.forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.selectedPlaybookTask = btn.getAttribute('data-task-key') || 'coding';
        this.renderPlaybookResult();
      });
    });

    this.renderPlaybookResult();
  }

  renderPlaybookResult() {
    const data = this.playbookData[this.selectedPlaybookTask];
    if (!data) return;

    const container = document.getElementById('aboutPlaybookResult');
    if (!container) return;

    container.innerHTML = `
      <div class="card" style="background: var(--bg-surface-0); border: 1px solid var(--border-medium); padding: 1.5rem; border-radius: var(--radius-lg); box-shadow: var(--shadow-sm);">
        <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 1rem; margin-bottom: 1.25rem; flex-wrap: wrap;">
          <div>
            <div style="font-size: 0.75rem; text-transform: uppercase; font-weight: 700; letter-spacing: 0.05em; color: var(--text-muted); margin-bottom: 0.25rem;">
              Recommended Local Architecture
            </div>
            <h3 style="font-size: 1.35rem; font-weight: 800; color: var(--text-primary); margin: 0; display: flex; align-items: center; gap: 8px;">
              <i data-lucide="${data.icon}" style="width: 22px; height: 22px; color: var(--accent-blue);"></i>
              ${data.recModel}
            </h3>
          </div>
          <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
            <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-weight: 700;">${data.tier}</span>
            <span class="card-badge" style="background: var(--bg-surface-2); color: var(--text-secondary);">${data.vramReq}</span>
          </div>
        </div>

        <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 0.75rem; margin-bottom: 1.25rem;">
          <div style="background: var(--bg-surface-1); padding: 0.85rem; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 2px;">Verified Accuracy</div>
            <div style="font-size: 1rem; font-weight: 700; color: var(--accent-emerald);">${data.score}</div>
          </div>
          <div style="background: var(--bg-surface-1); padding: 0.85rem; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
            <div style="font-size: 0.75rem; color: var(--text-muted); margin-bottom: 2px;">Generation Throughput</div>
            <div style="font-size: 1rem; font-weight: 700; color: var(--accent-blue);">${data.speed}</div>
          </div>
        </div>

        <div style="margin-bottom: 1.25rem;">
          <h4 style="font-size: 0.85rem; font-weight: 700; color: var(--text-primary); margin-bottom: 0.35rem;">Why this model wins for this workload:</h4>
          <p style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.55; margin: 0;">${data.why}</p>
        </div>

        <div style="background: var(--bg-surface-1); border-left: 3px solid var(--accent-amber); padding: 0.85rem 1rem; border-radius: 4px var(--radius-sm) var(--radius-sm) 4px;">
          <div style="font-size: 0.78rem; font-weight: 700; text-transform: uppercase; color: var(--accent-amber); margin-bottom: 0.25rem; display: flex; align-items: center; gap: 5px;">
            <i data-lucide="lightbulb" style="width: 13px; height: 13px;"></i> Prompting Best Practice for this Task
          </div>
          <div style="font-size: 0.85rem; color: var(--text-secondary); line-height: 1.5;">${data.promptTip}</div>
        </div>
      </div>
    `;

    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  initFaqAccordion() {
    const faqItems = document.querySelectorAll('.about-faq-item');
    faqItems.forEach(item => {
      const header = item.querySelector('.about-faq-header');
      if (header) {
        header.addEventListener('click', () => {
          const isOpen = item.classList.contains('open');
          faqItems.forEach(i => i.classList.remove('open'));
          if (!isOpen) {
            item.classList.add('open');
          }
        });
      }
    });
  }
}
