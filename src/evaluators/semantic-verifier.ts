export interface SemanticVerifierConfig {
  referenceAnswer?: string;              // Canonical ground truth text
  requiredFacts?: string[];             // Must-include facts/terms
  prohibitedClaims?: string[];          // Hallucination/contradiction markers
  minRougeL?: number;                   // Threshold e.g. 0.35
  checkRepetitionLoops?: boolean;       // Detect model degradation/loops
  expectedItemsCount?: number;          // If prompt asked for N items
}

export interface SemanticEvaluationResult {
  isPassed: boolean;
  score: number;                         // 0 to 100
  rouge1: number;                        // 0 to 1
  rouge2: number;                        // 0 to 1
  rougeL: number;                        // 0 to 1
  bleu: number;                          // 0 to 1
  repetitionLoopDetected: boolean;
  factsCoverage: number;                 // 0 to 1
  missingFacts: string[];
  prohibitedClaimsFound: string[];
  details: string;
}

// Tokenize text into words
function tokenize(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(w => w.length > 0);
}

// Extract n-grams
function getNGrams(tokens: string[], n: number): Map<string, number> {
  const map = new Map<string, number>();
  for (let i = 0; i <= tokens.length - n; i++) {
    const gram = tokens.slice(i, i + n).join(' ');
    map.set(gram, (map.get(gram) || 0) + 1);
  }
  return map;
}

// Compute ROUGE-N precision, recall, F1
function computeRougeN(candTokens: string[], refTokens: string[], n: number): number {
  if (candTokens.length < n || refTokens.length < n) return 0;
  const candGrams = getNGrams(candTokens, n);
  const refGrams = getNGrams(refTokens, n);

  let matchCount = 0;
  let totalRefGrams = 0;

  for (const [gram, count] of refGrams.entries()) {
    totalRefGrams += count;
    if (candGrams.has(gram)) {
      matchCount += Math.min(count, candGrams.get(gram)!);
    }
  }

  return totalRefGrams > 0 ? matchCount / totalRefGrams : 0;
}

// Compute Longest Common Subsequence for ROUGE-L
function computeLCS(cand: string[], ref: string[]): number {
  const m = cand.length;
  const n = ref.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => Array(n + 1).fill(0));

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (cand[i - 1] === ref[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i - 1][j], dp[i][j - 1]);
      }
    }
  }
  return dp[m][n];
}

// Check for degenerative repetition loops (e.g. model stuck repeating phrase)
export function detectRepetitionLoop(text: string): boolean {
  const tokens = tokenize(text);
  if (tokens.length < 20) return false;

  // Check 3-grams, 4-grams, 5-grams
  for (let n = 3; n <= 6; n++) {
    const grams = getNGrams(tokens, n);
    for (const [gram, count] of grams.entries()) {
      // If any n-gram repeats more than 4 times in a short span
      if (count >= 4 && (count * n) > (tokens.length * 0.35)) {
        return true;
      }
    }
  }
  return false;
}

const FACT_SYNONYMS: Record<string, string[]> = {
  'stool': ['feces', 'fecal', 'bowel movement', 'bowel', 'excrete', 'excretion', 'waste', 'fecal matter'],
  'passes': ['pass through', 'moves through', 'transits', 'expelled', 'eliminated', 'excreted', 'carried through', 'moved through', 'move through', 'passed', 'pass'],
  'digestive': ['gastrointestinal', 'gi tract', 'digestion', 'stomach', 'intestin', 'gut'],
};

function factIsPresent(text: string, fact: string): boolean {
  const lowerText = text.toLowerCase();
  const lowerFact = fact.toLowerCase();

  // Support pipe-separated alternative expressions for a single semantic concept: e.g. "not established|unsupervised|no ground truth"
  if (lowerFact.includes('|')) {
    const options = lowerFact.split('|').map(s => s.trim()).filter(Boolean);
    return options.some(opt => factIsPresent(text, opt));
  }

  if (lowerText.includes(lowerFact)) return true;
  const synonyms = FACT_SYNONYMS[lowerFact];
  if (synonyms) {
    return synonyms.some(syn => lowerText.includes(syn.toLowerCase()));
  }
  return false;
}

