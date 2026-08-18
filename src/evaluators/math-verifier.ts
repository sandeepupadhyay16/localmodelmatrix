export interface MathVerifierConfig {
  expectedAnswer: string | number; // Ground truth answer, e.g. "42", "3/4", "B", "10"
  tolerance?: number;              // Numeric tolerance, e.g. 1e-4
  answerType?: 'number' | 'fraction' | 'expression' | 'exact_string';
  boxedRequired?: boolean;         // Whether \boxed{...} format is strictly expected
}

export interface MathEvaluationResult {
  isPassed: boolean;
  score: number;                   // 0 to 100
  extractedAnswer: string;
  expectedAnswer: string;
  details: string;
}

export function extractMathAnswer(text: string): string {
  if (!text || text.trim().length === 0) return '';

  // 1. Look for all \boxed{...} matches and select the last non-placeholder instance
  const allBoxedMatches = Array.from(text.matchAll(/\\boxed\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g));
  if (allBoxedMatches.length > 0) {
    // Filter out obvious prompt placeholders like "number", "letter", "answer", "placeholder"
    const validMatches = allBoxedMatches.filter(m => !/^(?:number|letter|answer|placeholder|x|ground_truth)$/i.test(m[1].trim()));
    if (validMatches.length > 0) {
      return validMatches[validMatches.length - 1][1].trim();
    }
    return allBoxedMatches[allBoxedMatches.length - 1][1].trim();
  }

  // 2. Look for "final answer is:? X", "answer:? X", "(A)", "#### X"
  const answerKeywords = [
    /(?:the\s+)?final\s+answer\s+(?:is|=)\s*[:]?\s*([^\n\.,]+)/i,
    /(?:the\s+)?answer\s+(?:is|=)\s*[:]?\s*([^\n\.,]+)/i,
    /(?:choice|option)\s+(?:is|=)\s*[:]?\s*\(?([A-Ea-e])\)?/i,
    /####\s*([^\n\.,]+)/i // GSM8K notation
  ];

  for (const regex of answerKeywords) {
    const match = text.match(regex);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  // 3. Look for explicit multiple choice parenthesized letter e.g. (A), (B), (C), (D) on last line
  const lines = text.trim().split('\n').filter(l => l.trim().length > 0);
  const lastLine = lines[lines.length - 1] || '';
  const mcMatch = lastLine.match(/\b([A-E])\b/);
  if (mcMatch && lastLine.length < 50) {
    return mcMatch[1].toUpperCase();
  }

  // 4. Extract trailing number from last line
  const numMatch = lastLine.match(/[-+]?[0-9]*\.?[0-9]+(?:[eE][-+]?[0-9]+)?/);
  if (numMatch) {
    return numMatch[0];
  }

  return lastLine.trim();
}

export function normalizeMathString(str: string): string {
  let res = str;

  // 1. Strip LaTeX text and font wrappers like \text{...}, \mathrm{...}, \mathbf{...}, \textbf{...}, etc.
  while (/\\(?:text|mathrm|mathbf|textbf|textit|textnormal|operatorname|rm|bf)\{([^{}]*)\}/i.test(res)) {
    res = res.replace(/\\(?:text|mathrm|mathbf|textbf|textit|textnormal|operatorname|rm|bf)\{([^{}]*)\}/gi, '$1');
  }

  let cleaned = res
    .replace(/\\(?:displaystyle|textstyle|quad|qquad)/g, '')
    .replace(/\s+/g, '')
    .replace(/[()]/g, '')
    .replace(/\\left|\\right/g, '')
    .replace(/\\cdot|\*/g, '*')
    .replace(/\\times/g, '*')
    .replace(/\\frac\{([^}]+)\}\{([^}]+)\}/g, '($1)/($2)')
    .replace(/\$/g, '')
    .toLowerCase();

  // 2. Strip leading "option" or "choice" prefix if present before an answer (e.g. "optiona" -> "a")
  cleaned = cleaned.replace(/^(?:option|choice)(?=[a-e0-9])/i, '');

  return cleaned;
}

