/**
 * physics.js
 * Car physics, 5-raycast distance sensors (accelerated by Track's 16x10 spatial grid),
 * oriented-box wall collisions, accurate start/finish lap timing, and sector splits.
 */

import { NeuralNetwork } from './neuralNet.js';

export const CAR_LENGTH = 18;
export const CAR_WIDTH = 10;
export const DEFAULT_SENSOR_SPREAD_DEG = 65;
export const DEFAULT_SENSOR_RANGE = 185;

function raySegmentHit(ox, oy, dx, dy, maxDist, x1, y1, x2, y2) {
  const sx = x2 - x1;
  const sy = y2 - y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-8) return null;

  const qpx = x1 - ox;
  const qpy = y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  if (t < 0 || t > maxDist) return null;

  const u = (qpx * dy - qpy * dx) / denom;
  if (u < 0 || u > 1) return null;

  return t;
}

function segmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return false;

  const qpX = cx - ax;
  const qpY = cy - ay;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  return t >= 0 && t <= 1 && u >= 0 && u <= 1;
}

export class Car {
  constructor(track, brain = null, opts = {}) {
    this.track = track;
    this.brain = brain || new NeuralNetwork();

    // Optional staggered race grid behind gate 0 (e.g. startOffsetGates = -2, -4, -6, -8)
    this.startOffsetGates = opts.startOffsetGates ?? 0;
    const lateralOffset = opts.lateralOffset ?? 0;
    const m = track.centerline.length;
    const idx = ((this.startOffsetGates % m) + m) % m;
    const c = track.centerline[idx];
    const n = track.normals[idx];

    this.x = c.x + n.x * lateralOffset;
    this.y = c.y + n.y * lateralOffset;
    this.angle = Math.atan2(track.tangents[idx].y, track.tangents[idx].x);
    this.speed = opts.isManual ? 0 : 1.9;

    this.sensorSpreadDeg = opts.sensorSpreadDeg ?? DEFAULT_SENSOR_SPREAD_DEG;
    this.sensorRange = opts.sensorRange ?? DEFAULT_SENSOR_RANGE;
    this._lastSpreadDeg = this.sensorSpreadDeg;
    this._lastSensorRange = this.sensorRange;

    this.maxSpeed = opts.maxSpeed ?? 3.9;
    this.minSpeed = opts.minSpeed ?? 1.15;
    this.turnRate = opts.turnRate ?? 0.072;
    this.rewardMode = opts.rewardMode ?? 'balanced'; // 'balanced' | 'survival' | 'speed' | 'safety'
    this.maxStallTicks =
      this.rewardMode === 'survival' ? 999999 : (opts.maxStallTicks ?? 135);
    this.isManual = !!opts.isManual;
    this.recordTrail = !!opts.recordTrail;
    this.recordFullPath = !!opts.recordFullPath;
    this.wallMarginSum = 0;

    this.label = opts.label || '';
    this.color = opts.color || '#38BDF8';
    this.id = opts.id || '';

    this.alive = true;
    this.finished = false;
    this.finishTick = null;
    this.targetLaps = opts.targetLaps || 0;
    this.crashReason = null;
    this.age = 0;

    // Progress, sectors & accurate gate-0 lap timing
    this.currentGate = idx;
    this.totalGates = 0;
    this.crossedStart = this.startOffsetGates >= 0;
    this.laps = 0;
    this.currentLapStartTick = 0;
    this.bestLapTicks = null;
    this.lastLapTicks = null;
    this.sector = 1;
    this.distanceDriven = 0;
    this.topSpeed = 0;
    this.ticksSinceProgress = 0;
    this.fitness = 0;

    this.lastSteer = 0;
    this.lastThrottle = 0;
    this.sensors = [];
    this.trail = [];
    this.fullPath = [];

    this.updateSensors();
  }

  getSensorOffsetsRad() {
    const spread = (this.sensorSpreadDeg * Math.PI) / 180;
    return [-spread, -spread * 0.5, 0, spread * 0.5, spread];
  }

