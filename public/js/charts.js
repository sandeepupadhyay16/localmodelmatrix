let radarChartInstance = null;
let barChartInstance = null;
let paretoChartInstance = null;

export const MODEL_PALETTE = [
  { border: '#38bdf8', bg: 'rgba(56, 189, 248, 0.18)', point: '#38bdf8', hex: '#38bdf8' }, // Sky Blue
  { border: '#34d399', bg: 'rgba(52, 211, 153, 0.18)', point: '#34d399', hex: '#34d399' }, // Emerald
  { border: '#c084fc', bg: 'rgba(192, 132, 252, 0.18)', point: '#c084fc', hex: '#c084fc' }, // Purple
  { border: '#fbbf24', bg: 'rgba(251, 191, 36, 0.18)', point: '#fbbf24', hex: '#fbbf24' }, // Amber
  { border: '#f87171', bg: 'rgba(248, 113, 113, 0.18)', point: '#f87171', hex: '#f87171' }, // Rose / Coral
  { border: '#818cf8', bg: 'rgba(129, 140, 248, 0.18)', point: '#818cf8', hex: '#818cf8' }, // Indigo
  { border: '#2dd4bf', bg: 'rgba(45, 212, 191, 0.18)', point: '#2dd4bf', hex: '#2dd4bf' }, // Teal
  { border: '#fb923c', bg: 'rgba(251, 146, 60, 0.18)', point: '#fb923c', hex: '#fb923c' }, // Orange
  { border: '#ec4899', bg: 'rgba(236, 72, 153, 0.18)', point: '#ec4899', hex: '#ec4899' }, // Pink
  { border: '#a3e635', bg: 'rgba(163, 230, 53, 0.18)', point: '#a3e635', hex: '#a3e635' }, // Lime
  { border: '#60a5fa', bg: 'rgba(96, 165, 250, 0.18)', point: '#60a5fa', hex: '#60a5fa' }, // Blue
  { border: '#e879f9', bg: 'rgba(232, 121, 249, 0.18)', point: '#e879f9', hex: '#e879f9' }  // Fuchsia
];

export function getModelColor(idx) {
  return MODEL_PALETTE[idx % MODEL_PALETTE.length];
}

function isDarkTheme() {
  return document.documentElement.getAttribute('data-theme') !== 'light';
}

function getThemeColors() {
  const dark = isDarkTheme();
  return {
    textColor: dark ? '#f8fafc' : '#0f172a',
    textMuted: dark ? '#94a3b8' : '#64748b',
    gridColor: dark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.08)',
    angleLineColor: dark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(0, 0, 0, 0.12)',
    cardBg: dark ? '#0f172a' : '#ffffff',
    tooltipBg: dark ? 'rgba(15, 23, 42, 0.95)' : 'rgba(255, 255, 255, 0.95)',
    tooltipBorder: dark ? 'rgba(255, 255, 255, 0.15)' : 'rgba(0, 0, 0, 0.12)'
  };
}

/**
 * Get all tested models ranked by Pass@1 / composite score descending,
 * with consistent color indexes assigned.
 */
export function getRankedTestedModels(matrixData) {
  const models = matrixData.models || [];
  const results = matrixData.results || [];

  const tested = models.filter(m => {
    const id = m.modelId || m.id;
    return results.some(r => r.modelId === id || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === id || r.modelKey === id);
  });

  // Calculate scores to rank models consistently
  const ranked = tested.map(m => {
    const id = m.modelId || m.id;
    const mRes = results.filter(r => r.modelId === id || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === id || r.modelKey === id);
    const passed = mRes.filter(r => r.isPassed).length;
    const passRate = mRes.length > 0 ? (passed / mRes.length) * 100 : 0;
    const avgScore = mRes.length > 0 ? (mRes.reduce((a, b) => a + (b.score || 0), 0) / mRes.length) : 0;
    return {
      model: m,
      id,
      name: m.name || id,
      totalTests: mRes.length,
      passRate,
      avgScore
    };
  });

  ranked.sort((a, b) => {
    if (b.avgScore !== a.avgScore) return b.avgScore - a.avgScore;
    if (b.passRate !== a.passRate) return b.passRate - a.passRate;
    return b.totalTests - a.totalTests;
  });

  // Attach stable color index to each tested model
  return ranked.map((item, idx) => ({
    ...item.model,
    colorIndex: idx,
    color: getModelColor(idx),
    passRate: item.passRate,
    avgScore: item.avgScore,
    totalTests: item.totalTests
  }));
}

