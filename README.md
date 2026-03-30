# TrafficAI — Intelligent Junction Optimizer

TrafficAI is a high-performance, AI-driven traffic junction management system designed to dynamically optimize traffic flow using real-time demand-actuation and hybrid AI models.

## Features

- **4-Phase Signal Control**: A dynamic control system optimizing traffic flow based on real-time data rather than fixed sequences.
- **Hybrid AI Models**:
  - **Q-Learning** (Reinforcement Learning)
  - **Fuzzy Logic** (Inference System)
  - **Genetic Algorithm** (Evolutionary Optimization)
- **Realistic Vehicle Types**: Distinct rendering and logic for cars, bikes, trucks, and buses.
- **Dynamic Phase Sequencing**: Sequences are adapted in real-time to current queue density to minimize wait times.
- **Extreme Peak-Hour Handling**: Automatically scales green-light durations and evaluates intersection capacity during rush hours.
- **Comprehensive Analytics**: Compare throughput, wait times, and queue lengths across different models in real-time.

## Setup

1. Make sure you have Node.js installed.
2. Install the dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```

## TrafficAI Dashboard Panels

- **Dashboard**: Real-Time data and live KPIs.
- **Simulation**: Live junction rendering showcasing different models.
- **Dataset**: Upload or preview traffic datasets (supports JSON and CSV).
- **AI Config**: Configure hyper-parameters for the underlying AI Models.
- **Analytics**: Deep-dive graphs into throughput, wait-time compared across models.
