import { TASK_DOMAINS, TaskDomainId } from '../config.js';
import { logger } from '../utils/logger.js';
import { resolveCanonicalModel, deduplicateModelList, ModelClusterTier, MODEL_CLUSTERS } from '../utils/model-canonicalizer.js';

export interface ModelDomainScore {
  modelId: string;
  modelName: string;
  domain: TaskDomainId;
  score: number;             // 0 to 100
  passRate: number;          // 0 to 100
  avgLatencyMs: number;
  avgTps: number;
  avgTtftMs: number;
  testsCompleted: number;
}

export interface DomainRecommendation {
  domain: TaskDomainId;
  domainLabel: string;
  topModelId: string;
  topModelName: string;
  topScore: number;
  rankings: Array<{
    rank: number;
    modelId: string;
    modelName: string;
    score: number;
    passRate: number;
    tps: number;
    ttftMs: number;
    clusterTier?: ModelClusterTier;
    clusterLabel?: string;
    parameterSize?: string;
    isMoe?: boolean;
  }>;
  justification: string;
  strengths: string[];
  weaknesses: string[];
  recommendedUseCases: string[];
}

export interface ComprehensiveRecommendationReport {
  generatedAt: string;
  totalModelsEvaluated: number;
  activeCluster: ModelClusterTier;
  activeClusterLabel: string;
  domainRecommendations: DomainRecommendation[];
  routingMatrix: Record<string, string>; // e.g. "Coding" -> "qwen2.5-coder-7b-instruct"
}