function resolveFilteredModels(matrixData, selectedModelIds) {
  const ranked = getRankedTestedModels(matrixData);
  if (!selectedModelIds || selectedModelIds.length === 0) {
    // Default to Top 5
    return ranked.slice(0, 5);
  }
  const idSet = new Set(selectedModelIds);
  return ranked.filter(m => idSet.has(m.modelId || m.id));
}

export function renderRadarChart(canvasId, matrixData, selectedModelIds = null) {
  const ctx = document.getElementById(canvasId);
  const labels = [
    'Coding & Architecture',
    'Math & Olympiad Logic',
    'Frontier STEM & HLE',
    'Instruction Following',
    'Tool Calling & JSON',
    'Long Context & RAG',
    'Vision & Multimodal',
    'Life Sciences & Med',
    'Legal & Financial',
    'Knowledge Graphs',
    'Token Speed (TPS)'
  ];

  const results = matrixData.results || [];
  const filteredModels = resolveFilteredModels(matrixData, selectedModelIds);

  if (filteredModels.length === 0) {
    if (radarChartInstance) {
      radarChartInstance.destroy();
      radarChartInstance = null;
    }
    const container = ctx.parentElement;
    if (container) {
      container.innerHTML = '<div style="display: flex; height: 100%; align-items: center; justify-content: center; color: var(--text-muted); font-size: 0.88rem; font-family: var(--font-sans); text-align: center; padding: 1rem;">⚡ No models selected or tested — Select models in the filter bar above.</div><canvas id="' + canvasId + '" style="display:none;"></canvas>';
    }
    return;
  }

  const colors = getThemeColors();
  const datasets = [];

  filteredModels.forEach((m) => {
    const modelId = m.modelId || m.id;
    const modelResults = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);

    const codingScore = getAvgScore(modelResults, ['Coding', 'CODE_SANDBOX', 'HumanEval', 'classeval']) ?? 0;
    const mathScore = getAvgScore(modelResults, ['Mathematics', 'MATH_EXACT', 'GSM8K', 'aime']) ?? 0;
    const stemScore = getAvgScore(modelResults, ['Reasoning & General Knowledge', 'hle', 'stem', 'eleutherai', 'arc', 'mmlu']) ?? 0;
    const ifevalScore = getAvgScore(modelResults, ['Instruction Following', 'IFEVAL_RULES', 'ifeval']) ?? 0;
    const jsonScore = getAvgScore(modelResults, ['Structured Output', 'JSON_SCHEMA', 'bfcl', 'tools']) ?? 0;
    const ragScore = getAvgScore(modelResults, ['Long Context', 'RAG_FAITHFULNESS', 'NIAH', 'ruler', 'longbench', 'qasper', 'rag-vector']) ?? 0;
    const visionScore = getAvgScore(modelResults, ['Vision & Multimodal', 'Vision', 'Multimodal', 'vlmevalkit', 'lmms-eval']) ?? 0;
    const lifeSciScore = getAvgScore(modelResults, ['Life Sciences', 'PubMedQA', 'MedQA', 'ChemBench', 'official-life-sciences']) ?? 0;
    const legalScore = getAvgScore(modelResults, ['Legal & Financial', 'FinanceBench', 'LegalBench', 'legal-finance', 'Finance', 'contracts']) ?? 0;
    const kgScore = getAvgScore(modelResults, ['Knowledge Graphs', 'KG_TRIPLES', 'official-knowledge-graph', 'anti-cooccurrence']) ?? 0;

    const avgTps = modelResults.length > 0 ? (modelResults.reduce((a, b) => a + (b.tps || 0), 0) / modelResults.length) : 0;
    const speedScore = Math.min(100, Math.round((avgTps / 80) * 100));

    const color = m.color || getModelColor(m.colorIndex ?? 0);

    datasets.push({
      label: m.name || modelId,
      data: [codingScore, mathScore, stemScore, ifevalScore, jsonScore, ragScore, visionScore, lifeSciScore, legalScore, kgScore, speedScore],
      borderColor: color.border,
      backgroundColor: color.bg,
      borderWidth: 2.5,
      pointBackgroundColor: color.point,
      pointBorderColor: '#fff',
      pointBorderWidth: 1.5,
      pointRadius: 4,
      pointHoverRadius: 6
    });
  });

  if (radarChartInstance) {
    radarChartInstance.destroy();
  }

  radarChartInstance = new Chart(ctx, {
    type: 'radar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        r: {
          min: 0,
          max: 100,
          ticks: { stepSize: 20, display: false },
          grid: { color: colors.gridColor },
          angleLines: { color: colors.angleLineColor },
          pointLabels: {
            font: { size: 11, family: "'Plus Jakarta Sans', sans-serif", weight: 600 },
            color: colors.textColor
          }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 12,
            padding: 12,
            font: { size: 11.5, family: "'Plus Jakarta Sans', sans-serif", weight: 600 },
            color: colors.textColor
          }
        },
        tooltip: {
          backgroundColor: colors.tooltipBg,
          titleColor: colors.textColor,
          bodyColor: colors.textColor,
          borderColor: colors.tooltipBorder,
          borderWidth: 1,
          padding: 12,
          boxPadding: 6,
          usePointStyle: true,
          callbacks: {
            label: function(context) {
              return ` ${context.dataset.label}: ${context.raw}%`;
            }
          }
        }
      }
    }
  });
}

