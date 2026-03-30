/**
 * TrafficAI - Main Application Entry Point
 * Wires together simulation, AI engines, dataset management, and UI components
 */
import { Chart, registerables } from 'chart.js';
import { Simulator, AI_MODELS } from './simulation/simulator.js';
import { DatasetManager } from './data/datasetManager.js';
import { SAMPLE_DATASETS } from './data/sampleDatasets.js';
import { RealTimeDataEngine } from './data/realTimeEngine.js';
import { JunctionRenderer } from './ui/junctionView.js';
import { VEHICLE_TYPES } from './simulation/junction.js';

Chart.register(...registerables);

// ═══════════════════════════════════════════════════════════════
// Application State
// ═══════════════════════════════════════════════════════════════
const state = {
  simulator: null,
  datasetManager: new DatasetManager(),
  realTimeEngine: null,
  liveMode: false,
  dashboardRenderer: null,
  simRenderer: null,
  charts: {},
  chartData: { throughput: [], waitTime: [], queue: [] },
  activePanel: 'dashboard',
  comparisonResults: null,
};

// ═══════════════════════════════════════════════════════════════
// Initialize
// ═══════════════════════════════════════════════════════════════
function init() {
  state.simulator = new Simulator({
    junction: { cycleTime: 120 },
    generator: { arrivalRates: [8, 6, 10, 5] },
    activeModel: 'hybrid',
  });

  state.realTimeEngine = new RealTimeDataEngine();

  state.dashboardRenderer = new JunctionRenderer('junction-canvas', 420);
  state.simRenderer = new JunctionRenderer('sim-junction-canvas', 580);

  setupNavigation();
  setupSimControls();
  setupModelSelector();
  setupDatasetPanel();
  setupAIConfigPanel();
  setupAnalyticsPanel();
  setupCharts();
  setupSimulatorEvents();
  setupLiveModeToggle();
  renderTimingBars();

  // Initial render
  const initialState = state.simulator.junction.getState();
  state.dashboardRenderer.render(initialState);
  state.simRenderer.render(initialState);

  // Auto-enable live data mode
  autoEnableLiveMode();

  // Auto-run model comparison for analytics
  setTimeout(() => autoRunAnalytics(), 500);

  showToast('TrafficAI initialized with Live Data. Ready to simulate!', 'info');
}

// ═══════════════════════════════════════════════════════════════
// Navigation
// ═══════════════════════════════════════════════════════════════
function setupNavigation() {
  const navItems = document.querySelectorAll('.nav-item');
  const panels = document.querySelectorAll('.panel');
  const panelTitle = document.getElementById('panel-title');
  const breadcrumb = document.getElementById('breadcrumb');

  const breadcrumbs = {
    dashboard: 'Overview > Real-time Monitoring',
    simulation: 'Simulation > Live Junction',
    dataset: 'Data > Dataset Management',
    aiconfig: 'Configuration > AI Model Parameters',
    analytics: 'Analysis > Performance Metrics',
  };

  const titles = {
    dashboard: 'Dashboard',
    simulation: 'Simulation',
    dataset: 'Dataset Manager',
    aiconfig: 'AI Configuration',
    analytics: 'Analytics',
  };

  navItems.forEach(item => {
    item.addEventListener('click', () => {
      const panel = item.dataset.panel;
      state.activePanel = panel;

      navItems.forEach(n => n.classList.remove('active'));
      item.classList.add('active');

      panels.forEach(p => p.classList.remove('active'));
      document.getElementById(`panel-${panel}`).classList.add('active');

      panelTitle.textContent = titles[panel] || 'Dashboard';
      breadcrumb.textContent = breadcrumbs[panel] || '';
    });
  });
}

