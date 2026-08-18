export class LiveRunnerController {
  constructor() {
    this.eventSource = null;
    this.terminalEl = document.getElementById('terminalOutput');
    this.progressFillEl = document.getElementById('benchmarkProgressFill');
    this.progressTextEl = document.getElementById('benchmarkProgressText');
    this.currentTestTitleEl = document.getElementById('currentTestTitle');
    this.liveResultsTableEl = document.getElementById('liveResultsBody');
    this.isRunning = false;

    this.initEventSource();
  }

  initEventSource() {
    try {
      this.eventSource = new EventSource('/api/benchmarks/events');

      this.eventSource.onopen = () => {
        this.updateStatusDot(true);
      };

      this.eventSource.onerror = () => {
        this.updateStatusDot(false);
      };

      this.eventSource.onmessage = (event) => {
        try {
          const payload = JSON.parse(event.data);
          this.handleEvent(payload);
        } catch (_) {}
      };
    } catch (e) {
      console.warn('SSE connection initialization error:', e);
    }
  }

  updateStatusDot(online) {
    const dot = document.getElementById('statusDot');
    const text = document.getElementById('statusText');
    if (dot && text) {
      if (online) {
        dot.className = 'status-dot';
        text.textContent = 'LM Studio Ready';
      } else {
        dot.className = 'status-dot offline';
        text.textContent = 'LM Studio Offline';
      }
    }
  }

  handleEvent(event) {
    switch (event.type) {
      case 'LOG': {
        this.logTerminal(`[STATUS] ${event.data.message}`);
        if (this.currentTestTitleEl && (event.data.message.includes('probe') || event.data.message.includes('VRAM') || event.data.message.includes('Stalled'))) {
          this.currentTestTitleEl.textContent = event.data.message;
        }
        break;
      }

      case 'RUN_START': {
        this.isRunning = true;
        this.clearTerminal();
        this.logTerminal(`[SYSTEM] Benchmark Run Started for Candidate Model: ${event.data.modelId}`);
        this.logTerminal(`[INFO] Total test cases queued: ${event.data.totalTests}\n`);
        this.updateProgress(0, event.data.totalTests);
        this.toggleRunButton(true);
        break;
      }

      case 'TEST_START': {
        const { testIndex, totalTests, testName, category, verifierType } = event.data;
        if (this.currentTestTitleEl) {
          this.currentTestTitleEl.textContent = `[${testIndex}/${totalTests}] ${testName} (${category})`;
        }
        this.logTerminal(`\n=== Test ${testIndex}/${totalTests}: ${testName} ===`);
        this.logTerminal(`[Verifier Engine]: ${verifierType}`);
        this.logTerminal(`[Streaming Model Generation]:\n`);
        this.updateProgress(testIndex - 1, totalTests);
        break;
      }

      case 'TOKEN_STREAM': {
        this.appendToken(event.data.chunk);
        break;
      }

      case 'TEST_COMPLETE': {
        const { testIndex, totalTests, result } = event.data;
        const statusStr = result.isPassed ? '✓ PASS' : '✗ FAIL';
        
        this.logTerminal(`\n[VERDICT ${statusStr}] Score: ${result.score}% | Latency: ${result.executionTimeMs}ms | TPS: ${result.tps} tok/s`);
        if (result.verifierLogs && result.verifierLogs.details) {
          this.logTerminal(`[Verifier Details]: ${result.verifierLogs.details}`);
        }

        this.addLiveResultRow(result, testIndex);
        this.updateProgress(testIndex, totalTests);
        window.dispatchEvent(new CustomEvent('test-completed', { detail: result }));
        break;
      }

      case 'RUN_COMPLETE': {
        this.isRunning = false;
        const { run } = event.data;
        this.logTerminal(`\n==============================================`);
        this.logTerminal(`✔ BENCHMARK COMPLETE`);
        this.logTerminal(`Passed: ${run.passedTests}/${run.totalTests} (${((run.passedTests / run.totalTests) * 100).toFixed(1)}%)`);
        this.logTerminal(`Average Score: ${run.avgScore}% | Avg TPS: ${run.avgTps} tok/s | Avg TTFT: ${run.avgTtftMs}ms`);
        this.logTerminal(`==============================================\n`);

        this.toggleRunButton(false);
        window.dispatchEvent(new CustomEvent('benchmark-completed', { detail: run }));
        break;
      }

      case 'BATCH_CANCELLED': {
        this.isRunning = false;
        this.logTerminal(`\n[ABORTED] ⛔ Benchmark run and remaining batch queue have been completely cancelled by user.`);
        this.toggleRunButton(false);
        const cancelBtn = document.getElementById('btnCancelBenchmark');
        if (cancelBtn) cancelBtn.textContent = '⛔ Abort Benchmark';
        if (this.currentTestTitleEl) {
          this.currentTestTitleEl.textContent = 'Benchmark Run Cancelled by User.';
        }
        window.dispatchEvent(new CustomEvent('benchmark-cancelled'));
        break;
      }
    }
  }

  clearTerminal() {
    if (this.terminalEl) {
      this.terminalEl.innerHTML = '';
    }
    if (this.liveResultsTableEl) {
      this.liveResultsTableEl.innerHTML = '';
    }
  }

  logTerminal(text) {
    if (!this.terminalEl) return;
    const span = document.createElement('div');
    span.textContent = text;
    this.terminalEl.appendChild(span);
    this.terminalEl.scrollTop = this.terminalEl.scrollHeight;
  }

  appendToken(chunk) {
    if (!this.terminalEl) return;
    const span = document.createElement('span');
    span.textContent = chunk;
    span.style.whiteSpace = 'pre-wrap';
    span.style.color = chunk.includes('PHASE 2') || chunk.includes('Judge') ? '#d2a8ff' : '#79c0ff';
    this.terminalEl.appendChild(span);
    this.terminalEl.scrollTop = this.terminalEl.scrollHeight;
  }

  updateProgress(current, total) {
    const pct = total > 0 ? Math.round((current / total) * 100) : 0;
    if (this.progressFillEl) {
      this.progressFillEl.style.width = `${pct}%`;
    }
    if (this.progressTextEl) {
      this.progressTextEl.textContent = `${pct}% (${current}/${total})`;
    }
  }

  addLiveResultRow(res, index) {
    if (!this.liveResultsTableEl) return;

    const tr = document.createElement('tr');
    const isLengthExhausted = res.finishReason === 'length' || res.verifierLogs?.finishReason === 'length';
    const badgeClass = res.isPassed ? 'status-chip pass' : 'status-chip fail';
    const badgeText = res.isPassed ? '✓ PASS' : (isLengthExhausted ? '✗ TIMEOUT' : '✗ FAIL');
    const testName = res.testCase?.name || 'Test Case';
    const category = res.testCase?.category || '';

    tr.innerHTML = `
      <td style="white-space: nowrap; overflow: hidden; text-overflow: ellipsis; padding: 0.55rem 0.75rem;" title="${testName}${category ? ' (' + category + ')' : ''}">
        <span style="font-weight: 700; color: var(--text-secondary); margin-right: 4px;">#${index}</span>
        <span style="font-weight: 600; color: var(--text-primary); font-size: 0.82rem;">${testName}</span>
        ${isLengthExhausted ? '<span style="font-size:0.65rem; background:rgba(240,136,62,0.15); color:#f0883e; padding:1px 4px; border-radius:3px; margin-left:4px;">⏱️ Max Tok</span>' : ''}
      </td>
      <td style="text-align: center; padding: 0.55rem 0.5rem;"><span class="${badgeClass}" style="padding: 2px 7px; font-size: 0.72rem; display: inline-block;">${badgeText}</span></td>
      <td style="text-align: center; padding: 0.55rem 0.5rem; font-weight: 700; font-size: 0.84rem; color: ${res.isPassed ? 'var(--accent-emerald)' : 'var(--accent-rose)'};">${res.score}%</td>
      <td style="text-align: right; padding: 0.55rem 0.75rem; font-family: var(--font-mono); font-size: 0.76rem; white-space: nowrap;">
        <span style="color: var(--text-primary); font-weight: 600;">${res.tps} t/s</span>
        <span style="color: var(--text-muted); font-size: 0.7rem; display: block;">${res.executionTimeMs}ms</span>
      </td>
    `;

    this.liveResultsTableEl.prepend(tr);
  }

  toggleRunButton(running) {
    const btn = document.getElementById('btnStartBenchmark');
    const cancelBtn = document.getElementById('btnCancelBenchmark');
    const batchBtn = document.getElementById('btnBatchBenchmark');

    if (btn) {
      btn.disabled = running;
      btn.textContent = running ? 'Running Benchmark...' : 'Run Model';
    }
    if (cancelBtn) {
      cancelBtn.style.display = running ? 'inline-block' : 'none';
    }
    if (batchBtn) {
      batchBtn.disabled = running;
    }
  }
}
