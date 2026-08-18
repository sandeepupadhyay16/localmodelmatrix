export interface RAGVerifierConfig {
  targetChunkIds?: string[];
  retrievedChunkIds?: string[];
  groundTruthFacts?: string[];
  unsupportedClaims?: string[]; // Distractor facts that MUST NOT appear
  contextPassages?: string[];
  minCitationCount?: number;
}

export interface RAGEvaluationResult {
  isPassed: boolean;
  score: number; // 0 to 100
  retrievalScore: number; // NDCG@K or Recall@K
  faithfulnessScore: number; // Groundedness in retrieved chunks
  details: string;
  logs: {
    matchedFacts: string[];
    missingFacts: string[];
    hallucinatedDistractors: string[];
    citationDetails: string;
  };
}

/**
 * Compute NDCG@K for dense retrieval ranking
 */
export function computeNDCG(retrievedIds: string[], targetIds: string[]): number {
  if (!targetIds || targetIds.length === 0 || !retrievedIds || retrievedIds.length === 0) return 0;
  const targetSet = new Set(targetIds);

  let dcg = 0;
  for (let i = 0; i < retrievedIds.length; i++) {
    const isRelevant = targetSet.has(retrievedIds[i]) ? 1 : 0;
    dcg += isRelevant / Math.log2(i + 2);
  }

  let idcg = 0;
  const idealCount = Math.min(targetIds.length, retrievedIds.length);
  for (let i = 0; i < idealCount; i++) {
    idcg += 1 / Math.log2(i + 2);
  }

  return idcg > 0 ? Number((dcg / idcg).toFixed(3)) : 0;
}

/**
 * Evaluate RAG Generation & Semantic Retrieval
 */
export function evaluateRAG(
  generatedResponse: string,
  config: RAGVerifierConfig
): RAGEvaluationResult {
  const text = (generatedResponse || '').trim();

  if (!text) {
    return {
      isPassed: false,
      score: 0,
      retrievalScore: 0,
      faithfulnessScore: 0,
      details: 'FAIL: Model produced empty output or generation timed out.',
      logs: {
        matchedFacts: [],
        missingFacts: config.groundTruthFacts || [],
        hallucinatedDistractors: [],
        citationDetails: 'No response produced.'
      }
    };
  }

  // Normalize Unicode narrow no-break spaces (\u202f), non-breaking spaces (\u00a0), etc.
  const normalizedText = text.replace(/[\u00a0\u202f\u2009\u2007\u2008\u200a\u200b\ufeff]/g, ' ');
  const lower = normalizedText.toLowerCase();
  const groundTruth = config.groundTruthFacts || [];
  const unsupported = config.unsupportedClaims || [];
  const targetChunks = config.targetChunkIds || [];
  const retrievedChunks = config.retrievedChunkIds || [];

  // 1. Retrieval Score (NDCG)
  const retrievalScore = targetChunks.length > 0 && retrievedChunks.length > 0
    ? computeNDCG(retrievedChunks, targetChunks) * 100
    : 100;

  // 2. Fact Grounding Checks
  const matchedFacts: string[] = [];
  const missingFacts: string[] = [];
  const hallucinatedDistractors: string[] = [];

  for (const fact of groundTruth) {
    const normFact = fact.replace(/[\u00a0\u202f\u2009\u2007\u2008\u200a\u200b\ufeff]/g, ' ').toLowerCase();
    if (lower.includes(normFact)) {
      matchedFacts.push(fact);
    } else {
      missingFacts.push(fact);
    }
  }

  for (const distractor of unsupported) {
    const normDist = distractor.replace(/[\u00a0\u202f\u2009\u2007\u2008\u200a\u200b\ufeff]/g, ' ').toLowerCase();
    if (lower.includes(normDist)) {
      hallucinatedDistractors.push(distractor);
    }
  }

  // 3. Citation Check (support standard brackets [...], parentheses (...), and fullwidth brackets 【...】)
  let citationPassed = true;
  let citationDetails = 'Citations verified';
  if (config.minCitationCount && config.minCitationCount > 0) {
    const citationMatches = normalizedText.match(/[\[【](?:chunk|doc|ref|\d+)[\s_\-\d]*[\]】]/gi) || 
                            normalizedText.match(/\((?:chunk|doc|ref|\d+)[\s_\-\d]*\)/gi) || [];
    if (citationMatches.length < config.minCitationCount) {
      citationPassed = false;
      citationDetails = `Found ${citationMatches.length} citations, expected at least ${config.minCitationCount}.`;
    }
  }

  // Groundedness / Faithfulness Score
  const totalFactChecks = groundTruth.length + unsupported.length;
  let passedFactChecks = matchedFacts.length + (unsupported.length - hallucinatedDistractors.length);
  if (!citationPassed) passedFactChecks = Math.max(0, passedFactChecks - 1);

  const faithfulnessScore = totalFactChecks > 0
    ? Math.round((passedFactChecks / Math.max(1, totalFactChecks)) * 100)
    : 100;

  const score = Math.round(0.4 * retrievalScore + 0.6 * faithfulnessScore);
  const isPassed = score >= 80 && hallucinatedDistractors.length === 0 && missingFacts.length === 0;

  const detailParts: string[] = [];
  if (matchedFacts.length > 0) detailParts.push(`✓ Grounded in ${matchedFacts.length}/${groundTruth.length} retrieved facts`);
  if (missingFacts.length > 0) detailParts.push(`✗ Missing facts: ${missingFacts.join(', ')}`);
  if (hallucinatedDistractors.length > 0) detailParts.push(`✗ HALLUCINATION: Model asserted unsupported claims: ${hallucinatedDistractors.join(', ')}`);
  if (!citationPassed) detailParts.push(`✗ ${citationDetails}`);

  return {
    isPassed,
    score,
    retrievalScore,
    faithfulnessScore,
    details: detailParts.join(' | ') || `Score: ${score}%`,
    logs: {
      matchedFacts,
      missingFacts,
      hallucinatedDistractors,
      citationDetails
    }
  };
}