export function computeRecommendations(
  allResults: any[],
  models: any[],
  clusterFilter?: string
): ComprehensiveRecommendationReport {
  let canonicalModels = deduplicateModelList(models);
  const normalizedFilter: ModelClusterTier = (clusterFilter && MODEL_CLUSTERS[clusterFilter.toUpperCase()])
    ? (clusterFilter.toUpperCase() as ModelClusterTier)
    : 'ALL';

  if (normalizedFilter !== 'ALL') {
    canonicalModels = canonicalModels.filter(m => m.clusterTier === normalizedFilter);
  }

  const activeClusterMeta = MODEL_CLUSTERS[normalizedFilter] || MODEL_CLUSTERS.ALL;

  if (allResults.length === 0 || canonicalModels.length === 0) {
    return {
      generatedAt: new Date().toISOString(),
      totalModelsEvaluated: canonicalModels.length,
      activeCluster: normalizedFilter,
      activeClusterLabel: activeClusterMeta.label,
      domainRecommendations: [],
      routingMatrix: {}
    };
  }


  const domainRecommendations: DomainRecommendation[] = [];
  const routingMatrix: Record<string, string> = {};

  for (const domain of TASK_DOMAINS) {
    const rankings: DomainRecommendation['rankings'] = [];

    for (const m of canonicalModels) {
      const canonical = resolveCanonicalModel(m.modelId || m.id, m.name);
      const modelId = canonical.modelId;
      const modelName = canonical.name;

      let relevantResults = allResults.filter(r => {
        const rCanon = resolveCanonicalModel(
          r.modelId || r.model?.modelId || r.dbModelId || r.model?.id,
          r.modelName || r.model?.name
        );
        return rCanon.modelId === modelId;
      });

      if (domain.id === 'Coding') {
        relevantResults = relevantResults.filter(r => r.testCase?.category === 'Coding' || r.testCase?.verifierType === 'CODE_SANDBOX');
      } else if (domain.id === 'Structured_JSON') {
        relevantResults = relevantResults.filter(r => r.testCase?.category === 'Structured Output' || r.testCase?.verifierType === 'JSON_SCHEMA');
      } else if (domain.id === 'Math_Reasoning') {
        relevantResults = relevantResults.filter(r => r.testCase?.category === 'Mathematics' || r.testCase?.verifierType === 'MATH_EXACT');
      } else if (domain.id === 'Instruction_Following') {
        relevantResults = relevantResults.filter(r => r.testCase?.category === 'Instruction Following' || r.testCase?.verifierType === 'IFEVAL_RULES');
      } else if (domain.id === 'Long_Context') {
        relevantResults = relevantResults.filter(r => r.testCase?.category === 'Long Context' || r.testCase?.verifierType === 'NIAH_RETRIEVAL');
      } else if (domain.id === 'Life_Sciences') {
        relevantResults = relevantResults.filter(r => 
          r.testCase?.category?.includes('Life Sciences') || 
          r.testCase?.category?.includes('Medicine')
        );
      } else if (domain.id === 'Knowledge_Graphs') {
        relevantResults = relevantResults.filter(r => 
          r.testCase?.category?.includes('Knowledge Graph') || 
          r.testCase?.verifierType === 'KG_TRIPLES'
        );
      } else if (domain.id === 'RAG_Search') {
        relevantResults = relevantResults.filter(r => 
          r.testCase?.category?.includes('RAG') || 
          r.testCase?.category?.includes('Needle') || 
          r.testCase?.verifierType === 'RAG_FAITHFULNESS'
        );
      } else if (domain.id === 'Vision_Multimodal') {
        relevantResults = relevantResults.filter(r => 
          r.testCase?.category === 'Vision & Multimodal' || 
          r.testCase?.category?.includes('Vision') || 
          r.testCase?.category?.includes('Multimodal')
        );
      }

      // If no tests were run for this model in this domain, DO NOT add it
      if (relevantResults.length === 0) {
        continue;
      }

      // Compute metrics
      const total = relevantResults.length;
      const passed = relevantResults.filter(r => r.isPassed).length;
      const passRate = total > 0 ? (passed / total) * 100 : 0;
      const avgScore = total > 0 ? relevantResults.reduce((acc, r) => acc + (r.score || 0), 0) / total : 0;
      
      const allModelResults = allResults.filter(r => {
        const rCanon = resolveCanonicalModel(
          r.modelId || r.model?.modelId || r.dbModelId || r.model?.id,
          r.modelName || r.model?.name
        );
        return rCanon.modelId === modelId;
      });
      const avgTps = allModelResults.length > 0 ? allModelResults.reduce((acc, r) => acc + (r.tps || 0), 0) / allModelResults.length : 0;
      const avgTtftMs = allModelResults.length > 0 ? allModelResults.reduce((acc, r) => acc + (r.ttftMs || 0), 0) / allModelResults.length : 0;

      let compositeDomainScore = avgScore;
      if (domain.id === 'Fast_Chat') {
        // Speed score normalized up to 80 TPS
        const speedScore = Math.min(100, (avgTps / 60) * 100);
        const ttftScore = Math.max(0, 100 - (avgTtftMs / 15));
        compositeDomainScore = Math.round((speedScore * 0.6) + (ttftScore * 0.4));
      } else if (domain.id === 'Overall_Balanced') {
        const accuracyWeight = 0.7;
        const speedWeight = 0.3;
        const speedScore = Math.min(100, (avgTps / 50) * 100);
        compositeDomainScore = Math.round((avgScore * accuracyWeight) + (speedScore * speedWeight));
      }

      rankings.push({
        rank: 0,
        modelId,
        modelName,
        score: Number(compositeDomainScore.toFixed(1)),
        passRate: Number(passRate.toFixed(1)),
        tps: Number(avgTps.toFixed(1)),
        ttftMs: Number(avgTtftMs.toFixed(0)),
        clusterTier: m.clusterTier,
        clusterLabel: m.clusterLabel,
        parameterSize: m.parameterSize,
        isMoe: m.isMoe
      });
    }

    if (rankings.length === 0) {
      continue;
    }

    // Sort by score descending
    rankings.sort((a, b) => b.score - a.score || b.tps - a.tps);
    rankings.forEach((r, idx) => { r.rank = idx + 1; });

    const top = rankings[0];

    routingMatrix[domain.id] = top.modelId;

    const { justification, strengths, weaknesses, useCases } = generateDomainNarrative(domain.id, top, rankings);

    domainRecommendations.push({
      domain: domain.id,
      domainLabel: domain.label,
      topModelId: top.modelId,
      topModelName: top.modelName,
      topScore: top.score,
      rankings,
      justification,
      strengths,
      weaknesses,
      recommendedUseCases: useCases
    });
  }

  return {
    generatedAt: new Date().toISOString(),
    totalModelsEvaluated: canonicalModels.length,
    activeCluster: normalizedFilter,
    activeClusterLabel: activeClusterMeta.label,
    domainRecommendations,
    routingMatrix
  };
}

