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
      const data = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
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

export function saveCacheToDisk() {
  try {
    const dir = path.dirname(CACHE_FILE);
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });

    // Safely merge any new records from disk before writing to avoid overwriting newer data
    if (fs.existsSync(CACHE_FILE)) {
      try {
        const diskData = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf-8'));
        if (diskData.testCases) {
          for (const [k, v] of Object.entries(diskData.testCases)) {
            if (!fallbackStore.testCases.has(k)) fallbackStore.testCases.set(k, v);
          }
        }
        if (diskData.runs) {
          for (const [k, v] of Object.entries(diskData.runs)) {
            if (!fallbackStore.runs.has(k)) fallbackStore.runs.set(k, v);
          }
        }
        if (diskData.results) {
          for (const [k, v] of Object.entries(diskData.results)) {
            if (!fallbackStore.results.has(k)) fallbackStore.results.set(k, v);
          }
        }
      } catch (_) {}
    }

    const data = {
      models: Object.fromEntries(fallbackStore.models),
      suites: Object.fromEntries(fallbackStore.suites),
      testCases: Object.fromEntries(fallbackStore.testCases),
      runs: Object.fromEntries(fallbackStore.runs),
      results: Object.fromEntries(fallbackStore.results),
      recommendations: Object.fromEntries(fallbackStore.recommendations)
    };
    fs.writeFileSync(CACHE_FILE, JSON.stringify(data, null, 2));
  } catch (err: any) {
    logger.warn(`Could not persist store cache to disk: ${err.message}`);
  }
}

// Initial load on import
loadCacheFromDisk();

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