// ═══════════════════════════════════════════════════════════════
// Simulation Controls
// ═══════════════════════════════════════════════════════════════
function setupSimControls() {
  const btnStart = document.getElementById('btn-start');
  const btnPause = document.getElementById('btn-pause');
  const btnReset = document.getElementById('btn-reset');
  const speedSelect = document.getElementById('speed-select');
  const statusDot = document.getElementById('sim-status-dot');
  const statusText = document.getElementById('sim-status-text');

  btnStart.addEventListener('click', () => {
    state.simulator.start();
    btnStart.classList.add('hidden');
    btnPause.classList.remove('hidden');
    statusDot.classList.add('running');
    statusDot.classList.remove('paused');
    statusText.textContent = 'Running';
  });

  btnPause.addEventListener('click', () => {
    state.simulator.pause();
    btnPause.classList.add('hidden');
    btnStart.classList.remove('hidden');
    statusDot.classList.remove('running');
    statusDot.classList.add('paused');
    statusText.textContent = 'Paused';
  });

  btnReset.addEventListener('click', () => {
    state.simulator.reset();
    btnPause.classList.add('hidden');
    btnStart.classList.remove('hidden');
    statusDot.classList.remove('running', 'paused');
    statusText.textContent = 'Ready';
    resetChartData();
    updateKPIs({ totalThroughput: 0, avgWaitTime: 0, totalQueue: 0, totalTime: 0 });
    const initialState = state.simulator.junction.getState();
    state.dashboardRenderer.render(initialState);
    state.simRenderer.render(initialState);
    showToast('Simulation reset', 'info');
  });

  speedSelect.addEventListener('change', (e) => {
    state.simulator.setSpeed(parseFloat(e.target.value));
  });
}

// ═══════════════════════════════════════════════════════════════
// Model Selector
// ═══════════════════════════════════════════════════════════════
function setupModelSelector() {
  const modelBtns = document.querySelectorAll('.model-btn');
  const modelBadge = document.getElementById('active-model-name');

  const modelNames = {
    fixed: 'Fixed Timing',
    qlearning: 'Q-Learning',
    fuzzy: 'Fuzzy Logic',
    genetic: 'Genetic Algorithm',
    hybrid: 'Hybrid AI',
  };

  modelBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const model = btn.dataset.model;
      state.simulator.setModel(model);

      modelBtns.forEach(b => b.classList.remove('active'));
      btn.classList.add('active');

      modelBadge.textContent = modelNames[model] || 'Unknown';
      document.getElementById('kpi-model-val').textContent = modelNames[model];
      document.getElementById('kpi-model-status').textContent =
        model === 'fixed' ? 'Baseline' : 'AI Optimized';

      showToast(`Switched to ${modelNames[model]}`, 'success');
    });
  });
}

// ═══════════════════════════════════════════════════════════════
// Simulator Events
// ═══════════════════════════════════════════════════════════════
function setupSimulatorEvents() {
  state.simulator.on('tick', (tickState) => {
    // Update renderers
    state.dashboardRenderer.render(tickState);
    state.simRenderer.render(tickState);

    // Update KPIs
    updateKPIs(tickState);

    // Update lane stats
    updateLaneStats(tickState);

    // Update simulation panel metrics
    updateSimMetrics(tickState);

    // Update timing bars
    updateTimingBars(tickState.phasePlan);

    // Push chart data (every 3 ticks for performance)
    if (tickState.tickCount % 3 === 0) {
      pushChartData(tickState);
    }
  });

  state.simulator.on('aiUpdate', (data) => {
    addAILogEntry(data);
  });
}

// ═══════════════════════════════════════════════════════════════
// KPI Updates
// ═══════════════════════════════════════════════════════════════
function updateKPIs(s) {
  const throughputRate = s.totalTime > 0 ? (s.totalThroughput / (s.totalTime / 60)).toFixed(1) : '0';
  document.getElementById('kpi-throughput-val').textContent = throughputRate;
  document.getElementById('kpi-wait-val').textContent = (s.avgWaitTime || 0).toFixed(1);
  document.getElementById('kpi-queue-val').textContent = s.totalQueue || 0;
}

function updateLaneStats(s) {
  if (!s.lanes) return;
  s.lanes.forEach((lane, i) => {
    const signal = document.getElementById(`signal-${i}`);
    signal.className = `signal-light ${lane.signal}`;

    const bar = document.getElementById(`lane-bar-${i}`);
    const pct = Math.min(100, lane.queueLength / 20 * 100);
    bar.style.width = `${pct}%`;

    // Color bars based on congestion
    if (pct > 70) bar.style.background = 'linear-gradient(90deg, #ff5252, #ff8a80)';
    else if (pct > 40) bar.style.background = 'linear-gradient(90deg, #ffd740, #ffe082)';
    else bar.style.background = 'linear-gradient(90deg, #06b6d4, #8b5cf6)';

    document.getElementById(`lane-count-${i}`).textContent = lane.queueLength;
  });
}