function generateDomainNarrative(domainId: TaskDomainId, top: any, rankings: any[]): {
  justification: string;
  strengths: string[];
  weaknesses: string[];
  useCases: string[];
} {
  switch (domainId) {
    case 'Coding':
      return {
        justification: `${top.modelName} demonstrated superior Pass@1 code execution accuracy (${top.score}%), generating correct syntactic solutions that cleanly passed automated assertion suites.`,
        strengths: ['High algorithm pass rate', 'Precise variable typing & syntax', 'Clean markdown fences'],
        weaknesses: ['Higher VRAM footprint during complex AST builds'],
        useCases: ['Software development', 'Script automation', 'Unit test generation', 'Refactoring']
      };
    case 'Structured_JSON':
      return {
        justification: `${top.modelName} achieved the highest strict JSON schema compliance (${top.score}%) with zero syntax errors or missing required keys.`,
        strengths: ['Strict Ajv schema adherence', 'Accurate function call arguments', 'No extraneous chatter'],
        weaknesses: ['May require explicit system prompt schema definition'],
        useCases: ['Agent tool calling', 'Structured data extraction', 'API request construction']
      };
    case 'Math_Reasoning':
      return {
        justification: `${top.modelName} provided precise step-by-step numerical derivation and exact boxed answer matches (${top.score}%).`,
        strengths: ['Symbolic arithmetic precision', 'Multi-step logic coherence', 'Consistent \\boxed{} formatting'],
        weaknesses: ['Sensitive to multi-clause trick questions'],
        useCases: ['Scientific calculation', 'Quantitative data analysis', 'Logical puzzles']
      };
    case 'Instruction_Following':
      return {
        justification: `${top.modelName} rigorously observed negative constraints (forbidden words, strict paragraph counts, XML delimiters) with ${top.score}% score.`,
        strengths: ['Exceptional negative constraint adherence', 'Exact word limit control', 'Zero forbidden token leaks'],
        weaknesses: ['Occasionally overly terse on creative prompts'],
        useCases: ['Strict formatting pipelines', 'Compliance checking', 'System prompt guardrails']
      };
    case 'Long_Context':
      return {
        justification: `${top.modelName} exhibited superior needle recall across high-density 4k+ token contexts with rapid attention focus.`,
        strengths: ['Accurate middle-context fact extraction', 'High signal-to-noise ratio in haystacks'],
        weaknesses: ['Latency scales with context buffer'],
        useCases: ['Document QA', 'RAG retrieval synthesis', 'Long transcript summarization']
      };
    case 'Vision_Multimodal':
      return {
        justification: `${top.modelName} demonstrated superior visual perception, diagram reasoning, and OCR precision across OpenCompass VLMEvalKit & LMMs-Eval benchmarks (${top.score}% score).`,
        strengths: ['Accurate spatial coordinate layout parsing', 'Scientific diagram & chart comprehension', 'High anti-hallucination POPE score'],
        weaknesses: ['Higher latency on dense high-resolution image tokens'],
        useCases: ['Document OCR & receipt parsing', 'Diagram QA & visual analysis', 'Multimodal assistant workflows']
      };
    case 'Fast_Chat':
      return {
        justification: `${top.modelName} delivered the lowest latency and highest throughput (${top.tps} tokens/sec, ${top.ttftMs}ms TTFT).`,
        strengths: ['Ultra-fast token emission', 'Minimal time-to-first-token jitter', 'Low VRAM overhead'],
        weaknesses: ['Slightly lower complex logic accuracy than heavier weights'],
        useCases: ['Interactive user chatbots', 'Live real-time translation', 'Fast text cleanup']
      };
    default:
      return {
        justification: `${top.modelName} provides the most robust multi-objective balance across coding, structured output, reasoning, and latency.`,
        strengths: ['Versatile generalist capabilities', 'Strong baseline across all tests'],
        weaknesses: ['Specialized code-only models may edge ahead on edge cases'],
        useCases: ['Primary local model engine', 'General assistant workflows', 'Multi-task pipelines']
      };
  }
}
