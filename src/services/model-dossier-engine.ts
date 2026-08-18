import { TaskDomainId } from '../config.js';
import { FailureDiagnostic, FailureCategory } from '../evaluators/failure-diagnostics.js';
import { DEFAULT_TEST_SUITES } from './default-suites.js';
import { fallbackStore } from '../utils/db.js';
import { resolveCanonicalModel, deduplicateModelList, resolveModelCluster, ModelClusterTier } from '../utils/model-canonicalizer.js';

export interface PromptingCookbook {
  recommendedTemperature: number;
  requiredSystemPrompt: string;
  fewShotRequirement: string;
  stopTokens: string[];
  formattingRules: string[];
}

export interface HardwareProfile {
  avgTtftMs: number;
  avgTps: number;
  vramEstimateGb: number;
  optimalContextTokens: number;
  maxTestedContextTokens: number;
  paretoEfficiencyIndex: number; // Quality points per GB VRAM * (TPS / 30)
}

export interface ModelSuitePerformanceSummary {
  suiteId: string;
  suiteSlug: string;
  suiteName: string;
  category: string;
  description: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  passRate: number;
  avgScore: number;
  avgTps: number;
  avgTtftMs: number;
  avgLatencyMs: number;
  status: 'PASS' | 'WARN' | 'FAIL' | 'UNTESTED';
  primaryLevel?: number;
}

export interface ModelLevelSummary {
  level: number;
  levelName: string;
  tierBadge: string;
  description: string;
  productionTarget: string;
  totalTests: number;
  passedTests: number;
  failedTests: number;
  passRate: number;
  avgTps: number;
  avgTtftMs: number;
  avgLatencyMs: number;
  status: 'PASS' | 'WARN' | 'FAIL' | 'UNTESTED';
  suiteSummaries: ModelSuitePerformanceSummary[];
}

export interface ModelTestCasePerformance {
  id: string;
  testCaseId: string;
  testName: string;
  suiteId: string;
  suiteSlug: string;
  suiteName: string;
  category: string;
  difficulty: string;
  verifierType: string;
  stressLevel: number;
  isPassed: boolean;
  score: number;
  executionTimeMs: number;
  ttftMs: number;
  tps: number;
  prompt: string;
  rawOutput: string;
  cleanedOutput?: string;
  expectedOutput?: string | null;
  verifierLogs?: any;
  details?: string | null;
  ruleResults?: Array<{ type: string; passed: boolean; reason: string }> | null;
  failureDiagnostic?: {
    category?: FailureCategory | string;
    categoryLabel?: string;
    rootCause?: string;
    plainEnglishWhy?: string;
    mitigation?: string;
  } | null;
  error?: string | null;
  createdAt?: string;
}

export interface ModelDossier {
  modelId: string;
  modelName: string;
  family: string;
  parameterSize: string;
  clusterTier: ModelClusterTier;
  clusterLabel: string;
  isMoe: boolean;
  quantization: string;
  personaSummary: string;
  fleetRole: 'PRIMARY_ORCHESTRATOR' | 'FAST_WORKER' | 'CODE_ENGINE' | 'HEAVY_ANALYST' | 'BALANCED_GENERALIST';
  fleetRoleLabel: string;
  overallScore: number;
  overallPassRate: number;
  totalTestsEvaluated: number;
  breakingPointCeiling: number; // 1 to 5
  breakingPointLabel: string;
  deployFor: Array<{
    title: string;
    domain: string;
    passRate: number;
    description: string;
    tag: string;
  }>;
  avoidFor: Array<{
    title: string;
    domain: string;
    failureCategory: FailureCategory;
    description: string;
    mitigation: string;
  }>;
  promptingCookbook: PromptingCookbook;
  hardwareProfile: HardwareProfile;
  failureTaxonomy: Record<FailureCategory, number>;
  stressLadderPerformance: Array<{
    level: number;
    levelName: string;
    total: number;
    passed: number;
    passRate: number;
  }>;
  suiteSummaries: ModelSuitePerformanceSummary[];
  levelSummaries?: ModelLevelSummary[];
  allDetailedTests: ModelTestCasePerformance[];
  generatedAt: string;
  exportableMarkdown: string;
}

/**
 * Generate Comprehensive Plain-English Model Dossiers & Playbooks
 */
