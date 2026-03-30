/**
 * Real-Time Traffic Data Engine
 * Generates realistic traffic patterns based on actual system clock.
 * Models Indian mixed-traffic with time-of-day, day-of-week, and weather effects.
 */
import { VEHICLE_TYPES } from '../simulation/junction.js';

export class RealTimeDataEngine {
  constructor(config = {}) {
    this.updateInterval = config.updateInterval ?? 1000; // ms between updates
    this.junctionName = config.junctionName ?? 'MG Road Junction, Bangalore';
    this.intervalId = null;
    this.listeners = [];
    this.history = [];
    this.maxHistory = 500;
    this.isRunning = false;

    // Junction-specific base parameters (configurable)
    this.baseLaneRates = config.baseLaneRates ?? [10, 7, 12, 6]; // veh/min per lane
    this.peakMultipliers = config.peakMultipliers ?? {
      morningRush: 2.2,   // 7:30 - 10:00
      lunchHour:   1.4,   // 12:00 - 14:00
      eveningRush: 2.5,   // 17:00 - 20:00
      nightQuiet:  0.3,   // 22:00 - 05:00
      weekend:     0.7,   // Weekend modifier
    };

    // Weather simulation (auto-cycles for demo purposes)
    this.weatherConditions = ['clear', 'cloudy', 'light_rain', 'heavy_rain', 'fog'];
    this.currentWeather = 'clear';
    this.weatherModifiers = {
      clear:      1.0,
      cloudy:     0.95,
      light_rain: 0.80,
      heavy_rain: 0.55,
      fog:        0.65,
    };

    // Vehicle distribution shifts by time of day
    this.timeDistributions = {
      morning:  { car: 0.35, bike: 0.30, auto: 0.15, bus: 0.10, truck: 0.05, pedestrian: 0.05 },
      midday:   { car: 0.40, bike: 0.20, auto: 0.15, bus: 0.08, truck: 0.10, pedestrian: 0.07 },
      evening:  { car: 0.38, bike: 0.28, auto: 0.18, bus: 0.08, truck: 0.03, pedestrian: 0.05 },
      night:    { car: 0.55, bike: 0.10, auto: 0.15, bus: 0.05, truck: 0.12, pedestrian: 0.03 },
      weekend:  { car: 0.45, bike: 0.15, auto: 0.15, bus: 0.05, truck: 0.05, pedestrian: 0.15 },
    };

    // Incident simulation
    this.activeIncident = null;
    this.incidentProbability = 0.002; // ~1 per 500 ticks
  }

  // ─── Time-of-Day Analysis ─────────────────────────────────

  /**
   * Get current traffic multiplier based on real system time
   */
  getTimeMultiplier(now = new Date()) {
    const hour = now.getHours();
    const minute = now.getMinutes();
    const t = hour + minute / 60; // Fractional hour
    const isWeekend = now.getDay() === 0 || now.getDay() === 6;

    let multiplier = 1.0;

    // Morning rush: Gaussian peak around 8:30
    multiplier += this.peakMultipliers.morningRush *
      Math.exp(-Math.pow((t - 8.5) / 1.2, 2));

    // Lunch hour: smaller peak around 13:00
    multiplier += this.peakMultipliers.lunchHour *
      Math.exp(-Math.pow((t - 13) / 1.0, 2)) * 0.4;

    // Evening rush: Gaussian peak around 18:30
    multiplier += this.peakMultipliers.eveningRush *
      Math.exp(-Math.pow((t - 18.5) / 1.5, 2));

    // Night quiet: sigmoid drop after 22:00
    if (t >= 22 || t < 5) {
      multiplier *= this.peakMultipliers.nightQuiet;
    }

    // Weekend reduction
    if (isWeekend) {
      multiplier *= this.peakMultipliers.weekend;
    }

    return Math.max(0.1, multiplier);
  }

  /**
   * Get the current time period name
   */
  getTimePeriod(now = new Date()) {
    const h = now.getHours();
    const isWeekend = now.getDay() === 0 || now.getDay() === 6;
    if (isWeekend) return 'weekend';
    if (h >= 6 && h < 11) return 'morning';
    if (h >= 11 && h < 16) return 'midday';
    if (h >= 16 && h < 21) return 'evening';
    return 'night';
  }

  /**
   * Get vehicle distribution for current time
   */
  getCurrentDistribution(now = new Date()) {
    const period = this.getTimePeriod(now);
    return this.timeDistributions[period] || this.timeDistributions.midday;
  }

  // ─── Weather Simulation ───────────────────────────────────

  /**
   * Simulate weather changes (auto-cycles for demo)
   */
  updateWeather() {
    // Small chance weather changes each tick
    if (Math.random() < 0.005) {
      const idx = Math.floor(Math.random() * this.weatherConditions.length);
      this.currentWeather = this.weatherConditions[idx];
    }
  }

  getWeatherMultiplier() {
    return this.weatherModifiers[this.currentWeather] ?? 1.0;
  }

  getWeatherIcon() {
    const icons = {
      clear: '☀️', cloudy: '⛅', light_rain: '🌧️', heavy_rain: '⛈️', fog: '🌫️',
    };
    return icons[this.currentWeather] || '☀️';
  }

  // ─── Incident Simulation ──────────────────────────────────