  /**
   * Casts all 5 rays using Track's 16x10 spatial grid (only inspects nearby wall segments).
   */
  updateSensors() {
    const offsets = this.getSensorOffsetsRad();
    const range = this.sensorRange;
    const ox = this.x;
    const oy = this.y;
    const results = new Array(5);

    this._lastSpreadDeg = this.sensorSpreadDeg;
    this._lastSensorRange = range;

    for (let i = 0; i < 5; i++) {
      const rayAngle = this.angle + offsets[i];
      const dx = Math.cos(rayAngle);
      const dy = Math.sin(rayAngle);
      let best = range;

      const endX = ox + dx * range;
      const endY = oy + dy * range;
      const walls = this.track.querySegments(
        ox < endX ? ox : endX,
        oy < endY ? oy : endY,
        ox > endX ? ox : endX,
        oy > endY ? oy : endY
      );

      for (let w = 0; w < walls.length; w++) {
        const seg = walls[w];
        const hit = raySegmentHit(ox, oy, dx, dy, best, seg.x1, seg.y1, seg.x2, seg.y2);
        if (hit !== null && hit < best) {
          best = hit;
        }
      }

      results[i] = {
        angle: rayAngle,
        dist: best,
        norm: best / range,
        hitX: ox + dx * best,
        hitY: oy + dy * best,
        muted: this.brain ? this.brain.mutedInputs[i] : false,
      };
    }

    this.sensors = results;
    return results;
  }

  getCorners() {
    const cos = Math.cos(this.angle);
    const sin = Math.sin(this.angle);
    const hl = CAR_LENGTH * 0.46;
    const hw = CAR_WIDTH * 0.46;

    return [
      { x: this.x + cos * hl - sin * hw, y: this.y + sin * hl + cos * hw },
      { x: this.x + cos * hl + sin * hw, y: this.y + sin * hl - cos * hw },
      { x: this.x - cos * hl + sin * hw, y: this.y - sin * hl - cos * hw },
      { x: this.x - cos * hl - sin * hw, y: this.y - sin * hl + cos * hw },
    ];
  }

  checkWallCollision() {
    const c = this.getCorners();
    const minX = Math.min(c[0].x, c[1].x, c[2].x, c[3].x);
    const maxX = Math.max(c[0].x, c[1].x, c[2].x, c[3].x);
    const minY = Math.min(c[0].y, c[1].y, c[2].y, c[3].y);
    const maxY = Math.max(c[0].y, c[1].y, c[2].y, c[3].y);

    const walls = this.track.querySegments(minX, minY, maxX, maxY);
    for (let w = 0; w < walls.length; w++) {
      const s = walls[w];
      for (let e = 0; e < 4; e++) {
        const p1 = c[e];
        const p2 = c[(e + 1) % 4];
        if (segmentsIntersect(p1.x, p1.y, p2.x, p2.y, s.x1, s.y1, s.x2, s.y2)) {
          return true;
        }
      }
    }
    return false;
  }

  step(manualControl = null) {
    if (!this.alive || this.finished) return;

    this.age++;

    // Only re-cast before acting if the user moved a sensor config slider mid-run
    if (
      this.sensorSpreadDeg !== this._lastSpreadDeg ||
      this.sensorRange !== this._lastSensorRange
    ) {
      this.updateSensors();
    }

    let steer = 0;
    let throttle = 0;

    if (this.isManual && manualControl) {
      steer = manualControl.steer;
      throttle = manualControl.throttle;
      if (throttle > 0) {
        this.speed = Math.min(this.maxSpeed, this.speed + 0.13 * throttle);
      } else if (throttle < 0) {
        this.speed = Math.max(-0.9, this.speed + 0.15 * throttle);
      } else {
        this.speed *= 0.965;
      }
      const steerFactor = Math.min(1, Math.abs(this.speed) / 1.3);
      this.angle += steer * this.turnRate * steerFactor * (this.speed >= 0 ? 1 : -1);
    } else if (this.brain) {
      const inputs = this.sensors.map((s) => s.norm);
      const [outSteer, outThrottle] = this.brain.forward(inputs);
      steer = outSteer;
      throttle = outThrottle;

      const targetSpeed = this.minSpeed + ((throttle + 1) * 0.5) * (this.maxSpeed - this.minSpeed);
      this.speed += (targetSpeed - this.speed) * 0.22;
      this.angle += steer * this.turnRate;
    }

    this.lastSteer = steer;
    this.lastThrottle = throttle;
    if (this.speed > this.topSpeed) this.topSpeed = this.speed;

    const dx = Math.cos(this.angle) * this.speed;
    const dy = Math.sin(this.angle) * this.speed;
    this.x += dx;
    this.y += dy;
    this.distanceDriven += Math.hypot(dx, dy);

    if (this.recordTrail && this.age % 2 === 0) {
      this.trail.push({ x: this.x, y: this.y, speed: this.speed, maxSpeed: this.maxSpeed });
      if (this.trail.length > 72) this.trail.shift();
    }
    if (this.recordFullPath && this.age % 4 === 0) {
      this.fullPath.push({ x: this.x, y: this.y });
      if (this.fullPath.length > 500) this.fullPath.shift();
    }

    this.updateProgress();

    if (this.checkWallCollision()) {
      this.alive = false;
      this.crashReason = 'wall';
      return;
    }

    if (!this.isManual && this.ticksSinceProgress > this.maxStallTicks) {
      this.alive = false;
      this.crashReason = 'stalled';
      return;
    }

    const netGates = this.totalGates + this.startOffsetGates;
    if (this.targetLaps > 0 && netGates >= this.targetLaps * this.track.centerline.length) {
      this.finished = true;
      this.finishTick = this.age;
    }

    // Single raycast pass per tick: ready for both rendering and the next step
    this.updateSensors();
  }

