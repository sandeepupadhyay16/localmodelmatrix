import { logger } from './logger.js';

export interface CanonicalModelMeta {
  modelId: string;
  name: string;
  family: string;
  parameterSize: string;
  quantization?: string;
  contextLength?: number;
  publisher?: string;
}

export const CANONICAL_MODELS: CanonicalModelMeta[] = [
  { modelId: 'google/gemma-2-2b-it', name: 'Gemma 2 2B Instruct (E2B)', family: 'Gemma', parameterSize: '2.6B', quantization: 'BF16', publisher: 'google' },
  { modelId: 'google/gemma-4-e2b', name: 'Gemma 4 E2B', family: 'Gemma', parameterSize: '4.6B', quantization: 'GGUF', publisher: 'google' },
  { modelId: 'google/gemma-4-e4b', name: 'Gemma 4 E4B', family: 'Gemma', parameterSize: '7.5B', quantization: 'GGUF', publisher: 'google' },
  { modelId: 'google/gemma-4-12b-qat', name: 'Gemma 4 12B QAT', family: 'Gemma', parameterSize: '12B', quantization: 'QAT-GGUF', publisher: 'google' },
  { modelId: 'google/gemma-4-26b-a4b-qat', name: 'Gemma 4 26B A4B QAT', family: 'Gemma', parameterSize: '26B-A4B', quantization: 'QAT-GGUF', publisher: 'google' },
  { modelId: 'google/gemma-4-31b-qat', name: 'Gemma 4 31B QAT', family: 'Gemma', parameterSize: '31B', quantization: 'QAT-GGUF', publisher: 'google' },
  { modelId: 'muse-glimmer', name: 'Muse Glimmer', family: 'Muse', parameterSize: '28B', quantization: 'GGUF', publisher: 'Meta' },
  { modelId: 'prism-ml/bonsai-27b', name: 'Bonsai 27B', family: 'Prism-ML', parameterSize: '27B', quantization: 'GGUF', publisher: 'prism-ml' },
  { modelId: 'openai/gpt-oss-120b', name: 'GPT OSS 120B', family: 'OpenAI', parameterSize: '120B', quantization: 'GGUF', publisher: 'openai' },
  { modelId: 'deepseek/deepseek-v4-flash', name: 'DeepSeek V4 Flash', family: 'DeepSeek', parameterSize: '256x8.4B', quantization: 'GGUF', publisher: 'deepseek' },
  { modelId: 'deepseek/deepseek-r1-0528-qwen3-8b', name: 'DeepSeek R1 0528 Qwen3 8B', family: 'DeepSeek', parameterSize: '8B', quantization: 'GGUF', publisher: 'deepseek' },
  { modelId: 'allenai/olmocr-2-7b', name: 'OlmOCR 2 7B', family: 'AllenAI', parameterSize: '7B', quantization: 'GGUF', publisher: 'allenai' },
  { modelId: 'allenai/olmo-3-32b-think', name: 'Olmo 3 32B Think', family: 'AllenAI', parameterSize: '32B', quantization: 'GGUF', publisher: 'allenai' },
  { modelId: 'qwen/qwen3-coder-next', name: 'Qwen3 Coder Next', family: 'Qwen', parameterSize: '80B', quantization: 'GGUF', publisher: 'qwen' },
  { modelId: 'qwen/qwen3.6-27b', name: 'Qwen 3.6 27B', family: 'Qwen', parameterSize: '27B', quantization: 'GGUF', publisher: 'qwen' },
  { modelId: 'qwen/qwen3.6-35b-a3b', name: 'Qwen 3.6 35B A3B', family: 'Qwen', parameterSize: '35B-A3B', quantization: 'GGUF', publisher: 'qwen' },
  { modelId: 'qwen/qwen3.8-27b', name: 'Qwen 3.8 27B', family: 'Qwen', parameterSize: '27B', quantization: 'GGUF', publisher: 'qwen' },
  { modelId: 'liquid/lfm2-24b-a2b', name: 'LFM2 24B A2B', family: 'Liquid', parameterSize: '24B-A2B', quantization: 'GGUF', publisher: 'liquid' },
  { modelId: 'mistralai/ministral-3-14b-reasoning', name: 'Ministral 3 14B Reasoning', family: 'Mistral', parameterSize: '14B', quantization: 'GGUF', publisher: 'mistralai' },
  { modelId: 'nvidia/nemotron-3-nano-4b', name: 'Nemotron 3 Nano 4B', family: 'NVIDIA', parameterSize: '4B', quantization: 'GGUF', publisher: 'nvidia' },
  { modelId: 'nvidia/nemotron-3-nano-omni', name: 'Nemotron 3 Nano Omni', family: 'NVIDIA', parameterSize: '30B-A3B', quantization: 'GGUF', publisher: 'nvidia' },
  { modelId: 'baidu/ernie-4.5-21b-a3b', name: 'ERNIE 4.5 21B A3B', family: 'Baidu', parameterSize: '21B-A3B', quantization: 'GGUF', publisher: 'baidu' },
  { modelId: 'bytedance/seed-oss-36b', name: 'Seed OSS 36B Instruct', family: 'ByteDance', parameterSize: '36B', quantization: 'GGUF', publisher: 'bytedance' },
  { modelId: 'ibm/granite-4-h-tiny', name: 'Granite 4.0 H Tiny', family: 'IBM', parameterSize: '3B', quantization: 'GGUF', publisher: 'ibm' },
  { modelId: 'microsoft/phi-4-mini-reasoning', name: 'Phi 4 Mini Reasoning', family: 'Microsoft', parameterSize: '3.8B', quantization: 'GGUF', publisher: 'microsoft' },
  { modelId: 'microsoft/phi-4-reasoning-plus', name: 'Phi 4 Reasoning Plus', family: 'Microsoft', parameterSize: '14B', quantization: 'GGUF', publisher: 'microsoft' },
  { modelId: 'poolside/laguna-s-2.1', name: 'Laguna S 2.1', family: 'Poolside', parameterSize: '14B', quantization: 'GGUF', publisher: 'poolside' },
  { modelId: 'llama-3.2-8x3b-moe-dark-champion-instruct-uncensored-abliterated-18.4b', name: 'Llama 3.2 8x3B MoE Dark Champion', family: 'Llama', parameterSize: '8x3.6B', quantization: 'GGUF', publisher: 'llama' },
  { modelId: 'llava-v1.5-7b-llamafile', name: 'LLaVA v1.5 7B Llamafile', family: 'LLaVA', parameterSize: '8B', quantization: 'GGUF', publisher: 'llava' }
];