function updateSimMetrics(s) {
  document.getElementById('sim-passed').textContent = s.totalThroughput || 0;
  document.getElementById('sim-phase').textContent = (s.currentPhase || 0) + 1;
  document.getElementById('sim-phase-timer').textContent = `${Math.round(s.phaseTimer || 0)}s`;
  document.getElementById('sim-total-queue').textContent = s.totalQueue || 0;
  document.getElementById('sim-avg-wait').textContent = `${(s.avgWaitTime || 0).toFixed(1)}s`;
  document.getElementById('sim-imbalance').textContent = (s.queueImbalance || 0).toFixed(1);

  // Update elapsed time
  const totalSec = Math.floor(s.totalTime || 0);
  const min = Math.floor(totalSec / 60).toString().padStart(2, '0');
  const sec = (totalSec % 60).toString().padStart(2, '0');
  document.getElementById('sim-elapsed').textContent = `${min}:${sec}`;
}

// ═══════════════════════════════════════════════════════════════
// Timing Bars
// ═══════════════════════════════════════════════════════════════
function renderTimingBars() {
  const container = document.getElementById('timing-bars');
  const dirs = ['North', 'South', 'East', 'West'];
  container.innerHTML = dirs.map((dir, i) => `
    <div class="timing-phase">
      <span class="timing-label">${dir}</span>
      <div class="timing-bar-bg">
        <div class="timing-bar-fill phase-${i}" id="timing-fill-${i}" style="width: 50%">
          <span id="timing-val-${i}">30s</span>
        </div>
      </div>
    </div>
  `).join('');
}

function updateTimingBars(plan) {
  if (!plan) return;
  const maxGreen = 60;
  plan.forEach((g, i) => {
    const fill = document.getElementById(`timing-fill-${i}`);
    const val = document.getElementById(`timing-val-${i}`);
    if (fill) {
      fill.style.width = `${(g / maxGreen * 100).toFixed(0)}%`;
    }
    if (val) {
      val.textContent = `${g}s`;
    }
  });
}

// ═══════════════════════════════════════════════════════════════
// Charts
// ═══════════════════════════════════════════════════════════════
const CHART_DEFAULTS = {
  responsive: true,
  maintainAspectRatio: false,
  animation: { duration: 200 },
  plugins: {
    legend: { display: false },
  },
  scales: {
    x: {
      grid: { color: 'rgba(255,255,255,0.04)' },
      ticks: { color: '#64748b', font: { size: 10 } },
    },
    y: {
      grid: { color: 'rgba(255,255,255,0.04)' },
      ticks: { color: '#64748b', font: { size: 10 } },
    },
  },
};

function setupCharts() {
  // Real-time chart
  const rtCtx = document.getElementById('realtime-chart').getContext('2d');
  state.charts.realtime = new Chart(rtCtx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Throughput',
        data: [],
        borderColor: '#69f0ae',
        backgroundColor: 'rgba(105, 240, 174, 0.1)',
        borderWidth: 2,
        fill: true,
        tension: 0.4,
        pointRadius: 0,
      }],
    },
    options: {
      ...CHART_DEFAULTS,
      scales: {
        ...CHART_DEFAULTS.scales,
        x: { ...CHART_DEFAULTS.scales.x, display: false },
      },
    },
  });

  // Chart tabs
  const chartTabs = document.querySelectorAll('.chart-tabs .tab');
  chartTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      chartTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      switchRealtimeChart(tab.dataset.chart);
    });
  });
}

function switchRealtimeChart(metric) {
  const chart = state.charts.realtime;
  if (!chart) return;

  const configs = {
    throughput: { label: 'Throughput', color: '#69f0ae', data: state.chartData.throughput },
    waitTime: { label: 'Avg Wait Time', color: '#ffd740', data: state.chartData.waitTime },
    queue: { label: 'Queue Length', color: '#4fc3f7', data: state.chartData.queue },
  };

  const cfg = configs[metric];
  chart.data.datasets[0].label = cfg.label;
  chart.data.datasets[0].borderColor = cfg.color;
  chart.data.datasets[0].backgroundColor = cfg.color.replace(')', ', 0.1)').replace('rgb', 'rgba');
  chart.data.datasets[0].data = cfg.data;
  chart.data.labels = cfg.data.map((_, i) => i);
  chart.update('none');
}

function pushChartData(s) {
  const maxPoints = 100;
  const throughputRate = s.totalTime > 0 ? s.totalThroughput / (s.totalTime / 60) : 0;

  state.chartData.throughput.push(parseFloat(throughputRate.toFixed(1)));
  state.chartData.waitTime.push(parseFloat((s.avgWaitTime || 0).toFixed(1)));
  state.chartData.queue.push(s.totalQueue || 0);

  // Trim to max points
  for (const key of ['throughput', 'waitTime', 'queue']) {
    if (state.chartData[key].length > maxPoints) {
      state.chartData[key].shift();
    }
  }

  // Update active chart
  const activeTab = document.querySelector('.chart-tabs .tab.active');
  if (activeTab) {
    switchRealtimeChart(activeTab.dataset.chart);
  }
}