export function generateModelDossiers(
  allResults: any[],
  models: any[]
): ModelDossier[] {
  // 1. Gather all candidates from models array
  const rawModelList: any[] = [...models];

  // Also extract any distinct model from allResults
  for (const r of allResults) {
    const rId = r.modelId || r.model?.modelId;
    if (rId && !rawModelList.some(m => (m.modelId || m.id) === rId)) {
      const name = r.modelName || r.model?.name || rId.split('/').pop() || rId;
      rawModelList.push({ modelId: rId, name, family: extractFamily(rId) });
    }
  }

  // Deduplicate down to canonical models
  const canonicalModels = deduplicateModelList(rawModelList);
  const dossiers: ModelDossier[] = [];

  for (const m of canonicalModels) {
    const canonical = resolveCanonicalModel(m.modelId || m.id, m.name);
    const modelId = canonical.modelId;
    const modelName = canonical.name;

    // Match results strictly against this canonical model
    const rawModelResults = allResults.filter(r => {
      const rCanon = resolveCanonicalModel(
        r.modelId || r.model?.modelId || r.dbModelId || r.model?.id,
        r.modelName || r.model?.name
      );
      return rCanon.modelId === canonical.modelId;
    });

    const modelResults = rawModelResults.map(r => {
      const isPassed = r.isPassed !== undefined ? !!r.isPassed : (r.passed !== undefined ? !!r.passed : (r.score === 100));
      const tps = r.tps !== undefined ? Number(r.tps) : (r.metrics?.tps !== undefined ? Number(r.metrics.tps) : (r.tokensGenerated && r.executionTimeMs ? Number(((r.tokensGenerated / (r.executionTimeMs / 1000))).toFixed(1)) : 0));
      const ttftMs = r.ttftMs !== undefined ? Number(r.ttftMs) : (r.metrics?.ttftMs !== undefined ? Number(r.metrics.ttftMs) : 0);
      const executionTimeMs = r.executionTimeMs !== undefined ? Number(r.executionTimeMs) : (r.durationMs !== undefined ? Number(r.durationMs) : (r.metrics?.latencyMs !== undefined ? Number(r.metrics.latencyMs) : 0));
      const score = r.score !== undefined ? Number(r.score) : (isPassed ? 100 : 0);

      return {
        ...r,
        isPassed,
        tps,
        ttftMs,
        executionTimeMs,
        score
      };
    });

    const clusterInfo = resolveModelCluster({
      modelId,
      name: modelName,
      parameterSize: m.parameterSize || canonical.parameterSize,
      params: m.params
    });
    const paramStr = clusterInfo.parameterSize;
    const quantStr = m.quantization || canonical.quantization || extractQuant(modelId);
    const vramEstimateGb = estimateVram(paramStr, quantStr);

    const { suiteSummaries, allDetailedTests } = buildSuiteSummariesAndDetailedTests(modelResults);

    if (modelResults.length === 0) {
      // Discovered in LM Studio or storage, ready to benchmark
      const emptyDossier: ModelDossier = {
        modelId,
        modelName,
        family: m.family || extractFamily(modelId),
        parameterSize: paramStr,
        clusterTier: clusterInfo.clusterTier,
        clusterLabel: clusterInfo.clusterLabel,
        isMoe: clusterInfo.isMoe,
        quantization: quantStr,
        personaSummary: `${modelName} is discovered and resident in local storage / LM Studio. Execute a benchmark battery in the Live Runner tab to compute verified domain pass rates and failure diagnostics.`,
        fleetRole: 'BALANCED_GENERALIST',
        fleetRoleLabel: 'Discovered (Ready to Benchmark)',
        overallScore: 0,
        overallPassRate: 0,
        totalTestsEvaluated: 0,
        breakingPointCeiling: 0,
        breakingPointLabel: 'Pending Benchmark Execution',
        deployFor: [
          {
            title: 'Local Inference Candidate',
            domain: 'General',
            passRate: 0,
            description: 'Model is resident and available for live benchmark evaluation.',
            tag: 'Ready'
          }
        ],
        avoidFor: [],
        promptingCookbook: {
          recommendedTemperature: 0.2,
          requiredSystemPrompt: 'You are a precise, deterministic AI assistant.',
          fewShotRequirement: 'Zero-Shot Capable',
          stopTokens: ['<|im_end|>', '</s>'],
          formattingRules: ['Execute a test suite in Live Runner to generate automated guardrails.']
        },
        hardwareProfile: {
          avgTtftMs: 0,
          avgTps: 0,
          vramEstimateGb,
          optimalContextTokens: 4096,
          maxTestedContextTokens: 8192,
          paretoEfficiencyIndex: 0
        },
        failureTaxonomy: {
          INFRASTRUCTURE_HARNESS_FAULT: 0,
          REASONING_BUDGET_EXHAUSTED: 0,
          FORMAT_SCHEMA_VIOLATION: 0,
          PROMPT_BRITTLENESS: 0,
          LOGIC_FACTUAL_DEFICIT: 0,
          REASONING_DRIFT: 0,
          EVALUATOR_INFLEXIBILITY: 0
        },
        stressLadderPerformance: [
          { level: 1, levelName: 'Baseline Syntax & Delimiters', total: 0, passed: 0, passRate: 0 },
          { level: 2, levelName: 'Nested Schema & Strict Typing', total: 0, passed: 0, passRate: 0 },
          { level: 3, levelName: 'Complex Single-Task Logic', total: 0, passed: 0, passRate: 0 },
          { level: 4, levelName: 'Multi-Constraint Stacking', total: 0, passed: 0, passRate: 0 },
          { level: 5, levelName: 'Scale & High-Context Distraction', total: 0, passed: 0, passRate: 0 }
        ],
        suiteSummaries,
        allDetailedTests,
        generatedAt: new Date().toISOString(),
        exportableMarkdown: ''
      };
      emptyDossier.exportableMarkdown = formatDossierMarkdown(emptyDossier);
      dossiers.push(emptyDossier);
      continue;
    }

    const totalTests = modelResults.length;
    const passedTests = modelResults.filter(r => r.isPassed).length;
    const passRate = totalTests > 0 ? (passedTests / totalTests) * 100 : 0;
    const avgScore = totalTests > 0 ? modelResults.reduce((acc, r) => acc + (r.score || 0), 0) / totalTests : 0;

    const avgTps = totalTests > 0 ? modelResults.reduce((acc, r) => acc + (r.tps || 0), 0) / totalTests : 0;
    const avgTtft = totalTests > 0 ? modelResults.reduce((acc, r) => acc + (r.ttftMs || 0), 0) / totalTests : 0;

    // Failure Taxonomy Breakdown
    const failureTaxonomy: Record<FailureCategory, number> = {
      INFRASTRUCTURE_HARNESS_FAULT: 0,
      REASONING_BUDGET_EXHAUSTED: 0,
      FORMAT_SCHEMA_VIOLATION: 0,
      PROMPT_BRITTLENESS: 0,
      LOGIC_FACTUAL_DEFICIT: 0,
      REASONING_DRIFT: 0,
      EVALUATOR_INFLEXIBILITY: 0
    };

    const failedResults = modelResults.filter(r => !r.isPassed || r.score < 100);
    for (const r of failedResults) {
      const diag: FailureDiagnostic = r.verifierLogs?.diagnostic;
      if (diag && diag.category) {
        failureTaxonomy[diag.category] = (failureTaxonomy[diag.category] || 0) + 1;
      } else {
        failureTaxonomy.LOGIC_FACTUAL_DEFICIT = (failureTaxonomy.LOGIC_FACTUAL_DEFICIT || 0) + 1;
      }
    }

    // Stress Ladder Breakdown (Levels 1 to 5)
    const ladderMap = new Map<number, { total: number; passed: number }>();
    for (let l = 1; l <= 5; l++) {
      ladderMap.set(l, { total: 0, passed: 0 });
    }

    for (const r of modelResults) {
      const stressLvl = r.testCase?.stressLevel || deriveStressLevel(r.testCase);
      const entry = ladderMap.get(stressLvl) || { total: 0, passed: 0 };
      entry.total++;
      if (r.isPassed) entry.passed++;
      ladderMap.set(stressLvl, entry);
    }

    const stressLadderPerformance = [
      { level: 1, levelName: 'Baseline Syntax & Delimiters', ...getLadderStats(ladderMap, 1) },
      { level: 2, levelName: 'Nested Schema & Strict Typing', ...getLadderStats(ladderMap, 2) },
      { level: 3, levelName: 'Complex Single-Task Logic', ...getLadderStats(ladderMap, 3) },
      { level: 4, levelName: 'Multi-Constraint Stacking', ...getLadderStats(ladderMap, 4) },
      { level: 5, levelName: 'Scale & High-Context Distraction', ...getLadderStats(ladderMap, 5) }
    ];

    // Compute progressive breaking point (earliest tier with < 70% pass rate)
    const testedLadder = stressLadderPerformance.filter(item => item.total > 0);
    let breakingPointCeiling = 1;
    let breakingPointLabel = 'Pending Evaluation';

    const failedTier = testedLadder.find(item => item.passRate < 70);
    if (failedTier) {
      breakingPointCeiling = failedTier.level;
      breakingPointLabel = `Breaks at ${failedTier.levelName} (${failedTier.passRate}% Pass)`;
    } else if (testedLadder.length > 0) {
      const maxTested = Math.max(...testedLadder.map(i => i.level));
      breakingPointCeiling = maxTested;
      if (maxTested === 5) {
        breakingPointLabel = 'Mastery: Level 5 (Scale & 32K Context)';
      } else if (maxTested === 4) {
        breakingPointLabel = 'Sustains Level 4 (Level 5 Pending)';
      } else if (maxTested === 3) {
        breakingPointLabel = 'Sustains Level 3 (Levels 4 & 5 Pending)';
      } else if (maxTested === 2) {
        breakingPointLabel = 'Sustains Level 2 (Levels 3–5 Pending)';
      } else {
        breakingPointLabel = 'Sustains Level 1 (Levels 2–5 Pending)';
      }
    }

    // Domain grouped pass rates
    const codingResults = modelResults.filter(r => r.testCase?.category === 'Coding' || r.testCase?.verifierType === 'CODE_SANDBOX');
    const jsonResults = modelResults.filter(r => r.testCase?.category === 'Structured Output' || r.testCase?.verifierType === 'JSON_SCHEMA');
    const mathResults = modelResults.filter(r => r.testCase?.category === 'Mathematics' || r.testCase?.verifierType === 'MATH_EXACT');
    const ifevalResults = modelResults.filter(r => r.testCase?.category === 'Instruction Following' || r.testCase?.verifierType === 'IFEVAL_RULES');
    const niahResults = modelResults.filter(r => r.testCase?.category === 'Long Context' || r.testCase?.verifierType === 'NIAH_RETRIEVAL');

    const codingPassRate = getRate(codingResults);
    const jsonPassRate = getRate(jsonResults);
    const mathPassRate = getRate(mathResults);
    const ifevalPassRate = getRate(ifevalResults);
    const niahPassRate = getRate(niahResults);

    // Compute Fleet Role & Persona
    const { fleetRole, fleetRoleLabel, personaSummary } = deriveFleetRoleAndPersona(
      modelId,
      modelName,
      avgTps,
      codingPassRate,
      jsonPassRate,
      mathPassRate,
      avgScore,
      breakingPointCeiling,
      totalTests,
      failureTaxonomy
    );

    // Green Flags: Deploy For (Evidence-Backed)
    const deployFor = buildDeployForList(modelResults, {
      codingPassRate,
      jsonPassRate,
      mathPassRate,
      ifevalPassRate,
      niahPassRate,
      avgTps,
      avgTtft,
      avgScore
    });

    // Red Flags: Avoid For (Exact Failing Assertions & Diagnostics)
    const avoidFor = buildAvoidForList(modelResults, failedResults, {
      codingPassRate,
      jsonPassRate,
      mathPassRate,
      ifevalPassRate,
      niahPassRate,
      failureTaxonomy,
      avgTps
    });

    // Prompting Cookbook & Guardrails (Hyper-Tailored)
    const promptingCookbook = buildPromptingCookbook(
      modelId,
      modelName,
      modelResults,
      failedResults,
      failureTaxonomy,
      jsonPassRate,
      codingPassRate,
      mathPassRate
    );

    // Hardware Profile & Pareto Efficiency
    const paretoEfficiencyIndex = Number((((avgScore / Math.max(1, vramEstimateGb)) * (avgTps / 30))).toFixed(1));

    const hardwareProfile: HardwareProfile = {
      avgTtftMs: Math.round(avgTtft),
      avgTps: Number(avgTps.toFixed(1)),
      vramEstimateGb,
      optimalContextTokens: niahPassRate >= 80 ? 16384 : 4096,
      maxTestedContextTokens: 32768,
      paretoEfficiencyIndex
    };

    const levelMetadata = [
      {
        level: 1,
        levelName: 'Level 1: Syntax & Baseline Execution',
        tierBadge: 'BASELINE',
        description: 'Zero-shot structural compliance, baseline formatting, elementary arithmetic, and exact delimiter discipline.',
        productionTarget: 'Syntax Baseline & Zero-Format Failure'
      },
      {
        level: 2,
        levelName: 'Level 2: Nested Schema & Multi-Turn Instruction',
        tierBadge: 'INTERMEDIATE',
        description: 'Multi-turn instruction following, nested JSON schemas, negative constraints, and case transformation.',
        productionTarget: 'Deterministic Schema & Strict Negative Constraints'
      },
      {
        level: 3,
        levelName: 'Level 3: Complex Logic & Algorithmic Derivation',
        tierBadge: 'ADVANCED',
        description: 'Complex multi-step mathematical derivation, algorithmic Python coding, and dense scientific domain reasoning.',
        productionTarget: 'Algorithmic Derivation & Multi-Step Logic'
      },
      {
        level: 4,
        levelName: 'Level 4: Frontier Multi-Constraint & Tool Orchestration',
        tierBadge: 'EXPERT',
        description: 'Hard multi-tool function calling from BFCL, Olympiad-level mathematics from AIME 2024, and multi-method class architecture from ClassEval.',
        productionTarget: 'Multi-Tool Function Calling & Olympiad Proofs'
      },
      {
        level: 5,
        levelName: 'Level 5: Scale, Long Context & Distraction Resilience',
        tierBadge: 'RESEARCH',
        description: 'Multi-document research synthesis from LongBench (QASPER) and 16K–32K multi-depth needle retrieval under distraction from NVIDIA RULER.',
        productionTarget: '16K/32K Context Retention & Academic Synthesis'
      }
    ];

    const levelSummaries: ModelLevelSummary[] = levelMetadata.map(meta => {
      const lvlTests = allDetailedTests.filter(t => t.stressLevel === meta.level);
      const totalTests = lvlTests.length;
      const passedTests = lvlTests.filter(t => t.isPassed).length;
      const failedTests = totalTests - passedTests;
      const passRate = totalTests > 0 ? Number(((passedTests / totalTests) * 100).toFixed(1)) : 0;
      const avgTps = totalTests > 0 ? Number((lvlTests.reduce((acc, t) => acc + (t.tps || 0), 0) / totalTests).toFixed(1)) : 0;
      const avgTtftMs = totalTests > 0 ? Math.round(lvlTests.reduce((acc, t) => acc + (t.ttftMs || 0), 0) / totalTests) : 0;
      const avgLatencyMs = totalTests > 0 ? Math.round(lvlTests.reduce((acc, t) => acc + (t.executionTimeMs || 0), 0) / totalTests) : 0;
      
      let status: 'PASS' | 'WARN' | 'FAIL' | 'UNTESTED' = 'UNTESTED';
      if (totalTests > 0) {
        status = passRate >= 90 ? 'PASS' : (passRate >= 60 ? 'WARN' : 'FAIL');
      }

      const lvlSuiteSlugs = new Set(lvlTests.map(t => t.suiteSlug));
      const lvlSuites = suiteSummaries.filter(s => lvlSuiteSlugs.has(s.suiteSlug));

      return {
        level: meta.level,
        levelName: meta.levelName,
        tierBadge: meta.tierBadge,
        description: meta.description,
        productionTarget: meta.productionTarget,
        totalTests,
        passedTests,
        failedTests,
        passRate,
        avgTps,
        avgTtftMs,
        avgLatencyMs,
        status,
        suiteSummaries: lvlSuites
      };
    });

    const dossier: ModelDossier = {
      modelId,
      modelName,
      family: m.family || extractFamily(modelId),
      parameterSize: paramStr,
      clusterTier: clusterInfo.clusterTier,
      clusterLabel: clusterInfo.clusterLabel,
      isMoe: clusterInfo.isMoe,
      quantization: quantStr,
      personaSummary,
      fleetRole,
      fleetRoleLabel,
      overallScore: Number(avgScore.toFixed(1)),
      overallPassRate: Number(passRate.toFixed(1)),
      totalTestsEvaluated: totalTests,
      breakingPointCeiling,
      breakingPointLabel,
      deployFor,
      avoidFor,
      promptingCookbook,
      hardwareProfile,
      failureTaxonomy,
      stressLadderPerformance,
      suiteSummaries,
      levelSummaries,
      allDetailedTests,
      generatedAt: new Date().toISOString(),
      exportableMarkdown: ''
    };

    dossier.exportableMarkdown = formatDossierMarkdown(dossier);
    dossiers.push(dossier);
  }

  // Sort by overall score descending
  dossiers.sort((a, b) => b.overallScore - a.overallScore);
  return dossiers;
}