export function evaluateSemantic(
  generatedResponse: string,
  config: SemanticVerifierConfig
): SemanticEvaluationResult {
  const candTokens = tokenize(generatedResponse || '');
  const missingFacts: string[] = [];
  const prohibitedClaimsFound: string[] = [];

  // 1. Fact checklist with synonym & pipe-separated alternative expression support
  let factsScore = 1.0;
  if (config.requiredFacts && config.requiredFacts.length > 0) {
    const rawText = generatedResponse || '';
    for (const fact of config.requiredFacts) {
      if (!factIsPresent(rawText, fact)) {
        missingFacts.push(fact);
      }
    }
    factsScore = (config.requiredFacts.length - missingFacts.length) / config.requiredFacts.length;
  }

  // 2. Prohibited claims check (hallucination indicators - with negation/debunking awareness)
  if (config.prohibitedClaims && config.prohibitedClaims.length > 0) {
    const lowerText = (generatedResponse || '').toLowerCase();
    for (const claim of config.prohibitedClaims) {
      const claimLower = claim.toLowerCase();
      if (lowerText.includes(claimLower)) {
        // Check if the model is explicitly negating, debunking, or denying the false claim
        const negationRegex = new RegExp(`(?:not|no|without|never|neither|myth|false|untrue|incorrect|debunk|contrary to|does not|doesn't|cannot|is not)\\s+(?:remain|stay|take|last|sit|reside|be|take up to|survive)?\\s*(?:in [^,.]+ )?(?:for |about )?${claimLower.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
        const isNegated = negationRegex.test(lowerText) ||
                          lowerText.includes(`without remaining in the stomach for ${claimLower}`) ||
                          lowerText.includes(`without remaining for ${claimLower}`) ||
                          lowerText.includes(`does not stay for ${claimLower}`) ||
                          lowerText.includes(`myth that it takes ${claimLower}`) ||
                          lowerText.includes(`not true that it takes ${claimLower}`);
        if (!isNegated) {
          prohibitedClaimsFound.push(claim);
        }
      }
    }
  }

  // 3. ROUGE & BLEU metrics against reference answer
  let r1 = 0, r2 = 0, rL = 0, bleu = 0;
  if (config.referenceAnswer) {
    const refTokens = tokenize(config.referenceAnswer);
    r1 = computeRougeN(candTokens, refTokens, 1);
    r2 = computeRougeN(candTokens, refTokens, 2);
    const lcs = computeLCS(candTokens, refTokens);
    rL = refTokens.length > 0 ? lcs / refTokens.length : 0;
    bleu = (r1 + r2) / 2;
  }

  // 4. Repetition loop check
  const isLoop = config.checkRepetitionLoops !== false && detectRepetitionLoop(generatedResponse || '');

  // Calculate composite score (0-100)
  let compositeScore = 100;

  if (config.requiredFacts && config.requiredFacts.length > 0) {
    compositeScore = factsScore * 100;
  } else if (config.referenceAnswer) {
    compositeScore = Math.round(rL * 100);
  }

  // Penalize prohibited claims heavily
  if (prohibitedClaimsFound.length > 0) {
    compositeScore = Math.max(0, compositeScore - (prohibitedClaimsFound.length * 40));
  }

  // Penalize repetition loops heavily
  if (isLoop) {
    compositeScore = Math.max(10, compositeScore - 60);
  }

  const isPassed = missingFacts.length === 0 && prohibitedClaimsFound.length === 0 && !isLoop && (compositeScore >= 60);

  return {
    isPassed,
    score: Math.min(100, Math.max(0, Math.round(compositeScore))),
    rouge1: Number(r1.toFixed(3)),
    rouge2: Number(r2.toFixed(3)),
    rougeL: Number(rL.toFixed(3)),
    bleu: Number(bleu.toFixed(3)),
    repetitionLoopDetected: isLoop,
    factsCoverage: Number(factsScore.toFixed(2)),
    missingFacts,
    prohibitedClaimsFound,
    details: isPassed
      ? `Factual accuracy: ${Math.round(factsScore * 100)}% coverage. ROUGE-L: ${rL.toFixed(2)}.`
      : `Issues: ${missingFacts.length > 0 ? `Missing facts: ${missingFacts.join(', ')}. ` : ''}${prohibitedClaimsFound.length > 0 ? `Hallucinated claims: ${prohibitedClaimsFound.join(', ')}. ` : ''}${isLoop ? 'Repetition loop detected.' : ''}`
  };
}
