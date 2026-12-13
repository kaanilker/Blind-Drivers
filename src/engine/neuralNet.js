/**
 * neuralNet.js
 * A transparent 13-neuron feedforward neural network:
 *   - 5 input neurons  (angled raycast distance sensors, normalized 0..1)
 *   - 6 hidden neurons (tanh activation)
 *   - 2 output neurons (steering [-1..+1], throttle [-1..+1])
 *
 * Total neurons: 5 + 6 + 2 = 13
 * Total parameters: (5*6 + 6) + (6*2 + 2) = 50 numbers
 */

export const LAYER_SIZES = [5, 6, 2];

/**
 * Standard normal (Gaussian) random number with mean 0 and std-dev 1.
 * Uses the Box-Muller transform: converts two uniform random numbers in (0, 1)
 * into a bell-curve sample so small weight tweaks happen often and huge jumps rarely.
 */
export function gaussianRandom() {
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Returns a human-readable label for parameter index 0..49 in a [5, 6, 2] network.
 * Example: "L1: Front -> H3" or "Bias: STEER"
 */
export function describeParameter(index, spreadDeg = 65) {
  const half = Math.round(spreadDeg / 2);
  const inNames = [`L${spreadDeg}°`, `L${half}°`, 'Front', `R${half}°`, `R${spreadDeg}°`];
  const outNames = ['STEER', 'SPEED'];

  if (index < 30) {
    const h = Math.floor(index / 5);
    const i = index % 5;
    return `W1: ${inNames[i]} -> H${h + 1}`;
  }
  if (index < 36) {
    return `Bias: H${index - 30 + 1}`;
  }
  if (index < 48) {
    const k = index - 36;
    const o = Math.floor(k / 6);
    const h = k % 6;
    return `W2: H${h + 1} -> ${outNames[o]}`;
  }
  return `Bias: ${outNames[index - 48] || 'OUT'}`;
}

export class NeuralNetwork {
  constructor(layerSizes = LAYER_SIZES) {
    this.layerSizes = [...layerSizes];
    this.weights = [];
    this.biases = [];
    this.activations = this.layerSizes.map((n) => new Array(n).fill(0));

    // Fault-injection masks & Gaussian sensor noise (used on Page 3 stress test)
    this.mutedInputs = new Array(this.layerSizes[0]).fill(false);
    this.mutedHidden = new Array(this.layerSizes[1]).fill(false);
    this.sensorNoise = 0; // Std-dev of Gaussian sensor jitter (0..0.25)

    this.randomize();
  }

  randomize() {
    this.weights = [];
    this.biases = [];
    for (let l = 0; l < this.layerSizes.length - 1; l++) {
      const inCount = this.layerSizes[l];
      const outCount = this.layerSizes[l + 1];
      const scale = Math.sqrt(2 / (inCount + outCount)) * 1.4;

      const wLayer = [];
      const bLayer = [];
      for (let j = 0; j < outCount; j++) {
        const row = [];
        for (let i = 0; i < inCount; i++) {
          row.push((Math.random() * 2 - 1) * scale);
        }
        wLayer.push(row);
        bLayer.push((Math.random() * 2 - 1) * 0.4);
      }
      this.weights.push(wLayer);
      this.biases.push(bLayer);
    }
  }

  /**
   * Forward pass: 5 sensor distances (0 = wall, 1 = clear) -> [steer, throttle] in [-1, 1].
   */
  forward(rawInputs) {
    const inputAct = new Array(this.layerSizes[0]);
    for (let i = 0; i < this.layerSizes[0]; i++) {
      let val = this.mutedInputs[i] ? 1.0 : rawInputs[i];
      if (!this.mutedInputs[i] && this.sensorNoise > 0) {
        val = Math.max(0, Math.min(1, val + gaussianRandom() * this.sensorNoise));
      }
      inputAct[i] = val;
    }
    this.activations[0] = inputAct;

    // Center sensor readings from [0, 1] into [-1, 1] for symmetric tanh activations
    let prev = inputAct.map((v) => v * 2 - 1);

    for (let l = 0; l < this.weights.length; l++) {
      const wLayer = this.weights[l];
      const bLayer = this.biases[l];
      const next = new Array(wLayer.length);

      for (let j = 0; j < wLayer.length; j++) {
        if (l === 0 && this.mutedHidden[j]) {
          next[j] = 0;
          continue;
        }
        let sum = bLayer[j];
        const row = wLayer[j];
        for (let i = 0; i < row.length; i++) {
          sum += prev[i] * row[i];
        }
        next[j] = Math.tanh(sum);
      }

      this.activations[l + 1] = next;
      prev = next;
    }

    return [prev[0], prev[1]];
  }

  toDNA() {
    const dna = [];
    for (let l = 0; l < this.weights.length; l++) {
      for (let j = 0; j < this.weights[l].length; j++) {
        for (let i = 0; i < this.weights[l][j].length; i++) {
          dna.push(this.weights[l][j][i]);
        }
      }
      for (let j = 0; j < this.biases[l].length; j++) {
        dna.push(this.biases[l][j]);
      }
    }
    return dna;
  }

  static fromDNA(dna, layerSizes = LAYER_SIZES) {
    const net = new NeuralNetwork(layerSizes);
    let idx = 0;
    for (let l = 0; l < net.weights.length; l++) {
      for (let j = 0; j < net.weights[l].length; j++) {
        for (let i = 0; i < net.weights[l][j].length; i++) {
          net.weights[l][j][i] = dna[idx++] ?? 0;
        }
      }
      for (let j = 0; j < net.biases[l].length; j++) {
        net.biases[l][j] = dna[idx++] ?? 0;
      }
    }
    return net;
  }

  clone() {
    const copy = NeuralNetwork.fromDNA(this.toDNA(), this.layerSizes);
    copy.mutedInputs = [...this.mutedInputs];
    copy.mutedHidden = [...this.mutedHidden];
    copy.sensorNoise = this.sensorNoise;
    return copy;
  }

  static crossover(parentA, parentB) {
    const dnaA = parentA.toDNA();
    const dnaB = parentB.toDNA();
    const child = new Array(dnaA.length);
    for (let i = 0; i < dnaA.length; i++) {
      const r = Math.random();
      if (r < 0.45) child[i] = dnaA[i];
      else if (r < 0.9) child[i] = dnaB[i];
      else child[i] = (dnaA[i] + dnaB[i]) * 0.5;
    }
    return NeuralNetwork.fromDNA(child, parentA.layerSizes);
  }

  mutate(rate = 0.14, strength = 0.35) {
    if (rate <= 0) return;
    const dna = this.toDNA();
    for (let i = 0; i < dna.length; i++) {
      if (Math.random() < rate) {
        dna[i] = Math.max(-4, Math.min(4, dna[i] + gaussianRandom() * strength));
      }
    }
    let idx = 0;
    for (let l = 0; l < this.weights.length; l++) {
      for (let j = 0; j < this.weights[l].length; j++) {
        for (let i = 0; i < this.weights[l][j].length; i++) {
          this.weights[l][j][i] = dna[idx++];
        }
      }
      for (let j = 0; j < this.biases[l].length; j++) {
        this.biases[l][j] = dna[idx++];
      }
    }
  }

  static dnaDistance(netA, netB) {
    const a = netA.toDNA();
    const b = netB.toDNA();
    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const d = a[i] - b[i];
      sum += d * d;
    }
    return Math.sqrt(sum / a.length);
  }
}
