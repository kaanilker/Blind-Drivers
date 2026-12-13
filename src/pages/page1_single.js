/**
 * page1_single.js
 * PAGE 01 — SINGLE CAR
 *   1.0 Hero Live Hook: Drop Obstacles in Front of a Blind Car (heroDodge.js)
 *   1.1 Manual Blindfold Drive (F1 kerbs, turning wheels, brake lights, sparks, Blindfold sonar ping)
 *   1.2 Inline Scrubbed Numbers & Blind-Spot Diagram (blindSpotScrub.js)
 *   1.3 Direct 13-Neuron Explorer + 4x Corner Microscope & Live Policy Field (cornerMicroscope.js)
 *   1.4 Single-Car (1+1) Hill-Climbing Trainer vs. Ghost Path
 */

import { createTrack, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/track.js';
import { Car } from '../engine/physics.js';
import { NeuralNetwork } from '../engine/neuralNet.js';
import { SingleCarTrainer } from '../engine/evolution.js';
import { buildHandWiredBrain, getChampionBrain } from '../engine/presets.js';
import {
  drawAttemptChart,
  drawNeuralNetwork,
  drawTrackScene,
  hitTestNeuron,
  sensorColor,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playBlindfoldPing, playClickTick, playMilestoneChime } from '../engine/sound.js';
import { initHeroDodge } from '../explorables/heroDodge.js';
import { initBlindSpotScrub } from '../explorables/blindSpotScrub.js';
import { createCornerMicroscope } from '../explorables/cornerMicroscope.js';

export function initPage1({ isPageActive, onSaveBrain, onDiscovery }) {
  initHeroDodge({ isPageActive, onDiscovery });
  initStage1_1_BlindDrive(isPageActive, onDiscovery);
  initBlindSpotScrub();
  initStage1_2_SynapseExplorer(isPageActive, onDiscovery);
  initStage1_3_SoloTrainer(isPageActive, onSaveBrain);
}

function formatTime(ticks) {
  return `${(ticks / 60).toFixed(1)}s`;
}

/**
 * STAGE 1.1: Manual Blindfold Driving on a Long Multi-Sector Circuit
 */
function initStage1_1_BlindDrive(isPageActive, onDiscovery) {
  const canvas = document.getElementById('p1-drive-canvas');
  if (!canvas) return;

  const trackSelect = document.getElementById('p1-drive-track');
  const blindBtn = document.getElementById('p1-drive-blindfold');
  const resetBtn = document.getElementById('p1-drive-reset');
  const spreadSlider = document.getElementById('p1-drive-spread');
  const rangeSlider = document.getElementById('p1-drive-range');
  const spreadVal = document.getElementById('p1-drive-spread-val');
  const rangeVal = document.getElementById('p1-drive-range-val');

  const statusEl = document.getElementById('p1-drive-status');
  const progressEl = document.getElementById('p1-drive-progress');
  const sectorEl = document.getElementById('p1-drive-sector');
  const timerEl = document.getElementById('p1-drive-timer');
  const bestBlindEl = document.getElementById('p1-drive-best-blind');
  const crashesEl = document.getElementById('p1-drive-crashes');
  const sensorBarsEl = document.getElementById('p1-drive-sensors');

  let track = createTrack('grand-alpha');
  let spreadDeg = 65;
  let rangePx = 185;
  let blindfold = false;
  let pureBlindRun = false;
  let bestBlindPct = 0;
  let crashCount = 0;
  const sparks = new SparkSystem();

  let car = new Car(track, null, {
    isManual: true,
    recordTrail: true,
    sensorSpreadDeg: spreadDeg,
    sensorRange: rangePx,
    color: '#38BDF8',
  });

  const keys = { left: false, right: false, up: false, down: false };
  const clearKeys = () => {
    keys.left = false;
    keys.right = false;
    keys.up = false;
    keys.down = false;
  };

  window.addEventListener('blur', clearKeys);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) clearKeys();
  });

  const bindHold = (id, key) => {
    const el = document.getElementById(id);
    if (!el) return;
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      keys[key] = true;
    });
    const up = () => (keys[key] = false);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointerleave', up);
    el.addEventListener('pointercancel', up);
  };
  bindHold('p1-key-up', 'up');
  bindHold('p1-key-down', 'down');
  bindHold('p1-key-left', 'left');
  bindHold('p1-key-right', 'right');

  window.addEventListener('keydown', (e) => {
    if (!isPageActive()) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const rect = canvas.getBoundingClientRect();
    const inView = rect.top < window.innerHeight * 0.9 && rect.bottom > window.innerHeight * 0.1;
    if (!inView) return;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
      if (e.key.startsWith('Arrow')) e.preventDefault();
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = true;
    }
    if (e.key === 'r' || e.key === 'R') resetCar();
  });

  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
  });

  function resetCar() {
    clearKeys();
    car = new Car(track, null, {
      isManual: true,
      recordTrail: true,
      sensorSpreadDeg: spreadDeg,
      sensorRange: rangePx,
      color: '#38BDF8',
    });
    pureBlindRun = blindfold;
    if (progressEl) progressEl.textContent = '0%';
    if (sectorEl) sectorEl.textContent = 'S1 / 4';
    if (timerEl) timerEl.textContent = '0.0s';
    if (statusEl) {
      statusEl.textContent = blindfold
        ? 'Pure Blindfold Run — steer with 5 sonar rays only'
        : 'Ready — hold W / Up to drive';
      statusEl.className = 'text-xs font-mono text-sky-700';
    }
  }

  trackSelect?.addEventListener('change', () => {
    track = createTrack(trackSelect.value);
    bestBlindPct = 0;
    crashCount = 0;
    if (bestBlindEl) bestBlindEl.textContent = '0%';
    if (crashesEl) crashesEl.textContent = '0';
    resetCar();
  });

  blindBtn?.addEventListener('click', () => {
    blindfold = !blindfold;
    playClickTick(blindfold ? 640 : 480);
    blindBtn.textContent = blindfold ? 'Show Track Walls' : 'Enable Blindfold Mode';
    blindBtn.classList.toggle('bg-zinc-900', blindfold);
    blindBtn.classList.toggle('text-white', blindfold);
    blindBtn.classList.toggle('bg-white', !blindfold);
    blindBtn.classList.toggle('text-zinc-800', !blindfold);

    if (!blindfold) {
      pureBlindRun = false;
      if (statusEl && car.alive) {
        statusEl.textContent = 'Walls visible (reset while blindfolded for an official blind record)';
        statusEl.className = 'text-xs font-mono text-zinc-500';
      }
    } else if (car.totalGates === 0) {
      pureBlindRun = true;
      if (statusEl && car.alive) {
        statusEl.textContent = 'Pure Blindfold Run — steer with 5 sonar rays only';
        statusEl.className = 'text-xs font-mono text-amber-700 font-semibold';
      }
    } else {
      pureBlindRun = false;
      if (statusEl && car.alive) {
        statusEl.textContent = 'Blindfold ON mid-lap — press R to start an official record';
        statusEl.className = 'text-xs font-mono text-amber-700';
      }
    }
  });

  resetBtn?.addEventListener('click', resetCar);

  const labelEls = [];
  function updateSensorBarLabels() {
    const half = Math.round(spreadDeg / 2);
    const names = [`L ${spreadDeg}°`, `L ${half}°`, 'Front', `R ${half}°`, `R ${spreadDeg}°`];
    labelEls.forEach((el, i) => {
      if (el) el.textContent = names[i];
    });
  }

  spreadSlider?.addEventListener('input', () => {
    spreadDeg = Number(spreadSlider.value);
    car.sensorSpreadDeg = spreadDeg;
    car.updateSensors();
    if (spreadVal) spreadVal.textContent = `${spreadDeg}°`;
    updateSensorBarLabels();
  });

  rangeSlider?.addEventListener('input', () => {
    rangePx = Number(rangeSlider.value);
    car.sensorRange = rangePx;
    car.updateSensors();
    if (rangeVal) rangeVal.textContent = `${rangePx}px`;
  });

  const fills = [];
  const nums = [];
  if (sensorBarsEl) {
    sensorBarsEl.innerHTML = '';
    for (let i = 0; i < 5; i++) {
      const row = document.createElement('div');
      row.className = 'flex items-center gap-2 text-xs font-mono';
      row.innerHTML = `
        <span class="w-12 text-zinc-600 shrink-0"></span>
        <div class="flex-1 h-2 bg-zinc-200 rounded-full overflow-hidden">
          <div class="h-full rounded-full" style="width:100%;background:#10b981;"></div>
        </div>
        <span class="w-10 text-right text-zinc-800 tabular-nums">1.00</span>
      `;
      sensorBarsEl.appendChild(row);
      labelEls.push(row.querySelector('span:first-child'));
      fills.push(row.querySelector('div > div'));
      nums.push(row.querySelector('span:last-child'));
    }
    updateSensorBarLabels();
  }

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(canvas);

  function frame() {
    if (isPageActive() && visible) {
      if (car.alive) {
        const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
        const throttle = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
        car.step({ steer, throttle });
        sparks.trackCars([car], true);

        // Blindfold sonar ping while moving
        if (blindfold && Math.abs(car.speed) > 0.3 && car.sensors.length) {
          const minNorm = Math.min(...car.sensors.map((s) => s.norm));
          playBlindfoldPing(minNorm);
        }

        const pct = Math.round(car.lapProgressPercent);
        if (pureBlindRun && blindfold && pct > bestBlindPct) {
          bestBlindPct = pct;
          if (bestBlindEl) bestBlindEl.textContent = `${bestBlindPct}%`;
          if (bestBlindPct >= 15) onDiscovery?.('blindfold');
        }
        if (progressEl) progressEl.textContent = `${pct}%`;
        if (sectorEl) sectorEl.textContent = `S${car.sector} / 4`;
        if (timerEl) timerEl.textContent = formatTime(car.age);

        if (!car.alive) {
          crashCount++;
          if (crashesEl) crashesEl.textContent = String(crashCount);
          if (statusEl) {
            statusEl.textContent = `Wall impact at ${pct}% (Sector ${car.sector}) — Press R to reset`;
            statusEl.className = 'text-xs font-mono text-rose-600 font-semibold';
          }
        }
      }

      for (let i = 0; i < 5; i++) {
        const s = car.sensors[i];
        if (s && fills[i]) {
          fills[i].style.width = `${Math.round(s.norm * 100)}%`;
          fills[i].style.backgroundColor = sensorColor(s.norm, 1);
          nums[i].textContent = s.norm.toFixed(2);
        }
      }

      const ctx = setupHiDPICanvas(canvas, WORLD_WIDTH, WORLD_HEIGHT);
      drawTrackScene(ctx, track, [car], {
        blindfold,
        focusCar: car,
        focusColor: '#38BDF8',
        showDead: false,
        sparks,
      });
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

/**
 * STAGE 1.2: Direct 13-Neuron Synapse Explorer + 4x Corner Microscope & Policy Field!
 */
function initStage1_2_SynapseExplorer(isPageActive, onDiscovery) {
  const trackCanvas = document.getElementById('p1-wire-track');
  const microCanvas = document.getElementById('p1-micro-canvas');
  const netCanvas = document.getElementById('p1-wire-net');
  if (!trackCanvas || !netCanvas) return;

  const modeMicroBtn = document.getElementById('p1-mode-micro');
  const modeFullBtn = document.getElementById('p1-mode-full');
  const fieldToggle = document.getElementById('p1-field-toggle');
  const presetReflexBtn = document.getElementById('p1-wire-reflex');
  const presetChampBtn = document.getElementById('p1-wire-champ');
  const presetRandomBtn = document.getElementById('p1-wire-random');
  const restartBtn = document.getElementById('p1-wire-restart');
  const inspectorTitle = document.getElementById('p1-wire-node-title');
  const inspectorBody = document.getElementById('p1-wire-sliders');
  const attribBox = document.getElementById('p1-wire-attrib');
  const lapPctEl = document.getElementById('p1-wire-pct');
  const spreadSlider = document.getElementById('p1-wire-spread');
  const spreadVal = document.getElementById('p1-wire-spread-val');

  const track = createTrack('unseen-canyon');
  const sparks = new SparkSystem();
  let brain = buildHandWiredBrain();
  let spreadDeg = 65;
  let viewMode = 'micro';
  let car = new Car(track, brain, { sensorSpreadDeg: spreadDeg, recordTrail: true, color: '#F59E0B' });
  let selectedNode = { layer: 2, index: 0 };

  function renderSteeringAttribution(activeBrain) {
    if (!attribBox || !activeBrain || activeBrain.layerSizes.length < 3) return;
    const hAct = activeBrain.activations[1] || [];
    const wSteer = activeBrain.weights[1]?.[0] || [];
    const outSteer = activeBrain.activations[2]?.[0] ?? 0;

    let html = `<div class="flex items-center justify-between text-[10px] font-mono text-zinc-500 mb-1.5">
      <span>STEERING ATTRIBUTION (act × w)</span>
      <span class="font-bold ${outSteer > 0.08 ? 'text-[#c23b18]' : outSteer < -0.08 ? 'text-sky-700' : 'text-emerald-700'}">STEER = ${outSteer >= 0 ? '+' : ''}${outSteer.toFixed(2)}</span>
    </div><div class="grid grid-cols-6 gap-1">`;

    for (let h = 0; h < 6; h++) {
      const contrib = (hAct[h] || 0) * (wSteer[h] || 0);
      const pct = Math.min(100, Math.round((Math.abs(contrib) / 1.8) * 100));
      const pos = contrib >= 0;
      const isSelectedH = selectedNode.layer === 1 && selectedNode.index === h;
      html += `<div class="rounded bg-white border ${isSelectedH ? 'border-[#e85028]' : 'border-[#e3ddd2]'} p-1 text-center">
        <div class="text-[9px] font-mono font-bold text-zinc-600">H${h + 1}</div>
        <div class="h-1.5 w-full bg-zinc-200 rounded-full overflow-hidden my-1">
          <div class="h-full ${pos ? 'bg-[#e85028]' : 'bg-sky-500'}" style="width:${pct}%"></div>
        </div>
        <div class="text-[9px] font-mono tabular-nums ${pos ? 'text-[#c23b18]' : 'text-sky-700'}">${contrib >= 0 ? '+' : ''}${contrib.toFixed(2)}</div>
      </div>`;
    }
    html += '</div>';
    attribBox.innerHTML = html;
  }

  const microscope = createCornerMicroscope({
    canvas: microCanvas,
    getBrain: () => brain,
    getSpreadDeg: () => spreadDeg,
    onDiscovery,
    onPoseEval: (activeBrain) => {
      renderSteeringAttribution(activeBrain);
      const nCtx = setupHiDPICanvas(netCanvas, 360, 235);
      drawNeuralNetwork(nCtx, activeBrain, 360, 235, {
        selectedNode,
        spreadDeg,
        interactiveHint: 'Click H1..H6 for Neuron X-Ray · Click STEER for Policy Field',
      });
    },
  });

  function setViewMode(mode) {
    viewMode = mode;
    const isMicro = mode === 'micro';
    microCanvas?.classList.toggle('hidden', !isMicro);
    trackCanvas?.classList.toggle('hidden', isMicro);
    fieldToggle?.parentElement?.classList.toggle('hidden', !isMicro);

    modeMicroBtn?.classList.toggle('bg-zinc-900', isMicro);
    modeMicroBtn?.classList.toggle('text-white', isMicro);
    modeMicroBtn?.classList.toggle('bg-white', !isMicro);
    modeMicroBtn?.classList.toggle('text-zinc-700', !isMicro);

    modeFullBtn?.classList.toggle('bg-zinc-900', !isMicro);
    modeFullBtn?.classList.toggle('text-white', !isMicro);
    modeFullBtn?.classList.toggle('bg-white', isMicro);
    modeFullBtn?.classList.toggle('text-zinc-700', isMicro);

    if (isMicro) {
      microscope?.markDirty();
      microscope?.renderIfDirty();
    }
  }

  modeMicroBtn?.addEventListener('click', () => {
    playClickTick(620);
    setViewMode('micro');
  });
  modeFullBtn?.addEventListener('click', () => {
    playClickTick(560);
    setViewMode('full');
  });
  fieldToggle?.addEventListener('change', () => {
    microscope?.setPolicyField(fieldToggle.checked);
    playClickTick(600);
  });

  function restartCar() {
    car = new Car(track, brain, { sensorSpreadDeg: spreadDeg, recordTrail: true, color: '#F59E0B' });
    if (viewMode === 'micro') {
      microscope?.markDirty();
      microscope?.renderIfDirty();
    }
  }

  function getDynamicSensorNames() {
    const half = Math.round(spreadDeg / 2);
    return [`L ${spreadDeg}°`, `L ${half}°`, 'Front', `R ${half}°`, `R ${spreadDeg}°`];
  }

  function renderNodeEditor() {
    if (!inspectorBody || !inspectorTitle) return;
    const { layer, index } = selectedNode;
    const sensorNames = getDynamicSensorNames();

    if (layer === 0) {
      inspectorTitle.textContent = `Selected: Input ${index + 1} (${sensorNames[index]}) · Outgoing Weights`;
      inspectorBody.innerHTML = '';
      for (let h = 0; h < 6; h++) {
        addWeightSlider(`-> H${h + 1}`, brain.weights[0][h][index], (v) => {
          brain.weights[0][h][index] = v;
          if (viewMode === 'micro') {
            microscope?.markDirty();
            microscope?.renderIfDirty();
          }
        });
      }
      return;
    }

    const srcLabels = layer === 1 ? sensorNames : ['H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
    const titleName =
      layer === 1
        ? `Hidden Neuron H${index + 1} (X-Ray Active!)`
        : index === 0
          ? 'Output 1: STEER (Policy Field)'
          : 'Output 2: SPEED';

    inspectorTitle.textContent = `Selected: ${titleName} · Incoming Weights & Bias`;
    inspectorBody.innerHTML = '';

    const wRow = brain.weights[layer - 1][index];
    for (let i = 0; i < wRow.length; i++) {
      addWeightSlider(`from ${srcLabels[i]}`, wRow[i], (v) => {
        brain.weights[layer - 1][index][i] = v;
        if (viewMode === 'micro') {
          microscope?.markDirty();
          microscope?.renderIfDirty();
        }
      });
    }
    addWeightSlider('Bias (b)', brain.biases[layer - 1][index], (v) => {
      brain.biases[layer - 1][index] = v;
      if (viewMode === 'micro') {
        microscope?.markDirty();
        microscope?.renderIfDirty();
      }
    });
  }

  function addWeightSlider(label, initial, onChange) {
    const row = document.createElement('div');
    row.className = 'flex items-center gap-2.5 text-xs font-mono';
    row.innerHTML = `
      <span class="w-20 text-zinc-600 shrink-0">${label}</span>
      <input type="range" min="-3" max="3" step="0.05" value="${initial.toFixed(2)}" class="flex-1 studio-slider" />
      <span class="w-11 text-right text-zinc-900 font-semibold tabular-nums">${initial >= 0 ? '+' : ''}${initial.toFixed(2)}</span>
    `;
    const input = row.querySelector('input');
    const out = row.querySelector('span:last-child');
    input.addEventListener('input', () => {
      const v = parseFloat(input.value);
      out.textContent = `${v >= 0 ? '+' : ''}${v.toFixed(2)}`;
      onDiscovery?.('blindfold');
      onChange(v);
    });
    inspectorBody.appendChild(row);
  }

  netCanvas.style.cursor = 'pointer';
  netCanvas.addEventListener('click', (e) => {
    const rect = netCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * 360;
    const my = ((e.clientY - rect.top) / rect.height) * 235;
    const hit = hitTestNeuron(mx, my, 360, 235, 3);
    if (hit) {
      selectedNode = hit;
      playClickTick(680);
      // Clicking any Hidden Neuron H1..H6 turns on Neuron X-Ray Heatmap automatically!
      microscope?.setXrayHidden(hit.layer === 1 ? hit.index : null);
      renderNodeEditor();
    }
  });

  presetReflexBtn?.addEventListener('click', () => {
    brain = buildHandWiredBrain();
    restartCar();
    renderNodeEditor();
  });

  presetChampBtn?.addEventListener('click', () => {
    brain = getChampionBrain();
    restartCar();
    renderNodeEditor();
  });

  presetRandomBtn?.addEventListener('click', () => {
    brain = new NeuralNetwork();
    restartCar();
    renderNodeEditor();
  });

  restartBtn?.addEventListener('click', restartCar);

  spreadSlider?.addEventListener('input', () => {
    spreadDeg = Number(spreadSlider.value);
    car.sensorSpreadDeg = spreadDeg;
    car.updateSensors();
    if (spreadVal) spreadVal.textContent = `${spreadDeg}°`;
    renderNodeEditor();
    if (viewMode === 'micro') {
      microscope?.markDirty();
      microscope?.renderIfDirty();
    }
  });

  setViewMode('micro');
  renderNodeEditor();

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(netCanvas);
  let deadPause = 0;

  function frame() {
    if (isPageActive() && visible) {
      if (viewMode === 'full') {
        if (car.alive) {
          car.step();
          sparks.trackCars([car], true);
          deadPause = 0;
        } else {
          deadPause++;
          if (deadPause > 65) {
            restartCar();
            deadPause = 0;
          }
        }
        if (lapPctEl) lapPctEl.textContent = `${Math.round(car.lapProgressPercent)}%`;

        const tCtx = setupHiDPICanvas(trackCanvas, WORLD_WIDTH, WORLD_HEIGHT);
        drawTrackScene(tCtx, track, [car], {
          focusCar: car,
          focusColor: '#F59E0B',
          showDead: false,
          sparks,
        });

        renderSteeringAttribution(brain);
        const nCtx = setupHiDPICanvas(netCanvas, 360, 235);
        drawNeuralNetwork(nCtx, brain, 360, 235, {
          selectedNode,
          spreadDeg,
          interactiveHint: 'Click H1..H6 for Neuron X-Ray · Click STEER for Policy Field',
        });
      } else {
        // Dirty-flag guarded: ZERO idle CPU waste when user isn't dragging or tweaking!
        microscope?.renderIfDirty();
        if (lapPctEl) {
          lapPctEl.textContent =
            selectedNode.layer === 1 ? `X-Ray H${selectedNode.index + 1}` : 'Policy Field';
        }
      }
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

/**
 * STAGE 1.3: Single-Car (1+1) Evolutionary Hill Climber
 */
function initStage1_3_SoloTrainer(isPageActive, onSaveBrain) {
  const trackCanvas = document.getElementById('p1-solo-track');
  const netCanvas = document.getElementById('p1-solo-net');
  const chartCanvas = document.getElementById('p1-solo-chart');
  if (!trackCanvas || !netCanvas || !chartCanvas) return;

  const playBtn = document.getElementById('p1-solo-play');
  const ff10Btn = document.getElementById('p1-solo-ff10');
  const ff50Btn = document.getElementById('p1-solo-ff50');
  const resetBtn = document.getElementById('p1-solo-reset');
  const saveBtn = document.getElementById('p1-solo-save');
  const saveMsg = document.getElementById('p1-solo-save-msg');
  const speedBtns = document.querySelectorAll('[data-p1-speed]');
  const mutSlider = document.getElementById('p1-solo-mut');
  const stepSlider = document.getElementById('p1-solo-step');
  const mutVal = document.getElementById('p1-solo-mut-val');
  const stepVal = document.getElementById('p1-solo-step-val');

  const attemptEl = document.getElementById('p1-solo-attempt');
  const improvedEl = document.getElementById('p1-solo-improved');
  const bestPctEl = document.getElementById('p1-solo-best');
  const currPctEl = document.getElementById('p1-solo-curr');

  // Crash Autopsy (Rewind) controls — teaches Delayed Credit Assignment (why Evolution vs Backprop!)
  const autopsyBtn = document.getElementById('p1-autopsy-btn');
  const autopsyBar = document.getElementById('p1-autopsy-bar');
  const autopsySlider = document.getElementById('p1-autopsy-slider');
  const autopsyReadout = document.getElementById('p1-autopsy-readout');
  const autopsyClose = document.getElementById('p1-autopsy-close');

  const track = createTrack('grand-alpha');
  const trainer = new SingleCarTrainer(track, {
    mutationRate: 0.22,
    mutationStrength: 0.45,
  });
  const sparks = new SparkSystem();

  let running = true;
  let speed = 2;
  let pendingAttempts = 0;
  let lastImprovements = 0;

  // Rolling 140-tick (~2.3s) crash tape for Crash Autopsy rewind
  let liveTape = [];
  let lastCrashTape = [];
  let autopsyMode = false;

  function captureSnapshot(c) {
    return {
      x: c.x,
      y: c.y,
      angle: c.angle,
      speed: c.speed,
      lastSteer: c.lastSteer,
      lastThrottle: c.lastThrottle,
      alive: c.alive,
      sensorRange: c.sensorRange,
      sensors: c.sensors.map((s) => ({ ...s })),
      trail: c.trail.slice(-25),
    };
  }

  function exitAutopsy() {
    autopsyMode = false;
    autopsyBar?.classList.add('hidden');
  }

  autopsyBtn?.addEventListener('click', () => {
    if (!lastCrashTape.length) return;
    autopsyMode = !autopsyMode;
    if (autopsyMode) {
      pendingAttempts = 0;
      autopsyBar?.classList.remove('hidden');
      if (autopsySlider) {
        autopsySlider.max = String(lastCrashTape.length - 1);
        autopsySlider.value = String(lastCrashTape.length - 1);
      }
      playClickTick(620);
    } else {
      exitAutopsy();
    }
  });
  autopsyClose?.addEventListener('click', exitAutopsy);

  function setSpeed(s) {
    speed = s;
    speedBtns.forEach((b) => {
      const on = Number(b.dataset.p1Speed) === s;
      b.classList.toggle('bg-zinc-900', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('bg-white', !on);
      b.classList.toggle('text-zinc-700', !on);
    });
  }
  speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.p1Speed))));
  setSpeed(2);

  playBtn?.addEventListener('click', () => {
    exitAutopsy();
    running = !running;
    playBtn.textContent = running ? 'Pause' : 'Resume';
  });

  ff10Btn?.addEventListener('click', () => {
    exitAutopsy();
    pendingAttempts += 10;
  });
  ff50Btn?.addEventListener('click', () => {
    exitAutopsy();
    pendingAttempts += 50;
  });

  resetBtn?.addEventListener('click', () => {
    exitAutopsy();
    pendingAttempts = 0;
    lastImprovements = 0;
    liveTape = [];
    lastCrashTape = [];
    trainer.reset();
    updateStats();
  });

  mutSlider?.addEventListener('input', () => {
    const v = Number(mutSlider.value);
    trainer.mutationRate = v / 100;
    if (mutVal) mutVal.textContent = `${v}%`;
  });

  stepSlider?.addEventListener('input', () => {
    const v = parseFloat(stepSlider.value);
    trainer.mutationStrength = v;
    if (stepVal) stepVal.textContent = v.toFixed(2);
  });

  saveBtn?.addEventListener('click', () => {
    onSaveBrain({
      source: 'Solo (1+1)',
      label: `Solo #${trainer.attempt}`,
      brain: trainer.bestBrain.clone(),
      bestPct: trainer.bestPct,
    });
    playMilestoneChime(5);
    if (saveMsg) {
      saveMsg.textContent = `Saved Solo Best (${trainer.bestPct}% on Grand Alpha) to Part 03 Race Garage.`;
      saveMsg.classList.remove('hidden');
    }
  });

  function updateStats() {
    if (attemptEl) attemptEl.textContent = String(trainer.attempt);
    if (improvedEl) improvedEl.textContent = String(trainer.improvements);
    if (bestPctEl) bestPctEl.textContent = `${trainer.bestPct}%`;
    if (currPctEl) currPctEl.textContent = `${Math.round(trainer.car.lapProgressPercent)}%`;
  }

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(trackCanvas);

  function frame() {
    if (isPageActive() && visible) {
      if (autopsyMode && lastCrashTape.length) {
        const idx = Math.max(0, Math.min(lastCrashTape.length - 1, Number(autopsySlider?.value || 0)));
        const snap = lastCrashTape[idx];
        const secBefore = -((lastCrashTape.length - 1 - idx) / 60);
        if (autopsyReadout) {
          autopsyReadout.textContent = `t = ${secBefore.toFixed(2)}s before crash · Steer ${snap.lastSteer >= 0 ? '+' : ''}${snap.lastSteer.toFixed(2)} · Speed ${Math.round(snap.speed * 28)} km/h`;
        }
        const tCtx = setupHiDPICanvas(trackCanvas, WORLD_WIDTH, WORLD_HEIGHT);
        drawTrackScene(tCtx, track, [snap], {
          focusCar: snap,
          focusColor: '#F43F5E',
          ghostPath: trainer.bestGhostPath,
          showDead: false,
        });
      } else {
        if (pendingAttempts > 0) {
          const deadline = performance.now() + 18;
          while (pendingAttempts > 0 && performance.now() < deadline) {
            if (trainer.step()) pendingAttempts--;
          }
          liveTape = [];
        } else if (running) {
          for (let k = 0; k < speed; k++) {
            const finishedAttempt = trainer.step();
            if (finishedAttempt) {
              if (liveTape.length > 15) {
                lastCrashTape = liveTape;
                autopsyBtn?.removeAttribute('disabled');
              }
              liveTape = [];
            } else {
              liveTape.push(captureSnapshot(trainer.car));
              if (liveTape.length > 140) liveTape.shift();
            }
            sparks.trackCars([trainer.car], speed <= 4);
          }
        }

        if (trainer.improvements > lastImprovements) {
          lastImprovements = trainer.improvements;
          if (pendingAttempts === 0) playMilestoneChime(trainer.improvements);
        }

        updateStats();

        const tCtx = setupHiDPICanvas(trackCanvas, WORLD_WIDTH, WORLD_HEIGHT);
        drawTrackScene(tCtx, track, [trainer.car], {
          focusCar: trainer.car,
          focusColor: '#F59E0B',
          ghostPath: trainer.bestGhostPath,
          showDead: false,
          sparks,
        });
      }

      const nCtx = setupHiDPICanvas(netCanvas, 340, 215);
      drawNeuralNetwork(nCtx, trainer.car.brain, 340, 215);

      const cCtx = setupHiDPICanvas(chartCanvas, 340, 140);
      drawAttemptChart(cCtx, trainer.history, 340, 140);
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
