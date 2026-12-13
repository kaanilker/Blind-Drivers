/**
 * mutationWind.js
 * Micro-Explorable #4 (Page 2):
 * "Mutation Wind" — 1 Parent Brain, 25 Mutated Offspring Trajectory Fan.
 *
 * Uses Common Random Numbers (25 fixed unit Gaussian noise vectors eps_i):
 * dragging sigma smoothly scales theta_parent + sigma * eps_i so the 25 paths
 * open like a continuous wind fan without random jitter!
 */

import { createTrack } from '../engine/track.js';
import { Car } from '../engine/physics.js';
import { gaussianRandom, NeuralNetwork } from '../engine/neuralNet.js';
import { buildHandWiredBrain } from '../engine/presets.js';
import { setupHiDPICanvas } from '../engine/renderer.js';
import { playClickTick } from '../engine/sound.js';

export function initMutationWind({ onDiscovery }) {
  const canvas = document.getElementById('p2-wind-canvas');
  const slider = document.getElementById('p2-wind-sigma');
  const sigmaVal = document.getElementById('p2-wind-sigma-val');
  const resampleBtn = document.getElementById('p2-wind-resample');
  const statsEl = document.getElementById('p2-wind-stats');
  if (!canvas || !slider) return;

  const track = createTrack('unseen-canyon');
  const parentBrain = buildHandWiredBrain(0.62, 0.22, 0.28);
  const parentDNA = parentBrain.toDNA();

  const W = 620;
  const H = 260;
  const viewX = 115;
  const viewY = 25;
  const viewW = 555;
  const viewH = 232;

  function toView(pt) {
    return {
      x: ((pt.x - viewX) / viewW) * W,
      y: ((pt.y - viewY) / viewH) * H,
    };
  }

  function simulateTrajectory(brain, maxTicks = 220) {
    const car = new Car(track, brain.clone());
    const pts = [{ x: car.x, y: car.y }];
    for (let t = 0; t < maxTicks && car.alive; t++) {
      car.step();
      if (t % 3 === 0) pts.push({ x: car.x, y: car.y });
    }
    pts.push({ x: car.x, y: car.y });
    return { pts, alive: car.alive, gates: car.totalGates };
  }

  // Pre-compute parent path once
  const parentRun = simulateTrajectory(parentBrain, 220);

  // Common Random Numbers: 25 fixed Gaussian direction vectors + sparse mutation masks
  let noiseBank = [];
  function sampleNoiseBank() {
    noiseBank = [];
    for (let i = 0; i < 25; i++) {
      const vec = new Array(parentDNA.length);
      for (let g = 0; g < parentDNA.length; g++) {
        vec[g] = Math.random() < 0.34 ? gaussianRandom() : 0;
      }
      noiseBank.push(vec);
    }
  }
  sampleNoiseBank();

  function runFan() {
    const sigma = parseFloat(slider.value);
    if (sigmaVal) sigmaVal.textContent = sigma.toFixed(2);

    const children = [];
    let betterCount = 0;
    let crashedCount = 0;

    for (let i = 0; i < 25; i++) {
      const eps = noiseBank[i];
      const childDNA = parentDNA.map((w, idx) =>
        Math.max(-4, Math.min(4, w + eps[idx] * sigma))
      );
      const childBrain = NeuralNetwork.fromDNA(childDNA);
      const res = simulateTrajectory(childBrain, 220);
      if (res.gates > parentRun.gates + 3) betterCount++;
      if (!res.alive) crashedCount++;
      children.push(res);
    }

    const ctx = setupHiDPICanvas(canvas, W, H);
    ctx.fillStyle = '#11141C';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(148,163,184,0.05)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 40) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += 40) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    const drawPoly = (pts) => {
      ctx.beginPath();
      pts.forEach((p, idx) => {
        const vp = toView(p);
        if (idx === 0) ctx.moveTo(vp.x, vp.y);
        else ctx.lineTo(vp.x, vp.y);
      });
      ctx.closePath();
    };

    ctx.save();
    ctx.beginPath();
    track.outerWall.forEach((p, idx) => {
      const vp = toView(p);
      if (idx === 0) ctx.moveTo(vp.x, vp.y);
      else ctx.lineTo(vp.x, vp.y);
    });
    ctx.closePath();
    for (let i = track.innerWall.length - 1; i >= 0; i--) {
      const vp = toView(track.innerWall[i]);
      if (i === track.innerWall.length - 1) ctx.moveTo(vp.x, vp.y);
      else ctx.lineTo(vp.x, vp.y);
    }
    ctx.closePath();
    ctx.fillStyle = '#1E2433';
    ctx.fill('evenodd');

    drawPoly(track.outerWall);
    ctx.strokeStyle = '#64748B';
    ctx.lineWidth = 2;
    ctx.stroke();
    drawPoly(track.innerWall);
    ctx.stroke();
    ctx.restore();

    children.forEach((res) => {
      const isBetter = res.gates > parentRun.gates + 3;
      ctx.save();
      ctx.beginPath();
      res.pts.forEach((p, idx) => {
        const vp = toView(p);
        if (idx === 0) ctx.moveTo(vp.x, vp.y);
        else ctx.lineTo(vp.x, vp.y);
      });
      ctx.strokeStyle = isBetter
        ? 'rgba(16, 185, 129, 0.88)'
        : res.alive
          ? 'rgba(245, 158, 11, 0.45)'
          : 'rgba(244, 63, 94, 0.44)';
      ctx.lineWidth = isBetter ? 2.3 : 1.4;
      ctx.stroke();

      if (!res.alive) {
        const end = toView(res.pts[res.pts.length - 1]);
        ctx.fillStyle = 'rgba(244, 63, 94, 0.8)';
        ctx.beginPath();
        ctx.arc(end.x, end.y, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    });

    ctx.save();
    ctx.beginPath();
    parentRun.pts.forEach((p, idx) => {
      const vp = toView(p);
      if (idx === 0) ctx.moveTo(vp.x, vp.y);
      else ctx.lineTo(vp.x, vp.y);
    });
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = '#F6F3EC';
    ctx.lineWidth = 2.4;
    ctx.stroke();
    ctx.restore();

    const sp = toView(track.startPos);
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
    ctx.fill();

    if (statsEl) {
      let verdict = '';
      if (sigma === 0) {
        verdict = 'Zero exploration: all 25 offspring follow the exact same frozen path.';
      } else if (sigma <= 0.48) {
        verdict = `Sweet spot: ${betterCount}/25 offspring discovered a farther line (green), while ${crashedCount}/25 crashed.`;
      } else {
        verdict = `Mutation overload: ${crashedCount}/25 crashed — excessive noise destroys steering faster than it improves it.`;
      }
      statsEl.textContent = verdict;
    }
  }

  slider.addEventListener('input', () => {
    playClickTick(520 + parseFloat(slider.value) * 260);
    onDiscovery?.('evolution');
    runFan();
  });

  resampleBtn?.addEventListener('click', () => {
    sampleNoiseBank();
    playClickTick(640);
    onDiscovery?.('evolution');
    runFan();
  });

  runFan();
}