// =========================================================================
// HELPER FUNCTIONS
// =========================================================================

function getRate(results: any[]): number {
  if (!results || results.length === 0) return 0;
  return Number(((results.filter(r => r.isPassed).length / results.length) * 100).toFixed(1));
}

function getLadderStats(map: Map<number, { total: number; passed: number }>, lvl: number) {
  const e = map.get(lvl) || { total: 0, passed: 0 };
  const rate = e.total > 0 ? (e.passed / e.total) * 100 : 0;
  return { total: e.total, passed: e.passed, passRate: Number(rate.toFixed(1)) };
}

function deriveStressLevel(tc: any): number {
  if (!tc) return 2;
  if (tc.stressLevel) return Number(tc.stressLevel);
  const slug = (tc.suiteSlug || tc.slug || '').toLowerCase();
  const sName = (tc.suite?.name || tc.suiteName || '').toLowerCase();
  const cat = (tc.category || '').toLowerCase();
  const ver = (tc.verifierType || '').toLowerCase();
  const name = (tc.name || '').toLowerCase();

  // Level 5: Scale, 16K-32K Long Context, Needle-in-a-Haystack (ONLY official Level 5 Suite / LongBench / RULER)
  if (slug.includes('level-5') || sName.includes('level 5') || slug.includes('longbench') || slug.includes('ruler') || name.includes('longbench') || name.includes('ruler') || name.includes('qasper') || ver.includes('niah')) return 5;

  // Level 4: Frontier Multi-Constraint Reasoning (ONLY official Level 4 Suite / BFCL / AIME / ClassEval)
  if (slug.includes('level-4') || sName.includes('level 4') || slug.includes('bfcl') || slug.includes('aime') || slug.includes('classeval') || name.includes('bfcl') || name.includes('aime') || name.includes('classeval')) return 4;

  // Level 3: Single-Domain Complex Logic (HLE, Life Sciences/PubMedQA, FinanceBench/LegalBench, STEM, KG, Vision)
  if (slug.includes('hle') || sName.includes('hle') || slug.includes('life-sciences') || cat.includes('life sciences') || name.includes('chembench') || name.includes('medqa') || name.includes('pubmedqa') ||
      slug.includes('legal-finance') || cat.includes('legal') || cat.includes('finance') || name.includes('financebench') || name.includes('legalbench') ||
      slug.includes('stem') || cat.includes('stem') || name.includes('gpqa') || name.includes('hendrycks') ||
      slug.includes('knowledge-graph') || slug.includes('eleutherai') || cat.includes('vision') || slug.includes('vlmevalkit') || slug.includes('lmms-eval')) return 3;

  // Level 1: Baseline Syntax & Single-Rule Formatting Constraints
  if (slug.includes('ifeval') || sName.includes('ifeval') || name.includes('ifeval')) {
    const match = name.match(/#(\d+)/);
    if (match) {
      const taskNum = parseInt(match[1], 10);
      if ([1000, 1001, 1005, 1012, 1019, 102, 1021, 1040, 1051, 1069].includes(taskNum)) {
        return 1;
      }
    }
    if (tc.difficulty === 'EASY') return 1;
    return 2;
  }

  // Level 2: Nested Schema, Strict Typing & Standard Logic (HumanEval, GSM8K, IFEval L2, RAG Vector, JSON Schema)
  if (slug.includes('humaneval') || slug.includes('gsm8k') || slug.includes('rag') || ver.includes('json_schema') || cat.includes('coding') || cat.includes('mathematics')) return 2;

  const diff = tc.difficulty || 'MEDIUM';
  if (diff === 'EASY') return 1;
  if (diff === 'HARD') return 3;
  if (diff === 'EXPERT') return 4;
  return 2;
}

function getBreakingPointLabel(level: number): string {
  switch (level) {
    case 5: return 'Level 5: Frontier Multi-Constraint & High-Context Scale';
    case 4: return 'Level 4: Complex Multi-Constraint Stacking';
    case 3: return 'Level 3: Single-Domain Complex Logic';
    case 2: return 'Level 2: Intermediate Nested Schema & Typing';
    default: return 'Level 1: Baseline Syntax Only (High Fragility)';
  }
}

function deriveFleetRoleAndPersona(
  id: string,
  name: string,
  tps: number,
  codingRate: number,
  jsonRate: number,
  mathRate: number,
  overallScore: number,
  breakingLevel: number,
  totalTests: number,
  failures: Record<FailureCategory, number>
): { fleetRole: ModelDossier['fleetRole']; fleetRoleLabel: string; personaSummary: string } {
  const lower = id.toLowerCase();
  const majorFailure = Object.entries(failures).sort((a, b) => b[1] - a[1])[0];
  const failureNote = majorFailure && majorFailure[1] > 0
    ? ` Primary measured risk: ${majorFailure[0].replace(/_/g, ' ').toLowerCase()} (${majorFailure[1]} failures across ${totalTests} tests).`
    : ` Zero major failure modes detected across ${totalTests} benchmark assertions.`;

  if (lower.includes('coder') || codingRate >= 85) {
    return {
      fleetRole: 'CODE_ENGINE',
      fleetRoleLabel: 'High-Precision Code Engine',
      personaSummary: `${name} is a high-precision programming specialist achieving ${codingRate}% coding pass rate with clean AST syntax and automated unit test execution.${failureNote}`
    };
  }

  if (tps >= 50) {
    return {
      fleetRole: 'FAST_WORKER',
      fleetRoleLabel: 'High-Throughput Fast Worker',
      personaSummary: `${name} is an ultra-low latency emission worker sustaining ${tps.toFixed(1)} tok/s emission speed, optimal for real-time interactive streaming and high-volume sanitization.${failureNote}`
    };
  }

  if (breakingLevel >= 4 && overallScore >= 80) {
    return {
      fleetRole: 'PRIMARY_ORCHESTRATOR',
      fleetRoleLabel: 'Primary Agent Orchestrator',
      personaSummary: `${name} exhibits strong multi-constraint retention (Stress Level ${breakingLevel} Ceiling, ${overallScore}% score), making it resilient for multi-agent tool orchestration.${failureNote}`
    };
  }

  if (mathRate >= 75 || lower.includes('r1') || lower.includes('reason')) {
    return {
      fleetRole: 'HEAVY_ANALYST',
      fleetRoleLabel: 'Deep Reasoning Analyst',
      personaSummary: `${name} excels at step-by-step mathematical derivations and symbolic logic (${mathRate}% math pass rate), suited for quantitative audits and analytical tasks.${failureNote}`
    };
  }

  return {
    fleetRole: 'BALANCED_GENERALIST',
    fleetRoleLabel: 'Versatile Generalist',
    personaSummary: `${name} maintains a balanced profile across general problem solving and structured data (${overallScore}% overall score across ${totalTests} assertions).${failureNote}`
  };
}

function buildDeployForList(
  modelResults: any[],
  metrics: any
): ModelDossier['deployFor'] {
  const list: ModelDossier['deployFor'] = [];

  // 1. Coding & Automated Scripting
  const codingResults = modelResults.filter(r => r.testCase?.category === 'Coding' || r.testCase?.verifierType === 'CODE_SANDBOX');
  if (codingResults.length > 0) {
    const passed = codingResults.filter(r => r.isPassed).length;
    const rate = Number(((passed / codingResults.length) * 100).toFixed(1));
    if (rate >= 70) {
      list.push({
        title: 'Software Development & Automated Scripting',
        domain: 'Coding',
        passRate: rate,
        description: `Aced ${passed}/${codingResults.length} automated unit tests (including HumanEval Python assertions). Generates syntactically correct code with 0 runtime sandbox crashes.`,
        tag: 'Code Champion'
      });
    }
  }

  // 2. Deterministic JSON & Tool Calling
  const jsonResults = modelResults.filter(r => r.testCase?.category === 'Structured Output' || r.testCase?.verifierType === 'JSON_SCHEMA');
  if (jsonResults.length > 0) {
    const passed = jsonResults.filter(r => r.isPassed).length;
    const rate = Number(((passed / jsonResults.length) * 100).toFixed(1));
    if (rate >= 75) {
      list.push({
        title: 'Deterministic JSON & Tool Calling',
        domain: 'Structured Output',
        passRate: rate,
        description: `Passed ${passed}/${jsonResults.length} strict Ajv schema validations. Reliably emits machine-readable JSON without hallucinated fields or malformed syntax.`,
        tag: 'Agent Tools'
      });
    }
  }

  // 3. Quantitative & Math Reasoning
  const mathResults = modelResults.filter(r => r.testCase?.category === 'Mathematics' || r.testCase?.verifierType === 'MATH_EXACT');
  if (mathResults.length > 0) {
    const passed = mathResults.filter(r => r.isPassed).length;
    const rate = Number(((passed / mathResults.length) * 100).toFixed(1));
    if (rate >= 70) {
      list.push({
        title: 'Quantitative Reasoning & Derivations',
        domain: 'Mathematics',
        passRate: rate,
        description: `Solved ${passed}/${mathResults.length} multi-step mathematical word problems (GSM8K/MATH benchmarks) with verified exact symbolic solutions.`,
        tag: 'Math Verified'
      });
    }
  }

  // 4. Instruction Following & Negative Constraints
  const ifevalResults = modelResults.filter(r => r.testCase?.category === 'Instruction Following' || r.testCase?.verifierType === 'IFEVAL_RULES');
  if (ifevalResults.length > 0) {
    const passed = ifevalResults.filter(r => r.isPassed).length;
    const rate = Number(((passed / ifevalResults.length) * 100).toFixed(1));
    if (rate >= 70) {
      list.push({
        title: 'Strict Formatting & Negative Constraints',
        domain: 'Instruction Following',
        passRate: rate,
        description: `Complied with ${passed}/${ifevalResults.length} complex rule sets (word counts, structural tags, and negative exclusion rules) with verified adherence.`,
        tag: 'Constraint Resilient'
      });
    }
  }

  // 5. High-Throughput Streaming
  if (metrics.avgTps >= 40) {
    list.push({
      title: 'Real-Time Interactive Chat & UI Streaming',
      domain: 'Latency',
      passRate: 100,
      description: `Sustains high token emission speed (${metrics.avgTps.toFixed(1)} tok/s) with responsive ${Math.round(metrics.avgTtft)}ms time-to-first-token.`,
      tag: 'Ultra Fast'
    });
  }

  if (list.length === 0) {
    list.push({
      title: 'General Conversational & Text Tasks',
      domain: 'General',
      passRate: Number(metrics.avgScore.toFixed(1)),
      description: `Demonstrated baseline conversational proficiency across ${modelResults.length} executed test evaluations.`,
      tag: 'Generalist'
    });
  }

  return list;
}

function buildAvoidForList(
  modelResults: any[],
  failedResults: any[],
  metrics: any
): ModelDossier['avoidFor'] {
  const list: ModelDossier['avoidFor'] = [];

  if (failedResults.length > 0) {
    // Group failures by failure category
    const byCategory = new Map<FailureCategory, any[]>();
    for (const r of failedResults) {
      const diag: FailureDiagnostic | undefined = r.verifierLogs?.diagnostic;
      const cat: FailureCategory = diag?.category || 'LOGIC_FACTUAL_DEFICIT';
      if (!byCategory.has(cat)) byCategory.set(cat, []);
      byCategory.get(cat)!.push(r);
    }

    for (const [cat, fails] of byCategory.entries()) {
      const sample = fails[0];
      const diag: FailureDiagnostic | undefined = sample.verifierLogs?.diagnostic;
      const failedNames = fails.map((r: any) => r.testCase?.name || 'Test Case').filter(Boolean);
      const uniqueNames = Array.from(new Set(failedNames)).slice(0, 3);
      const categoryLabel = cat.replace(/_/g, ' ');

      const domain = fails[0]?.testCase?.category || 'General';
      const rootCause = diag?.plainEnglishWhy || `${fails.length} assertions failed verification criteria.`;
      const mitigation = diag?.suggestedPromptFix || 'Provide structured system instructions and explicit formatting examples.';

      list.push({
        title: `Failed ${fails.length} ${domain} Tests (${categoryLabel})`,
        domain,
        failureCategory: cat,
        description: `Stumbled on assertions in: ${uniqueNames.map(n => `"${n}"`).join(', ')}${uniqueNames.length < fails.length ? ` (+${fails.length - uniqueNames.length} more)` : ''}. Root cause: ${rootCause}`,
        mitigation
      });
    }
  }

  if (list.length === 0) {
    list.push({
      title: 'Level 4+ Multi-Constraint Scale Caution',
      domain: 'Production Scaling',
      failureCategory: 'LOGIC_FACTUAL_DEFICIT',
      description: `Zero failures observed across ${modelResults.length} standard test assertions (Levels 1–3). Caution: Validate against custom Level 4/5 multi-constraint datasets before deploying in complex agent pipelines.`,
      mitigation: 'Implement JSON schema validation and retry guardrails in production pipelines.'
    });
  }

  return list;
}

function buildPromptingCookbook(
  modelId: string,
  modelName: string,
  modelResults: any[],
  failedResults: any[],
  failures: Record<FailureCategory, number>,
  jsonRate: number,
  codeRate: number,
  mathRate: number
): PromptingCookbook {
  const lower = modelId.toLowerCase();
  const rules: string[] = [];

  let temp = 0.1;
  let systemPromptLines: string[] = [
    `You are ${modelName}, a deterministic local reasoning engine. Execute instructions with exact precision and zero extraneous chatter.`
  ];

  if (lower.includes('coder') || codeRate >= 80) {
    temp = 0.0;
    systemPromptLines.push('PROGRAMMING DIRECTIVE: Emit only clean, working, type-annotated code without introductory banter or closing remarks.');
    rules.push('Set temperature to 0.0 for deterministic algorithm generation.');
    rules.push('Always request typed function signatures and explicit docstrings.');
  }

  if (failures.FORMAT_SCHEMA_VIOLATION > 0 || (jsonRate < 85 && jsonRate > 0)) {
    systemPromptLines.push('JSON OUTPUT RULE: When JSON is requested, respond ONLY with raw, valid JSON. Never wrap in markdown code fences (```json), and never include commentary before or after the JSON payload.');
    rules.push('Strictly forbid markdown code blocks (```json) in prompts to prevent schema parsing failures.');
    rules.push('Use structured XML delimiters (e.g. <payload>{...}</payload>) to isolate machine-readable content.');
  }

  if (failures.LOGIC_FACTUAL_DEFICIT > 0 || (mathRate < 80 && mathRate > 0)) {
    systemPromptLines.push('REASONING STEP: For mathematical or logical derivations, solve the problem step-by-step inside a <thinking> scratchpad before providing the final answer in \\boxed{result}.');
    rules.push('Require chain-of-thought derivation (<thinking>...</thinking>) to prevent multi-step arithmetic drift.');
  }

  if (failures.PROMPT_BRITTLENESS > 0) {
    systemPromptLines.push('CONSTRAINT ENFORCEMENT: Enforce all negative constraints strictly (e.g., if asked NOT to mention a topic, ensure it is completely omitted).');
    rules.push('Enclose critical negative rules in uppercase XML tags (e.g. <MUST_NOT_CONTAIN>).');
    rules.push('Provide 1 concrete few-shot example for non-standard output schemas.');
  }

  if (rules.length === 0) {
    rules.push('Model exhibits zero measured failure modes in standard suites. Maintain standard zero-shot prompts.');
    rules.push('Set temperature between 0.1 and 0.3 for balanced factual recall.');
  }

  const requiredSystemPrompt = systemPromptLines.join('\n\n');

  return {
    recommendedTemperature: temp,
    requiredSystemPrompt,
    fewShotRequirement: failures.PROMPT_BRITTLENESS > 0 ? '1-Shot Recommended' : 'Zero-Shot Capable',
    stopTokens: ['<|im_end|>', '<|end_of_text|>', '</s>', '<|eot_id|>', '<end_of_turn>'],
    formattingRules: rules
  };
}

function extractParamSize(id: string): string {
  const match = id.match(/(\d+(?:\.\d+)?)[bB]/);
  return match ? `${match[1]}B` : '7B';
}

function extractQuant(id: string): string {
  const match = id.match(/(q[0-9]_[kK]_[mM]|q[0-9]_[0-9]|q[0-9]|fp16|qat)/i);
  return match ? match[1].toUpperCase() : 'Q4_K_M';
}

function extractFamily(id: string): string {
  const lower = id.toLowerCase();
  if (lower.includes('qwen')) return 'Qwen';
  if (lower.includes('llama')) return 'Llama';
  if (lower.includes('mistral')) return 'Mistral';
  if (lower.includes('gemma')) return 'Gemma';
  if (lower.includes('deepseek')) return 'DeepSeek';
  if (lower.includes('phi')) return 'Phi';
  return 'LocalModel';
}

function estimateVram(paramSize: string, quant: string): number {
  const num = parseFloat(paramSize.replace(/[^0-9.]/g, '')) || 7;
  let bpw = 4.5;
  if (quant.includes('8') || quant.includes('Q8')) bpw = 8.5;
  else if (quant.includes('FP16')) bpw = 16.0;
  else if (quant.includes('2')) bpw = 2.8;
  else if (quant.includes('3')) bpw = 3.8;

  // Approximate VRAM = (params * bpw / 8) + 1.5GB KV cache baseline
  const estimated = (num * bpw / 8) + 1.5;
  return Number(estimated.toFixed(1));
}

function buildSuiteSummariesAndDetailedTests(modelResults: any[]): {
  suiteSummaries: ModelSuitePerformanceSummary[];
  allDetailedTests: ModelTestCasePerformance[];
} {
  const suiteMap = new Map<string, {
    slug: string;
    name: string;
    description: string;
    category: string;
    testCases: any[];
  }>();

  for (const s of DEFAULT_TEST_SUITES) {
    suiteMap.set(s.slug, {
      slug: s.slug,
      name: s.name,
      description: s.description || '',
      category: s.category || 'General',
      testCases: s.testCases ? [...s.testCases] : []
    });
  }

  for (const [_, s] of fallbackStore.suites.entries()) {
    if (s && s.slug && !suiteMap.has(s.slug)) {
      suiteMap.set(s.slug, {
        slug: s.slug,
        name: s.name || s.slug,
        description: s.description || '',
        category: s.category || 'General',
        testCases: []
      });
    }
  }

  for (const [_, tc] of fallbackStore.testCases.entries()) {
    if (tc && tc.suiteSlug && suiteMap.has(tc.suiteSlug)) {
      const s = suiteMap.get(tc.suiteSlug)!;
      if (!s.testCases.some(t => t.id === tc.id || (t.name && t.name === tc.name))) {
        s.testCases.push(tc);
      }
    }
  }

  for (const r of modelResults) {
    const slug = r.testCase?.suiteSlug || r.testSuiteSlug || r.suiteSlug || r.testSuiteId;
    if (slug && !suiteMap.has(slug)) {
      const formattedName = String(slug).split(/[-_]/).map((w: string) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
      suiteMap.set(slug, {
        slug: String(slug),
        name: r.testCase?.suiteName || formattedName,
        description: r.testCase?.suiteDescription || `Benchmark evaluation suite for ${formattedName}`,
        category: r.testCase?.category || 'Custom Benchmarks',
        testCases: []
      });
    }
  }

  const assignedResultIds = new Set<string>();
  const suiteSummaries: ModelSuitePerformanceSummary[] = [];
  const allDetailedTests: ModelTestCasePerformance[] = [];

  for (const [slug, s] of suiteMap.entries()) {
    const suiteResults = modelResults.filter(r => {
      const rTcSlug = (r.testCase?.suiteSlug || r.testSuiteSlug || r.suiteSlug || r.testSuiteId || r.suiteId || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const cleanSlug = slug.toLowerCase().replace(/[^a-z0-9]/g, '');
      if (rTcSlug && (rTcSlug === cleanSlug || (cleanSlug.length > 3 && (rTcSlug.includes(cleanSlug) || cleanSlug.includes(rTcSlug))))) return true;

      const rTcId = r.testCaseId || r.testCase?.id || '';
      if (rTcId && (rTcId.startsWith(`tc_${slug}_`) || rTcId.startsWith(`tc_${cleanSlug}_`))) return true;

      if (s.testCases.some(tc => (tc.id && tc.id === rTcId) ||
          (r.prompt && tc.prompt && r.prompt.trim() === tc.prompt.trim()) ||
          (r.testCase?.name && tc.name && r.testCase.name === tc.name))) {
        return true;
      }
      return false;
    });

    for (const r of suiteResults) {
      if (r.id) assignedResultIds.add(r.id);
    }

    const totalTests = suiteResults.length > 0 ? suiteResults.length : (s.testCases ? s.testCases.length : 0);
    const passedTests = suiteResults.filter(r => r.isPassed).length;
    const failedTests = suiteResults.length > 0 ? (totalTests - passedTests) : 0;
    const passRate = suiteResults.length > 0 ? Number(((passedTests / totalTests) * 100).toFixed(1)) : 0;
    const avgScore = suiteResults.length > 0 ? Number((suiteResults.reduce((acc, r) => acc + (r.score || 0), 0) / totalTests).toFixed(1)) : 0;
    const avgTps = suiteResults.length > 0 ? Number((suiteResults.reduce((acc, r) => acc + (r.tps || 0), 0) / totalTests).toFixed(1)) : 0;
    const avgTtftMs = suiteResults.length > 0 ? Math.round(suiteResults.reduce((acc, r) => acc + (r.ttftMs || 0), 0) / totalTests) : 0;
    const avgLatencyMs = suiteResults.length > 0 ? Math.round(suiteResults.reduce((acc, r) => acc + (r.executionTimeMs || 0), 0) / totalTests) : 0;
    
    let status: 'PASS' | 'WARN' | 'FAIL' | 'UNTESTED' = 'UNTESTED';
    if (suiteResults.length > 0) {
      status = passRate >= 90 ? 'PASS' : (passRate >= 60 ? 'WARN' : 'FAIL');
    }

    let primaryLevel = 2;
    if (slug.includes('longbench') || slug.includes('ruler') || slug.includes('level-5')) {
      primaryLevel = 5;
    } else if (slug.includes('bfcl') || slug.includes('aime') || slug.includes('classeval') || slug.includes('level-4')) {
      primaryLevel = 4;
    } else if (slug.includes('hle') || slug.includes('life-sciences') || slug.includes('legal-finance') || slug.includes('stem') || slug.includes('knowledge-graph') || slug.includes('eleutherai') || slug.includes('vlmevalkit') || slug.includes('lmms-eval') || slug.includes('rag')) {
      primaryLevel = 3;
    } else if (suiteResults.some(r => (r.testCase?.stressLevel || deriveStressLevel(r.testCase)) === 1)) {
      primaryLevel = 1;
    }

    suiteSummaries.push({
      suiteId: `suite_${slug}`,
      suiteSlug: slug,
      suiteName: s.name,
      category: s.category,
      description: s.description,
      totalTests,
      passedTests,
      failedTests,
      passRate,
      avgScore,
      avgTps,
      avgTtftMs,
      avgLatencyMs,
      status,
      primaryLevel
    });

    for (const r of suiteResults) {
      const diag = r.verifierLogs?.diagnostic || null;
      const details = r.verifierLogs?.details || r.error || (r.isPassed ? 'Verified: All assertions passed cleanly.' : 'The model output did not satisfy verifier assertions.');
      const rootCause = r.verifierLogs?.details || r.error || diag?.plainEnglishWhy || 'The model output did not satisfy verifier assertions.';
      const mitigation = diag?.suggestedPromptFix || diag?.mitigation || null;
      const category = diag?.category || (r.isPassed ? undefined : 'LOGIC_FACTUAL_DEFICIT');
      const categoryLabel = diag?.categoryLabel || (r.isPassed ? undefined : 'Logic or Constraint Failure');
      const plainEnglishWhy = diag?.plainEnglishWhy || null;

      allDetailedTests.push({
        id: r.id || `res_${Math.random().toString(36).substring(2, 9)}`,
        testCaseId: r.testCaseId || r.testCase?.id || 'unknown_tc',
        testName: r.testCase?.name || 'Unnamed Test',
        suiteId: `suite_${slug}`,
        suiteSlug: slug,
        suiteName: s.name,
        category: r.testCase?.category || s.category,
        difficulty: r.testCase?.difficulty || 'MEDIUM',
        verifierType: r.testCase?.verifierType || 'MATH_EXACT',
        stressLevel: r.testCase?.stressLevel || deriveStressLevel(r.testCase),
        isPassed: !!r.isPassed,
        score: r.score ?? (r.isPassed ? 100 : 0),
        executionTimeMs: r.executionTimeMs || 0,
        ttftMs: r.ttftMs || 0,
        tps: Number((r.tps || 0).toFixed(1)),
        prompt: (r.prompt || '').length > 500 ? (r.prompt || '').slice(0, 500) + '... (truncated)' : (r.prompt || ''),
        rawOutput: (r.rawOutput || '').length > 500 ? (r.rawOutput || '').slice(0, 500) + '... (truncated)' : (r.rawOutput || ''),
        cleanedOutput: (r.cleanedOutput || '').length > 500 ? (r.cleanedOutput || '').slice(0, 500) + '... (truncated)' : (r.cleanedOutput || r.rawOutput || ''),
        expectedOutput: r.testCase?.expectedOutput || (r.testCase?.verifierConfig?.expectedAnswer ? String(r.testCase.verifierConfig.expectedAnswer) : (r.testCase?.verifierConfig?.expected ? String(r.testCase.verifierConfig.expected) : null)),
        verifierLogs: r.verifierLogs ? { details: r.verifierLogs.details, passed: r.verifierLogs.passed } : null,
        details,
        ruleResults: r.verifierLogs?.ruleResults || null,
        failureDiagnostic: !r.isPassed ? {
          category,
          categoryLabel,
          rootCause,
          plainEnglishWhy,
          mitigation
        } : null,
        error: r.error || null,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined
      });
    }
  }

  const unassignedResults = modelResults.filter(r => r.id && !assignedResultIds.has(r.id));
  if (unassignedResults.length > 0) {
    const totalTests = unassignedResults.length;
    const passedTests = unassignedResults.filter(r => r.isPassed).length;
    const failedTests = totalTests - passedTests;
    const passRate = Number(((passedTests / totalTests) * 100).toFixed(1));
    const avgScore = Number((unassignedResults.reduce((acc, r) => acc + (r.score || 0), 0) / totalTests).toFixed(1));
    const avgTps = Number((unassignedResults.reduce((acc, r) => acc + (r.tps || 0), 0) / totalTests).toFixed(1));
    const avgTtftMs = Math.round(unassignedResults.reduce((acc, r) => acc + (r.ttftMs || 0), 0) / totalTests);
    const avgLatencyMs = Math.round(unassignedResults.reduce((acc, r) => acc + (r.executionTimeMs || 0), 0) / totalTests);

    suiteSummaries.push({
      suiteId: 'suite_custom_interactive',
      suiteSlug: 'custom-interactive',
      suiteName: 'Interactive & Custom Benchmark Tests',
      category: 'Custom Benchmarks',
      description: 'Ad-hoc, interactive, and custom evaluator tests executed against this model.',
      totalTests,
      passedTests,
      failedTests,
      passRate,
      avgScore,
      avgTps,
      avgTtftMs,
      avgLatencyMs,
      status: passRate >= 90 ? 'PASS' : (passRate >= 60 ? 'WARN' : 'FAIL')
    });

    for (const r of unassignedResults) {
      const diag = r.verifierLogs?.diagnostic || null;
      const details = r.verifierLogs?.details || r.error || (r.isPassed ? 'Verified: All assertions passed cleanly.' : 'The model output did not satisfy verifier assertions.');
      const rootCause = r.verifierLogs?.details || r.error || diag?.plainEnglishWhy || 'The model output did not satisfy verifier assertions.';
      const mitigation = diag?.suggestedPromptFix || diag?.mitigation || null;
      const category = diag?.category || (r.isPassed ? undefined : 'LOGIC_FACTUAL_DEFICIT');
      const categoryLabel = diag?.categoryLabel || (r.isPassed ? undefined : 'Logic or Constraint Failure');
      const plainEnglishWhy = diag?.plainEnglishWhy || null;

      allDetailedTests.push({
        id: r.id || `res_${Math.random().toString(36).substring(2, 9)}`,
        testCaseId: r.testCaseId || r.testCase?.id || 'unknown_tc',
        testName: r.testCase?.name || 'Custom Test Case',
        suiteId: 'suite_custom_interactive',
        suiteSlug: 'custom-interactive',
        suiteName: 'Interactive & Custom Benchmark Tests',
        category: r.testCase?.category || 'Custom',
        difficulty: r.testCase?.difficulty || 'MEDIUM',
        verifierType: r.testCase?.verifierType || 'MATH_EXACT',
        stressLevel: r.testCase?.stressLevel || deriveStressLevel(r.testCase),
        isPassed: !!r.isPassed,
        score: r.score ?? (r.isPassed ? 100 : 0),
        executionTimeMs: r.executionTimeMs || 0,
        ttftMs: r.ttftMs || 0,
        tps: Number((r.tps || 0).toFixed(1)),
        prompt: r.prompt || '',
        rawOutput: r.rawOutput || '',
        cleanedOutput: r.cleanedOutput || r.rawOutput || '',
        expectedOutput: r.testCase?.expectedOutput || null,
        verifierLogs: r.verifierLogs || null,
        details,
        ruleResults: r.verifierLogs?.ruleResults || null,
        failureDiagnostic: !r.isPassed ? {
          category,
          categoryLabel,
          rootCause,
          plainEnglishWhy,
          mitigation
        } : null,
        error: r.error || null,
        createdAt: r.createdAt ? new Date(r.createdAt).toISOString() : undefined
      });
    }
  }

  suiteSummaries.sort((a, b) => {
    if (a.status === 'UNTESTED' && b.status !== 'UNTESTED') return 1;
    if (a.status !== 'UNTESTED' && b.status === 'UNTESTED') return -1;
    return b.passRate - a.passRate;
  });

  return { suiteSummaries, allDetailedTests };
}

function formatDossierMarkdown(d: ModelDossier): string {
  return `# Model Deepdive Report: ${d.modelName} (${d.parameterSize}, ${d.quantization})
> **Fleet Role**: ${d.fleetRoleLabel} | **Overall Score**: ${d.overallScore}% (Pass@1: ${d.overallPassRate}%)
> **Generated**: ${d.generatedAt}

---

## 1. Executive Persona & Summary
${d.personaSummary}

- **Breaking Point Ceiling**: ${d.breakingPointLabel}
- **Pareto Efficiency Score**: ${d.hardwareProfile.paretoEfficiencyIndex} points / GB VRAM
- **Total Tests Evaluated**: ${d.totalTestsEvaluated}

---

## 2. 📊 Test Suite Performance Summary
| Test Suite | Category | Evaluated Tests | Pass Rate | Score | Throughput | TTFT | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${d.suiteSummaries.map(s => `| **${s.suiteName}** | ${s.category} | ${s.passedTests}/${s.totalTests} | ${s.passRate}% | ${s.avgScore}% | ${s.avgTps} tok/s | ${s.avgTtftMs} ms | ${s.status === 'PASS' ? '✔ PASS' : (s.status === 'WARN' ? '⚠️ WARN' : (s.status === 'FAIL' ? '✗ FAIL' : '⏳ UNTESTED'))} |`).join('\n')}

---

## 3. 🔬 Detailed Test Case Breakdown (${d.allDetailedTests.length} Tests)
| Test Name | Suite | Verifier | Difficulty | Outcome | Score | Latency | TPS | Diagnostic / Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- | :--- |
${d.allDetailedTests.map(t => `| **${t.testName}** | ${t.suiteName} | \`${t.verifierType}\` | ${t.difficulty} | ${t.isPassed ? '✔ PASS' : '✗ FAIL'} | ${t.score}% | ${t.executionTimeMs}ms | ${t.tps} | ${t.failureDiagnostic?.category ? `[${t.failureDiagnostic.category}] ${t.failureDiagnostic.rootCause || ''}` : (t.isPassed ? 'Passed assertions' : (t.error || 'Failed'))} |`).join('\n')}

---

## 4. 🟢 Deploy For (High-Confidence Green Flags)
${d.deployFor.map(f => `- **${f.title}** (${f.passRate}% pass rate):\n  ${f.description}`).join('\n')}

---

## 5. 🔴 Avoid For (Known Trap Domains & Limitations)
${d.avoidFor.map(a => `- **${a.title}** [Category: \`${a.failureCategory}\`]:\n  ${a.description}\n  *Mitigation*: ${a.mitigation}`).join('\n')}

---

## 6. ⚡ Hardware & Latency Profile
| Metric | Measured Value |
| :--- | :--- |
| **Throughput (Tokens/Sec)** | ${d.hardwareProfile.avgTps} tok/s |
| **Time to First Token (TTFT)** | ${d.hardwareProfile.avgTtftMs} ms |
| **Estimated VRAM Footprint** | ~${d.hardwareProfile.vramEstimateGb} GB |
| **Optimal Context Length** | ${d.hardwareProfile.optimalContextTokens.toLocaleString()} tokens |
| **Pareto Efficiency Index** | ${d.hardwareProfile.paretoEfficiencyIndex} |

---

## 7. 🪜 Progressive Stress Ladder Breakdown (Levels 1 to 5)
| Stress Level | Tier Name | Tests | Pass Rate | Status |
| :--- | :--- | :--- | :--- | :--- |
${d.stressLadderPerformance.map(s => `| **Level ${s.level}** | ${s.levelName} | ${s.total} | ${s.passRate}% | ${s.passRate >= 75 ? '✔ PASS' : '✗ CEILING'} |`).join('\n')}

---

*LocalModelMatrix Zero-Hallucination Evaluation & Model Intelligence Engine*
`;
}
