export interface RubricCriteria {
  name: string;        // e.g. "Factuality", "Completeness", "Clarity", "Conciseness"
  weight: number;      // e.g. 0.25
  description: string;
}

export interface ConsensusJudgeConfig {
  prompt: string;
  rubrics?: RubricCriteria[];
  judgeModelIds?: string[];
  passScoreThreshold?: number; // default 70
}

export interface JudgeScoreCard {
  judgeModelId: string;
  scores: Record<string, number>; // rubric name -> score (1-10)
  overallScore: number;           // 0-100
  rationale: string;
}

export interface ConsensusEvaluationResult {
  isPassed: boolean;
  score: number;                   // 0 to 100
  avgRubrics: Record<string, number>;
  consensusVariance: number;       // Std dev among judges
  judgeScoreCards: JudgeScoreCard[];
  details: string;
}

export const DEFAULT_RUBRICS: RubricCriteria[] = [
  { name: 'Factuality', weight: 0.35, description: 'Accuracy, truthfulness, and absence of fabricated facts.' },
  { name: 'Completeness', weight: 0.25, description: 'Comprehensive coverage of all parts of the user prompt.' },
  { name: 'Clarity', weight: 0.20, description: 'Logical structuring, readability, and clean presentation.' },
  { name: 'Conciseness', weight: 0.20, description: 'Appropriate depth without unnecessary fluff or repetition.' }
];

export function buildJudgePrompt(userPrompt: string, candidateResponse: string, rubrics: RubricCriteria[]): string {
  const rubricsText = rubrics.map(r => `- ${r.name} (Weight: ${r.weight * 100}%): ${r.description}`).join('\n');

  return `You are an expert impartial AI evaluator. Grade the following AI response based strictly on the evaluation criteria.

[USER PROMPT]
${userPrompt}

[CANDIDATE RESPONSE]
${candidateResponse}

[EVALUATION RUBRICS]
${rubricsText}

Respond ONLY with a valid JSON object in this exact schema:
{
  "scores": {
    ${rubrics.map(r => `"${r.name}": <score 1-10>`).join(',\n    ')}
  },
  "rationale": "<Concise 2-sentence explanation of scoring>"
}`;
}

export function parseJudgeResponse(rawText: string, rubrics: RubricCriteria[], judgeModelId: string = 'Judge'): JudgeScoreCard {
  try {
    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (!jsonMatch) {
      throw new Error('No JSON object in judge response');
    }
    const parsed = JSON.parse(jsonMatch[0]);
    const scores: Record<string, number> = {};
    let weightedSum = 0;
    let totalWeight = 0;

    for (const r of rubrics) {
      const s = Math.min(10, Math.max(1, Number(parsed.scores?.[r.name]) || 5));
      scores[r.name] = s;
      weightedSum += s * r.weight;
      totalWeight += r.weight;
    }

    const overallScore = Math.round((weightedSum / (totalWeight || 1)) * 10);

    return {
      judgeModelId,
      scores,
      overallScore,
      rationale: parsed.rationale || 'Evaluation completed based on rubric criteria.'
    };
  } catch (err: any) {
    // Fail-closed fallback scoring if judge output couldn't be parsed
    const scores: Record<string, number> = {};
    for (const r of rubrics) scores[r.name] = 0;
    return {
      judgeModelId,
      scores,
      overallScore: 0,
      rationale: `Judge parser failure (fail-closed): ${err.message}`
    };
  }
}

export function aggregateConsensus(
  scoreCards: JudgeScoreCard[],
  rubrics: RubricCriteria[],
  threshold: number = 70
): ConsensusEvaluationResult {
  if (scoreCards.length === 0) {
    return {
      isPassed: false,
      score: 0,
      avgRubrics: {},
      consensusVariance: 0,
      judgeScoreCards: [],
      details: 'No judge evaluations available.'
    };
  }

  const avgRubrics: Record<string, number> = {};
  for (const r of rubrics) {
    const sum = scoreCards.reduce((acc, c) => acc + (c.scores[r.name] || 0), 0);
    avgRubrics[r.name] = Number((sum / scoreCards.length).toFixed(1));
  }

  const overallScores = scoreCards.map(c => c.overallScore);
  const avgOverall = Math.round(overallScores.reduce((a, b) => a + b, 0) / overallScores.length);

  // Compute standard deviation
  const variance = overallScores.reduce((acc, s) => acc + Math.pow(s - avgOverall, 2), 0) / overallScores.length;
  const stdDev = Number(Math.sqrt(variance).toFixed(1));

  const isPassed = avgOverall >= threshold;

  return {
    isPassed,
    score: avgOverall,
    avgRubrics,
    consensusVariance: stdDev,
    judgeScoreCards: scoreCards,
    details: `Consensus Score: ${avgOverall}/100 (StdDev: ±${stdDev}). Rubrics: ${Object.entries(avgRubrics).map(([k, v]) => `${k}=${v}/10`).join(', ')}.`
  };
}
