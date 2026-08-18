export interface LogMeta {
  correlationId?: string;
  modelId?: string;
  runId?: string;
  [key: string]: any;
}

function formatMeta(meta?: any): string {
  if (!meta || typeof meta !== 'object' || Object.keys(meta).length === 0) return '';
  const parts: string[] = [];
  if (meta.correlationId) parts.push(`cid:${meta.correlationId}`);
  if (meta.runId) parts.push(`run:${meta.runId}`);
  if (meta.modelId) parts.push(`model:${meta.modelId}`);
  return parts.length > 0 ? `\x1b[90m[${parts.join('|')}]\x1b[0m ` : '';
}

export const logger = {
  info: (msg: string, meta?: any, ...args: any[]) => {
    const metaStr = typeof meta === 'object' && meta !== null && !Array.isArray(meta) && ('correlationId' in meta || 'modelId' in meta || 'runId' in meta)
      ? formatMeta(meta)
      : '';
    const extraArgs = metaStr ? args : (meta !== undefined ? [meta, ...args] : []);
    console.log(`\x1b[36m[INFO]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${metaStr}${msg}`, ...extraArgs);
  },
  success: (msg: string, meta?: any, ...args: any[]) => {
    const metaStr = typeof meta === 'object' && meta !== null && !Array.isArray(meta) && ('correlationId' in meta || 'modelId' in meta || 'runId' in meta)
      ? formatMeta(meta)
      : '';
    const extraArgs = metaStr ? args : (meta !== undefined ? [meta, ...args] : []);
    console.log(`\x1b[32m[PASS]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${metaStr}${msg}`, ...extraArgs);
  },
  warn: (msg: string, meta?: any, ...args: any[]) => {
    const metaStr = typeof meta === 'object' && meta !== null && !Array.isArray(meta) && ('correlationId' in meta || 'modelId' in meta || 'runId' in meta)
      ? formatMeta(meta)
      : '';
    const extraArgs = metaStr ? args : (meta !== undefined ? [meta, ...args] : []);
    console.warn(`\x1b[33m[WARN]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${metaStr}${msg}`, ...extraArgs);
  },
  error: (msg: string, meta?: any, ...args: any[]) => {
    const metaStr = typeof meta === 'object' && meta !== null && !Array.isArray(meta) && ('correlationId' in meta || 'modelId' in meta || 'runId' in meta)
      ? formatMeta(meta)
      : '';
    const extraArgs = metaStr ? args : (meta !== undefined ? [meta, ...args] : []);
    console.error(`\x1b[31m[FAIL]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${metaStr}${msg}`, ...extraArgs);
  },
  benchmark: (msg: string, meta?: any, ...args: any[]) => {
    const metaStr = typeof meta === 'object' && meta !== null && !Array.isArray(meta) && ('correlationId' in meta || 'modelId' in meta || 'runId' in meta)
      ? formatMeta(meta)
      : '';
    const extraArgs = metaStr ? args : (meta !== undefined ? [meta, ...args] : []);
    console.log(`\x1b[35m[BENCH]\x1b[0m \x1b[90m${new Date().toISOString().substring(11, 19)}\x1b[0m ${metaStr}${msg}`, ...extraArgs);
  }
};
