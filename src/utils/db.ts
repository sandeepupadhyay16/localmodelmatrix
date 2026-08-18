import { PrismaClient } from '@prisma/client';
import { logger } from './logger.js';
import fs from 'fs';
import path from 'path';

let prismaInstance: PrismaClient | null = null;
let isConnected = false;

const CACHE_FILE = path.join(process.cwd(), 'data', 'store_cache.json');

// In-memory / file-based storage cache fallback when PostgreSQL is offline or restarting
const fallbackStore = {
  models: new Map<string, any>(),
  suites: new Map<string, any>(),
  testCases: new Map<string, any>(),
  runs: new Map<string, any>(),
  results: new Map<string, any>(),
  recommendations: new Map<string, any>()
};

export function loadCacheFromDisk() {
  try {
    if (fs.existsSync(CACHE_FILE)) {
      const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
      if (!raw || raw.trim().length === 0) return;
      const data = JSON.parse(raw);
      if (data.models) for (const [k, v] of Object.entries(data.models)) fallbackStore.models.set(k, v);
      if (data.suites) for (const [k, v] of Object.entries(data.suites)) fallbackStore.suites.set(k, v);
      if (data.testCases) for (const [k, v] of Object.entries(data.testCases)) fallbackStore.testCases.set(k, v);
      if (data.runs) for (const [k, v] of Object.entries(data.runs)) fallbackStore.runs.set(k, v);
      if (data.results) for (const [k, v] of Object.entries(data.results)) fallbackStore.results.set(k, v);
      if (data.recommendations) for (const [k, v] of Object.entries(data.recommendations)) fallbackStore.recommendations.set(k, v);
      logger.info(`[STORAGE] Loaded ${fallbackStore.results.size} cached test results and ${fallbackStore.runs.size} runs from ${CACHE_FILE}`);
    }
  } catch (err: any) {
    logger.warn(`Could not load store cache from disk: ${err.message}`);
  }
}

// Write-behind debouncer & atomic write state
let saveDebounceTimer: NodeJS.Timeout | null = null;
let isWriting = false;
let hasPendingWrite = false;

async function executeAtomicWrite(): Promise<void> {
  if (isWriting) {
    hasPendingWrite = true;
    return;
  }

  isWriting = true;
  hasPendingWrite = false;

  try {
    const dir = path.dirname(CACHE_FILE);
    if (!fs.existsSync(dir)) {
      await fs.promises.mkdir(dir, { recursive: true });
    }

    const data = {
      models: Object.fromEntries(fallbackStore.models),
      suites: Object.fromEntries(fallbackStore.suites),
      testCases: Object.fromEntries(fallbackStore.testCases),
      runs: Object.fromEntries(fallbackStore.runs),
      results: Object.fromEntries(fallbackStore.results),
      recommendations: Object.fromEntries(fallbackStore.recommendations)
    };

    const serialized = JSON.stringify(data, null, 2);
    const tempFile = `${CACHE_FILE}.tmp.${Date.now()}.${Math.random().toString(36).substring(7)}`;

    // Write to temporary file asynchronously, then atomic rename
    await fs.promises.writeFile(tempFile, serialized, 'utf8');
    await fs.promises.rename(tempFile, CACHE_FILE);
  } catch (err: any) {
    logger.warn(`[STORAGE] Asynchronous cache write warning: ${err.message}`);
  } finally {
    isWriting = false;
    if (hasPendingWrite) {
      hasPendingWrite = false;
      setImmediate(() => { executeAtomicWrite().catch(() => {}); });
    }
  }
}

/**
 * Non-blocking debounced cache persistence.
 * Debounces writes by 400ms so high-frequency benchmark events don't block the event loop.
 */
export function saveCacheToDisk(immediate: boolean = false): void {
  if (immediate) {
    if (saveDebounceTimer) {
      clearTimeout(saveDebounceTimer);
      saveDebounceTimer = null;
    }
    executeAtomicWrite().catch(() => {});
    return;
  }

  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
  }

  saveDebounceTimer = setTimeout(() => {
    saveDebounceTimer = null;
    executeAtomicWrite().catch(() => {});
  }, 400);
}

/**
 * Synchronous / Immediate Flush for Graceful Shutdown
 */
export async function flushCacheToDisk(): Promise<void> {
  if (saveDebounceTimer) {
    clearTimeout(saveDebounceTimer);
    saveDebounceTimer = null;
  }
  await executeAtomicWrite();
}

// Initial load on import
loadCacheFromDisk();

// Register graceful exit handlers to flush cache
process.on('beforeExit', () => {
  if (saveDebounceTimer || isWriting) {
    try {
      const data = {
        models: Object.fromEntries(fallbackStore.models),
        suites: Object.fromEntries(fallbackStore.suites),
        testCases: Object.fromEntries(fallbackStore.testCases),
        runs: Object.fromEntries(fallbackStore.runs),
        results: Object.fromEntries(fallbackStore.results),
        recommendations: Object.fromEntries(fallbackStore.recommendations)
      };
      fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2), 'utf8');
    } catch (_) {}
  }
});

export function getPrisma(): PrismaClient {
  if (!prismaInstance) {
    prismaInstance = new PrismaClient({
      log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
    });
  }
  return prismaInstance;
}

export async function checkDbConnection(): Promise<boolean> {
  try {
    const prisma = getPrisma();
    await prisma.$queryRaw`SELECT 1`;
    isConnected = true;
    return true;
  } catch (err: any) {
    isConnected = false;
    logger.warn(`PostgreSQL not reachable at configured DATABASE_URL (${err.message}). Using persistent cache resilience.`);
    return false;
  }
}

export function isDbConnected(): boolean {
  return isConnected;
}

export { fallbackStore };
