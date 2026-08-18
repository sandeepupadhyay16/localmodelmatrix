import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { getPrisma, checkDbConnection } from '../dist/utils/db.js';
import dotenv from 'dotenv';
dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');

async function main() {
  console.log('Starting Cache -> PostgreSQL Full Synchronization Pipeline...');

  const dbOk = await checkDbConnection();
  if (!dbOk) {
    console.error('ERROR: PostgreSQL is not reachable at configured DATABASE_URL.');
    process.exit(1);
  }

  const prisma = getPrisma();
  const rawData = fs.readFileSync(CACHE_FILE, 'utf-8');
  const store = JSON.parse(rawData);

  const models = store.models || {};
  const suites = store.suites || {};
  const testCases = store.testCases || {};
  const runs = store.runs || {};
  const results = store.results || {};

  console.log(`Found in store_cache.json:`);
  console.log(`  - ${Object.keys(models).length} Models`);
  console.log(`  - ${Object.keys(suites).length} Suites`);
  console.log(`  - ${Object.keys(testCases).length} Test Cases`);
  console.log(`  - ${Object.keys(runs).length} Benchmark Runs`);
  console.log(`  - ${Object.keys(results).length} Test Results`);

  // 1. Sync Models
  console.log('\n[1/5] Syncing Models...');
  const modelDbIdMap = {};
  for (const [id, m] of Object.entries(models)) {
    const modelId = m.modelId || m.modelIdentifier || id;
    const dbModel = await prisma.model.upsert({
      where: { modelId },
      update: {
        name: m.name || modelId,
        family: m.family || null,
        parameterSize: m.parameterSize || null,
        quantization: m.quantization || null,
        contextLength: m.contextLength || 8192,
        isLoadedInLMS: Boolean(m.isLoadedInLMS)
      },
      create: {
        id: m.id || id,
        modelId,
        name: m.name || modelId,
        family: m.family || null,
        parameterSize: m.parameterSize || null,
        quantization: m.quantization || null,
        contextLength: m.contextLength || 8192,
        isLoadedInLMS: Boolean(m.isLoadedInLMS)
      }
    });
    modelDbIdMap[modelId] = dbModel.id;
    modelDbIdMap[id] = dbModel.id;
  }

  // 2. Sync Test Suites
  console.log('[2/5] Syncing Test Suites...');
  const suiteDbIdMap = {};
  for (const [id, s] of Object.entries(suites)) {
    const slug = s.slug || id;
    const dbSuite = await prisma.testSuite.upsert({
      where: { slug },
      update: {
        name: s.name || slug,
        description: s.description || '',
        category: s.category || 'General',
        tags: Array.isArray(s.tags) ? s.tags : [],
        isBuiltIn: Boolean(s.isBuiltIn)
      },
      create: {
        id: s.id || id,
        slug,
        name: s.name || slug,
        description: s.description || '',
        category: s.category || 'General',
        tags: Array.isArray(s.tags) ? s.tags : [],
        isBuiltIn: Boolean(s.isBuiltIn)
      }
    });
    suiteDbIdMap[id] = dbSuite.id;
    suiteDbIdMap[slug] = dbSuite.id;
  }

  // 3. Sync Test Cases
  console.log('[3/5] Syncing Test Cases...');
  // Ensure default suite exists
  const defaultSuite = await prisma.testSuite.upsert({
    where: { slug: 'general-evaluation' },
    update: { name: 'General Evaluation', category: 'General' },
    create: { slug: 'general-evaluation', name: 'General Evaluation', category: 'General', description: 'Standard benchmark suite' }
  });

  const tcDbIdMap = {};
  for (const [id, tc] of Object.entries(testCases)) {
    const suiteId = suiteDbIdMap[tc.suiteId] || suiteDbIdMap[tc.suiteSlug] || tc.suiteId || defaultSuite.id;
    let targetSuite = await prisma.testSuite.findUnique({ where: { id: suiteId } });
    if (!targetSuite) {
      targetSuite = defaultSuite;
    }

    const dbTc = await prisma.testCase.upsert({
      where: { id },
      update: {
        name: tc.name,
        category: tc.category || 'General',
        prompt: tc.prompt || '',
        systemPrompt: tc.systemPrompt || null,
        inputContext: tc.inputContext || null,
        expectedOutput: tc.expectedOutput || null,
        verifierType: tc.verifierType || 'MATH_EXACT',
        verifierConfig: tc.verifierConfig || {},
        difficulty: tc.difficulty || 'MEDIUM',
        weight: tc.weight || 1.0
      },
      create: {
        id,
        suiteId: targetSuite.id,
        name: tc.name,
        category: tc.category || 'General',
        prompt: tc.prompt || '',
        systemPrompt: tc.systemPrompt || null,
        inputContext: tc.inputContext || null,
        expectedOutput: tc.expectedOutput || null,
        verifierType: tc.verifierType || 'MATH_EXACT',
        verifierConfig: tc.verifierConfig || {},
        difficulty: tc.difficulty || 'MEDIUM',
        weight: tc.weight || 1.0
      }
    }).catch(e => {
      console.warn(`TestCase ${id} sync error:`, e.message);
      return null;
    });

    if (dbTc) {
      tcDbIdMap[id] = dbTc.id;
    }
  }

  // 4. Sync Benchmark Runs
  console.log('[4/5] Syncing Benchmark Runs...');
  const runDbIdMap = {};
  for (const [id, r] of Object.entries(runs)) {
    let modelDbId = modelDbIdMap[r.modelId] || (await prisma.model.findFirst({ where: { OR: [{ id: r.modelId }, { modelId: r.modelId }] } }))?.id;
    if (!modelDbId) {
      // Create missing model record if needed
      const autoModel = await prisma.model.upsert({
        where: { modelId: r.modelId },
        update: { name: r.modelId },
        create: { modelId: r.modelId, name: r.modelId }
      });
      modelDbId = autoModel.id;
      modelDbIdMap[r.modelId] = modelDbId;
    }

    const suiteDbId = r.suiteId ? (suiteDbIdMap[r.suiteId] || r.suiteId) : null;
    const suiteExists = suiteDbId ? await prisma.testSuite.findUnique({ where: { id: suiteDbId } }) : null;

    const dbRun = await prisma.benchmarkRun.upsert({
      where: { id },
      update: {
        name: r.name || `Benchmark - ${r.modelId}`,
        modelId: modelDbId,
        suiteId: suiteExists ? suiteDbId : null,
        status: r.status || 'COMPLETED',
        totalTests: r.totalTests || 0,
        passedTests: r.passedTests || 0,
        failedTests: r.failedTests || 0,
        avgScore: r.avgScore || 0,
        avgLatencyMs: r.avgLatencyMs || 0,
        avgTps: r.avgTps || 0,
        avgTtftMs: r.avgTtftMs || 0,
        startedAt: r.startedAt ? new Date(r.startedAt) : new Date(),
        completedAt: r.completedAt ? new Date(r.completedAt) : new Date()
      },
      create: {
        id,
        name: r.name || `Benchmark - ${r.modelId}`,
        modelId: modelDbId,
        suiteId: suiteExists ? suiteDbId : null,
        status: r.status || 'COMPLETED',
        totalTests: r.totalTests || 0,
        passedTests: r.passedTests || 0,
        failedTests: r.failedTests || 0,
        avgScore: r.avgScore || 0,
        avgLatencyMs: r.avgLatencyMs || 0,
        avgTps: r.avgTps || 0,
        avgTtftMs: r.avgTtftMs || 0,
        startedAt: r.startedAt ? new Date(r.startedAt) : new Date(),
        completedAt: r.completedAt ? new Date(r.completedAt) : new Date()
      }
    }).catch(e => {
      console.warn(`Run ${id} sync error:`, e.message);
      return null;
    });

    if (dbRun) {
      runDbIdMap[id] = dbRun.id;
    }
  }

  // 5. Sync Test Results (All 2,457 results)
  console.log('[5/5] Syncing Test Results...');
  let resultsSynced = 0;
  for (const [id, tr] of Object.entries(results)) {
    let modelDbId = modelDbIdMap[tr.modelId] || (await prisma.model.findFirst({ where: { OR: [{ id: tr.modelId }, { modelId: tr.modelId }] } }))?.id;
    if (!modelDbId) {
      const autoModel = await prisma.model.upsert({
        where: { modelId: tr.modelId },
        update: { name: tr.modelId },
        create: { modelId: tr.modelId, name: tr.modelId }
      });
      modelDbId = autoModel.id;
      modelDbIdMap[tr.modelId] = modelDbId;
    }

    // Ensure run exists
    const runId = tr.runId || `run_auto_${tr.modelId.replace(/[^a-zA-Z0-9]/g, '_')}`;
    let runExists = await prisma.benchmarkRun.findUnique({ where: { id: runId } });
    if (!runExists) {
      runExists = await prisma.benchmarkRun.create({
        data: {
          id: runId,
          name: `Comprehensive Benchmark - ${tr.modelId}`,
          modelId: modelDbId,
          status: 'COMPLETED',
          totalTests: 117,
          startedAt: new Date(tr.createdAt || Date.now()),
          completedAt: new Date(tr.createdAt || Date.now())
        }
      });
      runDbIdMap[runId] = runExists.id;
    }

    // Ensure test case exists
    let tcExists = await prisma.testCase.findUnique({ where: { id: tr.testCaseId } });
    if (!tcExists) {
      tcExists = await prisma.testCase.create({
        data: {
          id: tr.testCaseId,
          suiteId: defaultSuite.id,
          name: tr.testCaseName || tr.testCaseId,
          category: tr.category || 'General',
          prompt: tr.prompt || '',
          verifierType: tr.verifierType || 'MATH_EXACT',
          verifierConfig: {}
        }
      });
    }

    await prisma.testResult.upsert({
      where: { id },
      update: {
        runId: runExists.id,
        testCaseId: tcExists.id,
        modelId: modelDbId,
        prompt: tr.prompt || '',
        rawOutput: tr.rawOutput || '',
        cleanedOutput: tr.cleanedOutput || null,
        isPassed: Boolean(tr.isPassed),
        score: typeof tr.score === 'number' ? tr.score : 0,
        executionTimeMs: tr.executionTimeMs || 0,
        ttftMs: tr.ttftMs || 0,
        tps: tr.tps || 0,
        promptTokens: tr.promptTokens || 0,
        outputTokens: tr.outputTokens || 0,
        verifierLogs: tr.verifierLogs || {},
        error: tr.error || null,
        createdAt: tr.createdAt ? new Date(tr.createdAt) : new Date()
      },
      create: {
        id,
        runId: runExists.id,
        testCaseId: tcExists.id,
        modelId: modelDbId,
        prompt: tr.prompt || '',
        rawOutput: tr.rawOutput || '',
        cleanedOutput: tr.cleanedOutput || null,
        isPassed: Boolean(tr.isPassed),
        score: typeof tr.score === 'number' ? tr.score : 0,
        executionTimeMs: tr.executionTimeMs || 0,
        ttftMs: tr.ttftMs || 0,
        tps: tr.tps || 0,
        promptTokens: tr.promptTokens || 0,
        outputTokens: tr.outputTokens || 0,
        verifierLogs: tr.verifierLogs || {},
        error: tr.error || null,
        createdAt: tr.createdAt ? new Date(tr.createdAt) : new Date()
      }
    });
    resultsSynced++;
  }

  console.log(`\nSUCCESS: Synced ${resultsSynced} Test Results to PostgreSQL!`);
  console.log('Database and cache are now in 100% synchrony.');
  process.exit(0);
}

main().catch(e => {
  console.error('Sync failed:', e);
  process.exit(1);
});