function resetChartData() {
  state.chartData = { throughput: [], waitTime: [], queue: [] };
  if (state.charts.realtime) {
    state.charts.realtime.data.datasets[0].data = [];
    state.charts.realtime.data.labels = [];
    state.charts.realtime.update('none');
  }
}

// ═══════════════════════════════════════════════════════════════
// AI Log
// ═══════════════════════════════════════════════════════════════
function addAILogEntry(data) {
  const log = document.getElementById('ai-log');
  const entry = document.createElement('div');
  entry.className = 'log-entry success';

  const plan = data.plan ? data.plan.map(v => `${v}s`).join(', ') : '-';
  entry.textContent = `[${data.model}] Plan: ${plan}`;

  log.insertBefore(entry, log.firstChild);

  // Keep log manageable
  while (log.children.length > 30) {
    log.removeChild(log.lastChild);
  }
}

// ═══════════════════════════════════════════════════════════════
// Dataset Panel
// ═══════════════════════════════════════════════════════════════
function setupDatasetPanel() {
  const uploadZone = document.getElementById('upload-zone');
  const fileInput = document.getElementById('file-input');

  // Format tab switching
  const formatTabs = document.querySelectorAll('.upload-format-info .tab');
  const formatExample = document.getElementById('format-example');
  const examples = {
    csv: `timestamp,lane_id,vehicle_type,count\n08:00,0,car,12\n08:00,1,bike,8\n08:00,2,auto,5\n08:00,3,truck,3`,
    json: `[\n  {\n    "timestamp": "08:00",\n    "lanes": [\n      {"vehicleType": "car", "count": 12},\n      {"vehicleType": "bike", "count": 8},\n      {"vehicleType": "auto", "count": 5},\n      {"vehicleType": "truck", "count": 3}\n    ]\n  }\n]`,
  };

  formatTabs.forEach(tab => {
    tab.addEventListener('click', () => {
      formatTabs.forEach(t => t.classList.remove('active'));
      tab.classList.add('active');
      formatExample.textContent = examples[tab.dataset.format];
    });
  });

  // Upload zone events
  uploadZone.addEventListener('click', () => fileInput.click());
  uploadZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    uploadZone.classList.add('dragover');
  });
  uploadZone.addEventListener('dragleave', () => uploadZone.classList.remove('dragover'));
  uploadZone.addEventListener('drop', (e) => {
    e.preventDefault();
    uploadZone.classList.remove('dragover');
    if (e.dataTransfer.files.length) handleFileUpload(e.dataTransfer.files[0]);
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length) handleFileUpload(e.target.files[0]);
  });

  // Sample dataset buttons
  document.querySelectorAll('.sample-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const key = btn.dataset.sample;
      const sample = SAMPLE_DATASETS[key];
      if (sample) {
        loadSampleDataset(sample, key);
      }
    });
  });
}

function handleFileUpload(file) {
  const reader = new FileReader();
  reader.onload = (e) => {
    try {
      const result = state.datasetManager.loadFile(e.target.result, file.name);
      renderDataPreview(result);
      feedDatasetToSimulator();
      showToast(`Loaded "${file.name}" — ${result.totalRecords} records`, 'success');
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error');
    }
  };
  reader.readAsText(file);
}

function loadSampleDataset(sample, key) {
  // Convert sample data to the format DatasetManager expects
  const jsonStr = JSON.stringify(sample.data);
  const result = state.datasetManager.loadFile(jsonStr, `${key}.json`);
  renderDataPreview(result);
  feedDatasetToSimulator();
  showToast(`Loaded "${sample.name}"`, 'success');
}

function feedDatasetToSimulator() {
  const simData = state.datasetManager.toSimulatorFormat();
  state.simulator.generator.loadDataset(simData);
}

