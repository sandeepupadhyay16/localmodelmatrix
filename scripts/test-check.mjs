
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const CACHE_FILE = path.join(__dirname, '../data/store_cache.json');
const LOG_FILES = [
  '/home/supadhyay/.gemini/antigravity/brain/802ac3bc-edfb-4b84-8ad7-139c7d7c6bdf/.system_generated/tasks/task-262.log',
  '/home/supadhyay/.gemini/antigravity/brain/802ac3bc-edfb-4b84-8ad7-139c7d7c6bdf/.system_generated/tasks/task-287.log'
];

console.log('Files exist:', LOG_FILES.map(f => fs.existsSync(f)));