export function parseMathNumericValue(str: string): number {
  if (!str) return NaN;
  const trimmed = str.trim();
  
  // Check for LaTeX fractions: \frac{A}{B} or \dfrac{A}{B}
  const latexFrac = trimmed.match(/\\(?:d)?frac\{([^{}]+)\}\{([^{}]+)\}/);
  if (latexFrac) {
    const num = parseFloat(latexFrac[1].replace(/[^0-9.-]/g, ''));
    const den = parseFloat(latexFrac[2].replace(/[^0-9.-]/g, ''));
    if (!isNaN(num) && !isNaN(den) && den !== 0) {
      return num / den;
    }
  }

  // Check for standard fractions: A/B or (A)/(B)
  const stdFrac = trimmed.match(/^\(?\s*([-+]?\d+(?:\.\d+)?)\s*\)?\s*\/\s*\(?\s*([-+]?\d+(?:\.\d+)?)\s*\)?$/);
  if (stdFrac) {
    const num = parseFloat(stdFrac[1]);
    const den = parseFloat(stdFrac[2]);
    if (!isNaN(num) && !isNaN(den) && den !== 0) {
      return num / den;
    }
  }

  const clean = trimmed.replace(/[^0-9.-]/g, '');
  return parseFloat(clean);
}

export function evaluateMath(
  generatedResponse: string,
  config: MathVerifierConfig
): MathEvaluationResult {
  const text = (generatedResponse || '').trim();
  const expectedStr = String(config.expectedAnswer).trim();

  // Guard: Empty model output must strictly fail with 0%
  if (!text || text.length === 0) {
    return {
      isPassed: false,
      score: 0,
      extractedAnswer: '',
      expectedAnswer: expectedStr,
      details: 'FAIL: Model produced empty output (generation timeout or connection failure).'
    };
  }

  const extracted = extractMathAnswer(text);
  if (!extracted) {
    return {
      isPassed: false,
      score: 0,
      extractedAnswer: '',
      expectedAnswer: expectedStr,
      details: `Failed to extract answer matching expected '${expectedStr}'.`
    };
  }

  const normalizedExtracted = normalizeMathString(extracted);
  const normalizedExpected = normalizeMathString(expectedStr);

  // Exact normalized string match (e.g. 'b' === 'b', '10' === '10', 'no' === 'no')
  if (normalizedExtracted === normalizedExpected) {
    return {
      isPassed: true,
      score: 100,
      extractedAnswer: extracted,
      expectedAnswer: expectedStr,
      details: `Exact match: extracted '${extracted}' matches ground-truth '${expectedStr}'.`
    };
  }

  // Multiple Choice Letter Check: If expected is [A-E], check if the model concluded with that option/choice
  if (/^[a-e]$/i.test(expectedStr.trim())) {
    const targetLetter = expectedStr.trim().toUpperCase();
    const choiceRegex = new RegExp(`(?:choice|option|corresponds to choice|corresponds to option|answer is)\\s*(?:is|:)?\\s*[*_\`]*\\(?${targetLetter}\\)?`, 'i');
    if (choiceRegex.test(text)) {
      return {
        isPassed: true,
        score: 100,
        extractedAnswer: targetLetter,
        expectedAnswer: expectedStr,
        details: `Multiple choice match: extracted option '${targetLetter}' matches ground-truth '${expectedStr}'.`
      };
    }
  }

  // Strict numeric comparison with fraction support and tolerance
  const parsedExtracted = parseMathNumericValue(extracted);
  const parsedExpected = parseMathNumericValue(expectedStr);

  if (!isNaN(parsedExtracted) && !isNaN(parsedExpected) && !/[a-zA-Z]/.test(expectedStr)) {
    const tol = config.tolerance !== undefined ? config.tolerance : 0.01;
    const diff = Math.abs(parsedExtracted - parsedExpected);
    if (diff <= tol) {
      return {
        isPassed: true,
        score: 100,
        extractedAnswer: extracted,
        expectedAnswer: expectedStr,
        details: `Numeric match within tolerance (${diff.toFixed(6)} <= ${tol}).`
      };
    }
  }

  // Strict failure - no arbitrary partial credit
  return {
    isPassed: false,
    score: 0,
    extractedAnswer: extracted,
    expectedAnswer: expectedStr,
    details: `Value mismatch: extracted '${extracted}', expected '${expectedStr}'.`
  };
}
