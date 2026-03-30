/**
 * Junction Model - Represents a 4-way traffic junction with mixed vehicle types
 */

export const VEHICLE_TYPES = {
  car:       { name: 'Car',           pcu: 1.0,  color: '#4FC3F7', speed: 40, length: 4.5 },
  bike:      { name: 'Bike',          pcu: 0.5,  color: '#81C784', speed: 30, length: 2.0 },
  truck:     { name: 'Truck',         pcu: 2.5,  color: '#FF8A65', speed: 25, length: 10.0 },
  bus:       { name: 'Bus',           pcu: 2.0,  color: '#FFD54F', speed: 20, length: 12.0 },
  auto:      { name: 'Auto-Rickshaw', pcu: 0.75, color: '#CE93D8', speed: 25, length: 3.0 },
  pedestrian:{ name: 'Pedestrian',    pcu: 0.2,  color: '#FFAB91', speed: 5,  length: 0.5 },
};

export const SIGNAL_STATES = { RED: 'red', YELLOW: 'yellow', GREEN: 'green' };

export const DIRECTIONS = ['north', 'south', 'east', 'west'];

export class Lane {
  constructor(id, direction) {
    this.id = id;
    this.direction = direction;
    this.queue = [];
    this.passedVehicles = [];
    this.totalWaitTime = 0;
    this.vehiclesPassed = 0;
    this.signal = SIGNAL_STATES.RED;
    this.greenDuration = 30;
    this.yellowDuration = 3;
    this.saturationFlow = 7200; // vehicles/hour (high-capacity, multiple lanes)
  }

  get queueLength() { return this.queue.length; }

  get pcuCount() {
    return this.queue.reduce((sum, v) => sum + VEHICLE_TYPES[v.type].pcu, 0);
  }

  get density() {
    return Math.min(1, this.pcuCount / 25); // Normalize to 0-1
  }

  get avgWaitTime() {
    if (this.queue.length === 0) return 0;
    return this.queue.reduce((sum, v) => sum + v.waitTime, 0) / this.queue.length;
  }

  addVehicle(vehicle) {
    this.queue.push({ ...vehicle, waitTime: 0, arrivalTime: Date.now() });
  }

  tick(dt) {
    // Increment wait time for all queued vehicles
    for (const v of this.queue) {
      v.waitTime += dt;
    }

    // If green, release vehicles based on saturation flow
    if (this.signal === SIGNAL_STATES.GREEN && this.queue.length > 0) {
      const releaseRate = this.saturationFlow / 3600 * dt;
      const toRelease = Math.floor(releaseRate) + (Math.random() < (releaseRate % 1) ? 1 : 0);

      for (let i = 0; i < Math.min(toRelease, this.queue.length); i++) {
        const vehicle = this.queue.shift();
        this.totalWaitTime += vehicle.waitTime;
        this.vehiclesPassed++;
        this.passedVehicles.push(vehicle);
      }
    }
  }

  getState() {
    return {
      density: this.density,
      avgWaitTime: this.avgWaitTime,
      queueLength: this.queueLength,
      pcuCount: this.pcuCount,
      signal: this.signal,
      vehiclesPassed: this.vehiclesPassed,
    };
  }

  reset() {
    this.queue = [];
    this.passedVehicles = [];
    this.totalWaitTime = 0;
    this.vehiclesPassed = 0;
    this.signal = SIGNAL_STATES.RED;
  }
}

export class Junction {
  constructor(config = {}) {
    this.numLanes = config.numLanes ?? 4;
    this.numPhases = config.numPhases ?? 4;
    this.cycleTime = config.cycleTime ?? 120;
    this.minGreen = config.minGreen ?? 5; // Keep reduced for quick gap-out
    this.maxGreen = config.maxGreen ?? 120; // Increased to 120s for massive peak hour queues
    this.yellowTime = 3;

    this.lanes = DIRECTIONS.map((dir, i) => new Lane(i, dir));
    this.currentPhase = 0;
    this.phaseTimer = 0;
    this.phaseState = 'green'; // 'green' | 'yellow' | 'red-clearance'
    this.totalTime = 0;

    // Default fixed timing
    this.phasePlan = config.phasePlan ?? [30, 30, 30, 30];

    this.metrics = {
      throughputHistory: [],
      waitTimeHistory: [],
      queueHistory: [],
      phaseHistory: [],
    };
  }

  /** Get the current phase green durations */
  get currentPlan() { return this.phasePlan; }

  /** Set new signal timing plan from AI */
  setPhasePlan(plan) {
    this.phasePlan = plan.map(v => Math.max(this.minGreen, Math.min(this.maxGreen, v)));
  }