export function normalizeModelIdentifier(input: string | null | undefined): string {
  if (!input) return '';
  return String(input)
    .trim()
    .toLowerCase()
    .replace(/^lmstudio-community\//i, '')
    .replace(/^(google|meta|meta-llama|qwen|openai|deepseek|prism-ml|allenai|nvidia|liquid|mistralai|microsoft|baidu|bytedance|ibm|poolside)\//i, '')
    .replace(/\.gguf$/i, '')
    .replace(/(?:[-_](?:gguf|instruct|it|chat|qat|pt|tiny|thinking|think|reasoning|2512|1025))+$/ig, '')
    .replace(/[^a-z0-9]/g, '');
}

const canonicalIndex = new Map<string, CanonicalModelMeta>();
for (const cm of CANONICAL_MODELS) {
  canonicalIndex.set(normalizeModelIdentifier(cm.modelId), cm);
  canonicalIndex.set(normalizeModelIdentifier(cm.name), cm);
}

// Explicit alias mappings
const EXACT_ALIASES: Record<string, string> = {
  'meta/muse-glimmer': 'muse-glimmer',
  'muse-glimmer-30b-gguf': 'muse-glimmer',
  'lmstudio-community/muse-glimmer-30b-gguf': 'muse-glimmer',
  'nemotron-3-nano-omni-30b-a3b-reasoning-gguf': 'nvidia/nemotron-3-nano-omni',
  'lmstudio-community/nemotron-3-nano-omni-30b-a3b-reasoning-gguf': 'nvidia/nemotron-3-nano-omni',
  'granite-4.0-h-tiny-gguf': 'ibm/granite-4-h-tiny',
  'granite-4.0-h-tiny': 'ibm/granite-4-h-tiny',
  'lmstudio-community/granite-4.0-h-tiny-gguf': 'ibm/granite-4-h-tiny',
  'olmocr-2-7b-1025-gguf': 'allenai/olmocr-2-7b',
  'lmstudio-community/olmocr-2-7b-1025-gguf': 'allenai/olmocr-2-7b',
  'ministral-3-14b-reasoning-2512-gguf': 'mistralai/ministral-3-14b-reasoning',
  'lmstudio-community/ministral-3-14b-reasoning-2512-gguf': 'mistralai/mistral-3-14b-reasoning',
  'nvidia-nemotron-3-nano-4b-gguf': 'nvidia/nemotron-3-nano-4b',
  'lmstudio-community/nvidia-nemotron-3-nano-4b-gguf': 'nvidia/nemotron-3-nano-4b',
  'lmstudio-community/gemma-4-12b-it-qat-gguf': 'google/gemma-4-12b-qat',
  'lmstudio-community/gemma-4-26b-a4b-it-qat-gguf': 'google/gemma-4-26b-a4b-qat',
  'lmstudio-community/gemma-4-31b-it-qat-gguf': 'google/gemma-4-31b-qat',
  'lmstudio-community/gemma-4-e2b-it-gguf': 'google/gemma-4-e2b',
  'lmstudio-community/gemma-4-e4b-it-gguf': 'google/gemma-4-e4b'
};

for (const [alias, targetModelId] of Object.entries(EXACT_ALIASES)) {
  const target = CANONICAL_MODELS.find(m => m.modelId === targetModelId);
  if (target) {
    canonicalIndex.set(normalizeModelIdentifier(alias), target);
    canonicalIndex.set(alias.toLowerCase(), target);
  }
}

export type ModelClusterTier = 'EXTRA_SMALL' | 'SMALL' | 'MEDIUM' | 'LARGE' | 'EXTRA_LARGE' | 'ALL' | 'UNCLASSIFIED';

export interface ModelClusterMeta {
  tier: ModelClusterTier;
  label: string;
  shortLabel: string;
  rangeLabel: string;
  minB: number;
  maxB: number;
  description: string;
}

export const MODEL_CLUSTERS: Record<string, ModelClusterMeta> = {
  ALL: { tier: 'ALL', label: 'All Models', shortLabel: 'All Models', rangeLabel: 'All Sizes', minB: 0, maxB: Infinity, description: 'All evaluated and discovered models across all sizes' },
  EXTRA_SMALL: { tier: 'EXTRA_SMALL', label: 'Extra Small (<10B)', shortLabel: 'XS (<10B)', rangeLabel: '<10B', minB: 0, maxB: 9.999, description: 'Lightweight models <10B parameters for low-VRAM edge inference' },
  SMALL: { tier: 'SMALL', label: 'Small (10B–20B)', shortLabel: 'S (10B–20B)', rangeLabel: '10B–20B', minB: 10, maxB: 20.999, description: 'Compact 10B–20B models offering high throughput and balanced reasoning' },
  MEDIUM: { tier: 'MEDIUM', label: 'Medium (21B–40B)', shortLabel: 'M (21B–40B)', rangeLabel: '21B–40B', minB: 21, maxB: 40.999, description: 'High-capability 21B–40B models for advanced code and multi-step logic' },
  LARGE: { tier: 'LARGE', label: 'Large (41B–80B)', shortLabel: 'L (41B–80B)', rangeLabel: '41B–80B', minB: 41, maxB: 80.999, description: 'Heavyweight 41B–80B models for deep domain reasoning and orchestrators' },
  EXTRA_LARGE: { tier: 'EXTRA_LARGE', label: 'Extra Large (>80B)', shortLabel: 'XL (>80B)', rangeLabel: '>80B', minB: 81, maxB: Infinity, description: 'Frontier 80B+ models for extreme complexity, reasoning, and synthesis' }
};

export interface ResolvedClusterInfo {
  clusterTier: ModelClusterTier;
  clusterLabel: string;
  clusterShortLabel: string;
  parameterSize: string;
  numericParams: number;
  isMoe: boolean;
}

/**
 * Robustly parses a parameter size string, number, or LM Studio params attribute
 * into total billion parameter count (number in B) and checks for MoE architecture.
 */
export function parseNumericParameters(input: string | number | undefined | null): { numericParams: number; isMoe: boolean; formatted: string } {
  if (input === undefined || input === null || input === '') {
    return { numericParams: 0, isMoe: false, formatted: 'Unknown' };
  }

  if (typeof input === 'number') {
    return { numericParams: input, isMoe: false, formatted: `${input}B` };
  }

  const str = String(input).trim();
  const lower = str.toLowerCase();

  // 1. Check MoE patterns: e.g. "8x3.6B", "8x3B", "256x8.4B", "35B-A3B", "26B-A4B", "21B-A3B", "24B-A2B", "30B-A3B"
  if (lower.includes('8x3') || lower.includes('8x3.6') || lower.includes('18.4b')) {
    return { numericParams: 18.4, isMoe: true, formatted: '18.4B (8x3B MoE)' };
  }
  if (lower.includes('256x') || lower.includes('deepseek-v4') || lower.includes('deepseek-v3')) {
    return { numericParams: 256.0, isMoe: true, formatted: '256B+ (MoE)' };
  }
  if (lower.includes('35b-a3b') || lower.includes('35b_a3b')) {
    return { numericParams: 35.0, isMoe: true, formatted: '35B (A3B MoE)' };
  }
  if (lower.includes('26b-a4b') || lower.includes('26b_a4b')) {
    return { numericParams: 26.0, isMoe: true, formatted: '26B (A4B MoE)' };
  }
  if (lower.includes('21b-a3b') || lower.includes('21b_a3b')) {
    return { numericParams: 21.0, isMoe: true, formatted: '21B (A3B MoE)' };
  }
  if (lower.includes('24b-a2b') || lower.includes('24b_a2b')) {
    return { numericParams: 24.0, isMoe: true, formatted: '24B (A2B MoE)' };
  }
  if (lower.includes('30b-a3b') || lower.includes('30b_a3b')) {
    return { numericParams: 30.0, isMoe: true, formatted: '30B (A3B MoE)' };
  }

  // 2. Compact naming patterns e.g. "e2b" -> 2B / 4.6B, "e4b" -> 4B / 7.5B
  if (lower.includes('e2b')) {
    return { numericParams: 4.6, isMoe: false, formatted: '4.6B' };
  }
  if (lower.includes('e4b')) {
    return { numericParams: 7.5, isMoe: false, formatted: '7.5B' };
  }
  if (lower.includes('phi-4-mini') || lower.includes('mini-reasoning')) {
    return { numericParams: 3.8, isMoe: false, formatted: '3.8B' };
  }
  if (lower.includes('granite-4.0-h-tiny') || lower.includes('granite-4-h-tiny')) {
    return { numericParams: 3.0, isMoe: false, formatted: '3.0B' };
  }
  if (lower.includes('nemotron-3-nano-4b')) {
    return { numericParams: 4.0, isMoe: false, formatted: '4.0B' };
  }

  // 3. Multiplier match: e.g. "(\d+)x(\d+(?:\.\d+)?)[bB]"
  const multMatch = str.match(/(\d+)\s*[xX*]\s*(\d+(?:\.\d+)?)\s*[bB]?/);
  if (multMatch) {
    const total = parseFloat(multMatch[1]) * parseFloat(multMatch[2]);
    return { numericParams: total, isMoe: true, formatted: `${total.toFixed(1)}B (MoE)` };
  }

  // 4. Standard match: e.g. "7B", "14.2B", "120b", "80B"
  const stdMatch = str.match(/(\d+(?:\.\d+)?)\s*[bB]/);
  if (stdMatch) {
    const val = parseFloat(stdMatch[1]);
    const isMoe = lower.includes('moe') || lower.includes('-a') || lower.includes('_a');
    return { numericParams: val, isMoe, formatted: `${val}B${isMoe ? ' (MoE)' : ''}` };
  }

  // 5. Raw float number match
  const rawNum = parseFloat(str);
  if (!isNaN(rawNum) && rawNum > 0) {
    return { numericParams: rawNum, isMoe: false, formatted: `${rawNum}B` };
  }

  return { numericParams: 0, isMoe: false, formatted: str };
}

/**
 * Resolves the 5-tier model parameter cluster based on explicit LM Studio params attribute,
 * canonical model metadata, and model identifier heuristics.
 */
export function resolveModelCluster(
  modelInput: {
    modelId?: string;
    id?: string;
    name?: string;
    parameterSize?: string;
    params?: string;
    param_size?: string;
    parameter_size?: string;
  } | string,
  optionalModelName?: string,
  optionalExplicitParams?: string
): ResolvedClusterInfo {
  let modelId = '';
  let modelName = '';
  let explicitParams = '';

  if (typeof modelInput === 'string') {
    modelId = modelInput;
    modelName = optionalModelName || modelInput;
    explicitParams = optionalExplicitParams || '';
  } else if (modelInput) {
    modelId = modelInput.modelId || modelInput.id || '';
    modelName = modelInput.name || optionalModelName || modelId;
    explicitParams = modelInput.params || modelInput.parameterSize || modelInput.param_size || modelInput.parameter_size || optionalExplicitParams || '';
  }

  // 1. Try explicit LM Studio params attribute if provided
  let parsed = parseNumericParameters(explicitParams);

  // 2. If unresolved, check canonical model index
  if (parsed.numericParams === 0 && modelId) {
    const canonical = resolveCanonicalModel(modelId, modelName);
    if (canonical && canonical.parameterSize && canonical.parameterSize !== 'Unknown') {
      parsed = parseNumericParameters(canonical.parameterSize);
    }
  }

  // 3. If still unresolved, parse from modelId or name strings
  if (parsed.numericParams === 0 && modelId) {
    parsed = parseNumericParameters(modelId);
  }
  if (parsed.numericParams === 0 && modelName) {
    parsed = parseNumericParameters(modelName);
  }

  const num = parsed.numericParams;
  let tier: ModelClusterTier = 'UNCLASSIFIED';

  if (num > 0) {
    if (num < 10) {
      tier = 'EXTRA_SMALL';
    } else if (num >= 10 && num <= 20.999) {
      tier = 'SMALL';
    } else if (num >= 21 && num <= 40.999) {
      tier = 'MEDIUM';
    } else if (num >= 41 && num <= 80.999) {
      tier = 'LARGE';
    } else {
      tier = 'EXTRA_LARGE';
    }
  }

  const meta = MODEL_CLUSTERS[tier] || {
    tier: 'UNCLASSIFIED',
    label: 'Unclassified',
    shortLabel: 'Other',
    rangeLabel: 'Unknown',
    minB: 0,
    maxB: 0,
    description: 'Parameter size unclassified'
  };

  return {
    clusterTier: tier,
    clusterLabel: meta.label,
    clusterShortLabel: meta.shortLabel,
    parameterSize: parsed.formatted !== 'Unknown' ? parsed.formatted : (num > 0 ? `${num}B` : 'Unclassified'),
    numericParams: num,
    isMoe: parsed.isMoe
  };
}

/**
 * Resolve any model identifier (HF repo name, LM Studio folder, GGUF tag, or UUID)
 * to its authoritative Canonical Model metadata.
 */
export function resolveCanonicalModel(identifier: string | null | undefined, fallbackName?: string): CanonicalModelMeta {
  if (!identifier) {
    return {
      modelId: 'unknown-model',
      name: fallbackName || 'Unknown Model',
      family: 'Unknown',
      parameterSize: 'Unknown'
    };
  }

  const raw = String(identifier).trim();
  const lower = raw.toLowerCase();

  // 1. Check exact alias table
  if (EXACT_ALIASES[lower]) {
    const target = CANONICAL_MODELS.find(m => m.modelId === EXACT_ALIASES[lower]);
    if (target) return target;
  }

  // 2. Check normalized identifier in index
  const normId = normalizeModelIdentifier(raw);
  if (canonicalIndex.has(normId)) {
    return canonicalIndex.get(normId)!;
  }

  // 3. Check fallback display name
  if (fallbackName) {
    const normName = normalizeModelIdentifier(fallbackName);
    if (canonicalIndex.has(normName)) {
      return canonicalIndex.get(normName)!;
    }
  }

  // 4. Check if raw matches any canonical modelId or name exactly
  const exact = CANONICAL_MODELS.find(cm => cm.modelId.toLowerCase() === lower || cm.name.toLowerCase() === lower);
  if (exact) return exact;

  // 5. Fallback for custom/unrecognized user models
  const cleanName = fallbackName || raw.split('/').pop() || raw;
  return {
    modelId: raw,
    name: cleanName,
    family: raw.includes('/') ? raw.split('/')[0] : 'Custom',
    parameterSize: 'Unknown'
  };
}

/**
 * Check if two model identifiers or names refer to the same physical model.
 */
export function isSameModel(idA: string | null | undefined, idB: string | null | undefined): boolean {
  if (!idA || !idB) return false;
  if (idA === idB) return true;
  const canonA = resolveCanonicalModel(idA);
  const canonB = resolveCanonicalModel(idB);
  return canonA.modelId === canonB.modelId;
}

/**
 * Deduplicate an array of model objects, ensuring each canonical model
 * appears only once with rich cluster metadata.
 */
export function deduplicateModelList<T extends { id?: string; modelId?: string; name?: string; family?: string; parameterSize?: string; params?: string }>(models: T[]): Array<T & ResolvedClusterInfo> {
  const seenCanonicalIds = new Set<string>();
  const deduplicated: Array<T & ResolvedClusterInfo> = [];

  for (const m of models) {
    const rawId = m.modelId || m.id;
    if (!rawId || rawId === '8c52990d-d970-487f-b9cf-c30d5d0f76ac') continue;

    const canonical = resolveCanonicalModel(rawId, m.name);
    if (seenCanonicalIds.has(canonical.modelId)) {
      continue;
    }
    seenCanonicalIds.add(canonical.modelId);

    const clusterInfo = resolveModelCluster({
      ...m,
      modelId: canonical.modelId,
      name: canonical.name,
      parameterSize: canonical.parameterSize || m.parameterSize,
      params: m.params
    });

    deduplicated.push({
      ...m,
      id: canonical.modelId,
      modelId: canonical.modelId,
      name: canonical.name,
      family: canonical.family || m.family,
      parameterSize: clusterInfo.parameterSize,
      clusterTier: clusterInfo.clusterTier,
      clusterLabel: clusterInfo.clusterLabel,
      clusterShortLabel: clusterInfo.clusterShortLabel,
      numericParams: clusterInfo.numericParams,
      isMoe: clusterInfo.isMoe
    });
  }

  return deduplicated;
}

