/**
 * Fuzzy Logic Inference System for Real-time Signal Adjustment
 * Uses Mamdani-style inference with centroid defuzzification.
 */
export class FuzzyLogicController {
  constructor(config = {}) {
    this.maxGreenExtension = config.maxGreenExtension ?? 25;
    this.minGreenTime = config.minGreenTime ?? 10;
    this.maxGreenTime = config.maxGreenTime ?? 120; // Increased capacity
    this.rules = this.buildRuleBase();
  }

  // ─── Membership Functions ──────────────────────────────────

  /** Triangular membership function */
  triangular(x, a, b, c) {
    if (x <= a || x >= c) return 0;
    if (x <= b) return (x - a) / (b - a);
    return (c - x) / (c - b);
  }

  /** Trapezoidal membership function */
  trapezoidal(x, a, b, c, d) {
    if (x <= a || x >= d) return 0;
    if (x >= b && x <= c) return 1;
    if (x < b) return (x - a) / (b - a);
    return (d - x) / (d - c);
  }

  // ─── Input Fuzzification ──────────────────────────────────

  /** Fuzzify vehicle density (0-1) */
  fuzzifyDensity(density) {
    return {
      low: this.trapezoidal(density, -0.1, 0, 0.2, 0.4),
      medium: this.triangular(density, 0.2, 0.5, 0.8),
      high: this.trapezoidal(density, 0.6, 0.8, 1.0, 1.1),
    };
  }

  /** Fuzzify average wait time (0-120 seconds) */
  fuzzifyWaitTime(waitTime) {
    return {
      short: this.trapezoidal(waitTime, -5, 0, 10, 25),
      medium: this.triangular(waitTime, 15, 35, 55),
      long: this.trapezoidal(waitTime, 45, 65, 120, 125),
    };
  }

  /** Fuzzify queue length (0-30 vehicles) */
  fuzzifyQueueLength(queueLength) {
    return {
      small: this.trapezoidal(queueLength, -1, 0, 3, 8),
      medium: this.triangular(queueLength, 5, 12, 20),
      large: this.trapezoidal(queueLength, 15, 22, 30, 35),
    };
  }

  // ─── Output Membership Functions ──────────────────────────

  /** Green extension output (0 - maxGreenExtension) */
  outputMembership(extension) {
    const max = this.maxGreenExtension;
    return {
      none: this.trapezoidal(extension, -1, 0, 0, max * 0.15),
      short: this.triangular(extension, max * 0.05, max * 0.25, max * 0.45),
      medium: this.triangular(extension, max * 0.3, max * 0.5, max * 0.7),
      long: this.triangular(extension, max * 0.55, max * 0.75, max * 0.95),
      veryLong: this.trapezoidal(extension, max * 0.8, max * 0.9, max, max + 1),
    };
  }

  // ─── Rule Base ─────────────────────────────────────────────

  buildRuleBase() {
    // Format: [density, waitTime, queueLength] → output
    return [
      // Low density rules
      { density: 'low', waitTime: 'short', queueLength: 'small', output: 'none' },
      { density: 'low', waitTime: 'short', queueLength: 'medium', output: 'short' },
      { density: 'low', waitTime: 'short', queueLength: 'large', output: 'medium' },
      { density: 'low', waitTime: 'medium', queueLength: 'small', output: 'none' },
      { density: 'low', waitTime: 'medium', queueLength: 'medium', output: 'short' },
      { density: 'low', waitTime: 'medium', queueLength: 'large', output: 'medium' },
      { density: 'low', waitTime: 'long', queueLength: 'small', output: 'short' },
      { density: 'low', waitTime: 'long', queueLength: 'medium', output: 'medium' },
      { density: 'low', waitTime: 'long', queueLength: 'large', output: 'long' },
      // Medium density rules
      { density: 'medium', waitTime: 'short', queueLength: 'small', output: 'short' },
      { density: 'medium', waitTime: 'short', queueLength: 'medium', output: 'medium' },
      { density: 'medium', waitTime: 'short', queueLength: 'large', output: 'long' },
      { density: 'medium', waitTime: 'medium', queueLength: 'small', output: 'medium' },
      { density: 'medium', waitTime: 'medium', queueLength: 'medium', output: 'medium' },
      { density: 'medium', waitTime: 'medium', queueLength: 'large', output: 'long' },
      { density: 'medium', waitTime: 'long', queueLength: 'small', output: 'medium' },
      { density: 'medium', waitTime: 'long', queueLength: 'medium', output: 'long' },
      { density: 'medium', waitTime: 'long', queueLength: 'large', output: 'veryLong' },
      // High density rules
      { density: 'high', waitTime: 'short', queueLength: 'small', output: 'medium' },
      { density: 'high', waitTime: 'short', queueLength: 'medium', output: 'long' },
      { density: 'high', waitTime: 'short', queueLength: 'large', output: 'veryLong' },
      { density: 'high', waitTime: 'medium', queueLength: 'small', output: 'long' },
      { density: 'high', waitTime: 'medium', queueLength: 'medium', output: 'long' },
      { density: 'high', waitTime: 'medium', queueLength: 'large', output: 'veryLong' },
      { density: 'high', waitTime: 'long', queueLength: 'small', output: 'long' },
      { density: 'high', waitTime: 'long', queueLength: 'medium', output: 'veryLong' },
      { density: 'high', waitTime: 'long', queueLength: 'large', output: 'veryLong' },
    ];
  }

