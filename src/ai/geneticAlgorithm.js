/**
 * Genetic Algorithm for Global Signal Phase Plan Optimization
 * Evolves optimal green durations for multi-phase traffic signals.
 */
export class GeneticAlgorithm {
  constructor(config = {}) {
    this.populationSize = config.populationSize ?? 50;
    this.generations = config.generations ?? 100;
    this.crossoverRate = config.crossoverRate ?? 0.8;
    this.mutationRate = config.mutationRate ?? 0.15;
    this.elitismCount = config.elitismCount ?? 2;
    this.tournamentSize = config.tournamentSize ?? 5;
    this.numPhases = config.numPhases ?? 4;
    this.minGreen = config.minGreen ?? 10;
    this.maxGreen = config.maxGreen ?? 120; // Increased capacity
    this.cycleTime = config.cycleTime ?? 480; // Increased capacity

    this.population = [];
    this.bestSolution = null;
    this.bestFitness = -Infinity;
    this.generationHistory = [];
  }

  // ─── Chromosome Operations ────────────────────────────────

  /**
   * Create a random chromosome (array of green durations)
   * Ensures total does not exceed cycle time
   */
  createRandomChromosome() {
    const genes = [];
    let remaining = this.cycleTime - this.numPhases * 3; // Subtract amber times

    for (let i = 0; i < this.numPhases; i++) {
      const maxAlloc = Math.min(this.maxGreen, remaining - (this.numPhases - i - 1) * this.minGreen);
      const minAlloc = Math.max(this.minGreen, 5);
      const duration = minAlloc + Math.random() * (maxAlloc - minAlloc);
      genes.push(Math.round(duration));
      remaining -= genes[i];
    }

    return { genes, fitness: 0 };
  }

  /**
   * Initialize population
   */
  initializePopulation() {
    this.population = [];
    for (let i = 0; i < this.populationSize; i++) {
      this.population.push(this.createRandomChromosome());
    }
  }

  // ─── Fitness Function ─────────────────────────────────────

  /**
   * Evaluate fitness of a chromosome using traffic parameters
   * @param {Object} chromosome
   * @param {Object} trafficData - {arrivalRates: number[], saturationFlows: number[], currentQueues: number[]}
   * @returns {number} Fitness value
   */
  evaluateFitness(chromosome, trafficData) {
    const { arrivalRates, saturationFlows, currentQueues } = trafficData;
    let totalDelay = 0;
    let totalThroughput = 0;
    const totalCycle = chromosome.genes.reduce((a, b) => a + b, 0) + this.numPhases * 3;

    for (let i = 0; i < this.numPhases; i++) {
      const greenTime = chromosome.genes[i];
      const arrivalRate = arrivalRates[i] || 0.5;
      const satFlow = saturationFlows[i] || 1800;
      const queue = currentQueues[i] || 0;

      // Webster's delay model (simplified)
      const effectiveGreen = greenTime - 2; // startup lost time
      const capacity = (effectiveGreen / totalCycle) * satFlow;
      const degreeOfSaturation = Math.min(arrivalRate * 3600 / Math.max(capacity, 1), 1.5);

      // Uniform delay
      const uniformDelay = (0.5 * totalCycle * Math.pow(1 - effectiveGreen / totalCycle, 2)) /
        Math.max(1 - Math.min(degreeOfSaturation, 1) * (effectiveGreen / totalCycle), 0.05);

      // Random delay 
      const randomDelay = 900 * (totalCycle / 3600) * (
        (degreeOfSaturation - 1) + Math.sqrt(Math.pow(degreeOfSaturation - 1, 2) + 8 * degreeOfSaturation / (capacity || 1))
      );

      // Queue clearance time penalty
      const clearanceTime = queue / (satFlow / 3600);
      const clearancePenalty = Math.max(0, clearanceTime - greenTime) * 2;

      totalDelay += (uniformDelay + Math.max(0, randomDelay) + clearancePenalty) * arrivalRate;
      totalThroughput += Math.min(arrivalRate, capacity / 3600);
    }

    // Balance penalty: penalize unbalanced green allocations compared to demand
    let balancePenalty = 0;
    const totalArrival = arrivalRates.reduce((a, b) => a + b, 0) || 1;
    const totalGreen = chromosome.genes.reduce((a, b) => a + b, 0) || 1;
    for (let i = 0; i < this.numPhases; i++) {
      const demandProportion = arrivalRates[i] / totalArrival;
      const greenProportion = chromosome.genes[i] / totalGreen;
      balancePenalty += Math.abs(demandProportion - greenProportion);
    }

    // Fitness: higher is better (inverse of total delay, bonus for throughput)
    const fitness = -totalDelay + totalThroughput * 100 - balancePenalty * 50;
    chromosome.fitness = fitness;
    return fitness;
  }

  // ─── Selection ─────────────────────────────────────────────

