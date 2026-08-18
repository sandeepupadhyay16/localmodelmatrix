import { getPrisma, checkDbConnection, fallbackStore, saveCacheToDisk } from '../utils/db.js';
import { DEFAULT_TEST_SUITES } from './default-suites.js';
import { logger } from '../utils/logger.js';
import { resolveCanonicalModel } from '../utils/model-canonicalizer.js';

/**
 * Idempotent Benchmark Registry Initializer (runs on server startup)
 * Ensures test suites and standardized test cases are loaded into memory and DB
 * without mutating or seeding arbitrary phantom models.
 */
export async function initBenchmarkRegistry() {
  logger.info('Checking benchmark test suites and registry integrity...');

  const dbOk = await checkDbConnection();

  // Check if test suites and test cases are already resident in cache
  const needsSuiteLoading = fallbackStore.suites.size < DEFAULT_TEST_SUITES.length || fallbackStore.testCases.size < 92;

  if (needsSuiteLoading || dbOk) {
    for (const suite of DEFAULT_TEST_SUITES) {
      const suiteId = `suite_${suite.slug}`;

      // Register suite in fallback store
      fallbackStore.suites.set(suiteId, {
        id: suiteId,
        slug: suite.slug,
        name: suite.name,
        description: suite.description,
        category: suite.category,
        tags: suite.tags,
        isBuiltIn: true
      });

      // Register test cases in fallback store
      suite.testCases.forEach((tc, idx) => {
        const tcId = `tc_${suite.slug}_${idx + 1}`;
        fallbackStore.testCases.set(tcId, {
          id: tcId,
          suiteId,
          suiteSlug: suite.slug,
          name: tc.name,
          category: tc.category,
          prompt: tc.prompt,
          systemPrompt: tc.systemPrompt || null,
          inputContext: tc.inputContext || null,
          expectedOutput: tc.expectedOutput || null,
          verifierType: tc.verifierType,
          verifierConfig: tc.verifierConfig,
          difficulty: tc.difficulty,
          weight: tc.weight,
          stressLevel: tc.stressLevel,
          whyThisTestMatters: tc.whyThisTestMatters,
          productionImplication: tc.productionImplication
        });
      });

      // Sync to PostgreSQL if connected
      if (dbOk) {
        try {
          const prisma = getPrisma();
          const dbSuite = await prisma.testSuite.upsert({
            where: { slug: suite.slug },
            update: {
              name: suite.name,
              description: suite.description,
              category: suite.category,
              tags: suite.tags
            },
            create: {
              id: suiteId,
              slug: suite.slug,
              name: suite.name,
              description: suite.description,
              category: suite.category,
              tags: suite.tags,
              isBuiltIn: true
            }
          });

          for (let idx = 0; idx < suite.testCases.length; idx++) {
            const tc = suite.testCases[idx];
            const tcId = `tc_${suite.slug}_${idx + 1}`;
            await prisma.testCase.upsert({
              where: { id: tcId },
              update: {
                name: tc.name,
                category: tc.category,
                prompt: tc.prompt,
                systemPrompt: tc.systemPrompt || null,
                expectedOutput: tc.expectedOutput || null,
                verifierType: tc.verifierType,
                verifierConfig: tc.verifierConfig,
                difficulty: tc.difficulty,
                weight: tc.weight
              },
              create: {
                id: tcId,
                suiteId: dbSuite.id,
                name: tc.name,
                category: tc.category,
                prompt: tc.prompt,
                systemPrompt: tc.systemPrompt || null,
                expectedOutput: tc.expectedOutput || null,
                verifierType: tc.verifierType,
                verifierConfig: tc.verifierConfig,
                difficulty: tc.difficulty,
                weight: tc.weight
              }
            });
          }
        } catch (err: any) {
          logger.warn(`Could not sync suite ${suite.slug} to Postgres: ${err.message}`);
        }
      }
    }

    // Synchronize official GitHub datasets if needed
    try {
      const { realDatasetLoader } = await import('./real-dataset-loader.js');
      await realDatasetLoader.syncOfficialDatasets();
    } catch (err: any) {
      logger.warn(`Could not sync official GitHub datasets: ${err.message}`);
    }
  }

  // Ensure tested models in results have corresponding canonical records in fallbackStore.models
  for (const r of fallbackStore.results.values()) {
    const rawId = r.modelId || r.model?.modelId;
    if (rawId && !fallbackStore.models.has(rawId)) {
      const canonical = resolveCanonicalModel(rawId, r.modelName || r.model?.name);
      fallbackStore.models.set(canonical.modelId, {
        id: canonical.modelId,
        modelId: canonical.modelId,
        name: canonical.name,
        family: canonical.family,
        parameterSize: canonical.parameterSize,
        createdAt: new Date().toISOString()
      });
    }
  }

  // Initialize pgvector extension in PostgreSQL if online
  if (dbOk) {
    try {
      const prisma = getPrisma();
      await prisma.$executeRawUnsafe('CREATE EXTENSION IF NOT EXISTS vector;');
    } catch (_) {}
  }

  logger.success(`Benchmark registry ready: ${fallbackStore.suites.size} suites, ${fallbackStore.testCases.size} test cases ready.`);
}

/**
 * Backward-compatible full seed export (for CLI `npm run prisma:seed`)
 */
export async function seedDatabase() {
  await initBenchmarkRegistry();
}

if (process.argv[1]?.endsWith('seed-database.ts')) {
  seedDatabase().then(() => process.exit(0));
}
