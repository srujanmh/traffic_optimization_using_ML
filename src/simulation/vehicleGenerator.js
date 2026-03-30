/**
 * Vehicle Generator - Poisson-based arrival model for mixed traffic
 */
import { VEHICLE_TYPES } from './junction.js';

export class VehicleGenerator {
  constructor(config = {}) {
    // Arrival rates per lane (vehicles/minute)
    this.arrivalRates = config.arrivalRates ?? [8, 6, 10, 5];

    // Vehicle type distribution (probabilities must sum to 1)
    this.vehicleDistribution = config.vehicleDistribution ?? {
      car: 0.40,
      bike: 0.25,
      auto: 0.15,
      bus: 0.08,
      truck: 0.07,
      pedestrian: 0.05,
    };

    this.useDataset = false;
    this.datasetQueue = [];
    this.datasetIndex = 0;
    this.timeScale = config.timeScale ?? 1;
  }

  /**
   * Generate Poisson-distributed arrival count
   * @param {number} rate - Average arrivals per interval
   * @returns {number} Number of arrivals
   */
  poissonRandom(rate) {
    const L = Math.exp(-rate);
    let k = 0;
    let p = 1;
    do {
      k++;
      p *= Math.random();
    } while (p > L);
    return k - 1;
  }

  /**
   * Select random vehicle type based on distribution
   */
  randomVehicleType() {
    const rand = Math.random();
    let cumulative = 0;
    for (const [type, prob] of Object.entries(this.vehicleDistribution)) {
      cumulative += prob;
      if (rand <= cumulative) return type;
    }
    return 'car';
  }

  /**
   * Generate vehicles for one time step
   * @param {number} dt - Time step in seconds
   * @returns {Array<{laneId, type, count}>} Generated vehicles per lane
   */
  generate(dt = 1) {
    if (this.useDataset) {
      return this.generateFromDataset();
    }

    const arrivals = [];
    for (let lane = 0; lane < this.arrivalRates.length; lane++) {
      const rate = (this.arrivalRates[lane] / 60) * dt * this.timeScale;
      const count = this.poissonRandom(rate);

      for (let i = 0; i < count; i++) {
        const type = this.randomVehicleType();
        arrivals.push({
          laneId: lane,
          type,
          typeInfo: VEHICLE_TYPES[type],
          id: `v_${Date.now()}_${Math.random().toString(36).substr(2, 6)}`,
        });
      }
    }

    return arrivals;
  }

  /**
   * Generate from loaded dataset
   */
  generateFromDataset() {
    if (this.datasetIndex >= this.datasetQueue.length) {
      this.datasetIndex = 0; // Loop dataset
    }

    const step = this.datasetQueue[this.datasetIndex];
    this.datasetIndex++;
    return step || [];
  }

  /**
   * Load dataset for playback
   * @param {Array} data - Parsed dataset entries
   */
  loadDataset(data) {
    this.datasetQueue = data.map(entry => {
      const arrivals = [];
      if (entry.lanes) {
        entry.lanes.forEach((lane, laneId) => {
          for (let i = 0; i < (lane.count || 0); i++) {
            arrivals.push({
              laneId,
              type: lane.vehicleType || this.randomVehicleType(),
              typeInfo: VEHICLE_TYPES[lane.vehicleType || 'car'],
              id: `ds_${Math.random().toString(36).substr(2, 6)}`,
            });
          }
        });
      } else if (entry.lane_id !== undefined) {
        for (let i = 0; i < (entry.count || 1); i++) {
          const type = entry.vehicle_type || 'car';
          arrivals.push({
            laneId: entry.lane_id,
            type,
            typeInfo: VEHICLE_TYPES[type] || VEHICLE_TYPES.car,
            id: `ds_${Math.random().toString(36).substr(2, 6)}`,
          });
        }
      }
      return arrivals;
    });

    this.useDataset = true;
    this.datasetIndex = 0;
  }

  /** Set arrival rates */
  setArrivalRates(rates) {
    this.arrivalRates = rates;
  }

  /** Set vehicle type distribution */
  setDistribution(dist) {
    this.vehicleDistribution = dist;
  }

  /** Switch back to random generation */
  disableDataset() {
    this.useDataset = false;
  }
}
