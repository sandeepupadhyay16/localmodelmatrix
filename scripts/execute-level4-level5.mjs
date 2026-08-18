import fs from 'fs';
import path from 'path';
import axios from 'axios';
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
const LM_STUDIO_URL = process.env.LOCAL_LLM_URL || 'http://127.0.0.1:1234/v1';

async function streamCompletion(modelId, messages, maxTokens = 8192, temperature = 0.1) {
  const startTime = Date.now();
  let firstTokenTime = null;
  let rawText = '';
  let reasoningText = '';
  let promptTokens = 0;
  let completionTokens = 0;
  let finishReason = 'stop';

  try {
    const resp = await axios.post(
      `${LM_STUDIO_URL}/chat/completions`,
      {
        model: modelId,
        messages,
        temperature,
        max_tokens: maxTokens,
        stream: true
      },
      {
        responseType: 'stream',
        timeout: 600000 // 10 minutes
      }
    );

    await new Promise((resolve, reject) => {
      resp.data.on('data', (chunk) => {
        const lines = chunk.toString().split('\n');
        for (const line of lines) {
          const trimmed = line.trim();
          if (!trimmed || !trimmed.startsWith('data: ')) continue;
          if (trimmed === 'data: [DONE]') {
            resolve();
            return;
          }
          try {
            const data = JSON.parse(trimmed.substring(6));
            if (data.usage) {
              promptTokens = data.usage.prompt_tokens || promptTokens;
              completionTokens = data.usage.completion_tokens || completionTokens;
            }
            const choice = data.choices?.[0];
            if (choice) {
              if (choice.finish_reason) finishReason = choice.finish_reason;
              const delta = choice.delta;
              if (delta) {
                if (!firstTokenTime) {
                  firstTokenTime = Date.now();
                }
                if (delta.reasoning_content || delta.reasoning) {
                  reasoningText += (delta.reasoning_content || delta.reasoning);
                }
                if (delta.content) {
                  rawText += delta.content;
                }
              }
            }
          } catch (_) {}
        }
      });

      resp.data.on('end', () => resolve());
      resp.data.on('error', (err) => reject(err));
    });
  } catch (err) {
    // Non-streaming fallback
    try {
      const resp = await axios.post(
        `${LM_STUDIO_URL}/chat/completions`,
        {
          model: modelId,
          messages,
          temperature,
          max_tokens: maxTokens,
          stream: false
        },
        { timeout: 600000 }
      );
      const choice = resp.data.choices?.[0];
      rawText = choice?.message?.content || '';
      reasoningText = choice?.message?.reasoning_content || '';
      finishReason = choice?.finish_reason || 'stop';
      if (resp.data.usage) {
        promptTokens = resp.data.usage.prompt_tokens || 0;
        completionTokens = resp.data.usage.completion_tokens || 0;
      }
      firstTokenTime = Date.now();
    } catch (fallbackErr) {
      throw new Error(`LM Studio completion failed: ${err.message} (fallback: ${fallbackErr.message})`);
    }
  }

  const endTime = Date.now();
  const totalLatencyMs = endTime - startTime;
  const ttftMs = firstTokenTime ? firstTokenTime - startTime : totalLatencyMs;
  if (!promptTokens) {
    promptTokens = Math.round(messages.reduce((acc, m) => acc + m.content.length / 4, 0));
  }
  if (!completionTokens) {
    completionTokens = Math.max(1, Math.round(rawText.length / 4));
  }
  const genDurationSec = (totalLatencyMs - ttftMs) / 1000;
  const tps = genDurationSec > 0 ? Number((completionTokens / genDurationSec).toFixed(1)) : Number((completionTokens / (totalLatencyMs / 1000)).toFixed(1));

  return {
    rawOutput: rawText,
    reasoningText,
    promptTokens,
    completionTokens,
    finishReason,
    executionTimeMs: totalLatencyMs,
    ttftMs,
    tps
  };
}

