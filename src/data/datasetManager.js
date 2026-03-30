/**
 * Dataset Manager - Parse, validate, and manage traffic datasets
 * Supports CSV and JSON formats
 */

export class DatasetManager {
  constructor() {
    this.currentDataset = null;
    this.datasetName = '';
    this.validationErrors = [];
    this.stats = null;
  }

  /**
   * Parse CSV string into structured data
   * Expected columns: timestamp, lane_id, vehicle_type, count
   */
  parseCSV(csvString) {
    const lines = csvString.trim().split('\n');
    if (lines.length < 2) throw new Error('CSV must have at least a header and one data row');

    const headers = lines[0].split(',').map(h => h.trim().toLowerCase().replace(/\s+/g, '_'));
    const requiredHeaders = ['lane_id', 'vehicle_type', 'count'];

    // Validate headers
    const missing = requiredHeaders.filter(h => !headers.includes(h));
    if (missing.length > 0) {
      throw new Error(`Missing required columns: ${missing.join(', ')}. Required: timestamp (optional), lane_id, vehicle_type, count`);
    }

    const data = [];
    this.validationErrors = [];

    for (let i = 1; i < lines.length; i++) {
      const line = lines[i].trim();
      if (!line) continue;

      const values = line.split(',').map(v => v.trim());
      const row = {};

      headers.forEach((h, idx) => {
        row[h] = values[idx] || '';
      });

      // Validate row
      const errors = this.validateRow(row, i);
      if (errors.length > 0) {
        this.validationErrors.push(...errors);
        continue;
      }

      data.push({
        timestamp: row.timestamp || `T${i}`,
        lane_id: parseInt(row.lane_id),
        vehicle_type: row.vehicle_type.toLowerCase(),
        count: parseInt(row.count),
        raw: row,
      });
    }

    return data;
  }

  /**
   * Parse JSON data
   */
  parseJSON(jsonString) {
    let data;
    try {
      data = JSON.parse(jsonString);
    } catch (e) {
      throw new Error('Invalid JSON format');
    }

    if (!Array.isArray(data)) {
      if (data.data && Array.isArray(data.data)) {
        data = data.data;
      } else {
        throw new Error('JSON must be an array of records or {data: [...]}');
      }
    }

    this.validationErrors = [];
    const parsed = [];

    for (let i = 0; i < data.length; i++) {
      const row = data[i];

      // Handle both flat and nested formats
      if (row.lanes && Array.isArray(row.lanes)) {
        // Nested format: {timestamp, lanes: [{vehicle_type, count}, ...]}
        parsed.push({
          timestamp: row.timestamp || `T${i}`,
          lanes: row.lanes.map((l, idx) => ({
            lane_id: idx,
            vehicle_type: l.vehicle_type || l.vehicleType || 'car',
            count: parseInt(l.count) || 0,
          })),
        });
      } else {
        // Flat format: {timestamp, lane_id, vehicle_type, count}
        const errors = this.validateRow(row, i);
        if (errors.length > 0) {
          this.validationErrors.push(...errors);
          continue;
        }

        parsed.push({
          timestamp: row.timestamp || `T${i}`,
          lane_id: parseInt(row.lane_id),
          vehicle_type: (row.vehicle_type || row.vehicleType || 'car').toLowerCase(),
          count: parseInt(row.count) || 0,
        });
      }
    }

    return parsed;
  }

  /**
   * Validate a single data row
   */
  validateRow(row, lineNum) {
    const errors = [];
    const validTypes = ['car', 'bike', 'truck', 'bus', 'auto', 'pedestrian'];

    if (row.lane_id === undefined || isNaN(parseInt(row.lane_id))) {
      errors.push({ line: lineNum, field: 'lane_id', message: 'Invalid or missing lane_id' });
    } else if (parseInt(row.lane_id) < 0 || parseInt(row.lane_id) > 3) {
      errors.push({ line: lineNum, field: 'lane_id', message: 'lane_id must be 0-3' });
    }

    if (row.vehicle_type && !validTypes.includes(row.vehicle_type.toLowerCase())) {
      errors.push({ line: lineNum, field: 'vehicle_type', message: `Invalid vehicle type: ${row.vehicle_type}. Valid: ${validTypes.join(', ')}` });
    }

    if (row.count !== undefined && (isNaN(parseInt(row.count)) || parseInt(row.count) < 0)) {
      errors.push({ line: lineNum, field: 'count', message: 'count must be a non-negative integer' });
    }

    return errors;
  }

