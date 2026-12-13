/**
 * page4_howitworks.js
 * PAGE 04 — HOW IT WORKS
 *   4.1 Draggable 2D Ray-Segment Intersection Lab
 *   4.2 Single Neuron & Live tanh(z) Activation Curve Playground
 *   4.3 UPGRADED: Breed REAL Evolved DNA (CHAMPION_DNA x ENDURANCE/OVAL) & Drive the Child Live
 *       on a mini test circuit + Click any child gene to flip its sign (* -1) live!
 */

import { describeParameter, gaussianRandom, NeuralNetwork } from '../engine/neuralNet.js';
import { CHAMPION_DNA, ENDURANCE_DNA, OVAL_SPECIALIST_DNA } from '../engine/presets.js';
import { createTrack, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/track.js';
import { Car } from '../engine/physics.js';
import {
  drawTrackScene,
  setupHiDPICanvas,
  sensorColor,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick } from '../engine/sound.js';
import { initTapeVsNet } from '../explorables/tapeVsNet.js';

export function initPage4({ isPageActive, onDiscovery }) {
  initWidget4_1_RaycastLab(isPageActive);
  initWidget4_2_NeuronTanhLab();
  initWidget4_3_BreedAndDriveLab(isPageActive, onDiscovery);
  initTapeVsNet({ isPageActive });
}

function initWidget4_1_RaycastLab(isPageActive) {
  const canvas = document.getElementById('p4-ray-canvas');
  if (!canvas) return;

  const eqT = document.getElementById('p4-ray-t');
  const eqU = document.getElementById('p4-ray-u');
  const eqNorm = document.getElementById('p4-ray-norm');
  const eqState = document.getElementById('p4-ray-state');

  const W = 540;
  const H = 310;
  const maxDist = 250;

  const handles = {
    car: { x: 110, y: 175 },
    tip: { x: 350, y: 145 },
    w1: { x: 310, y: 55 },
    w2: { x: 265, y: 265 },
  };

  let dragging = null;

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', (e) => {
    const p = toCanvas(e);
    for (const [key, h] of Object.entries(handles)) {
      if (Math.hypot(p.x - h.x, p.y - h.y) <= 18) {
        dragging = key;
        canvas.setPointerCapture(e.pointerId);
        canvas.style.cursor = 'grabbing';
        return;
      }
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = toCanvas(e);
    const pad = 20;

    if (dragging === 'car') {
      let dx = p.x - handles.car.x;
      let dy = p.y - handles.car.y;
      const minDx = Math.max(pad - handles.car.x, pad - handles.tip.x);
      const maxDx = Math.min(W - pad - handles.car.x, W - pad - handles.tip.x);
      const minDy = Math.max(pad - handles.car.y, pad - handles.tip.y);
      const maxDy = Math.min(H - pad - handles.car.y, H - pad - handles.tip.y);
      dx = Math.max(minDx, Math.min(maxDx, dx));
      dy = Math.max(minDy, Math.min(maxDy, dy));
      handles.car.x += dx;
      handles.car.y += dy;
      handles.tip.x += dx;
      handles.tip.y += dy;
    } else if (dragging === 'tip') {
      const cx = Math.max(pad, Math.min(W - pad, p.x));
      const cy = Math.max(pad, Math.min(H - pad, p.y));
      if (Math.hypot(cx - handles.car.x, cy - handles.car.y) >= 24) {
        handles.tip.x = cx;
        handles.tip.y = cy;
      }
    } else {
      handles[dragging].x = Math.max(pad, Math.min(W - pad, p.x));
      handles[dragging].y = Math.max(pad, Math.min(H - pad, p.y));
    }
    draw();
  });

  const endDrag = () => {
    dragging = null;
    canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function draw() {
    const ctx = setupHiDPICanvas(canvas, W, H);
    ctx.fillStyle = '#11141C';
    ctx.fillRect(0, 0, W, H);

    ctx.strokeStyle = 'rgba(148,163,184,0.06)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let x = 0; x <= W; x += 30) {
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
    }
    for (let y = 0; y <= H; y += 30) {
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
    }
    ctx.stroke();

    const O = handles.car;
    const rawDx = handles.tip.x - O.x;
    const rawDy = handles.tip.y - O.y;
    const rawLen = Math.hypot(rawDx, rawDy) || 1;
    const dx = rawDx / rawLen;
    const dy = rawDy / rawLen;
    const maxEndX = O.x + dx * maxDist;
    const maxEndY = O.y + dy * maxDist;

    const A = handles.w1;
    const B = handles.w2;
    const sx = B.x - A.x;
    const sy = B.y - A.y;
    const denom = dx * sy - dy * sx;
    let t = null;
    let u = null;
    let isHit = false;

    if (Math.abs(denom) > 1e-6) {
      const qpx = A.x - O.x;
      const qpy = A.y - O.y;
      t = (qpx * sy - qpy * sx) / denom;
      u = (qpx * dy - qpy * dx) / denom;
      isHit = t >= 0 && t <= maxDist && u >= 0 && u <= 1;
    }

    const hitDist = isHit ? t : maxDist;
    const norm = hitDist / maxDist;
    const hitX = O.x + dx * hitDist;
    const hitY = O.y + dy * hitDist;

    ctx.save();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(O.x, O.y);
    ctx.lineTo(maxEndX, maxEndY);
    ctx.stroke();
    ctx.restore();

    ctx.strokeStyle = '#94A3B8';
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(A.x, A.y);
    ctx.lineTo(B.x, B.y);
    ctx.stroke();

    ctx.strokeStyle = sensorColor(norm, 0.95);
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(O.x, O.y);
    ctx.lineTo(hitX, hitY);
    ctx.stroke();

    if (isHit) {
      ctx.fillStyle = sensorColor(norm, 1);
      ctx.beginPath();
      ctx.arc(hitX, hitY, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    const drawHandle = (pt, color, text) => {
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 7.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#11141C';
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.fillText(text, pt.x, pt.y - 13);
    };

    drawHandle(O, '#F59E0B', 'Car O');
    drawHandle(handles.tip, '#38BDF8', 'Aim');
    drawHandle(A, '#E2E8F0', 'Wall A');
    drawHandle(B, '#E2E8F0', 'Wall B');

    if (eqT) eqT.textContent = t === null ? 'parallel' : `${t.toFixed(1)} px`;
    if (eqU) eqU.textContent = u === null ? '--' : u.toFixed(2);
    if (eqNorm) eqNorm.textContent = norm.toFixed(2);
    if (eqState) {
      eqState.textContent = isHit
        ? `INTERSECT (0 <= t <= ${maxDist} and 0 <= u <= 1)`
        : 'CLEAR ROAD (no hit within sensor range)';
      eqState.className = isHit ? 'text-xs font-mono text-amber-700 font-semibold' : 'text-xs font-mono text-emerald-700 font-semibold';
    }
  }

  draw();
  window.addEventListener('hashchange', () => {
    if (isPageActive()) draw();
  });
}

function initWidget4_2_NeuronTanhLab() {
  const curveCanvas = document.getElementById('p4-tanh-canvas');
  const inputsBox = document.getElementById('p4-neuron-controls');
  const sumEl = document.getElementById('p4-neuron-z');
  const outEl = document.getElementById('p4-neuron-y');
  const biasSlider = document.getElementById('p4-neuron-bias');
  const biasVal = document.getElementById('p4-neuron-bias-val');
  if (!curveCanvas || !inputsBox) return;

  const state = {
    x: [0.25, 0.45, 0.7, 0.85, 0.95],
    w: [-1.4, -0.8, 0.1, 0.8, 1.4],
    b: 0.0,
  };
  const names = ['L 65°', 'L 32°', 'Front', 'R 32°', 'R 65°'];

  inputsBox.innerHTML = '';
  for (let i = 0; i < 5; i++) {
    const row = document.createElement('div');
    row.className = 'grid grid-cols-12 items-center gap-2 text-xs font-mono py-1.5 border-b border-zinc-200/70';
    row.innerHTML = `
      <span class="col-span-2 text-zinc-700 font-semibold">${names[i]}</span>
      <div class="col-span-5 flex items-center gap-1.5">
        <span class="text-zinc-400">x</span>
        <input data-x="${i}" type="range" min="0" max="1" step="0.05" value="${state.x[i]}" class="flex-1 studio-slider" />
        <span data-xv="${i}" class="w-8 text-right text-zinc-700">${state.x[i].toFixed(2)}</span>
      </div>
      <div class="col-span-5 flex items-center gap-1.5">
        <span class="text-zinc-400">w</span>
        <input data-w="${i}" type="range" min="-2.5" max="2.5" step="0.1" value="${state.w[i]}" class="flex-1 studio-slider" />
        <span data-wv="${i}" class="w-9 text-right text-[#c23b18] font-semibold">${state.w[i] >= 0 ? '+' : ''}${state.w[i].toFixed(1)}</span>
      </div>
    `;
    inputsBox.appendChild(row);
  }

  inputsBox.addEventListener('input', (e) => {
    const t = e.target;
    if (t.dataset.x !== undefined) {
      const i = Number(t.dataset.x);
      state.x[i] = parseFloat(t.value);
      inputsBox.querySelector(`[data-xv="${i}"]`).textContent = state.x[i].toFixed(2);
    } else if (t.dataset.w !== undefined) {
      const i = Number(t.dataset.w);
      state.w[i] = parseFloat(t.value);
      inputsBox.querySelector(`[data-wv="${i}"]`).textContent = `${state.w[i] >= 0 ? '+' : ''}${state.w[i].toFixed(1)}`;
    }
    updateCurve();
  });

  biasSlider?.addEventListener('input', () => {
    state.b = parseFloat(biasSlider.value);
    if (biasVal) biasVal.textContent = `${state.b >= 0 ? '+' : ''}${state.b.toFixed(2)}`;
    updateCurve();
  });

  function updateCurve() {
    let z = state.b;
    for (let i = 0; i < 5; i++) {
      z += (state.x[i] * 2 - 1) * state.w[i];
    }
    const y = Math.tanh(z);

    if (sumEl) sumEl.textContent = `${z >= 0 ? '+' : ''}${z.toFixed(2)}`;
    if (outEl) {
      outEl.textContent = `${y >= 0 ? '+' : ''}${y.toFixed(3)}`;
      outEl.className = `text-xl font-mono font-bold ${y >= 0 ? 'text-emerald-700' : 'text-rose-600'}`;
    }

    const W = 420;
    const H = 220;
    const ctx = setupHiDPICanvas(curveCanvas, W, H);
    ctx.fillStyle = '#11141C';
    ctx.fillRect(0, 0, W, H);

    const pad = 28;
    const cx = W / 2;
    const cy = H / 2;
    const sx = (W - pad * 2) / 8;
    const sy = (H - pad * 2) / 2.2;

    ctx.strokeStyle = '#334155';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, cy);
    ctx.lineTo(W - pad, cy);
    ctx.moveTo(cx, pad);
    ctx.lineTo(cx, H - pad);
    ctx.stroke();

    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
    ctx.beginPath();
    ctx.moveTo(pad, cy - sy);
    ctx.lineTo(W - pad, cy - sy);
    ctx.moveTo(pad, cy + sy);
    ctx.lineTo(W - pad, cy + sy);
    ctx.stroke();
    ctx.restore();

    ctx.beginPath();
    for (let px = pad; px <= W - pad; px += 2) {
      const zv = (px - cx) / sx;
      const py = cy - Math.tanh(zv) * sy;
      if (px === pad) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.strokeStyle = '#38BDF8';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    const clampedZ = Math.max(-4, Math.min(4, z));
    const mx = cx + clampedZ * sx;
    const my = cy - y * sy;

    ctx.strokeStyle = 'rgba(232, 80, 40, 0.5)';
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.moveTo(mx, cy);
    ctx.lineTo(mx, my);
    ctx.lineTo(cx, my);
    ctx.stroke();
    ctx.setLineDash([]);

    ctx.fillStyle = '#E85028';
    ctx.beginPath();
    ctx.arc(mx, my, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '500 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText('+1.0 (Full Right / Accel)', pad + 2, cy - sy - 5);
    ctx.fillText('-1.0 (Full Left / Brake)', pad + 2, cy + sy + 11);
  }

  updateCurve();
}

/**
 * Widget 4.3 UPGRADED:
 * Breeds REAL evolved CHAMPION_DNA x (ENDURANCE_DNA or OVAL_SPECIALIST_DNA),
 * immediately drives the child on a live mini circuit, and lets you CLICK ANY GENE
 * in the child DNA to flip its sign (* -1) and sabotage its driving live!
 */
function initWidget4_3_BreedAndDriveLab(isPageActive, onDiscovery) {
  const parentAEl = document.getElementById('p4-dna-a');
  const parentBEl = document.getElementById('p4-dna-b');
  const childEl = document.getElementById('p4-dna-child');
  const parentBSelect = document.getElementById('p4-parent-b-select');
  const breedBtn = document.getElementById('p4-breed-btn');
  const mutSlider = document.getElementById('p4-breed-mut');
  const mutVal = document.getElementById('p4-breed-mut-val');
  const statsEl = document.getElementById('p4-breed-stats');
  const geneNoteEl = document.getElementById('p4-gene-note');
  const driveCanvas = document.getElementById('p4-child-canvas');
  const childStatusEl = document.getElementById('p4-child-status');
  if (!parentAEl || !parentBEl || !childEl) return;

  const track = createTrack('unseen-monza');
  const sparks = new SparkSystem();
  let childDNA = [...CHAMPION_DNA];
  let childMeta = [];
  let childBrain = NeuralNetwork.fromDNA(childDNA);
  let childCar = new Car(track, childBrain, { recordTrail: true, color: '#F59E0B' });

  function getParentB() {
    return parentBSelect?.value === 'oval' ? OVAL_SPECIALIST_DNA : ENDURANCE_DNA;
  }

  function paintStaticBar(container, vals) {
    container.innerHTML = '';
    vals.forEach((v, idx) => {
      const cell = document.createElement('div');
      const mag = Math.min(1, Math.abs(v) / 2.2);
      cell.className = 'h-5 rounded-[2px]';
      cell.style.backgroundColor =
        v >= 0
          ? `rgba(16, 185, 129, ${(0.18 + mag * 0.82).toFixed(2)})`
          : `rgba(244, 63, 94, ${(0.18 + mag * 0.82).toFixed(2)})`;
      cell.title = `${describeParameter(idx)}: ${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
      container.appendChild(cell);
    });
  }

  function paintChildBar() {
    childEl.innerHTML = '';
    childDNA.forEach((v, idx) => {
      const m = childMeta[idx] || { source: 'A', mutated: false, flipped: false };
      const cell = document.createElement('button');
      cell.type = 'button';
      const mag = Math.min(1, Math.abs(v) / 2.2);
      cell.className = `h-6 rounded-[3px] cursor-pointer transition-transform hover:scale-110 ${
        m.flipped
          ? 'ring-2 ring-sky-400'
          : m.mutated
            ? 'ring-2 ring-amber-400'
            : ''
      }`;
      cell.style.backgroundColor =
        v >= 0
          ? `rgba(16, 185, 129, ${(0.18 + mag * 0.82).toFixed(2)})`
          : `rgba(244, 63, 94, ${(0.18 + mag * 0.82).toFixed(2)})`;

      const label = `${describeParameter(idx)} = ${v >= 0 ? '+' : ''}${v.toFixed(2)} (${m.source}${m.mutated ? ', mutated' : ''}${m.flipped ? ', FLIPPED' : ''})`;
      cell.title = `${label} — click to flip sign (* -1)`;

      cell.addEventListener('click', () => {
        childDNA[idx] = -childDNA[idx];
        childMeta[idx].flipped = !childMeta[idx].flipped;
        childBrain = NeuralNetwork.fromDNA(childDNA);
        childCar.brain = childBrain;
        playClickTick(childDNA[idx] >= 0 ? 720 : 420);
        if (geneNoteEl) {
          geneNoteEl.textContent = `Flipped ${describeParameter(idx)} -> ${childDNA[idx] >= 0 ? '+' : ''}${childDNA[idx].toFixed(2)} live!`;
        }
        onDiscovery?.('architect');
        paintChildBar();
      });

      childEl.appendChild(cell);
    });
  }

  function spawnChildCar() {
    childBrain = NeuralNetwork.fromDNA(childDNA);
    childCar = new Car(track, childBrain, { recordTrail: true, color: '#F59E0B' });
  }

  function breed() {
    const dnaA = CHAMPION_DNA;
    const dnaB = getParentB();
    paintStaticBar(parentAEl, dnaA);
    paintStaticBar(parentBEl, dnaB);

    const rate = Number(mutSlider?.value || 14) / 100;
    let fromA = 0, fromB = 0, blended = 0, mutated = 0;
    childDNA = [];
    childMeta = [];

    for (let i = 0; i < 50; i++) {
      const r = Math.random();
      let val, source;
      if (r < 0.45) {
        val = dnaA[i];
        source = 'Parent A';
        fromA++;
      } else if (r < 0.9) {
        val = dnaB[i];
        source = 'Parent B';
        fromB++;
      } else {
        val = (dnaA[i] + dnaB[i]) * 0.5;
        source = 'Blend';
        blended++;
      }

      let isMut = false;
      if (Math.random() < rate) {
        val = Math.max(-3.5, Math.min(3.5, val + gaussianRandom() * 0.4));
        isMut = true;
        mutated++;
      }
      childDNA.push(val);
      childMeta.push({ source, mutated: isMut, flipped: false });
    }

    paintChildBar();
    spawnChildCar();

    if (statsEl) {
      statsEl.textContent = `${fromA} from A · ${fromB} from B · ${blended} blend · ${mutated} Gaussian-mutated`;
    }
    if (geneNoteEl) {
      geneNoteEl.textContent = 'Click any tile above to flip its sign (* -1) while the child drives!';
    }
  }

  mutSlider?.addEventListener('input', () => {
    if (mutVal) mutVal.textContent = `${mutSlider.value}%`;
    breed();
  });
  parentBSelect?.addEventListener('change', breed);
  breedBtn?.addEventListener('click', () => {
    playClickTick(620);
    onDiscovery?.('architect');
    breed();
  });

  breed();

  let visible = false;
  if (driveCanvas) {
    new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(driveCanvas);
  }
  let deadPause = 0;

  function frame() {
    if (driveCanvas && isPageActive() && visible) {
      if (childCar.alive) {
        for (let s = 0; s < 2; s++) {
          childCar.step();
          sparks.trackCars([childCar], false);
        }
        deadPause = 0;
      } else {
        deadPause++;
        if (deadPause > 55) {
          spawnChildCar();
          deadPause = 0;
        }
      }

      if (childStatusEl) {
        childStatusEl.textContent = childCar.alive
          ? `Driving live · ${Math.round(childCar.lapProgressPercent)}%`
          : `Crashed at ${Math.round(childCar.lapProgressPercent)}% — respawning...`;
        childStatusEl.className = childCar.alive
          ? 'text-xs font-mono text-emerald-700 font-semibold'
          : 'text-xs font-mono text-rose-600 font-semibold';
      }

      const ctx = setupHiDPICanvas(driveCanvas, WORLD_WIDTH, WORLD_HEIGHT);
      drawTrackScene(ctx, track, [childCar], {
        focusCar: childCar,
        focusColor: '#F59E0B',
        showDead: false,
        showSectors: false,
        sparks,
      });
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