async function evaluateTestCase(tc, rawOutput, comp = {}) {
  const vtype = tc.verifierType;
  const vconfig = tc.verifierConfig || {};
  let evalOutcome = { isPassed: false, score: 0, logs: {} };

  const textToEvaluate = (rawOutput && rawOutput.trim().length > 0) ? rawOutput : (comp.reasoningText || '');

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
    default:
      evalOutcome = { isPassed: false, score: 0, logs: { error: `Unknown verifier type: ${vtype}` } };
  }

  // Diagnostic autopsy if failed
  let diagnostic = null;
  if (!evalOutcome.isPassed || evalOutcome.score < 100) {
    if (comp.finishReason === 'length') {
      diagnostic = {
        category: 'REASONING_BUDGET_EXHAUSTED',
        severity: 'MODEL_REASONING_FAILURE',
        categoryLabel: 'Reasoning Budget Exhausted',
        plainEnglishWhy: 'The model entered an extensive internal reasoning loop and exhausted its 8,192 token limit before completing the final answer.',
        productionRisk: 'High latency and uncompleted outputs in production when reasoning complexity exceeds generation budget.',
        suggestedPromptFix: 'Enforce concise step-by-step reasoning or increase context window if supported.',
        detectedClues: ['finish_reason === length', 'generation ceiling 8,192 tokens hit']
      };
    } else {
      diagnostic = diagnoseFailure({
        verifierType: tc.verifierType,
        verifierConfig: tc.verifierConfig,
        prompt: tc.prompt,
        expectedOutput: tc.expectedOutput,
        rawOutput: textToEvaluate,
        cleanedOutput: textToEvaluate.trim(),
        score: evalOutcome.score,
        isPassed: evalOutcome.isPassed,
        verifierLogs: evalOutcome.logs,
        executionTimeMs: comp.executionTimeMs || 0,
        outputTokens: comp.completionTokens || 0,
        finishReason: comp.finishReason || 'stop'
      });
    }
    evalOutcome.logs.diagnostic = diagnostic;
  }

  return evalOutcome;
}

