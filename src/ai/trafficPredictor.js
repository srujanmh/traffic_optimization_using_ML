/**
 * Traffic Volume Predictor - Lightweight MLP for forecasting traffic patterns
 * Hand-coded feed-forward neural network for in-browser prediction.
 */
export class TrafficPredictor {
  constructor(config = {}) {
    this.inputSize = config.inputSize ?? 8; // last 8 time steps
    this.hiddenSize = config.hiddenSize ?? 16;
    this.outputSize = config.outputSize ?? 4; // predict next 4 lanes
    this.learningRate = config.learningRate ?? 0.01;
    this.epochs = config.epochs ?? 200;

    // Initialize weights with Xavier initialization
    this.weightsIH = this.initWeights(this.inputSize, this.hiddenSize);
    this.biasH = new Array(this.hiddenSize).fill(0);
    this.weightsHO = this.initWeights(this.hiddenSize, this.outputSize);
    this.biasO = new Array(this.outputSize).fill(0);

    this.trainingLoss = [];
    this.trained = false;
  }

  /** Xavier weight initialization */
  initWeights(rows, cols) {
    const limit = Math.sqrt(6 / (rows + cols));
    const weights = [];
    for (let i = 0; i < rows; i++) {
      weights[i] = [];
      for (let j = 0; j < cols; j++) {
        weights[i][j] = (Math.random() * 2 - 1) * limit;
      }
    }
    return weights;
  }

  /** ReLU activation */
  relu(x) { return Math.max(0, x); }
  reluDerivative(x) { return x > 0 ? 1 : 0; }

  /** Sigmoid for output */
  sigmoid(x) { return 1 / (1 + Math.exp(-Math.max(-500, Math.min(500, x)))); }

  /** Forward pass */
  forward(input) {
    // Hidden layer
    const hidden = new Array(this.hiddenSize);
    for (let j = 0; j < this.hiddenSize; j++) {
      let sum = this.biasH[j];
      for (let i = 0; i < this.inputSize; i++) {
        sum += input[i] * this.weightsIH[i][j];
      }
      hidden[j] = this.relu(sum);
    }

    // Output layer
    const output = new Array(this.outputSize);
    for (let k = 0; k < this.outputSize; k++) {
      let sum = this.biasO[k];
      for (let j = 0; j < this.hiddenSize; j++) {
        sum += hidden[j] * this.weightsHO[j][k];
      }
      output[k] = this.sigmoid(sum);
    }

    return { hidden, output };
  }

  /** Backpropagation */
  backward(input, target, { hidden, output }) {
    // Output layer gradients
    const outputErrors = new Array(this.outputSize);
    for (let k = 0; k < this.outputSize; k++) {
      const err = target[k] - output[k];
      outputErrors[k] = err * output[k] * (1 - output[k]); // sigmoid derivative
    }

    // Hidden layer gradients
    const hiddenErrors = new Array(this.hiddenSize);
    for (let j = 0; j < this.hiddenSize; j++) {
      let err = 0;
      for (let k = 0; k < this.outputSize; k++) {
        err += outputErrors[k] * this.weightsHO[j][k];
      }
      // Reconstruct pre-activation for ReLU derivative
      let preAct = this.biasH[j];
      for (let i = 0; i < this.inputSize; i++) {
        preAct += input[i] * this.weightsIH[i][j];
      }
      hiddenErrors[j] = err * this.reluDerivative(preAct);
    }

    // Update weights HO
    for (let j = 0; j < this.hiddenSize; j++) {
      for (let k = 0; k < this.outputSize; k++) {
        this.weightsHO[j][k] += this.learningRate * outputErrors[k] * hidden[j];
      }
    }
    for (let k = 0; k < this.outputSize; k++) {
      this.biasO[k] += this.learningRate * outputErrors[k];
    }

    // Update weights IH
    for (let i = 0; i < this.inputSize; i++) {
      for (let j = 0; j < this.hiddenSize; j++) {
        this.weightsIH[i][j] += this.learningRate * hiddenErrors[j] * input[i];
      }
    }
    for (let j = 0; j < this.hiddenSize; j++) {
      this.biasH[j] += this.learningRate * hiddenErrors[j];
    }

    // MSE for this sample
    let loss = 0;
    for (let k = 0; k < this.outputSize; k++) {
      loss += Math.pow(target[k] - output[k], 2);
    }
    return loss / this.outputSize;
  }

  /**
   * Train on dataset
   * @param {Array<{input: number[], target: number[]}>} data
   * @param {Function} onEpoch - callback(epoch, loss)
   */
  train(data, onEpoch = null) {
    this.trainingLoss = [];

    for (let epoch = 0; epoch < this.epochs; epoch++) {
      let totalLoss = 0;
      // Shuffle data
      const shuffled = [...data].sort(() => Math.random() - 0.5);

      for (const sample of shuffled) {
        const result = this.forward(sample.input);
        totalLoss += this.backward(sample.input, sample.target, result);
      }

      const avgLoss = totalLoss / data.length;
      this.trainingLoss.push(avgLoss);

      if (onEpoch) onEpoch(epoch, avgLoss);
    }

    this.trained = true;
    return this.trainingLoss;
  }

  /**
   * Predict traffic volumes
   * @param {number[]} recentCounts - Last N traffic counts (normalized 0-1)
   * @returns {Object} Predictions per lane
   */
  predict(recentCounts) {
    // Pad or trim to input size
    const input = new Array(this.inputSize).fill(0);
    for (let i = 0; i < Math.min(recentCounts.length, this.inputSize); i++) {
      input[i] = recentCounts[i];
    }

    const { output } = this.forward(input);

    return {
      predictions: output.map((v, i) => ({
        laneId: i,
        predictedVolume: Math.round(v * 50), // Scale back to vehicle count
        confidence: Math.min(1, 0.5 + (this.trained ? 0.4 : 0)),
        normalized: v,
      })),
      raw: output,
    };
  }

  /**
   * Prepare training data from historical dataset
   * @param {Array} historicalData - [{timestamp, lanes: [{count}]}]
   * @returns {Array<{input, target}>}
   */
  static prepareTrainingData(historicalData, windowSize = 8) {
    const samples = [];

    for (let i = windowSize; i < historicalData.length; i++) {
      const input = [];
      for (let j = i - windowSize; j < i; j++) {
        const totalCount = historicalData[j].lanes.reduce((s, l) => s + l.count, 0);
        input.push(Math.min(1, totalCount / 50)); // Normalize
      }

      const target = historicalData[i].lanes.map(l => Math.min(1, l.count / 50));

      // Pad target to 4 if fewer lanes
      while (target.length < 4) target.push(0);

      samples.push({ input: input.slice(0, 8), target: target.slice(0, 4) });
    }

    return samples;
  }
}
