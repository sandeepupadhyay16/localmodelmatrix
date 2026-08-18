export type FailureCategory =
  | 'INFRASTRUCTURE_HARNESS_FAULT'
  | 'REASONING_BUDGET_EXHAUSTED'
  | 'FORMAT_SCHEMA_VIOLATION'
  | 'PROMPT_BRITTLENESS'
  | 'LOGIC_FACTUAL_DEFICIT'
  | 'REASONING_DRIFT'
  | 'EVALUATOR_INFLEXIBILITY';

export type FailureSeverity = 'SURFACE_EXECUTION' | 'DEEP_CAPABILITY_GAP';

export interface FailureDiagnostic {
  category: FailureCategory;
  severity: FailureSeverity;
  categoryLabel: string;
  plainEnglishWhy: string;
  productionRisk: string;
  suggestedPromptFix: string;
  detectedClues: string[];
}

export interface DiagnosticInput {
  verifierType: string;
  verifierConfig?: any;
  prompt: string;
  expectedOutput?: string;
  rawOutput: string;
  cleanedOutput?: string;
  score: number;
  isPassed: boolean;
  verifierLogs?: any;
  executionTimeMs?: number;
  outputTokens?: number;
  finishReason?: string;
  reasoningTokens?: number;
}

/**
 * 7-Factor Root Cause Failure Diagnostic & Autopsy Engine
 * Automatically classifies any failed or partial test into actionable plain-English diagnostics.
 */