function renderDataPreview(result) {
  // Update dataset name badge
  document.getElementById('dataset-name').textContent = result.filename;

  // Render stats
  const statsContainer = document.getElementById('data-stats');
  if (result.stats) {
    const s = result.stats;
    statsContainer.innerHTML = `
      <div class="stat"><span class="stat-label">Records</span><span class="stat-value">${s.totalRecords}</span></div>
      <div class="stat"><span class="stat-label">Total Vehicles</span><span class="stat-value">${s.totalVehicles}</span></div>
      <div class="stat"><span class="stat-label">Avg/Record</span><span class="stat-value">${s.avgCountPerRecord.toFixed(1)}</span></div>
      <div class="stat"><span class="stat-label">Format</span><span class="stat-value">${s.format}</span></div>
      ${Object.entries(s.vehicleTypeCounts).map(([type, count]) =>
        `<div class="stat"><span class="stat-label">${type}</span><span class="stat-value">${count}</span></div>`
      ).join('')}
    `;
  }

  // Render table
  const thead = document.getElementById('data-table-head');
  const tbody = document.getElementById('data-table-body');
  const preview = state.datasetManager.getPreview(20);

  if (preview.length === 0) {
    thead.innerHTML = '';
    tbody.innerHTML = '<tr><td colspan="4">No data</td></tr>';
    return;
  }

  // Determine columns
  const isNested = preview[0].lanes !== undefined;

  if (isNested) {
    thead.innerHTML = '<tr><th>Timestamp</th><th>Lane 0</th><th>Lane 1</th><th>Lane 2</th><th>Lane 3</th></tr>';
    tbody.innerHTML = preview.map(row => {
      const cells = row.lanes.map(l => `<td>${l.count} (${l.vehicle_type || l.vehicleType || '-'})</td>`).join('');
      return `<tr><td>${row.timestamp}</td>${cells}</tr>`;
    }).join('');
  } else {
    thead.innerHTML = '<tr><th>Timestamp</th><th>Lane ID</th><th>Vehicle Type</th><th>Count</th></tr>';
    tbody.innerHTML = preview.map(row =>
      `<tr><td>${row.timestamp}</td><td>${row.lane_id}</td><td>${row.vehicle_type}</td><td>${row.count}</td></tr>`
    ).join('');
  }

  // Render errors
  const errContainer = document.getElementById('validation-errors');
  if (result.errors && result.errors.length > 0) {
    errContainer.innerHTML = `<h4 style="color: var(--red); margin-bottom: 8px;">⚠️ Validation Warnings (${result.errors.length})</h4>` +
      result.errors.slice(0, 10).map(e => `<div class="error-item">Line ${e.line}: ${e.field} — ${e.message}</div>`).join('');
  } else {
    errContainer.innerHTML = '<div style="padding: 8px; color: var(--green); font-size: 0.85rem;">✓ All records valid</div>';
  }
}

// ═══════════════════════════════════════════════════════════════
// AI Config Panel
// ═══════════════════════════════════════════════════════════════
function setupAIConfigPanel() {
  // Range sliders — update displayed values
  const rangeInputs = document.querySelectorAll('.config-form input[type="range"]');
  rangeInputs.forEach(input => {
    const valSpan = document.getElementById(`${input.id}-val`);
    if (valSpan) {
      input.addEventListener('input', () => {
        valSpan.textContent = input.value;
      });
    }
  });

  // Run comparison button
  const btnComparison = document.getElementById('btn-run-comparison');
  btnComparison.addEventListener('click', async () => {
    await runModelComparison();
  });
}

async function runModelComparison() {
  const overlay = document.getElementById('loading-overlay');
  overlay.classList.remove('hidden');

  // Apply configs
  applyConfigs();

  // Small delay to let UI update
  await new Promise(r => setTimeout(r, 100));

  try {
    const results = await state.simulator.runBaselineComparison(300);
    state.comparisonResults = results;
    renderComparisonResults(results);
    showToast('Model comparison complete!', 'success');

    // Switch to analytics panel
    document.querySelector('[data-panel="analytics"]').click();
  } catch (err) {
    showToast(`Comparison error: ${err.message}`, 'error');
  } finally {
    overlay.classList.add('hidden');
  }
}

function applyConfigs() {
  // Apply Q-Learning config
  const sim = state.simulator;
  sim.qAgent.learningRate = parseFloat(document.getElementById('ql-lr').value);
  sim.qAgent.discountFactor = parseFloat(document.getElementById('ql-gamma').value);
  sim.qAgent.epsilon = parseFloat(document.getElementById('ql-epsilon').value);
  sim.qAgent.epsilonDecay = parseFloat(document.getElementById('ql-decay').value);

  // Apply Fuzzy config
  sim.fuzzyController.maxGreenExtension = parseInt(document.getElementById('fl-maxext').value);
  sim.fuzzyController.minGreenTime = parseInt(document.getElementById('fl-mingreen').value);
  sim.fuzzyController.maxGreenTime = parseInt(document.getElementById('fl-maxgreen').value);

  // Apply simulation settings
  sim.optimizationInterval = parseInt(document.getElementById('sim-opt-interval').value);

  const arrival = parseInt(document.getElementById('sim-arrival').value);
  sim.generator.setArrivalRates([arrival, arrival * 0.75, arrival * 1.25, arrival * 0.6]);
}

