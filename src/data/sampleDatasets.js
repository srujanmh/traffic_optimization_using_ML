/**
 * Sample Datasets - Built-in realistic Indian mixed traffic patterns
 */

export const SAMPLE_DATASETS = {
  peakHour: {
    name: 'Peak Hour Traffic (Morning Rush)',
    description: 'High-density mixed traffic from 8:00-9:00 AM at a major junction',
    data: generatePeakHourData(),
  },
  offPeak: {
    name: 'Off-Peak Traffic (Afternoon)',
    description: 'Moderate traffic from 2:00-3:00 PM with balanced flow',
    data: generateOffPeakData(),
  },
  weekend: {
    name: 'Weekend Traffic (Saturday)',
    description: 'Variable weekend traffic with different patterns',
    data: generateWeekendData(),
  },
};

function generatePeakHourData() {
  const data = [];
  const types = ['car', 'bike', 'auto', 'bus', 'truck', 'pedestrian'];
  const probs = [0.35, 0.30, 0.15, 0.08, 0.07, 0.05];

  for (let t = 0; t < 60; t++) {
    const hour = 8;
    const minute = t;
    const timestamp = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    // Peak multiplier (peaks around 8:30)
    const peakFactor = 1 + 0.8 * Math.exp(-Math.pow((t - 30) / 15, 2));

    const lanes = [];
    const baseCounts = [12, 8, 14, 6]; // Different base rates per lane

    for (let lane = 0; lane < 4; lane++) {
      const baseCount = Math.round(baseCounts[lane] * peakFactor);
      const typeIdx = Math.floor(Math.random() * types.length);
      const vehicleType = weightedRandom(types, probs);

      lanes.push({
        count: baseCount + Math.floor(Math.random() * 5) - 2,
        vehicleType,
      });
    }

    data.push({ timestamp, lanes });
  }

  return data;
}

function generateOffPeakData() {
  const data = [];
  const types = ['car', 'bike', 'auto', 'bus', 'truck', 'pedestrian'];
  const probs = [0.40, 0.25, 0.15, 0.05, 0.08, 0.07];

  for (let t = 0; t < 60; t++) {
    const hour = 14;
    const minute = t;
    const timestamp = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    const lanes = [];
    const baseCounts = [5, 4, 6, 3];

    for (let lane = 0; lane < 4; lane++) {
      const noise = Math.floor(Math.random() * 3) - 1;
      lanes.push({
        count: Math.max(0, baseCounts[lane] + noise),
        vehicleType: weightedRandom(types, probs),
      });
    }

    data.push({ timestamp, lanes });
  }

  return data;
}

function generateWeekendData() {
  const data = [];
  const types = ['car', 'bike', 'auto', 'bus', 'truck', 'pedestrian'];
  const probs = [0.45, 0.20, 0.15, 0.05, 0.05, 0.10];

  for (let t = 0; t < 60; t++) {
    const hour = 10;
    const minute = t;
    const timestamp = `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;

    // Weekend has two small peaks
    const factor = 1 + 0.3 * Math.sin(t / 60 * Math.PI * 3);

    const lanes = [];
    const baseCounts = [7, 6, 8, 5];

    for (let lane = 0; lane < 4; lane++) {
      const count = Math.round(baseCounts[lane] * factor) + Math.floor(Math.random() * 3) - 1;
      lanes.push({
        count: Math.max(0, count),
        vehicleType: weightedRandom(types, probs),
      });
    }

    data.push({ timestamp, lanes });
  }

  return data;
}

function weightedRandom(items, weights) {
  const rand = Math.random();
  let cumulative = 0;
  for (let i = 0; i < items.length; i++) {
    cumulative += weights[i];
    if (rand <= cumulative) return items[i];
  }
  return items[items.length - 1];
}