export async function runModelLevel4And5(targetModelId = 'nvidia/nemotron-3-nano-omni') {
  console.log(`\n===============================================================`);
  console.log(`🚀 Starting Level 4 & Level 5 Benchmark Suite for: ${targetModelId}`);
  console.log(`===============================================================\n`);

  const cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
  const testCases = Object.values(cache.testCases || {});

  const l4Cases = testCases.filter(tc => tc.suiteId === 'suite_level-4-frontier-reasoning' || tc.stressLevel === 4);
  const l5Cases = testCases.filter(tc => tc.suiteId === 'suite_level-5-scale-long-context' || tc.stressLevel === 5);
  const allTargetCases = [...l4Cases, ...l5Cases];

  console.log(`Found ${l4Cases.length} Level 4 test cases and ${l5Cases.length} Level 5 test cases. Total: ${allTargetCases.length}`);

  const results = [];
  const runId = `run_${Date.now()}_l4l5_${targetModelId.replace(/[^a-zA-Z0-9]/g, '_')}`;

  for (let i = 0; i < allTargetCases.length; i++) {
    const tc = allTargetCases[i];
    const level = tc.stressLevel || (i < l4Cases.length ? 4 : 5);
    console.log(`\n[${i + 1}/${allTargetCases.length}] (Level ${level}) Running: ${tc.name} [${tc.verifierType}]...`);

    const messages = [];
    if (tc.systemPrompt) messages.push({ role: 'system', content: tc.systemPrompt });
    messages.push({ role: 'user', content: tc.prompt });

    try {
      const comp = await streamCompletion(targetModelId, messages, 8192, 0.1);
      const evalRes = await evaluateTestCase(tc, comp.rawOutput, comp);

      const resultId = `tr_${Date.now()}_${Math.random().toString(36).substring(7)}`;
      const resultRecord = {
        id: resultId,
        runId,
        testCaseId: tc.id,
        modelId: targetModelId,
        prompt: tc.prompt,
        rawOutput: comp.rawOutput,
        cleanedOutput: comp.rawOutput.trim(),
        isPassed: evalRes.isPassed,
        score: evalRes.score,
        executionTimeMs: comp.executionTimeMs,
        ttftMs: comp.ttftMs,
        tps: comp.tps,
        promptTokens: comp.promptTokens,
        outputTokens: comp.completionTokens,
        finishReason: comp.finishReason,
        reasoningText: comp.reasoningText || null,
        verifierLogs: evalRes.logs,
        error: evalRes.error || null,
        createdAt: new Date().toISOString(),
        testCase: {
          name: tc.name,
          category: tc.category,
          verifierType: tc.verifierType,
          stressLevel: level,
          whyThisTestMatters: tc.whyThisTestMatters,
          productionImplication: tc.productionImplication
        }
      };

      console.log(`  -> Verdict: ${evalRes.isPassed ? '✔ PASS' : '✗ FAIL'} (${evalRes.score}%) | Latency: ${comp.executionTimeMs}ms | TPS: ${comp.tps} | Tokens: ${comp.completionTokens}`);
      if (!evalRes.isPassed) {
        console.log(`     Details: ${evalRes.logs.details || JSON.stringify(evalRes.logs)}`);
      }

      results.push(resultRecord);

      // Clean up any existing duplicate test case result for this model in cache
      for (const [key, r] of Object.entries(cache.results || {})) {
        if (r.testCaseId === tc.id && (r.modelId === targetModelId || r.modelKey === targetModelId)) {
          delete cache.results[key];
        }
      }
      cache.results[resultId] = resultRecord;

    } catch (err) {
      console.error(`  -> ERROR executing test '${tc.name}':`, err.message);
      const failedResult = {
        id: `tr_${Date.now()}_err`,
        runId,
        testCaseId: tc.id,
        modelId: targetModelId,
        prompt: tc.prompt,
        rawOutput: `[ERROR]: ${err.message}`,
        cleanedOutput: `[ERROR]: ${err.message}`,
        isPassed: false,
        score: 0,
        executionTimeMs: 0,
        ttftMs: 0,
        tps: 0,
        promptTokens: 0,
        outputTokens: 0,
        finishReason: 'error',
        verifierLogs: { error: err.message, isBackendFailure: true },
        error: err.message,
        createdAt: new Date().toISOString(),
        testCase: {
          name: tc.name,
          category: tc.category,
          verifierType: tc.verifierType,
          stressLevel: level
        }
      };
      results.push(failedResult);
      cache.results[failedResult.id] = failedResult;
    }
  }

  // Create BenchmarkRun record
  const passCount = results.filter(r => r.isPassed).length;
  const avgScore = results.length > 0 ? Number((results.reduce((acc, r) => acc + r.score, 0) / results.length).toFixed(1)) : 0;
  const avgLatency = results.length > 0 ? Math.round(results.reduce((acc, r) => acc + r.executionTimeMs, 0) / results.length) : 0;
  const avgTps = results.length > 0 ? Number((results.reduce((acc, r) => acc + r.tps, 0) / results.length).toFixed(1)) : 0;
  const avgTtft = results.length > 0 ? Math.round(results.reduce((acc, r) => acc + r.ttftMs, 0) / results.length) : 0;

  cache.runs[runId] = {
    id: runId,
    name: `Benchmark - ${targetModelId} (Level 4 & 5)`,
    modelId: targetModelId,
    status: 'COMPLETED',
    totalTests: results.length,
    passedTests: passCount,
    failedTests: results.length - passCount,
    avgScore,
    avgLatencyMs: avgLatency,
    avgTps,
    avgTtftMs: avgTtft,
    startedAt: new Date().toISOString(),
    completedAt: new Date().toISOString()
  };

  fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 2), 'utf-8');
  console.log(`\n✔ Saved ${results.length} test results to store_cache.json for ${targetModelId}.`);
  console.log(`Score: ${avgScore}% | Passed: ${passCount}/${results.length} | Avg TPS: ${avgTps}`);
  return { results, summary: cache.runs[runId] };
}

if (process.argv[1]?.endsWith('execute-level4-level5.mjs')) {
  const target = process.argv[2] || 'nvidia/nemotron-3-nano-omni';
  runModelLevel4And5(target)
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('Fatal execution error:', err);
      process.exit(1);
    });
}
