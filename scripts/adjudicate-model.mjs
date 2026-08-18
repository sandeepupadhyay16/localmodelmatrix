import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { evaluateMath } from '../dist/evaluators/math-verifier.js';
import { evaluateJson } from '../dist/evaluators/json-validator.js';
import { evaluateSemantic } from '../dist/evaluators/semantic-verifier.js';
import { runCodeSandbox } from '../dist/evaluators/code-sandbox.js';
import { evaluateNIAH } from '../dist/evaluators/niah-engine.js';
import { diagnoseFailure } from '../dist/evaluators/failure-diagnostics.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');

export async function adjudicateModelResults(targetModelId = 'nvidia/nemotron-3-nano-omni') {
  console.log(`\n===============================================================`);
  console.log(`🔍 Auditing & Adjudicating Level 4 & 5 Results for: ${targetModelId}`);
  console.log(`===============================================================\n`);

  const cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
  const results = Object.values(cache.results || {}).filter(r => {
    const tc = r.testCase || cache.testCases?.[r.testCaseId] || {};
    const slug = (tc.suiteSlug || '').toLowerCase();
    const name = (tc.name || '').toLowerCase();
    return (r.modelId === targetModelId || r.modelKey === targetModelId) &&
           (tc.stressLevel === 4 || tc.stressLevel === 5 || slug.includes('level-4') || slug.includes('level-5') || name.includes('aime') || name.includes('bfcl') || name.includes('classeval') || name.includes('longbench') || name.includes('ruler'));
  });

  let passCount = 0;
  let falsePositives = 0;
  let falseNegatives = 0;

  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const tc = cache.testCases[r.testCaseId] || r.testCase || {};
    const vtype = tc.verifierType;
    const vconfig = tc.verifierConfig || {};
    const rawOutput = r.rawOutput || '';
    const origPassed = r.isPassed;
    const origScore = r.score;

    let evalOutcome = { isPassed: false, score: 0, logs: {} };

    // Fallback: If rawOutput is empty but reasoningText exists (for reasoning models)
    const textToEvaluate = (rawOutput && rawOutput.trim().length > 0) ? rawOutput : (r.reasoningText || '');

    switch (vtype) {
      case 'CODE_SANDBOX': {
        const res = await runCodeSandbox(textToEvaluate, vconfig);
        evalOutcome = {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            language: vconfig.language,
            extractedCode: res.extractedCode,
            stdout: res.stdout,
            stderr: res.stderr,
            executionTimeMs: res.executionTimeMs
          },
          error: res.error
        };
        break;
      }
      case 'MATH_EXACT': {
        const res = evaluateMath(textToEvaluate, vconfig);
        evalOutcome = {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            extractedAnswer: res.extractedAnswer,
            expectedAnswer: res.expectedAnswer,
            details: res.details
          }
        };
        break;
      }
      case 'JSON_SCHEMA': {
        const res = evaluateJson(textToEvaluate, vconfig);
        evalOutcome = {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            syntaxValid: res.syntaxValid,
            schemaValid: res.schemaValid,
            parsedJson: res.parsedJson,
            validationErrors: res.validationErrors,
            details: res.details
          }
        };
        break;
      }
      case 'SEMANTIC_FACTS': {
        const res = evaluateSemantic(textToEvaluate, vconfig);
        evalOutcome = {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            factsCoverage: res.factsCoverage,
            rougeL: res.rougeL,
            bleu: res.bleu,
            repetitionLoopDetected: res.repetitionLoopDetected,
            missingFacts: res.missingFacts,
            prohibitedClaimsFound: res.prohibitedClaimsFound,
            details: res.details
          }
        };
        break;
      }
      case 'NIAH_RETRIEVAL': {
        const res = evaluateNIAH(textToEvaluate, vconfig);
        evalOutcome = {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            extractedNeedle: res.extractedNeedle,
            expectedNeedle: res.expectedNeedle,
            depthTested: res.depthTested,
            contextLength: res.contextLength,
            details: res.details
          }
        };
        break;
      }
    }

    if (origPassed && !evalOutcome.isPassed) {
      falsePositives++;
      console.log(`[FIX: False Positive Fixed] ${tc.name}: Was PASS (${origScore}%), Now FAIL (0%)`);
    } else if (!origPassed && evalOutcome.isPassed) {
      falseNegatives++;
      console.log(`[FIX: False Negative Fixed] ${tc.name}: Was FAIL (${origScore}%), Now PASS (100%)`);
    }

    if (evalOutcome.isPassed) passCount++;

    // Update result in cache
    r.isPassed = evalOutcome.isPassed;
    r.score = evalOutcome.score;
    r.verifierLogs = evalOutcome.logs;
    cache.results[r.id] = r;
  }

  // Update run stats
  for (const run of Object.values(cache.runs || {})) {
    if (run.modelId === targetModelId && run.name?.includes('Level 4 & 5')) {
      run.passedTests = passCount;
      run.failedTests = results.length - passCount;
      run.avgScore = results.length > 0 ? Number((results.reduce((acc, r) => acc + r.score, 0) / results.length).toFixed(1)) : 0;
    }
  }

  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
  console.log(`\n===============================================================`);
  console.log(`Adjudication Complete for ${targetModelId}:`);
  console.log(` - Total L4/L5 Tests: ${results.length}`);
  console.log(` - Total Passed: ${passCount}/${results.length} (${((passCount/results.length)*100).toFixed(1)}%)`);
  console.log(` - False Positives Remediated: ${falsePositives}`);
  console.log(` - False Negatives Remediated: ${falseNegatives}`);
  console.log(`===============================================================\n`);

  return { total: results.length, passed: passCount, falsePositives, falseNegatives };
}

if (process.argv[1]?.endsWith('adjudicate-model.mjs')) {
  const target = process.argv[2] || 'nvidia/nemotron-3-nano-omni';
  adjudicateModelResults(target)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
