/**
 * Junction Canvas Renderer - Vehicles animate from queue through intersection
 * Queued vehicles slide forward on green, no ghost/phantom objects.
 */
import { VEHICLE_TYPES, SIGNAL_STATES, DIRECTIONS } from '../simulation/junction.js';

export class JunctionRenderer {
  constructor(canvasId, size = 420) {
    this.canvas = document.getElementById(canvasId);
    this.ctx = this.canvas.getContext('2d');
    this.size = size;
    this.canvas.width = size;
    this.canvas.height = size;

    this.roadWidth = size * 0.22;
    this.center = size / 2;
    this.laneWidth = this.roadWidth / 2;

    // Per-lane vehicle trackers: each vehicle has a position that animates
    this.laneVehicles = [[], [], [], []];
    this.lastState = null;
    this.animFrame = null;
    this.lastTime = 0;

    this.startAnimationLoop();
  }

  startAnimationLoop() {
    const loop = (timestamp) => {
      const dt = Math.min((timestamp - this.lastTime) / 1000, 0.1);
      this.lastTime = timestamp;

      if (this.lastState && dt > 0) {
        this.updateVehiclePositions(dt);
        this.draw(this.lastState);
      }

      this.animFrame = requestAnimationFrame(loop);
    };
    this.animFrame = requestAnimationFrame(loop);
  }

  /**
   * Called by main.js on each sim tick with new junction state
   */
  render(state) {
    this.lastState = state;
    if (!state || !state.lanes) return;

    // Sync our internal vehicle lists with the simulation queue counts
    state.lanes.forEach((lane, i) => {
      this.syncLaneVehicles(i, lane);
    });
  }

  /**
   * Sync the renderer's vehicle list with the simulation's queue count.
   * - If sim has MORE vehicles than we track → add new ones at the back of the queue
   * - If sim has FEWER vehicles → the front ones departed, remove them
   */
  syncLaneVehicles(laneId, lane) {
    const vehicles = this.laneVehicles[laneId];
    const targetCount = lane.queueLength;

    // Remove departed vehicles (front of queue leaves first)
    while (vehicles.length > targetCount) {
      const front = vehicles[0];
      if (front) front.departing = true; // mark for smooth departure
      // Actually remove if it's already past the intersection
      if (front && front.progress >= 1.0) {
        vehicles.shift();
      } else if (front && front.departing) {
        // Let it animate out before removing
        break;
      } else {
        vehicles.shift();
      }
    }

    // Add new vehicles at back of queue
    while (vehicles.filter(v => !v.departing).length < targetCount) {
      const types = ['car', 'bike', 'auto', 'bus', 'truck', 'car'];
      const type = types[Math.floor(Math.random() * types.length)];
      const info = VEHICLE_TYPES[type];

      // Define distinct geometry based on vehicle type
      let w = 12, l = 18;
      switch(type) {
        case 'car':   w = 12; l = 18; break;
        case 'bike':  w = 5;  l = 10; break;
        case 'auto':  w = 9;  l = 12; break;
        case 'bus':   w = 14; l = 32; break;
        case 'truck': w = 13; l = 36; break;
      }

      vehicles.push({
        type,
        info,
        width: Math.min(this.laneWidth * 0.4, w),
        length: l,
        progress: 0,        // 0 = at queue position, 1+ = through intersection
        departing: false,
        speed: 60 + Math.random() * 40, // pixels/sec departure speed
      });
    }
  }

  /**
   * Animate vehicles: on green, front vehicle slides forward through intersection
   */
  updateVehiclePositions(dt) {
    if (!this.lastState || !this.lastState.lanes) return;

    this.lastState.lanes.forEach((lane, i) => {
      const vehicles = this.laneVehicles[i];
      const isGreen = lane.signal === 'green';

      vehicles.forEach((v, idx) => {
        if (v.departing || (isGreen && idx === 0)) {
          // Front vehicle departs on green
          v.departing = true;
          v.progress += v.speed * dt;
        }
      });

      // Remove vehicles that have fully exited
      this.laneVehicles[i] = vehicles.filter(v => v.progress < this.size * 0.8);
    });
  }

  // ─── Drawing ──────────────────────────────────────────────