  /** Update signal states based on current phase */
  updateSignals() {
    for (let i = 0; i < this.lanes.length; i++) {
        if (i === this.currentPhase) {
            this.lanes[i].signal = this.phaseState === 'yellow'
            ? SIGNAL_STATES.YELLOW
            : this.phaseState === 'green'
                ? SIGNAL_STATES.GREEN
                : SIGNAL_STATES.RED;
        } else {
            this.lanes[i].signal = SIGNAL_STATES.RED;
        }
    }
  }

  /** Dynamically select the next phase based on traffic demand */
  getNextPhase() {
    let bestPhase = (this.currentPhase + 1) % this.numPhases; // Default to next sequential
    let maxScore = -1;

    for (let i = 0; i < this.numPhases; i++) {
      if (i === this.currentPhase) continue;

      const lane = this.lanes[i];
      // Score prioritizes large queues, but adds wait time to prevent starving small queues
      const score = (lane.queueLength * 2) + (lane.queueLength > 0 ? lane.avgWaitTime : 0);

      if (score > maxScore) {
        maxScore = score;
        bestPhase = i;
      }
    }

    // If no one is waiting everywhere, fallback to normal sequential pattern
    if (maxScore === 0) {
      return (this.currentPhase + 1) % this.numPhases;
    }

    return bestPhase;
  }

  /** Advance simulation by one tick */
  tick(dt = 1) {
    this.totalTime += dt;
    this.phaseTimer += dt;

    const currentGreen = this.phasePlan[this.currentPhase];

    // Actuation (Phase Skipping / Gap-out): If active phase is empty and others are waiting, terminate green early
    if (this.phaseState === 'green' && this.phaseTimer >= this.minGreen) {
        const activeQueue = this.lanes[this.currentPhase].queueLength;
        const waitingQueue = this.lanes.reduce((sum, l, i) => i !== this.currentPhase ? sum + l.queueLength : sum, 0);

        if (activeQueue === 0 && waitingQueue > 0) {
            // Gap out! Skip the rest of the green time
            this.phaseTimer = currentGreen;
        }
    }

    // Phase transitions
    if (this.phaseState === 'green' && this.phaseTimer >= currentGreen) {
      this.phaseState = 'yellow';
      this.phaseTimer = 0;
    } else if (this.phaseState === 'yellow' && this.phaseTimer >= this.yellowTime) {
      this.phaseState = 'red-clearance';
      this.phaseTimer = 0;
    } else if (this.phaseState === 'red-clearance' && this.phaseTimer >= 1) {
      this.currentPhase = this.getNextPhase();
      this.phaseState = 'green';
      this.phaseTimer = 0;
    }

    this.updateSignals();

    // Tick all lanes
    for (const lane of this.lanes) {
      lane.tick(dt);
    }

    // Record metrics every 5 seconds
    if (Math.floor(this.totalTime) % 5 === 0) {
      this.recordMetrics();
    }
  }

  recordMetrics() {
    const throughput = this.lanes.reduce((s, l) => s + l.vehiclesPassed, 0);
    const avgWait = this.lanes.reduce((s, l) => s + l.avgWaitTime, 0) / this.lanes.length;
    const totalQueue = this.lanes.reduce((s, l) => s + l.queueLength, 0);

    this.metrics.throughputHistory.push({ time: this.totalTime, value: throughput });
    this.metrics.waitTimeHistory.push({ time: this.totalTime, value: avgWait });
    this.metrics.queueHistory.push({ time: this.totalTime, value: totalQueue });
    this.metrics.phaseHistory.push({ time: this.totalTime, phase: this.currentPhase, plan: [...this.phasePlan] });
  }

  /** Get current junction state summary */
  getState() {
    return {
      lanes: this.lanes.map(l => l.getState()),
      currentPhase: this.currentPhase,
      phaseState: this.phaseState,
      phaseTimer: this.phaseTimer,
      phasePlan: [...this.phasePlan],
      totalTime: this.totalTime,
      totalThroughput: this.lanes.reduce((s, l) => s + l.vehiclesPassed, 0),
      avgWaitTime: this.lanes.reduce((s, l) => s + l.avgWaitTime, 0) / this.lanes.length,
      totalQueue: this.lanes.reduce((s, l) => s + l.queueLength, 0),
      queueImbalance: this.getQueueImbalance(),
    };
  }

  getQueueImbalance() {
    const queues = this.lanes.map(l => l.queueLength);
    const avg = queues.reduce((a, b) => a + b, 0) / queues.length;
    return queues.reduce((s, q) => s + Math.abs(q - avg), 0) / queues.length;
  }

  /** Reset junction to initial state */
  reset() {
    this.lanes.forEach(l => l.reset());
    this.currentPhase = 0;
    this.phaseTimer = 0;
    this.phaseState = 'green';
    this.totalTime = 0;
    this.phasePlan = [30, 30, 30, 30];
    this.metrics = { throughputHistory: [], waitTimeHistory: [], queueHistory: [], phaseHistory: [] };
  }
}