// ═══════════════════════════════════════════════════════════════
// Analytics Panel
// ═══════════════════════════════════════════════════════════════
function setupAnalyticsPanel() {
  document.getElementById('btn-export-csv').addEventListener('click', exportResultsCSV);

  // Also add a run button on analytics panel itself
  const btnRunAnalytics = document.getElementById('btn-analytics-run');
  if (btnRunAnalytics) {
    btnRunAnalytics.addEventListener('click', async () => {
      await runModelComparison();
    });
  }
}

async function autoRunAnalytics() {
  try {
    const results = await state.simulator.runBaselineComparison(300);
    state.comparisonResults = results;
    renderComparisonResults(results);
  } catch (err) {
    console.warn('Auto-analytics failed:', err);
  }
}

function renderComparisonResults(results) {
  const tbody = document.getElementById('comparison-body');
  const modelNames = {
    fixed: 'Fixed Timing',
    qlearning: 'Q-Learning',
    fuzzy: 'Fuzzy Logic',
    genetic: 'Genetic Algorithm',
    hybrid: 'Hybrid AI',
  };

  const baselineThroughput = results.fixed?.throughputRate || 1;
  const baselineWait = results.fixed?.avgWaitTime || 1;

  tbody.innerHTML = Object.entries(results).map(([model, r]) => {
    const throughputImprove = ((r.throughputRate - baselineThroughput) / baselineThroughput * 100).toFixed(1);
    const waitImprove = ((baselineWait - r.avgWaitTime) / baselineWait * 100).toFixed(1);
    const overall = ((parseFloat(throughputImprove) + parseFloat(waitImprove)) / 2).toFixed(1);
    const isPositive = parseFloat(overall) > 0;

    return `<tr>
      <td><strong>${modelNames[model] || model}</strong></td>
      <td>${r.throughputRate.toFixed(1)}</td>
      <td>${r.avgWaitTime.toFixed(1)}</td>
      <td>${r.totalQueue}</td>
      <td class="${isPositive ? 'improvement-positive' : 'improvement-negative'}">
        ${isPositive ? '+' : ''}${overall}%
      </td>
    </tr>`;
  }).join('');

  // Render comparison charts
  renderComparisonCharts(results, modelNames);
}