  draw(state) {
    const ctx = this.ctx;
    const s = this.size;
    const c = this.center;
    const rw = this.roadWidth;

    ctx.clearRect(0, 0, s, s);
    ctx.fillStyle = '#0d1117';
    ctx.fillRect(0, 0, s, s);

    this.drawCornerBlocks(ctx, c, rw, s);
    this.drawRoads(ctx, c, rw, s);
    this.drawRoadMarkings(ctx, c, rw, s);
    this.drawAllVehicles(ctx, c, rw, s, state);
    this.drawSignals(ctx, c, rw, s, state);
    this.drawLabels(ctx, c, rw, s);
    this.drawPhaseInfo(ctx, s, state);
  }

  drawAllVehicles(ctx, c, rw, s, state) {
    if (!state || !state.lanes) return;
    const half = rw / 2;
    const laneW = rw / 2;

    state.lanes.forEach((lane, i) => {
      const vehicles = this.laneVehicles[i];

      // Count non-departing vehicles for queue positioning
      let queueSlot = 0;

      vehicles.forEach((v) => {
        let x, y;
        const gap = v.length + 5;

        if (v.departing) {
          // Vehicle is moving THROUGH the intersection
          const p = v.progress;
          switch (i) {
            case 0: // North: moves downward (stop line to south edge)
              x = c + laneW * 0.25;
              y = c - half - 6 + p;
              break;
            case 1: // South: moves upward
              x = c - laneW * 0.25;
              y = c + half + 6 - p;
              break;
            case 2: // East: moves leftward
              x = c + half + 6 - p;
              y = c + laneW * 0.25;
              break;
            case 3: // West: moves rightward
              x = c - half - 6 + p;
              y = c - laneW * 0.25;
              break;
          }

          // Fade out as it moves away from intersection
          const distFromCenter = Math.abs(p);
          const fadeStart = rw * 1.5;
          ctx.globalAlpha = distFromCenter > fadeStart
            ? Math.max(0, 1 - (distFromCenter - fadeStart) / (rw))
            : 0.9;

        } else {
          // Vehicle is QUEUED (stationary, waiting behind stop line)
          const offset = queueSlot * gap;
          queueSlot++;

          switch (i) {
            case 0: // North queue: stack upward from stop line
              x = c + laneW * 0.25;
              y = c - half - 6 - offset - v.length;
              break;
            case 1: // South queue: stack downward from stop line
              x = c - laneW * 0.25;
              y = c + half + 6 + offset;
              break;
            case 2: // East queue: stack rightward from stop line
              x = c + half + 6 + offset;
              y = c + laneW * 0.25;
              break;
            case 3: // West queue: stack leftward from stop line
              x = c - half - 6 - offset - v.length;
              y = c - laneW * 0.25;
              break;
          }

          ctx.globalAlpha = 0.9;
        }

        // Skip if off-screen
        if (x < -20 || x > s + 20 || y < -20 || y > s + 20) {
          ctx.globalAlpha = 1;
          return;
        }

        // Draw vehicle body
        ctx.fillStyle = v.info.color;

        if (i <= 1) {
          ctx.beginPath();
          ctx.roundRect(x - v.width / 2, y, v.width, v.length, 3);
          ctx.fill();

          // Tail lights for queued vehicles
          if (!v.departing) {
            ctx.fillStyle = 'rgba(255,50,50,0.5)';
            const tailY = i === 0 ? y : y + v.length - 2;
            ctx.fillRect(x - v.width / 2, tailY, 3, 2);
            ctx.fillRect(x + v.width / 2 - 3, tailY, 3, 2);
          }
        } else {
          ctx.beginPath();
          ctx.roundRect(x, y - v.width / 2, v.length, v.width, 3);
          ctx.fill();

          // Tail lights for queued vehicles
          if (!v.departing) {
            ctx.fillStyle = 'rgba(255,50,50,0.5)';
            const tailX = i === 3 ? x : x + v.length - 2;
            ctx.fillRect(tailX, y - v.width / 2, 2, 3);
            ctx.fillRect(tailX, y + v.width / 2 - 3, 2, 3);
          }
        }

        ctx.globalAlpha = 1;
      });
    });
  }

  // ─── Static Elements ──────────────────────────────────────

