import { Router, Request, Response } from 'express';
import { computeRecommendations } from '../services/recommendation-engine.js';
import { generateModelDossiers } from '../services/model-dossier-engine.js';
import { routeTaskToModel } from '../services/task-router.js';
import { getPrisma, isDbConnected, fallbackStore } from '../utils/db.js';
import { logger } from '../utils/logger.js';
import { lmStudioClient } from '../services/lm-studio.js';
import { deduplicateModelList } from '../utils/model-canonicalizer.js';

const router = Router();

async function getResultsAndModels() {
  let allResults: any[] = [];
  let rawModels: any[] = [];

  // Use fast in-memory store directly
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
      // Populate memory cache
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

  // Include models stored in fallbackStore that have test results
  const fallbackModels = Array.from(fallbackStore.models.values());
  for (const fm of fallbackModels) {
    if ((testedModelIds.has(fm.modelId) || testedModelIds.has(fm.id)) && !rawModels.some(m => m.modelId === fm.modelId || m.id === fm.id)) {
      rawModels.push(fm);
    }
  }

  // Add discovered models from lmStudioClient
  for (const lm of lmsModels) {
    if (!rawModels.some(m => m.modelId === lm.modelId || m.id === lm.modelId)) {
      rawModels.push(lm);
    }
  }

  // Extract any modelId from allResults that isn't yet in models
  const knownModelIds = new Set(rawModels.map(m => m.modelId || m.id));
  for (const r of allResults) {
    const id = r.modelId || r.model?.modelId;
    if (id && !knownModelIds.has(id)) {
      const name = r.modelName || r.model?.name || id.split('/').pop() || id;
      rawModels.push({ modelId: id, name, family: id });
      knownModelIds.add(id);
    }
  }

  // Filter rawModels to strictly keep evaluated models + active LM Studio models
  const activeModels = rawModels.filter(m => {
    const id = m.modelId || m.id;
    return testedModelIds.has(id) || lmsModelIds.has(id);
  });

  const models = deduplicateModelList(activeModels);

  return { allResults, models };
}

// GET /api/recommendations (Fast In-Memory Computation)
router.get('/', async (req: Request, res: Response) => {
  try {
    const cluster = (req.query.cluster as string || 'ALL').trim();
    const { allResults, models } = await getResultsAndModels();
    const report = computeRecommendations(allResults, models, cluster);

    res.json({
      success: true,
      report
    });
  } catch (err: any) {
    logger.error('Error computing recommendations:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/recommendations/dossiers
router.get('/dossiers', async (req: Request, res: Response) => {
  try {
    const cluster = (req.query.cluster as string || 'ALL').trim().toUpperCase();
    const { allResults, models } = await getResultsAndModels();
    let dossiers = generateModelDossiers(allResults, models);

    if (cluster && cluster !== 'ALL') {
      dossiers = dossiers.filter(d => d.clusterTier === cluster);
    }

    res.json({
      success: true,
      totalDossiers: dossiers.length,
      dossiers
    });
  } catch (err: any) {
    logger.error('Error generating model dossiers:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// GET /api/recommendations/dossiers/:modelId
router.get('/dossiers/:modelId', async (req: Request, res: Response) => {
  try {
    const { modelId } = req.params;
    const { allResults, models } = await getResultsAndModels();
    const dossiers = generateModelDossiers(allResults, models);
    const found = dossiers.find(d => d.modelId === modelId || d.modelName === modelId);

    if (!found) {
      return res.status(404).json({
        success: false,
        error: `No dossier found for model: ${modelId}`
      });
    }

    res.json({
      success: true,
      dossier: found,
      markdown: found.exportableMarkdown
    });
  } catch (err: any) {
    logger.error('Error fetching model dossier:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/recommendations/route-task
router.post('/route-task', async (req: Request, res: Response) => {
  try {
    const { taskType, maxLatencyMs, maxVramGb, contextTokens, prioritizeSpeed } = req.body;
    const { allResults, models } = await getResultsAndModels();
    const dossiers = generateModelDossiers(allResults, models);

    const routingResult = routeTaskToModel(
      {
        taskType,
        maxLatencyMs: maxLatencyMs ? parseFloat(maxLatencyMs) : undefined,
        maxVramGb: maxVramGb ? parseFloat(maxVramGb) : undefined,
        contextTokens: contextTokens ? parseInt(contextTokens, 10) : undefined,
        prioritizeSpeed: Boolean(prioritizeSpeed)
      },
      dossiers
    );

    if (!routingResult) {
      return res.json({
        success: false,
        message: 'No evaluated models found. Please run benchmarks in Live Runner first.'
      });
    }

    res.json({
      success: true,
      routing: routingResult
    });
  } catch (err: any) {
    logger.error('Error routing task to model:', err);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
