import { Router, Request, Response } from 'express';
import { benchmarkOrchestrator } from '../services/benchmark-orchestrator.js';
import { lmStudioClient } from '../services/lm-studio.js';
import { getPrisma, isDbConnected, fallbackStore } from '../utils/db.js';
import { logger } from '../utils/logger.js';
import { deduplicateModelList, resolveCanonicalModel } from '../utils/model-canonicalizer.js';

const router = Router();

// SSE Live Event Stream: GET /api/benchmarks/events
router.get('/events', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  const sendEvent = (event: any) => {
    res.write(`data: ${JSON.stringify(event)}\n\n`);
  };

  benchmarkOrchestrator.on('benchmark_event', sendEvent);

  // Send initial ping
  sendEvent({ type: 'CONNECTED', data: { timestamp: new Date().toISOString() } });

  req.on('close', () => {
    benchmarkOrchestrator.off('benchmark_event', sendEvent);
  });
});

// POST /api/benchmarks/run
router.post('/run', async (req: Request, res: Response) => {
  try {
    const { modelId, suiteId, customTestCases, judgeModelId } = req.body;
    if (!modelId) {
      return res.status(400).json({ success: false, error: 'modelId is required.' });
    }

    // Launch asynchronously and return runId immediately
    benchmarkOrchestrator.executeBenchmarkRun(modelId, suiteId, customTestCases, true, judgeModelId).catch(err => {
      logger.error('Error in background benchmark execution:', err);
    });

    res.json({
      success: true,
      message: `Benchmark started for model: ${modelId} (Judge: ${judgeModelId || 'Auto'})`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/batch-preview (Check which models in batch are already completed vs pending)
router.post('/batch-preview', async (req: Request, res: Response) => {
  try {
    const { modelIds, suiteId } = req.body;
    if (!Array.isArray(modelIds) || modelIds.length === 0) {
      return res.status(400).json({ success: false, error: 'modelIds array is required.' });
    }

    const previewList = await Promise.all(
      modelIds.map(async (id: string) => {
        const check = await benchmarkOrchestrator.isModelAlreadyEvaluated(id, suiteId);
        return {
          modelId: id,
          isEvaluated: check.evaluated && check.totalTests > 0,
          totalTests: check.totalTests,
          avgScore: check.avgScore
        };
      })
    );

    const completed = previewList.filter(p => p.isEvaluated);
    const pending = previewList.filter(p => !p.isEvaluated);

    res.json({
      success: true,
      totalModels: modelIds.length,
      completedCount: completed.length,
      pendingCount: pending.length,
      completed,
      pending
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/batch-run (Unattended multi-model sweep)
router.post('/batch-run', async (req: Request, res: Response) => {
  try {
    const { modelIds, suiteId, judgeModelId, skipCompleted = true } = req.body;
    if (!Array.isArray(modelIds) || modelIds.length === 0) {
      return res.status(400).json({ success: false, error: 'modelIds array is required.' });
    }

    benchmarkOrchestrator.executeBatchRun(modelIds, suiteId, judgeModelId, Boolean(skipCompleted)).catch(err => {
      logger.error('Error in batch benchmark execution:', err);
    });

    res.json({
      success: true,
      message: `Batch benchmark sweep started for ${modelIds.length} models (skipCompleted: ${skipCompleted}).`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/cancel
router.post('/cancel', (req: Request, res: Response) => {
  const { runId } = req.body;
  benchmarkOrchestrator.cancelRun(runId);
  res.json({ success: true, message: 'Cancellation requested.' });
});

// POST /api/benchmarks/flush (Delete all test results and benchmark runs)
router.post('/flush', async (req: Request, res: Response) => {
  try {
    let deletedResults = 0;
    let deletedRuns = 0;

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const r1 = await prisma.testResult.deleteMany({});
        const r2 = await prisma.benchmarkRun.deleteMany({});
        deletedResults = r1.count;
        deletedRuns = r2.count;
      } catch (dbErr: any) {
        logger.warn(`Failed to delete database records: ${dbErr.message}`);
      }
    }

    fallbackStore.results.clear();
    fallbackStore.runs.clear();
    fallbackStore.recommendations.clear();

    logger.info(`[FLUSH] Removed ${deletedResults} test results and ${deletedRuns} benchmark runs.`);

    res.json({
      success: true,
      message: `Successfully flushed all benchmark results and model ratings. (${deletedResults} results, ${deletedRuns} runs cleared)`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/flush-model (Delete test results for a specific model)
router.post('/flush-model', async (req: Request, res: Response) => {
  try {
    const { modelId } = req.body;
    if (!modelId) {
      return res.status(400).json({ success: false, error: 'modelId is required.' });
    }

    let deletedResults = 0;
    let deletedRuns = 0;

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const model = await prisma.model.findFirst({
          where: {
            OR: [
              { id: modelId },
              { modelId: modelId }
            ]
          }
        });

        const targetIds = [modelId];
        if (model && model.id && !targetIds.includes(model.id)) {
          targetIds.push(model.id);
        }
        if (model && model.modelId && !targetIds.includes(model.modelId)) {
          targetIds.push(model.modelId);
        }

        const r1 = await prisma.testResult.deleteMany({
          where: {
            modelId: { in: targetIds }
          }
        });

        const r2 = await prisma.benchmarkRun.deleteMany({
          where: {
            modelId: { in: targetIds }
          }
        });

        deletedResults = r1.count;
        deletedRuns = r2.count;
      } catch (dbErr: any) {
        logger.warn(`Failed to delete model records in DB: ${dbErr.message}`);
      }
    }

    // Clean fallback store
    for (const [key, res] of Array.from(fallbackStore.results.entries())) {
      if (res.modelId === modelId) {
        fallbackStore.results.delete(key);
      }
    }
    for (const [key, run] of Array.from(fallbackStore.runs.entries())) {
      if (run.modelId === modelId) {
        fallbackStore.runs.delete(key);
      }
    }
    fallbackStore.recommendations.clear();

    logger.info(`[FLUSH-MODEL] Removed ${deletedResults} results and ${deletedRuns} runs for model: ${modelId}`);

    res.json({
      success: true,
      message: `Flushed benchmark data for ${modelId}. (${deletedResults} results, ${deletedRuns} runs removed)`
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

function getRunModelMeta(run: any) {
  if (run.model) return run.model;
  let targetId = run.modelId;
  if (run.name) {
    const match = run.name.match(/^Benchmark - (.+?)(?: \(.+\))?$/);
    if (match) targetId = match[1];
  }
  const fromStore = fallbackStore.models.get(run.modelId) || 
    (targetId ? fallbackStore.models.get(targetId) : null) || 
    Array.from(fallbackStore.models.values()).find(m => m.id === run.modelId || m.modelId === run.modelId || (targetId && (m.id === targetId || m.modelId === targetId)));
  if (fromStore) return fromStore;

  const canonical = resolveCanonicalModel(targetId || run.modelId);
  return {
    id: canonical.modelId,
    modelId: canonical.modelId,
    name: canonical.name,
    family: canonical.family,
    parameterSize: canonical.parameterSize
  };
}

// GET /api/benchmarks/runs
router.get('/runs', async (req: Request, res: Response) => {
  try {
    let runs: any[] = [];
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        runs = await prisma.benchmarkRun.findMany({
          orderBy: { startedAt: 'desc' },
          include: { model: true, suite: true }
        });
      } catch (_) {}
    }

    if (runs.length === 0) {
      runs = Array.from(fallbackStore.runs.values()).sort((a, b) => new Date(b.startedAt).getTime() - new Date(a.startedAt).getTime());
    }

    // Ensure each run has model and suite attached
    runs = runs.map(run => {
      const model = getRunModelMeta(run);
      const suite = run.suite || (run.suiteId ? (fallbackStore.suites.get(run.suiteId) || Array.from(fallbackStore.suites.values()).find(s => s.id === run.suiteId || s.slug === run.suiteId)) : null);
      return {
        ...run,
        model,
        suite
      };
    });

    res.json({ success: true, runs });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/benchmarks/runs/:id
router.get('/runs/:id', async (req: Request, res: Response) => {
  try {
    const runId = req.params.id;
    let run: any = null;
    let results: any[] = [];

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        run = await prisma.benchmarkRun.findUnique({
          where: { id: runId },
          include: { model: true, suite: true }
        });
        results = await prisma.testResult.findMany({
          where: { runId },
          include: { testCase: true }
        });
      } catch (_) {}
    }

    if (!run) {
      run = fallbackStore.runs.get(runId);
      results = Array.from(fallbackStore.results.values()).filter(r => r.runId === runId);
    }

    if (!run) {
      return res.status(404).json({ success: false, error: 'Benchmark run not found.' });
    }

    // Ensure model and suite are attached to run
    const model = getRunModelMeta(run);
    const suite = run.suite || (run.suiteId ? (fallbackStore.suites.get(run.suiteId) || Array.from(fallbackStore.suites.values()).find(s => s.id === run.suiteId || s.slug === run.suiteId)) : null);

    // Ensure testCases are attached to testResults
    results = results.map(r => ({
      ...r,
      testCase: r.testCase || fallbackStore.testCases.get(r.testCaseId) || Array.from(fallbackStore.testCases.values()).find(tc => tc.id === r.testCaseId) || {
        id: r.testCaseId,
        name: r.testCaseId || 'Test Case',
        category: 'General',
        verifierType: 'STANDARD'
      }
    }));

    res.json({
      success: true,
      run: {
        ...run,
        model,
        suite,
        testResults: results
      },
      results
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/benchmarks/runs/:id/autopsy (Aggregated Failure Diagnostics for a Run)
router.get('/runs/:id/autopsy', async (req: Request, res: Response) => {
  try {
    const runId = req.params.id;
    let results: any[] = [];

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        results = await prisma.testResult.findMany({
          where: { runId },
          include: { testCase: true }
        });
      } catch (_) {}
    }

    if (results.length === 0) {
      results = Array.from(fallbackStore.results.values()).filter(r => r.runId === runId);
    }

    // Ensure testCases are attached
    results = results.map(r => ({
      ...r,
      testCase: r.testCase || fallbackStore.testCases.get(r.testCaseId) || Array.from(fallbackStore.testCases.values()).find(tc => tc.id === r.testCaseId) || {
        id: r.testCaseId,
        name: r.testCaseId || 'Test Case',
        category: 'General',
        verifierType: 'STANDARD'
      }
    }));

    const failed = results.filter(r => !r.isPassed || r.score < 100);
    const failureCategories: Record<string, number> = {
      FORMAT_SCHEMA_VIOLATION: 0,
      PROMPT_BRITTLENESS: 0,
      LOGIC_FACTUAL_DEFICIT: 0,
      REASONING_DRIFT: 0,
      EVALUATOR_INFLEXIBILITY: 0
    };

    const diagnosticsList: any[] = [];

    for (const f of failed) {
      const diag = f.verifierLogs?.diagnostic;
      if (diag) {
        failureCategories[diag.category] = (failureCategories[diag.category] || 0) + 1;
        diagnosticsList.push({
          testId: f.id,
          testName: f.testCase?.name || 'Unknown Test',
          category: f.testCase?.category || 'General',
          score: f.score,
          diagnostic: diag
        });
      }
    }

    res.json({
      success: true,
      runId,
      totalTests: results.length,
      failedTests: failed.length,
      failureCategories,
      diagnostics: diagnosticsList
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/benchmarks/matrix
router.get('/matrix', async (req: Request, res: Response) => {
  try {
    let allResults: any[] = [];
    let rawModels: any[] = [];

    if (fallbackStore.results.size > 0) {
      allResults = Array.from(fallbackStore.results.values());
      rawModels = Array.from(fallbackStore.models.values());
    } else if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const rawResults = await prisma.testResult.findMany({
          include: { testCase: true, model: true }
        });
        allResults = rawResults.map(r => ({
          ...r,
          modelId: r.model?.modelId || r.modelId,
          dbModelId: r.modelId,
          modelName: r.model?.name || r.model?.modelId || r.modelId
        }));
        rawModels = await prisma.model.findMany();
        for (const r of allResults) fallbackStore.results.set(r.id, r);
        for (const m of rawModels) fallbackStore.models.set(m.modelId || m.id, m);
      } catch (_) {}
    }

    let lmsModels: any[] = [];
    try {
      lmsModels = await lmStudioClient.getModels(false);
    } catch (_) {}
    const lmsModelIds = new Set(lmsModels.map(m => m.modelId));

    const testedModelIds = new Set<string>();
    for (const r of allResults) {
      if (r.modelId) testedModelIds.add(r.modelId);
    }

    // Extract any model from results that isn't yet in rawModels
    for (const r of allResults) {
      const rId = r.modelId || r.model?.modelId;
      if (rId && !rawModels.some(m => (m.modelId || m.id) === rId)) {
        rawModels.push({ modelId: rId, name: r.modelName || r.model?.name || rId });
      }
    }

    // Only retain models that have tests OR exist in LM Studio
    const activeModels = rawModels.filter(m => {
      const id = m.modelId || m.id;
      return testedModelIds.has(id) || lmsModelIds.has(id);
    });

    // Add any missing live LM Studio models
    for (const lm of lmsModels) {
      if (!activeModels.some(m => m.modelId === lm.modelId)) {
        activeModels.push(lm);
      }
    }

    const cluster = (req.query.cluster as string || 'ALL').trim().toUpperCase();
    let deduplicatedModels = deduplicateModelList(activeModels);
    if (cluster && cluster !== 'ALL') {
      deduplicatedModels = deduplicatedModels.filter(m => m.clusterTier === cluster);
    }

    const leanResults = allResults.map(r => {
      const tc = r.testCase || {};
      const tcName = tc.name || r.testCaseName || r.testName || r.testCaseId || 'Test Case';
      const tcCat = tc.category || r.category || 'General';
      const tcVer = tc.verifierType || r.verifierType || 'MATH_EXACT';
      const tcSlug = tc.suiteSlug || r.suiteSlug || tc.suite?.slug || r.suiteId || '';
      const tcLevel = tc.stressLevel || r.stressLevel || 1;
      const tcDiff = tc.difficulty || r.difficulty || 'MEDIUM';

      return {
        id: r.id,
        modelId: r.modelId || r.model?.modelId,
        testCaseId: r.testCaseId,
        testName: tcName,
        category: tcCat,
        verifierType: tcVer,
        suiteSlug: tcSlug,
        difficulty: tcDiff,
        stressLevel: tcLevel,
        isPassed: Boolean(r.isPassed),
        score: typeof r.score === 'number' ? r.score : 0,
        tps: r.tps || 0,
        ttftMs: r.ttftMs || 0,
        executionTimeMs: r.executionTimeMs || 0,
        error: r.error || undefined,
        testCase: {
          id: r.testCaseId,
          name: tcName,
          category: tcCat,
          verifierType: tcVer,
          suiteSlug: tcSlug,
          difficulty: tcDiff,
          stressLevel: tcLevel
        }
      };
    });

    res.json({
      success: true,
      totalResults: leanResults.length,
      totalModels: deduplicatedModels.length,
      results: leanResults,
      models: deduplicatedModels
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper to find all alias keys for a model
function getMatchingModelKeys(inputModelId: string): string[] {
  const keys = new Set<string>();
  if (!inputModelId) return [];
  const trimmed = inputModelId.trim();
  const lower = trimmed.toLowerCase();
  keys.add(trimmed);
  keys.add(lower);

  const canonical = resolveCanonicalModel(inputModelId);
  keys.add(canonical.modelId);
  keys.add(canonical.name);

  // Check in fallbackStore.models
  for (const [mKey, mObj] of fallbackStore.models.entries()) {
    const mCanon = resolveCanonicalModel(mKey, mObj.name);
    if (mCanon.modelId === canonical.modelId) {
      keys.add(mKey);
      if (mObj.id) keys.add(mObj.id);
      if (mObj.modelId) keys.add(mObj.modelId);
      if (mObj.name) keys.add(mObj.name);
    }
  }

  return Array.from(keys);
}

// GET /api/benchmarks/diff
router.get('/diff', async (req: Request, res: Response) => {
  try {
    const modelA = (req.query.modelA as string || '').trim();
    const modelB = (req.query.modelB as string || '').trim();

    if (!modelA || !modelB) {
      return res.status(400).json({ success: false, error: 'Both modelA and modelB query parameters are required.' });
    }

    let resultsA: any[] = [];
    let resultsB: any[] = [];
    let nameA = modelA;
    let nameB = modelB;

    const targetKeysA = getMatchingModelKeys(modelA);
    const targetKeysB = getMatchingModelKeys(modelB);

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();

        const dbModelA = await prisma.model.findFirst({
          where: { OR: targetKeysA.map(k => ({ OR: [{ id: k }, { modelId: k }, { name: k }] })).flat() }
        });
        const dbModelB = await prisma.model.findFirst({
          where: { OR: targetKeysB.map(k => ({ OR: [{ id: k }, { modelId: k }, { name: k }] })).flat() }
        });

        if (dbModelA) nameA = dbModelA.name || dbModelA.modelId;
        if (dbModelB) nameB = dbModelB.name || dbModelB.modelId;

        const allTargetIdsA = Array.from(new Set([...targetKeysA, dbModelA?.id, dbModelA?.modelId].filter(Boolean))) as string[];
        const allTargetIdsB = Array.from(new Set([...targetKeysB, dbModelB?.id, dbModelB?.modelId].filter(Boolean))) as string[];

        resultsA = await prisma.testResult.findMany({
          where: {
            OR: [
              { modelId: { in: allTargetIdsA } },
              { model: { modelId: { in: allTargetIdsA } } }
            ]
          },
          include: { testCase: { include: { suite: true } }, model: true },
          orderBy: { createdAt: 'desc' }
        });

        resultsB = await prisma.testResult.findMany({
          where: {
            OR: [
              { modelId: { in: allTargetIdsB } },
              { model: { modelId: { in: allTargetIdsB } } }
            ]
          },
          include: { testCase: { include: { suite: true } }, model: true },
          orderBy: { createdAt: 'desc' }
        });
      } catch (dbErr: any) {
        logger.warn(`Error querying diff from database: ${dbErr.message}`);
      }
    }

    if (resultsA.length === 0 || resultsB.length === 0) {
      const fallbackList = Array.from(fallbackStore.results.values());
      if (resultsA.length === 0) {
        resultsA = fallbackList.filter(r => {
          const rId = (r.modelId || r.model?.modelId || r.dbModelId || r.modelKey || '').toLowerCase();
          return targetKeysA.some(k => {
            const kLow = k.toLowerCase();
            return rId === kLow || rId.includes(kLow) || kLow.includes(rId);
          });
        });
        const mObjA = fallbackStore.models.get(modelA);
        if (mObjA && mObjA.name) nameA = mObjA.name;
      }
      if (resultsB.length === 0) {
        resultsB = fallbackList.filter(r => {
          const rId = (r.modelId || r.model?.modelId || r.dbModelId || r.modelKey || '').toLowerCase();
          return targetKeysB.some(k => {
            const kLow = k.toLowerCase();
            return rId === kLow || rId.includes(kLow) || kLow.includes(rId);
          });
        });
        const mObjB = fallbackStore.models.get(modelB);
        if (mObjB && mObjB.name) nameB = mObjB.name;
      }
    }

    // Map latest test results by testCaseId or prompt
    const mapA = new Map<string, any>();
    for (const r of resultsA) {
      const key = r.testCaseId || r.testCase?.id || r.prompt || r.testCase?.name;
      if (key && !mapA.has(key)) {
        mapA.set(key, r);
      }
    }

    const mapB = new Map<string, any>();
    for (const r of resultsB) {
      const key = r.testCaseId || r.testCase?.id || r.prompt || r.testCase?.name;
      if (key && !mapB.has(key)) {
        mapB.set(key, r);
      }
    }

    // Gather all known TestCases across suite libraries and result maps
    const allTestCasesMap = new Map<string, any>();

    for (const [tcKey, tcObj] of fallbackStore.testCases.entries()) {
      allTestCasesMap.set(tcKey, tcObj);
    }

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const dbTestCases = await prisma.testCase.findMany({
          include: { suite: true }
        });
        for (const tc of dbTestCases) {
          if (!allTestCasesMap.has(tc.id)) {
            allTestCasesMap.set(tc.id, tc);
          }
        }
      } catch (err: any) {
        logger.warn(`Could not load all test cases from DB: ${err.message}`);
      }
    }

    for (const [key, res] of mapA.entries()) {
      if (!allTestCasesMap.has(key)) {
        allTestCasesMap.set(key, res.testCase || { name: res.name || key, prompt: res.prompt, category: res.category });
      }
    }
    for (const [key, res] of mapB.entries()) {
      if (!allTestCasesMap.has(key)) {
        allTestCasesMap.set(key, res.testCase || { name: res.name || key, prompt: res.prompt, category: res.category });
      }
    }

    let modelAWins = 0;
    let modelBWins = 0;
    let ties = 0;
    let evaluatedCount = 0;
    let pendingCount = 0;
    const comparisons: any[] = [];

    for (const [key, tcItem] of allTestCasesMap.entries()) {
      const resA = mapA.get(key) || Array.from(mapA.values()).find(r => r.testCaseId === key || r.prompt === tcItem.prompt || (tcItem.name && r.testCase?.name === tcItem.name));
      const resB = mapB.get(key) || Array.from(mapB.values()).find(r => r.testCaseId === key || r.prompt === tcItem.prompt || (tcItem.name && r.testCase?.name === tcItem.name));

      const isPendingA = !resA;
      const isPendingB = !resB;

      let scoreA = 0;
      let scoreB = 0;
      let winner = 'Pending';
      let status: 'EVALUATED' | 'PENDING_A' | 'PENDING_B' | 'PENDING_BOTH' = 'EVALUATED';

      if (!isPendingA && !isPendingB) {
        evaluatedCount++;
        scoreA = typeof resA.score === 'number' ? resA.score : (resA.isPassed ? 100 : 0);
        scoreB = typeof resB.score === 'number' ? resB.score : (resB.isPassed ? 100 : 0);

        if (scoreA > scoreB) {
          winner = 'Model A';
          modelAWins++;
        } else if (scoreB > scoreA) {
          winner = 'Model B';
          modelBWins++;
        } else {
          if (resA.isPassed && !resB.isPassed) {
            winner = 'Model A';
            modelAWins++;
          } else if (resB.isPassed && !resA.isPassed) {
            winner = 'Model B';
            modelBWins++;
          } else {
            winner = 'Tie';
            ties++;
          }
        }
      } else if (isPendingA && isPendingB) {
        pendingCount++;
        status = 'PENDING_BOTH';
        winner = 'Pending Evaluation';
      } else if (isPendingA) {
        pendingCount++;
        status = 'PENDING_A';
        scoreB = typeof resB.score === 'number' ? resB.score : (resB.isPassed ? 100 : 0);
        winner = 'Pending Model A';
      } else {
        pendingCount++;
        status = 'PENDING_B';
        scoreA = typeof resA.score === 'number' ? resA.score : (resA.isPassed ? 100 : 0);
        winner = 'Pending Model B';
      }

      const tc = tcItem || resA?.testCase || resB?.testCase || {};

      // Resolve proper suite name and suite ID accurately
      let suiteName = tc.suite?.name || resA?.suiteName || resB?.suiteName;
      let suiteId = tc.suiteId || tc.suite?.id || 'default';

      if (!suiteName || suiteName === tc.category || suiteName === 'General Suite') {
        const tcId = resA?.testCaseId || resB?.testCaseId || key;
        const storedTc = fallbackStore.testCases.get(tcId);
        if (storedTc) {
          if (storedTc.suiteId && fallbackStore.suites.has(storedTc.suiteId)) {
            suiteName = fallbackStore.suites.get(storedTc.suiteId)?.name;
            suiteId = storedTc.suiteId;
          } else if (storedTc.suiteSlug) {
            const suiteBySlug = Array.from(fallbackStore.suites.values()).find(s => s.slug === storedTc.suiteSlug);
            if (suiteBySlug) {
              suiteName = suiteBySlug.name;
              suiteId = suiteBySlug.id;
            }
          }
        }
      }

      if (!suiteName || suiteName === tc.category || suiteName === 'General Suite') {
        const testName = tc.name || resA?.name || resB?.name || '';
        if (testName.startsWith('VLMEvalKit') || testName.includes('MMBench') || testName.includes('MMMU') || testName.includes('MathVista') || testName.includes('DocVQA') || testName.includes('POPE') || testName.includes('RealWorldQA')) {
          suiteName = 'OpenCompass VLMEvalKit Vision Benchmark Suite';
          suiteId = 'suite_vlmevalkit-suite';
        } else if (testName.startsWith('LMMs-Eval') || testName.includes('MMStar') || testName.includes('AI2D') || testName.includes('TextVQA') || testName.includes('ScienceQA')) {
          suiteName = 'LMMs-Eval Multimodal Benchmark Suite';
          suiteId = 'suite_lmms-eval-suite';
        } else if (testName.startsWith('EleutherAI') || testName.includes('ARC-Challenge') || testName.includes('HellaSwag') || testName.includes('MMLU') || testName.includes('TruthfulQA') || testName.includes('Winogrande')) {
          suiteName = 'EleutherAI LM-Evaluation-Harness Suite';
          suiteId = 'suite_eleutherai-lm-eval';
        } else if (testName.startsWith('HLE') || testName.includes('Humanity')) {
          suiteName = "Humanity's Last Exam (HLE - Center for AI Safety)";
          suiteId = 'suite_hle-suite';
        } else if (testName.startsWith('HumanEval') || testName.includes('Coding Benchmark')) {
          suiteName = 'OpenAI HumanEval Coding Benchmark';
          suiteId = 'suite_official-openai-humaneval';
        } else if (testName.startsWith('GSM8K') || testName.includes('Mathematics Suite')) {
          suiteName = 'OpenAI GSM8K Mathematics Suite';
          suiteId = 'suite_official-openai-gsm8k';
        } else if (testName.startsWith('IFEval') || testName.includes('Google Research')) {
          suiteName = 'Google Research IFEval Benchmark';
          suiteId = 'suite_google-research-ifeval';
        } else if (testName.startsWith('GPQA') || testName.startsWith('Hendrycks') || testName.includes('Frontier STEM')) {
          suiteName = 'Frontier STEM & Advanced Mathematics';
          suiteId = 'suite_official-stem-frontier';
        } else if (testName.includes('Legal') || testName.includes('FinanceBench') || testName.includes('Financial')) {
          suiteName = 'Legal & Financial Analysis Suite';
          suiteId = 'suite_official-legal-finance';
        } else if (testName.includes('Life Sciences') || testName.includes('PubMed') || testName.includes('Biomedical')) {
          suiteName = 'Life Sciences & Biomedical Literature Suite';
          suiteId = 'suite_official-life-sciences';
        } else if (testName.includes('Knowledge Graph') || testName.includes('Anti-Cooccurrence')) {
          suiteName = 'Knowledge Graph & Anti-Cooccurrence Suite';
          suiteId = 'suite_official-knowledge-graph';
        } else if (testName.includes('RAG') || testName.includes('Semantic Search') || testName.includes('Needle')) {
          suiteName = 'RAG & Semantic Search Grounding Suite';
          suiteId = 'suite_official-rag-vector';
        } else {
          suiteName = tc.category || 'General Suite';
        }
      }

      comparisons.push({
        testCaseId: key,
        suiteId,
        suiteName,
        testName: tc.name || resA?.name || resB?.name || 'Benchmark Assertion',
        category: tc.category || resA?.category || resB?.category || 'General Quality',
        prompt: tc.prompt || resA?.prompt || resB?.prompt || 'No prompt recorded',
        scoreA,
        scoreB,
        tpsA: resA ? Number((resA.tps || 0).toFixed(1)) : 0,
        tpsB: resB ? Number((resB.tps || 0).toFixed(1)) : 0,
        ttftA: resA ? Math.round(resA.ttftMs || 0) : 0,
        ttftB: resB ? Math.round(resB.ttftMs || 0) : 0,
        isPassedA: Boolean(resA?.isPassed),
        isPassedB: Boolean(resB?.isPassed),
        isPendingA,
        isPendingB,
        status,
        outputA: resA ? (resA.cleanedOutput || resA.rawOutput || '') : '',
        outputB: resB ? (resB.cleanedOutput || resB.rawOutput || '') : '',
        winner
      });
    }

    res.json({
      success: true,
      modelA,
      modelB,
      modelAName: nameA,
      modelBName: nameB,
      totalCompared: comparisons.length,
      stats: {
        modelAWins,
        modelBWins,
        ties,
        evaluatedCount,
        pendingCount,
        totalPrompts: comparisons.length
      },
      comparisons,
      diffResults: [...resultsA, ...resultsB]
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// Helper to determine if a TestResult is an infrastructure/harness fault
function isInfrastructureFault(r: any): boolean {
  const raw = (r.rawOutput || r.cleanedOutput || '').trim();
  const tps = Number(r.tps) || 0;
  const outputTokens = Number(r.outputTokens) || 0;
  const finishReason = r.finishReason || r.verifierLogs?.finishReason;
  const hasReasoning = Boolean(r.reasoningText || r.verifierLogs?.reasoningText);

  // 1. Explicit backend connection or socket crashes are always infrastructure faults
  const isBackendErr = raw.startsWith('[ERROR: LM Studio') ||
                       raw.includes('ECONNREFUSED') ||
                       raw.includes('RPC Error') ||
                       raw.includes('Model does not exist') ||
                       r.verifierLogs?.isBackendFailure === true ||
                       Boolean(r.verifierLogs?.error && typeof r.verifierLogs.error === 'string' && r.verifierLogs.error.includes('ECONNREFUSED'));

  if (isBackendErr) return true;

  // 2. If the model hit max token limit ('length'), generated reasoning tokens, or streamed content tokens,
  // it is a genuine model evaluation (e.g. reasoning loop / capability failure), NOT an infrastructure fault
  if (finishReason === 'length' || (outputTokens > 0 && tps > 0) || hasReasoning || (raw.length > 0 && raw !== 'No output recorded')) {
    return false;
  }

  // 3. True zero-token unexecuted failure
  const isZeroToken = (tps === 0 || outputTokens === 0) &&
                      (!raw || raw === 'No output recorded' || raw.trim() === '');

  return isZeroToken;
}

// GET /api/benchmarks/infrastructure-faults
router.get('/infrastructure-faults', async (req: Request, res: Response) => {
  try {
    let allResults: any[] = [];
    if (fallbackStore.results.size > 0) {
      allResults = Array.from(fallbackStore.results.values());
    } else if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        allResults = await prisma.testResult.findMany({
          include: { testCase: { include: { suite: true } }, model: true },
          orderBy: { createdAt: 'desc' }
        });
      } catch (dbErr: any) {
        logger.warn(`Error querying test results for faults from DB: ${dbErr.message}`);
      }
    }

    // Deduplicate results by (model, testCase) to evaluate ONLY the latest run per test case.
    // If a test case was re-run and produced valid tokens/latencies, the obsolete historical failure is resolved.
    const latestResultMap = new Map<string, any>();
    for (const r of allResults) {
      const mKey = r.model?.modelId || r.model?.name || r.modelId;
      const tcKey = r.testCaseId || r.testCase?.id || r.prompt;
      const key = `${mKey}:::${tcKey}`;
      if (!latestResultMap.has(key)) {
        latestResultMap.set(key, r);
      }
    }

    const latestResults = Array.from(latestResultMap.values());
    const faultyRecords = latestResults.filter(isInfrastructureFault);

    const faults = faultyRecords.map(r => {
      const raw = (r.rawOutput || r.cleanedOutput || '').trim();
      const tc = r.testCase || fallbackStore.testCases.get(r.testCaseId) || {};
      const suite = tc.suite || fallbackStore.suites.get(tc.suiteId) || fallbackStore.suites.get(r.suiteId) || {};
      const modelObj = r.model || fallbackStore.models.get(r.modelId) || Array.from(fallbackStore.models.values()).find(m => m.modelId === r.modelId || m.id === r.modelId) || {};
      const modelName = modelObj.name || r.modelName || r.model?.name || r.modelId;
      const suiteName = suite.name || tc.suiteName || tc.category || 'General Suite';

      let faultType = 'ZERO_TOKEN_UNEXECUTED';
      let faultLabel = (r.executionTimeMs === 0 || !r.executionTimeMs)
        ? '🛑 Zero-Token Unexecuted (0 tok/s • 0ms)'
        : `🛑 Zero-Token Timeout (0 tok/s • ${Math.round(r.executionTimeMs / 1000)}s)`;
      let rootCause = (r.executionTimeMs === 0 || !r.executionTimeMs)
        ? 'The model engine returned zero tokens in 0ms. Model was either not loaded into VRAM, ran out of memory, or socket closed immediately.'
        : `The model engine hung producing 0 tokens and timed out after ${Math.round(r.executionTimeMs / 1000)} seconds (VRAM context/memory exhaustion).`;

      if (raw.includes('ECONNREFUSED') || (r.verifierLogs?.error && typeof r.verifierLogs.error === 'string' && r.verifierLogs.error.includes('ECONNREFUSED'))) {
        faultType = 'CONNECTION_REFUSED';
        faultLabel = '🔌 LM Studio Connection Dropped / Offline';
        rootCause = 'LM Studio local server refused connection. The engine may have stopped or restarted during benchmark execution.';
      } else if (raw.startsWith('[ERROR: LM Studio') || r.verifierLogs?.isBackendFailure === true) {
        faultType = 'LM_STUDIO_BACKEND_ERROR';
        faultLabel = '⚠️ Model Load / RPC Backend Failure';
        rootCause = `Harness request failed communicating with model: ${raw.slice(0, 100)}`;
      }

      return {
        id: r.id,
        runId: r.runId,
        testCaseId: r.testCaseId || tc.id,
        testCaseName: tc.name || r.testName || 'Benchmark Test Case',
        suiteId: tc.suiteId || suite.id || 'default',
        suiteName,
        category: tc.category || r.category || 'General Quality',
        modelId: modelObj.modelId || modelObj.name || r.model?.modelId || r.modelId,
        dbModelId: modelObj.id || r.modelId,
        modelName,
        prompt: r.prompt || tc.prompt || '',
        rawOutput: raw,
        score: r.score ?? 0,
        tps: r.tps ?? 0,
        executionTimeMs: r.executionTimeMs ?? 0,
        faultType,
        faultLabel,
        rootCause,
        createdAt: r.createdAt
      };
    });

    const affectedModels = Array.from(new Set(faults.map(f => f.modelName || f.modelId)));

    res.json({
      success: true,
      totalFaults: faults.length,
      affectedModelsCount: affectedModels.length,
      affectedModels,
      faults
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/remediate-single
router.post('/remediate-single', async (req: Request, res: Response) => {
  try {
    const { testCaseId, modelId, judgeModelId } = req.body;
    if (!testCaseId || !modelId) {
      return res.status(400).json({ success: false, error: 'testCaseId and modelId are required.' });
    }

    // Resolve model to LMS modelId string and DB record
    let targetModelKey = modelId;
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const dbModel = await prisma.model.findFirst({
          where: { OR: [{ id: modelId }, { modelId: modelId }, { name: modelId }] }
        });
        if (dbModel) {
          targetModelKey = dbModel.modelId || dbModel.name || modelId;
        }
      } catch (_) {}
    }

    // Fetch the target test case with robust fallback resolution
    const targetTestCase = await benchmarkOrchestrator.resolveTestCase(testCaseId);

    if (!targetTestCase) {
      return res.status(404).json({ success: false, error: `Test case '${testCaseId}' not found.` });
    }

    // Execute the single remediation test case asynchronously
    benchmarkOrchestrator.executeBenchmarkRun(targetModelKey, undefined, [targetTestCase], true, judgeModelId).catch(err => {
      logger.error('Error during single test remediation:', err);
    });

    res.json({
      success: true,
      message: `Remediation started for model '${targetModelKey}' on test '${targetTestCase.name}'.`,
      modelKey: targetModelKey
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/remediate-batch
router.post('/remediate-batch', async (req: Request, res: Response) => {
  try {
    const { modelId, testCaseIds, judgeModelId } = req.body;

    // Scan for all faults matching the criteria
    let targetFaults: any[] = [];
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const results = await prisma.testResult.findMany({
          where: modelId ? { OR: [{ modelId }, { model: { modelId } }, { model: { name: modelId } }] } : undefined,
          include: { testCase: true, model: true }
        });
        targetFaults = results.filter(isInfrastructureFault);
      } catch (_) {}
    }

    if (targetFaults.length === 0) {
      const fallbackList = Array.from(fallbackStore.results.values());
      targetFaults = fallbackList.filter(r => {
        const matchModel = modelId ? (r.modelId === modelId || r.modelKey === modelId || r.model?.name === modelId) : true;
        return matchModel && isInfrastructureFault(r);
      });
    }

    if (Array.isArray(testCaseIds) && testCaseIds.length > 0) {
      targetFaults = targetFaults.filter(f => testCaseIds.includes(f.testCaseId));
    }

    if (targetFaults.length === 0) {
      return res.json({ success: true, message: 'No infrastructure faults found to remediate.', remediatedCount: 0 });
    }

    // Group target test cases by model using async resolution for any missing test case
    const testsByModel = new Map<string, any[]>();
    for (const f of targetFaults) {
      const mKey = f.model?.modelId || f.model?.name || f.modelId;
      let tc = f.testCase || fallbackStore.testCases.get(f.testCaseId);
      if (!tc && f.testCaseId) {
        tc = await benchmarkOrchestrator.resolveTestCase(f.testCaseId, f.prompt);
      }
      if (mKey && tc) {
        if (!testsByModel.has(mKey)) testsByModel.set(mKey, []);
        const existing = testsByModel.get(mKey)!;
        if (!existing.some(e => e.id === tc.id || e.name === tc.name)) {
          existing.push(tc);
        }
      }
    }

    if (testsByModel.size === 0) {
      return res.status(400).json({ success: false, error: 'Could not resolve test case definitions for the selected faults.' });
    }

    // Trigger sequential runs with strict model-by-model lifecycle
    (async () => {
      const modelEntries = Array.from(testsByModel.entries());
      for (let i = 0; i < modelEntries.length; i++) {
        const [mKey, testCases] = modelEntries[i];
        try {
          logger.info(`[BATCH REMEDIATION ${i + 1}/${modelEntries.length}] Executing ${testCases.length} tests for model '${mKey}'...`);
          await benchmarkOrchestrator.executeBenchmarkRun(mKey, undefined, testCases, true, judgeModelId);
        } catch (err: any) {
          logger.error(`Batch remediation error for model ${mKey}:`, err);
        } finally {
          // Explicitly unload model and let VRAM bus settle before mounting the next model
          if (i < modelEntries.length - 1) {
            logger.info(`[BATCH REMEDIATION] Finished '${mKey}'. Evicting from VRAM to free memory for next model...`);
            await lmStudioClient.unloadModel(mKey);
            await new Promise(r => setTimeout(r, 4000));
          }
        }
      }
    })();

    res.json({
      success: true,
      message: `Batch remediation initiated across ${testsByModel.size} models (${targetFaults.length} test cases).`,
      totalModels: testsByModel.size,
      totalTests: targetFaults.length
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/benchmarks/purge-faults (Clear faulty records so they don't corrupt rankings)
router.post('/purge-faults', async (req: Request, res: Response) => {
  try {
    const { modelId, resultId } = req.body;
    let purgedCount = 0;

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        if (resultId) {
          const r = await prisma.testResult.delete({ where: { id: resultId } });
          if (r) purgedCount = 1;
        } else {
          // Find all faulty result IDs
          const results = await prisma.testResult.findMany({
            where: modelId ? { OR: [{ modelId }, { model: { modelId } }, { model: { name: modelId } }] } : undefined,
            include: { testCase: true, model: true }
          });
          const faultyIds = results.filter(isInfrastructureFault).map(r => r.id);
          if (faultyIds.length > 0) {
            const delRes = await prisma.testResult.deleteMany({
              where: { id: { in: faultyIds } }
            });
            purgedCount = delRes.count;
          }
        }
      } catch (dbErr: any) {
        logger.warn(`Error deleting faults from DB: ${dbErr.message}`);
      }
    }

    // Also remove from fallback store
    for (const [k, r] of fallbackStore.results.entries()) {
      if (resultId && (r.id === resultId || k === resultId)) {
        fallbackStore.results.delete(k);
        purgedCount++;
      } else if (!resultId && isInfrastructureFault(r)) {
        if (!modelId || r.modelId === modelId || r.modelKey === modelId || r.model?.name === modelId) {
          fallbackStore.results.delete(k);
          purgedCount++;
        }
      }
    }

    res.json({
      success: true,
      message: `Successfully purged ${purgedCount} faulty / unexecuted test records.`,
      purgedCount
    });
  } catch (err: any) {
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
