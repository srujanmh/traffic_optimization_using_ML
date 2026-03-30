/**
 * Simulation Orchestrator - Main simulation loop with pub-sub events
 */
import { Junction } from './junction.js';
import { VehicleGenerator } from './vehicleGenerator.js';
import { QLearningAgent } from '../ai/qlearning.js';
import { FuzzyLogicController } from '../ai/fuzzyLogic.js';
import { GeneticAlgorithm } from '../ai/geneticAlgorithm.js';
import { TrafficPredictor } from '../ai/trafficPredictor.js';

export const AI_MODELS = {
  FIXED: 'fixed',
  QLEARNING: 'qlearning',
  FUZZY: 'fuzzy',
  GENETIC: 'genetic',
  HYBRID: 'hybrid',
};

export class Simulator {
  constructor(config = {}) {
    this.junction = new Junction(config.junction);
    this.generator = new VehicleGenerator(config.generator);

    // AI Controllers
    this.qAgent = new QLearningAgent(config.qlearning);
    this.fuzzyController = new FuzzyLogicController(config.fuzzy);
    this.ga = new GeneticAlgorithm(config.ga);
    this.predictor = new TrafficPredictor(config.predictor);

    this.activeModel = config.activeModel ?? AI_MODELS.FIXED;
    this.running = false;
    this.speed = config.speed ?? 1; // 1 = real-time, 2 = 2x, etc.
    this.tickInterval = null;
    this.tickCount = 0;
    this.optimizationInterval = config.optimizationInterval ?? 10; // Re-optimize every 10 ticks for faster response

    // Event system
    this.listeners = new Map();

    // Metrics for comparison
    this.modelResults = {};

    // Baseline metrics (fixed timing)
    this.baselineMetrics = null;

    // History for predictions
    this.recentTrafficCounts = [];
  }

  // ─── Event System ─────────────────────────────────────────

  on(event, callback) {
    if (!this.listeners.has(event)) this.listeners.set(event, []);
    this.listeners.get(event).push(callback);
  }

  emit(event, data) {
    const handlers = this.listeners.get(event) || [];
    handlers.forEach(cb => cb(data));
  }

  // ─── Simulation Control ────────────────────────────────────

  start() {
    if (this.running) return;
    this.running = true;
    this.emit('start', { model: this.activeModel });

    const intervalMs = Math.max(50, 1000 / this.speed);
    this.tickInterval = setInterval(() => this.tick(), intervalMs);
  }

  pause() {
    this.running = false;
    if (this.tickInterval) {
      clearInterval(this.tickInterval);
      this.tickInterval = null;
    }
    this.emit('pause', {});
  }

  stop() {
    this.pause();
    this.emit('stop', this.getResults());
  }

  reset() {
    this.stop();
    this.junction.reset();
    this.tickCount = 0;
    this.recentTrafficCounts = [];
    this.emit('reset', {});
  }

  setSpeed(speed) {
    this.speed = speed;
    if (this.running) {
      this.pause();
      this.start();
    }
  }

  setModel(model) {
    this.activeModel = model;
    this.emit('modelChange', { model });
  }

  // ─── Main Tick ─────────────────────────────────────────────

  tick() {
    this.tickCount++;

    // 1. Generate vehicles
    const newVehicles = this.generator.generate(1);
    for (const vehicle of newVehicles) {
      if (vehicle.laneId < this.junction.lanes.length) {
        this.junction.lanes[vehicle.laneId].addVehicle(vehicle);
      }
    }

    // 2. Track recent counts for predictor
    const totalNew = newVehicles.length;
    this.recentTrafficCounts.push(Math.min(1, totalNew / 10));
    if (this.recentTrafficCounts.length > 50) this.recentTrafficCounts.shift();

    // 3. Run AI optimization at intervals
    if (this.tickCount % this.optimizationInterval === 0) {
      this.runOptimization();
    }

    // 4. Advance junction
    this.junction.tick(1);

    // 5. Emit tick event
    const state = this.junction.getState();
    state.tickCount = this.tickCount;
    state.activeModel = this.activeModel;
    state.newVehicles = newVehicles.length;
    this.emit('tick', state);
  }

  // ─── AI Optimization ──────────────────────────────────────

  runOptimization() {
    const state = this.junction.getState();

    switch (this.activeModel) {
      case AI_MODELS.QLEARNING:
        this.runQLearning(state);
        break;
      case AI_MODELS.FUZZY:
        this.runFuzzy(state);
        break;
      case AI_MODELS.GENETIC:
        this.runGenetic(state);
        break;
      case AI_MODELS.HYBRID:
        this.runHybrid(state);
        break;
      case AI_MODELS.FIXED:
      default:
        // Fixed timing - no optimization
        break;
    }
  }

