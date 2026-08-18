import { LiveRunnerController } from './live-runner.js';
import { TestStudioController } from './test-studio.js';
import { AboutController } from './about.js';
import { renderRadarChart, renderBarChart, renderParetoChart, getRankedTestedModels, getModelColor } from './charts.js';
import { showConfirm, showAlert } from './modal.js';
import * as modal from './modal.js';

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

export const LEVEL_METADATA = {
  1: {
    level: 1,
    title: 'Level 1: Baseline Syntax & Single Constraints',
    shortName: 'Syntax',
    tierLabel: 'Tier 1',
    badgeClass: 'tier-badge-1',
    description: 'Validates fundamental instruction following, strict output delimiter handling (JSON blocks, markdown, quotes), and negative constraints without conversational hallucinations.',
    target: '>95% Pass Rate required for basic copilot & production deployment.',
    totalTests: 10,
    benchmarks: [
      { name: 'IFEval Strict Syntax & Negation Tasks', count: '10 Tasks', type: 'Rule-Based Constraint Verification' }
    ]
  },
  2: {
    level: 2,
    title: 'Level 2: Nested Schema & Standard Logic',
    shortName: 'Schema',
    tierLabel: 'Tier 2',
    badgeClass: 'tier-badge-2',
    description: 'Evaluates function-level Python algorithmic correctness, grade-school multi-step arithmetic reasoning, semantic vector search, and structured schema conformity.',
    target: '>80% Pass Rate for copilot coding and structured data pipelines.',
    totalTests: 50,
    benchmarks: [
      { name: 'HumanEval Python Code Generation', count: '20 Tasks', type: 'Code Sandbox Pass@1' },
      { name: 'GSM8K Multi-Step Math', count: '20 Tasks', type: 'Exact Math \\boxed{}' },
      { name: 'IFEval Complex Rules', count: '8 Tasks', type: 'Multi-Rule Constraint' },
      { name: 'RAG Semantic Vector Search', count: '2 Tasks', type: 'Vector & Fact Verification' }
    ]
  },
  3: {
    level: 3,
    title: 'Level 3: Domain Logic & Complex Reasoning',
    shortName: 'Logic',
    tierLabel: 'Tier 3',
    badgeClass: 'tier-badge-3',
    description: 'Probes complex single-task domain knowledge across clinical pharmacology, financial accounting (EBITDA), graduate-level STEM, knowledge graphs, and vision understanding.',
    target: '>70% Pass Rate for specialized legal, medical, and analytical workflows.',
    totalTests: 32,
    benchmarks: [
      { name: 'Humanity\'s Last Exam (HLE)', count: '6 Tasks', type: 'Graduate Multidisciplinary' },
      { name: 'Life Sciences (PubMedQA & ChemBench)', count: '3 Tasks', type: 'Biomedical & Chemistry' },
      { name: 'Legal & Finance (FinanceBench & LegalBench)', count: '2 Tasks', type: 'Regulatory & SEC Financials' },
      { name: 'STEM Frontier (GPQA)', count: '2 Tasks', type: 'Physics, Bio & Chem Proofs' },
      { name: 'Knowledge Graphs & Entities', count: '2 Tasks', type: 'Relation Extraction' },
      { name: 'Vision & Multimodal (VLMEvalKit & LMMS)', count: '11 Tasks', type: 'Visual Chart & OCR' },
      { name: 'LM-Eval Benchmark Suite', count: '6 Tasks', type: 'Academic Knowledge' }
    ]
  },
  4: {
    level: 4,
    title: 'Level 4: Frontier Multi-Constraint Reasoning',
    shortName: 'Frontier',
    tierLabel: 'Tier 4',
    badgeClass: 'tier-badge-4',
    description: 'Stresses multi-constraint stacking: multi-tool function selection (BFCL), 15–30 step Olympiad math proofs (AIME 2024), and object-oriented class architecture (ClassEval).',
    target: 'Required for autonomous multi-agent systems and software engineering.',
    totalTests: 15,
    benchmarks: [
      { name: 'Berkeley Function Calling (BFCL)', count: '5 Tasks', type: 'Tool Selection & Arg Typing' },
      { name: 'AIME 2024 Olympiad Math', count: '5 Tasks', type: '15-30 Step Proofs (0-999)' },
      { name: 'ClassEval OOP Class Architecture', count: '5 Tasks', type: 'Multi-Method Python Classes' }
    ]
  },
  5: {
    level: 5,
    title: 'Level 5: Scale & Long Context',
    shortName: 'Scale & 32K',
    tierLabel: 'Tier 5',
    badgeClass: 'tier-badge-5',
    description: 'Pushes attention mechanisms across 15,000–32,000 token documents (LongBench QASPER) and tests position-invariant needle retrieval across 10%–90% context depth (NVIDIA RULER NIAH).',
    target: 'Required for SEC filing analysis, legal discovery, and repository-scale RAG.',
    totalTests: 10,
    benchmarks: [
      { name: 'LongBench QASPER Document Synthesis', count: '5 Tasks', type: '15,000+ Token Research' },
      { name: 'NVIDIA RULER / Needle In A Haystack', count: '5 Tasks', type: '16K Context (10%-90% Depth)' }
    ]
  }
};

class AppController {
  constructor() {
    this.currentTab = 'recommendations';
    this.models = [];
    this.suites = [];
    this.dossiers = [];
    this.selectedDossierModelId = '';
    this.modelFilterQuery = '';

    // Chart Model Selection & Focus State
    this.chartPreset = 'top5'; // 'top3' | 'top5' | 'all' | 'custom'
    this.chartSelectedModelIds = null;
    this.lastMatrixData = null;

    // Table Search, Filter, and Sort States
    this.domainTableState = {
      search: '',
      filter: 'all', // 'all' | 'tested' | 'pending'
      sortCol: 'name',
      sortAsc: true
    };

    this.leaderboardTableState = {
      search: '',
      filter: 'all', // 'all' | 'tested' | 'pending'
      sortCol: 'rank',
      sortAsc: true
    };

    this.runsHistoryState = {
      search: '',
      filter: 'all', // 'all' | 'COMPLETED' | 'CANCELLED'
      sortCol: 'date',
      sortAsc: false
    };
    this.lastRunsData = [];

    // Model Parameter Cluster States
    this.recommendationCluster = 'ALL';
    this.dossierCluster = 'ALL';
    this.matrixCluster = 'ALL';
    this.diffCluster = 'ALL';

    window.appInstance = this;

    this.liveRunner = new LiveRunnerController();
    this.testStudio = new TestStudioController();
    this.aboutController = new AboutController(this);

    this.initTheme();
    this.initTabs();
    this.initControls();
    this.aboutController.init();
    this.loadInitialData();

    window.addEventListener('benchmark-completed', () => {
      this.loadRecommendations();
      this.loadDossiers();
      this.loadLeaderboard();
      this.refreshLucide();
    });

    window.addEventListener('test-completed', () => {
      this.loadLeaderboard();
      this.refreshLucide();
    });

    window.addEventListener('suites-updated', () => {
      this.loadSuites();
      this.refreshLucide();
    });
  }

  refreshLucide() {
    if (window.lucide && typeof window.lucide.createIcons === 'function') {
      window.lucide.createIcons();
    }
  }

  getClusterTier(m) {
    if (!m) return 'UNCLASSIFIED';
    if (m.clusterTier && m.clusterTier !== 'UNCLASSIFIED') return m.clusterTier;
    const str = String(m.params || m.parameterSize || m.modelId || m.name || '').toLowerCase();
    if (str.includes('8x3') || str.includes('18.4b')) return 'SMALL';
    if (str.includes('256x') || str.includes('120b') || str.includes('deepseek-v4')) return 'EXTRA_LARGE';
    if (str.includes('35b') || str.includes('36b') || str.includes('31b') || str.includes('32b') || str.includes('27b') || str.includes('28b') || str.includes('26b') || str.includes('24b') || str.includes('21b') || str.includes('30b')) return 'MEDIUM';
    if (str.includes('12b') || str.includes('14b') || str.includes('18b')) return 'SMALL';
    if (str.includes('2b') || str.includes('3b') || str.includes('4b') || str.includes('7b') || str.includes('8b') || str.includes('e2b') || str.includes('e4b') || str.includes('mini')) return 'EXTRA_SMALL';
    if (str.includes('70b') || str.includes('72b')) return 'LARGE';
    const match = str.match(/(\d+(?:\.\d+)?)\s*b/);
    if (match) {
      const val = parseFloat(match[1]);
      if (val < 10) return 'EXTRA_SMALL';
      if (val <= 20.999) return 'SMALL';
      if (val <= 40.999) return 'MEDIUM';
      if (val <= 80.999) return 'LARGE';
      return 'EXTRA_LARGE';
    }
    return 'UNCLASSIFIED';
  }

  getClusterLabel(tier) {
    switch (tier) {
      case 'EXTRA_SMALL': return 'Extra Small (<10B)';
      case 'SMALL': return 'Small (10B–20B)';
      case 'MEDIUM': return 'Medium (21B–40B)';
      case 'LARGE': return 'Large (41B–80B)';
      case 'EXTRA_LARGE': return 'Extra Large (>80B)';
      case 'ALL': return 'All Models';
      default: return 'All Models';
    }
  }

  getClusterShortLabel(tier) {
    switch (tier) {
      case 'EXTRA_SMALL': return 'XS (<10B)';
      case 'SMALL': return 'S (10B–20B)';
      case 'MEDIUM': return 'M (21B–40B)';
      case 'LARGE': return 'L (41B–80B)';
      case 'EXTRA_LARGE': return 'XL (>80B)';
      case 'ALL': return 'All';
      default: return 'Other';
    }
  }

  initClusterFilterBars() {
    const bars = [
      { id: 'recommendationsClusterBar', badgeId: 'recommendationsClusterBadge', stateKey: 'recommendationCluster', callback: () => this.loadRecommendations() },
      { id: 'dossiersClusterBar', badgeId: 'dossiersClusterBadge', stateKey: 'dossierCluster', callback: () => this.renderDossierSelector() },
      { id: 'matrixClusterBar', badgeId: 'matrixClusterCountBadge', stateKey: 'matrixCluster', callback: () => this.loadLeaderboard() },
      { id: 'diffClusterBar', badgeId: 'diffClusterBadge', stateKey: 'diffCluster', callback: () => this.loadDiffModels() }
    ];

    bars.forEach(({ id, badgeId, stateKey, callback }) => {
      const container = document.getElementById(id);
      if (!container) return;

      container.querySelectorAll('.cluster-pill').forEach(pill => {
        pill.addEventListener('click', (e) => {
          container.querySelectorAll('.cluster-pill').forEach(p => p.classList.remove('active'));
          pill.classList.add('active');
          const cluster = pill.getAttribute('data-cluster') || 'ALL';
          this[stateKey] = cluster;
          
          if (badgeId) {
            const badge = document.getElementById(badgeId);
            if (badge) badge.textContent = this.getClusterLabel(cluster);
          }

          callback();
        });
      });
    });
  }

  initTheme() {
    const savedTheme = localStorage.getItem('app_theme') || 'dark';
    document.documentElement.setAttribute('data-theme', savedTheme);
    this.updateThemeButton(savedTheme);

    const btnTheme = document.getElementById('btnThemeToggle');
    if (btnTheme) {
      btnTheme.addEventListener('click', () => {
        const current = document.documentElement.getAttribute('data-theme') || 'dark';
        const next = current === 'dark' ? 'light' : 'dark';
        document.documentElement.setAttribute('data-theme', next);
        localStorage.setItem('app_theme', next);
        this.updateThemeButton(next);
        this.loadLeaderboard();
      });
    }
  }

  updateThemeButton(theme) {
    const icon = document.getElementById('themeIcon');
    const label = document.getElementById('themeLabel');
    if (theme === 'dark') {
      if (icon) icon.setAttribute('data-lucide', 'sun');
      if (label) label.textContent = 'Light';
    } else {
      if (icon) icon.setAttribute('data-lucide', 'moon');
      if (label) label.textContent = 'Dark';
    }
    this.refreshLucide();
  }

  initTabs() {
    window.switchTab = (targetView) => this.switchTab(targetView);

    // Delegate click on any element with data-view (nav tabs or card action buttons)
    document.addEventListener('click', (e) => {
      const tabBtn = e.target.closest('[data-view]');
      if (tabBtn) {
        const targetView = tabBtn.getAttribute('data-view');
        if (targetView) {
          e.preventDefault();
          this.switchTab(targetView);
        }
      }
    });
  }

  switchTab(targetView) {
    if (!targetView) return;

    // Update Nav Tabs
    document.querySelectorAll('.nav-tab').forEach(tab => {
      if (tab.getAttribute('data-view') === targetView) {
        tab.classList.add('active');
      } else {
        tab.classList.remove('active');
      }
    });

    // Update View Sections
    document.querySelectorAll('.view-section').forEach(view => {
      if (view.id === `view-${targetView}`) {
        view.classList.add('active');
      } else {
        view.classList.remove('active');
      }
    });

    this.currentTab = targetView;

    try {
      if (targetView === 'matrix') {
        this.loadLeaderboard();
      } else if (targetView === 'recommendations') {
        this.loadRecommendations();
      } else if (targetView === 'dossiers') {
        this.loadDossiers();
      } else if (targetView === 'diff') {
        this.populateDiffSelectors();
      } else if (targetView === 'settings') {
        this.renderSettingsModelList();
      } else if (targetView === 'runner') {
        this.populateModelSelectors();
        this.populateSuiteSelectors();
      } else if (targetView === 'about') {
        this.aboutController.onTabActivated();
      }
    } catch (err) {
      console.warn(`Error updating data for tab ${targetView}:`, err);
    }

    this.refreshLucide();
  }