export function renderBarChart(canvasId, matrixData, selectedModelIds = null) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;

  const results = matrixData.results || [];
  const filteredModels = resolveFilteredModels(matrixData, selectedModelIds);

  if (filteredModels.length === 0) {
    if (barChartInstance) {
      barChartInstance.destroy();
      barChartInstance = null;
    }
    const container = ctx.parentElement;
    if (container) {
      container.innerHTML = '<div style="display: flex; height: 100%; align-items: center; justify-content: center; color: var(--text-muted); font-size: 0.88rem; font-family: var(--font-sans); text-align: center; padding: 1rem;">⚡ No models selected or tested — Select models in the filter bar above.</div><canvas id="' + canvasId + '" style="display:none;"></canvas>';
    }
    return;
  }

  const colors = getThemeColors();
  const labels = filteredModels.map(m => m.name || m.modelId || m.id);

  const passRates = filteredModels.map(m => {
    const modelId = m.modelId || m.id;
    const mRes = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);
    if (mRes.length === 0) return 0;
    const passed = mRes.filter(r => r.isPassed).length;
    return Math.round((passed / mRes.length) * 100);
  });

  const tpsScores = filteredModels.map(m => {
    const modelId = m.modelId || m.id;
    const mRes = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);
    if (mRes.length === 0) return 0;
    return Number((mRes.reduce((a, b) => a + (b.tps || 0), 0) / mRes.length).toFixed(1));
  });

  if (barChartInstance) {
    barChartInstance.destroy();
  }

  barChartInstance = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [
        {
          label: 'Pass@1 Accuracy (%)',
          data: passRates,
          backgroundColor: 'rgba(56, 189, 248, 0.85)',
          borderColor: '#38bdf8',
          borderWidth: 1,
          borderRadius: 6,
          yAxisID: 'y'
        },
        {
          label: 'Throughput (Tokens/Sec)',
          data: tpsScores,
          backgroundColor: 'rgba(52, 211, 153, 0.85)',
          borderColor: '#34d399',
          borderWidth: 1,
          borderRadius: 6,
          yAxisID: 'y1'
        }
      ]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          grid: { color: colors.gridColor },
          ticks: {
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: 600, size: 11 },
            color: colors.textColor,
            maxRotation: 30,
            minRotation: 0
          }
        },
        y: {
          type: 'linear',
          display: true,
          position: 'left',
          min: 0,
          max: 100,
          title: {
            display: true,
            text: 'Pass@1 Accuracy %',
            color: colors.textColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: 700 }
          },
          grid: { color: colors.gridColor },
          ticks: { color: colors.textColor }
        },
        y1: {
          type: 'linear',
          display: true,
          position: 'right',
          min: 0,
          title: {
            display: true,
            text: 'Throughput (tok/s)',
            color: colors.textColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: 700 }
          },
          grid: { drawOnChartArea: false },
          ticks: { color: colors.textColor }
        }
      },
      plugins: {
        legend: {
          position: 'bottom',
          labels: {
            boxWidth: 12,
            padding: 12,
            font: { size: 11.5, family: "'Plus Jakarta Sans', sans-serif", weight: 600 },
            color: colors.textColor
          }
        },
        tooltip: {
          backgroundColor: colors.tooltipBg,
          titleColor: colors.textColor,
          bodyColor: colors.textColor,
          borderColor: colors.tooltipBorder,
          borderWidth: 1,
          padding: 12,
          boxPadding: 6,
          usePointStyle: true
        }
      }
    }
  });
}

