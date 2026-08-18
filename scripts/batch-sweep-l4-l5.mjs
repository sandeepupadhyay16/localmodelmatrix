import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import axios from 'axios';
import { runModelLevel4And5 } from './execute-level4-level5.mjs';
import { adjudicateModelResults } from './adjudicate-model.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');
const LM_STUDIO_URL = process.env.LOCAL_LLM_URL || 'http://127.0.0.1:1234/v1';

const REMAINING_MODELS = [
  'google/gemma-4-31b-qat',
  'google/gemma-4-e4b',
  'google/gemma-4-e2b',
  'google/gemma-4-26b-a4b-qat',
  'google/gemma-4-12b-qat',
  'deepseek/deepseek-r1-0528-qwen3-8b',
  'qwen/qwen3-coder-next',
  'qwen/qwen3.8-27b',
  'qwen/qwen3.6-35b-a3b',
  'liquid/lfm2-24b-a2b',
  'microsoft/phi-4-mini-reasoning',
  'microsoft/phi-4-reasoning-plus',
  'mistralai/ministral-3-14b-reasoning',
  'openai/gpt-oss-120b',
  'baidu/ernie-4.5-21b-a3b',
  'ibm/granite-4-h-tiny',
  'prism-ml/bonsai-27b',
  'allenai/olmocr-2-7b',
  'nvidia/nemotron-3-nano-4b',
  'meta/muse-glimmer'
];

export async function ensureSingleLoadedModel(targetModelId = null) {
  try {
    const baseUrl = LM_STUDIO_URL.replace('/v1', '').replace(/\/+$/, '');
    const resp = await axios.get(`${baseUrl}/api/v1/models`, { timeout: 10000 });
    const models = resp.data.models || resp.data.data || [];
    let unloadedCount = 0;

    for (const m of models) {
      if (m.loaded_instances && m.loaded_instances.length > 0) {
        for (const inst of m.loaded_instances) {
          // If no target or this instance doesn't match target, unload it
          if (!targetModelId || (m.key !== targetModelId && inst.id !== targetModelId)) {
            console.log(`🧹 [VRAM MANAGEMENT] Unloading instance '${inst.id}' of model '${m.key}'...`);
            try {
              await axios.post(`${baseUrl}/api/v1/models/unload`, { instance_id: inst.id }, { timeout: 30000 });
              unloadedCount++;
            } catch (err) {
              console.warn(`[VRAM MANAGEMENT] Warning unloading '${inst.id}': ${err.message}`);
            }
          }
        }
      }
    }

    if (unloadedCount > 0) {
      console.log(`[VRAM MANAGEMENT] Unloaded ${unloadedCount} model instance(s). Waiting 3s for GPU memory reclamation...`);
      await new Promise(r => setTimeout(r, 3000));
    }
  } catch (err) {
    console.warn(`[VRAM MANAGEMENT] Instance check notice: ${err.message}`);
  }
}

async function main() {
  console.log(`========================================================================`);
  console.log(`🚀 Starting Full Multi-Model Batch Sweep for Level 4 & Level 5 Tests`);
  console.log(`Total Models in Queue: ${REMAINING_MODELS.length}`);
  console.log(`========================================================================\n`);

  const summaryReport = [];

  for (let idx = 0; idx < REMAINING_MODELS.length; idx++) {
    const modelId = REMAINING_MODELS[idx];
    console.log(`\n------------------------------------------------------------------------`);
    console.log(`[MODEL ${idx + 1}/${REMAINING_MODELS.length}] Benchmark Sweep for: ${modelId}`);
    console.log(`------------------------------------------------------------------------`);

    try {
      const cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
      const existingL4L5 = Object.values(cache.results || {}).filter(r => {
        const tc = cache.testCases[r.testCaseId] || r.testCase || {};
        const lvl = tc.stressLevel || 2;
        return (r.modelId === modelId || r.modelKey === modelId) && (lvl === 4 || lvl === 5);
      });

      let runRes = null;
      if (existingL4L5.length >= 25) {
        console.log(`⏩ Model '${modelId}' already has all 25 Level 4 & 5 tests completed in cache.`);
        console.log(`Running adjudication audit...`);
      } else {
        // Enforce strict single-model VRAM memory isolation before execution
        await ensureSingleLoadedModel(modelId);

        // 1. Run Level 4 & Level 5 tests
        runRes = await runModelLevel4And5(modelId);

        // 2. Unload model immediately after run to free GPU memory
        await ensureSingleLoadedModel(null);
      }

      // 3. Adjudicate & verify zero false positives/negatives
      const adjRes = await adjudicateModelResults(modelId);

      summaryReport.push({
        modelId,
        total: adjRes.total,
        passed: adjRes.passed,
        passRate: ((adjRes.passed / adjRes.total) * 100).toFixed(1) + '%',
        avgTps: runRes?.summary?.avgTps || 'N/A',
        avgLatencyMs: runRes?.summary?.avgLatencyMs || 'N/A'
      });
    } catch (err) {
      console.error(`❌ Sweep error for model ${modelId}:`, err.message);
      summaryReport.push({
        modelId,
        error: err.message
      });
      // Safety unload if error occurred
      await ensureSingleLoadedModel(null);
    }
  }

  console.log(`\n========================================================================`);
  console.log(`🎉 BATCH SWEEP COMPLETE ACROSS ALL ${REMAINING_MODELS.length} MODELS!`);
  console.log(`========================================================================`);
  console.table(summaryReport);

  // Final cross-model integrity check
  console.log(`\nPerforming global 5-level test evaluation history audit...`);
  const cache = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
  const allResults = Object.values(cache.results || {});
  
  const modelCoverage = {};
  for (const r of allResults) {
    const mid = r.modelId || r.modelKey || 'unknown';
    if (!modelCoverage[mid]) {
      modelCoverage[mid] = { l1_l3: 0, l4_l5: 0, total: 0 };
    }
    const tc = cache.testCases[r.testCaseId] || r.testCase || {};
    const lvl = tc.stressLevel || 2;
    if (lvl === 4 || lvl === 5) {
      modelCoverage[mid].l4_l5++;
    } else {
      modelCoverage[mid].l1_l3++;
    }
    modelCoverage[mid].total++;
  }

  console.log(`\n📊 Global Test Level Distribution (Expected: 92 L1-L3 + 25 L4-L5 = 117 Total per model):`);
  console.table(modelCoverage);
}

main()
  .then(() => process.exit(0))
  .catch((err) => {
    console.error('Fatal batch sweep error:', err);
    process.exit(1);
  });