function renderComparisonCharts(results, modelNames) {
  const models = Object.keys(results);
  const labels = models.map(m => modelNames[m] || m);

  // Destroy existing charts
  if (state.charts.compThroughput) state.charts.compThroughput.destroy();
  if (state.charts.compWait) state.charts.compWait.destroy();
  if (state.charts.vehicleType) state.charts.vehicleType.destroy();
  if (state.charts.timeline) state.charts.timeline.destroy();

  // Throughput comparison bar chart
  state.charts.compThroughput = new Chart(
    document.getElementById('comparison-throughput-chart').getContext('2d'),
    {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Throughput (veh/min)',
          data: models.map(m => parseFloat(results[m].throughputRate.toFixed(1))),
          backgroundColor: [
            'rgba(100,116,139,0.6)', 'rgba(139,92,246,0.6)',
            'rgba(6,182,212,0.6)', 'rgba(105,240,174,0.6)', 'rgba(255,215,64,0.6)',
          ],
          borderColor: [
            '#64748b', '#8b5cf6', '#06b6d4', '#69f0ae', '#ffd740',
          ],
          borderWidth: 1,
          borderRadius: 6,
        }],
      },
      options: {
        ...CHART_DEFAULTS,
        plugins: { ...CHART_DEFAULTS.plugins, legend: { display: false } },
      },
    }
  );

  // Wait time comparison
  state.charts.compWait = new Chart(
    document.getElementById('comparison-wait-chart').getContext('2d'),
    {
      type: 'bar',
      data: {
        labels,
        datasets: [{
          label: 'Avg Wait Time (s)',
          data: models.map(m => parseFloat(results[m].avgWaitTime.toFixed(1))),
          backgroundColor: [
            'rgba(100,116,139,0.6)', 'rgba(255,82,82,0.6)',
            'rgba(255,138,101,0.6)', 'rgba(255,215,64,0.6)', 'rgba(206,147,216,0.6)',
          ],
          borderColor: ['#64748b', '#ff5252', '#ff8a65', '#ffd740', '#ce93d8'],
          borderWidth: 1,
          borderRadius: 6,
        }],
      },
      options: CHART_DEFAULTS,
    }
  );

  // Vehicle type analysis (pie chart from dataset stats if available)
  const dsStats = state.datasetManager.stats;
  const vtData = dsStats ? dsStats.vehicleTypeCounts : { car: 40, bike: 25, auto: 15, bus: 8, truck: 7, pedestrian: 5 };

  state.charts.vehicleType = new Chart(
    document.getElementById('vehicle-type-chart').getContext('2d'),
    {
      type: 'doughnut',
      data: {
        labels: Object.keys(vtData).map(t => VEHICLE_TYPES[t]?.name || t),
        datasets: [{
          data: Object.values(vtData),
          backgroundColor: Object.keys(vtData).map(t => VEHICLE_TYPES[t]?.color || '#888'),
          borderColor: '#111827',
          borderWidth: 2,
        }],
      },
      options: {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
          legend: {
            position: 'right',
            labels: { color: '#94a3b8', font: { size: 11 }, padding: 12 },
          },
        },
      },
    }
  );

  // Timeline chart — signal phases from the first model's history
  const fixedHistory = results.fixed?.metrics?.phaseHistory || [];
  const timelineLabels = fixedHistory.map(h => Math.round(h.time));
  const timelineData = fixedHistory.map(h => h.phase + 1);

  state.charts.timeline = new Chart(
    document.getElementById('timeline-chart').getContext('2d'),
    {
      type: 'line',
      data: {
        labels: timelineLabels.slice(0, 60),
        datasets: [{
          label: 'Active Phase',
          data: timelineData.slice(0, 60),
          borderColor: '#8b5cf6',
          backgroundColor: 'rgba(139, 92, 246, 0.15)',
          fill: true,
          stepped: true,
          borderWidth: 2,
          pointRadius: 0,
        }],
      },
      options: {
        ...CHART_DEFAULTS,
        scales: {
          ...CHART_DEFAULTS.scales,
          y: { ...CHART_DEFAULTS.scales.y, min: 0, max: 5, ticks: { stepSize: 1, color: '#64748b' } },
        },
      },
    }
  );
}

function exportResultsCSV() {
  if (!state.comparisonResults) {
    showToast('Run a model comparison first', 'error');
    return;
  }

  const rows = [['Model', 'Throughput (veh/min)', 'Avg Wait (s)', 'Total Queue', 'Total Throughput']];

  for (const [model, r] of Object.entries(state.comparisonResults)) {
    rows.push([model, r.throughputRate.toFixed(2), r.avgWaitTime.toFixed(2), r.totalQueue, r.totalThroughput]);
  }

  const csv = rows.map(r => r.join(',')).join('\n');
  const blob = new Blob([csv], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);

  const a = document.createElement('a');
  a.href = url;
  a.download = `traffic_ai_comparison_${Date.now()}.csv`;
  a.click();
  URL.revokeObjectURL(url);

  showToast('Results exported as CSV', 'success');
}

// ═══════════════════════════════════════════════════════════════
// Toast Notifications
// ═══════════════════════════════════════════════════════════════
function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  setTimeout(() => {
    toast.remove();
  }, 3000);
}

// ═══════════════════════════════════════════════════════════════
// Live Data Mode
// ═══════════════════════════════════════════════════════════════
function setupLiveModeToggle() {
  const toggle = document.getElementById('live-mode-toggle');
  const label = document.getElementById('live-label');
  const banner = document.getElementById('realtime-banner');
  const feedCard = document.getElementById('live-feed-card');

  toggle.addEventListener('change', (e) => {
    state.liveMode = e.target.checked;

    if (state.liveMode) {
      enableLiveMode();
      label.classList.add('active');
      banner.classList.remove('hidden');
      feedCard.classList.remove('hidden');
      showToast('🔴 Live Data mode enabled — using real-time clock data', 'success');
    } else {
      disableLiveMode();
      label.classList.remove('active');
      banner.classList.add('hidden');
      feedCard.classList.add('hidden');
      showToast('Live Data mode disabled', 'info');
    }
  });
}

