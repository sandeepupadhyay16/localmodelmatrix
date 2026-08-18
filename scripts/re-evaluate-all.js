const fs = require('fs');
const path = require('path');
const { evaluateMath } = require('../dist/evaluators/math-verifier');
const { evaluateIFEval } = require('../dist/evaluators/ifeval-verifier');
const { evaluateSemantic } = require('../dist/evaluators/semantic-verifier');
const { evaluateRAG } = require('../dist/evaluators/rag-evaluator');
const { evaluateJson } = require('../dist/evaluators/json-validator');
const { evaluateKnowledgeGraph } = require('../dist/evaluators/kg-verifier');

const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');
const BACKUP_FILE = path.join(__dirname, '../data/store_cache.json.backup-' + Date.now());

async function main() {
  console.log('Starting Benchmark Re-Evaluation Pipeline...');

  if (!fs.existsSync(CACHE_FILE)) {
    console.error('store_cache.json not found at', CACHE_FILE);
    process.exit(1);
  }

  // 1. Create a safe backup
  fs.copyFileSync(CACHE_FILE, BACKUP_FILE);
  console.log(`Backup created at ${BACKUP_FILE}`);

  const rawData = fs.readFileSync(CACHE_FILE, 'utf-8');
  const store = JSON.parse(rawData);

  const results = store.results || {};
  const runs = store.runs || {};

  let totalCount = 0;
  let changedPassStatus = 0;
  let falsePositivesFixed = 0;
  let falseNegativesFixed = 0;

  const modelStats = {};

  for (const [id, tr] of Object.entries(results)) {
    totalCount++;
    const modelId = tr.modelId || tr.model?.modelId || 'unknown';
    if (!modelStats[modelId]) {
      modelStats[modelId] = { total: 0, passed: 0, scoreSum: 0 };
    }

    const tc = tr.testCase || {};
    const vtype = tc.verifierType || tr.verifierType;
    const vconfig = tc.verifierConfig || tr.verifierConfig || {};
    const rawOutput = tr.rawOutput || '';

    const origPassed = tr.isPassed;
    const origScore = tr.score;

    let newPassed = origPassed;
    let newScore = origScore;
    let newLogs = tr.verifierLogs || {};

    if (vtype === 'MATH_EXACT') {
      const outcome = evaluateMath(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        extractedAnswer: outcome.extractedAnswer,
        expectedAnswer: outcome.expectedAnswer,
        details: outcome.details
      };
    } else if (vtype === 'IFEVAL_RULES') {
      const outcome = evaluateIFEval(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        totalRules: outcome.totalRules,
        passedRules: outcome.passedRules,
        ruleResults: outcome.ruleResults,
        details: outcome.details
      };
    } else if (vtype === 'SEMANTIC_FACTS') {
      const outcome = evaluateSemantic(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        missingFacts: outcome.missingFacts,
        prohibitedClaimsFound: outcome.prohibitedClaimsFound,
        factsCoverage: outcome.factsCoverage,
        details: outcome.details
      };
    } else if (vtype === 'RAG_FAITHFULNESS') {
      const outcome = evaluateRAG(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        details: outcome.details,
        retrievalScore: outcome.retrievalScore,
        faithfulnessScore: outcome.faithfulnessScore,
        logs: outcome.logs
      };
    } else if (vtype === 'JSON_SCHEMA') {
      const outcome = evaluateJson(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        syntaxValid: outcome.syntaxValid,
        schemaValid: outcome.schemaValid,
        validationErrors: outcome.validationErrors,
        details: outcome.details
      };
    } else if (vtype === 'KG_TRIPLES') {
      const outcome = evaluateKnowledgeGraph(rawOutput, vconfig);
      newPassed = outcome.isPassed;
      newScore = outcome.score;
      newLogs = {
        ...newLogs,
        details: outcome.details,
        extractedTriples: outcome.extractedTriples,
        logs: outcome.logs
      };
    }

    if (origPassed && !newPassed) {
      falsePositivesFixed++;
      changedPassStatus++;
    } else if (!origPassed && newPassed) {
      falseNegativesFixed++;
      changedPassStatus++;
    }

    tr.isPassed = newPassed;
    tr.score = newScore;
    tr.verifierLogs = newLogs;

    modelStats[modelId].total++;
    if (newPassed) modelStats[modelId].passed++;
    modelStats[modelId].scoreSum += newScore;
  }

  // Update all run summary statistics in store.runs
  for (const [runId, run] of Object.entries(runs)) {
    const runResults = Object.values(results).filter(r => r.runId === runId);
    if (runResults.length > 0) {
      const passedCount = runResults.filter(r => r.isPassed).length;
      const failedCount = runResults.length - passedCount;
      const totalScore = runResults.reduce((sum, r) => sum + (r.score || 0), 0);
      run.passedTests = passedCount;
      run.failedTests = failedCount;
      run.totalTests = runResults.length;
      run.avgScore = Number((totalScore / runResults.length).toFixed(1));
    }
  }

  // Write clean, updated store_cache.json
  fs.writeFileSync(CACHE_FILE, JSON.stringify(store, null, 2), 'utf-8');
  console.log(`Saved updated store_cache.json with ${totalCount} records.`);
  console.log(`Summary of Adjustments:`);
  console.log(`  - False Positives Cleared: ${falsePositivesFixed}`);
  console.log(`  - False Negatives Corrected to Pass: ${falseNegativesFixed}`);
  console.log(`  - Total Status Flips: ${changedPassStatus}`);

  console.log('\n=== FINAL CORRECTED LEADERBOARD ===');
  console.log(`${'Model ID'.padEnd(45)} ${'Passed / Total'.padEnd(18)} ${'Accuracy'.padEnd(12)} ${'Avg Score'.padEnd(10)}`);
  console.log('-'.repeat(85));

  const sortedModels = Object.entries(modelStats).sort((a, b) => {
    const avgA = a[1].scoreSum / a[1].total;
    const avgB = b[1].scoreSum / b[1].total;
    return avgB - avgA;
  });

  for (const [model, s] of sortedModels) {
    const acc = ((s.passed / s.total) * 100).toFixed(1) + '%';
    const avg = (s.scoreSum / s.total).toFixed(1) + '%';
    console.log(`${model.padEnd(45)} ${`${s.passed}/${s.total}`.padEnd(18)} ${acc.padEnd(12)} ${avg.padEnd(10)}`);
  }
}

main().catch(err => {
  console.error('Re-evaluation failed:', err);
  process.exit(1);
});