  updateProgress() {
    const pts = this.track.centerline;
    const m = pts.length;
    const currDistSq =
      (this.x - pts[this.currentGate].x) ** 2 + (this.y - pts[this.currentGate].y) ** 2;

    let bestJump = 0;
    let bestDistSq = currDistSq;

    for (let k = 1; k <= 7; k++) {
      const idx = (this.currentGate + k) % m;
      const dSq = (this.x - pts[idx].x) ** 2 + (this.y - pts[idx].y) ** 2;
      if (dSq < bestDistSq && dSq < (this.track.halfWidth * 1.75) ** 2) {
        bestDistSq = dSq;
        bestJump = k;
      }
    }

    if (bestJump > 0) {
      const prevNet = this.totalGates + this.startOffsetGates;
      this.currentGate = (this.currentGate + bestJump) % m;
      this.totalGates += bestJump;
      this.ticksSinceProgress = 0;

      const netGates = this.totalGates + this.startOffsetGates;

      // Grid cars cross the start/finish line first before lap 1 begins
      if (!this.crossedStart && netGates >= 0) {
        this.crossedStart = true;
        this.currentLapStartTick = this.age;
      }

      if (netGates < 0) {
        this.laps = 0;
        this.sector = 1;
      } else {
        const prevLaps = this.laps;
        this.laps = Math.floor(netGates / m);
        this.sector = Math.min(4, Math.floor(((netGates % m) / m) * 4) + 1);

        if (this.laps > prevLaps && prevNet >= 0) {
          const lapTicks = this.age - this.currentLapStartTick;
          this.lastLapTicks = lapTicks;
          if (this.bestLapTicks === null || lapTicks < this.bestLapTicks) {
            this.bestLapTicks = lapTicks;
          }
          this.currentLapStartTick = this.age;
        }
      }
    } else {
      this.ticksSinceProgress++;
    }

    // Track average wall clearance for Centerline Safety reward mode
    if (this.sensors && this.sensors.length) {
      let minNorm = 1;
      for (let i = 0; i < this.sensors.length; i++) {
        if (this.sensors[i].norm < minNorm) minNorm = this.sensors[i].norm;
      }
      this.wallMarginSum += minNorm;
    }

    const avgSpeed = this.age > 0 ? this.distanceDriven / this.age : 0;
    const avgMargin = this.age > 0 ? this.wallMarginSum / this.age : 0;

    if (this.rewardMode === 'survival') {
      // Reward Hacking: score ONLY ticks survived (no incentive to go forward!)
      this.fitness = this.age * 2.5;
    } else if (this.rewardMode === 'speed') {
      // Reward Hacking: score ONLY average speed (braking for corners lowers your score!)
      this.fitness = avgSpeed * 450 + Math.min(20, this.totalGates) * 4;
    } else if (this.rewardMode === 'safety') {
      // Driving-school mode: reward track progress + heavy bonus for staying far from walls
      this.fitness = this.totalGates * 10 + avgMargin * 1400;
    } else {
      // Balanced racer: track progress first + speed efficiency bonus
      this.fitness = this.totalGates * 10 + avgSpeed * 5;
    }
  }

  get netProgressGates() {
    return this.totalGates + this.startOffsetGates;
  }

  get lapProgressPercent() {
    const net = Math.max(0, this.totalGates + this.startOffsetGates);
    return (net / this.track.centerline.length) * 100;
  }
}