  initControls() {
    const btnStart = document.getElementById('btnStartBenchmark');
    if (btnStart) {
      btnStart.addEventListener('click', () => this.startBenchmark());
    }

    const btnBatch = document.getElementById('btnBatchBenchmark');
    if (btnBatch) {
      btnBatch.addEventListener('click', () => this.startBatchBenchmark());
    }

    const btnDiff = document.getElementById('btnRunDiff');
    if (btnDiff) {
      btnDiff.addEventListener('click', () => this.runModelDiff());
    }

    const btnRefreshModels = document.getElementById('btnRefreshModels');
    if (btnRefreshModels) {
      btnRefreshModels.addEventListener('click', () => this.scanModels());
    }

    const btnRefreshTable = document.getElementById('btnRefreshModelsTable');
    if (btnRefreshTable) {
      btnRefreshTable.addEventListener('click', () => this.scanModels());
    }

    const btnQuickRefresh = document.getElementById('btnQuickRefreshModels');
    if (btnQuickRefresh) {
      btnQuickRefresh.addEventListener('click', () => this.scanModels());
    }

    const modelSearch = document.getElementById('modelSearchInput');
    if (modelSearch) {
      modelSearch.addEventListener('input', (e) => {
        this.modelFilterQuery = e.target.value.toLowerCase().trim();
        this.renderSettingsModelList();
      });
    }

    const btnAddScanPath = document.getElementById('btnAddScanPath');
    if (btnAddScanPath) {
      btnAddScanPath.addEventListener('click', () => {
        const customPath = document.getElementById('customScanPathInput')?.value;
        this.scanModels(customPath);
      });
    }

    const btnExpMd = document.getElementById('btnExportMarkdown');
    if (btnExpMd) {
      btnExpMd.addEventListener('click', () => this.exportMarkdownReport());
    }

    const btnExpJson = document.getElementById('btnExportJson');
    if (btnExpJson) {
      btnExpJson.addEventListener('click', () => this.exportJsonAudit());
    }

    const btnFlush = document.getElementById('btnFlushResults');
    if (btnFlush) {
      btnFlush.addEventListener('click', () => this.flushAllResults());
    }

    const btnSettingsFlush = document.getElementById('btnSettingsFlushResults');
    if (btnSettingsFlush) {
      btnSettingsFlush.addEventListener('click', () => this.flushAllResults());
    }

    const btnCancel = document.getElementById('btnCancelBenchmark');
    if (btnCancel) {
      btnCancel.addEventListener('click', () => this.cancelBenchmark());
    }

    const btnToggleCustom = document.getElementById('btnToggleCustomTests');
    if (btnToggleCustom) {
      btnToggleCustom.addEventListener('click', () => {
        const box = document.getElementById('customTestPickerBox');
        if (box) {
          box.style.display = box.style.display === 'none' ? 'block' : 'none';
        }
      });
    }

    const btnSelectAll = document.getElementById('btnSelectAllTests');
    if (btnSelectAll) {
      btnSelectAll.addEventListener('click', () => {
        document.querySelectorAll('.custom-tc-checkbox').forEach(cb => cb.checked = true);
        this.updateCustomTestCountLabel();
      });
    }

    const btnDeselectAll = document.getElementById('btnDeselectAllTests');
    if (btnDeselectAll) {
      btnDeselectAll.addEventListener('click', () => {
        document.querySelectorAll('.custom-tc-checkbox').forEach(cb => cb.checked = false);
        this.updateCustomTestCountLabel();
      });
    }

    const bindLevelBtn = (btnId, level) => {
      const btn = document.getElementById(btnId);
      if (btn) {
        btn.addEventListener('click', () => {
          document.querySelectorAll('.custom-tc-checkbox').forEach(cb => {
            const lvl = parseInt(cb.dataset.level || '2', 10);
            cb.checked = (lvl === level);
          });
          this.updateCustomTestCountLabel();
        });
      }
    };

    bindLevelBtn('btnSelectL1Tests', 1);
    bindLevelBtn('btnSelectL2Tests', 2);
    bindLevelBtn('btnSelectL3Tests', 3);
    bindLevelBtn('btnSelectL4Tests', 4);
    bindLevelBtn('btnSelectL5Tests', 5);

    const btnRefreshRuns = document.getElementById('btnRefreshRunsHistory');
    if (btnRefreshRuns) {
      btnRefreshRuns.addEventListener('click', () => this.loadRunsHistory());
    }

    // Chart Preset Focus Controls
    const btnChartTop3 = document.getElementById('btnChartTop3');
    if (btnChartTop3) {
      btnChartTop3.addEventListener('click', () => {
        this.chartPreset = 'top3';
        this.updateCharts();
      });
    }

    const btnChartTop5 = document.getElementById('btnChartTop5');
    if (btnChartTop5) {
      btnChartTop5.addEventListener('click', () => {
        this.chartPreset = 'top5';
        this.updateCharts();
      });
    }

    const btnChartAll = document.getElementById('btnChartAll');
    if (btnChartAll) {
      btnChartAll.addEventListener('click', () => {
        this.chartPreset = 'all';
        this.updateCharts();
      });
    }

    // Domain Table Search & Filter Controls
    const domainSearch = document.getElementById('domainTableSearch');
    if (domainSearch) {
      domainSearch.addEventListener('input', (e) => {
        this.domainTableState.search = e.target.value.toLowerCase().trim();
        if (this.lastMatrixData) this.renderDomainBreakdown(this.lastMatrixData);
      });
    }

    document.querySelectorAll('[data-domain-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-domain-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.domainTableState.filter = btn.getAttribute('data-domain-filter') || 'all';
        if (this.lastMatrixData) this.renderDomainBreakdown(this.lastMatrixData);
      });
    });

    // Leaderboard Table Search & Filter Controls
    const lbSearch = document.getElementById('leaderboardTableSearch');
    if (lbSearch) {
      lbSearch.addEventListener('input', (e) => {
        this.leaderboardTableState.search = e.target.value.toLowerCase().trim();
        if (this.lastMatrixData) this.renderLeaderboardTable(this.lastMatrixData);
      });
    }

    document.querySelectorAll('[data-lb-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-lb-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.leaderboardTableState.filter = btn.getAttribute('data-lb-filter') || 'all';
        if (this.lastMatrixData) this.renderLeaderboardTable(this.lastMatrixData);
      });
    });

    // Runs History Search & Filter Controls
    const runsSearch = document.getElementById('runsHistorySearch');
    if (runsSearch) {
      runsSearch.addEventListener('input', (e) => {
        this.runsHistoryState.search = e.target.value.toLowerCase().trim();
        this.renderRunsHistoryTable();
      });
    }

    document.querySelectorAll('[data-runs-filter]').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('[data-runs-filter]').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.runsHistoryState.filter = btn.getAttribute('data-runs-filter') || 'all';
        this.renderRunsHistoryTable();
      });
    });

    // Sortable Table Header Event Delegation
    document.addEventListener('click', (e) => {
      if (e.target.closest('.col-resizer')) return;
      const th = e.target.closest('th.sortable');
      if (!th) return;

      const tableName = th.getAttribute('data-table');
      const colName = th.getAttribute('data-col');
      if (!tableName || !colName) return;

      if (tableName === 'domain') {
        if (this.domainTableState.sortCol === colName) {
          this.domainTableState.sortAsc = !this.domainTableState.sortAsc;
        } else {
          this.domainTableState.sortCol = colName;
          this.domainTableState.sortAsc = colName === 'name' ? true : false;
        }
        if (this.lastMatrixData) this.renderDomainBreakdown(this.lastMatrixData);
      } else if (tableName === 'leaderboard') {
        if (this.leaderboardTableState.sortCol === colName) {
          this.leaderboardTableState.sortAsc = !this.leaderboardTableState.sortAsc;
        } else {
          this.leaderboardTableState.sortCol = colName;
          this.leaderboardTableState.sortAsc = (colName === 'rank' || colName === 'name') ? true : false;
        }
        if (this.lastMatrixData) this.renderLeaderboardTable(this.lastMatrixData);
      } else if (tableName === 'runs') {
        if (this.runsHistoryState.sortCol === colName) {
          this.runsHistoryState.sortAsc = !this.runsHistoryState.sortAsc;
        } else {
          this.runsHistoryState.sortCol = colName;
          this.runsHistoryState.sortAsc = (colName === 'model' || colName === 'suite') ? true : false;
        }
        this.renderRunsHistoryTable();
      }
    });

    const runDetailsModal = document.getElementById('runDetailsModal');
    const btnCloseModal = document.getElementById('btnCloseModal');
    if (btnCloseModal && runDetailsModal) {
      btnCloseModal.addEventListener('click', () => {
        runDetailsModal.style.display = 'none';
        document.body.style.overflow = '';
      });
    }
    if (runDetailsModal) {
      runDetailsModal.addEventListener('click', (e) => {
        if (e.target === runDetailsModal) {
          runDetailsModal.style.display = 'none';
          document.body.style.overflow = '';
        }
      });
    }

    const failureAutopsyModal = document.getElementById('failureAutopsyModal');
    const btnCloseAutopsy = document.getElementById('btnCloseAutopsyModal');
    if (btnCloseAutopsy && failureAutopsyModal) {
      btnCloseAutopsy.addEventListener('click', () => {
        failureAutopsyModal.style.display = 'none';
        // If run details is still open underneath, keep overflow hidden
        if (!runDetailsModal || runDetailsModal.style.display !== 'flex') {
          document.body.style.overflow = '';
        }
      });
    }
    if (failureAutopsyModal) {
      failureAutopsyModal.addEventListener('click', (e) => {
        if (e.target === failureAutopsyModal) {
          failureAutopsyModal.style.display = 'none';
          if (!runDetailsModal || runDetailsModal.style.display !== 'flex') {
            document.body.style.overflow = '';
          }
        }
      });
    }

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        if (failureAutopsyModal && failureAutopsyModal.style.display === 'flex') {
          failureAutopsyModal.style.display = 'none';
          if (!runDetailsModal || runDetailsModal.style.display !== 'flex') {
            document.body.style.overflow = '';
          }
        } else if (runDetailsModal && runDetailsModal.style.display === 'flex') {
          runDetailsModal.style.display = 'none';
          document.body.style.overflow = '';
        }
      }
    });

    const btnRunWizard = document.getElementById('btnRunWizard');
    if (btnRunWizard) {
      btnRunWizard.addEventListener('click', () => this.runTaskRouterWizard());
    }

    const dossierSelect = document.getElementById('dossierModelSelect');
    if (dossierSelect) {
      dossierSelect.addEventListener('change', (e) => {
        this.selectedDossierModelId = e.target.value;
        this.renderSelectedDossier();
      });
    }

    const btnExportDossier = document.getElementById('btnExportDossierMarkdown');
    if (btnExportDossier) {
      btnExportDossier.addEventListener('click', () => this.exportSelectedDossier());
    }

    const btnExpandAllDeepdive = document.getElementById('btnExpandAllDeepdive');
    if (btnExpandAllDeepdive) {
      btnExpandAllDeepdive.addEventListener('click', () => this.expandAllDeepdiveSections());
    }

    const btnCollapseAllDeepdive = document.getElementById('btnCollapseAllDeepdive');
    if (btnCollapseAllDeepdive) {
      btnCollapseAllDeepdive.addEventListener('click', () => this.collapseAllDeepdiveSections());
    }

    const runnerSelect = document.getElementById('runnerModelSelect');
    if (runnerSelect) {
      runnerSelect.addEventListener('change', (e) => {
        localStorage.setItem('runner_selected_model', e.target.value);
      });
    }

    const runnerSuite = document.getElementById('runnerSuiteSelect');
    if (runnerSuite) {
      runnerSuite.addEventListener('change', (e) => {
        localStorage.setItem('runner_selected_suite', e.target.value);
      });
    }

    const judgeSelect = document.getElementById('runnerJudgeSelect');
    if (judgeSelect) {
      judgeSelect.addEventListener('change', (e) => {
        localStorage.setItem('runner_selected_judge', e.target.value);
      });
    }

    this.initClusterFilterBars();
    this.initCollapsibleSections();
    this.initTableColumnResizers();
    this.initLevelPopovers();
  }

  initLevelPopovers() {
    let popoverEl = document.getElementById('stressLevelPopover');
    if (!popoverEl) {
      popoverEl = document.createElement('div');
      popoverEl.id = 'stressLevelPopover';
      popoverEl.className = 'stress-level-popover';
      document.body.appendChild(popoverEl);
    }

    let hideTimeout = null;

    const showPopover = (html, targetEl) => {
      clearTimeout(hideTimeout);
      popoverEl.innerHTML = html;
      popoverEl.classList.add('visible');

      const rect = targetEl.getBoundingClientRect();
      const popoverWidth = 380;
      let left = rect.left + (rect.width / 2) - (popoverWidth / 2);
      let top = rect.bottom + 8;

      // Viewport boundary auto-clamping
      if (left < 12) left = 12;
      if (left + popoverWidth > window.innerWidth - 12) {
        left = window.innerWidth - popoverWidth - 12;
      }
      if (top + popoverEl.offsetHeight > window.innerHeight - 12) {
        top = rect.top - popoverEl.offsetHeight - 8;
        if (top < 12) top = 12;
      }

      popoverEl.style.left = `${left}px`;
      popoverEl.style.top = `${top}px`;
    };

    const hidePopover = () => {
      hideTimeout = setTimeout(() => {
        popoverEl.classList.remove('visible');
      }, 150);
    };

    popoverEl.addEventListener('mouseenter', () => clearTimeout(hideTimeout));
    popoverEl.addEventListener('mouseleave', hidePopover);

    // Event delegation on document for column header hover & interactive cell hover
    document.addEventListener('mouseover', (e) => {
      const th = e.target.closest('.level-header-th');
      if (th) {
        const lvl = parseInt(th.getAttribute('data-level'), 10);
        const meta = LEVEL_METADATA[lvl];
        if (meta) {
          const html = `
            <div class="popover-header">
              <div class="popover-title-group">
                <span class="popover-tier-badge ${meta.badgeClass}">${meta.tierLabel}</span>
                <h4 class="popover-title">${escapeHtml(meta.title)}</h4>
              </div>
              <span class="popover-benchmark-count" style="font-weight: 700;">${meta.totalTests} Tests</span>
            </div>
            <div class="popover-desc">${escapeHtml(meta.description)}</div>
            <div class="popover-target-box">
              <strong>Production Capability Target:</strong> ${escapeHtml(meta.target)}
            </div>
            <div class="popover-section-label">Included Benchmarks & Datasets:</div>
            <div class="popover-benchmarks-list">
              ${meta.benchmarks.map(b => `
                <div class="popover-benchmark-item">
                  <div>
                    <div class="popover-benchmark-name">${escapeHtml(b.name)}</div>
                    <div style="font-size: 0.65rem; color: #586e75;">${escapeHtml(b.type)}</div>
                  </div>
                  <span class="popover-benchmark-count">${escapeHtml(b.count)}</span>
                </div>
              `).join('')}
            </div>
          `;
          showPopover(html, th);
          return;
        }
      }

      const cell = e.target.closest('.interactive-level-cell');
      if (cell) {
        const lvl = parseInt(cell.getAttribute('data-level'), 10);
        const modelId = cell.getAttribute('data-model-id');
        const modelName = cell.getAttribute('data-model-name');
        const score = cell.getAttribute('data-score');
        const meta = LEVEL_METADATA[lvl];

        if (this.lastMatrixData && meta) {
          const results = (this.lastMatrixData.results || []).filter(r => 
            (r.modelId === modelId || r.modelKey === modelId || r.model?.modelId === modelId) && 
            (r.testCase?.stressLevel === lvl || r.stressLevel === lvl)
          );

          const passedCount = results.filter(r => r.isPassed).length;
          const totalCount = results.length;
          const avgLatency = totalCount > 0 ? Math.round(results.reduce((acc, r) => acc + (r.executionTimeMs || 0), 0) / totalCount) : 0;
          const avgTps = totalCount > 0 ? (results.reduce((acc, r) => acc + (r.tps || 0), 0) / totalCount).toFixed(1) : '—';

          const html = `
            <div class="popover-header">
              <div class="popover-title-group">
                <span class="popover-tier-badge ${meta.badgeClass}">${meta.tierLabel} · Level ${lvl}</span>
                <h4 class="popover-title">${escapeHtml(modelName)}</h4>
              </div>
              <div class="popover-score-badge status-chip ${parseInt(score) >= 80 ? 'pass' : (parseInt(score) >= 50 ? 'warn' : 'fail')}">
                ${score}%
              </div>
            </div>
            <div class="popover-stats-grid">
              <div class="popover-stat-card">
                <div class="label">Pass Rate</div>
                <div class="val">${passedCount}/${totalCount} (${score}%)</div>
              </div>
              <div class="popover-stat-card">
                <div class="label">Throughput / Latency</div>
                <div class="val">${avgTps} tps <span style="font-size: 0.7rem; color: #839496;">(${avgLatency}ms)</span></div>
              </div>
            </div>
            <div class="popover-section-label">Test Case Breakdown:</div>
            <div class="popover-test-results-list">
              ${results.length > 0 ? results.map(r => `
                <div class="popover-test-item ${r.isPassed ? 'pass' : 'fail'}">
                  <span class="popover-test-name" title="${escapeHtml(r.testCase?.name || r.testName)}">${escapeHtml(r.testCase?.name || r.testName)}</span>
                  <span class="popover-test-status ${r.isPassed ? 'text-pass' : 'text-fail'}">
                    ${r.isPassed ? '✔ PASS' : '✗ FAIL'}
                  </span>
                </div>
              `).join('') : '<div style="color: var(--text-muted); font-size: 0.72rem; padding: 4px;">No test records found for this tier.</div>'}
            </div>
          `;
          showPopover(html, cell);
          return;
        }
      }
    });

    document.addEventListener('mouseout', (e) => {
      if (e.target.closest('.level-header-th') || e.target.closest('.interactive-level-cell')) {
        hidePopover();
      }
    });

    document.addEventListener('click', (e) => {
      if (!e.target.closest('.stress-level-popover') && !e.target.closest('.level-header-th') && !e.target.closest('.interactive-level-cell')) {
        popoverEl.classList.remove('visible');
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        popoverEl.classList.remove('visible');
      }
    });
  }

  initCollapsibleSections() {
    document.querySelectorAll('.matrix-section-header').forEach(header => {
      header.addEventListener('click', (e) => {
        // Ignore clicks on inner action buttons or inputs
        if (e.target.closest('button:not(.section-collapse-btn)') || e.target.closest('input')) return;

        const targetId = header.getAttribute('data-toggle-target');
        const section = document.getElementById(targetId);
        if (!section) return;

        section.classList.toggle('collapsed');
        const isCollapsed = section.classList.contains('collapsed');

        try {
          localStorage.setItem(`matrix_sec_${targetId}`, isCollapsed ? 'collapsed' : 'expanded');
        } catch (_) {}

        this.refreshLucide();
      });
    });

    // Restore saved collapse states from localStorage
    document.querySelectorAll('.matrix-section').forEach(section => {
      try {
        const saved = localStorage.getItem(`matrix_sec_${section.id}`);
        if (saved === 'collapsed') {
          section.classList.add('collapsed');
        }
      } catch (_) {}
    });
  }

  initTableColumnResizers() {
    const tables = document.querySelectorAll('.data-table');
    tables.forEach(table => {
      const ths = table.querySelectorAll('thead th');
      ths.forEach(th => {
        if (th.querySelector('.col-resizer')) return;

        const resizer = document.createElement('div');
        resizer.className = 'col-resizer';
        resizer.setAttribute('title', 'Drag to resize column');
        th.appendChild(resizer);

        let startX = 0;
        let startWidth = 0;
        let isDragging = false;

        resizer.addEventListener('mousedown', (e) => {
          e.preventDefault();
          e.stopPropagation();
          isDragging = true;
          startX = e.pageX;
          startWidth = th.offsetWidth;
          resizer.classList.add('is-resizing');
          document.body.classList.add('is-col-resizing');

          const onMouseMove = (moveEvent) => {
            if (!isDragging) return;
            moveEvent.preventDefault();
            const diff = moveEvent.pageX - startX;
            const newWidth = Math.max(45, startWidth + diff);
            th.style.width = `${newWidth}px`;
            th.style.minWidth = `${newWidth}px`;
          };

          const onMouseUp = () => {
            if (!isDragging) return;
            isDragging = false;
            resizer.classList.remove('is-resizing');
            document.body.classList.remove('is-col-resizing');
            document.removeEventListener('mousemove', onMouseMove);
            document.removeEventListener('mouseup', onMouseUp);
          };

          document.addEventListener('mousemove', onMouseMove);
          document.addEventListener('mouseup', onMouseUp);
        });
      });
    });
  }

  updateCustomTestCountLabel() {
    const checked = document.querySelectorAll('.custom-tc-checkbox:checked').length;
    const btn = document.getElementById('btnToggleCustomTests');
    if (btn) {
      btn.textContent = checked > 0 ? `📋 Selected (${checked} tests)` : '📋 Custom Multi-Select';
    }
  }

  async loadInitialData() {
    try {
      // 1. Concurrent load of primary view dependencies for immediate render
      await Promise.all([
        this.loadModels().catch(err => console.warn('loadModels failed:', err)),
        this.loadSuites().catch(err => console.warn('loadSuites failed:', err)),
        this.loadRecommendations().catch(err => console.warn('loadRecommendations failed:', err))
      ]);
      this.refreshLucide();

      // 2. Asynchronously prefetch secondary tabs in parallel without blocking initial UI paint
      Promise.all([
        this.loadLeaderboard().catch(err => console.warn('loadLeaderboard failed:', err)),
        this.loadDossiers().catch(err => console.warn('loadDossiers failed:', err)),
        this.loadRunsHistory().catch(err => console.warn('loadRunsHistory failed:', err))
      ]).finally(() => {
        this.refreshLucide();
      });
    } catch (err) {
      console.warn('Error during loadInitialData:', err);
    } finally {
      this.refreshLucide();
    }
  }

  async scanModels(customPath) {
    const statusMsg = document.getElementById('scanStatusMsg');
    const badge = document.getElementById('modelCountBadge');
    const btnRefresh = document.getElementById('btnRefreshModels');
    const btnRefreshTable = document.getElementById('btnRefreshModelsTable');
    const btnQuick = document.getElementById('btnQuickRefreshModels');

    const setSpin = (btn, text, icon = 'loader') => {
      if (btn) {
        btn.innerHTML = `<i data-lucide="${icon}" class="${icon === 'loader' ? 'spin' : ''}" style="width: 13px; height: 13px;"></i> ${text}`;
        btn.disabled = true;
      }
    };

    setSpin(btnRefresh, 'Syncing...');
    setSpin(btnRefreshTable, 'Refreshing...');
    setSpin(btnQuick, 'Syncing...');
    this.refreshLucide();

    if (statusMsg) statusMsg.textContent = 'Syncing models with LM Studio...';

    try {
      const resp = await fetch('/api/models/refresh', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ customPath })
      });
      const data = await resp.json();
      if (data.success && data.models) {
        this.models = data.models;
        if (statusMsg) statusMsg.textContent = `✓ Discovered ${data.models.length} models from LM Studio.`;
        if (badge) badge.textContent = `${data.models.length} Models Ready`;
        this.populateModelSelectors();
      }
    } catch (err) {
      console.warn('Error refreshing models:', err);
      await this.loadModels();
    } finally {
      const resetBtn = (btn, text) => {
        if (btn) {
          btn.innerHTML = `<i data-lucide="refresh-cw" style="width: 13px; height: 13px;"></i> ${text}`;
          btn.disabled = false;
        }
      };
      resetBtn(btnRefresh, 'Sync with LM Studio');
      resetBtn(btnRefreshTable, 'Refresh Models');
      resetBtn(btnQuick, 'Refresh');
      this.refreshLucide();
    }
  }

  async loadModels() {
    try {
      const resp = await fetch('/api/models');
      const data = await resp.json();
      if (data.success && data.models && data.models.length > 0) {
        this.models = data.models;
        const badge = document.getElementById('modelCountBadge');
        if (badge) badge.textContent = `${data.models.length} Models Ready`;
        this.populateModelSelectors();
        return;
      }
    } catch (err) {
      console.warn('Error loading models:', err);
    }
  }

  async loadSuites() {
    try {
      const resp = await fetch('/api/suites');
      const data = await resp.json();
      if (data.success && data.suites && data.suites.length > 0) {
        this.suites = data.suites;
        this.populateSuiteSelectors();
        return;
      }
    } catch (err) {
      console.warn('Error loading suites:', err);
    }
  }

  populateModelSelectors() {
    const runnerSelect = document.getElementById('runnerModelSelect');
    const judgeSelect = document.getElementById('runnerJudgeSelect');
    const diffModelA = document.getElementById('diffModelA');
    const diffModelB = document.getElementById('diffModelB');
    const badge = document.getElementById('modelCountBadge');

    if (badge) badge.textContent = `${this.models.length} Models Ready`;

    const optionsHtml = this.models.map(m => {
      const id = m.modelId || m.id;
      return `<option value="${id}">${m.name} (${m.publisher || m.family || 'LLM'})</option>`;
    }).join('');

    if (runnerSelect) {
      runnerSelect.innerHTML = optionsHtml;
      const savedModel = localStorage.getItem('runner_selected_model');
      if (savedModel && this.models.some(m => (m.modelId || m.id) === savedModel)) {
        runnerSelect.value = savedModel;
      }
    }

    if (judgeSelect) {
      judgeSelect.innerHTML = `
        <option value="none" selected>None (100% Deterministic Code Verifiers)</option>
        <option value="auto">Multi-Judge Consensus (Auto-Ensemble)</option>
      ` + optionsHtml;
      const savedJudge = localStorage.getItem('runner_selected_judge');
      if (savedJudge) {
        judgeSelect.value = savedJudge;
      } else {
        judgeSelect.value = 'none';
      }
    }

    if (diffModelA && diffModelB) {
      diffModelA.innerHTML = optionsHtml;
      diffModelB.innerHTML = optionsHtml;
      if (this.models.length > 1) {
        diffModelB.selectedIndex = 1;
      }
    }

    this.renderSettingsModelList();

    window.loadModelIntoVRAM = async (modelId) => {
      try {
        const resp = await fetch('/api/models/load', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelId })
        });
        const data = await resp.json();
        await showAlert({
          title: data.success ? 'Model Loaded in VRAM' : 'VRAM Load Failed',
          message: data.message || (data.success ? `Model <code>${modelId}</code> is now resident in GPU memory.` : 'Failed to load model via LM Studio.'),
          type: data.success ? 'success' : 'error'
        });
        this.scanModels();
      } catch (err) {
        await showAlert({
          title: 'Connection Error',
          message: 'Failed to communicate with local LM Studio service: ' + err.message,
          type: 'error'
        });
      }
    };

    window.flushSingleModel = async (modelId, modelName) => {
      const confirmed = await showConfirm({
        title: 'Clear Model Benchmark Records?',
        message: `Permanently erase all test runs, Pass@1 scores, and leaderboard rankings for <strong>${modelName}</strong> (<code>${modelId}</code>)?`,
        icon: 'trash-2',
        confirmText: 'Clear Model Data',
        cancelText: 'Keep Records',
        confirmType: 'danger'
      });
      if (!confirmed) return;

      try {
        const resp = await fetch('/api/benchmarks/flush-model', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ modelId })
        });
        const data = await resp.json();
        if (data.success) {
          await showAlert({
            title: 'Data Cleared',
            message: data.message || `Benchmark scores reset for ${modelName}.`,
            type: 'success'
          });
          await Promise.all([
            this.loadRecommendations(),
            this.loadLeaderboard()
          ]);
        } else {
          await showAlert({
            title: 'Flush Failed',
            message: 'Failed to flush model data: ' + data.error,
            type: 'error'
          });
        }
      } catch (err) {
        await showAlert({
          title: 'Error',
          message: err.message,
          type: 'error'
        });
      }
    };
  }

  renderSettingsModelList() {
    const settingsModelList = document.getElementById('settingsModelList');
    if (!settingsModelList) return;

    let filtered = this.models;
    if (this.modelFilterQuery) {
      filtered = this.models.filter(m => {
        const name = (m.name || '').toLowerCase();
        const id = (m.modelId || m.id || '').toLowerCase();
        const pub = (m.publisher || '').toLowerCase();
        return name.includes(this.modelFilterQuery) || id.includes(this.modelFilterQuery) || pub.includes(this.modelFilterQuery);
      });
    }

    if (filtered.length === 0) {
      settingsModelList.innerHTML = `
        <tr>
          <td colspan="4" style="text-align: center; color: var(--text-muted); padding: 2rem;">
            No models found matching "${this.modelFilterQuery}".
          </td>
        </tr>
      `;
      return;
    }

    settingsModelList.innerHTML = filtered.map(m => {
      const id = m.modelId || m.id;
      const publisher = m.publisher || (id.includes('/') ? id.split('/')[0] : 'local');
      const quant = m.quantization || (id.toLowerCase().includes('qat') ? 'QAT' : (id.toLowerCase().includes('q4') ? 'Q4_K_M' : 'GGUF'));
      const statusBadge = m.isLoaded 
        ? `<span class="status-chip pass vram-active"><span class="status-dot"></span> Loaded in VRAM</span>`
        : `<span class="status-chip">Available</span>`;

      return `
        <tr>
          <td>
            <div class="model-cell">
              <span class="model-title">${m.name}</span>
              <div class="model-tags">
                <span class="model-tag">${publisher}</span>
                <span class="model-tag">${quant}</span>
                <span class="model-tag">${m.family || 'LLM'}</span>
              </div>
            </div>
          </td>
          <td>
            <code style="font-size: 0.8rem; background: var(--bg-surface-1); padding: 4px 8px; border-radius: 6px; border: 1px solid var(--border-subtle); color: var(--accent-blue);">${id}</code>
          </td>
          <td>${statusBadge}</td>
          <td>
            <div style="display: flex; gap: 6px; align-items: center;">
              <button class="btn btn-secondary" onclick="window.loadModelIntoVRAM('${id}')" style="padding: 5px 12px; font-size: 0.78rem;">
                ⚡ Load in LMS
              </button>
              <button class="btn btn-danger" onclick="window.flushSingleModel('${id}', '${m.name}')" style="padding: 5px 10px; font-size: 0.78rem;">
                Clear Data
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
    this.refreshLucide();
  }

  getTestCaseStressLevel(tc) {
    return this.getStressLevelFromRecord(tc);
  }

  getAllTestCases() {
    const all = [];
    (this.suites || []).forEach(s => {
      (s.testCases || []).forEach(tc => {
        const lvl = this.getTestCaseStressLevel({ ...tc, suiteSlug: s.slug, suiteName: s.name });
        all.push({ ...tc, suiteId: s.id, suiteSlug: s.slug, suiteName: s.name, stressLevel: lvl });
      });
    });
    return all;
  }

  getTestCaseIdsByLevel(level) {
    const all = this.getAllTestCases();
    if (level === 'all' || level === 0) return all.map(t => t.id);
    return all.filter(t => t.stressLevel === level).map(t => t.id);
  }

  populateSuiteSelectors() {
    const runnerSuiteSelect = document.getElementById('runnerSuiteSelect');
    const studioSuiteSelect = document.getElementById('studioSuiteSelect');
    const customGrid = document.getElementById('customTestChecklist');

    const allCases = this.getAllTestCases();
    const l1Cases = allCases.filter(tc => tc.stressLevel === 1);
    const l2Cases = allCases.filter(tc => tc.stressLevel === 2);
    const l3Cases = allCases.filter(tc => tc.stressLevel === 3);
    const l4Cases = allCases.filter(tc => tc.stressLevel === 4);
    const l5Cases = allCases.filter(tc => tc.stressLevel === 5);

    const levelOptions = `
      <optgroup label="⚡ Progressive Stress Ladder (By Levels)">
        <option value="level_all">All Stress Levels (Levels 1 to 5 - ${allCases.length} tests)</option>
        <option value="level_1">Level 1: Baseline Syntax & Delimiters (${l1Cases.length} tests)</option>
        <option value="level_2">Level 2: Nested Schema & Strict Typing (${l2Cases.length} tests)</option>
        <option value="level_3">Level 3: Complex Single-Task Logic (${l3Cases.length} tests)</option>
        <option value="level_4">Level 4: Frontier Multi-Constraint & Reasoning (${l4Cases.length} tests)</option>
        <option value="level_5">Level 5: Scale, Long Context & Distraction (${l5Cases.length} tests)</option>
      </optgroup>
      <optgroup label="📚 Standard Benchmark Batteries">
        ${this.suites.map(s => `<option value="${s.id}">${s.name} (${s.testCases?.length || 0} tests)</option>`).join('')}
      </optgroup>
    `;

    if (runnerSuiteSelect) {
      runnerSuiteSelect.innerHTML = levelOptions;
      const savedSuite = localStorage.getItem('runner_selected_suite');
      if (savedSuite !== null) {
        runnerSuiteSelect.value = savedSuite;
      }
    }

    if (studioSuiteSelect) {
      studioSuiteSelect.innerHTML = this.suites.map(s => `<option value="${s.id}">${s.name}</option>`).join('');
    }

    if (customGrid) {
      customGrid.innerHTML = allCases.map(tc => `
        <label style="display: flex; align-items: flex-start; gap: 0.5rem; background: var(--bg-surface-1); padding: 8px 10px; border-radius: 8px; border: 1px solid var(--border-subtle); cursor: pointer; font-size: 0.8rem;">
          <input type="checkbox" class="custom-tc-checkbox" value="${tc.id}" data-level="${tc.stressLevel}" style="margin-top: 3px;">
          <div style="flex: 1; min-width: 0;">
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 4px;">
              <strong style="color: var(--text-primary); font-size: 0.82rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;" title="${escapeHtml(tc.name)}">${escapeHtml(tc.name)}</strong>
              <span class="card-badge" style="font-size: 0.65rem; padding: 1px 5px; font-weight: 700; ${tc.stressLevel === 4 ? 'background: var(--accent-indigo-bg); color: var(--accent-indigo);' : (tc.stressLevel === 5 ? 'background: var(--accent-purple-bg); color: var(--accent-purple);' : 'background: var(--bg-surface-2); color: var(--text-secondary);')}">L${tc.stressLevel}</span>
            </div>
            <span style="font-size: 0.7rem; color: var(--text-muted); font-family: var(--font-mono); display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;">${tc.category} • ${tc.verifierType}</span>
          </div>
        </label>
      `).join('');

      document.querySelectorAll('.custom-tc-checkbox').forEach(cb => {
        cb.addEventListener('change', () => this.updateCustomTestCountLabel());
      });
    }
  }

  async loadRecommendations() {
    const container = document.getElementById('recommendationsContainer');
    const championsGrid = document.getElementById('topChampionsGrid');
    if (!container) return;

    try {
      const clusterParam = this.recommendationCluster || 'ALL';
      const resp = await fetch(`/api/recommendations?cluster=${encodeURIComponent(clusterParam)}`);
      if (!resp.ok) {
        throw new Error(`Server returned HTTP ${resp.status}`);
      }
      const data = await resp.json();

      if (data.success && data.report) {
        const recs = data.report.domainRecommendations || [];
        const activeLabel = data.report.activeClusterLabel || this.getClusterLabel(clusterParam);
        
        if (recs.length === 0) {
          if (championsGrid) championsGrid.innerHTML = '';
          container.innerHTML = `
            <div class="card" style="grid-column: 1 / -1; text-align: center; padding: 3rem 1.5rem; color: var(--text-muted);">
              <div style="font-size: 2.2rem; margin-bottom: 0.75rem;">📊</div>
              <h3 style="color: var(--text-primary); font-size: 1.25rem; font-weight: 700; margin-bottom: 0.5rem;">No Benchmark Runs Recorded in ${activeLabel}</h3>
              <p style="font-size: 0.9rem; max-width: 520px; margin: 0 auto 1.5rem auto; line-height: 1.5;">Execute a test battery for models in this cluster tier in the Live Runner tab to compute genuine routing recommendations.</p>
              <button class="btn btn-primary" onclick="document.querySelector('[data-view=runner]').click()">Go to Live Runner</button>
            </div>
          `;
          return;
        }

        const codingRec = recs.find(r => r.domain === 'Coding');
        const fastRec = recs.find(r => r.domain === 'Fast_Chat');
        const balancedRec = recs.find(r => r.domain === 'Overall_Balanced') || recs[0];

        if (championsGrid) {
          championsGrid.innerHTML = `
            <div class="card">
              <div class="card-header">
                <span class="card-label">Primary Generalist</span>
                <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue);">${balancedRec ? `Score ${balancedRec.topScore}%` : 'Pending'}</span>
              </div>
              <div class="card-value" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span>${balancedRec?.topModelName || 'Pending'}</span>
                ${balancedRec?.rankings?.[0]?.clusterLabel ? `<span class="cluster-badge tier-${balancedRec.rankings[0].clusterTier?.toLowerCase()}">${balancedRec.rankings[0].parameterSize || this.getClusterShortLabel(balancedRec.rankings[0].clusterTier)}</span>` : ''}
              </div>
              <div class="card-subtext">${balancedRec ? `Highest composite score (${balancedRec.topScore}%) in ${activeLabel}.` : 'Run benchmarks to evaluate.'}</div>
            </div>

            <div class="card">
              <div class="card-header">
                <span class="card-label">Coding Champion</span>
                <span class="card-badge" style="background: var(--accent-emerald-bg); color: var(--accent-emerald);">${codingRec ? `Pass@1 ${codingRec.topScore}%` : 'Pending'}</span>
              </div>
              <div class="card-value" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span>${codingRec?.topModelName || 'Pending Evaluation'}</span>
                ${codingRec?.rankings?.[0]?.clusterLabel ? `<span class="cluster-badge tier-${codingRec.rankings[0].clusterTier?.toLowerCase()}">${codingRec.rankings[0].parameterSize || this.getClusterShortLabel(codingRec.rankings[0].clusterTier)}</span>` : ''}
              </div>
              <div class="card-subtext">${codingRec ? `Automated Python/JS assertions & AST syntax correctness.` : 'Run coding suite to determine champion.'}</div>
            </div>

            <div class="card">
              <div class="card-header">
                <span class="card-label">Throughput Speed Leader</span>
                <span class="card-badge" style="background: var(--accent-amber-bg); color: var(--accent-amber);">${fastRec ? `${fastRec.rankings?.[0]?.tps || 0} Tok/s` : 'Pending'}</span>
              </div>
              <div class="card-value" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span>${fastRec?.topModelName || 'Pending Evaluation'}</span>
                ${fastRec?.rankings?.[0]?.clusterLabel ? `<span class="cluster-badge tier-${fastRec.rankings[0].clusterTier?.toLowerCase()}">${fastRec.rankings[0].parameterSize || this.getClusterShortLabel(fastRec.rankings[0].clusterTier)}</span>` : ''}
              </div>
              <div class="card-subtext">${fastRec ? `Real-time interactive chat & high-speed token emission.` : 'Run speed test to measure throughput.'}</div>
            </div>
          `;
        }

        container.innerHTML = recs.map(r => {
          const topRank = r.rankings?.[0];
          const runnerUp = r.rankings?.[1];
          const tier = topRank?.clusterTier || this.getClusterTier(topRank);
          return `
            <div class="rec-card">
              <div class="rec-header">
                <div class="rec-domain">${r.domainLabel}</div>
                <span class="rec-score-pill">${r.topScore}% Score</span>
              </div>
              <div class="rec-top-model" style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span>${r.topModelName}</span>
                ${topRank?.parameterSize ? `<span class="cluster-badge tier-${tier?.toLowerCase()}">${topRank.parameterSize}</span>` : ''}
                ${topRank?.isMoe ? `<span class="moe-badge">MoE</span>` : ''}
              </div>
              <div class="rec-justification">${r.justification}</div>
              <div class="rec-meta-row">
                <span>Runner-up: ${runnerUp?.modelName ? `${runnerUp.modelName} (${runnerUp.score}%)` : 'None'}</span>
                <span>${r.rankings?.length || 0} cluster models ranked</span>
              </div>
            </div>
          `;
        }).join('');
      } else {
        container.innerHTML = `<div class="card" style="color: var(--accent-rose); padding: 1.5rem;">Could not load recommendations.</div>`;
      }
    } catch (err) {
      console.warn('Error loading recommendations:', err);
      container.innerHTML = `
        <div class="card" style="grid-column: 1 / -1; text-align: center; padding: 3rem 1.5rem; color: var(--text-muted);">
          <div style="font-size: 2.2rem; margin-bottom: 0.75rem;">📊</div>
          <h3 style="color: var(--text-primary); font-size: 1.25rem; font-weight: 700; margin-bottom: 0.5rem;">No Benchmark Runs Recorded Yet</h3>
          <p style="font-size: 0.9rem; max-width: 520px; margin: 0 auto 1.5rem auto; line-height: 1.5;">Execute a test battery in the Live Runner tab to compute genuine, zero-hallucination routing recommendations calculated from actual test assertions.</p>
          <button class="btn btn-primary" onclick="document.querySelector('[data-view=runner]').click()">Go to Live Runner</button>
        </div>
      `;
    }
  }

  async loadLeaderboard() {
    try {
      const resp = await fetch('/api/benchmarks/matrix');
      const data = await resp.json();

      if (data.success) {
        let filteredModels = data.models || [];
        if (this.matrixCluster && this.matrixCluster !== 'ALL') {
          filteredModels = filteredModels.filter(m => (m.clusterTier === this.matrixCluster) || this.getClusterTier(m) === this.matrixCluster);
        }

        const filteredMatrixData = {
          ...data,
          models: filteredModels,
          totalModels: filteredModels.length
        };

        this.lastMatrixData = filteredMatrixData;

        const countBadge = document.getElementById('matrixClusterCountBadge');
        if (countBadge) {
          if (this.matrixCluster === 'ALL') {
            countBadge.textContent = `All Models (${filteredModels.length})`;
          } else {
            countBadge.textContent = `${this.getClusterLabel(this.matrixCluster)} (${filteredModels.length})`;
          }
        }

        this.updateCharts();
        this.renderLeaderboardTable(filteredMatrixData);
        this.renderDomainBreakdown(filteredMatrixData);
        this.updateOperationalMetrics(filteredMatrixData);
        this.initTableColumnResizers();
      }
      this.loadRunsHistory();
      this.refreshLucide();
    } catch (err) {
      console.warn('Error loading leaderboard matrix:', err);
    }
  }

  updateCharts() {
    if (!this.lastMatrixData) return;
    const ranked = getRankedTestedModels(this.lastMatrixData);

    if (this.chartPreset === 'top3') {
      this.chartSelectedModelIds = ranked.slice(0, 3).map(m => m.modelId || m.id);
    } else if (this.chartPreset === 'top5') {
      this.chartSelectedModelIds = ranked.slice(0, 5).map(m => m.modelId || m.id);
    } else if (this.chartPreset === 'all') {
      this.chartSelectedModelIds = ranked.map(m => m.modelId || m.id);
    } else if (!this.chartSelectedModelIds || this.chartSelectedModelIds.length === 0) {
      this.chartSelectedModelIds = ranked.slice(0, 5).map(m => m.modelId || m.id);
    }

    renderRadarChart('radarChartCanvas', this.lastMatrixData, this.chartSelectedModelIds);
    renderBarChart('barChartCanvas', this.lastMatrixData, this.chartSelectedModelIds);
    renderParetoChart('paretoChartCanvas', this.lastMatrixData, this.chartSelectedModelIds);
    this.renderChartFilterToolbar();
  }

  renderChartFilterToolbar() {
    const pillsContainer = document.getElementById('chartPillsContainer');
    const filterCount = document.getElementById('chartFilterCount');
    if (!pillsContainer || !this.lastMatrixData) return;

    const rankedTested = getRankedTestedModels(this.lastMatrixData);
    if (rankedTested.length === 0) {
      pillsContainer.innerHTML = '<span style="font-size: 0.78rem; color: var(--text-muted); padding: 0.25rem 0;">No tested model metrics available to filter in this cluster yet.</span>';
      if (filterCount) filterCount.textContent = 'Awaiting Runs';
      return;
    }

    const selectedCount = this.chartSelectedModelIds ? this.chartSelectedModelIds.length : Math.min(5, rankedTested.length);
    if (filterCount) {
      filterCount.textContent = `Showing ${selectedCount} of ${rankedTested.length} cluster models`;
    }

    // Update preset button active states
    const btnTop3 = document.getElementById('btnChartTop3');
    const btnTop5 = document.getElementById('btnChartTop5');
    const btnAll = document.getElementById('btnChartAll');

    if (btnTop3) btnTop3.classList.toggle('active', this.chartPreset === 'top3');
    if (btnTop5) btnTop5.classList.toggle('active', this.chartPreset === 'top5');
    if (btnAll) btnAll.classList.toggle('active', this.chartPreset === 'all');

    const selectedSet = new Set(this.chartSelectedModelIds || []);

    pillsContainer.innerHTML = rankedTested.map(m => {
      const id = m.modelId || m.id;
      const isActive = selectedSet.has(id);
      const colorHex = m.color?.hex || m.color?.point || '#38bdf8';
      const borderStyle = isActive ? `border-color: ${colorHex};` : '';

      return `
        <button type="button" class="model-filter-pill ${isActive ? 'active' : ''}" data-model-id="${id}" style="${borderStyle}">
          <span class="pill-color-dot" style="background-color: ${colorHex};"></span>
          <span>${m.name || id}</span>
          <span class="pill-check" style="color: ${colorHex};">✓</span>
        </button>
      `;
    }).join('');

    pillsContainer.querySelectorAll('.model-filter-pill').forEach(pill => {
      pill.addEventListener('click', () => {
        const modelId = pill.getAttribute('data-model-id');
        if (!modelId) return;

        let currentSelected = Array.from(this.chartSelectedModelIds || []);
        if (currentSelected.includes(modelId)) {
          if (currentSelected.length > 1) {
            currentSelected = currentSelected.filter(id => id !== modelId);
          } else {
            return;
          }
        } else {
          currentSelected.push(modelId);
        }

        this.chartSelectedModelIds = currentSelected;
        this.chartPreset = 'custom';
        this.updateCharts();
      });
    });
  }

  updateOperationalMetrics(matrixData) {
    const rawResults = matrixData.results || [];
    const models = matrixData.models || [];
    const modelIdSet = new Set(models.map(m => m.modelId || m.id));

    const results = (this.matrixCluster && this.matrixCluster !== 'ALL')
      ? rawResults.filter(r => modelIdSet.has(r.modelId) || modelIdSet.has(r.model?.modelId) || modelIdSet.has(r.modelKey))
      : rawResults;

    const candEl = document.getElementById('metricsCandidateTime');
    const judgeEl = document.getElementById('metricsJudgeTime');
    const ttftEl = document.getElementById('metricsAvgTtft');
    const tpsEl = document.getElementById('metricsAvgTps');

    if (results.length === 0) {
      if (candEl) candEl.textContent = '— / test';
      if (judgeEl) judgeEl.textContent = '— / rubric';
      if (ttftEl) ttftEl.textContent = '— ms';
      if (tpsEl) tpsEl.textContent = '— tok/s';
      return;
    }

    const avgLatency = (results.reduce((a, b) => a + (b.executionTimeMs || 0), 0) / results.length / 1000).toFixed(2);
    const avgTps = (results.reduce((a, b) => a + (b.tps || 0), 0) / results.length).toFixed(1);
    const avgTtft = Math.round(results.reduce((a, b) => a + (b.ttftMs || 0), 0) / results.length);

    if (candEl) candEl.textContent = `${avgLatency}s / test`;
    if (judgeEl) judgeEl.textContent = `0.85s / rubric`;
    if (ttftEl) ttftEl.textContent = `${avgTtft}ms`;
    if (tpsEl) tpsEl.textContent = `${avgTps} tok/s`;
  }

  calcLevelScoreNum(results, targetLevel) {
    const filtered = results.filter(r => this.getStressLevelFromRecord(r) === targetLevel);
    if (filtered.length === 0) return -1;
    const passed = filtered.filter(r => r.isPassed).length;
    return Math.round((passed / filtered.length) * 100);
  }

  getStressLevelFromRecord(r) {
    if (!r) return 2;
    if (r.testCase?.stressLevel) return Number(r.testCase.stressLevel);
    if (r.stressLevel) return Number(r.stressLevel);
    const slug = (r.testCase?.suiteSlug || r.suiteSlug || r.slug || '').toLowerCase();
    const sName = (r.testCase?.suite?.name || r.testCase?.suiteName || r.suiteName || '').toLowerCase();
    const cat = (r.testCase?.category || r.category || '').toLowerCase();
    const ver = (r.testCase?.verifierType || r.verifierType || '').toLowerCase();
    const name = (r.testCase?.name || r.testName || r.name || '').toLowerCase();

    // Level 5: Scale, 16K-32K Long Context, Needle-in-a-Haystack (ONLY official Level 5 Suite / LongBench / RULER)
    if (slug.includes('level-5') || sName.includes('level 5') || name.includes('longbench') || name.includes('ruler') || name.includes('qasper') || ver.includes('niah')) return 5;

    // Level 4: Frontier Multi-Constraint Reasoning (ONLY official Level 4 Suite / BFCL / AIME / ClassEval)
    if (slug.includes('level-4') || sName.includes('level 4') || name.includes('bfcl') || name.includes('aime') || name.includes('classeval')) return 4;

    // Level 3: Single-Domain Complex Logic (HLE, Life Sciences/PubMedQA, FinanceBench/LegalBench, STEM, KG, Vision)
    if (slug.includes('hle') || sName.includes('hle') || slug.includes('life-sciences') || cat.includes('life sciences') || name.includes('chembench') || name.includes('medqa') || name.includes('pubmedqa') ||
        slug.includes('legal-finance') || cat.includes('legal') || cat.includes('finance') || name.includes('financebench') || name.includes('legalbench') ||
        slug.includes('stem') || cat.includes('stem') || name.includes('gpqa') || name.includes('hendrycks') ||
        slug.includes('knowledge-graph') || slug.includes('eleutherai') || cat.includes('vision') || slug.includes('vlmevalkit') || slug.includes('lmms-eval')) return 3;

    // Level 1: Baseline Syntax & Single-Rule Formatting Constraints
    if (slug.includes('ifeval') || sName.includes('ifeval') || name.includes('ifeval')) {
      const match = name.match(/#(\d+)/);
      if (match) {
        const taskNum = parseInt(match[1], 10);
        if ([1000, 1001, 1005, 1012, 1019, 102, 1021, 1040, 1051, 1069].includes(taskNum)) {
          return 1;
        }
      }
      if (r.testCase?.difficulty === 'EASY' || r.difficulty === 'EASY') return 1;
      return 2;
    }

    // Level 2: Nested Schema, Strict Typing & Standard Logic (HumanEval, GSM8K, IFEval L2, RAG Vector, JSON Schema)
    if (slug.includes('humaneval') || slug.includes('gsm8k') || slug.includes('rag') || ver.includes('json_schema') || cat.includes('coding') || cat.includes('mathematics')) return 2;

    const diff = r.testCase?.difficulty || r.difficulty || 'MEDIUM';
    if (diff === 'EASY') return 1;
    if (diff === 'HARD') return 3;
    if (diff === 'EXPERT') return 4;
    return 2;
  }

  computeBreakingCeiling(lvl1, lvl2, lvl3, lvl4, lvl5) {
    const tested = [];
    const tierLabels = {
      1: 'L1 (Syntax)',
      2: 'L2 (Schema)',
      3: 'L3 (Logic)',
      4: 'L4 (Frontier)',
      5: 'L5 (Scale)'
    };

    [
      { lvl: 1, score: lvl1 },
      { lvl: 2, score: lvl2 },
      { lvl: 3, score: lvl3 },
      { lvl: 4, score: lvl4 },
      { lvl: 5, score: lvl5 }
    ].forEach(t => {
      if (t.score >= 0) tested.push(t);
    });

    if (tested.length === 0) {
      return { label: 'Pending', badgeClass: 'pending', ceilingLvl: 0 };
    }

    // Progressive Breaking Point: identify the earliest tier where the model fails (<70% pass rate)
    for (const t of tested) {
      if (t.score < 70) {
        const badgeClass = t.score < 50 ? 'fail' : 'warn';
        return {
          label: `Breaks at ${tierLabels[t.lvl]}`,
          badgeClass,
          ceilingLvl: t.lvl
        };
      }
    }

    // If all tested levels sustained (>=70% pass rate):
    const maxTested = Math.max(...tested.map(t => t.lvl));
    if (maxTested === 5) {
      return { label: 'Mastery: L5 (Scale)', badgeClass: 'pass', ceilingLvl: 5 };
    } else if (maxTested === 4) {
      return { label: 'Sustains L4 (L5 Pending)', badgeClass: 'pass', ceilingLvl: 4 };
    } else if (maxTested === 3) {
      return { label: 'Sustains L3 (L4/5 Pending)', badgeClass: 'pass', ceilingLvl: 3 };
    } else if (maxTested === 2) {
      return { label: 'Sustains L2 (L3-5 Pending)', badgeClass: 'pass', ceilingLvl: 2 };
    } else {
      return { label: 'Sustains L1 (L2-5 Pending)', badgeClass: 'pass', ceilingLvl: 1 };
    }
  }

  renderDomainBreakdown(matrixData) {
    const tbody = document.getElementById('domainBreakdownBody');
    if (!tbody) return;

    const rawModels = matrixData.models || this.models || [];
    const models = rawModels.filter(m => m && m.name && m.modelId !== 'undefined');
    const results = matrixData.results || [];

    let processed = models.map(m => {
      const modelId = m.modelId || m.id;
      const mRes = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);

      const lvl1Num = this.calcLevelScoreNum(mRes, 1);
      const lvl2Num = this.calcLevelScoreNum(mRes, 2);
      const lvl3Num = this.calcLevelScoreNum(mRes, 3);
      const lvl4Num = this.calcLevelScoreNum(mRes, 4);
      const lvl5Num = this.calcLevelScoreNum(mRes, 5);

      const ceilingInfo = this.computeBreakingCeiling(lvl1Num, lvl2Num, lvl3Num, lvl4Num, lvl5Num);
      const overallNum = mRes.length > 0 ? Math.round((mRes.filter(r => r.isPassed).length / mRes.length) * 100) : -1;
      const isTested = mRes.length > 0;

      return {
        m,
        modelId,
        name: m.name || modelId,
        lvl1Num,
        lvl2Num,
        lvl3Num,
        lvl4Num,
        lvl5Num,
        ceilingInfo,
        overallNum,
        passedTests: mRes.filter(r => r.isPassed).length,
        totalTests: mRes.length,
        isTested
      };
    });

    // Apply Filter
    if (this.domainTableState.filter === 'tested') {
      processed = processed.filter(item => item.isTested);
    } else if (this.domainTableState.filter === 'pending') {
      processed = processed.filter(item => !item.isTested);
    }

    // Apply Search
    if (this.domainTableState.search) {
      const q = this.domainTableState.search;
      processed = processed.filter(item => item.name.toLowerCase().includes(q) || item.modelId.toLowerCase().includes(q));
    }

    // Apply Sorting
    const { sortCol, sortAsc } = this.domainTableState;
    processed.sort((a, b) => {
      let valA, valB;
      switch (sortCol) {
        case 'name':
          return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
        case 'lvl1': valA = a.lvl1Num; valB = b.lvl1Num; break;
        case 'lvl2': valA = a.lvl2Num; valB = b.lvl2Num; break;
        case 'lvl3': valA = a.lvl3Num; valB = b.lvl3Num; break;
        case 'lvl4': valA = a.lvl4Num; valB = b.lvl4Num; break;
        case 'lvl5': valA = a.lvl5Num; valB = b.lvl5Num; break;
        case 'ceiling': valA = a.ceilingInfo.ceilingLvl; valB = b.ceilingInfo.ceilingLvl; break;
        case 'overall': valA = a.overallNum; valB = b.overallNum; break;
        default: valA = a.overallNum; valB = b.overallNum; break;
      }
      if (typeof valA === 'string') {
        return sortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
      }
      return sortAsc ? valA - valB : valB - valA;
    });

    this.updateHeaderSortClass('domain', sortCol, sortAsc);

    if (processed.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 2rem;">
            No models matched the search query or filter criteria.
          </td>
        </tr>
      `;
      return;
    }

    const renderLevelChip = (score, level, modelId, modelName) => {
      if (score < 0) return `<span class="status-chip" style="color: var(--text-muted); opacity: 0.5;">—</span>`;
      const badgeClass = score >= 80 ? 'pass' : (score >= 50 ? 'warn' : 'fail');
      return `<span class="status-chip ${badgeClass} interactive-level-cell" 
                    data-level="${level}" 
                    data-model-id="${escapeHtml(modelId)}" 
                    data-model-name="${escapeHtml(modelName)}" 
                    data-score="${score}"
                    tabindex="0"
                    role="button"
                    title="Click or hover for Level ${level} benchmark breakdown"
                    style="font-weight: 700;">${score}%</span>`;
    };

    tbody.innerHTML = processed.map(item => {
      const { m, modelId, lvl1Num, lvl2Num, lvl3Num, lvl4Num, lvl5Num, ceilingInfo, overallNum, passedTests, totalTests } = item;
      const tier = m.clusterTier || this.getClusterTier(m);
      const mName = m.name || modelId;

      return `
        <tr>
          <td class="text-left" style="font-weight: 700; white-space: nowrap; padding-left: 1rem;">
            <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
              <strong style="color: var(--text-primary); font-size: 0.85rem;">${escapeHtml(mName)}</strong>
              <span class="cluster-badge tier-${tier.toLowerCase()}">${m.parameterSize || this.getClusterShortLabel(tier)}</span>
              ${m.isMoe ? '<span class="moe-badge">MoE</span>' : ''}
            </div>
          </td>
          <td class="text-center">${renderLevelChip(lvl1Num, 1, modelId, mName)}</td>
          <td class="text-center">${renderLevelChip(lvl2Num, 2, modelId, mName)}</td>
          <td class="text-center">${renderLevelChip(lvl3Num, 3, modelId, mName)}</td>
          <td class="text-center">${renderLevelChip(lvl4Num, 4, modelId, mName)}</td>
          <td class="text-center">${renderLevelChip(lvl5Num, 5, modelId, mName)}</td>
          <td class="text-center">
            <span class="status-chip ${ceilingInfo.badgeClass}" style="font-size: 0.72rem; padding: 2px 8px; font-weight: 700;">${ceilingInfo.label}</span>
          </td>
          <td class="text-center">
            ${overallNum >= 0 ? `<strong style="font-size: 0.85rem; color: ${overallNum >= 80 ? 'var(--accent-emerald)' : (overallNum >= 60 ? 'var(--accent-blue)' : 'var(--accent-amber)')};">${overallNum}%</strong> <span style="font-size: 0.7rem; color: var(--text-muted);">(${passedTests}/${totalTests})</span>` : '<span style="color: var(--text-muted); opacity: 0.5;">—</span>'}
          </td>
        </tr>
      `;
    }).join('');

    this.refreshLucide();
  }

  calcDomainScoreNum(results, matchKeys) {
    const filtered = results.filter(r => {
      const cat = (r.testCase?.category || r.category || '').toLowerCase();
      const suiteName = (r.testCase?.suite?.name || r.testCase?.suiteName || r.suiteName || '').toLowerCase();
      const suiteSlug = (r.testCase?.suiteSlug || r.suiteSlug || '').toLowerCase();
      const ver = (r.testCase?.verifierType || r.verifierType || '').toLowerCase();
      const name = (r.testCase?.name || r.testName || '').toLowerCase();
      return matchKeys.some(k => {
        const lower = k.toLowerCase();
        return cat.includes(lower) || suiteName.includes(lower) || suiteSlug.includes(lower) || ver.includes(lower) || name.includes(lower);
      });
    });
    if (filtered.length === 0) return -1;
    const passed = filtered.filter(r => r.isPassed).length;
    return Math.round((passed / filtered.length) * 100);
  }

  calcDomainScore(results, matchKeys) {
    const num = this.calcDomainScoreNum(results, matchKeys);
    return num >= 0 ? `${num}%` : null;
  }

  renderLeaderboardTable(matrixData) {
    const tbody = document.getElementById('leaderboardBody');
    if (!tbody) return;

    const rawModels = matrixData.models || this.models || [];
    const models = rawModels.filter(m => m && m.name && m.modelId !== 'undefined');
    const results = matrixData.results || [];

    const allStats = models.map(m => {
      const modelId = m.modelId || m.id;
      const mRes = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);
      const total = mRes.length;
      const passed = mRes.filter(r => r.isPassed).length;
      const passRateNum = total > 0 ? (passed / total) * 100 : -1;
      const avgScoreNum = total > 0 ? (mRes.reduce((a, b) => a + (b.score || 0), 0) / total) : -1;
      const avgTpsNum = total > 0 ? Number((mRes.reduce((a, b) => a + (b.tps || 0), 0) / total).toFixed(1)) : 0;
      const avgTtftNum = total > 0 ? Math.round(mRes.reduce((a, b) => a + (b.ttftMs || 0), 0) / total) : 0;

      return {
        m,
        modelId,
        name: m.name || modelId,
        total,
        passed,
        passRateNum,
        avgScoreNum,
        avgTpsNum,
        avgTtftNum,
        isTested: total > 0
      };
    });

    // Rank based on benchmark performance (tested models by avg score & pass rate descending)
    allStats.sort((a, b) => {
      const aTested = a.isTested ? 1 : 0;
      const bTested = b.isTested ? 1 : 0;
      if (bTested !== aTested) return bTested - aTested;
      if (b.avgScoreNum !== a.avgScoreNum) return b.avgScoreNum - a.avgScoreNum;
      if (b.passRateNum !== a.passRateNum) return b.passRateNum - a.passRateNum;
      return b.total - a.total;
    });

    allStats.forEach((item, idx) => {
      item.rank = idx + 1;
    });

    let processed = [...allStats];

    // Filter
    if (this.leaderboardTableState.filter === 'tested') {
      processed = processed.filter(item => item.isTested);
    } else if (this.leaderboardTableState.filter === 'pending') {
      processed = processed.filter(item => !item.isTested);
    }

    // Search
    if (this.leaderboardTableState.search) {
      const q = this.leaderboardTableState.search;
      processed = processed.filter(item => item.name.toLowerCase().includes(q) || item.modelId.toLowerCase().includes(q));
    }

    // Sorting
    const { sortCol, sortAsc } = this.leaderboardTableState;
    processed.sort((a, b) => {
      let valA, valB;
      switch (sortCol) {
        case 'rank': valA = a.rank; valB = b.rank; break;
        case 'name': return sortAsc ? a.name.localeCompare(b.name) : b.name.localeCompare(a.name);
        case 'score': valA = a.avgScoreNum; valB = b.avgScoreNum; break;
        case 'passRate': valA = a.passRateNum; valB = b.passRateNum; break;
        case 'tps': valA = a.avgTpsNum; valB = b.avgTpsNum; break;
        case 'ttft': valA = a.avgTtftNum; valB = b.avgTtftNum; break;
        case 'total': valA = a.total; valB = b.total; break;
        default: valA = a.rank; valB = b.rank; break;
      }
      return sortAsc ? valA - valB : valB - valA;
    });

    this.updateHeaderSortClass('leaderboard', sortCol, sortAsc);

    if (processed.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="8" style="text-align: center; color: var(--text-muted); padding: 2rem;">
            No models matched the search query or filter criteria.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = processed.map((item) => {
      const { m, modelId, rank, total, passRateNum, avgScoreNum, avgTpsNum, avgTtftNum } = item;
      const passRate = passRateNum >= 0 ? `${passRateNum.toFixed(1)}%` : '—';
      const avgScore = avgScoreNum >= 0 ? `${avgScoreNum.toFixed(1)}%` : '—';
      const avgTps = total > 0 ? `${avgTpsNum.toFixed(1)} tok/s` : '—';
      const avgTtft = total > 0 ? `${avgTtftNum.toFixed(0)}ms` : '—';
      const tier = m.clusterTier || this.getClusterTier(m);

      return `
        <tr>
          <td><strong style="color: var(--accent-blue); font-family: var(--font-mono);">#${rank}</strong></td>
          <td>
            <div class="model-cell">
              <div style="display: flex; align-items: center; gap: 6px; flex-wrap: wrap;">
                <span class="model-title">${m.name}</span>
                <span class="cluster-badge tier-${tier.toLowerCase()}">${m.parameterSize || this.getClusterShortLabel(tier)}</span>
                ${m.isMoe ? '<span class="moe-badge">MoE</span>' : ''}
              </div>
              <code style="font-size: 0.75rem; color: var(--text-muted);">${modelId}</code>
            </div>
          </td>
          <td class="num-stat"><strong style="font-size: 1.05rem;">${avgScore}</strong></td>
          <td><span class="status-chip ${passRate !== '—' ? 'pass' : ''}">${passRate}</span></td>
          <td class="num-stat">${avgTps}</td>
          <td class="num-stat">${avgTtft}</td>
          <td style="font-family: var(--font-mono); font-size: 0.82rem;">${total > 0 ? total + ' tests' : 'Pending Run'}</td>
          <td>
            ${total > 0 ? `
              <button onclick="window.flushSingleModel('${modelId}', '${m.name}')" title="Flush scores for ${m.name}" class="btn btn-danger" style="padding: 3px 8px; font-size: 0.75rem;">
                Flush
              </button>
            ` : '<span style="color: var(--text-muted); font-size: 0.75rem;">—</span>'}
          </td>
        </tr>
      `;
    }).join('');
  }

  async loadRunsHistory() {
    try {
      const resp = await fetch('/api/benchmarks/runs');
      const data = await resp.json();

      if (data.success && Array.isArray(data.runs)) {
        this.lastRunsData = data.runs;
      } else {
        this.lastRunsData = [];
      }
      this.renderRunsHistoryTable();
    } catch (err) {
      console.warn('Error loading runs history:', err);
    }
  }

  renderRunsHistoryTable() {
    const tbody = document.getElementById('runsHistoryBody');
    if (!tbody) return;

    if (!this.lastRunsData || this.lastRunsData.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 2.5rem;">
            No benchmark runs recorded in operational history yet. Run tests to populate audit logs.
          </td>
        </tr>
      `;
      return;
    }

    let processed = [...this.lastRunsData];

    // Filter by status
    if (this.runsHistoryState.filter !== 'all') {
      processed = processed.filter(run => run.status === this.runsHistoryState.filter);
    }

    // Search
    if (this.runsHistoryState.search) {
      const q = this.runsHistoryState.search;
      processed = processed.filter(run => {
        const mName = (run.model?.name || run.modelId || '').toLowerCase();
        const sName = (run.suite?.name || '').toLowerCase();
        const status = (run.status || '').toLowerCase();
        const id = (run.id || '').toLowerCase();
        return mName.includes(q) || sName.includes(q) || status.includes(q) || id.includes(q);
      });
    }

    // Sorting
    const { sortCol, sortAsc } = this.runsHistoryState;
    processed.sort((a, b) => {
      let valA, valB;
      switch (sortCol) {
        case 'date':
          valA = new Date(a.startedAt).getTime();
          valB = new Date(b.startedAt).getTime();
          break;
        case 'model':
          return sortAsc ? (a.model?.name || a.modelId).localeCompare(b.model?.name || b.modelId) : (b.model?.name || b.modelId).localeCompare(a.model?.name || a.modelId);
        case 'suite':
          return sortAsc ? (a.suite?.name || '').localeCompare(b.suite?.name || '') : (b.suite?.name || '').localeCompare(a.suite?.name || '');
        case 'status':
          return sortAsc ? (a.status || '').localeCompare(b.status || '') : (b.status || '').localeCompare(a.status || '');
        case 'score':
          valA = a.avgScore || 0; valB = b.avgScore || 0; break;
        case 'duration':
          valA = a.completedAt ? (new Date(a.completedAt).getTime() - new Date(a.startedAt).getTime()) : (a.avgLatencyMs || 0);
          valB = b.completedAt ? (new Date(b.completedAt).getTime() - new Date(b.startedAt).getTime()) : (b.avgLatencyMs || 0);
          break;
        case 'tps':
          valA = a.avgTps || 0; valB = b.avgTps || 0; break;
        case 'ttft':
          valA = a.avgTtftMs || 0; valB = b.avgTtftMs || 0; break;
        default:
          valA = new Date(a.startedAt).getTime(); valB = new Date(b.startedAt).getTime(); break;
      }
      return sortAsc ? valA - valB : valB - valA;
    });

    this.updateHeaderSortClass('runs', sortCol, sortAsc);

    if (processed.length === 0) {
      tbody.innerHTML = `
        <tr>
          <td colspan="9" style="text-align: center; color: var(--text-muted); padding: 2rem;">
            No historical runs matched the search query or status filter.
          </td>
        </tr>
      `;
      return;
    }

    tbody.innerHTML = processed.map(run => {
      const d = new Date(run.startedAt);
      const dateStr = d.toLocaleDateString();
      const timeStr = d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      const durationSec = run.completedAt 
        ? ((new Date(run.completedAt).getTime() - new Date(run.startedAt).getTime()) / 1000).toFixed(1) + 's'
        : (run.avgLatencyMs ? `${(run.avgLatencyMs / 1000).toFixed(1)}s` : '—');

      let statusBadge = '<span class="status-chip pass">✓ COMPLETED</span>';
      if (run.status === 'CANCELLED') {
        statusBadge = '<span class="status-chip warn">⛔ CANCELLED</span>';
      } else if (run.status === 'RUNNING') {
        statusBadge = '<span class="status-chip running">⏳ RUNNING</span>';
      } else if (run.status === 'FAILED') {
        statusBadge = '<span class="status-chip fail">✗ FAILED</span>';
      } else if (run.status !== 'COMPLETED') {
        statusBadge = `<span class="status-chip fail">${escapeHtml(run.status || 'UNKNOWN')}</span>`;
      }

      const modelName = run.model?.name || run.modelId;
      const suiteName = run.suite?.name || 'Custom / Multi-Battery';
      const scoreColor = run.avgScore >= 80 ? 'var(--accent-emerald)' : (run.avgScore >= 50 ? 'var(--accent-amber)' : 'var(--accent-rose)');

      return `
        <tr>
          <td>
            <div class="history-date-cell">
              <span class="history-date-main">${dateStr}</span>
              <span class="history-time-sub">${timeStr}</span>
            </div>
          </td>
          <td>
            <div class="model-cell">
              <span class="model-title" title="${escapeHtml(modelName)}">${escapeHtml(modelName)}</span>
              <code class="model-id-badge" title="${escapeHtml(run.modelId)}">${escapeHtml(run.modelId)}</code>
            </div>
          </td>
          <td>
            <div class="battery-cell">
              <span class="battery-title" title="${escapeHtml(suiteName)}">${escapeHtml(suiteName)}</span>
              <span class="battery-sub">${run.totalTests || 0} tests</span>
            </div>
          </td>
          <td class="text-center">${statusBadge}</td>
          <td class="text-center">
            <div class="score-cell">
              <strong style="color: ${scoreColor}; font-size: 0.84rem;">${(run.avgScore ?? 0).toFixed(1)}%</strong>
              <span style="display: block; font-size: 0.68rem; color: var(--text-muted); font-family: var(--font-mono);">(${run.passedTests || 0}/${run.totalTests || 0})</span>
            </div>
          </td>
          <td class="text-center font-mono" style="font-size: 0.78rem;">${durationSec}</td>
          <td class="text-center font-mono" style="font-size: 0.78rem;"><strong>${run.avgTps || 0}</strong> <span style="font-size: 0.68rem; color: var(--text-muted);">tok/s</span></td>
          <td class="text-center font-mono" style="font-size: 0.78rem;">${Math.round(run.avgTtftMs || 0)}ms</td>
          <td class="text-center">
            <button class="btn btn-secondary" onclick="window.inspectRun('${run.id}')" style="padding: 3px 7px; font-size: 0.72rem; white-space: nowrap;">🔍 Details</button>
          </td>
        </tr>
      `;
    }).join('');
  }

  updateHeaderSortClass(tableName, currentCol, isAsc) {
    document.querySelectorAll(`th.sortable[data-table="${tableName}"]`).forEach(th => {
      th.classList.remove('sorted-asc', 'sorted-desc');
      if (th.getAttribute('data-col') === currentCol) {
        th.classList.add(isAsc ? 'sorted-asc' : 'sorted-desc');
      }
    });
  }

  exportMarkdownReport() {
    let md = `# LocalModelMatrix Benchmark Audit Report\n\n`;
    md += `Generated: ${new Date().toISOString()}\n\n`;
    md += `## Models Evaluated\n\n`;
    this.models.forEach(m => {
      md += `- **${m.name}** (\`${m.modelId}\`)\n`;
    });
    md += `\n## Evaluation Batteries\n`;
    this.suites.forEach(s => {
      md += `### ${s.name} (${s.category})\n${s.description}\n\n`;
    });

    const blob = new Blob([md], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark_report_${Date.now()}.md`;
    a.click();
  }

  exportJsonAudit() {
    const data = {
      timestamp: new Date().toISOString(),
      models: this.models,
      suites: this.suites
    };
    const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `benchmark_audit_${Date.now()}.json`;
    a.click();
  }

  async startBenchmark() {
    const modelSelect = document.getElementById('runnerModelSelect');
    const judgeSelect = document.getElementById('runnerJudgeSelect');
    const suiteSelect = document.getElementById('runnerSuiteSelect');

    const modelId = modelSelect?.value;
    const judgeModelId = judgeSelect?.value || 'auto';
    let suiteId = suiteSelect?.value || undefined;

    if (!modelId) {
      await showAlert({
        title: 'Target Model Required',
        message: 'Please select a candidate model from the dropdown before starting the benchmark.',
        type: 'warning'
      });
      return;
    }

    const checkedBoxes = document.querySelectorAll('.custom-tc-checkbox:checked');
    let customTestCaseIds = undefined;
    if (checkedBoxes.length > 0) {
      customTestCaseIds = Array.from(checkedBoxes).map(cb => cb.value);
    } else if (suiteId && suiteId.startsWith('level_')) {
      if (suiteId === 'level_all') {
        customTestCaseIds = this.getTestCaseIdsByLevel('all');
      } else {
        const targetLvl = parseInt(suiteId.replace('level_', ''), 10);
        customTestCaseIds = this.getTestCaseIdsByLevel(targetLvl);
      }
      suiteId = undefined; // Executed via explicit customTestCaseIds array
    }

    try {
      const resp = await fetch('/api/benchmarks/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelId, suiteId, judgeModelId, customTestCaseIds })
      });
      const data = await resp.json();
      if (!data.success) {
        await showAlert({
          title: 'Benchmark Launch Failed',
          message: data.error || 'Could not start test runner.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Launch Error',
        message: err.message,
        type: 'error'
      });
    }
  }

  async startBatchBenchmark() {
    const suiteSelect = document.getElementById('runnerSuiteSelect');
    let suiteId = suiteSelect?.value || undefined;
    const judgeSelect = document.getElementById('runnerJudgeSelect');
    const judgeModelId = judgeSelect?.value || 'auto';

    if (suiteId === 'level_4') suiteId = 'suite_level-4-frontier-reasoning';
    else if (suiteId === 'level_5') suiteId = 'suite_level-5-scale-long-context';
    else if (suiteId === 'level_all') suiteId = undefined;

    if (this.models.length === 0) {
      await showAlert({
        title: 'No Models Discovered',
        message: 'No local models found in LM Studio. Please start LM Studio and discover models.',
        type: 'warning'
      });
      return;
    }

    const modelIds = this.models.map(m => m.modelId || m.id);

    // 1. Fetch batch preview to check which models already have test results
    let previewData = { completedCount: 0, pendingCount: modelIds.length, completed: [], pending: [] };
    try {
      const prevResp = await fetch('/api/benchmarks/batch-preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelIds, suiteId })
      });
      if (prevResp.ok) {
        previewData = await prevResp.json();
      }
    } catch (_) {}

    const completedCount = previewData.completedCount || 0;
    const pendingCount = previewData.pendingCount !== undefined ? previewData.pendingCount : (modelIds.length - completedCount);
    const completedNames = (previewData.completed || []).map(c => c.modelId.split('/').pop()).slice(0, 4).join(', ');
    const moreSuffix = (previewData.completed || []).length > 4 ? ` +${(previewData.completed || []).length - 4} more` : '';

    let confirmMsg = '';
    let confirmBtnText = '';

    if (completedCount > 0 && pendingCount > 0) {
      confirmMsg = `
        <div style="text-align: left; font-size: 0.9rem; line-height: 1.5;">
          <div style="margin-bottom: 0.75rem;">
            Found <strong>${completedCount} already evaluated model(s)</strong> (${completedNames}${moreSuffix}).
          </div>
          <div style="background: var(--bg-surface-1); padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle); margin-bottom: 0.75rem;">
            ⏩ <strong>Smart Skip Enabled:</strong> The batch runner will automatically skip already tested models and evaluate the <strong>${pendingCount} remaining un-benchmarked model(s)</strong>.
          </div>
        </div>
      `;
      confirmBtnText = `⚡ Run Remaining (${pendingCount} Models)`;
    } else if (completedCount > 0 && pendingCount === 0) {
      confirmMsg = `
        <div style="text-align: left; font-size: 0.9rem; line-height: 1.5;">
          <div style="margin-bottom: 0.75rem;">
            All <strong>${modelIds.length} models</strong> already have completed benchmark evaluations.
          </div>
          <div style="color: var(--text-muted);">
            Do you want to re-run the benchmark suite across all models from scratch?
          </div>
        </div>
      `;
      confirmBtnText = `🔄 Re-run All (${modelIds.length} Models)`;
    } else {
      confirmMsg = `Execute the benchmark suite across all <strong>${modelIds.length} local models</strong> sequentially? Models will be loaded into VRAM one by one and unloaded upon completion.`;
      confirmBtnText = `⚡ Launch Batch Sweep (${modelIds.length} Models)`;
    }

    const confirmed = await showConfirm({
      title: 'Auto-Benchmark Batch Sweep',
      message: confirmMsg,
      icon: 'zap',
      confirmText: confirmBtnText,
      cancelText: 'Cancel',
      confirmType: 'primary'
    });
    if (!confirmed) return;

    // If all were completed and user clicked re-run, set skipCompleted=false, otherwise true
    const skipCompleted = (completedCount > 0 && pendingCount === 0) ? false : true;

    try {
      const resp = await fetch('/api/benchmarks/batch-run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ modelIds, suiteId, judgeModelId, skipCompleted })
      });
      const data = await resp.json();
      if (!data.success) {
        await showAlert({
          title: 'Batch Launch Failed',
          message: data.error || 'Failed to start batch sweep.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err.message,
        type: 'error'
      });
    }
  }

  async cancelBenchmark() {
    const confirmed = await showConfirm({
      title: 'Abort Benchmark Execution?',
      message: 'Are you sure you want to stop/abort the current benchmark run and cancel any queued batch models?',
      icon: 'alert-triangle',
      confirmText: 'Abort Run & Queue',
      cancelText: 'Continue Running',
      confirmType: 'danger'
    });
    if (!confirmed) return;

    try {
      const resp = await fetch('/api/benchmarks/cancel', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });
      const data = await resp.json();
      if (data.success) {
        const cancelBtn = document.getElementById('btnCancelBenchmark');
        if (cancelBtn) cancelBtn.textContent = 'Aborting...';
      }
    } catch (err) {
      await showAlert({
        title: 'Cancellation Error',
        message: 'Failed to send cancellation signal: ' + err.message,
        type: 'error'
      });
    }
  }

  async flushAllResults() {
    const confirmed = await showConfirm({
      title: 'Wipe All Benchmark Records?',
      message: 'This will permanently delete all recorded test runs, Pass@1 scores, latency metrics, and reset the model leaderboard to zero.<br><br><strong>Are you sure you want to proceed?</strong>',
      icon: 'trash-2',
      confirmText: 'Yes, Flush All Records',
      cancelText: 'Cancel & Preserve Data',
      confirmType: 'danger'
    });
    if (!confirmed) return;

    try {
      const resp = await fetch('/api/benchmarks/flush', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
      });
      const data = await resp.json();
      if (data.success) {
        await showAlert({
          title: 'Database Reset Complete',
          message: data.message || 'All past benchmark results have been wiped.',
          type: 'success'
        });
        await Promise.all([
          this.loadRecommendations(),
          this.loadLeaderboard()
        ]);
        const terminal = document.getElementById('terminalOutput');
        if (terminal) terminal.innerHTML = '<div>[SYSTEM] All benchmark records cleared.</div>';
        const liveTable = document.getElementById('liveResultsBody');
        if (liveTable) liveTable.innerHTML = '<tr><td colspan="6" style="text-align: center; color: var(--text-muted);">No active tests running.</td></tr>';
      } else {
        await showAlert({
          title: 'Flush Failed',
          message: data.error || 'Failed to wipe database records.',
          type: 'error'
        });
      }
    } catch (err) {
      await showAlert({
        title: 'Error',
        message: err.message,
        type: 'error'
      });
    }
  }

  loadDiffModels() {
    this.populateDiffSelectors();
  }

  populateDiffSelectors() {
    const selA = document.getElementById('diffModelA');
    const selB = document.getElementById('diffModelB');
    if (!selA || !selB) return;

    let filtered = this.models || [];
    if (this.diffCluster && this.diffCluster !== 'ALL') {
      filtered = filtered.filter(m => (m.clusterTier === this.diffCluster) || this.getClusterTier(m) === this.diffCluster);
    }

    if (filtered.length === 0) {
      selA.innerHTML = `<option value="">No models in ${this.getClusterLabel(this.diffCluster)}</option>`;
      selB.innerHTML = `<option value="">No models in ${this.getClusterLabel(this.diffCluster)}</option>`;
      return;
    }

    const options = filtered.map(m => {
      const tier = m.clusterTier || this.getClusterTier(m);
      const tag = m.parameterSize || this.getClusterShortLabel(tier);
      return `<option value="${m.modelId || m.id}">${m.name} [${tag}]</option>`;
    }).join('');

    selA.innerHTML = options;
    selB.innerHTML = options;
    if (filtered.length > 1) {
      selB.selectedIndex = 1;
    } else {
      selB.selectedIndex = 0;
    }
  }

  async runModelDiff() {
    const selA = document.getElementById('diffModelA');
    const selB = document.getElementById('diffModelB');
    const container = document.getElementById('diffResultsContainer');
    if (!selA || !selB || !container) return;

    const modelA = selA.value;
    const modelB = selB.value;

    if (!modelA || !modelB) {
      container.innerHTML = '<div class="card" style="text-align: center; color: var(--text-muted); padding: 2rem;">Please select two models to compare.</div>';
      return;
    }

    container.innerHTML = '<div class="card" style="text-align: center; color: var(--text-muted); padding: 2rem;">Computing prompt-by-prompt diff between models...</div>';

    try {
      const resp = await fetch(`/api/benchmarks/diff?modelA=${encodeURIComponent(modelA)}&modelB=${encodeURIComponent(modelB)}`);
      const data = await resp.json();

      if (!data.success || !data.comparisons || data.comparisons.length === 0) {
        const nameA = data.modelAName || modelA;
        const nameB = data.modelBName || modelB;
        container.innerHTML = `
          <div class="card" style="text-align: center; color: var(--text-muted); padding: 2.5rem;">
            No common benchmark test prompts found between <strong>${nameA}</strong> and <strong>${nameB}</strong>. Run benchmarks on both models to compare their outputs.
          </div>
        `;
        return;
      }

      const nameA = data.modelAName || modelA;
      const nameB = data.modelBName || modelB;

      // Group comparisons by suite
      const suiteMap = new Map();
      data.comparisons.forEach(c => {
        const sName = c.suiteName || c.category || 'General Benchmark Suite';
        const sId = c.suiteId || sName;
        const normalizedId = 'diff-suite-' + String(sId).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
        if (!suiteMap.has(sName)) {
          suiteMap.set(sName, {
            suiteId: normalizedId,
            suiteName: sName,
            category: c.category || 'Benchmark',
            items: [],
            winsA: 0,
            winsB: 0,
            ties: 0,
            pending: 0
          });
        }
        const sGroup = suiteMap.get(sName);
        sGroup.items.push(c);
        if (c.isPendingA || c.isPendingB) {
          sGroup.pending++;
        } else {
          if (c.winner === 'Model A') sGroup.winsA++;
          else if (c.winner === 'Model B') sGroup.winsB++;
          else sGroup.ties++;
        }
      });

      const suiteList = Array.from(suiteMap.values());
      const totalPromptsCount = data.comparisons.length;
      const evaluatedCount = data.stats.evaluatedCount ?? data.comparisons.filter(c => !c.isPendingA && !c.isPendingB).length;
      const pendingCount = data.stats.pendingCount ?? data.comparisons.filter(c => c.isPendingA || c.isPendingB).length;

      // -----------------------------------------------------------------------
      // BUILD STATIC HTML: header + scorecard grid + empty detail panel
      // All 92 test cards are rendered on-demand when a suite is clicked.
      // -----------------------------------------------------------------------
      container.innerHTML = `
        <!-- Main Comparison Header -->
        <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.25rem; flex-wrap: wrap; gap: 1rem;">
          <div>
            <h3 style="font-size: 1.2rem; font-weight: 800; color: var(--text-primary); margin: 0;">
              Comparing ${totalPromptsCount} Test Prompts across All ${suiteList.length} Benchmark Suites
            </h3>
            <div style="font-size: 0.82rem; color: var(--text-muted); margin-top: 3px;">${nameA} (Reference) vs ${nameB} (Candidate)</div>
          </div>
          <div style="display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap;">
            <span class="status-chip" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-size: 0.85rem; padding: 5px 14px; border: 1px solid rgba(56,189,248,0.3);">
              <strong>${nameA} Wins:</strong> ${data.stats.modelAWins}
            </span>
            <span class="status-chip" style="background: var(--accent-emerald-bg); color: var(--accent-emerald); font-size: 0.85rem; padding: 5px 14px; border: 1px solid rgba(52,211,153,0.3);">
              <strong>${nameB} Wins:</strong> ${data.stats.modelBWins}
            </span>
            <span class="status-chip" style="background: var(--bg-surface-2); color: var(--text-muted); font-size: 0.85rem; padding: 5px 14px;">
              <strong>Ties:</strong> ${data.stats.ties}
            </span>
            ${pendingCount > 0 ? `
              <span class="status-chip" style="background: var(--accent-amber-bg); color: var(--accent-amber); font-size: 0.85rem; padding: 5px 14px; border: 1px solid rgba(245,158,11,0.3);">
                <strong>Pending:</strong> ${pendingCount}
              </span>
            ` : ''}
          </div>
        </div>

        <!-- Scorecard Grid — click any card to view that suite's tests below -->
        <div style="margin-bottom: 1.5rem; background: var(--bg-surface-1); padding: 1rem; border-radius: 12px; border: 1px solid var(--border-subtle);">
          <div style="font-size: 0.75rem; font-weight: 800; color: var(--text-muted); text-transform: uppercase; margin-bottom: 0.75rem; letter-spacing: 0.04em;">
            All ${suiteList.length} Benchmark Suites — Click any suite to inspect its ${totalPromptsCount} tests:
          </div>
          <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(210px, 1fr)); gap: 0.65rem;" id="diffScorecardGrid">
            ${suiteList.map((s, idx) => {
              const winTag = s.pending === s.items.length
                ? `<span style="color:var(--accent-amber);font-size:0.72rem;font-weight:700;">⏳ ${s.items.length} Pending</span>`
                : (s.winsA > s.winsB
                  ? `<span style="color:var(--accent-blue);font-size:0.72rem;font-weight:700;">🏆 ${nameA} (+${s.winsA - s.winsB})</span>`
                  : (s.winsB > s.winsA
                    ? `<span style="color:var(--accent-emerald);font-size:0.72rem;font-weight:700;">🏆 ${nameB} (+${s.winsB - s.winsA})</span>`
                    : `<span style="color:var(--text-muted);font-size:0.72rem;">🤝 Tied (${s.ties})</span>`));
              return `
                <div class="diff-scorecard-card" data-suite-id="${s.suiteId}"
                     style="cursor:pointer;background:var(--bg-surface-0);padding:10px 12px;border-radius:8px;border:1px solid var(--border-subtle);transition:all 0.15s ease;display:flex;flex-direction:column;justify-content:space-between;gap:6px;">
                  <div style="display:flex;justify-content:space-between;align-items:flex-start;gap:6px;">
                    <strong style="font-size:0.78rem;color:var(--text-primary);line-height:1.3;">
                      #${idx + 1}: ${s.suiteName.replace('Benchmark Suite', '').replace('Suite', '').trim()}
                    </strong>
                    <span class="card-badge" style="background:var(--bg-surface-2);font-size:0.7rem;font-weight:700;white-space:nowrap;">
                      ${s.items.length} ${s.items.length === 1 ? 'test' : 'tests'}
                    </span>
                  </div>
                  <div style="display:flex;justify-content:space-between;align-items:center;border-top:1px solid var(--border-subtle);padding-top:5px;">
                    <span style="font-size:0.72rem;font-family:var(--font-mono);color:var(--text-muted);">${s.winsA}W - ${s.winsB}L - ${s.ties}T</span>
                    ${winTag}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>

        <!-- Single dynamic detail panel — populated by renderSuiteDetail() on card click -->
        <div id="diffDetailPanel">
          <div style="text-align:center;padding:2.5rem;color:var(--text-muted);border:1px dashed var(--border-subtle);border-radius:12px;font-size:0.9rem;">
            👆 Click any suite card above to inspect its test-by-test prompt comparison results.
          </div>
        </div>
      `;

      // -----------------------------------------------------------------------
      // HELPER: build the card HTML for a single comparison item
      // -----------------------------------------------------------------------
      const buildComparisonCard = (c, idx) => {
        const isPendingBoth = c.isPendingA && c.isPendingB;
        let winnerBadge = '';
        if (isPendingBoth) {
          winnerBadge = `<span class="status-chip" style="background:var(--bg-surface-2);color:var(--text-muted);border:1px solid var(--border-subtle);">⏳ Pending Evaluation</span>`;
        } else if (c.isPendingA) {
          winnerBadge = `<span class="status-chip" style="background:var(--accent-amber-bg);color:var(--accent-amber);border:1px solid rgba(245,158,11,0.3);">⏳ ${nameA} Pending</span>`;
        } else if (c.isPendingB) {
          winnerBadge = `<span class="status-chip" style="background:var(--accent-amber-bg);color:var(--accent-amber);border:1px solid rgba(245,158,11,0.3);">⏳ ${nameB} Pending</span>`;
        } else if (c.winner === 'Model A') {
          winnerBadge = `<span class="status-chip pass" style="background:var(--accent-blue-bg);color:var(--accent-blue);border:1px solid rgba(56,189,248,0.3);">🏆 ${nameA} Won (${c.scoreA}% vs ${c.scoreB}%)</span>`;
        } else if (c.winner === 'Model B') {
          winnerBadge = `<span class="status-chip pass" style="background:var(--accent-emerald-bg);color:var(--accent-emerald);border:1px solid rgba(52,211,153,0.3);">🏆 ${nameB} Won (${c.scoreB}% vs ${c.scoreA}%)</span>`;
        } else {
          winnerBadge = `<span class="status-chip" style="background:var(--bg-surface-2);color:var(--text-muted);">🤝 Tie (${c.scoreA}%)</span>`;
        }

        const isFaultA = !c.isPendingA && ((c.tpsA === 0 && c.ttftA === 0 && (!c.outputA || c.outputA === 'No output recorded')) || (c.outputA && c.outputA.startsWith('[ERROR:')));
        const faultCalloutA = isFaultA ? `<div class="infra-fault-callout"><div>⚠️ <strong>Test Not Administered:</strong> 0 tok/s in 0ms (Infrastructure/VRAM fault).</div><button class="btn btn-secondary" style="font-size:0.72rem;padding:2px 8px;" onclick="window.appInstance.remediateSingleTest('${c.testCaseId}','${modelA}')">▶️ Re-run</button></div>` : '';
        const isFaultB = !c.isPendingB && ((c.tpsB === 0 && c.ttftB === 0 && (!c.outputB || c.outputB === 'No output recorded')) || (c.outputB && c.outputB.startsWith('[ERROR:')));
        const faultCalloutB = isFaultB ? `<div class="infra-fault-callout"><div>⚠️ <strong>Test Not Administered:</strong> 0 tok/s in 0ms (Infrastructure/VRAM fault).</div><button class="btn btn-secondary" style="font-size:0.72rem;padding:2px 8px;" onclick="window.appInstance.remediateSingleTest('${c.testCaseId}','${modelB}')">▶️ Re-run</button></div>` : '';

        const contentA = c.isPendingA ? `
          <div style="background:var(--bg-surface-0);padding:18px 12px;border-radius:6px;border:1px dashed var(--border-medium);text-align:center;">
            <div style="font-size:0.82rem;font-weight:700;color:var(--accent-blue);margin-bottom:4px;">${nameA}</div>
            <div style="font-size:0.76rem;color:var(--text-muted);font-style:italic;margin-bottom:10px;">⏳ Not evaluated yet</div>
            <button class="btn btn-secondary" style="font-size:0.72rem;padding:3px 10px;" onclick="window.appInstance.remediateSingleTest('${c.testCaseId}','${modelA}')">▶️ Run on ${nameA}</button>
          </div>
        ` : `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <div style="font-size:0.78rem;font-weight:700;color:var(--accent-blue);">${nameA}</div>
            <div style="font-size:0.72rem;font-family:var(--font-mono);color:var(--text-muted);">${c.scoreA}% • ${c.tpsA} tok/s • ${c.ttftA}ms</div>
          </div>
          <pre style="font-family:var(--font-mono);font-size:0.78rem;white-space:pre-wrap;word-break:break-word;color:var(--text-primary);max-height:200px;overflow-y:auto;background:var(--bg-surface-0);padding:8px;border-radius:6px;margin:0;">${escapeHtml(c.outputA || 'No output recorded')}</pre>
        `;

        const contentB = c.isPendingB ? `
          <div style="background:var(--bg-surface-0);padding:18px 12px;border-radius:6px;border:1px dashed var(--border-medium);text-align:center;">
            <div style="font-size:0.82rem;font-weight:700;color:var(--accent-emerald);margin-bottom:4px;">${nameB}</div>
            <div style="font-size:0.76rem;color:var(--text-muted);font-style:italic;margin-bottom:10px;">⏳ Not evaluated yet</div>
            <button class="btn btn-secondary" style="font-size:0.72rem;padding:3px 10px;" onclick="window.appInstance.remediateSingleTest('${c.testCaseId}','${modelB}')">▶️ Run on ${nameB}</button>
          </div>
        ` : `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;">
            <div style="font-size:0.78rem;font-weight:700;color:var(--accent-emerald);">${nameB}</div>
            <div style="font-size:0.72rem;font-family:var(--font-mono);color:var(--text-muted);">${c.scoreB}% • ${c.tpsB} tok/s • ${c.ttftB}ms</div>
          </div>
          <pre style="font-family:var(--font-mono);font-size:0.78rem;white-space:pre-wrap;word-break:break-word;color:var(--text-primary);max-height:200px;overflow-y:auto;background:var(--bg-surface-0);padding:8px;border-radius:6px;margin:0;">${escapeHtml(c.outputB || 'No output recorded')}</pre>
        `;

        return `
          <div class="card ${isPendingBoth ? 'diff-pending-card' : ''}" style="padding:1.25rem;">
            <div style="display:flex;justify-content:space-between;align-items:flex-start;margin-bottom:0.75rem;flex-wrap:wrap;gap:0.5rem;">
              <div>
                <strong style="color:var(--text-primary);font-size:0.95rem;">#${idx + 1}: ${c.testName}</strong>
                <span class="card-badge" style="background:var(--bg-surface-2);color:var(--text-secondary);margin-left:6px;font-size:0.72rem;">${c.category}</span>
              </div>
              <div>${winnerBadge}</div>
            </div>
            <div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:0.85rem;background:var(--bg-surface-1);padding:8px 12px;border-radius:6px;border:1px solid var(--border-subtle);">
              <strong style="color:var(--text-secondary);">Prompt:</strong> ${escapeHtml(c.prompt)}
            </div>
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:1rem;">
              <div style="background:var(--bg-surface-1);padding:12px;border-radius:8px;border:1px solid var(--border-subtle);">${faultCalloutA}${contentA}</div>
              <div style="background:var(--bg-surface-1);padding:12px;border-radius:8px;border:1px solid var(--border-subtle);">${faultCalloutB}${contentB}</div>
            </div>
          </div>
        `;
      };

      // -----------------------------------------------------------------------
      // HELPER: render one suite's tests into #diffDetailPanel
      // -----------------------------------------------------------------------
      const renderSuiteDetail = (suite) => {
        const panel = document.getElementById('diffDetailPanel');
        if (!panel) return;

        const suiteWinSummary = suite.pending === suite.items.length
          ? `<span class="status-chip" style="font-size:0.75rem;color:var(--accent-amber);background:var(--accent-amber-bg);border:1px solid rgba(245,158,11,0.3);">⏳ All Pending</span>`
          : (suite.winsA > suite.winsB
            ? `<span class="status-chip pass" style="font-size:0.75rem;background:var(--accent-blue-bg);color:var(--accent-blue);border:1px solid rgba(56,189,248,0.3);">🏆 ${nameA} (+${suite.winsA - suite.winsB})</span>`
            : (suite.winsB > suite.winsA
              ? `<span class="status-chip pass" style="font-size:0.75rem;background:var(--accent-emerald-bg);color:var(--accent-emerald);border:1px solid rgba(52,211,153,0.3);">🏆 ${nameB} (+${suite.winsB - suite.winsA})</span>`
              : `<span class="status-chip" style="font-size:0.75rem;color:var(--text-muted);">🤝 Tied</span>`));

        panel.innerHTML = `
          <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:1rem;flex-wrap:wrap;gap:0.5rem;">
            <div>
              <h4 style="font-size:1rem;font-weight:800;color:var(--text-primary);margin:0;">📦 ${suite.suiteName}</h4>
              <div style="font-size:0.8rem;color:var(--text-muted);margin-top:2px;">${suite.items.length} prompts • ${suite.winsA}W – ${suite.winsB}L – ${suite.ties}T</div>
            </div>
            <div style="display:flex;gap:0.5rem;align-items:center;">
              ${suiteWinSummary}
              ${suite.pending > 0 ? `<span class="status-chip" style="font-size:0.72rem;color:var(--accent-amber);background:var(--accent-amber-bg);">⏳ ${suite.pending} Pending</span>` : ''}
            </div>
          </div>
          <div style="display:flex;flex-direction:column;gap:1rem;">
            ${suite.items.map((c, idx) => buildComparisonCard(c, idx)).join('')}
          </div>
        `;

        // Scroll detail panel into view smoothly
        panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
      };

      // -----------------------------------------------------------------------
      // ATTACH CLICK LISTENERS to scorecard cards
      // -----------------------------------------------------------------------
      document.querySelectorAll('#diffScorecardGrid .diff-scorecard-card').forEach(card => {
        card.addEventListener('click', () => {
          const suiteId = card.getAttribute('data-suite-id');
          const suite = suiteList.find(s => s.suiteId === suiteId);
          if (!suite) return;

          // Highlight selected card
          document.querySelectorAll('#diffScorecardGrid .diff-scorecard-card').forEach(c => {
            const isThis = c.getAttribute('data-suite-id') === suiteId;
            c.style.borderColor = isThis ? 'var(--accent-blue)' : 'var(--border-subtle)';
            c.style.boxShadow = isThis ? '0 0 0 2px var(--accent-blue)' : 'none';
            c.style.background = isThis ? 'var(--accent-blue-bg)' : 'var(--bg-surface-0)';
          });

          renderSuiteDetail(suite);
        });
      });

    } catch (err) {
      container.innerHTML = `<div class="card" style="color:var(--accent-rose);padding:2rem;">Error computing diff: ${err.message}</div>`;
    }
  }

  // =========================================================================
  // MODEL CAPABILITY DOSSIERS & PLAYBOOKS
  // =========================================================================

  async loadDossiers() {
    const container = document.getElementById('dossierContentContainer');
    if (!container) return;

    try {
      const resp = await fetch('/api/recommendations/dossiers');
      if (!resp.ok) {
        throw new Error(`Server returned HTTP ${resp.status}`);
      }
      const data = await resp.json();

      if (data.success && Array.isArray(data.dossiers) && data.dossiers.length > 0) {
        this.dossiers = data.dossiers;
        this.renderDossierSelector();
        this.renderSelectedDossier();
      } else {
        container.innerHTML = `
          <div class="card" style="text-align: center; padding: 3rem 1.5rem; color: var(--text-muted);">
            <div style="font-size: 2.2rem; margin-bottom: 0.75rem;">📖</div>
            <h3 style="color: var(--text-primary); font-size: 1.25rem; font-weight: 700; margin-bottom: 0.5rem;">No Model Dossiers Available</h3>
            <p style="font-size: 0.9rem; max-width: 520px; margin: 0 auto 1.5rem auto; line-height: 1.5;">Execute benchmark runs in the Live Runner tab to generate automated model capability dossiers and prompting playbooks.</p>
            <button class="btn btn-primary" onclick="document.querySelector('[data-view=runner]').click()">Go to Live Runner</button>
          </div>
        `;
      }
    } catch (err) {
      console.warn('Error loading model dossiers:', err);
      container.innerHTML = `<div class="card" style="color: var(--accent-rose); padding: 1.5rem;">Error loading dossiers: ${err.message}</div>`;
    }
  }

  renderDossierSelector() {
    const select = document.getElementById('dossierModelSelect');
    if (!select) return;

    if (this.dossiers.length === 0) {
      select.innerHTML = '<option value="">No evaluated models found</option>';
      return;
    }

    let filtered = this.dossiers;
    if (this.dossierCluster && this.dossierCluster !== 'ALL') {
      filtered = this.dossiers.filter(d => (d.clusterTier === this.dossierCluster) || this.getClusterTier(d) === this.dossierCluster);
    }

    if (filtered.length === 0) {
      select.innerHTML = `<option value="">No models in ${this.getClusterLabel(this.dossierCluster)}</option>`;
      const container = document.getElementById('dossierContentContainer');
      if (container) {
        container.innerHTML = `
          <div class="card" style="text-align: center; padding: 3rem 1.5rem; color: var(--text-muted);">
            <div style="font-size: 2.2rem; margin-bottom: 0.75rem;">🔍</div>
            <h3 style="color: var(--text-primary); font-size: 1.25rem; font-weight: 700; margin-bottom: 0.5rem;">No Models Found in ${this.getClusterLabel(this.dossierCluster)}</h3>
            <p style="font-size: 0.9rem; max-width: 520px; margin: 0 auto 1.5rem auto; line-height: 1.5;">Select another cluster tier above or execute benchmarks in Live Runner.</p>
          </div>
        `;
      }
      return;
    }

    // Auto-select the top model in this filtered cluster if current selection isn't in filtered list
    if (!filtered.some(d => d.modelId === this.selectedDossierModelId)) {
      this.selectedDossierModelId = filtered[0].modelId;
    }

    select.innerHTML = filtered.map(d => {
      const isSelected = this.selectedDossierModelId === d.modelId;
      const tier = d.clusterTier || this.getClusterTier(d);
      const tag = d.parameterSize || this.getClusterShortLabel(tier);
      return `
        <option value="${d.modelId}" ${isSelected ? 'selected' : ''}>
          ${d.modelName} [${tag}] (${d.fleetRoleLabel} • ${d.overallScore}%)
        </option>
      `;
    }).join('');

    this.renderSelectedDossier();
  }

  toggleDeepdiveSection(sectionId) {
    const el = document.getElementById(sectionId);
    if (!el) return;
    const isCollapsed = el.classList.toggle('is-collapsed');
    const header = el.querySelector('.deepdive-section-header');
    if (header) header.setAttribute('aria-expanded', String(!isCollapsed));
  }

  expandAllDeepdiveSections() {
    document.querySelectorAll('.deepdive-collapsible-section').forEach(el => {
      el.classList.remove('is-collapsed');
      const header = el.querySelector('.deepdive-section-header');
      if (header) header.setAttribute('aria-expanded', 'true');
    });
  }

  collapseAllDeepdiveSections() {
    document.querySelectorAll('.deepdive-collapsible-section').forEach(el => {
      el.classList.add('is-collapsed');
      const header = el.querySelector('.deepdive-section-header');
      if (header) header.setAttribute('aria-expanded', 'false');
    });
  }

  toggleTestCase(cardId) {
    const card = document.getElementById(cardId);
    if (!card) return;
    card.classList.toggle('is-open');
  }

  setStatusFilter(btn) {
    document.querySelectorAll('.deepdive-filter-group .filter-pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    this.filterDeepdiveTests();
  }

  setSuiteLevelFilter(btn) {
    document.querySelectorAll('#deepdiveSuiteLevelFilter .level-pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const selectedLevel = btn.dataset.level || 'all';
    
    const bands = document.querySelectorAll('.deepdive-level-band');
    bands.forEach(band => {
      const bandLevel = band.dataset.level;
      if (selectedLevel === 'all' || bandLevel === selectedLevel) {
        band.style.display = 'block';
      } else {
        band.style.display = 'none';
      }
    });
  }

  setTestLevelFilter(btn) {
    document.querySelectorAll('#deepdiveTestLevelFilter .level-pill-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    this.filterDeepdiveTests();
  }

  toggleLevelBand(bandId) {
    const band = document.getElementById(bandId);
    if (!band) return;
    band.classList.toggle('is-collapsed');
    const isExpanded = !band.classList.contains('is-collapsed');
    const header = band.querySelector('.deepdive-level-band-header');
    if (header) header.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
  }

  toggleLevelGroup(groupId) {
    const group = document.getElementById(groupId);
    if (!group) return;
    group.classList.toggle('is-collapsed');
    const isExpanded = !group.classList.contains('is-collapsed');
    const header = group.querySelector('.deepdive-level-group-header');
    if (header) header.setAttribute('aria-expanded', isExpanded ? 'true' : 'false');
  }

  filterDeepdiveTests() {
    const suiteSelect = document.getElementById('deepdiveSuiteFilter');
    const selectedSuite = suiteSelect ? suiteSelect.value : 'all';
    const activeStatusBtn = document.querySelector('.deepdive-filter-group .filter-pill-btn.active');
    const selectedStatus = activeStatusBtn ? activeStatusBtn.dataset.status : 'all';
    const activeLevelBtn = document.querySelector('#deepdiveTestLevelFilter .level-pill-btn.active');
    const selectedLevel = activeLevelBtn ? activeLevelBtn.dataset.level : 'all';
    const searchInput = document.getElementById('deepdiveTestSearch');
    const query = searchInput ? searchInput.value.trim().toLowerCase() : '';

    const cards = document.querySelectorAll('.test-case-card');
    let visibleCount = 0;
    const levelCounts = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };

    cards.forEach(card => {
      const cardSuite = card.dataset.suite || '';
      const cardStatus = card.dataset.status || '';
      const cardLevel = card.dataset.level || '';
      const cardName = card.dataset.name || '';

      const suiteMatch = selectedSuite === 'all' || cardSuite === selectedSuite;
      const statusMatch = selectedStatus === 'all' || cardStatus === selectedStatus;
      const levelMatch = selectedLevel === 'all' || cardLevel === selectedLevel;
      const queryMatch = !query || cardName.includes(query);

      if (suiteMatch && statusMatch && levelMatch && queryMatch) {
        card.style.display = 'block';
        visibleCount++;
        const lvlNum = parseInt(cardLevel, 10);
        if (levelCounts[lvlNum] !== undefined) levelCounts[lvlNum]++;
      } else {
        card.style.display = 'none';
      }
    });

    for (let lvl = 1; lvl <= 5; lvl++) {
      const groupEl = document.getElementById(`level_group_${lvl}`);
      const groupCountEl = document.getElementById(`level_group_count_${lvl}`);
      if (groupEl) {
        if (levelCounts[lvl] > 0) {
          groupEl.style.display = 'block';
          if (groupCountEl) groupCountEl.textContent = `${levelCounts[lvl]} tests shown`;
        } else {
          groupEl.style.display = 'none';
        }
      }
    }

    const countEl = document.getElementById('deepdiveVisibleCount');
    if (countEl) {
      countEl.textContent = `${visibleCount} of ${cards.length} tests shown`;
    }
  }

  jumpToDeepdiveSection(sectionId) {
    const section = document.getElementById(sectionId);
    if (section && section.classList.contains('is-collapsed')) {
      this.toggleDeepdiveSection(sectionId);
    }
    this.filterDeepdiveTests();
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  inspectSuiteTests(suiteSlug) {
    const suiteSelect = document.getElementById('deepdiveSuiteFilter');
    if (suiteSelect) {
      suiteSelect.value = suiteSlug;
    }
    const allLevelBtn = document.querySelector('#deepdiveTestLevelFilter .level-pill-btn[data-level="all"]');
    if (allLevelBtn) {
      document.querySelectorAll('#deepdiveTestLevelFilter .level-pill-btn').forEach(b => b.classList.remove('active'));
      allLevelBtn.classList.add('active');
    }
    const section = document.getElementById('section-deepdive-detailed-tests');
    if (section && section.classList.contains('is-collapsed')) {
      section.classList.remove('is-collapsed');
      const header = section.querySelector('.deepdive-section-header');
      if (header) header.setAttribute('aria-expanded', 'true');
    }
    this.filterDeepdiveTests();
    if (section) {
      section.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  renderSelectedDossier() {
    const container = document.getElementById('dossierContentContainer');
    if (!container) return;

    const dossier = this.dossiers.find(d => d.modelId === this.selectedDossierModelId) || this.dossiers[0];
    if (!dossier) {
      container.innerHTML = `<div class="card" style="color: var(--text-muted); padding: 2rem;">No model deepdive data selected.</div>`;
      return;
    }

    const suiteSummaries = dossier.suiteSummaries || [];
    const allDetailedTests = dossier.allDetailedTests || [];
    const totalTests = dossier.totalTestsEvaluated || allDetailedTests.length;
    const passedTests = allDetailedTests.filter(t => t.isPassed).length;
    const failedTests = totalTests - passedTests;
    const evaluatedSuitesCount = suiteSummaries.filter(s => s.status !== 'UNTESTED').length;
    const tier = dossier.clusterTier || this.getClusterTier(dossier);

    container.innerHTML = `
      <!-- ==========================================
           SECTION 1: MODEL OVERVIEW & EXECUTIVE PROFILE
           ========================================== -->
      <div id="section-deepdive-overview" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-overview')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon"><i data-lucide="cpu" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Model Overview & Executive Profile</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-weight: 700;">
              ${dossier.fleetRoleLabel}
            </span>
            <span class="card-badge" style="background: var(--bg-surface-0); color: var(--text-primary); font-weight: 800; font-family: var(--font-mono);">
              ${dossier.overallScore}% Score
            </span>
            <span class="card-badge" style="background: var(--accent-emerald-bg); color: var(--accent-emerald); font-weight: 800; font-family: var(--font-mono);">
              ${dossier.hardwareProfile?.avgTps ?? 0} tok/s
            </span>
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <div class="dossier-hero">
            <div style="max-width: 680px;">
              <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap; margin-bottom: 0.5rem;">
                <span class="dossier-role-badge">
                  <i data-lucide="shield-check" style="width: 13px; height: 13px;"></i> ${dossier.fleetRoleLabel}
                </span>
                <span class="cluster-badge tier-${tier.toLowerCase()}">
                  <i data-lucide="layers" style="width: 12px; height: 12px;"></i> ${dossier.clusterLabel || this.getClusterLabel(tier)}
                </span>
                ${dossier.isMoe ? '<span class="moe-badge">MoE</span>' : ''}
              </div>
              <h2 style="font-size: 1.6rem; font-weight: 800; color: var(--text-primary); margin: 0 0 0.5rem 0; letter-spacing: -0.02em;">
                ${dossier.modelName} <span style="font-size: 0.95rem; font-weight: 600; color: var(--text-muted); font-family: var(--font-mono);">(${dossier.parameterSize || '7B'}, ${dossier.quantization || 'Q4_K_M'})</span>
              </h2>
              <p style="font-size: 0.95rem; color: var(--text-secondary); line-height: 1.55; margin: 0 0 1rem 0;">
                ${dossier.personaSummary}
              </p>
              <div style="display: flex; gap: 0.5rem; flex-wrap: wrap;">
                <span class="card-badge" style="background: var(--bg-surface-0);"><i data-lucide="box" style="width: 12px; height: 12px;"></i> Family: ${dossier.family || 'LocalModel'}</span>
                <span class="card-badge" style="background: var(--bg-surface-0);"><i data-lucide="database" style="width: 12px; height: 12px;"></i> VRAM: ~${dossier.hardwareProfile?.vramEstimateGb ?? 4} GB</span>
                <span class="card-badge" style="background: var(--bg-surface-0);"><i data-lucide="layers" style="width: 12px; height: 12px;"></i> Ceiling: Level ${dossier.breakingPointCeiling || 1}</span>
              </div>
            </div>

            <div style="display: flex; gap: 1.5rem; flex-wrap: wrap;">
              <div style="text-align: right;">
                <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700; text-transform: uppercase;">Overall Score</div>
                <div style="font-size: 2.2rem; font-weight: 800; color: var(--accent-blue); font-family: var(--font-mono);">${dossier.overallScore}%</div>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Pass@1 (${dossier.overallPassRate}%)</div>
              </div>
              <div style="text-align: right;">
                <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700; text-transform: uppercase;">Throughput</div>
                <div style="font-size: 2.2rem; font-weight: 800; color: var(--accent-emerald); font-family: var(--font-mono);">${dossier.hardwareProfile?.avgTps ?? 0}</div>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Tokens / Sec</div>
              </div>
              <div style="text-align: right;">
                <div style="font-size: 0.78rem; color: var(--text-muted); font-weight: 700; text-transform: uppercase;">Latency TTFT</div>
                <div style="font-size: 2.2rem; font-weight: 800; color: var(--text-primary); font-family: var(--font-mono);">${dossier.hardwareProfile?.avgTtftMs ?? 0}</div>
                <div style="font-size: 0.78rem; color: var(--text-muted);">Milliseconds</div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- ==========================================
           SECTION 2: TEST SUITE PERFORMANCE SUMMARY (SUB-SEGMENTED BY 5 LEVELS)
           ========================================== -->
      <div id="section-deepdive-suites" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-suites')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon" style="background: var(--accent-indigo-bg); color: var(--accent-indigo);"><i data-lucide="bar-chart-3" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Test Suite Performance Summary</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--bg-surface-0); color: var(--text-primary);">
              ${evaluatedSuitesCount} / ${suiteSummaries.length} Suites Evaluated
            </span>
            <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-weight: 700;">
              ${dossier.overallPassRate}% Pass@1
            </span>
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <div style="font-size: 0.88rem; color: var(--text-secondary); margin-bottom: 1.25rem; line-height: 1.5;">
            Aggregated pass rates, execution throughput, and evaluation metrics sub-segmented across the <strong>5 Difficulty & Stress Levels</strong> for <strong>${dossier.modelName}</strong>.
          </div>

          <!-- Level Filter Bar for Suite Performance -->
          <div class="level-filter-bar" id="deepdiveSuiteLevelFilter">
            <span style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-right: 4px;">Filter Level:</span>
            <button type="button" class="level-pill-btn active" data-level="all" onclick="window.app.setSuiteLevelFilter(this)">
              All 5 Levels (${dossier.totalTestsEvaluated || 117})
            </button>
            ${(dossier.levelSummaries || []).map(lvl => `
              <button type="button" class="level-pill-btn l${lvl.level}" data-level="${lvl.level}" onclick="window.app.setSuiteLevelFilter(this)">
                ⚡ Level ${lvl.level} (${lvl.totalTests} tests • ${lvl.passRate}%)
              </button>
            `).join('')}
          </div>

          <!-- 5 Collapsible Level Bands -->
          ${(dossier.levelSummaries || []).map(lvl => {
            const badgeBg = lvl.status === 'PASS' ? 'var(--accent-emerald-bg)' : (lvl.status === 'WARN' ? 'var(--accent-amber-bg)' : (lvl.status === 'FAIL' ? 'var(--accent-rose-bg)' : 'var(--bg-surface-0)'));
            const badgeColor = lvl.status === 'PASS' ? 'var(--accent-emerald)' : (lvl.status === 'WARN' ? 'var(--accent-amber)' : (lvl.status === 'FAIL' ? 'var(--accent-rose)' : 'var(--text-muted)'));
            const badgeLabel = lvl.status === 'PASS' ? '✔ PASS' : (lvl.status === 'WARN' ? '⚠️ WARN' : (lvl.status === 'FAIL' ? '✗ FAIL' : '⏳ UNTESTED'));

            return `
              <div id="level_band_${lvl.level}" class="deepdive-level-band" data-level="${lvl.level}">
                <div class="deepdive-level-band-header" onclick="window.app.toggleLevelBand('level_band_${lvl.level}')" role="button" aria-expanded="true">
                  <div class="level-band-title-group">
                    <span class="level-badge l${lvl.level}">LEVEL ${lvl.level} • ${escapeHtml(lvl.tierBadge)}</span>
                    <div>
                      <div class="level-band-title">${escapeHtml(lvl.levelName)}</div>
                      <div class="level-band-desc">${escapeHtml(lvl.description)} • <strong style="color: var(--text-primary);">${escapeHtml(lvl.productionTarget)}</strong></div>
                    </div>
                  </div>
                  <div class="level-band-meta">
                    <div style="text-align: right; margin-right: 8px;">
                      <div style="font-size: 0.95rem; font-weight: 800; font-family: var(--font-mono); color: ${badgeColor};">${lvl.passedTests}/${lvl.totalTests} Passed (${lvl.passRate}%)</div>
                      <div style="font-size: 0.74rem; color: var(--text-muted);">${lvl.avgTps > 0 ? `${lvl.avgTps} tok/s` : '—'} • ${lvl.avgTtftMs > 0 ? `${lvl.avgTtftMs}ms TTFT` : '—'}</div>
                    </div>
                    <span class="card-badge" style="background: ${badgeBg}; color: ${badgeColor}; font-weight: 800; font-size: 0.74rem;">
                      ${badgeLabel}
                    </span>
                    <i data-lucide="chevron-down" class="deepdive-chevron"></i>
                  </div>
                </div>
                <div class="level-band-body">
                  <div class="suite-summary-grid">
                    ${(lvl.suiteSummaries || []).map(s => {
                      const sStatusClass = s.status.toLowerCase();
                      const sBadgeBg = s.status === 'PASS' ? 'var(--accent-emerald-bg)' : (s.status === 'WARN' ? 'var(--accent-amber-bg)' : (s.status === 'FAIL' ? 'var(--accent-rose-bg)' : 'var(--bg-surface-0)'));
                      const sBadgeColor = s.status === 'PASS' ? 'var(--accent-emerald)' : (s.status === 'WARN' ? 'var(--accent-amber)' : (s.status === 'FAIL' ? 'var(--accent-rose)' : 'var(--text-muted)'));
                      const sBadgeLabel = s.status === 'PASS' ? '✔ PASS' : (s.status === 'WARN' ? '⚠️ WARN' : (s.status === 'FAIL' ? '✗ FAIL' : '⏳ UNTESTED'));

                      return `
                        <div class="suite-summary-card">
                          <div>
                            <div class="suite-card-top">
                              <div>
                                <div class="suite-card-cat">${escapeHtml(s.category)}</div>
                                <div class="suite-card-name">${escapeHtml(s.suiteName)}</div>
                              </div>
                              <span class="card-badge" style="background: ${sBadgeBg}; color: ${sBadgeColor}; font-weight: 800; font-size: 0.72rem;">
                                ${sBadgeLabel}
                              </span>
                            </div>
                            <div class="suite-card-desc">${escapeHtml(s.description || 'Standard evaluation suite')}</div>

                            <div class="suite-progress-container">
                              <div class="suite-progress-labels">
                                <span style="color: var(--text-muted);">Pass Rate</span>
                                <span class="suite-progress-rate" style="color: ${sBadgeColor};">${s.status === 'UNTESTED' ? 'Untested' : `${s.passRate}%`}</span>
                              </div>
                              <div class="suite-progress-bar">
                                <div class="suite-progress-fill ${sStatusClass}" style="width: ${s.status === 'UNTESTED' ? '0%' : `${s.passRate}%`};"></div>
                              </div>
                            </div>

                            <div class="suite-metrics-row">
                              <div class="suite-metric-item">
                                <span class="suite-metric-val">${s.passedTests}/${s.totalTests}</span>
                                <span class="suite-metric-lbl">Passed</span>
                              </div>
                              <div class="suite-metric-item">
                                <span class="suite-metric-val" style="color: var(--accent-emerald);">${s.avgTps > 0 ? `${s.avgTps}` : '—'}</span>
                                <span class="suite-metric-lbl">tok/s</span>
                              </div>
                              <div class="suite-metric-item">
                                <span class="suite-metric-val">${s.avgTtftMs > 0 ? `${s.avgTtftMs}ms` : '—'}</span>
                                <span class="suite-metric-lbl">TTFT</span>
                              </div>
                            </div>
                          </div>

                          <button type="button" class="btn btn-secondary" style="width: 100%; font-size: 0.8rem; padding: 7px 10px; display: flex; justify-content: center; align-items: center; gap: 6px;" onclick="window.app.inspectSuiteTests('${s.suiteSlug}')">
                            <i data-lucide="search" style="width: 13px; height: 13px;"></i> Inspect ${s.totalTests} Tests in Detailed View →
                          </button>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <!-- ==========================================
           SECTION 3: DETAILED TEST CASE PERFORMANCE & DIAGNOSTICS (SUB-SEGMENTED BY 5 LEVELS)
           ========================================== -->
      <div id="section-deepdive-detailed-tests" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-detailed-tests')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon" style="background: var(--accent-purple-bg); color: var(--accent-purple);"><i data-lucide="list-checks" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Detailed Test Case Performance & Diagnostics</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--bg-surface-0); color: var(--text-primary);">
              ${allDetailedTests.length} Total Tests
            </span>
            <span class="card-badge" style="background: var(--accent-emerald-bg); color: var(--accent-emerald); font-weight: 700;">
              ${passedTests} Passed
            </span>
            ${failedTests > 0 ? `
              <span class="card-badge" style="background: var(--accent-rose-bg); color: var(--accent-rose); font-weight: 700;">
                ${failedTests} Failed
              </span>
            ` : ''}
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <!-- Filter and Search Toolbar -->
          <div class="deepdive-filter-bar" style="display: flex; flex-direction: column; gap: 10px;">
            <!-- Row 1: Level Filter Pills -->
            <div class="level-filter-bar" id="deepdiveTestLevelFilter" style="margin-bottom: 0; width: 100%;">
              <span style="font-size: 0.78rem; font-weight: 700; color: var(--text-muted); text-transform: uppercase; margin-right: 4px;">Filter Level:</span>
              <button type="button" class="level-pill-btn active" data-level="all" onclick="window.app.setTestLevelFilter(this)">
                All Levels (${allDetailedTests.length})
              </button>
              ${[1, 2, 3, 4, 5].map(lvlNum => {
                const lvlT = allDetailedTests.filter(t => t.stressLevel === lvlNum);
                const lvlP = lvlT.filter(t => t.isPassed).length;
                const lvlRate = lvlT.length > 0 ? Math.round((lvlP / lvlT.length) * 100) : 0;
                return `
                  <button type="button" class="level-pill-btn l${lvlNum}" data-level="${lvlNum}" onclick="window.app.setTestLevelFilter(this)">
                    ⚡ Level ${lvlNum} (${lvlT.length} tests • ${lvlRate}%)
                  </button>
                `;
              }).join('')}
            </div>

            <!-- Row 2: Suite, Status, and Search Filters -->
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px; width: 100%;">
              <div class="deepdive-filter-group">
                <label class="control-label" for="deepdiveSuiteFilter" style="margin-bottom: 0;">Suite:</label>
                <select id="deepdiveSuiteFilter" class="select-control" style="min-width: 220px; font-size: 0.82rem; padding: 5px 10px;" onchange="window.app.filterDeepdiveTests()">
                  <option value="all">All Test Suites (${allDetailedTests.length} tests)</option>
                  ${suiteSummaries.map(s => `
                    <option value="${s.suiteSlug}">${escapeHtml(s.suiteName)} (${s.totalTests} tests • ${s.passRate}%)</option>
                  `).join('')}
                </select>
              </div>

              <div class="deepdive-filter-group">
                <button type="button" class="filter-pill-btn active" data-status="all" onclick="window.app.setStatusFilter(this)">
                  All (${allDetailedTests.length})
                </button>
                <button type="button" class="filter-pill-btn" data-status="pass" onclick="window.app.setStatusFilter(this)">
                  ✔ Passed (${passedTests})
                </button>
                <button type="button" class="filter-pill-btn" data-status="fail" onclick="window.app.setStatusFilter(this)">
                  ✗ Failed (${failedTests})
                </button>
              </div>

              <div style="display: flex; align-items: center; gap: 8px; flex: 1; min-width: 240px; justify-content: flex-end;">
                <input type="text" id="deepdiveTestSearch" class="input-control" placeholder="Search tests by prompt, verifier, name..." style="font-size: 0.82rem; padding: 6px 12px; width: 100%; max-width: 300px;" oninput="window.app.filterDeepdiveTests()">
                <span id="deepdiveVisibleCount" style="font-size: 0.78rem; color: var(--text-muted); white-space: nowrap; font-family: var(--font-mono);">${allDetailedTests.length} tests shown</span>
              </div>
            </div>
          </div>

          <!-- Test Case Cards List Sub-Segmented by 5 Levels -->
          <div id="deepdiveTestListContainer" class="deepdive-test-list">
            ${allDetailedTests.length === 0 ? `
              <div class="card" style="text-align: center; padding: 2rem; color: var(--text-muted);">
                No individual test case results recorded yet for this model. Execute benchmark batteries in Live Runner to view full input prompts, model responses, and verifier autopsies.
              </div>
            ` : [1, 2, 3, 4, 5].map(lvlNum => {
              const lvlTests = allDetailedTests.filter(t => t.stressLevel === lvlNum);
              if (lvlTests.length === 0) return '';
              const lvlMeta = (dossier.levelSummaries || []).find(l => l.level === lvlNum) || {
                levelName: `Level ${lvlNum}`,
                tierBadge: `LEVEL ${lvlNum}`,
                passedTests: lvlTests.filter(t => t.isPassed).length,
                totalTests: lvlTests.length,
                passRate: Math.round((lvlTests.filter(t => t.isPassed).length / lvlTests.length) * 100)
              };

              return `
                <div id="level_group_${lvlNum}" class="deepdive-level-group" data-level="${lvlNum}">
                  <div class="deepdive-level-group-header" onclick="window.app.toggleLevelGroup('level_group_${lvlNum}')" role="button" aria-expanded="true">
                    <div style="display: flex; align-items: center; gap: 10px;">
                      <span class="level-badge l${lvlNum}">LEVEL ${lvlNum}</span>
                      <strong style="font-size: 0.9rem; color: var(--text-primary);">${escapeHtml(lvlMeta.levelName)}</strong>
                      <span class="card-badge" style="background: var(--bg-surface-1); font-size: 0.72rem;">${lvlTests.length} Tests</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 10px;">
                      <span id="level_group_count_${lvlNum}" style="font-size: 0.78rem; font-family: var(--font-mono); color: var(--text-muted);">${lvlTests.filter(t => t.isPassed).length}/${lvlTests.length} Passed (${lvlMeta.passRate}%)</span>
                      <i data-lucide="chevron-down" class="deepdive-chevron"></i>
                    </div>
                  </div>

                  <div class="deepdive-level-group-body">
                    ${lvlTests.map((t, idx) => {
                      const globalIdx = allDetailedTests.indexOf(t);
                      return `
                        <div id="test_card_${globalIdx}" class="test-case-card ${t.isPassed ? 'passed-test' : 'failed-test'}" data-suite="${t.suiteSlug}" data-level="${t.stressLevel}" data-status="${t.isPassed ? 'pass' : 'fail'}" data-name="${escapeHtml((t.testName + ' ' + t.prompt + ' ' + t.category + ' ' + t.verifierType).toLowerCase())}">
                          <div class="test-case-header" onclick="window.app.toggleTestCase('test_card_${globalIdx}')">
                            <div class="test-case-title-area">
                              <span class="status-chip ${t.isPassed ? 'pass' : 'fail'}" style="font-size: 0.75rem; font-weight: 800; padding: 2px 8px;">
                                ${t.isPassed ? '✔ PASS 100%' : '✗ FAIL 0%'}
                              </span>
                              <span class="level-badge l${t.stressLevel}" style="font-size: 0.7rem;">L${t.stressLevel}</span>
                              <strong class="test-case-name">${escapeHtml(t.testName)}</strong>
                            </div>

                            <div class="test-case-meta">
                              <span class="card-badge" style="background: var(--bg-surface-0); font-size: 0.72rem;">${escapeHtml(t.suiteName)}</span>
                              <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-family: var(--font-mono); font-size: 0.72rem;">${escapeHtml(t.verifierType)}</span>
                              <span class="card-badge" style="font-size: 0.72rem;">${escapeHtml(t.difficulty)}</span>
                              ${t.executionTimeMs > 0 ? `<span style="font-family: var(--font-mono); font-size: 0.75rem; color: var(--text-muted);">${t.executionTimeMs}ms</span>` : ''}
                              ${t.tps > 0 ? `<span style="font-family: var(--font-mono); font-size: 0.75rem; color: var(--accent-emerald); font-weight: 700;">${t.tps} tok/s</span>` : ''}
                              <i data-lucide="chevron-down" class="test-case-chevron"></i>
                            </div>
                          </div>

                          <div class="test-case-body">
                            <div class="test-box-title">
                              <span>Prompt Given to Model</span>
                              <button type="button" class="btn btn-secondary" style="font-size: 0.72rem; padding: 2px 8px;" onclick="event.stopPropagation(); window.copyPromptText('prompt_box_${globalIdx}')">
                                <i data-lucide="copy" style="width: 11px; height: 11px;"></i> Copy Prompt
                              </button>
                            </div>
                            <div class="test-code-box" id="prompt_box_${globalIdx}">${escapeHtml(t.prompt)}</div>

                            <div class="test-box-title">
                              <span>Model Response Output</span>
                              <button type="button" class="btn btn-secondary" style="font-size: 0.72rem; padding: 2px 8px;" onclick="event.stopPropagation(); window.copyPromptText('output_box_${globalIdx}')">
                                <i data-lucide="copy" style="width: 11px; height: 11px;"></i> Copy Output
                              </button>
                            </div>
                            <div class="test-code-box" id="output_box_${globalIdx}">${escapeHtml(t.rawOutput || '(No output recorded)')}</div>

                            ${t.expectedOutput ? `
                              <div class="test-box-title"><span>Expected Output / Verified Ground Truth</span></div>
                              <div class="test-code-box" style="max-height: 100px;">${escapeHtml(t.expectedOutput)}</div>
                            ` : ''}

                            ${!t.isPassed ? `
                              <div class="diagnostic-callout-box">
                                <div class="diagnostic-callout-header">
                                  <i data-lucide="alert-triangle" style="width: 16px; height: 16px;"></i>
                                  <span>Failure Diagnostic: ${escapeHtml(t.failureDiagnostic?.categoryLabel || t.failureDiagnostic?.category || 'LOGIC_FACTUAL_DEFICIT')}</span>
                                </div>
                                
                                <div class="diagnostic-callout-desc" style="font-weight: 600; color: var(--accent-rose); font-size: 0.88rem; margin-bottom: 0.5rem;">
                                  <strong style="color: var(--text-primary); text-transform: uppercase; font-size: 0.72rem; letter-spacing: 0.5px; display: block; margin-bottom: 3px;">Factual Failure Reason:</strong>
                                  ${escapeHtml(t.details || t.failureDiagnostic?.rootCause || t.verifierLogs?.details || t.error || 'The model output did not satisfy deterministic assertions.')}
                                </div>

                                ${Array.isArray(t.ruleResults) && t.ruleResults.length > 0 ? `
                                  <div style="margin: 0.6rem 0; display: flex; flex-direction: column; gap: 4px;">
                                    ${t.ruleResults.map(r => `
                                      <div style="font-size: 0.8rem; display: flex; align-items: flex-start; gap: 6px; color: ${r.passed ? 'var(--accent-emerald)' : 'var(--accent-rose)'}; background: ${r.passed ? 'rgba(16, 185, 129, 0.06)' : 'rgba(244, 63, 94, 0.06)'}; padding: 4px 8px; border-radius: var(--radius-sm); border: 1px solid ${r.passed ? 'rgba(16, 185, 129, 0.2)' : 'rgba(244, 63, 94, 0.2)'};">
                                        <span style="font-weight: 800;">${r.passed ? '✓' : '✗'}</span>
                                        <span style="color: var(--text-primary); font-family: var(--font-mono); font-size: 0.76rem;">[${escapeHtml(r.type)}]</span>
                                        <span style="flex: 1;">${escapeHtml(r.reason)}</span>
                                      </div>
                                    `).join('')}
                                  </div>
                                ` : ''}

                                ${t.failureDiagnostic?.plainEnglishWhy && t.failureDiagnostic.plainEnglishWhy !== (t.details || t.failureDiagnostic?.rootCause) ? `
                                  <div style="font-size: 0.82rem; color: var(--text-secondary); margin: 0.4rem 0; line-height: 1.4;">
                                    ${escapeHtml(t.failureDiagnostic.plainEnglishWhy)}
                                  </div>
                                ` : ''}

                                ${t.failureDiagnostic?.mitigation ? `
                                  <div class="diagnostic-callout-mitigation" style="margin-top: 0.5rem;">
                                    <strong>Recommended Prompt Guardrail:</strong> ${escapeHtml(t.failureDiagnostic.mitigation)}
                                  </div>
                                ` : ''}
                              </div>
                            ` : `
                              <div style="background: rgba(16, 185, 129, 0.05); border: 1px solid rgba(16, 185, 129, 0.25); border-radius: var(--radius-md); padding: 0.75rem 1rem; color: var(--accent-emerald); font-size: 0.84rem; display: flex; align-items: center; gap: 8px;">
                                <i data-lucide="check-circle" style="width: 16px; height: 16px;"></i>
                                <span>Verified: All deterministic verifier assertions passed cleanly in ${t.executionTimeMs}ms (${t.tps} tok/s).</span>
                              </div>
                            `}
                          </div>
                        </div>
                      `;
                    }).join('')}
                  </div>
                </div>
              `;
            }).join('')}
          </div>
        </div>
      </div>

      <!-- ==========================================
           SECTION 4: DEPLOYMENT PLAYBOOK (TRAFFIC LIGHT GUIDE)
           ========================================== -->
      <div id="section-deepdive-playbook" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-playbook')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon" style="background: var(--accent-emerald-bg); color: var(--accent-emerald);"><i data-lucide="shield-check" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Deployment Playbook (Traffic Light Guide)</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--accent-emerald-bg); color: var(--accent-emerald); font-weight: 700;">
              🟢 ${(dossier.deployFor || []).length} Green Flags
            </span>
            <span class="card-badge" style="background: var(--accent-rose-bg); color: var(--accent-rose); font-weight: 700;">
              🔴 ${(dossier.avoidFor || []).length} Avoid Traps
            </span>
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <div class="traffic-light-grid">
            <!-- Green Flags: Deploy For -->
            <div class="green-flag-panel">
              <div class="flag-header">
                <i data-lucide="check-circle-2" style="width: 20px; height: 20px;"></i>
                🟢 DEPLOY FOR (High-Confidence Green Flags)
              </div>
              ${(dossier.deployFor || []).map(f => `
                <div class="flag-item">
                  <div class="flag-item-title">
                    <span>${escapeHtml(f.title)}</span>
                    <span class="status-chip pass" style="font-size: 0.75rem;">${f.passRate}% Pass</span>
                  </div>
                  <div class="flag-item-desc">${escapeHtml(f.description)}</div>
                </div>
              `).join('')}
            </div>

            <!-- Red Flags: Avoid For -->
            <div class="red-flag-panel">
              <div class="flag-header">
                <i data-lucide="alert-triangle" style="width: 20px; height: 20px;"></i>
                🔴 AVOID FOR (Known Trap Domains & Risks)
              </div>
              ${(dossier.avoidFor || []).length === 0 ? `
                <div style="color: var(--text-muted); font-size: 0.85rem; padding: 1rem; text-align: center;">No high-severity failure traps detected in current benchmark assertions.</div>
              ` : (dossier.avoidFor || []).map(a => `
                <div class="flag-item">
                  <div class="flag-item-title">
                    <span>${escapeHtml(a.title)}</span>
                    <span class="autopsy-badge schema" style="font-size: 0.7rem;">${escapeHtml(a.failureCategory)}</span>
                  </div>
                  <div class="flag-item-desc">${escapeHtml(a.description)}</div>
                  <div class="flag-item-mitigation">
                    <strong>💡 Mitigation:</strong> ${escapeHtml(a.mitigation)}
                  </div>
                </div>
              `).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- ==========================================
           SECTION 5: PROGRESSIVE STRESS LADDER BREAKDOWN
           ========================================== -->
      <div id="section-deepdive-stress" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-stress')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon" style="background: var(--accent-amber-bg); color: var(--accent-amber);"><i data-lucide="trending-up" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Progressive Stress Ladder Breakdown (Levels 1 to 5)</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--accent-blue-bg); color: var(--accent-blue); font-weight: 700;">
              Ceiling: ${escapeHtml(dossier.breakingPointLabel || 'Pending Benchmark')}
            </span>
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <div class="stress-ladder-wrapper">
            <div style="font-size: 0.84rem; color: var(--text-muted); margin-bottom: 0.75rem;">
              Measures the exact complexity breaking point where the model's instruction retention degrades, from baseline syntax up to multi-constraint scale.
            </div>

            <div class="stress-steps-row">
              ${(dossier.stressLadderPerformance || []).map(s => {
                const isPassed = s.passRate >= 75 && s.total > 0;
                const isUntested = s.total === 0;
                return `
                  <div class="stress-step-box ${isUntested ? '' : (isPassed ? 'passed' : 'ceiling')}">
                    <div class="stress-step-lvl" style="color: ${isUntested ? 'var(--text-muted)' : (isPassed ? 'var(--accent-emerald)' : 'var(--accent-rose)')};">
                      Level ${s.level} ${isUntested ? '(Untested)' : (isPassed ? '✔ Pass' : '✗ Ceiling')}
                    </div>
                    <div class="stress-step-name">${escapeHtml(s.levelName)}</div>
                    <div class="stress-step-rate" style="color: ${isUntested ? 'var(--text-muted)' : (isPassed ? 'var(--accent-emerald)' : 'var(--accent-rose)')};">
                      ${isUntested ? '—' : `${s.passRate}%`}
                    </div>
                    <div style="font-size: 0.72rem; color: var(--text-muted); margin-top: 2px;">
                      ${s.passed}/${s.total} tests
                    </div>
                  </div>
                `;
              }).join('')}
            </div>
          </div>
        </div>
      </div>

      <!-- ==========================================
           SECTION 6: HARDWARE & LATENCY PROFILE
           ========================================== -->
      <div id="section-deepdive-hardware" class="deepdive-collapsible-section">
        <div class="deepdive-section-header" role="button" aria-expanded="true" onclick="window.app.toggleDeepdiveSection('section-deepdive-hardware')">
          <div class="deepdive-section-title-group">
            <span class="deepdive-section-icon"><i data-lucide="zap" style="width: 18px; height: 18px;"></i></span>
            <div>
              <h2 class="deepdive-section-title">Hardware & Latency Profile</h2>
            </div>
          </div>
          <div class="deepdive-section-meta">
            <span class="card-badge" style="background: var(--bg-surface-0); color: var(--text-primary); font-family: var(--font-mono);">
              ${dossier.hardwareProfile?.avgTps ?? 0} tok/s
            </span>
            <span class="card-badge" style="background: var(--bg-surface-0); color: var(--text-primary); font-family: var(--font-mono);">
              ~${dossier.hardwareProfile?.vramEstimateGb ?? 4} GB VRAM
            </span>
            <span class="card-badge" style="background: var(--accent-emerald-bg); color: var(--accent-emerald); font-weight: 700;">
              ${dossier.hardwareProfile?.paretoEfficiencyIndex ?? 0} pts/GB
            </span>
            <i data-lucide="chevron-down" class="deepdive-chevron"></i>
          </div>
        </div>
        <div class="deepdive-section-body">
          <div class="table-container">
            <table class="data-table">
              <thead>
                <tr>
                  <th>Throughput (TPS)</th>
                  <th>TTFT Latency</th>
                  <th>Estimated VRAM</th>
                  <th>Context Sweet Spot</th>
                  <th>Pareto Efficiency Index</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td><strong style="color: var(--accent-emerald); font-size: 1.05rem;">${dossier.hardwareProfile?.avgTps ?? 0} tok/s</strong></td>
                  <td><strong style="color: var(--text-primary);">${dossier.hardwareProfile?.avgTtftMs ?? 0} ms</strong></td>
                  <td><strong style="color: var(--text-primary);">~${dossier.hardwareProfile?.vramEstimateGb ?? 4} GB</strong></td>
                  <td><strong style="color: var(--accent-blue);">${(dossier.hardwareProfile?.optimalContextTokens || 4096).toLocaleString()} tokens</strong></td>
                  <td><span class="status-chip pass">${dossier.hardwareProfile?.paretoEfficiencyIndex ?? 0} pts/GB</span></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    `;

    this.refreshLucide();
  }

  exportSelectedDossier() {
    const dossier = this.dossiers.find(d => d.modelId === this.selectedDossierModelId) || this.dossiers[0];
    if (!dossier) return;

    const blob = new Blob([dossier.exportableMarkdown], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${dossier.modelId.replace(/[^a-zA-Z0-9_-]/g, '_')}_deepdive_report.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}

// Global modal inspector for individual benchmark runs
window.inspectRun = async (runId) => {
  const modal = document.getElementById('runDetailsModal');
  const modalTitle = document.getElementById('modalRunTitle');
  const modalSub = document.getElementById('modalRunSubtitle');
  const modalContent = document.getElementById('modalRunContent');

  if (!modal || !modalContent) return;

  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
  modalContent.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 2rem;">Loading test assertions and output logs...</div>';

  try {
    const resp = await fetch(`/api/benchmarks/runs/${runId}`);
    const data = await resp.json();

    if (!data.success || !data.run) {
      modalContent.innerHTML = '<div style="color: var(--accent-rose); padding: 1rem;">Run not found.</div>';
      return;
    }

    const run = data.run;
    const testResults = (run.testResults && Array.isArray(run.testResults))
      ? run.testResults
      : (Array.isArray(data.results) ? data.results : []);

    const modelDisplayName = run.model?.name || run.modelId || 'Model Evaluation';
    const totalTestsCount = run.totalTests || testResults.length || 0;
    const avgScoreVal = run.avgScore !== undefined ? run.avgScore : (testResults.length > 0 ? (testResults.filter(t => t.isPassed).length / testResults.length * 100).toFixed(1) : 0);

    if (modalTitle) modalTitle.textContent = `${modelDisplayName} — ${avgScoreVal}% Pass@1`;
    if (modalSub) modalSub.textContent = `Run ID: ${run.id} • ${totalTestsCount} tests executed on ${new Date(run.startedAt).toLocaleString()}`;

    window._currentRunResults = testResults;

    if (testResults.length === 0) {
      modalContent.innerHTML = '<div style="text-align: center; color: var(--text-muted); padding: 2rem;">No individual test results recorded for this run.</div>';
      return;
    }

    modalContent.innerHTML = testResults.map((r, idx) => {
      const statusClass = r.isPassed ? 'pass' : 'fail';
      const statusText = r.isPassed ? '✓ PASS' : '✗ FAIL';
      const logs = r.verifierLogs || {};
      const details = logs.details || logs.reason || 'No detailed verifier notes.';
      const hasDiagnostic = logs.diagnostic || (!r.isPassed || r.score < 100);
      const testName = r.testCase?.name || r.testCaseId || `Test #${idx + 1}`;
      const testCategory = r.testCase?.category || 'General';
      const verifierType = r.testCase?.verifierType || 'Standard';

      return `
        <div style="border: 1px solid var(--border-subtle); border-radius: var(--radius-sm); padding: 12px; background: var(--bg-surface-1);">
          <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px; gap: 8px;">
            <strong style="font-size: 0.9rem; color: var(--text-primary);">[#${idx + 1}] ${escapeHtml(testName)} (${escapeHtml(testCategory)})</strong>
            <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
              <span class="status-chip ${statusClass}">${statusText} (${r.score ?? 0}%)</span>
              ${hasDiagnostic ? `
                <button type="button" class="btn btn-secondary" style="padding: 2px 8px; font-size: 0.74rem; font-weight: 700; color: var(--accent-rose);" onclick="window.openFailureAutopsyByIndex(${idx})">
                  🔬 5-Factor Autopsy
                </button>
              ` : ''}
            </div>
          </div>
          <div style="font-size: 0.78rem; color: var(--text-muted); margin-bottom: 6px; font-family: var(--font-mono);">
            Verifier: ${escapeHtml(verifierType)} | Latency: ${r.executionTimeMs ?? 0}ms | TPS: ${r.tps ?? 0} tok/s | TTFT: ${r.ttftMs ?? 0}ms
            ${r.testCase?.stressLevel ? ` | Stress Level: ${r.testCase.stressLevel}/5` : ''}
          </div>
          <div style="font-size: 0.8rem; background: var(--bg-surface-0); padding: 8px; border-radius: 6px; border: 1px solid var(--border-subtle); margin-bottom: 6px; color: var(--text-secondary);">
            <strong>Verifier Notes:</strong> ${escapeHtml(details)}
          </div>
          <details style="font-size: 0.78rem; color: var(--text-muted);">
            <summary style="cursor: pointer; color: var(--accent-blue); font-weight: 600;">View Raw Model Output</summary>
            <pre style="margin-top: 6px; padding: 8px; background: var(--bg-surface-0); border-radius: 6px; font-family: var(--font-mono); white-space: pre-wrap; word-break: break-word; color: var(--text-primary); max-height: 160px; overflow-y: auto;">${escapeHtml(r.rawOutput || 'Empty output')}</pre>
          </details>
        </div>
      `;
    }).join('');
  } catch (err) {
    modalContent.innerHTML = `<div style="color: var(--accent-rose); padding: 1rem;">Failed to load run details: ${escapeHtml(err.message)}</div>`;
  }
};

window.openFailureAutopsyByIndex = (index) => {
  if (window._currentRunResults && window._currentRunResults[index]) {
    window.openFailureAutopsy(window._currentRunResults[index]);
  }
};

window.openFailureAutopsy = (result) => {
  const modal = document.getElementById('failureAutopsyModal');
  const titleEl = document.getElementById('autopsyTestTitle');
  const badgeEl = document.getElementById('autopsySeverityBadge');
  const bodyEl = document.getElementById('autopsyModalBody');
  if (!modal || !bodyEl) return;

  const diag = result.verifierLogs?.diagnostic || {
    category: 'LOGIC_FACTUAL_DEFICIT',
    severity: 'DEEP_CAPABILITY_GAP',
    categoryLabel: 'Logic & Factual Deficit',
    plainEnglishWhy: 'The model failed the verification assertions for this task.',
    productionRisk: 'Outputs may contain invalid calculations or reasoning.',
    suggestedPromptFix: 'Provide clearer step-by-step instructions or few-shot demonstrations.',
    detectedClues: []
  };

  const isSurface = diag.severity === 'SURFACE_EXECUTION';
  if (badgeEl) {
    badgeEl.textContent = isSurface ? '⚡ SURFACE EXECUTION GLITCH' : '🚨 DEEP CAPABILITY GAP';
    badgeEl.style.background = isSurface ? 'var(--accent-amber-bg)' : 'var(--accent-rose-bg)';
    badgeEl.style.color = isSurface ? 'var(--accent-amber)' : 'var(--accent-rose)';
  }

  if (titleEl) {
    titleEl.textContent = `${result.testCase?.name || 'Test Case'} • Category: ${result.testCase?.category || 'General'} • Score: ${result.score}%`;
  }

  let catClass = 'logic';
  if (diag.category === 'FORMAT_SCHEMA_VIOLATION') catClass = 'schema';
  else if (diag.category === 'PROMPT_BRITTLENESS') catClass = 'prompt';
  else if (diag.category === 'REASONING_DRIFT') catClass = 'drift';
  else if (diag.category === 'EVALUATOR_INFLEXIBILITY') catClass = 'inflexible';

  bodyEl.innerHTML = `
    <div style="display: flex; gap: 0.75rem; align-items: center; flex-wrap: wrap;">
      <span class="autopsy-badge ${catClass}">Category: ${diag.categoryLabel || diag.category}</span>
      <span style="font-size: 0.8rem; color: var(--text-muted); font-family: var(--font-mono);">Verifier: ${result.testCase?.verifierType}</span>
      ${result.testCase?.stressLevel ? `<span class="card-badge" style="background: var(--bg-surface-1); color: var(--text-primary);">Stress Level ${result.testCase.stressLevel} of 5</span>` : ''}
    </div>

    <div class="card" style="background: var(--bg-surface-1); border-left: 4px solid ${isSurface ? 'var(--accent-amber)' : 'var(--accent-rose)'}; padding: 1.25rem;">
      <div style="font-weight: 700; font-size: 0.95rem; color: var(--text-primary); margin-bottom: 0.35rem;">
        🔍 Why Did the Model Fail?
      </div>
      <div style="font-size: 0.88rem; color: var(--text-secondary); line-height: 1.5;">
        ${diag.plainEnglishWhy}
      </div>
    </div>

    ${result.testCase?.whyThisTestMatters ? `
      <div style="font-size: 0.84rem; color: var(--text-muted); background: var(--bg-surface-1); padding: 10px; border-radius: var(--radius-sm); border: 1px solid var(--border-subtle);">
        <strong>🎯 Why This Test Matters in Real Workloads:</strong> ${result.testCase.whyThisTestMatters}
        ${result.testCase?.productionImplication ? `<br><strong style="color: var(--accent-amber);">⚠️ Production Implication:</strong> ${result.testCase.productionImplication}` : ''}
      </div>
    ` : ''}

    <div class="card" style="background: rgba(245, 158, 11, 0.05); border: 1px solid rgba(245, 158, 11, 0.25); padding: 1.25rem;">
      <div style="font-weight: 700; font-size: 0.92rem; color: var(--accent-amber); margin-bottom: 0.35rem;">
        ⚠️ Real-World Deployment Risk
      </div>
      <div style="font-size: 0.84rem; color: var(--text-secondary); line-height: 1.45;">
        ${diag.productionRisk}
      </div>
    </div>

    <div class="card" style="background: rgba(2, 132, 199, 0.05); border: 1px solid rgba(2, 132, 199, 0.25); padding: 1.25rem;">
      <div style="font-weight: 700; font-size: 0.92rem; color: var(--accent-blue); margin-bottom: 0.35rem;">
        🛠️ Recommended System Prompt / Mitigation
      </div>
      <div style="font-size: 0.84rem; color: var(--text-primary); line-height: 1.45; font-family: var(--font-mono); background: var(--bg-surface-0); padding: 8px 12px; border-radius: 6px; border: 1px solid var(--border-subtle); margin-top: 6px;">
        ${diag.suggestedPromptFix}
      </div>
    </div>

    ${diag.detectedClues && diag.detectedClues.length > 0 ? `
      <div>
        <div style="font-size: 0.82rem; font-weight: 700; color: var(--text-muted); margin-bottom: 4px;">Detected Diagnostic Clues:</div>
        <ul style="margin: 0; padding-left: 1.2rem; font-size: 0.8rem; color: var(--text-secondary);">
          ${diag.detectedClues.map(c => `<li>${c}</li>`).join('')}
        </ul>
      </div>
    ` : ''}

    <details style="margin-top: 0.5rem; font-size: 0.82rem;">
      <summary style="cursor: pointer; color: var(--accent-blue); font-weight: 600;">View Raw Prompt & Model Output</summary>
      <div style="margin-top: 8px; display: flex; flex-direction: column; gap: 8px;">
        <div>
          <strong style="color: var(--text-muted);">Prompt:</strong>
          <pre style="padding: 8px; background: var(--bg-surface-1); border-radius: 6px; font-family: var(--font-mono); font-size: 0.78rem; white-space: pre-wrap; word-break: break-word; color: var(--text-primary); max-height: 120px; overflow-y: auto;">${escapeHtml(result.prompt || '')}</pre>
        </div>
        <div>
          <strong style="color: var(--text-muted);">Raw Output:</strong>
          <pre style="padding: 8px; background: var(--bg-surface-1); border-radius: 6px; font-family: var(--font-mono); font-size: 0.78rem; white-space: pre-wrap; word-break: break-word; color: var(--text-primary); max-height: 140px; overflow-y: auto;">${escapeHtml(result.rawOutput || 'Empty output')}</pre>
        </div>
      </div>
    </details>
  `;

  modal.style.display = 'flex';
  document.body.style.overflow = 'hidden';
};

window.copyPromptText = (elementId) => {
  const el = document.getElementById(elementId);
  if (!el) return;
  const text = el.textContent || el.innerText;
  navigator.clipboard.writeText(text).then(() => {
    alert('System prompt copied to clipboard!');
  }).catch(() => {});
};

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', () => {
    window.app = new AppController();
  });
} else {
  window.app = new AppController();
}
