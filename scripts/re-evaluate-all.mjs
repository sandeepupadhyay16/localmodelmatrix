import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { evaluateMath } from '../dist/evaluators/math-verifier.js';
import { evaluateIFEval } from '../dist/evaluators/ifeval-verifier.js';
import { evaluateSemantic } from '../dist/evaluators/semantic-verifier.js';
import { evaluateRAG } from '../dist/evaluators/rag-evaluator.js';
import { evaluateJson } from '../dist/evaluators/json-validator.js';
import { evaluateKnowledgeGraph } from '../dist/evaluators/kg-verifier.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');
const BACKUP_FILE = path.join(__dirname, '../data/store_cache.json.backup-1786988436844');

async function main() {
  console.log('Starting Benchmark Re-Evaluation Pipeline...');

  if (!fs.existsSync(BACKUP_FILE)) {
    console.error('Backup file not found at', BACKUP_FILE);
    process.exit(1);
  }

  // Load current store_cache.json
  const rawData = fs.readFileSync(CACHE_FILE, 'utf-8');
  const store = JSON.parse(rawData);

  const results = store.results || {};
  const runs = store.runs || {};
  const testCases = store.testCases || {};

  // Build lookup maps
  const tcById = {};
  const tcByName = {};
  for (const [id, tc] of Object.entries(testCases)) {
    tcById[id] = tc;
    if (tc.name) tcByName[tc.name] = tc;
  }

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

    const tcid = tr.testCaseId;
    const tcName = tr.testCase?.name;
    const fullTc = tcById[tcid] || tcByName[tcName] || tr.testCase || {};

    const vtype = fullTc.verifierType || tr.verifierType;
    const vconfig = fullTc.verifierConfig || tr.verifierConfig || {};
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
    } else if (vtype === 'CODE_SANDBOX') {
      // Ensure strict Pass@1 binary scoring (100 if passed, 0 if failed)
      if (!newPassed) {
        newScore = 0;
      } else {
        newScore = 100;
      }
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
  console.log(`  - False Positives Cleared (Corrupted / Misgraded): ${falsePositivesFixed}`);
  console.log(`  - False Negatives Corrected to Pass (Evaluator fixes): ${falseNegativesFixed}`);
  console.log(`  - Total Status Flips: ${changedPassStatus}`);

  console.log('\n=== FINAL CORRECTED LEADERBOARD ===');
  console.log(`${'Rank'.padEnd(6)} ${'Model ID'.padEnd(45)} ${'Passed / Total'.padEnd(18)} ${'Accuracy'.padEnd(12)} ${'Avg Score'.padEnd(10)}`);
  console.log('-'.repeat(95));

  const sortedModels = Object.entries(modelStats).sort((a, b) => {
    const avgA = a[1].scoreSum / a[1].total;
    const avgB = b[1].scoreSum / b[1].total;
    return avgB - avgA;
  });

  let rank = 1;
  for (const [model, s] of sortedModels) {
    const acc = ((s.passed / s.total) * 100).toFixed(1) + '%';
    const avg = (s.scoreSum / s.total).toFixed(1) + '%';
    console.log(`${`#${rank}`.padEnd(6)} ${model.padEnd(45)} ${`${s.passed}/${s.total}`.padEnd(18)} ${acc.padEnd(12)} ${avg.padEnd(10)}`);
    rank++;
  }
}

main().catch(err => {
  console.error('Re-evaluation failed:', err);
  process.exit(1);
});
