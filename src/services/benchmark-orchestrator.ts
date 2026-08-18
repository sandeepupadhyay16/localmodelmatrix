import { EventEmitter } from 'events';
import { getPrisma, isDbConnected, fallbackStore, saveCacheToDisk } from '../utils/db.js';
import { lmStudioClient } from './lm-studio.js';
import { runCodeSandbox } from '../evaluators/code-sandbox.js';
import { evaluateMath } from '../evaluators/math-verifier.js';
import { evaluateJson } from '../evaluators/json-validator.js';
import { evaluateIFEval } from '../evaluators/ifeval-verifier.js';
import { evaluateSemantic } from '../evaluators/semantic-verifier.js';
import { evaluateNIAH } from '../evaluators/niah-engine.js';
import { evaluateKnowledgeGraph } from '../evaluators/kg-verifier.js';
import { evaluateRAG } from '../evaluators/rag-evaluator.js';
import { aggregateConsensus, parseJudgeResponse, DEFAULT_RUBRICS } from '../evaluators/consensus-judge.js';
import { diagnoseFailure } from '../evaluators/failure-diagnostics.js';
import { logger } from '../utils/logger.js';
import { computeRecommendations } from './recommendation-engine.js';
import { DEFAULT_TEST_SUITES } from './default-suites.js';

export interface SSEEvent {
  type: 'RUN_START' | 'TEST_START' | 'TOKEN_STREAM' | 'TEST_COMPLETE' | 'RUN_COMPLETE' | 'ERROR' | 'BATCH_CANCELLED' | 'LOG';
  data: Record<string, any>;
}

export class BenchmarkOrchestrator extends EventEmitter {
  private activeRuns: Map<string, { isCancelled: boolean }> = new Map();
  private isBatchCancelled: boolean = false;

  /**
   * Broadcast an SSE event to any listening web clients
   */
  public emitEvent(event: SSEEvent) {
    this.emit('benchmark_event', event);
  }