  runQLearning(junctionState) {
    const aiState = {
      densities: junctionState.lanes.map(l => l.density),
      waitTimes: junctionState.lanes.map(l => l.avgWaitTime),
      queueLengths: junctionState.lanes.map(l => l.queueLength),
    };

    const action = this.qAgent.selectAction(aiState);

    // Apply action: use as base green and scale per lane density
    const totalDensity = aiState.densities.reduce((a, b) => a + b, 0) || 1;
    const newPlan = aiState.densities.map(d => {
      const proportion = d / totalDensity;
      return Math.round(Math.max(10, Math.min(120, action * proportion * 4)));
    });

    // Calculate reward
    const metrics = {
      avgWaitTime: junctionState.avgWaitTime,
      throughput: junctionState.totalThroughput / Math.max(1, junctionState.totalTime),
      avgQueueLength: junctionState.totalQueue / 4,
      maxQueueLength: Math.max(...junctionState.lanes.map(l => l.queueLength)),
      queueImbalance: junctionState.queueImbalance,
    };

    const reward = this.qAgent.calculateReward(metrics);

    // Update Q-values (use current state as both state and next state for online learning)
    this.qAgent.update(aiState, action, reward, aiState);
    this.qAgent.decayEpsilon();

    this.junction.setPhasePlan(newPlan);
    this.emit('aiUpdate', { model: 'qlearning', plan: newPlan, reward, epsilon: this.qAgent.epsilon });
  }

  runFuzzy(junctionState) {
    const laneStates = junctionState.lanes.map(l => ({
      density: l.density,
      avgWaitTime: l.avgWaitTime,
      queueLength: l.queueLength,
    }));

    const result = this.fuzzyController.optimizeJunction(laneStates);
    const newPlan = result.timings.map(t => t.totalGreen);

    this.junction.setPhasePlan(newPlan);
    this.emit('aiUpdate', { model: 'fuzzy', plan: newPlan, details: result });
  }

  runGenetic(junctionState) {
    const trafficData = {
      arrivalRates: this.generator.arrivalRates.map(r => r / 60),
      saturationFlows: junctionState.lanes.map(l => l.saturationFlow || 7200),
      currentQueues: junctionState.lanes.map(l => l.queueLength),
    };

    // Run a quick GA with fewer generations for real-time
    const quickGA = new GeneticAlgorithm({
      populationSize: 30,
      generations: 20,
      numPhases: 4,
    });

    const result = quickGA.evolve(trafficData);
    if (result.bestSolution) {
      this.junction.setPhasePlan(result.bestSolution.genes);
      this.emit('aiUpdate', { model: 'genetic', plan: result.bestSolution.genes, fitness: result.bestSolution.fitness });
    }
  }

  runHybrid(junctionState) {
    // Hybrid: Use predictor for lookahead, fuzzy for short-term, GA for long-term
    let predictions = null;
    if (this.recentTrafficCounts.length >= 8) {
      predictions = this.predictor.predict(this.recentTrafficCounts.slice(-8));
    }

    // Start with fuzzy recommendation
    const laneStates = junctionState.lanes.map((l, i) => ({
      density: predictions ? Math.max(l.density, predictions.predictions[i]?.normalized || 0) : l.density,
      avgWaitTime: l.avgWaitTime,
      queueLength: l.queueLength,
    }));

    const fuzzyResult = this.fuzzyController.optimizeJunction(laneStates);
    const fuzzyPlan = fuzzyResult.timings.map(t => t.totalGreen);

    // Refine with Q-Learning selection
    const aiState = {
      densities: laneStates.map(l => l.density),
      waitTimes: laneStates.map(l => l.avgWaitTime),
      queueLengths: laneStates.map(l => l.queueLength),
    };

    const qAction = this.qAgent.selectAction(aiState);

    // Blend fuzzy and Q-learning
    const blendedPlan = fuzzyPlan.map(f => Math.round((f * 0.6 + qAction * 0.4)));

    this.junction.setPhasePlan(blendedPlan);
    this.emit('aiUpdate', { model: 'hybrid', plan: blendedPlan, predictions, fuzzyPlan });
  }

  // ─── Results & Metrics ────────────────────────────────────

  getResults() {
    const state = this.junction.getState();
    return {
      totalTime: state.totalTime,
      totalThroughput: state.totalThroughput,
      avgWaitTime: state.avgWaitTime,
      totalQueue: state.totalQueue,
      throughputRate: state.totalThroughput / Math.max(1, state.totalTime / 60),
      laneDetails: state.lanes,
      metrics: this.junction.metrics,
      model: this.activeModel,
    };
  }

  /**
   * Run a baseline comparison with fixed timings
   */
  async runBaselineComparison(duration = 300) {
    const results = {};

    for (const model of Object.values(AI_MODELS)) {
      this.reset();
      this.setModel(model);

      // Run simulation for specified duration
      for (let t = 0; t < duration; t++) {
        const newVehicles = this.generator.generate(1);
        for (const vehicle of newVehicles) {
          if (vehicle.laneId < this.junction.lanes.length) {
            this.junction.lanes[vehicle.laneId].addVehicle(vehicle);
          }
        }

        this.recentTrafficCounts.push(Math.min(1, newVehicles.length / 10));
        if (this.recentTrafficCounts.length > 50) this.recentTrafficCounts.shift();

        if (t > 0 && t % this.optimizationInterval === 0) {
          this.runOptimization();
        }

        this.junction.tick(1);
      }

      results[model] = this.getResults();
    }

    this.modelResults = results;
    this.emit('comparisonComplete', results);
    return results;
  }

  /**
   * Train Q-Learning agent on dataset
   */
  trainQLearning(episodes, onProgress) {
    return this.qAgent.train(episodes, onProgress);
  }

  /**
   * Train traffic predictor on historical data
   */
  trainPredictor(historicalData, onEpoch) {
    const trainData = TrafficPredictor.prepareTrainingData(historicalData);
    return this.predictor.train(trainData, onEpoch);
  }
}
