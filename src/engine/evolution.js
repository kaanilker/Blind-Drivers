/**
 * evolution.js
 * Two neuroevolution trainers:
 *   1. SingleCarTrainer (1+1 Hill Climber) — Page 1: trains ONE car attempt by attempt against its own ghost!
 *   2. EvolutionManager (Swarm Neuroevolution) — Page 2: trains 20-100 cars in parallel with selection, crossover, mutation, & diversity tracking!
 */

import { NeuralNetwork } from './neuralNet.js';
import { Car, DEFAULT_SENSOR_SPREAD_DEG } from './physics.js';

/**
 * Page 1: Single-Car (1+1) Evolutionary Hill Climber.
 * Mutates a single car's brain, runs one attempt, and keeps the child ONLY if it beats the record.
 */
export class SingleCarTrainer {
  constructor(track, opts = {}) {
    this.track = track;
    this.mutationRate = opts.mutationRate ?? 0.22;
    this.mutationStrength = opts.mutationStrength ?? 0.45;
    this.sensorSpreadDeg = opts.sensorSpreadDeg ?? DEFAULT_SENSOR_SPREAD_DEG;
    this.maxTicksPerAttempt = opts.maxTicksPerAttempt ?? 1800;

    this.reset();
  }

  reset() {
    this.attempt = 0;
    this.improvements = 0;
    this.bestFitness = 0;
    this.bestPct = 0;
    this.bestBrain = new NeuralNetwork();
    this.bestGhostPath = [];
    this.history = []; // [{ attempt, bestPct, attemptPct, improved }]
    this.spawnAttempt(this.bestBrain.clone());
  }

  spawnAttempt(brain) {
    this.car = new Car(this.track, brain, {
      sensorSpreadDeg: this.sensorSpreadDeg,
      recordTrail: true,
      recordFullPath: true,
    });
    this.tick = 0;
  }

  step() {
    this.tick++;
    this.car.sensorSpreadDeg = this.sensorSpreadDeg;
    if (this.car.alive) {
      this.car.step();
    }

    if (!this.car.alive || this.tick >= this.maxTicksPerAttempt) {
      const pct = Math.round(this.car.lapProgressPercent);
      const improved = this.car.fitness > this.bestFitness;

      if (improved) {
        this.bestFitness = this.car.fitness;
        this.bestPct = pct;
        this.bestBrain = this.car.brain.clone();
        this.bestGhostPath = [...this.car.fullPath];
        this.improvements++;
      }

      this.history.push({
        attempt: this.attempt,
        bestPct: this.bestPct,
        attemptPct: pct,
        improved,
      });
      if (this.history.length > 80) this.history.shift();

      this.attempt++;
      const candidate = this.bestBrain.clone();
      candidate.mutate(this.mutationRate, this.mutationStrength);
      this.spawnAttempt(candidate);
      return true;
    }
    return false;
  }

  fastForwardAttempts(count = 10) {
    for (let i = 0; i < count; i++) {
      let guard = 0;
      while (!this.step() && guard < this.maxTicksPerAttempt + 5) {
        guard++;
      }
    }
  }
}

/**
 * Page 2: Full Swarm Neuroevolution Manager.
 */
export class EvolutionManager {
  constructor(track, opts = {}) {
    this.track = track;
    this.populationSize = opts.populationSize ?? 60;
    this.mutationRate = opts.mutationRate ?? 0.15;
    this.mutationStrength = opts.mutationStrength ?? 0.38;
    this.elitismCount = opts.elitismCount ?? 2;
    this.sensorSpreadDeg = opts.sensorSpreadDeg ?? DEFAULT_SENSOR_SPREAD_DEG;
    this.rewardMode = opts.rewardMode ?? 'balanced';
    this.layerSizes = opts.layerSizes ?? [5, 6, 2];
    this.maxTicksPerGen = opts.maxTicksPerGen ?? 2100;

    this.reset();
  }

  reset(seedBrain = null) {
    this.generation = 0;
    this.tick = 0;
    this.allTimeBestFitness = 0;
    this.allTimeBestBrain = seedBrain ? seedBrain.clone() : null;
    this.allTimeBestPct = 0;
    this.allTimeBestLapTicks = null;
    this.gen0SampleBrain = null;
    this.diversity = 1.0;
    this.history = [];

    const brains = [];
    for (let i = 0; i < this.populationSize; i++) {
      if (seedBrain && i === 0) {
        brains.push(seedBrain.clone());
      } else if (seedBrain && i < Math.floor(this.populationSize * 0.4)) {
        const b = seedBrain.clone();
        b.mutate(this.mutationRate, this.mutationStrength);
        brains.push(b);
      } else {
        brains.push(new NeuralNetwork(this.layerSizes));
      }
    }
    this.gen0SampleBrain = brains[0].clone();
    this.spawnCars(brains);
  }

  setTrack(newTrack, keepPopulation = false) {
    this.track = newTrack;
    if (!keepPopulation || this.cars.length === 0) {
      this.reset();
      return;
    }
    const brains = this.cars.map((c) => c.brain.clone());
    this.spawnCars(brains);
  }

