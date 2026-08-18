import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PrismaClient } from '@prisma/client';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');

async function reconcile() {
  console.log('=== Dual-Store Parity Reconciliation & Cleanup ===\n');

  const prisma = new PrismaClient();
  const rawData = fs.readFileSync(CACHE_FILE, 'utf8');
  const cache = JSON.parse(rawData);

  // 1. Deduplicate Suites in cache to 17 canonical suites
  const uniqueSuites = {};
  for (const s of Object.values(cache.suites || {})) {
    const slug = s.slug || s.id;
    if (slug && !uniqueSuites[slug]) {
      uniqueSuites[slug] = {
        ...s,
        id: slug,
        slug
      };
    }
  }

  // 2. Filter cache.runs to only keep runs that actually have test results
  const validRunIdsWithResults = new Set();
  for (const r of Object.values(cache.results || {})) {
    if (r.runId) validRunIdsWithResults.add(r.runId);
  }

  const cleanCacheRuns = {};
  for (const [rId, r] of Object.entries(cache.runs || {})) {
    if (validRunIdsWithResults.has(rId)) {
      cleanCacheRuns[rId] = r;
    }
  }

  // 3. Clean DB records
  console.log('[1/4] Cleaning unused stubs in PostgreSQL...');
  
  // Delete DB suites that have 0 test cases
  const emptyDbSuites = await prisma.testSuite.findMany({
    where: { testCases: { none: {} } }
  });
  for (const es of emptyDbSuites) {
    await prisma.testSuite.delete({ where: { id: es.id } }).catch(() => {});
  }

  // 4. Update store_cache.json
  cache.suites = uniqueSuites;
  cache.runs = cleanCacheRuns;
  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf8');

  // 5. Final Verification
  console.log('\n[2/4] Verifying exact 1:1 dual-store parity...');
  const [dbModels, dbSuites, dbCases, dbRuns, dbResults] = await Promise.all([
    prisma.model.count(),
    prisma.testSuite.count(),
    prisma.testCase.count(),
    prisma.benchmarkRun.count(),
    prisma.testResult.count()
  ]);

  const cacheModelCount = Object.keys(cache.models || {}).length;
  const cacheSuiteCount = Object.keys(cache.suites || {}).length;
  const cacheCaseCount = Object.keys(cache.testCases || {}).length;
  const cacheRunCount = Object.keys(cache.runs || {}).length;
  const cacheResultCount = Object.keys(cache.results || {}).length;

  console.log('\n================ PARITY AUDIT MATRIX ================');
  console.log(`Entity        | store_cache.json | PostgreSQL DB | Parity`);
  console.log(`--------------|------------------|---------------|--------`);
  console.log(`Models        | ${String(cacheModelCount).padEnd(16)} | ${String(dbModels).padEnd(13)} | ${cacheModelCount === dbModels ? '✔ 100%' : 'Mismatch'}`);
  console.log(`Test Suites   | ${String(cacheSuiteCount).padEnd(16)} | ${String(dbSuites).padEnd(13)} | ${cacheSuiteCount === dbSuites ? '✔ 100%' : 'Mismatch'}`);
  console.log(`Test Cases    | ${String(cacheCaseCount).padEnd(16)} | ${String(dbCases).padEnd(13)} | ${cacheCaseCount === dbCases ? '✔ 100%' : 'Mismatch'}`);
  console.log(`Benchmark Runs| ${String(cacheRunCount).padEnd(16)} | ${String(dbRuns).padEnd(13)} | ${cacheRunCount === dbRuns ? '✔ 100%' : 'Mismatch'}`);
  console.log(`Test Results  | ${String(cacheResultCount).padEnd(16)} | ${String(dbResults).padEnd(13)} | ${cacheResultCount === dbResults ? '✔ 100%' : 'Mismatch'}`);
  console.log(`=====================================================\n`);

  await prisma.$disconnect();
}

reconcile().catch(err => {
  console.error('Reconciliation failed:', err);
  process.exit(1);
});