  // ─── Inference Engine ─────────────────────────────────────

  /**
   * Evaluate all rules and compute firing strengths
   */
  evaluate(density, waitTime, queueLength) {
    const densityMF = this.fuzzifyDensity(density);
    const waitMF = this.fuzzifyWaitTime(waitTime);
    const queueMF = this.fuzzifyQueueLength(queueLength);

    const ruleOutputs = [];

    for (const rule of this.rules) {
      // AND operator (minimum) for firing strength
      const firingStrength = Math.min(
        densityMF[rule.density],
        waitMF[rule.waitTime],
        queueMF[rule.queueLength]
      );

      if (firingStrength > 0) {
        ruleOutputs.push({
          output: rule.output,
          strength: firingStrength,
          rule: `IF density=${rule.density} AND wait=${rule.waitTime} AND queue=${rule.queueLength} THEN ${rule.output}`,
        });
      }
    }

    return ruleOutputs;
  }

  /**
   * Centroid defuzzification
   */
  defuzzify(ruleOutputs) {
    if (ruleOutputs.length === 0) return 0;

    const steps = 100;
    const max = this.maxGreenExtension;
    const dx = max / steps;

    let numerator = 0;
    let denominator = 0;

    for (let i = 0; i <= steps; i++) {
      const x = i * dx;
      const membership = this.outputMembership(x);

      // Aggregate: take max across all fired rules
      let aggregated = 0;
      for (const ro of ruleOutputs) {
        const mf = membership[ro.output] ?? 0;
        aggregated = Math.max(aggregated, Math.min(ro.strength, mf));
      }

      numerator += x * aggregated;
      denominator += aggregated;
    }

    return denominator > 0 ? numerator / denominator : 0;
  }

  // ─── Public API ───────────────────────────────────────────

  /**
   * Get optimal green extension for a lane
   * @param {Object} laneState - {density, avgWaitTime, queueLength}
   * @returns {Object} {extension, rawOutputs, fuzzifiedInputs}
   */
  getGreenExtension(laneState) {
    const { density, avgWaitTime, queueLength } = laneState;

    const ruleOutputs = this.evaluate(density, avgWaitTime, queueLength);
    const extension = this.defuzzify(ruleOutputs);

    return {
      extension: Math.round(extension * 10) / 10,
      activeRules: ruleOutputs.length,
      firedRules: ruleOutputs.filter(r => r.strength > 0.1).map(r => r.rule),
      fuzzifiedInputs: {
        density: this.fuzzifyDensity(density),
        waitTime: this.fuzzifyWaitTime(avgWaitTime),
        queueLength: this.fuzzifyQueueLength(queueLength),
      },
    };
  }

  /**
   * Get recommended signal timing for all lanes of a junction
   * @param {Array<Object>} laneStates - Array of lane states
   * @returns {Object} Recommended timings
   */
  optimizeJunction(laneStates) {
    const results = laneStates.map((lane, i) => ({
      laneId: i,
      ...this.getGreenExtension(lane),
    }));

    // Calculate base green time proportional to demand
    const totalDensity = laneStates.reduce((s, l) => s + l.density, 0) || 1;
    const cycleTime = 480; // Total cycle time in seconds

    const timings = results.map((r, i) => {
      const proportion = laneStates[i].density / totalDensity;
      const baseGreen = Math.max(this.minGreenTime, proportion * cycleTime * 0.85);
      const adjustedGreen = Math.min(this.maxGreenTime, baseGreen + r.extension);

      return {
        laneId: i,
        baseGreen: Math.round(baseGreen),
        extension: r.extension,
        totalGreen: Math.round(adjustedGreen),
        activeRules: r.activeRules,
      };
    });

    return { timings, details: results };
  }
}