  spawnCars(brains) {
    this.cars = brains.map(
      (brain, idx) =>
        new Car(this.track, brain, {
          id: `g${this.generation}-c${idx}`,
          sensorSpreadDeg: this.sensorSpreadDeg,
          rewardMode: this.rewardMode,
          recordTrail: idx === 0,
        })
    );
    this.bestCar = this.cars[0];
    this.tick = 0;
  }

  step() {
    this.tick++;
    let aliveCount = 0;
    let leader = this.cars[0];

    for (let i = 0; i < this.cars.length; i++) {
      const car = this.cars[i];
      if (car.alive) {
        car.sensorSpreadDeg = this.sensorSpreadDeg;
        car.step();
        if (car.alive) aliveCount++;
      }
      if (
        car.fitness > leader.fitness ||
        (!leader.alive && car.alive && car.fitness >= leader.fitness * 0.9)
      ) {
        leader = car;
      }
    }

    for (let i = 0; i < this.cars.length; i++) {
      this.cars[i].recordTrail = this.cars[i] === leader;
    }
    this.bestCar = leader;

    if (aliveCount === 0 || this.tick >= this.maxTicksPerGen) {
      this.evolveNextGeneration();
      return true;
    }
    return false;
  }

  fastForwardGenerations(count = 5) {
    for (let g = 0; g < count; g++) {
      let guard = 0;
      while (!this.step() && guard < this.maxTicksPerGen + 5) {
        guard++;
      }
    }
  }

  computeDiversity(sortedCars) {
    const sample = sortedCars.slice(0, Math.min(15, sortedCars.length));
    if (sample.length < 2) return 0;
    let total = 0;
    let pairs = 0;
    for (let i = 0; i < sample.length; i++) {
      for (let j = i + 1; j < sample.length; j++) {
        total += NeuralNetwork.dnaDistance(sample[i].brain, sample[j].brain);
        pairs++;
      }
    }
    return pairs > 0 ? total / pairs : 0;
  }

  evolveNextGeneration() {
    const sorted = [...this.cars].sort((a, b) => b.fitness - a.fitness);
    const top = sorted[0];
    const sumFit = sorted.reduce((acc, c) => acc + c.fitness, 0);
    const avgFit = sumFit / Math.max(1, sorted.length);
    const medFit = sorted[Math.floor(sorted.length / 2)]?.fitness || 0;

    if (top.fitness > this.allTimeBestFitness || !this.allTimeBestBrain) {
      this.allTimeBestFitness = top.fitness;
      this.allTimeBestBrain = top.brain.clone();
      this.allTimeBestPct = Math.max(this.allTimeBestPct, Math.round(top.lapProgressPercent));
    }
    if (top.bestLapTicks !== null && (this.allTimeBestLapTicks === null || top.bestLapTicks < this.allTimeBestLapTicks)) {
      this.allTimeBestLapTicks = top.bestLapTicks;
    }

    this.diversity = this.computeDiversity(sorted);

    this.history.push({
      gen: this.generation,
      maxFitness: Math.round(top.fitness),
      avgFitness: Math.round(avgFit),
      medFitness: Math.round(medFit),
      bestPct: Math.round(top.lapProgressPercent),
      diversity: +this.diversity.toFixed(2),
    });

    if (this.history.length > 75) {
      this.history.shift();
    }

    const parentPoolSize = Math.max(2, Math.floor(sorted.length * 0.25));
    const parents = sorted.slice(0, parentPoolSize);

    const pickParent = () => {
      let best = parents[Math.floor(Math.random() * parents.length)];
      for (let k = 0; k < 2; k++) {
        const candidate = parents[Math.floor(Math.random() * parents.length)];
        if (candidate.fitness > best.fitness) best = candidate;
      }
      return best.brain;
    };

    const nextBrains = [];
    const targetPop = this.populationSize;

    // 1. Elitism
    for (let e = 0; e < this.elitismCount && nextBrains.length < targetPop; e++) {
      if (e === 0 && this.allTimeBestBrain) {
        nextBrains.push(this.allTimeBestBrain.clone());
      } else {
        nextBrains.push(sorted[Math.min(e, sorted.length - 1)].brain.clone());
      }
    }

    // 2. Direct fine-tuned champion mutations
    const exploitCount = Math.floor(targetPop * 0.3);
    for (let i = 0; i < exploitCount && nextBrains.length < targetPop; i++) {
      const child = top.brain.clone();
      child.mutate(this.mutationRate, this.mutationStrength * 0.72);
      nextBrains.push(child);
    }

    // 3. Crossover + mutation
    while (nextBrains.length < targetPop) {
      const pA = pickParent();
      const pB = pickParent();
      const child = NeuralNetwork.crossover(pA, pB);
      const boost = Math.random() < 0.16 ? 1.85 : 1.0;
      child.mutate(this.mutationRate, this.mutationStrength * boost);
      nextBrains.push(child);
    }

    this.generation++;
    this.spawnCars(nextBrains);
  }

  get aliveCount() {
    let n = 0;
    for (let i = 0; i < this.cars.length; i++) {
      if (this.cars[i].alive) n++;
    }
    return n;
  }
}
