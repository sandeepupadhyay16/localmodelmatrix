import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.join(__dirname, '..');
const DATA_DIR = path.join(ROOT_DIR, 'data');
const CACHE_FILE = path.join(DATA_DIR, 'store_cache.json');

const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
const backupPath = path.join(DATA_DIR, `store_cache.json.backup_pre_remediation_${timestamp}`);

console.log('=== Step 1: Immutable Data Preservation Backup ===');
if (!fs.existsSync(CACHE_FILE)) {
  console.error(`FATAL: Store cache file not found at ${CACHE_FILE}`);
  process.exit(1);
}

const raw = fs.readFileSync(CACHE_FILE, 'utf-8');
const data = JSON.parse(raw);

const modelsCount = Object.keys(data.models || {}).length;
const suitesCount = Object.keys(data.suites || {}).length;
const testCasesCount = Object.keys(data.testCases || {}).length;
const runsCount = Object.keys(data.runs || {}).length;
const resultsCount = Object.keys(data.results || {}).length;
const recsCount = Object.keys(data.recommendations || {}).length;

console.log(`Verifying Cache Contents:`);
console.log(`  - Models: ${modelsCount}`);
console.log(`  - Test Suites: ${suitesCount}`);
console.log(`  - Test Cases: ${testCasesCount}`);
console.log(`  - Benchmark Runs: ${runsCount}`);
console.log(`  - Test Results: ${resultsCount}`);
console.log(`  - Recommendations: ${recsCount}`);

if (resultsCount === 0 || runsCount === 0) {
  console.error('ERROR: Cache appears empty or corrupted. Aborting backup.');
  process.exit(1);
}

fs.copyFileSync(CACHE_FILE, backupPath);
console.log(`✔ Successfully created verified backup at:`);
console.log(`  ${backupPath} (${(fs.statSync(backupPath).size / 1024 / 1024).toFixed(2)} MB)`);