  drawCornerBlocks(ctx, c, rw, s) {
    const half = rw / 2;
    const corners = [
      [0, 0, c - half, c - half],
      [c + half, 0, s - c - half, c - half],
      [0, c + half, c - half, s - c - half],
      [c + half, c + half, s - c - half, s - c - half],
    ];

    for (const [x, y, w, h] of corners) {
      const grad = ctx.createLinearGradient(x, y, x + w, y + h);
      grad.addColorStop(0, '#151b28');
      grad.addColorStop(1, '#1a2236');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.roundRect(x + 4, y + 4, w - 8, h - 8, 8);
      ctx.fill();
      ctx.strokeStyle = 'rgba(139, 92, 246, 0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  }

  drawRoads(ctx, c, rw, s) {
    const half = rw / 2;
    const roadColor = '#1e2433';
    ctx.fillStyle = roadColor;
    ctx.fillRect(c - half, 0, rw, s);
    ctx.fillRect(0, c - half, s, rw);

    const centerGrad = ctx.createRadialGradient(c, c, 0, c, c, rw);
    centerGrad.addColorStop(0, '#252d3d');
    centerGrad.addColorStop(1, roadColor);
    ctx.fillStyle = centerGrad;
    ctx.fillRect(c - half, c - half, rw, rw);
  }

  drawRoadMarkings(ctx, c, rw, s) {
    const half = rw / 2;
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.15)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([12, 8]);

    ctx.beginPath(); ctx.moveTo(c, 0); ctx.lineTo(c, c - half); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c, c + half); ctx.lineTo(c, s); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(0, c); ctx.lineTo(c - half, c); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c + half, c); ctx.lineTo(s, c); ctx.stroke();
    ctx.setLineDash([]);

    // Stop lines (only on incoming lane side)
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
    ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(c, c - half - 2); ctx.lineTo(c + half - 4, c - half - 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c - half + 4, c + half + 2); ctx.lineTo(c, c + half + 2); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c + half + 2, c); ctx.lineTo(c + half + 2, c + half - 4); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(c - half - 2, c - half + 4); ctx.lineTo(c - half - 2, c); ctx.stroke();
  }

  drawSignals(ctx, c, rw, s, state) {
    if (!state || !state.lanes) return;
    const half = rw / 2;
    const positions = [
      { x: c + half + 14, y: c - half - 14 },
      { x: c - half - 14, y: c + half + 14 },
      { x: c + half + 14, y: c + half + 14 },
      { x: c - half - 14, y: c - half - 14 },
    ];

    state.lanes.forEach((lane, i) => {
      const pos = positions[i];
      const color = lane.signal === 'green' ? '#69f0ae'
        : lane.signal === 'yellow' ? '#ffd740' : '#ff5252';
      const glow = lane.signal === 'green' ? 'rgba(105, 240, 174, 0.5)'
        : lane.signal === 'yellow' ? 'rgba(255, 215, 64, 0.5)' : 'rgba(255, 82, 82, 0.5)';

      ctx.fillStyle = '#0a0e18';
      ctx.beginPath();
      ctx.roundRect(pos.x - 10, pos.y - 10, 20, 20, 5);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.1)';
      ctx.lineWidth = 0.5;
      ctx.stroke();

      ctx.shadowColor = glow;
      ctx.shadowBlur = 16;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    });
  }

  drawLabels(ctx, c, rw, s) {
    ctx.font = '600 11px Inter, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.fillText('N', c, 14);
    ctx.fillText('S', c, s - 6);
    ctx.fillText('E', s - 8, c + 4);
    ctx.fillText('W', 10, c + 4);
  }

  drawPhaseInfo(ctx, s, state) {
    if (!state) return;
    ctx.fillStyle = 'rgba(0,0,0,0.6)';
    ctx.beginPath();
    ctx.roundRect(8, s - 38, 160, 30, 6);
    ctx.fill();

    ctx.font = '500 10px "JetBrains Mono", monospace';
    ctx.fillStyle = '#94a3b8';
    ctx.textAlign = 'left';
    const dir = DIRECTIONS[state.currentPhase] || '?';
    ctx.fillText(
      `Phase ${state.currentPhase + 1} (${dir.toUpperCase()}) ${Math.round(state.phaseTimer)}s`,
      16, s - 19
    );
  }

  destroy() {
    if (this.animFrame) cancelAnimationFrame(this.animFrame);
  }
}