  /** Tournament selection */
  tournamentSelect() {
    let best = null;
    for (let i = 0; i < this.tournamentSize; i++) {
      const idx = Math.floor(Math.random() * this.population.length);
      const candidate = this.population[idx];
      if (!best || candidate.fitness > best.fitness) {
        best = candidate;
      }
    }
    return best;
  }

  // ─── Crossover ─────────────────────────────────────────────

  /** Single-point crossover */
  crossover(parent1, parent2) {
    if (Math.random() > this.crossoverRate) {
      return [
        { genes: [...parent1.genes], fitness: 0 },
        { genes: [...parent2.genes], fitness: 0 },
      ];
    }

    const point = 1 + Math.floor(Math.random() * (this.numPhases - 1));
    const child1Genes = [...parent1.genes.slice(0, point), ...parent2.genes.slice(point)];
    const child2Genes = [...parent2.genes.slice(0, point), ...parent1.genes.slice(point)];

    return [
      { genes: child1Genes, fitness: 0 },
      { genes: child2Genes, fitness: 0 },
    ];
  }

  // ─── Mutation ──────────────────────────────────────────────

  /** Gaussian mutation with boundary repair */
  mutate(chromosome) {
    const mutated = { genes: [...chromosome.genes], fitness: 0 };
    for (let i = 0; i < this.numPhases; i++) {
      if (Math.random() < this.mutationRate) {
        const delta = (Math.random() - 0.5) * 10;
        mutated.genes[i] = Math.round(
          Math.max(this.minGreen, Math.min(this.maxGreen, mutated.genes[i] + delta))
        );
      }
    }
    return mutated;
  }

  // ─── Evolution ─────────────────────────────────────────────

  /**
   * Run the genetic algorithm
   * @param {Object} trafficData - Traffic parameters for fitness evaluation
   * @param {Function} onProgress - Callback: (gen, bestFitness, bestChromosome)
   * @returns {Object} Best solution and evolution history
   */
  evolve(trafficData, onProgress = null) {
    this.initializePopulation();
    this.generationHistory = [];

    for (let gen = 0; gen < this.generations; gen++) {
      // Evaluate fitness
      for (const chromo of this.population) {
        this.evaluateFitness(chromo, trafficData);
      }

      // Sort by fitness (descending)
      this.population.sort((a, b) => b.fitness - a.fitness);

      // Track best
      if (this.population[0].fitness > this.bestFitness) {
        this.bestFitness = this.population[0].fitness;
        this.bestSolution = { genes: [...this.population[0].genes], fitness: this.bestFitness };
      }

      // Record generation stats
      const avgFitness = this.population.reduce((s, c) => s + c.fitness, 0) / this.populationSize;
      this.generationHistory.push({
        generation: gen,
        bestFitness: this.population[0].fitness,
        avgFitness,
        worstFitness: this.population[this.population.length - 1].fitness,
        bestGenes: [...this.population[0].genes],
      });

      if (onProgress) onProgress(gen, this.population[0].fitness, this.population[0]);

      // Create next generation
      const nextGen = [];

      // Elitism: carry forward best individuals
      for (let i = 0; i < this.elitismCount; i++) {
        nextGen.push({ genes: [...this.population[i].genes], fitness: 0 });
      }

      // Fill rest with crossover and mutation
      while (nextGen.length < this.populationSize) {
        const parent1 = this.tournamentSelect();
        const parent2 = this.tournamentSelect();
        const [child1, child2] = this.crossover(parent1, parent2);

        nextGen.push(this.mutate(child1));
        if (nextGen.length < this.populationSize) {
          nextGen.push(this.mutate(child2));
        }
      }

      this.population = nextGen;
    }

    // Final evaluation
    for (const chromo of this.population) {
      this.evaluateFitness(chromo, trafficData);
    }
    this.population.sort((a, b) => b.fitness - a.fitness);

    return {
      bestSolution: this.bestSolution,
      history: this.generationHistory,
      finalPopulation: this.population.slice(0, 5).map(c => ({ genes: [...c.genes], fitness: c.fitness })),
    };
  }

  /**
   * Get a summary of the optimization results
   */
  getSummary() {
    if (!this.bestSolution) return null;

    return {
      optimalTimings: this.bestSolution.genes.map((g, i) => ({
        phase: i + 1,
        greenDuration: g,
      })),
      totalCycleTime: this.bestSolution.genes.reduce((a, b) => a + b, 0) + this.numPhases * 3,
      fitness: this.bestSolution.fitness,
      generationsRun: this.generationHistory.length,
      convergenceReached: this.checkConvergence(),
    };
  }

  /**
   * Check if GA has converged
   */
  checkConvergence() {
    if (this.generationHistory.length < 20) return false;
    const recent = this.generationHistory.slice(-20);
    const maxDiff = Math.max(...recent.map(g => g.bestFitness)) - Math.min(...recent.map(g => g.bestFitness));
    return maxDiff < 1;
  }
}