  checkForIncident() {
    // Clear expired incidents
    if (this.activeIncident && Date.now() > this.activeIncident.endTime) {
      this.activeIncident = null;
    }

    // Random incident generation
    if (!this.activeIncident && Math.random() < this.incidentProbability) {
      const incidentTypes = [
        { type: 'accident', lane: Math.floor(Math.random() * 4), severity: 0.3, duration: 60000 },
        { type: 'breakdown', lane: Math.floor(Math.random() * 4), severity: 0.5, duration: 45000 },
        { type: 'road_work', lane: Math.floor(Math.random() * 4), severity: 0.6, duration: 120000 },
        { type: 'vip_movement', lane: Math.floor(Math.random() * 4), severity: 0.2, duration: 30000 },
      ];

      const incident = incidentTypes[Math.floor(Math.random() * incidentTypes.length)];
      this.activeIncident = {
        ...incident,
        startTime: Date.now(),
        endTime: Date.now() + incident.duration,
      };
    }

    return this.activeIncident;
  }

  // ─── Poisson Process ──────────────────────────────────────

  poissonRandom(rate) {
    const L = Math.exp(-rate);
    let k = 0, p = 1;
    do { k++; p *= Math.random(); } while (p > L);
    return k - 1;
  }

  weightedRandom(distribution) {
    const rand = Math.random();
    let cumulative = 0;
    for (const [type, prob] of Object.entries(distribution)) {
      cumulative += prob;
      if (rand <= cumulative) return type;
    }
    return 'car';
  }

  // ─── Data Generation ──────────────────────────────────────

  /**
   * Generate one real-time data point based on current system time
   */
  generateDataPoint() {
    const now = new Date();
    const timeMultiplier = this.getTimeMultiplier(now);
    const weatherMultiplier = this.getWeatherMultiplier();
    const distribution = this.getCurrentDistribution(now);
    const incident = this.checkForIncident();

    this.updateWeather();

    const lanes = this.baseLaneRates.map((baseRate, laneId) => {
      let effectiveRate = baseRate * timeMultiplier * weatherMultiplier;

      // Add lane-specific directional variation (e.g., commuter patterns)
      const h = now.getHours();
      if (laneId === 0 && h >= 7 && h < 10) effectiveRate *= 1.3;  // North inbound morning
      if (laneId === 1 && h >= 17 && h < 20) effectiveRate *= 1.3; // South outbound evening
      if (laneId === 2 && h >= 7 && h < 10) effectiveRate *= 1.2;  // East inbound morning
      if (laneId === 3 && h >= 17 && h < 20) effectiveRate *= 1.2; // West outbound evening

      // Incident impact
      if (incident && incident.lane === laneId) {
        effectiveRate *= incident.severity;
      }

      // Generate vehicle count using Poisson distribution
      const count = this.poissonRandom(effectiveRate / 60); // Convert to per-second
      const vehicleType = this.weightedRandom(distribution);

      return {
        laneId,
        count,
        vehicleType,
        effectiveRate: Math.round(effectiveRate * 10) / 10,
      };
    });

    const dataPoint = {
      timestamp: now.toISOString(),
      displayTime: now.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
      date: now.toLocaleDateString('en-IN'),
      dayOfWeek: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][now.getDay()],
      timePeriod: this.getTimePeriod(now),
      timeMultiplier: Math.round(timeMultiplier * 100) / 100,
      weather: {
        condition: this.currentWeather,
        icon: this.getWeatherIcon(),
        multiplier: this.getWeatherMultiplier(),
      },
      incident: incident ? {
        type: incident.type,
        lane: incident.lane,
        remainingMs: incident.endTime - Date.now(),
      } : null,
      lanes,
      totalVehicles: lanes.reduce((s, l) => s + l.count, 0),
    };

    // Store in history
    this.history.push(dataPoint);
    if (this.history.length > this.maxHistory) this.history.shift();

    return dataPoint;
  }

  // ─── Control ──────────────────────────────────────────────

  /**
   * Start generating real-time data
   * @param {Function} callback - Called with each new data point
   */
  start(callback) {
    if (this.isRunning) return;
    this.isRunning = true;

    this.intervalId = setInterval(() => {
      const dataPoint = this.generateDataPoint();
      if (callback) callback(dataPoint);
      this.listeners.forEach(fn => fn(dataPoint));
    }, this.updateInterval);
  }

  stop() {
    this.isRunning = false;
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
    }
  }

  /** Add a listener for data updates */
  onData(fn) {
    this.listeners.push(fn);
  }

  /** Get historical data */
  getHistory() {
    return [...this.history];
  }

  /** Get current status */
  getStatus() {
    const now = new Date();
    return {
      isRunning: this.isRunning,
      currentTime: now.toLocaleTimeString('en-IN'),
      timePeriod: this.getTimePeriod(now),
      timeMultiplier: this.getTimeMultiplier(now).toFixed(2),
      weather: this.currentWeather,
      weatherIcon: this.getWeatherIcon(),
      incident: this.activeIncident,
      historyLength: this.history.length,
      junctionName: this.junctionName,
    };
  }

  /** Convert history to training data for the predictor */
  getTrainingData() {
    return this.history.map(dp => ({
      timestamp: dp.timestamp,
      lanes: dp.lanes.map(l => ({ count: l.count, vehicleType: l.vehicleType })),
    }));
  }
}
