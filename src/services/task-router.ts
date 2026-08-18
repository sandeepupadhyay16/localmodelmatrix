import { ModelDossier } from './model-dossier-engine.js';

export interface TaskRouteRequest {
  taskType: 'coding' | 'json_tool_call' | 'math_reasoning' | 'fast_chat' | 'long_doc_qa' | 'general';
  maxLatencyMs?: number;
  maxVramGb?: number;
  contextTokens?: number;
  prioritizeSpeed?: boolean;
}

export interface TaskRouteResponse {
  recommendedModelId: string;
  recommendedModelName: string;
  matchScore: number;
  fleetRole: string;
  reasoning: string;
  suggestedSystemPrompt: string;
  suggestedTemperature: number;
  hardwareFit: {
    estimatedVramGb: number;
    expectedTps: number;
    expectedTtftMs: number;
    vramBudgetPassed: boolean;
  };
  runnerUpModelId?: string;
  runnerUpModelName?: string;
  candidates: Array<{
    modelId: string;
    modelName: string;
    matchScore: number;
    tps: number;
    vramGb: number;
    passRate: number;
  }>;
}

/**
 * Multi-objective Task-to-Model Router
 */
export function routeTaskToModel(
  request: TaskRouteRequest,
  dossiers: ModelDossier[]
): TaskRouteResponse | null {
  if (!dossiers || dossiers.length === 0) return null;

  const {
    taskType = 'general',
    maxLatencyMs = 2000,
    maxVramGb = 24,
    contextTokens = 4096,
    prioritizeSpeed = false
  } = request;

  const scoredCandidates: Array<{
    dossier: ModelDossier;
    matchScore: number;
    reasons: string[];
  }> = [];

  for (const d of dossiers) {
    let domainScore = d.overallScore;
    const reasons: string[] = [];

    // 1. Task Capability Weight
    if (d.overallScore === 0) {
      let base = 65;
      const lower = (d.modelName || d.modelId).toLowerCase();
      if (taskType === 'coding' && (lower.includes('coder') || lower.includes('qwen') || lower.includes('llama'))) base += 20;
      if (taskType === 'math_reasoning' && (lower.includes('r1') || lower.includes('deepseek') || lower.includes('12b') || lower.includes('qat'))) base += 20;
      if (taskType === 'fast_chat' && (lower.includes('2b') || lower.includes('e2b') || lower.includes('4b') || lower.includes('glimmer'))) base += 20;
      if (taskType === 'json_tool_call' && (lower.includes('gemma') || lower.includes('qwen') || lower.includes('llama'))) base += 15;
      domainScore = base;
      reasons.push('Architecture & parameter class heuristic match');
    } else if (taskType === 'coding') {
      const codingDeploy = d.deployFor.find(f => f.domain === 'Coding');
      domainScore = codingDeploy ? codingDeploy.passRate : (d.overallScore * 0.7);
      if (d.fleetRole === 'CODE_ENGINE') domainScore += 10;
      reasons.push(`Coding capability score: ${domainScore.toFixed(0)}%`);
    } else if (taskType === 'json_tool_call') {
      const jsonDeploy = d.deployFor.find(f => f.domain === 'Structured Output');
      domainScore = jsonDeploy ? jsonDeploy.passRate : (d.overallScore * 0.6);
      if (d.failureTaxonomy.FORMAT_SCHEMA_VIOLATION === 0) domainScore += 10;
      reasons.push(`JSON schema reliability score: ${domainScore.toFixed(0)}%`);
    } else if (taskType === 'math_reasoning') {
      const mathDeploy = d.deployFor.find(f => f.domain === 'Mathematics');
      domainScore = mathDeploy ? mathDeploy.passRate : (d.overallScore * 0.6);
      if (d.fleetRole === 'HEAVY_ANALYST') domainScore += 10;
      reasons.push(`Mathematical logic derivation score: ${domainScore.toFixed(0)}%`);
    } else if (taskType === 'fast_chat') {
      const speedScore = d.hardwareProfile.avgTps > 0 ? Math.min(100, (d.hardwareProfile.avgTps / 60) * 100) : 85;
      domainScore = (speedScore * 0.7) + (d.overallScore * 0.3);
      if (d.fleetRole === 'FAST_WORKER') domainScore += 10;
      reasons.push(`Throughput rating`);
    } else if (taskType === 'long_doc_qa') {
      domainScore = d.hardwareProfile.optimalContextTokens >= contextTokens ? (d.overallScore || 75) : ((d.overallScore || 75) * 0.5);
      if (d.breakingPointCeiling >= 4) domainScore += 10;
      reasons.push(`Context window fit`);
    }

    // 2. Hardware Constraints Penalty
    let hardwarePenalty = 0;
    if (d.hardwareProfile.vramEstimateGb > maxVramGb) {
      hardwarePenalty += 40; // Exceeds VRAM budget
      reasons.push(`Exceeds VRAM budget (${d.hardwareProfile.vramEstimateGb}GB > ${maxVramGb}GB)`);
    }

    if (d.hardwareProfile.avgTtftMs > maxLatencyMs) {
      hardwarePenalty += 20; // Slower than latency requirement
      reasons.push(`Latency higher than target (${d.hardwareProfile.avgTtftMs}ms > ${maxLatencyMs}ms)`);
    }

    // 3. Speed vs Accuracy Preference
    let finalScore = Math.max(0, domainScore - hardwarePenalty);
    if (prioritizeSpeed) {
      const tpsBonus = Math.min(25, (d.hardwareProfile.avgTps / 4));
      finalScore += tpsBonus;
    }

    scoredCandidates.push({
      dossier: d,
      matchScore: Number(finalScore.toFixed(1)),
      reasons
    });
  }

  // Sort by match score descending
  scoredCandidates.sort((a, b) => b.matchScore - a.matchScore);

  const top = scoredCandidates[0];
  const runnerUp = scoredCandidates[1];

  const reasoning = `Selected ${top.dossier.modelName} as optimal for "${taskType}" tasks. ${top.dossier.personaSummary} ${top.reasons.join('. ')}.`;

  return {
    recommendedModelId: top.dossier.modelId,
    recommendedModelName: top.dossier.modelName,
    matchScore: top.matchScore,
    fleetRole: top.dossier.fleetRoleLabel,
    reasoning,
    suggestedSystemPrompt: top.dossier.promptingCookbook.requiredSystemPrompt,
    suggestedTemperature: top.dossier.promptingCookbook.recommendedTemperature,
    hardwareFit: {
      estimatedVramGb: top.dossier.hardwareProfile.vramEstimateGb,
      expectedTps: top.dossier.hardwareProfile.avgTps,
      expectedTtftMs: top.dossier.hardwareProfile.avgTtftMs,
      vramBudgetPassed: top.dossier.hardwareProfile.vramEstimateGb <= maxVramGb
    },
    runnerUpModelId: runnerUp?.dossier.modelId,
    runnerUpModelName: runnerUp?.dossier.modelName,
    candidates: scoredCandidates.map(c => ({
      modelId: c.dossier.modelId,
      modelName: c.dossier.modelName,
      matchScore: c.matchScore,
      tps: c.dossier.hardwareProfile.avgTps,
      vramGb: c.dossier.hardwareProfile.vramEstimateGb,
      passRate: c.dossier.overallPassRate
    }))
  };
}
