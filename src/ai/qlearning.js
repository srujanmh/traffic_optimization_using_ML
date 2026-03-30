/**
 * Q-Learning Agent for Adaptive Traffic Signal Control
 * Uses reinforcement learning to optimize signal timing based on traffic state.
 */
export class QLearningAgent {
  constructor(config = {}) {
    this.learningRate = config.learningRate ?? 0.1;
    this.discountFactor = config.discountFactor ?? 0.95;
    this.epsilon = config.epsilon ?? 0.3;
    this.epsilonDecay = config.epsilonDecay ?? 0.995;
    this.minEpsilon = config.minEpsilon ?? 0.01;
    this.numActions = config.numActions ?? 5;

    // Action space: green durations (seconds) for each phase
    this.actions = [15, 20, 30, 40, 50];
    this.qTable = new Map();
    this.trainingHistory = [];
    this.episodeRewards = [];
    this.totalEpisodes = 0;
  }

  /**
   * Discretize continuous traffic state into discrete bins
   * @param {Object} state - {densities: number[], waitTimes: number[], queueLengths: number[]}
   * @returns {string} State key
   */
  encodeState(state) {
    const discretize = (val, thresholds) => {
      if (val <= thresholds[0]) return 0; // Low
      if (val <= thresholds[1]) return 1; // Medium
      return 2; // High
    };

    const densityBins = state.densities.map(d => discretize(d, [0.3, 0.7]));
    const waitBins = state.waitTimes.map(w => discretize(w, [20, 45]));
    const queueBins = state.queueLengths.map(q => discretize(q, [5, 15]));

    return `${densityBins.join('')}_${waitBins.join('')}_${queueBins.join('')}`;
  }

  /**
   * Get Q-value for a state-action pair
   */
  getQValue(stateKey, action) {
    const key = `${stateKey}_${action}`;
    return this.qTable.get(key) ?? 0;
  }

  /**
   * Set Q-value for a state-action pair
   */
  setQValue(stateKey, action, value) {
    const key = `${stateKey}_${action}`;
    this.qTable.set(key, value);
  }

  /**
   * Select action using epsilon-greedy policy
   */
  selectAction(state) {
    const stateKey = this.encodeState(state);

    if (Math.random() < this.epsilon) {
      // Exploration: random action
      return this.actions[Math.floor(Math.random() * this.numActions)];
    }

    // Exploitation: best known action
    let bestAction = this.actions[0];
    let bestQ = -Infinity;

    for (const action of this.actions) {
      const q = this.getQValue(stateKey, action);
      if (q > bestQ) {
        bestQ = q;
        bestAction = action;
      }
    }

    return bestAction;
  }

  /**
   * Calculate reward based on junction metrics
   * @param {Object} metrics - {avgWaitTime, throughput, avgQueueLength, maxQueueLength}
   * @returns {number} Reward
   */
  calculateReward(metrics) {
    const waitPenalty = -metrics.avgWaitTime * 0.5;
    const throughputBonus = metrics.throughput * 2.0;
    const queuePenalty = -metrics.avgQueueLength * 0.3;
    const maxQueuePenalty = metrics.maxQueueLength > 20 ? -10 : 0;
    const balancePenalty = -metrics.queueImbalance * 0.5;

    return waitPenalty + throughputBonus + queuePenalty + maxQueuePenalty + (balancePenalty || 0);
  }

  /**
   * Update Q-value using the Bellman equation
   */
  update(state, action, reward, nextState) {
    const stateKey = this.encodeState(state);
    const nextStateKey = this.encodeState(nextState);

    const currentQ = this.getQValue(stateKey, action);

    // Find max Q-value for next state
    let maxNextQ = -Infinity;
    for (const a of this.actions) {
      const q = this.getQValue(nextStateKey, a);
      if (q > maxNextQ) maxNextQ = q;
    }
    if (maxNextQ === -Infinity) maxNextQ = 0;

    // Bellman equation
    const newQ = currentQ + this.learningRate * (reward + this.discountFactor * maxNextQ - currentQ);
    this.setQValue(stateKey, action, newQ);

    return newQ;
  }

  /**
   * Decay exploration rate
   */
  decayEpsilon() {
    this.epsilon = Math.max(this.minEpsilon, this.epsilon * this.epsilonDecay);
  }

  /**
   * Train agent over multiple episodes using provided dataset
   * @param {Array} episodes - Array of episode data
   * @param {Function} onProgress - Callback with (episode, totalReward)
   * @returns {Object} Training statistics
   */
  train(episodes, onProgress = null) {
    const stats = { rewards: [], convergence: [], avgQ: [] };

    for (let ep = 0; ep < episodes.length; ep++) {
      let totalReward = 0;
      const episode = episodes[ep];

      for (let step = 0; step < episode.length - 1; step++) {
        const state = episode[step].state;
        const action = this.selectAction(state);
        const metrics = episode[step].metrics;
        const reward = this.calculateReward(metrics);
        const nextState = episode[step + 1].state;

        this.update(state, action, reward, nextState);
        totalReward += reward;
      }

      this.decayEpsilon();
      this.totalEpisodes++;
      stats.rewards.push(totalReward);

      // Track moving average for convergence
      const window = Math.min(10, stats.rewards.length);
      const recent = stats.rewards.slice(-window);
      stats.convergence.push(recent.reduce((a, b) => a + b, 0) / window);

      if (onProgress) onProgress(ep, totalReward);
    }

    this.trainingHistory.push(...stats.rewards);
    return stats;
  }

  /**
   * Get the optimal signal timing plan for a given state
   */
  getOptimalPlan(state) {
    const stateKey = this.encodeState(state);
    const plan = [];

    for (const action of this.actions) {
      plan.push({
        greenDuration: action,
        qValue: this.getQValue(stateKey, action),
      });
    }

    plan.sort((a, b) => b.qValue - a.qValue);
    return { recommended: plan[0], alternatives: plan.slice(1), epsilon: this.epsilon };
  }

  /**
   * Export agent state for persistence
   */
  export() {
    return {
      qTable: Object.fromEntries(this.qTable),
      epsilon: this.epsilon,
      totalEpisodes: this.totalEpisodes,
      trainingHistory: this.trainingHistory,
    };
  }

  /**
   * Import agent state
   */
  import(data) {
    this.qTable = new Map(Object.entries(data.qTable));
    this.epsilon = data.epsilon;
    this.totalEpisodes = data.totalEpisodes;
    this.trainingHistory = data.trainingHistory || [];
  }
}