export function renderParetoChart(canvasId, matrixData, selectedModelIds = null) {
  const ctx = document.getElementById(canvasId);
  if (!ctx || typeof Chart === 'undefined') return;

  const results = matrixData.results || [];
  const filteredModels = resolveFilteredModels(matrixData, selectedModelIds);

  if (filteredModels.length === 0) {
    if (paretoChartInstance) {
      paretoChartInstance.destroy();
      paretoChartInstance = null;
    }
    const container = ctx.parentElement;
    if (container) {
      container.innerHTML = '<div style="display: flex; height: 100%; align-items: center; justify-content: center; color: var(--text-muted); font-size: 0.88rem; font-family: var(--font-sans); text-align: center; padding: 1rem;">⚡ No models selected or tested — Select models in the filter bar above.</div><canvas id="' + canvasId + '" style="display:none;"></canvas>';
    }
    return;
  }

  const colors = getThemeColors();

  const datasets = filteredModels.map((m, idx) => {
    const modelId = m.modelId || m.id;
    const mRes = results.filter(r => r.modelId === modelId || r.modelId === m.id || r.dbModelId === m.id || r.model?.modelId === modelId || r.modelKey === modelId);
    const passed = mRes.filter(r => r.isPassed).length;
    const accuracy = mRes.length > 0 ? Math.round((passed / mRes.length) * 100) : 0;
    const avgTps = mRes.length > 0 ? Number((mRes.reduce((a, b) => a + (b.tps || 0), 0) / mRes.length).toFixed(1)) : 0;

    const color = m.color || getModelColor(m.colorIndex ?? idx);

    return {
      label: m.name || modelId,
      data: [{
        x: avgTps,
        y: accuracy,
        modelName: m.name || modelId,
        modelId: modelId,
        totalTests: mRes.length,
        colorHex: color.hex || color.border
      }],
      backgroundColor: color.point || color.hex || color.border,
      borderColor: '#ffffff',
      borderWidth: 2,
      pointRadius: 9,
      pointHoverRadius: 13
    };
  });

  if (paretoChartInstance) {
    paretoChartInstance.destroy();
  }

  paretoChartInstance = new Chart(ctx, {
    type: 'scatter',
    data: { datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: {
        x: {
          title: {
            display: true,
            text: 'Throughput Speed (Tokens / Sec)',
            color: colors.textColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: 700 }
          },
          grid: { color: colors.gridColor },
          ticks: { color: colors.textColor }
        },
        y: {
          min: 0,
          max: 100,
          title: {
            display: true,
            text: 'Overall Pass@1 Accuracy (%)',
            color: colors.textColor,
            font: { family: "'Plus Jakarta Sans', sans-serif", weight: 700 }
          },
          grid: { color: colors.gridColor },
          ticks: { color: colors.textColor }
        }
      },
      plugins: {
        legend: {
          display: true,
          position: 'bottom',
          labels: {
            boxWidth: 12,
            padding: 10,
            font: { size: 11, family: "'Plus Jakarta Sans', sans-serif", weight: 600 },
            color: colors.textColor
          }
        },
        tooltip: {
          backgroundColor: colors.tooltipBg,
          titleColor: colors.textColor,
          bodyColor: colors.textColor,
          borderColor: colors.tooltipBorder,
          borderWidth: 1,
          padding: 12,
          boxPadding: 6,
          usePointStyle: true,
          callbacks: {
            label: function(context) {
              const raw = context.raw;
              return [
                ` Model: ${raw.modelName}`,
                ` Accuracy: ${raw.y}% Pass@1`,
                ` Speed: ${raw.x} tok/s`,
                ` Tests: ${raw.totalTests} executed`
              ];
            }
          }
        }
      }
    }
  });
}

function getAvgScore(results, matchKeys) {
  const filtered = results.filter(r => {
    const cat = r.testCase?.category || r.category || '';
    const ver = r.testCase?.verifierType || r.verifierType || '';
    const name = r.testCase?.name || r.testName || '';
    const slug = r.testCase?.suiteSlug || r.suiteSlug || '';
    return matchKeys.some(k => 
      cat.toLowerCase().includes(k.toLowerCase()) || 
      ver.toLowerCase().includes(k.toLowerCase()) || 
      name.toLowerCase().includes(k.toLowerCase()) ||
      slug.toLowerCase().includes(k.toLowerCase())
    );
  });
  if (filtered.length === 0) return null;
  const avg = filtered.reduce((acc, r) => acc + (r.score || 0), 0) / filtered.length;
  return Math.round(avg);
}
