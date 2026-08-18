import { Router, Request, Response } from 'express';
import { lmStudioClient } from '../services/lm-studio.js';
import { getPrisma, isDbConnected, fallbackStore, saveCacheToDisk, loadCacheFromDisk } from '../utils/db.js';
import { logger } from '../utils/logger.js';
import { deduplicateModelList } from '../utils/model-canonicalizer.js';

const router = Router();

// GET /api/models
router.get('/', async (req: Request, res: Response) => {
  try {
    loadCacheFromDisk();
    const lmsModels = await lmStudioClient.getModels();
    const lmsModelIds = new Set(lmsModels.map(m => m.modelId));

    // Cache in fallbackStore
    for (const lm of lmsModels) {
      fallbackStore.models.set(lm.modelId, lm);
    }
    if (lmsModels.length > 0) saveCacheToDisk();
    
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();

        // 1. Upsert all valid discovered models
        for (const lm of lmsModels) {
          await prisma.model.upsert({
            where: { modelId: lm.modelId },
            update: { 
              name: lm.name, 
              family: lm.family, 
              parameterSize: lm.parameterSize || lm.params,
              isLoadedInLMS: lm.isLoaded 
            },
            create: {
              modelId: lm.modelId,
              name: lm.name,
              family: lm.family,
              parameterSize: lm.parameterSize || lm.params,
              isLoadedInLMS: lm.isLoaded
            }
          });
        }

        // 2. Clean up old duplicate/embedding models that have 0 benchmark runs
        const allDbModels = await prisma.model.findMany({
          include: {
            _count: { select: { benchmarkRuns: true, testResults: true } }
          }
        });

        for (const dbm of allDbModels) {
          const isStale = !lmsModelIds.has(dbm.modelId);
          const isEmbedding = lmStudioClient.isEmbeddingModel(dbm.modelId) || lmStudioClient.isEmbeddingModel(dbm.name);
          if ((isStale || isEmbedding) && dbm._count.benchmarkRuns === 0 && dbm._count.testResults === 0) {
            await prisma.model.delete({ where: { id: dbm.id } }).catch(() => {});
          }
        }
      } catch (dbErr: any) {
        logger.warn(`Could not sync models with DB: ${dbErr.message}`);
      }
    }

    // 1. Gather all evaluated models (models that have test results)
    const testedModelIds = new Set<string>();
    for (const r of fallbackStore.results.values()) {
      if (r.modelId) testedModelIds.add(r.modelId);
    }

    const rawList: any[] = [];
    for (const m of fallbackStore.models.values()) {
      if (testedModelIds.has(m.modelId) || testedModelIds.has(m.id)) {
        rawList.push(m);
      }
    }

    // 2. Add any active discovered LM Studio models
    for (const lm of lmsModels) {
      if (!rawList.some(m => m.modelId === lm.modelId)) {
        rawList.push(lm);
      }
    }

    const returnModels = deduplicateModelList(rawList);

    res.json({
      success: true,
      models: returnModels,
      total: returnModels.length,
      lmsEndpoint: lmStudioClient.getBaseUrl()
    });
  } catch (err: any) {
    const testedModelIds = new Set<string>();
    for (const r of fallbackStore.results.values()) {
      if (r.modelId) testedModelIds.add(r.modelId);
    }
    const rawList = Array.from(fallbackStore.models.values()).filter(m => testedModelIds.has(m.modelId) || testedModelIds.has(m.id));
    const fallbackList = deduplicateModelList(rawList);
    if (fallbackList.length > 0) {
      return res.json({
        success: true,
        models: fallbackList,
        total: fallbackList.length,
        lmsEndpoint: lmStudioClient.getBaseUrl()
      });
    }
    logger.error('Error fetching models:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

// POST /api/models/load
router.post('/load', async (req: Request, res: Response) => {
  const { modelId } = req.body;
  if (!modelId) {
    return res.status(400).json({ success: false, error: 'modelId is required' });
  }

  const success = await lmStudioClient.loadModel(modelId);
  res.json({ success, modelId, message: success ? `Model '${modelId}' loaded into VRAM` : 'Failed to load via lms CLI.' });
});

// POST /api/models/unload
router.post('/unload', async (req: Request, res: Response) => {
  const { modelId } = req.body;
  const success = await lmStudioClient.unloadModel(modelId);
  res.json({ success, message: success ? 'Model(s) unloaded from VRAM.' : 'Failed to unload.' });
});

// POST /api/models/scan
router.post('/scan', async (req: Request, res: Response) => {
  const { customPath } = req.body;
  if (customPath) {
    lmStudioClient.addScanPath(customPath);
  }
  const models = await lmStudioClient.getModels();
  res.json({
    success: true,
    message: `Discovered ${models.length} local models from LM Studio & storage.`,
    models
  });
});

// POST /api/models/refresh (Forces live re-scan of LM Studio and DB synchronization)
router.post('/refresh', async (req: Request, res: Response) => {
  try {
    const lmsModels = await lmStudioClient.getModels();
    const lmsModelIds = new Set(lmsModels.map(m => m.modelId));

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();

        // 1. Upsert all valid discovered models
        for (const lm of lmsModels) {
          await prisma.model.upsert({
            where: { modelId: lm.modelId },
            update: { name: lm.name, family: lm.family, isLoadedInLMS: lm.isLoaded },
            create: {
              modelId: lm.modelId,
              name: lm.name,
              family: lm.family,
              isLoadedInLMS: lm.isLoaded
            }
          });
        }

        // 2. Clean up old removed/uninstalled models that have 0 benchmark runs
        const allDbModels = await prisma.model.findMany({
          include: {
            _count: { select: { benchmarkRuns: true, testResults: true } }
          }
        });

        for (const dbm of allDbModels) {
          const isStale = !lmsModelIds.has(dbm.modelId);
          const isEmbedding = lmStudioClient.isEmbeddingModel(dbm.modelId) || lmStudioClient.isEmbeddingModel(dbm.name);
          if ((isStale || isEmbedding) && dbm._count.benchmarkRuns === 0 && dbm._count.testResults === 0) {
            await prisma.model.delete({ where: { id: dbm.id } }).catch(() => {});
          } else if (isStale && !isEmbedding) {
            await prisma.model.update({
              where: { id: dbm.id },
              data: { isLoadedInLMS: false }
            }).catch(() => {});
          }
        }
      } catch (dbErr: any) {
        logger.warn(`Could not sync models with DB: ${dbErr.message}`);
      }
    }

    res.json({
      success: true,
      message: `Refreshed and synchronized ${lmsModels.length} models with LM Studio.`,
      models: lmsModels,
      total: lmsModels.length
    });
  } catch (err: any) {
    logger.error('Error refreshing models:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
