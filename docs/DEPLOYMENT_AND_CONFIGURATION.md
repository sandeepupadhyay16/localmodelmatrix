# Deployment, Configuration & Automation Guide

This guide covers setup, environment configuration, database management, hardware optimization, and headless automation for **LocalModelMatrix**.

---

## 1. System Requirements & Hardware Sizing

### Minimum Prerequisites
- **Node.js**: v18.0.0+ (Tested on Node.js v20 and v22 LTS)
- **Python**: v3.9+ with `python3` on system PATH (required for Python `CODE_SANDBOX` execution)
- **LM Studio**: v0.3.0+ running with Local Inference Server enabled (`http://127.0.0.1:1234`)
- **Operating System**: Linux (Ubuntu/Debian/RHEL/Fedora/Arch), macOS (Apple Silicon M1/M2/M3/M4), or Windows with WSL2.

### Hardware Sizing Guidelines

| Parameter Tier | Model Parameter Count | Minimum Unified Memory / VRAM | Recommended Models |
| :--- | :--- | :--- | :--- |
| **Extra Small** | `< 10B` (e.g. 1.5B, 3B, 7B, 8B) | 8 GB – 12 GB VRAM | Qwen 2.5 Coder 7B, Llama 3.1 8B, Gemma 2 9B, Mistral 7B |
| **Small** | `10B – 20B` (e.g. 14B) | 12 GB – 16 GB VRAM | Qwen 2.5 14B, DeepSeek R1 Distill Qwen 14B |
| **Medium** | `21B – 40B` (e.g. 32B, 34B) | 24 GB – 32 GB VRAM | Qwen 2.5 32B, Command R 35B |
| **Large** | `41B – 80B` (e.g. 70B, 72B) | 48 GB – 64 GB VRAM | Llama 3.3 70B, Qwen 2.5 72B |
| **Extra Large** | `> 80B` / MoE (e.g. 8x7B, 8x22B) | 64 GB – 128 GB+ VRAM | Mixtral 8x22B, DeepSeek V3 (MoE) |

---

## 2. LM Studio Integration & CLI Setup

LocalModelMatrix connects to LM Studio via two channels:
1. **REST API (`http://127.0.0.1:1234/v1`)**: Used for model discovery, completions, and real-time token streaming.
2. **`lms` CLI (`lms load`, `lms ps`, `lms unload`)**: Used for headless, unattended batch sweeps that automatically load and unload models from VRAM.

### Enabling the `lms` CLI
1. Open LM Studio.
2. Navigate to **Developer Settings** (or the `<>` icon).
3. Click **Install `lms` CLI** (or symlink `~/.cache/lm-studio/bin/lms` to `/usr/local/bin/lms`).
4. Verify from your terminal:
   ```bash
   lms --version
   lms ps
   ```

### Starting the Local Server in LM Studio
1. In LM Studio, click the **Local Server** tab (`<->` icon).
2. Set the port to `1234` and enable **CORS** (Cross-Origin Resource Sharing).
3. Click **Start Server**.

---

## 3. Environment Variables Reference

Create a `.env` file in the root directory by copying `.env.example`:

```bash
cp .env.example .env
```

| Variable | Default Value | Description |
| :--- | :--- | :--- |
| `PORT` | `3010` | Port where the Express web dashboard and API server will listen. |
| `LOCAL_LLM_URL` | `http://127.0.0.1:1234/v1` | Base URL of the LM Studio OpenAI-compatible local inference API. |
| `DATABASE_URL` | `postgresql://postgres:postgres@localhost:5432/local_model_benchmarks?schema=public` | PostgreSQL connection string for relational analytics. |
| `SANDBOX_TIMEOUT_MS` | `1200000` | Subprocess code sandbox timeout in milliseconds (default: 20 minutes). |
| `MAX_PARALLEL_TESTS` | `1` | Maximum parallel tests per model run (keep at `1` to avoid VRAM contention). |

---

## 4. Persistence Modes: Standalone vs. PostgreSQL

LocalModelMatrix supports two persistence modes out of the box:

### Mode A: Standalone Mode (Zero External Dependencies)
- LocalModelMatrix stores all models, suites, runs, and results in `data/store_cache.json`.
- No database installation or setup is required.
- Ideal for quick local testing, laptop evaluations, and offline environments.

### Mode B: PostgreSQL Relational Mode
- Connects to a local or remote PostgreSQL instance via Prisma.
- Enables advanced SQL indexing, cross-model joins, and multi-user environments.
- Initialize database:
  ```bash
  # 1. Start local PostgreSQL (or run ./scripts/init-db.sh)
  ./scripts/init-db.sh

  # 2. Push schema to database
  npm run prisma:push

  # 3. Seed default benchmark test suites
  npm run prisma:seed

  # 4. Synchronize existing JSON cache with PostgreSQL
  node scripts/sync-cache-to-db.mjs
  ```

---

## 5. Headless Automation & Batch Scripts

For unattended continuous benchmarking, LocalModelMatrix provides dedicated CLI automation scripts in the `/scripts` directory:

### 1. Multi-Model Batch Sweep (`scripts/batch-sweep-l4-l5.mjs`)
Runs an unattended Level 4 (AIME, BFCL, ClassEval) and Level 5 (LongBench, RULER) sweep across all discovered models:
```bash
node scripts/batch-sweep-l4-l5.mjs
```

### 2. Single-Model Execution (`scripts/execute-level4-level5.mjs`)
Executes the advanced frontier suite on a specific target model:
```bash
node scripts/execute-level4-level5.mjs --model=qwen2.5-coder-7b-instruct
```

### 3. Model Adjudication & Scoring (`scripts/adjudicate-model.mjs`)
Re-evaluates raw recorded outputs against updated verifier normalization rules without re-running inference:
```bash
node scripts/adjudicate-model.mjs --model=deepseek-r1-distill-qwen-14b
```

### 4. Cache to Database Synchronization (`scripts/sync-cache-to-db.mjs`)
Migrates in-memory results from `data/store_cache.json` into PostgreSQL:
```bash
node scripts/sync-cache-to-db.mjs
```

---

## 6. Production Process Management (PM2 & Systemd)

### Running with PM2
```bash
npm install -g pm2
npm run build
pm2 start dist/server.js --name "local-model-matrix"
pm2 save
```

### Running as a Systemd Service (`/etc/systemd/system/localmodelmatrix.service`)
```ini
[Unit]
Description=LocalModelMatrix Benchmark Engine
After=network.target

[Service]
Type=simple
User=supadhyay
WorkingDirectory=/home/supadhyay/AI-Projects/LocalModelTesting
ExecStart=/usr/bin/npm start
Restart=on-failure
Environment=NODE_ENV=production
Environment=PORT=3010

[Install]
WantedBy=multi-user.target
```
