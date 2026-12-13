/**
 * presets.js
 * Three 100% independent 50-parameter 13-neuron brains evolved by our Neuroevolution engine:
 *   - CHAMPION_DNA:        Independent generalist lineage (DNA distance 1.21 from Endurance!)
 *   - ENDURANCE_DNA:       Independent smooth endurance lineage (survives all unseen circuits)
 *   - OVAL_SPECIALIST_DNA: Trained ONLY on Left-Turn Speedway (310% on Oval, crashes at first right turn!)
 * Plus a fragile linear hand-wired reflex baseline for Page 1.2 & Page 3 comparison.
 */

import { NeuralNetwork } from './neuralNet.js';

export const CHAMPION_DNA = [
  -0.3403, -1.3179, 0.1165, 0.1809, -0.0483, 0.0036, 0.0601, 0.2349, 0.0204, -0.3217,
  1.2668, 1.2918, -0.0294, -2.169, -0.5354, -0.9497, 0.305, 1.0481, -0.7228, -0.226,
  -0.9799, -1.6443, -1.0311, -0.5478, -0.5132, -0.5768, -1.0127, 1.679, 0.6588, -0.259,
  -0.2499, -0.3933, 0.221, 0.8036, -0.1998, 0.3931, 1.8478, 0.0011, -1.7227, -0.1704,
  0.1175, 1.5663, 0.1901, 0.5899, 0.4396, 1.5725, 0.0116, 1.9252, -0.2218, 1.5922,
];

export const ENDURANCE_DNA = [
  0.5272, 0.6228, 0.1229, -0.706, 0.4597, -0.1098, -0.1597, -0.9562, 2.1101, 0.8304,
  -0.0443, 0.7543, -0.7853, -2.6791, -0.5992, 0.1389, 0.64, 0.6905, -1.2641, -0.2218,
  -0.0539, -0.0169, -1.4519, 0.1149, 0.6868, -1.1619, -0.1664, -1.2905, -0.5405, -0.7432,
  -0.0894, -0.6626, -0.3135, 0.1782, -1.2888, -0.2629, -0.9799, 1.0498, -3.1097, -0.9923,
  0.1421, -0.8284, 0.1845, -0.6611, -0.1976, -0.5795, -2.482, 0.628, 1.8301, 1.2147,
];

export const OVAL_SPECIALIST_DNA = [
  -0.217, -0.1361, 0.058, 0.6467, -0.4147, 0.2698, 0.607, 0.1496, -1.1969, -0.5471,
  -0.2529, -0.1362, 1.4367, -0.4497, 0.5223, 0.4685, 0.3319, -1.0621, -0.1497, 0.0127,
  0.4785, 0.0595, 0.934, -0.467, -0.3636, -0.0199, -0.4683, -0.297, -0.0887, 0.0306,
  -0.5909, 0.3522, 0.2532, 0.1575, 0.293, -0.6979, 0.6083, -1.1085, 0.3249, -0.4394,
  -0.48, 0.8711, -0.6, -0.0278, 0.882, -1.3569, 1.3611, 0.7433, -0.1835, 0.7938,
];

export function getChampionBrain() {
  return NeuralNetwork.fromDNA(CHAMPION_DNA);
}

export function getEnduranceBrain() {
  return NeuralNetwork.fromDNA(ENDURANCE_DNA);
}

export function getOvalSpecialistBrain() {
  return NeuralNetwork.fromDNA(OVAL_SPECIALIST_DNA);
}

/**
 * Simple human-wired linear reflex baseline:
 * Handles wide sweeping corners nicely, but under-steers and carries too much speed
 * through tight chicanes (Narrow Canyon / Alpine Switchbacks) unless tuned carefully,
 * illustrating why nonlinear evolved networks outperform naive hand-crafted rules.
 */
export function buildHandWiredBrain(outerStrength = 0.55, innerStrength = 0.2, brakeStrength = 0.25) {
  const net = new NeuralNetwork();
  for (let l = 0; l < net.weights.length; l++) {
    for (let j = 0; j < net.weights[l].length; j++) {
      net.biases[l][j] = 0;
      for (let i = 0; i < net.weights[l][j].length; i++) {
        net.weights[l][j][i] = 0;
      }
    }
  }

  net.weights[0][0][0] = 1.1; // H1 = L outer
  net.weights[0][1][4] = 1.1; // H2 = R outer
  net.weights[0][2][1] = 1.0; // H3 = L inner
  net.weights[0][3][3] = 1.0; // H4 = R inner
  net.weights[0][4][2] = 1.1; // H5 = Front
  net.weights[0][5][2] = 0.2; // H6 = minor bias node

  net.weights[1][0][0] = -outerStrength;
  net.weights[1][0][1] = outerStrength;
  net.weights[1][0][2] = -innerStrength;
  net.weights[1][0][3] = innerStrength;

  net.weights[1][1][4] = brakeStrength;
  net.biases[1][1] = 0.75; // Fast cruise speed -> fragile in tight chicanes!

  return net;
}