function enableLiveMode() {
  const engine = state.realTimeEngine;

  // Start the real-time engine
  engine.start((dataPoint) => {
    // Update banner
    updateRealtimeBanner(dataPoint);

    // Feed data into simulator vehicle generator
    feedRealTimeData(dataPoint);

    // Update live feed display
    updateLiveFeed(dataPoint);
  });

  // Also update the arrival rates to match real-time multiplier
  const now = new Date();
  const multiplier = engine.getTimeMultiplier(now);
  const baseRate = parseInt(document.getElementById('sim-arrival')?.value) || 8;
  const adjustedRates = [
    baseRate * multiplier,
    baseRate * 0.75 * multiplier,
    baseRate * 1.25 * multiplier,
    baseRate * 0.6 * multiplier,
  ];
  state.simulator.generator.setArrivalRates(adjustedRates);
}

function disableLiveMode() {
  state.realTimeEngine.stop();

  // Reset arrival rates to default
  const baseRate = parseInt(document.getElementById('sim-arrival')?.value) || 8;
  state.simulator.generator.setArrivalRates([baseRate, baseRate * 0.75, baseRate * 1.25, baseRate * 0.6]);
  state.simulator.generator.disableDataset();
}

function updateRealtimeBanner(dp) {
  document.getElementById('rt-clock').textContent = dp.displayTime;
  document.getElementById('rt-period').textContent = dp.timePeriod.charAt(0).toUpperCase() + dp.timePeriod.slice(1);
  document.getElementById('rt-weather').textContent = `${dp.weather.icon} ${dp.weather.condition.replace('_', ' ')}`;
  document.getElementById('rt-multiplier').textContent = `${dp.timeMultiplier}x`;

  // Incident display
  const incidentBox = document.getElementById('rt-incident-box');
  const incidentText = document.getElementById('rt-incident');
  if (dp.incident) {
    incidentBox.classList.remove('hidden');
    const remainSec = Math.round(dp.incident.remainingMs / 1000);
    incidentText.textContent = `${dp.incident.type.replace('_', ' ')} (Lane ${dp.incident.lane + 1}) — ${remainSec}s`;
  } else {
    incidentBox.classList.add('hidden');
  }
}

function feedRealTimeData(dp) {
  // Dynamically adjust arrival rates based on real-time data
  const rates = dp.lanes.map(l => l.effectiveRate);
  state.simulator.generator.setArrivalRates(rates);

  // Also set vehicle distribution based on time of day
  const dist = state.realTimeEngine.getCurrentDistribution();
  state.simulator.generator.setDistribution(dist);
}

function updateLiveFeed(dp) {
  const feed = document.getElementById('live-feed');
  const countBadge = document.getElementById('live-feed-count');

  // Remove placeholder
  const placeholder = feed.querySelector('.feed-placeholder');
  if (placeholder) placeholder.remove();

  // Create feed entry
  const entry = document.createElement('div');
  entry.className = 'feed-entry';

  const laneInfo = dp.lanes.map(l => `L${l.laneId}:${l.count}`).join(' ');

  entry.innerHTML = `
    <span class="feed-time">${dp.displayTime}</span>
    <span class="feed-lanes">${laneInfo}</span>
    <span class="feed-total">${dp.totalVehicles} veh</span>
    <span class="feed-weather">${dp.weather.icon} ${(dp.weather.multiplier * 100).toFixed(0)}%</span>
  `;

  feed.insertBefore(entry, feed.firstChild);

  // Keep feed manageable
  while (feed.children.length > 50) {
    feed.removeChild(feed.lastChild);
  }

  // Update count badge
  const history = state.realTimeEngine.getHistory();
  countBadge.textContent = `${history.length} points`;
}

// ═══════════════════════════════════════════════════════════════
// Auto-Enable Live Mode on Startup
// ═══════════════════════════════════════════════════════════════
function autoEnableLiveMode() {
  const toggle = document.getElementById('live-mode-toggle');
  const label = document.getElementById('live-label');
  const banner = document.getElementById('realtime-banner');
  const feedCard = document.getElementById('live-feed-card');

  // Set toggle checked
  toggle.checked = true;
  state.liveMode = true;

  // Show UI elements
  label.classList.add('active');
  banner.classList.remove('hidden');
  feedCard.classList.remove('hidden');

  // Start the engine
  enableLiveMode();
}

// ═══════════════════════════════════════════════════════════════
// Boot
// ═══════════════════════════════════════════════════════════════
document.addEventListener('DOMContentLoaded', init);