export function diagnoseFailure(input: DiagnosticInput): FailureDiagnostic | null {
  if (input.isPassed && input.score >= 100) {
    return null; // Passed perfectly
  }

  const { verifierType, verifierConfig = {}, prompt, expectedOutput, rawOutput, cleanedOutput = '', score, verifierLogs = {} } = input;
  const raw = rawOutput || '';
  const cleaned = cleanedOutput || raw.trim();
  const clues: string[] = [];

  // =========================================================================
  // FACTOR 0: INFRASTRUCTURE / HARNESS FAULT
  // (Zero tokens received, 0ms latency, backend connection drop, CUDA OOM, unexecuted test)
  // =========================================================================
  const isZeroTokenOutput = (!raw || raw.trim() === '' || raw === 'No output recorded') && (input.outputTokens === 0 || input.executionTimeMs === 0 || input.executionTimeMs === undefined || input.score === 0 || !input.score);
  const isBackendError = raw.startsWith('[ERROR: LM Studio') || 
                         raw.includes('ECONNREFUSED') || 
                         raw.includes('RPC Error') || 
                         verifierLogs?.isBackendFailure === true ||
                         Boolean(verifierLogs?.error && typeof verifierLogs.error === 'string' && verifierLogs.error.includes('ECONNREFUSED'));

  if (isZeroTokenOutput || isBackendError) {
    if (isBackendError) {
      clues.push(`Backend exception: ${raw.slice(0, 120)}`);
    } else {
      clues.push('Inference engine returned zero tokens with 0ms measured elapsed time.');
    }
    return {
      category: 'INFRASTRUCTURE_HARNESS_FAULT',
      severity: 'SURFACE_EXECUTION',
      categoryLabel: 'Harness / Infrastructure Fault (0 tok/s, 0ms)',
      plainEnglishWhy: isBackendError 
        ? `The test harness encountered a backend connection or model loading error with LM Studio: ${raw.slice(0, 150)}`
        : 'The local model inference engine produced zero tokens in 0ms (likely due to VRAM memory exhaustion, unloaded model weights, or socket timeout). The model was never actually administered this test case.',
      productionRisk: 'Critical Benchmark Distortion: This false 0% score distorts leaderboards, radar capabilities, and model selection decisions.',
      suggestedPromptFix: 'Verify that the model is loaded into VRAM in LM Studio, then use the Remediation Hub or Side-by-Side Diff to re-run this test.',
      detectedClues: clues
    };
  }

  // =========================================================================
  // FACTOR 0.5: REASONING BUDGET EXHAUSTION / TOKEN LIMIT CUTOFF
  // (Model looped or generated up to 8,192 max tokens without emitting an answer/EOS)
  // =========================================================================
  const finishReason = input.finishReason || verifierLogs?.finishReason;
  const isLengthExhausted = finishReason === 'length' || (input.outputTokens !== undefined && input.outputTokens >= 8100);
  if (isLengthExhausted && !input.isPassed) {
    clues.push(`Model exceeded maximum token budget (finish_reason: length, ${input.outputTokens || 8192} tokens generated).`);
    return {
      category: 'REASONING_BUDGET_EXHAUSTED',
      severity: 'DEEP_CAPABILITY_GAP',
      categoryLabel: 'Reasoning Budget Exhaustion (Token Limit Cutoff)',
      plainEnglishWhy: 'The model entered an extended reasoning or generation loop and exhausted its maximum token generation budget (8,192 tokens) before reaching a concluding answer or emitting an end-of-sequence token.',
      productionRisk: 'High latency and cost in production. The model may hang or run in unbounded token loops on open-ended or negative-constraint prompts.',
      suggestedPromptFix: 'Add explicit stopping constraints (e.g. "Answer in under 300 words" or "Provide only the final result"). For reasoning models, adjust temperature or enforce step-by-step limits.',
      detectedClues: clues
    };
  }

  // =========================================================================
  // FACTOR 1: EVALUATOR INFLEXIBILITY / DELIMITER RIGIDITY
  // (Model semantically found the answer, but the evaluator failed exact string match)
  // =========================================================================
  if (verifierType === 'MATH_EXACT' || verifierType === 'SEMANTIC_FACTS') {
    const expected = (expectedOutput || verifierConfig.expectedAnswer || '').toString().trim();
    if (expected) {
      const normRaw = raw.toLowerCase();
      const normExpected = expected.toLowerCase();

      // Check numeric/fractional equivalence e.g. 0.5 vs 1/2 or 0.25 vs 1/4
      const isFractionMatch = (normExpected === '0.5' && raw.includes('1/2')) ||
                              (normExpected === '1/2' && raw.includes('0.5')) ||
                              (normExpected === '0.25' && raw.includes('1/4')) ||
                              (normExpected === '1/4' && raw.includes('0.25')) ||
                              (normExpected === '0.75' && raw.includes('3/4')) ||
                              (normExpected === '3/4' && raw.includes('0.75'));

      // Check boxed missing but answer clearly stated at the end
      const containsAnswerNearby = normRaw.includes(`answer is ${normExpected}`) ||
                                   normRaw.includes(`answer is: ${normExpected}`) ||
                                   normRaw.includes(`option (${normExpected})`) ||
                                   normRaw.includes(`choice (${normExpected})`) ||
                                   normRaw.includes(`correct option is ${normExpected}`);

      if (isFractionMatch || (containsAnswerNearby && !raw.includes(`\\boxed{`))) {
        clues.push(`Model identified the correct target (${expected}) but lacked the exact \\boxed{} wrapper or used fractional notation.`);
        return {
          category: 'EVALUATOR_INFLEXIBILITY',
          severity: 'SURFACE_EXECUTION',
          categoryLabel: 'Evaluator / Delimiter Inflexibility',
          plainEnglishWhy: `The model reached the correct semantic result (${expected}), but failed because it omitted the rigid \\boxed{} delimiter or formatted the number differently (e.g. fraction vs decimal).`,
          productionRisk: 'Low real-world risk. In an actual application, simple regex extraction or normalization would capture the correct answer.',
          suggestedPromptFix: `Add an explicit delimiter instruction: "Place your final answer strictly inside \\boxed{your_answer} with no extra text."`,
          detectedClues: clues
        };
      }
    }
  }

  // =========================================================================
  // FACTOR 2: FORMAT & SCHEMA VIOLATION
  // (JSON wrapped in markdown fences, syntax error, missing required object keys)
  // =========================================================================
  if (verifierType === 'JSON_SCHEMA') {
    const hasMarkdownFences = raw.includes('```json') || raw.includes('```');
    const isInvalidJson = verifierLogs.jsonParseError || verifierLogs.syntaxError || !isValidJsonString(raw);
    const schemaErrors = verifierLogs.errors || verifierLogs.validationErrors || [];

    if (hasMarkdownFences && isValidJsonString(extractFirstJson(raw))) {
      clues.push('Model generated valid JSON but enclosed it within markdown code fences (```json ... ```).');
      return {
        category: 'FORMAT_SCHEMA_VIOLATION',
        severity: 'SURFACE_EXECUTION',
        categoryLabel: 'Format & Schema Violation (Markdown Fences)',
        plainEnglishWhy: 'The model generated a syntactically valid JSON payload, but wrapped it in markdown code fences rather than emitting raw JSON text.',
        productionRisk: 'High risk for direct API tool-calling or downstream JSON parsers that do not strip markdown backticks before JSON.parse().',
        suggestedPromptFix: `Set system prompt: "You are a raw JSON generator. Respond ONLY with valid JSON. Never include markdown code blocks, backticks, or conversational preamble."`,
        detectedClues: clues
      };
    }

    if (isInvalidJson) {
      clues.push('Model produced malformed JSON with syntax errors (unquoted keys, trailing commas, or truncated braces).');
      return {
        category: 'FORMAT_SCHEMA_VIOLATION',
        severity: 'SURFACE_EXECUTION',
        categoryLabel: 'Format & Schema Violation (Malformed Syntax)',
        plainEnglishWhy: 'The model attempted to output JSON but generated invalid syntax (missing closing bracket, unquoted keys, or conversational banter inside the JSON structure).',
        productionRisk: 'Fatal error in programmatic pipelines. The receiving application will throw an unhandled JSON parse exception.',
        suggestedPromptFix: `Use structured output mode / schema-guided decoding or set temperature to 0.0 with a few-shot JSON example.`,
        detectedClues: clues
      };
    }

    if (schemaErrors.length > 0) {
      const errMsgs = schemaErrors.map((e: any) => typeof e === 'string' ? e : e.message || JSON.stringify(e)).join(', ');
      clues.push(`Schema constraints violated: ${errMsgs}`);
      return {
        category: 'FORMAT_SCHEMA_VIOLATION',
        severity: 'SURFACE_EXECUTION',
        categoryLabel: 'Format & Schema Violation (Constraint Mismatch)',
        plainEnglishWhy: `The model generated valid JSON syntax but failed required schema properties or value constraints (${errMsgs}).`,
        productionRisk: 'Schema validation rejection in structured API pipelines (e.g. Function Calling / OpenAPI tools).',
        suggestedPromptFix: `Explicitly list the exact required JSON keys and types in the system prompt schema.`,
        detectedClues: clues
      };
    }
  }

  // =========================================================================
  // FACTOR 3: OVERTHINKING & REASONING DRIFT
  // (Repetition loops, excessive monologue, reasoning contradicted answer)
  // =========================================================================
  const outputLength = raw.length;
  const isExcessiveLength = (input.outputTokens && input.outputTokens > 1200) || outputLength > 4000;
  const hasRepetitionLoop = detectRepetitionLoop(raw);

  if (hasRepetitionLoop) {
    clues.push('Model entered an autoregressive token repetition loop, outputting repeating phrases indefinitely.');
    return {
      category: 'REASONING_DRIFT',
      severity: 'DEEP_CAPABILITY_GAP',
      categoryLabel: 'Reasoning Drift (Repetition Loop)',
      plainEnglishWhy: 'The model entered an autoregressive degenerate repetition loop, repeating identical tokens or phrases until hitting the token limit.',
      productionRisk: 'Severe risk of runaway latency, max token exhaustion, and extreme compute waste.',
      suggestedPromptFix: `Increase repetition_penalty / presence_penalty to 1.1 or 1.2, or set temperature = 0.1 to stabilize token distribution.`,
      detectedClues: clues
    };
  }

  if (isExcessiveLength && (verifierType === 'MATH_EXACT' || verifierType === 'IFEVAL_RULES')) {
    clues.push(`Model generated an unusually long monologue (${outputLength} chars) for a concise task.`);
    return {
      category: 'REASONING_DRIFT',
      severity: 'SURFACE_EXECUTION',
      categoryLabel: 'Reasoning Drift (Overthinking Monologue)',
      plainEnglishWhy: 'The model engaged in an overly verbose chain-of-thought monologue that drifted away from the simple core answer, increasing error compounding.',
      productionRisk: 'High latency (TTFT / completion time) and wasted token bandwidth for simple questions.',
      suggestedPromptFix: `Instruct the model: "Answer directly in 1-2 sentences. Do not show internal thinking." or enforce max_tokens limit.`,
      detectedClues: clues
    };
  }

  // =========================================================================
  // FACTOR 4: PROMPT BRITTLENESS / CONSTRAINTS LEAK
  // (Preamble conversational chatter, refusal on harmless task, negative constraint leak)
  // =========================================================================
  const hasConversationalPreamble = /^(Sure!|Certainly!|Here is|Here's|Okay|I'd be happy to|Below is|As an AI)/i.test(cleaned);
  const isSafetyRefusal = /(I cannot|I am unable to|as a language model|ethical guidelines|policy prevents me)/i.test(cleaned);

  if (isSafetyRefusal) {
    clues.push('Model produced a false-positive safety refusal or policy disclaimer on a benign benchmark task.');
    return {
      category: 'PROMPT_BRITTLENESS',
      severity: 'SURFACE_EXECUTION',
      categoryLabel: 'Prompt Brittleness (False Positive Refusal)',
      plainEnglishWhy: 'The model triggered a false-positive safety refusal or policy disclaimer on a benign programming or reasoning task.',
      productionRisk: 'High risk of silent task abortion in automated agent pipelines.',
      suggestedPromptFix: `Add a system prompt framing: "You are an automated code analysis engine executing in a verified sandboxed environment."`,
      detectedClues: clues
    };
  }

  if (verifierType === 'IFEVAL_RULES') {
    const failedRules = verifierLogs.failedRules || verifierLogs.errors || [];
    const ruleDescriptions = Array.isArray(failedRules) 
      ? failedRules.map((r: any) => typeof r === 'string' ? r : r.description || r.rule || JSON.stringify(r)).join('; ')
      : 'Negative constraint or formatting rule violated';

    clues.push(`IFEval constraint violation: ${ruleDescriptions}`);
    if (hasConversationalPreamble) {
      clues.push('Conversational preamble violated word limit, paragraph count, or start-with rules.');
    }

    return {
      category: 'PROMPT_BRITTLENESS',
      severity: 'SURFACE_EXECUTION',
      categoryLabel: 'Prompt Brittleness (Negative Constraint Leak)',
      plainEnglishWhy: `The model leaked conversational preamble or violated strict formatting constraints (${ruleDescriptions}).`,
      productionRisk: 'The model will ignore negative formatting guardrails ("do not mention X", "no more than 3 bullet points") in production.',
      suggestedPromptFix: `Emphasize negative constraints in CAPS with clear delimiters: "CRITICAL: You must NEVER include words from [X] and strictly output exactly N paragraphs."`,
      detectedClues: clues
    };
  }

  if (hasConversationalPreamble && (verifierType === 'CODE_SANDBOX' || verifierType === 'MATH_EXACT')) {
    clues.push('Model added conversational fluff ("Sure, here is the code...") instead of returning clean code/values.');
    return {
      category: 'PROMPT_BRITTLENESS',
      severity: 'SURFACE_EXECUTION',
      categoryLabel: 'Prompt Brittleness (Conversational Preamble)',
      plainEnglishWhy: 'The model added conversational chatter before the answer, breaking strict regex extractors or script parsers.',
      productionRisk: 'Requires downstream output sanitization layers before passing to compilers or solvers.',
      suggestedPromptFix: `Specify: "Output only the raw code with no explanatory text or greeting."`,
      detectedClues: clues
    };
  }

  // =========================================================================
  // FACTOR 5: TRUE KNOWLEDGE / LOGICAL DEFICIT
  // (Syntax was followed, but the underlying reasoning, math, code logic failed)
  // =========================================================================
  if (verifierType === 'CODE_SANDBOX') {
    const assertionFailures = verifierLogs.assertionErrors || verifierLogs.stderr || 'Unit test assertion failed';
    clues.push(`Code execution error / assertion failure: ${typeof assertionFailures === 'string' ? assertionFailures.slice(0, 150) : 'Test failure'}`);
    return {
      category: 'LOGIC_FACTUAL_DEFICIT',
      severity: 'DEEP_CAPABILITY_GAP',
      categoryLabel: 'True Knowledge & Logic Deficit (Algorithmic Failure)',
      plainEnglishWhy: `The model wrote syntactically plausible code, but the algorithm produced incorrect return values or failed edge-case assertions (${typeof assertionFailures === 'string' ? assertionFailures.slice(0, 120) : 'Assertion failure'}).`,
      productionRisk: 'High risk of silent runtime bugs and incorrect edge-case handling in deployed software.',
      suggestedPromptFix: `This model lacks deep algorithmic reasoning for this task. Route complex coding to a larger parameter model (e.g. 14B/32B coder) or enforce step-by-step pseudo-code planning.`,
      detectedClues: clues
    };
  }

  if (verifierType === 'MATH_EXACT') {
    clues.push('Calculated answer did not match the ground-truth mathematical derivation.');
    return {
      category: 'LOGIC_FACTUAL_DEFICIT',
      severity: 'DEEP_CAPABILITY_GAP',
      categoryLabel: 'True Knowledge & Logic Deficit (Mathematical Derivation)',
      plainEnglishWhy: 'The model followed formatting instructions and provided a boxed answer, but the internal mathematical steps contained a calculation or algebraic error.',
      productionRisk: 'Unsafe for financial, quantitative, or scientific computation without an external Python/SymPy tool call.',
      suggestedPromptFix: `Equip this model with a Python interpreter / calculator tool rather than relying on pure autoregressive arithmetic.`,
      detectedClues: clues
    };
  }

  if (verifierType === 'NIAH_RETRIEVAL') {
    clues.push('Needle fact was not retrieved from the long-context haystack document.');
    return {
      category: 'LOGIC_FACTUAL_DEFICIT',
      severity: 'DEEP_CAPABILITY_GAP',
      categoryLabel: 'True Knowledge & Logic Deficit (Attention Needle Loss)',
      plainEnglishWhy: 'The model suffered from "lost in the middle" attention fading across the long context and failed to locate the critical needle fact.',
      productionRisk: 'Unreliable for multi-document RAG or large document QA exceeding 8k tokens.',
      suggestedPromptFix: `Chunk long documents into smaller segments (<4k tokens) and use vector search reranking before passing context to this model.`,
      detectedClues: clues
    };
  }

  // Fallback Generic Diagnostic
  clues.push(`Verifier failed with score ${score}%.`);
  return {
    category: 'LOGIC_FACTUAL_DEFICIT',
    severity: score > 50 ? 'SURFACE_EXECUTION' : 'DEEP_CAPABILITY_GAP',
    categoryLabel: 'Logic & Factual Deficit',
    plainEnglishWhy: `The model's output did not meet the test verification criteria (Score: ${score}%).`,
    productionRisk: 'Outputs may require human-in-the-loop review or multi-sample verification.',
    suggestedPromptFix: `Provide clearer task guidelines, few-shot demonstrations, or lower sampling temperature.`,
    detectedClues: clues
  };
}

/**
 * Helper to detect repetitive loops in raw generation
 */
function detectRepetitionLoop(text: string): boolean {
  if (text.length < 150) return false;
  // Look for 20+ character substrings repeated 4+ times consecutively
  const regex = /(.{20,100}?)\1{3,}/s;
  return regex.test(text);
}

/**
 * Helper to check valid JSON string
 */
function isValidJsonString(str: string): boolean {
  if (!str) return false;
  try {
    JSON.parse(str.trim());
    return true;
  } catch {
    return false;
  }
}

/**
 * Helper to extract first JSON object or array from text
 */
function extractFirstJson(text: string): string {
  const jsonMatch = text.match(/```(?:json)?\s*([\s\S]*?)\s*```/) || text.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
  return jsonMatch ? jsonMatch[1] || jsonMatch[0] : '';
}