  /**
   * Load file (auto-detect format)
   * @param {string} content - File content
   * @param {string} filename - Original filename
   * @returns {Object} Parsed data and stats
   */
  loadFile(content, filename) {
    this.datasetName = filename;
    let data;

    if (filename.endsWith('.json')) {
      data = this.parseJSON(content);
    } else {
      data = this.parseCSV(content);
    }

    this.currentDataset = data;
    this.stats = this.computeStats(data);

    return {
      data,
      stats: this.stats,
      errors: this.validationErrors,
      totalRecords: data.length,
      filename,
    };
  }

  /**
   * Compute dataset statistics
   */
  computeStats(data) {
    if (!data || data.length === 0) return null;

    // Check format
    const isNested = data[0].lanes !== undefined;

    const stats = {
      totalRecords: data.length,
      format: isNested ? 'nested' : 'flat',
      vehicleTypeCounts: {},
      laneDistribution: { 0: 0, 1: 0, 2: 0, 3: 0 },
      totalVehicles: 0,
      avgCountPerRecord: 0,
    };

    if (isNested) {
      for (const entry of data) {
        for (const lane of entry.lanes) {
          stats.laneDistribution[lane.lane_id] = (stats.laneDistribution[lane.lane_id] || 0) + lane.count;
          stats.vehicleTypeCounts[lane.vehicle_type] = (stats.vehicleTypeCounts[lane.vehicle_type] || 0) + lane.count;
          stats.totalVehicles += lane.count;
        }
      }
    } else {
      for (const entry of data) {
        stats.laneDistribution[entry.lane_id] = (stats.laneDistribution[entry.lane_id] || 0) + entry.count;
        stats.vehicleTypeCounts[entry.vehicle_type] = (stats.vehicleTypeCounts[entry.vehicle_type] || 0) + entry.count;
        stats.totalVehicles += entry.count;
      }
    }

    stats.avgCountPerRecord = stats.totalVehicles / stats.totalRecords;

    return stats;
  }

  /**
   * Convert flat format to simulator-compatible format
   */
  toSimulatorFormat() {
    if (!this.currentDataset) return [];

    const isNested = this.currentDataset[0]?.lanes !== undefined;

    if (isNested) return this.currentDataset;

    // Group by timestamp
    const grouped = new Map();
    for (const entry of this.currentDataset) {
      if (!grouped.has(entry.timestamp)) {
        grouped.set(entry.timestamp, { timestamp: entry.timestamp, lanes: [
          { count: 0, vehicleType: 'car' },
          { count: 0, vehicleType: 'car' },
          { count: 0, vehicleType: 'car' },
          { count: 0, vehicleType: 'car' },
        ]});
      }
      const group = grouped.get(entry.timestamp);
      if (entry.lane_id >= 0 && entry.lane_id < 4) {
        group.lanes[entry.lane_id].count += entry.count;
        group.lanes[entry.lane_id].vehicleType = entry.vehicle_type;
      }
    }

    return Array.from(grouped.values());
  }

  /**
   * Get data preview (first N rows)
   */
  getPreview(maxRows = 20) {
    if (!this.currentDataset) return [];
    return this.currentDataset.slice(0, maxRows);
  }

  /** Get current dataset info */
  getInfo() {
    return {
      name: this.datasetName,
      stats: this.stats,
      errors: this.validationErrors,
      hasData: !!this.currentDataset,
      format: this.currentDataset?.[0]?.lanes ? 'nested' : 'flat',
    };
  }
}