  /**
   * Run a benchmark suite against a model with auto-loading
   */
  public async executeBenchmarkRun(
    modelInput: string,
    suiteId?: string,
    customTestCases?: any[],
    autoManageVRAM: boolean = true,
    judgeModelId?: string
  ): Promise<any> {
    const runId = `run_${Date.now()}_${Math.random().toString(36).substring(7)}`;
    this.activeRuns.set(runId, { isCancelled: false });

    // CRITICAL: Resolve modelInput (which could be a DB UUID, display name, or LMS key)
    // to the actual LMS model key and database foreign key
    let modelId = modelInput;
    let dbModelId = modelInput;

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const existing = await prisma.model.findFirst({
          where: { OR: [{ id: modelInput }, { modelId: modelInput }, { name: modelInput }] }
        });
        if (existing) {
          dbModelId = existing.id;
          modelId = existing.modelId || existing.name || modelInput;
        } else {
          const created = await prisma.model.create({
            data: {
              id: modelInput,
              modelId: modelInput,
              name: modelInput.split('/').pop() || modelInput,
              isLoadedInLMS: true
            }
          });
          dbModelId = created.id;
          modelId = created.modelId || modelInput;
        }
      } catch (_) {}
    } else {
      const fbModel = fallbackStore.models.get(modelInput);
      if (fbModel) {
        dbModelId = fbModel.id || modelInput;
        modelId = fbModel.modelId || fbModel.name || modelInput;
      }
    }

    logger.benchmark(`Starting Benchmark Run: ${runId} for candidate model: '${modelId}' (DB ID: ${dbModelId}, Judge: ${judgeModelId || 'Deterministic / Auto'})`);

    // Fetch test cases to execute
    let testCasesToRun: any[] = [];
    if (customTestCases && customTestCases.length > 0) {
      testCasesToRun = customTestCases;
    } else if (suiteId) {
      testCasesToRun = await this.fetchSuiteTestCases(suiteId);
    } else {
      testCasesToRun = await this.fetchAllTestCases();
    }

    if (testCasesToRun.length === 0) {
      throw new Error('No test cases found to execute in benchmark suite.');
    }

    // Auto-load model into LM Studio with recommended settings and parallel: 1
    if (autoManageVRAM) {
      this.emitEvent({
        type: 'RUN_START',
        data: { runId, modelId, totalTests: testCasesToRun.length, message: `Loading ${modelId} with recommended LM Studio settings (parallel=1)...` }
      });
      const loadSuccess = await lmStudioClient.loadModel(modelId, { parallel: 1 });
      if (!loadSuccess) {
        logger.error(`Failed to load model '${modelId}' into LM Studio.`);
      }
    }

    let validDbSuiteId: string | null = null;
    if (suiteId && isDbConnected()) {
      try {
        const prisma = getPrisma();
        const foundSuite = await prisma.testSuite.findFirst({
          where: { OR: [{ id: suiteId }, { slug: suiteId.replace(/^suite_/, '') }] }
        });
        if (foundSuite) validDbSuiteId = foundSuite.id;
      } catch (_) {}
    }

    const runRecord: any = {
      id: runId,
      name: `Benchmark - ${modelId} (${new Date().toLocaleDateString()})`,
      modelId: dbModelId,
      suiteId: validDbSuiteId,
      status: 'RUNNING',
      totalTests: testCasesToRun.length,
      passedTests: 0,
      failedTests: 0,
      avgScore: 0,
      avgLatencyMs: 0,
      avgTps: 0,
      avgTtftMs: 0,
      startedAt: new Date()
    };

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        await prisma.benchmarkRun.create({ data: runRecord });
      } catch (err: any) {
        fallbackStore.runs.set(runId, runRecord);
        saveCacheToDisk();
      }
    } else {
      fallbackStore.runs.set(runId, runRecord);
      saveCacheToDisk();
    }

    this.emitEvent({
      type: 'RUN_START',
      data: {
        runId,
        modelId,
        totalTests: testCasesToRun.length,
        suiteId: suiteId || 'all_suites',
        startedAt: runRecord.startedAt
      }
    });

    const results: any[] = [];
    let passedCount = 0;
    let failedCount = 0;
    let totalScore = 0;
    let totalLatency = 0;
    let totalTps = 0;
    let totalTtft = 0;
    let consecutiveLmsErrors = 0;

    for (let i = 0; i < testCasesToRun.length; i++) {
      if (this.activeRuns.get(runId)?.isCancelled) {
        logger.warn(`Benchmark Run ${runId} was cancelled by user. Halting execution.`);
        break;
      }

      const tc = testCasesToRun[i];
      const testResultId = `tr_${Date.now()}_${Math.random().toString(36).substring(7)}`;

      this.emitEvent({
        type: 'TEST_START',
        data: {
          runId,
          testIndex: i + 1,
          totalTests: testCasesToRun.length,
          testCaseId: tc.id,
          testName: tc.name,
          category: tc.category,
          verifierType: tc.verifierType
        }
      });

      // Multimodal Vision Check:
      if (tc.verifierType === 'MULTIMODAL_IMAGE_MATCH') {
        const hasVisionSupport = lmStudioClient.supportsVision(modelId);
        if (!hasVisionSupport) {
          logger.warn(`Model '${modelId}' does not support vision processing. Failing test case '${tc.name}'.`);
          const incompOutcome = {
            isPassed: false,
            score: 0,
            details: `Vision Incompatibility: Model '${modelId}' is a text-only LLM and lacks multimodal image vision encoders.`,
            rawVerdict: 'FAIL (VISION_UNSUPPORTED)',
            logs: { error: 'Architecture does not support image inputs', isVisionIncompatible: true }
          };

          const failedResult: any = {
            id: testResultId,
            runId,
            testCaseId: tc.id,
            modelId: dbModelId,
            score: 0,
            isPassed: false,
            rawOutput: `[INCOMPATIBLE]: ${modelId} does not support vision or multimodal image inputs (Text-Only Architecture).`,
            executionTimeMs: 0,
            ttftMs: 0,
            tps: 0,
            verifierLogs: incompOutcome,
            testCase: tc,
            model: { id: dbModelId, modelId }
          };
          results.push(failedResult);
          failedCount++;

          if (isDbConnected()) {
            try {
              const prisma = getPrisma();
              await prisma.testResult.create({
                data: {
                  id: testResultId,
                  runId,
                  testCaseId: tc.id,
                  modelId: dbModelId,
                  prompt: tc.prompt,
                  score: 0,
                  isPassed: false,
                  rawOutput: failedResult.rawOutput,
                  executionTimeMs: 0,
                  ttftMs: 0,
                  tps: 0,
                  verifierLogs: incompOutcome
                }
              });
            } catch (_) {}
          }

          this.emitEvent({
            type: 'TEST_COMPLETE',
            data: { runId, testIndex: i + 1, totalTests: testCasesToRun.length, result: failedResult }
          });
          continue;
        }
      }

      // Prepare prompt & messages
      const messages: Array<{ role: string; content: string }> = [];
      if (tc.systemPrompt) {
        messages.push({ role: 'system', content: tc.systemPrompt });
      }
      messages.push({ role: 'user', content: tc.prompt });

      // Standard Unified TTFT Watchdog across all models:
      // Standardized to 600,000ms (10 minutes) across both reasoning and non-reasoning models
      // to give ample time for prompt evaluation, KV allocation, and chain-of-thought initialization on local hardware.
      const taskTtft = 600000;

      // Stream generation from LM Studio
      let modelOutput = '';
      let completion = await lmStudioClient.streamChatCompletion(
        modelId,
        messages,
        {
          onChunk: (chunk, fullText) => {
            modelOutput = fullText;
            this.emitEvent({
              type: 'TOKEN_STREAM',
              data: { runId, testCaseId: tc.id, chunk, fullText }
            });
          }
        },
        { temperature: 0.1, max_tokens: 8192, firstTokenTimeoutMs: taskTtft }
      );

      modelOutput = completion.text || completion.reasoningText || '';
      let metrics = completion.metrics;

      // Check if model output is an explicit LM Studio request/connection error
      let isLmsBackendError =
        modelOutput.startsWith('[ERROR: LM Studio request failed') ||
        modelOutput.includes('ECONNREFUSED') ||
        modelOutput.includes('Model does not exist') ||
        modelOutput.includes('RPC Error');

      // =========================================================================
      // 2. IN-FLIGHT SELF-HEALING CIRCUIT BREAKER (VRAM Flush & Synchronized Retry)
      // =========================================================================
      // If the model produced any output tokens/text/reasoning, it is a valid generation run.
      // Self-healing should ONLY trigger if the engine truly stalled with 0 tokens or a backend crash.
      const hasGeneratedText = Boolean(
        (modelOutput && modelOutput.trim().length > 0 && modelOutput !== 'No output recorded') ||
        (completion.reasoningText && completion.reasoningText.trim().length > 0) ||
        metrics.completionTokens > 0
      ) && !isLmsBackendError;

      const isZeroTokenFail = !hasGeneratedText && (metrics.tokensPerSecond === 0 || !modelOutput || modelOutput.trim() === '' || modelOutput === 'No output recorded');

      if ((isZeroTokenFail || isLmsBackendError) && autoManageVRAM) {
        logger.warn(`[SELF-HEALING] Test '${tc.name}' stalled with 0 tokens or backend error. Performing single synchronized VRAM recovery & retry...`);
        this.emitEvent({
          type: 'LOG',
          data: { runId, message: `🔄 Stalled execution on '${tc.name}'. Pausing to cycle VRAM & retry test once...` }
        });

        // Synchronously unload and reload (lmStudioClient dynamically polls until VRAM is fully loaded & stabilized)
        await lmStudioClient.unloadModel(modelId);
        await lmStudioClient.loadModel(modelId, { parallel: 1 });

        // Re-dispatch this single test case exactly once
        let retryOutput = '';
        try {
          const retryCompletion = await lmStudioClient.streamChatCompletion(
            modelId,
            messages,
            {
              onChunk: (chunk, fullText) => {
                retryOutput = fullText;
                this.emitEvent({
                  type: 'TOKEN_STREAM',
                  data: { runId, testCaseId: tc.id, chunk, fullText }
                });
              }
            },
            { temperature: 0.1, max_tokens: 8192, firstTokenTimeoutMs: taskTtft }
          );

          const effectiveRetryText = retryCompletion.text || retryCompletion.reasoningText || '';
          if (effectiveRetryText && effectiveRetryText.trim().length > 0 && !effectiveRetryText.startsWith('[ERROR: LM Studio')) {
            logger.success(`[SELF-HEALING] Retry succeeded for '${tc.name}' (${retryCompletion.metrics.tokensPerSecond.toFixed(1)} tok/s)!`);
            modelOutput = effectiveRetryText;
            metrics = retryCompletion.metrics;
            isLmsBackendError = false;
          } else {
            logger.warn(`[SELF-HEALING] Retry for '${tc.name}' completed with empty output. Proceeding to evaluation.`);
            modelOutput = effectiveRetryText || 'No output recorded';
            metrics = retryCompletion.metrics;
          }
        } catch (retryExecErr: any) {
          logger.error(`[SELF-HEALING] Single retry attempt concluded: ${retryExecErr.message}`);
          modelOutput = `[ERROR: LM Studio request failed for ${modelId}: ${retryExecErr.message}]`;
        }
      }

      let evalOutcome: any;
      if (isLmsBackendError) {
        consecutiveLmsErrors++;
        evalOutcome = {
          isPassed: false,
          score: 0,
          details: `Backend execution failure: ${modelOutput}`,
          rawVerdict: 'FAIL (LM_STUDIO_BACKEND_ERROR)',
          logs: { error: modelOutput, isBackendFailure: true }
        };
      } else {
        consecutiveLmsErrors = 0;
        // Execute appropriate Zero-Hallucination Evaluator
        evalOutcome = await this.evaluateOutput(tc.verifierType, tc.verifierConfig, modelOutput, tc.prompt);
        if (!evalOutcome.logs) evalOutcome.logs = {};
        evalOutcome.logs.finishReason = completion.finishReason || 'stop';
        if (completion.reasoningText) {
          evalOutcome.logs.reasoningText = completion.reasoningText;
        }
      }

      // Runtime Data Integrity Guard: Ensure isPassed and score never contradict verifier outcome
      let isPassed = Boolean(evalOutcome.isPassed);
      let score = typeof evalOutcome.score === 'number' ? evalOutcome.score : (isPassed ? 100 : 0);

      const logDetails = String(evalOutcome.logs?.details || '').toLowerCase();
      if (logDetails.includes('mismatch') && isPassed) {
        logger.error(`[INTEGRITY GUARD] Detected mismatch in verifier logs but isPassed=true for test '${tc.name}'. Forcing isPassed=false, score=0.`);
        isPassed = false;
        score = 0;
        evalOutcome.isPassed = false;
        evalOutcome.score = 0;
      }

      // Automated 7-Factor Failure Diagnostic & Autopsy
      let diagnostic = null;
      if (!isPassed || score < 100) {
        diagnostic = diagnoseFailure({
          verifierType: tc.verifierType,
          verifierConfig: tc.verifierConfig,
          prompt: tc.prompt,
          expectedOutput: tc.expectedOutput,
          rawOutput: modelOutput,
          cleanedOutput: modelOutput.trim(),
          score,
          isPassed,
          verifierLogs: evalOutcome.logs,
          executionTimeMs: metrics.totalLatencyMs,
          outputTokens: metrics.completionTokens,
          finishReason: completion.finishReason
        });

        if (evalOutcome.logs) {
          evalOutcome.logs.diagnostic = diagnostic;
        } else {
          evalOutcome.logs = { diagnostic };
        }
      }

      if (isPassed) passedCount++;
      else failedCount++;

      totalScore += score;
      totalLatency += metrics.totalLatencyMs;
      totalTps += metrics.tokensPerSecond;
      totalTtft += metrics.ttftMs;

      logger.info(`Result [${i + 1}/${testCasesToRun.length}]: ${isPassed ? '✔ PASS' : '✗ FAIL'} (${score}%) | Latency: ${metrics.totalLatencyMs}ms | TPS: ${metrics.tokensPerSecond} | Finish: ${completion.finishReason || 'stop'}`);

      const resultRecord: any = {
        id: testResultId,
        runId,
        testCaseId: tc.id || `tc_${i}`,
        modelId,
        prompt: tc.prompt,
        rawOutput: modelOutput,
        cleanedOutput: modelOutput.trim(),
        isPassed,
        score,
        executionTimeMs: metrics.totalLatencyMs,
        ttftMs: metrics.ttftMs,
        tps: metrics.tokensPerSecond,
        promptTokens: metrics.promptTokens,
        outputTokens: metrics.completionTokens,
        finishReason: completion.finishReason || 'stop',
        reasoningText: completion.reasoningText || null,
        verifierLogs: evalOutcome.logs,
        error: evalOutcome.error || null,
        createdAt: new Date(),
        testCase: {
          name: tc.name,
          category: tc.category,
          verifierType: tc.verifierType,
          stressLevel: tc.stressLevel,
          whyThisTestMatters: tc.whyThisTestMatters,
          productionImplication: tc.productionImplication
        }
      };

      // Delete any prior duplicate / faulty result for this (testCaseId, modelId) in fallback store
      for (const [key, r] of fallbackStore.results.entries()) {
        if ((r.testCaseId === tc.id || (r.prompt && r.prompt === tc.prompt)) &&
            (r.modelId === dbModelId || r.modelId === modelId || r.modelKey === modelId)) {
          fallbackStore.results.delete(key);
        }
      }

      results.push(resultRecord);
      fallbackStore.results.set(testResultId, resultRecord);
      saveCacheToDisk();

      if (isDbConnected()) {
        try {
          const prisma = getPrisma();
          // Ensure testCase exists in DB
          const existingTc = await prisma.testCase.findUnique({ where: { id: tc.id } });
          if (!existingTc && validDbSuiteId) {
            await prisma.testCase.create({
              data: {
                id: tc.id,
                suiteId: validDbSuiteId,
                name: tc.name,
                category: tc.category,
                prompt: tc.prompt,
                systemPrompt: tc.systemPrompt || null,
                expectedOutput: tc.expectedOutput || null,
                verifierType: tc.verifierType,
                verifierConfig: tc.verifierConfig || {}
              }
            }).catch(() => {});
          }

          // Clean up any prior faulty record for this model & test case
          await prisma.testResult.deleteMany({
            where: {
              testCaseId: tc.id,
              OR: [{ modelId: dbModelId }, { model: { modelId } }, { model: { name: modelId } }]
            }
          }).catch(() => {});

          if (existingTc || validDbSuiteId) {
            await prisma.testResult.create({
              data: {
                id: testResultId,
                runId,
                testCaseId: tc.id,
                modelId: dbModelId,
                prompt: tc.prompt,
                rawOutput: modelOutput,
                cleanedOutput: modelOutput.trim(),
                isPassed,
                score,
                executionTimeMs: metrics.totalLatencyMs,
                ttftMs: metrics.ttftMs,
                tps: metrics.tokensPerSecond,
                promptTokens: metrics.promptTokens,
                outputTokens: metrics.completionTokens,
                verifierLogs: evalOutcome.logs,
                error: evalOutcome.error || null
              }
            });
          }
        } catch (_) {}
      }

      this.emitEvent({
        type: 'TEST_COMPLETE',
        data: {
          runId,
          testIndex: i + 1,
          totalTests: testCasesToRun.length,
          result: resultRecord
        }
      });

      // Circuit Breaker: If 3 consecutive tests fail due to LM Studio backend disconnection, abort run immediately
      if (consecutiveLmsErrors >= 3) {
        logger.error(`Aborting benchmark run '${runId}' for '${modelId}' due to 3 consecutive LM Studio backend connection errors.`);
        runRecord.status = 'FAILED';
        this.emitEvent({
          type: 'TOKEN_STREAM',
          data: {
            runId,
            testCaseId: tc.id,
            chunk: `\n\n🚨 [CRITICAL BACKEND ERROR]: 3 consecutive test requests failed to communicate with LM Studio. The engine may have crashed or run out of memory. Aborting run '${runId}' to protect benchmark integrity.\n`
          }
        });
        break;
      }
    }

    // =========================================================================
    // PHASE 2: JUDGE LLM EVALUATION (Optional — Default is None / Deterministic Only)
    // =========================================================================
    const activeState = this.activeRuns.get(runId);
    const testsRequiringJudge = results.filter(
      r => r.testCase?.verifierType === 'CONSENSUS_JUDGE' || r.testCase?.verifierType === 'LLM_RUBRIC' || r.testCase?.category === 'General Quality'
    );

    const isJudgeEnabled = judgeModelId && judgeModelId !== 'none' && judgeModelId !== 'None' && judgeModelId !== 'auto' && judgeModelId !== modelId;

    if (isJudgeEnabled && !activeState?.isCancelled && testsRequiringJudge.length > 0) {
      this.emitEvent({
        type: 'TOKEN_STREAM',
        data: {
          runId,
          testCaseId: 'phase2_judge',
          chunk: `\n\n==============================================\n[PHASE 2: JUDGE LLM EVALUATION]\nUnloading candidate model '${modelId}' to free memory...\nLoading Judge LLM '${judgeModelId}' for ${testsRequiringJudge.length} qualitative test(s)...\n==============================================\n`
        }
      });

      logger.info(`[PHASE 2] Unloading candidate '${modelId}' and loading Judge LLM '${judgeModelId}' for ${testsRequiringJudge.length} qualitative tests...`);
      await lmStudioClient.unloadModel(modelId);
      await new Promise(r => setTimeout(r, 1500)); // Memory cool-down buffer

      const judgeLoaded = await lmStudioClient.loadModel(judgeModelId, { parallel: 1 });
      if (judgeLoaded) {
        // Grade open-ended & subjective responses only
        for (let j = 0; j < testsRequiringJudge.length; j++) {
          if (this.activeRuns.get(runId)?.isCancelled) break;
          const res = testsRequiringJudge[j];

          this.emitEvent({
            type: 'TOKEN_STREAM',
            data: {
              runId,
              testCaseId: res.testCaseId,
              chunk: `\n\n[Judge LLM Review]: Evaluating qualitative test #${j + 1}/${testsRequiringJudge.length} (${res.testCase?.name})...\n`
            }
          });

          const judgePrompt = `You are an expert AI Benchmark Judge. Evaluate the following candidate model output for correctness, depth, structure, and adherence to instructions.\n\nPrompt:\n${res.prompt}\n\nCandidate Output:\n${res.rawOutput}\n\nOutput your evaluation as JSON with format: {"score": 0-100, "factuality": 0-100, "completeness": 0-100, "clarity": 0-100, "justification": "summary"}`;

          try {
            const judgeResp = await lmStudioClient.streamChatCompletion(
              judgeModelId,
              [{ role: 'user', content: judgePrompt }],
              {
                onChunk: (chunk) => {
                  this.emitEvent({
                    type: 'TOKEN_STREAM',
                    data: { runId, testCaseId: res.testCaseId, chunk }
                  });
                }
              },
              { temperature: 0.1, max_tokens: 1024 }
            );

            const parsed = parseJudgeResponse(judgeResp.text, DEFAULT_RUBRICS, judgeModelId);
            if (parsed && typeof parsed.overallScore === 'number') {
              res.judgeScore = parsed.overallScore;
              res.judgeJustification = parsed.rationale;
              res.verifierLogs = {
                ...res.verifierLogs,
                judgeEvaluation: parsed
              };
            }
          } catch (jErr: any) {
            logger.warn(`Judge evaluation failed for test ${j + 1}: ${jErr.message}`);
          }
        }

        logger.info(`[PHASE 2 Complete] Unloading Judge LLM '${judgeModelId}' from memory...`);
        await lmStudioClient.unloadModel(judgeModelId);
        await new Promise(r => setTimeout(r, 1000));
      }
    }

    const testCount = results.length || 1;
    if (runRecord.status !== 'CANCELLED' && runRecord.status !== 'FAILED') {
      runRecord.status = 'COMPLETED';
    }
    runRecord.passedTests = passedCount;
    runRecord.failedTests = failedCount;
    runRecord.avgScore = Number((totalScore / testCount).toFixed(1));
    runRecord.avgLatencyMs = Number((totalLatency / testCount).toFixed(0));
    runRecord.avgTps = Number((totalTps / testCount).toFixed(1));
    runRecord.avgTtftMs = Number((totalTtft / testCount).toFixed(0));
    runRecord.completedAt = new Date();

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        await prisma.benchmarkRun.update({
          where: { id: runId },
          data: {
            status: runRecord.status,
            passedTests: runRecord.passedTests,
            failedTests: runRecord.failedTests,
            avgScore: runRecord.avgScore,
            avgLatencyMs: runRecord.avgLatencyMs,
            avgTps: runRecord.avgTps,
            avgTtftMs: runRecord.avgTtftMs,
            completedAt: runRecord.completedAt
          }
        });
      } catch (_) {}
    }

    fallbackStore.runs.set(runId, runRecord);
    saveCacheToDisk();

    this.activeRuns.delete(runId);

    this.emitEvent({
      type: 'RUN_COMPLETE',
      data: { run: runRecord, resultsCount: results.length }
    });

    logger.success(`Benchmark Run Complete: ${runId} | Score: ${runRecord.avgScore}% | Pass: ${passedCount}/${testCasesToRun.length}`);

    return { run: runRecord, results };
  }

  /**
   * Check if a model already has completed test results/runs for a suite
   */
  public async isModelAlreadyEvaluated(
    modelId: string,
    suiteId?: string
  ): Promise<{ evaluated: boolean; totalTests: number; avgScore: number }> {
    const targetNorm = (modelId || '').toLowerCase().replace(/^(google|meta|meta-llama|qwen|openai|deepseek|prism-ml|allenai)\//i, '').replace(/[^a-z0-9]/g, '');

    // 1. Check PostgreSQL if connected
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const runs = await prisma.benchmarkRun.findMany({
          where: {
            OR: [
              { modelId },
              { model: { modelId } },
              { model: { name: { contains: modelId.split('/').pop() || modelId, mode: 'insensitive' } } }
            ]
          },
          include: { testResults: true }
        });

        const matchingRuns = runs.filter(r => {
          if (!r.testResults || r.testResults.length === 0) return false;
          if (suiteId && suiteId !== 'all' && r.suiteId && r.suiteId !== suiteId && !r.suiteId.includes(suiteId.replace(/^suite_/, ''))) {
            return false;
          }
          return true;
        });

        if (matchingRuns.length > 0) {
          const latest = matchingRuns[matchingRuns.length - 1];
          return { evaluated: true, totalTests: latest.testResults.length, avgScore: latest.avgScore };
        }
      } catch (_) {}
    }

    // 2. Check fallbackStore runs
    const allRuns = Array.from(fallbackStore.runs.values());
    const matchingFallbackRuns = allRuns.filter(r => {
      const rModelId = (r.modelId || '').toLowerCase().replace(/^(google|meta|meta-llama|qwen|openai|deepseek|prism-ml|allenai)\//i, '').replace(/[^a-z0-9]/g, '');
      if (rModelId !== targetNorm && !rModelId.includes(targetNorm) && !targetNorm.includes(rModelId)) return false;
      if (suiteId && suiteId !== 'all' && r.suiteId && r.suiteId !== suiteId && !r.suiteId.includes(suiteId.replace(/^suite_/, ''))) {
        return false;
      }
      return (r.totalTests || 0) > 0 || (r.avgScore || 0) > 0;
    });

    if (matchingFallbackRuns.length > 0) {
      const latest = matchingFallbackRuns[matchingFallbackRuns.length - 1];
      return { evaluated: true, totalTests: latest.totalTests || 0, avgScore: latest.avgScore || 0 };
    }

    // 3. Check individual test results in fallbackStore
    const allResults = Array.from(fallbackStore.results.values());
    const modelResults = allResults.filter(r => {
      const rModelId = (r.modelId || r.model?.modelId || '').toLowerCase().replace(/^(google|meta|meta-llama|qwen|openai|deepseek|prism-ml|allenai)\//i, '').replace(/[^a-z0-9]/g, '');
      return rModelId === targetNorm || rModelId.includes(targetNorm) || targetNorm.includes(rModelId);
    });

    if (modelResults.length > 0) {
      const avg = modelResults.reduce((a, b) => a + (b.score || 0), 0) / modelResults.length;
      return { evaluated: true, totalTests: modelResults.length, avgScore: Number(avg.toFixed(1)) };
    }

    return { evaluated: false, totalTests: 0, avgScore: 0 };
  }

  /**
   * Sequentially benchmark multiple models (Auto load -> Test -> Auto unload)
   * Skips models that already have completed benchmark evaluations unless skipCompleted=false
   */
  public async executeBatchRun(
    modelIds: string[],
    suiteId?: string,
    judgeModelId?: string,
    skipCompleted: boolean = true
  ): Promise<any[]> {
    this.isBatchCancelled = false;
    logger.benchmark(`Starting Unattended Batch Sweep for ${modelIds.length} models (skipCompleted: ${skipCompleted}).`);
    const batchResults = [];
    let skippedCount = 0;

    for (let i = 0; i < modelIds.length; i++) {
      if (this.isBatchCancelled) {
        logger.warn(`Batch sweep aborted by user. Skipping remaining ${modelIds.length - i} models.`);
        this.emitEvent({
          type: 'BATCH_CANCELLED',
          data: { remainingModels: modelIds.slice(i), message: 'Batch benchmark aborted by user.' }
        });
        break;
      }

      const modelId = modelIds[i];

      // Check if tests have already been performed for this model
      if (skipCompleted) {
        const check = await this.isModelAlreadyEvaluated(modelId, suiteId);
        if (check.evaluated && check.totalTests > 0) {
          skippedCount++;
          logger.info(`[BATCH SKIP ${i + 1}/${modelIds.length}] Skipping ${modelId} — Already evaluated (${check.totalTests} tests completed, score: ${check.avgScore}%).`);
          this.emitEvent({
            type: 'TOKEN_STREAM',
            data: {
              runId: 'batch_skip',
              testCaseId: 'batch_skip',
              chunk: `⏩ [SKIPPED] Model '${modelId}' already has completed benchmark results (${check.totalTests} tests, ${check.avgScore}% score). Skipping to save compute.\n\n`
            }
          });
          continue;
        }
      }

      // Health check LM Studio before attempting to load/evaluate next model
      let healthy = await lmStudioClient.isServerHealthy();
      if (!healthy) {
        logger.warn(`[BATCH] LM Studio server is not responding. Waiting 10s for recovery...`);
        await new Promise(r => setTimeout(r, 10000));
        healthy = await lmStudioClient.isServerHealthy();
        if (!healthy) {
          logger.error(`[BATCH ABORT] LM Studio server is unreachable at ${lmStudioClient.getBaseUrl()}. Halting batch sweep to prevent invalid runs.`);
          this.emitEvent({
            type: 'TOKEN_STREAM',
            data: {
              runId: 'batch_halted',
              testCaseId: 'batch_halted',
              chunk: `\n\n🚨 [BATCH HALTED]: LM Studio server is unreachable. Halting batch queue to prevent running out of memory or recording corrupted scores.\n`
            }
          });
          break;
        }
      }

      logger.info(`[BATCH ${i + 1}/${modelIds.length}] Evaluating ${modelId}...`);

      try {
        const runRes = await this.executeBenchmarkRun(modelId, suiteId, undefined, true, judgeModelId);
        batchResults.push(runRes);
      } catch (err: any) {
        logger.error(`Batch run failed for model ${modelId}:`, err.message);
      }

      // If aborted during the run, do not proceed to next model
      if (this.isBatchCancelled) {
        logger.warn(`Batch sweep aborted after evaluating ${modelId}. Exiting queue.`);
        this.emitEvent({
          type: 'BATCH_CANCELLED',
          data: { message: 'Batch queue aborted by user.' }
        });
        break;
      }

      // Unload from VRAM before loading next model
      if (i < modelIds.length - 1) {
        logger.info(`Unloading ${modelId} to free VRAM for next model...`);
        await lmStudioClient.unloadModel(modelId);
        await new Promise(r => setTimeout(r, 1500));
      }
    }

    if (!this.isBatchCancelled) {
      logger.success(`✔ Batch sweep complete! Evaluated ${batchResults.length} models (${skippedCount} skipped as already completed).`);
      this.emitEvent({
        type: 'TOKEN_STREAM',
        data: {
          runId: 'batch_complete',
          testCaseId: 'batch_complete',
          chunk: `\n🎉 [BATCH SWEEP COMPLETE] Evaluated ${batchResults.length} models (${skippedCount} skipped as already tested).\n`
        }
      });
    }
    return batchResults;
  }

  public cancelRun(runId?: string) {
    this.isBatchCancelled = true;
    if (runId) {
      const run = this.activeRuns.get(runId);
      if (run) {
        run.isCancelled = true;
        logger.warn(`Cancelling benchmark run: ${runId}`);
      }
    } else {
      // Cancel all active runs
      for (const [id, run] of this.activeRuns.entries()) {
        run.isCancelled = true;
        logger.warn(`Cancelling active benchmark run: ${id}`);
      }
    }

    this.emitEvent({
      type: 'BATCH_CANCELLED',
      data: { runId: runId || 'all', message: 'All active and queued benchmark runs cancelled.' }
    });

    lmStudioClient.unloadModel().catch(() => {});
  }

  private async evaluateOutput(
    verifierType: string,
    config: any,
    output: string,
    userPrompt: string
  ): Promise<{ isPassed: boolean; score: number; logs: any; error?: string }> {
    switch (verifierType) {
      case 'CODE_SANDBOX': {
        const res = await runCodeSandbox(output, config);
        return {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            language: config.language,
            extractedCode: res.extractedCode,
            stdout: res.stdout,
            stderr: res.stderr,
            executionTimeMs: res.executionTimeMs
          },
          error: res.error
        };
      }

      case 'MATH_EXACT': {
        const res = evaluateMath(output, config);
        return {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            extractedAnswer: res.extractedAnswer,
            expectedAnswer: res.expectedAnswer,
            details: res.details
          }
        };
      }

      case 'JSON_SCHEMA': {
        const res = evaluateJson(output, config);
        return {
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
      }

      case 'IFEVAL_RULES': {
        const res = evaluateIFEval(output, config);
        return {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            totalRules: res.totalRules,
            passedRules: res.passedRules,
            ruleResults: res.ruleResults,
            details: res.details
          }
        };
      }

      case 'KG_TRIPLES': {
        const res = evaluateKnowledgeGraph(output, config);
        return {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            details: res.details,
            extractedTriples: res.extractedTriples,
            logs: res.logs
          }
        };
      }

      case 'RAG_FAITHFULNESS': {
        const res = evaluateRAG(output, config);
        return {
          isPassed: res.isPassed,
          score: res.score,
          logs: {
            details: res.details,
            retrievalScore: res.retrievalScore,
            faithfulnessScore: res.faithfulnessScore,
            logs: res.logs
          }
        };
      }

      case 'SEMANTIC_FACTS': {
        const res = evaluateSemantic(output, config);
        return {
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
      }

      case 'NIAH_RETRIEVAL': {
        const res = evaluateNIAH(output, config);
        return {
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
      }

      case 'CONSENSUS_JUDGE': {
        const rubrics = config.rubrics || DEFAULT_RUBRICS;
        const card = parseJudgeResponse(output, rubrics);
        const agg = aggregateConsensus([card], rubrics);
        return {
          isPassed: agg.isPassed,
          score: agg.score,
          logs: {
            avgRubrics: agg.avgRubrics,
            judgeScoreCards: agg.judgeScoreCards,
            details: agg.details
          }
        };
      }

      default:
        return {
          isPassed: output.trim().length > 0,
          score: output.trim().length > 0 ? 100 : 0,
          logs: { details: 'Generic output presence verification.' }
        };
    }
  }

  private async ensureModelRecord(modelId: string): Promise<string> {
    let dbModelId = modelId;
    if (!fallbackStore.models.has(modelId)) {
      fallbackStore.models.set(modelId, {
        id: modelId,
        modelId,
        name: modelId.split('/').pop() || modelId,
        createdAt: new Date()
      });
      saveCacheToDisk();
    }

    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const existing = await prisma.model.findFirst({
          where: { OR: [{ modelId }, { id: modelId }] }
        });
        if (existing) {
          dbModelId = existing.id;
        } else {
          const created = await prisma.model.create({
            data: {
              id: modelId,
              modelId,
              name: modelId.split('/').pop() || modelId,
              isLoadedInLMS: true
            }
          });
          dbModelId = created.id;
        }
      } catch (_) {}
    }
    return dbModelId;
  }

  private async fetchSuiteTestCases(suiteId: string): Promise<any[]> {
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const suite = await prisma.testSuite.findUnique({
          where: { id: suiteId },
          include: { testCases: true }
        });
        if (suite?.testCases && suite.testCases.length > 0) return suite.testCases;
      } catch (_) {}
    }

    // Fallback store search
    const found = Array.from(fallbackStore.testCases.values()).filter(tc => tc.suiteId === suiteId || tc.suiteSlug === suiteId);
    if (found.length > 0) return found;

    // Search in DEFAULT_TEST_SUITES
    const cleanSlug = suiteId.replace(/^suite_/, '');
    const defSuite = DEFAULT_TEST_SUITES.find(s => s.slug === cleanSlug || `suite_${s.slug}` === suiteId);
    if (defSuite && defSuite.testCases) {
      return defSuite.testCases.map((tc, idx) => ({
        id: `tc_${defSuite.slug}_${idx + 1}`,
        suiteId: `suite_${defSuite.slug}`,
        name: tc.name,
        category: tc.category,
        prompt: tc.prompt,
        systemPrompt: tc.systemPrompt || null,
        expectedOutput: tc.expectedOutput || null,
        verifierType: tc.verifierType,
        verifierConfig: tc.verifierConfig,
        difficulty: tc.difficulty,
        weight: tc.weight
      }));
    }

    return [];
  }

  public async resolveTestCase(testCaseId: string, promptFallback?: string): Promise<any> {
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const tc = await prisma.testCase.findFirst({
          where: { OR: [{ id: testCaseId }, { prompt: promptFallback || testCaseId }] },
          include: { suite: true }
        });
        if (tc) return tc;
      } catch (_) {}
    }

    if (fallbackStore.testCases.has(testCaseId)) {
      return fallbackStore.testCases.get(testCaseId);
    }

    for (const s of DEFAULT_TEST_SUITES) {
      for (let idx = 0; idx < s.testCases.length; idx++) {
        const tc = s.testCases[idx];
        const tcId = `tc_${s.slug}_${idx + 1}`;
        if (tcId === testCaseId || tc.name === testCaseId || (promptFallback && tc.prompt === promptFallback)) {
          return {
            id: tcId,
            suiteId: `suite_${s.slug}`,
            suiteSlug: s.slug,
            suiteName: s.name,
            name: tc.name,
            category: tc.category,
            prompt: tc.prompt,
            systemPrompt: tc.systemPrompt || null,
            expectedOutput: tc.expectedOutput || null,
            verifierType: tc.verifierType,
            verifierConfig: tc.verifierConfig,
            difficulty: tc.difficulty,
            weight: tc.weight,
            stressLevel: (tc as any).stressLevel || 'STANDARD',
            whyThisTestMatters: (tc as any).whyThisTestMatters || '',
            productionImplication: (tc as any).productionImplication || ''
          };
        }
      }
    }

    return null;
  }

  private async fetchAllTestCases(): Promise<any[]> {
    if (isDbConnected()) {
      try {
        const prisma = getPrisma();
        const tcs = await prisma.testCase.findMany();
        if (tcs.length > 0) return tcs;
      } catch (_) {}
    }

    const cached = Array.from(fallbackStore.testCases.values());
    if (cached.length > 0) return cached;

    // Flatten all DEFAULT_TEST_SUITES
    return DEFAULT_TEST_SUITES.flatMap(s => 
      s.testCases.map((tc, idx) => ({
        id: `tc_${s.slug}_${idx + 1}`,
        suiteId: `suite_${s.slug}`,
        name: tc.name,
        category: tc.category,
        prompt: tc.prompt,
        systemPrompt: tc.systemPrompt || null,
        expectedOutput: tc.expectedOutput || null,
        verifierType: tc.verifierType,
        verifierConfig: tc.verifierConfig,
        difficulty: tc.difficulty,
        weight: tc.weight
      }))
    );
  }
}

export const benchmarkOrchestrator = new BenchmarkOrchestrator();
