/**
 * page2_swarm.js
 * PAGE 02 — THE SWARM
 *   2.1 Long-Circuit Swarm Arena:
 *       - FIX: Sensor Fan Angle slider updates ALL live cars immediately!
 *       - NEW: Evolution Filmstrip & Onion-Skin Milestone Overlays (Gen 0, Gen 2, Gen 5, First Lap, Record)
 *       - Crash sparks + sector conquest milestone chimes
 *   2.2 NEW: Mutation Wind — 1 Parent, 25 Offspring Trajectory Fan (mutationWind.js)
 *   2.3 Controlled A/B Evolution Regime Comparator
 *   2.4 Gen 0 vs. Champion 50-Parameter DNA Matrix
 */

import { createTrack, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/track.js';
import { EvolutionManager } from '../engine/evolution.js';
import { describeParameter } from '../engine/neuralNet.js';
import { Car } from '../engine/physics.js';
import {
  drawDualCurveChart,
  drawFitnessChart,
  drawNeuralNetwork,
  drawTrackScene,
  findCarAtPoint,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick, playMilestoneChime } from '../engine/sound.js';
import { initMutationWind } from '../explorables/mutationWind.js';

export function initPage2({ isPageActive, onSaveBrain, onDiscovery }) {
  initStage2_1_SwarmArena(isPageActive, onSaveBrain, onDiscovery);
  initMutationWind({ onDiscovery });
  initStage2_2_ABLab(isPageActive, onDiscovery);
}

function renderMatrixHeatmap(container, brain, spreadDeg, readoutEl) {
  if (!container || !brain) return;
  const dna = brain.toDNA();
  container.innerHTML = '';
  dna.forEach((val, idx) => {
    const cell = document.createElement('button');
    cell.type = 'button';
    const mag = Math.min(1, Math.abs(val) / 2.2);
    cell.className = 'h-5 rounded-[3px] transition-transform hover:scale-110 focus:ring-1 focus:ring-amber-500 cursor-pointer';
    cell.style.backgroundColor =
      val >= 0
        ? `rgba(16, 185, 129, ${(0.16 + mag * 0.84).toFixed(2)})`
        : `rgba(244, 63, 94, ${(0.16 + mag * 0.84).toFixed(2)})`;
    const desc = `${describeParameter(idx, spreadDeg)} = ${val >= 0 ? '+' : ''}${val.toFixed(3)}`;
    cell.title = desc;
    const show = () => {
      if (readoutEl) readoutEl.textContent = desc;
    };
    cell.addEventListener('mouseenter', show);
    cell.addEventListener('click', show);
    container.appendChild(cell);
  });
}

function traceBrainPath(track, brain, spreadDeg, maxTicks = 1500) {
  const car = new Car(track, brain.clone(), { sensorSpreadDeg: spreadDeg });
  const pts = [{ x: car.x, y: car.y }];
  for (let t = 0; t < maxTicks && car.alive; t++) {
    car.step();
    if (t % 5 === 0) pts.push({ x: car.x, y: car.y });
  }
  pts.push({ x: car.x, y: car.y });
  return { pts, pct: Math.round(car.lapProgressPercent) };
}

function initStage2_1_SwarmArena(isPageActive, onSaveBrain, onDiscovery) {
  const trackCanvas = document.getElementById('p2-track-canvas');
  const netCanvas = document.getElementById('p2-net-canvas');
  const chartCanvas = document.getElementById('p2-chart-canvas');
  const filmstripEl = document.getElementById('p2-filmstrip');
  if (!trackCanvas || !netCanvas || !chartCanvas) return;

  const playBtn = document.getElementById('p2-play');
  const resetBtn = document.getElementById('p2-reset');
  const ff5Btn = document.getElementById('p2-ff5');
  const ff15Btn = document.getElementById('p2-ff15');
  const saveBtn = document.getElementById('p2-save-champ');
  const saveMsg = document.getElementById('p2-save-msg');
  const trackSelect = document.getElementById('p2-track-select');
  const rewardSelect = document.getElementById('p2-reward-select');
  const rewardFormulaEl = document.getElementById('p2-reward-formula');
  const followLeaderBtn = document.getElementById('p2-follow-leader');
  const inspectLabel = document.getElementById('p2-inspect-label');
  const speedBtns = document.querySelectorAll('[data-p2-speed]');

  const popSlider = document.getElementById('p2-pop');
  const mutSlider = document.getElementById('p2-mut');
  const strSlider = document.getElementById('p2-str');
  const eliteSlider = document.getElementById('p2-elite');
  const spreadSlider = document.getElementById('p2-spread');

  const popVal = document.getElementById('p2-pop-val');
  const mutVal = document.getElementById('p2-mut-val');
  const strVal = document.getElementById('p2-str-val');
  const eliteVal = document.getElementById('p2-elite-val');
  const spreadVal = document.getElementById('p2-spread-val');

  const genEl = document.getElementById('p2-gen');
  const aliveEl = document.getElementById('p2-alive');
  const bestPctEl = document.getElementById('p2-best-pct');
  const bestLapEl = document.getElementById('p2-best-lap');
  const divEl = document.getElementById('p2-diversity');
  const sectorEls = [
    document.getElementById('p2-sec-1'),
    document.getElementById('p2-sec-2'),
    document.getElementById('p2-sec-3'),
    document.getElementById('p2-sec-4'),
  ];
  const gen0MatrixEl = document.getElementById('p2-matrix-gen0');
  const champMatrixEl = document.getElementById('p2-matrix-champ');
  const matrixReadoutEl = document.getElementById('p2-matrix-readout');

  let track = createTrack('grand-alpha');
  const evo = new EvolutionManager(track, {
    populationSize: 60,
    mutationRate: 0.15,
    mutationStrength: 0.38,
    elitismCount: 2,
    sensorSpreadDeg: 65,
  });
  const sparks = new SparkSystem();

  let running = true;
  let speed = 3;
  let pinnedCarId = null;
  let lastRenderedGen = -1;
  let pendingGens = 0;
  let highestSectorConquered = 0;

  // Evolution Filmstrip (Onion-Skin Milestones)
  const ONION_COLORS = [
    'rgba(244, 63, 94, 0.72)',
    'rgba(245, 158, 11, 0.72)',
    'rgba(56, 189, 248, 0.75)',
    'rgba(168, 85, 247, 0.75)',
    'rgba(16, 185, 129, 0.8)',
  ];
  let milestones = []; // [{ id, gen, label, pct, path, color, pinned }]
  let hoveredMilestoneId = null;

  function clearMilestones() {
    milestones = [];
    hoveredMilestoneId = null;
    highestSectorConquered = 0;
    renderFilmstrip();
  }

  function maybeCaptureMilestone(genNum, brain, bestPct) {
    if (!brain) return;
    const shouldCapture =
      milestones.length === 0 ||
      genNum === 2 ||
      genNum === 5 ||
      (bestPct >= 100 && !milestones.some((m) => m.pct >= 100)) ||
      (milestones.length < 5 && bestPct >= (milestones[milestones.length - 1]?.pct || 0) + 28);

    if (!shouldCapture) return;
    if (milestones.some((m) => m.gen === genNum)) return;

    const traced = traceBrainPath(track, brain, evo.sensorSpreadDeg);
    const tag =
      genNum === 0
        ? 'Gen 0'
        : bestPct >= 100 && !milestones.some((m) => m.pct >= 100)
          ? `Gen ${genNum} · 1st Lap`
          : `Gen ${genNum}`;

    milestones.push({
      id: `m-${genNum}`,
      gen: genNum,
      label: tag,
      pct: Math.max(bestPct, traced.pct),
      path: traced.pts,
      color: ONION_COLORS[milestones.length % ONION_COLORS.length],
      pinned: false,
    });
    // Never evict Gen 0 (index 0) so the user can always compare Gen 0 vs First Full Lap!
    if (milestones.length > 5) milestones.splice(1, 1);
    renderFilmstrip();
  }

  function renderFilmstrip() {
    if (!filmstripEl) return;
    if (!milestones.length) {
      filmstripEl.innerHTML =
        '<div class="text-xs font-mono text-zinc-500 py-2">Evolution milestones appear here automatically as generations complete — hover or click any card to overlay its ghost path on the track.</div>';
      return;
    }

    filmstripEl.innerHTML = '';
    milestones.forEach((m) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `flex items-center gap-2.5 px-3 py-2 rounded-lg border text-left transition-all cursor-pointer shrink-0 ${
        m.pinned
          ? 'bg-zinc-900 text-white border-zinc-900 shadow-sm'
          : 'bg-white hover:bg-zinc-50 text-zinc-800 border-zinc-300'
      }`;
      btn.innerHTML = `
        <span class="w-3 h-3 rounded-full shrink-0" style="background:${m.color}"></span>
        <div>
          <div class="text-[11px] font-mono font-bold leading-tight">${m.label}</div>
          <div class="text-[10px] font-mono ${m.pinned ? 'text-zinc-300' : 'text-zinc-500'}">${m.pct}% · ${m.pinned ? 'Pinned' : 'Click to pin'}</div>
        </div>
      `;
      btn.addEventListener('mouseenter', () => (hoveredMilestoneId = m.id));
      btn.addEventListener('mouseleave', () => {
        if (hoveredMilestoneId === m.id) hoveredMilestoneId = null;
      });
      btn.addEventListener('click', () => {
        m.pinned = !m.pinned;
        playClickTick(m.pinned ? 680 : 480);
        renderFilmstrip();
      });
      filmstripEl.appendChild(btn);
    });
  }

  function clearPinnedCar() {
    pinnedCarId = null;
    followLeaderBtn?.classList.add('hidden');
  }

  function updateFFButtons() {
    if (pendingGens > 0) {
      if (ff5Btn) ff5Btn.textContent = `Simulating (${pendingGens} left)...`;
      if (ff15Btn) ff15Btn.textContent = 'Stop';
    } else {
      if (ff5Btn) ff5Btn.textContent = '+5 Gens';
      if (ff15Btn) ff15Btn.textContent = '+15 Gens';
    }
  }

  function setSpeed(s) {
    speed = s;
    speedBtns.forEach((b) => {
      const on = Number(b.dataset.p2Speed) === s;
      b.classList.toggle('bg-zinc-900', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('bg-white', !on);
      b.classList.toggle('text-zinc-700', !on);
    });
  }
  speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.p2Speed))));
  setSpeed(3);

  playBtn?.addEventListener('click', () => {
    pendingGens = 0;
    updateFFButtons();
    running = !running;
    playBtn.textContent = running ? 'Pause' : 'Resume';
  });

  resetBtn?.addEventListener('click', () => {
    pendingGens = 0;
    updateFFButtons();
    clearPinnedCar();
    clearMilestones();
    evo.reset();
    lastRenderedGen = -1;
    updateMatrices();
  });

  ff5Btn?.addEventListener('click', () => {
    if (pendingGens > 0) return;
    clearPinnedCar();
    pendingGens = 5;
    updateFFButtons();
  });

  ff15Btn?.addEventListener('click', () => {
    if (pendingGens > 0) {
      pendingGens = 0;
      updateFFButtons();
      return;
    }
    clearPinnedCar();
    pendingGens = 15;
    updateFFButtons();
  });

  trackSelect?.addEventListener('change', () => {
    pendingGens = 0;
    updateFFButtons();
    clearPinnedCar();
    clearMilestones();
    track = createTrack(trackSelect.value);
    evo.setTrack(track, false);
    lastRenderedGen = -1;
    updateMatrices();
  });

  const REWARD_NOTES = {
    balanced: 'score = gates×10 + avgSpeed×5 — Balanced racer: pushes straights and brakes before hairpins.',
    survival: 'score = ticksAlive (stall OFF) — REWARD HACKING: watch cars slow to a crawl or loop safely instead of racing!',
    speed: 'score = avgSpeed×450 — REWARD HACKING: braking lowers average speed, so cars floor it straight into Turn 1!',
    safety: 'score = gates×10 + wallClearance×1400 — Driving-school style: hugs the exact centerline cautiously.',
  };

  rewardSelect?.addEventListener('change', () => {
    const mode = rewardSelect.value;
    evo.rewardMode = mode;
    pendingGens = 0;
    updateFFButtons();
    clearPinnedCar();
    clearMilestones();
    evo.reset();
    lastRenderedGen = -1;
    updateMatrices();
    if (rewardFormulaEl) {
      rewardFormulaEl.textContent = REWARD_NOTES[mode] || REWARD_NOTES.balanced;
      rewardFormulaEl.className =
        mode === 'survival' || mode === 'speed'
          ? 'px-4 py-2 text-xs font-mono bg-amber-50 text-amber-900 border-b border-amber-200'
          : 'px-4 py-1.5 text-xs font-mono bg-[#faf8f4] text-zinc-600 border-b border-[#e3ddd2]';
    }
    playClickTick(600);
    onDiscovery?.('evolution');
  });

  popSlider?.addEventListener('input', () => {
    evo.populationSize = Number(popSlider.value);
    if (popVal) popVal.textContent = `${evo.populationSize}`;
  });
  mutSlider?.addEventListener('input', () => {
    const v = Number(mutSlider.value);
    evo.mutationRate = v / 100;
    if (mutVal) mutVal.textContent = `${v}%`;
  });
  strSlider?.addEventListener('input', () => {
    const v = parseFloat(strSlider.value);
    evo.mutationStrength = v;
    if (strVal) strVal.textContent = v.toFixed(2);
  });
  eliteSlider?.addEventListener('input', () => {
    evo.elitismCount = Number(eliteSlider.value);
    if (eliteVal) eliteVal.textContent = `${evo.elitismCount}`;
  });

  // FIX: Sensor Fan Angle immediately updates ALL live cars in the current generation!
  spreadSlider?.addEventListener('input', () => {
    const deg = Number(spreadSlider.value);
    evo.sensorSpreadDeg = deg;
    if (spreadVal) spreadVal.textContent = `${deg}°`;
    for (let i = 0; i < evo.cars.length; i++) {
      evo.cars[i].sensorSpreadDeg = deg;
      if (evo.cars[i].alive) evo.cars[i].updateSensors();
    }
    updateMatrices();
  });

  trackCanvas.style.cursor = 'pointer';
  trackCanvas.addEventListener('click', (e) => {
    const rect = trackCanvas.getBoundingClientRect();
    const wx = ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH;
    const wy = ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT;
    const hit = findCarAtPoint(evo.cars, wx, wy, 28);
    if (hit) {
      pinnedCarId = hit.id;
      followLeaderBtn?.classList.remove('hidden');
      playClickTick(640);
    }
  });

  followLeaderBtn?.addEventListener('click', clearPinnedCar);

  saveBtn?.addEventListener('click', () => {
    const best = evo.allTimeBestBrain || evo.bestCar?.brain;
    if (!best) return;
    const bestPct = Math.round(
      Math.max(evo.allTimeBestPct, evo.bestCar?.lapProgressPercent || 0)
    );
    onSaveBrain({
      source: 'Swarm',
      label: `Swarm G${evo.generation}`,
      brain: best.clone(),
      bestPct,
      trackName: track.name,
    });
    playMilestoneChime(5);
    if (saveMsg) {
      saveMsg.textContent = `Saved Gen ${evo.generation} Champion (${bestPct}% on ${track.name}) to Part 03 Race Garage.`;
      saveMsg.classList.remove('hidden');
    }
  });

  function updateMatrices() {
    renderMatrixHeatmap(gen0MatrixEl, evo.gen0SampleBrain, evo.sensorSpreadDeg, matrixReadoutEl);
    renderMatrixHeatmap(
      champMatrixEl,
      evo.allTimeBestBrain || evo.bestCar?.brain,
      evo.sensorSpreadDeg,
      matrixReadoutEl
    );
  }

  function updateUI() {
    if (genEl) genEl.textContent = String(evo.generation);
    if (aliveEl) aliveEl.textContent = `${evo.aliveCount}/${evo.cars.length}`;

    const bestPct = Math.round(
      Math.max(evo.allTimeBestPct, evo.bestCar?.lapProgressPercent || 0)
    );
    if (bestPctEl) bestPctEl.textContent = `${bestPct}%`;
    if (bestLapEl) {
      bestLapEl.textContent =
        evo.allTimeBestLapTicks !== null ? `${(evo.allTimeBestLapTicks / 60).toFixed(1)}s` : '--';
    }
    if (divEl) divEl.textContent = evo.diversity.toFixed(2);

    const conqueredCount = Math.min(4, Math.floor(bestPct / 25));
    if (conqueredCount > highestSectorConquered) {
      highestSectorConquered = conqueredCount;
      if (pendingGens === 0) playMilestoneChime(conqueredCount);
      if (conqueredCount >= 2) onDiscovery?.('evolution');
    }

    const reachedSectors = Math.min(4, conqueredCount + (bestPct > 2 ? 1 : 0));
    sectorEls.forEach((el, idx) => {
      if (!el) return;
      const conquered = bestPct >= (idx + 1) * 25;
      const active = !conquered && idx + 1 === reachedSectors;
      el.className = conquered
        ? 'flex-1 py-1.5 px-2 rounded-md text-center text-[11px] font-mono bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold'
        : active
          ? 'flex-1 py-1.5 px-2 rounded-md text-center text-[11px] font-mono bg-amber-100 text-amber-900 border border-amber-300'
          : 'flex-1 py-1.5 px-2 rounded-md text-center text-[11px] font-mono bg-white text-zinc-400 border border-zinc-200';
    });

    if (evo.generation !== lastRenderedGen) {
      const completedGen = evo.generation - 1;
      lastRenderedGen = evo.generation;
      if (completedGen >= 0 && evo.history.length > 0) {
        const lastH = evo.history[evo.history.length - 1];
        maybeCaptureMilestone(completedGen, evo.allTimeBestBrain, lastH.bestPct);
      }
      updateMatrices();
    }
  }

  updateMatrices();
  renderFilmstrip();

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(trackCanvas);

  function frame() {
    if (isPageActive() && visible) {
      if (pendingGens > 0) {
        const deadline = performance.now() + 22;
        while (pendingGens > 0 && performance.now() < deadline) {
          if (evo.step()) {
            pendingGens--;
            clearPinnedCar();
            updateFFButtons();
            if (evo.history.length > 0) {
              const lastH = evo.history[evo.history.length - 1];
              maybeCaptureMilestone(lastH.gen, evo.allTimeBestBrain, lastH.bestPct);
            }
          }
        }
      } else if (running) {
        for (let k = 0; k < speed; k++) {
          const evolved = evo.step();
          sparks.trackCars(evo.cars, speed <= 4);
          if (evolved) clearPinnedCar();
        }
      }

      const inspected =
        (pinnedCarId && evo.cars.find((c) => c.id === pinnedCarId)) || evo.bestCar;

      if (inspectLabel) {
        inspectLabel.textContent =
          pinnedCarId && inspected
            ? `Inspecting Car #${evo.cars.indexOf(inspected) + 1} (${Math.round(inspected.lapProgressPercent)}%)`
            : `Following Current Leader (${Math.round(inspected?.lapProgressPercent || 0)}%)`;
      }

      updateUI();

      // Collect active Onion-Skin overlays (pinned OR hovered milestone cards!)
      const activeOnions = milestones.filter((m) => m.pinned || m.id === hoveredMilestoneId);

      const tCtx = setupHiDPICanvas(trackCanvas, WORLD_WIDTH, WORLD_HEIGHT);
      drawTrackScene(tCtx, track, evo.cars, {
        focusCar: inspected,
        focusColor: '#F59E0B',
        showDead: true,
        onionLayers: activeOnions,
        sparks,
      });

      const nCtx = setupHiDPICanvas(netCanvas, 340, 220);
      drawNeuralNetwork(nCtx, inspected?.brain, 340, 220, {
        spreadDeg: evo.sensorSpreadDeg,
      });

      const cCtx = setupHiDPICanvas(chartCanvas, 340, 145);
      drawFitnessChart(cCtx, evo.history, 340, 145, track.centerline.length * 10);
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}

/**
 * STAGE 2.3: Non-blocking Time-Sliced A/B Evolution Regime Comparison Lab
 */
function initStage2_2_ABLab(isPageActive, onDiscovery) {
  const chartCanvas = document.getElementById('p2-ab-chart');
  const scenarioSelect = document.getElementById('p2-ab-scenario');
  const runBtn = document.getElementById('p2-ab-run');
  const summaryEl = document.getElementById('p2-ab-summary');
  if (!chartCanvas || !scenarioSelect || !runBtn) return;

  const SCENARIOS = {
    'mut-zero': {
      labelA: '15% Mutation (Healthy)',
      cfgA: { populationSize: 40, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65 },
      labelB: '0% Mutation (Frozen)',
      cfgB: { populationSize: 40, mutationRate: 0.0, elitismCount: 2, sensorSpreadDeg: 65 },
      note: 'Without mutation, Population B can only remix its Gen 0 weights and quickly plateaus while Population A keeps discovering new corners.',
    },
    'mut-chaos': {
      labelA: '15% Mut + Elitism (2)',
      cfgA: { populationSize: 40, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65 },
      labelB: '42% Mut + No Elitism',
      cfgB: { populationSize: 40, mutationRate: 0.42, elitismCount: 0, sensorSpreadDeg: 65 },
      note: 'Excessive mutation without elitism destroys winning combinations faster than selection can preserve them, producing an erratic curve.',
    },
    'sensors-narrow': {
      labelA: '65° Peripheral Whiskers',
      cfgA: { populationSize: 40, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65 },
      labelB: '20° Tunnel Vision',
      cfgB: { populationSize: 40, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 20 },
      note: 'Identical brain size and evolution rules, but narrow rays fail to spot side walls early enough on sharp corners.',
    },
    'pop-size': {
      labelA: 'Large Swarm (55 cars)',
      cfgA: { populationSize: 55, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65 },
      labelB: 'Tiny Swarm (8 cars)',
      cfgB: { populationSize: 8, mutationRate: 0.15, elitismCount: 1, sensorSpreadDeg: 65 },
      note: 'A larger swarm samples far more weight combinations every generation, escaping dead-end corners much faster than an 8-car pool.',
    },
    'arch-linear': {
      labelA: '5→6→2 (6 Hidden · 50 params)',
      cfgA: { populationSize: 45, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65, layerSizes: [5, 6, 2] },
      labelB: '5→2 (No Hidden · 12 params)',
      cfgB: { populationSize: 45, mutationRate: 0.15, elitismCount: 2, sensorSpreadDeg: 65, layerSizes: [5, 2] },
      note: 'A 5→2 linear perceptron cannot combine nonlinear conditions (like braking only when front is short AND side walls narrow). Watch the 6-hidden-neuron network pull ahead!',
    },
  };

  let histA = [];
  let histB = [];
  let activeScenario = SCENARIOS['mut-zero'];
  let runningAB = false;
  let evoA = null;
  let evoB = null;
  const targetGens = 14;

  function startComparison() {
    const sc = SCENARIOS[scenarioSelect.value] || SCENARIOS['mut-zero'];
    activeScenario = sc;
    const track = createTrack('grand-alpha');
    evoA = new EvolutionManager(track, { ...sc.cfgA, maxTicksPerGen: 1300 });
    evoB = new EvolutionManager(track, { ...sc.cfgB, maxTicksPerGen: 1300 });
    histA = [];
    histB = [];
    runningAB = true;
    runBtn.disabled = true;
    runBtn.textContent = 'Running (Gen 0 / 14)...';
    if (summaryEl) summaryEl.textContent = 'Simulating both populations in parallel...';
    onDiscovery?.('evolution');
  }

  runBtn.addEventListener('click', startComparison);
  scenarioSelect.addEventListener('change', () => {
    activeScenario = SCENARIOS[scenarioSelect.value];
    if (summaryEl) summaryEl.textContent = activeScenario.note;
  });

  function stepAB() {
    if (isPageActive() && runningAB && evoA && evoB) {
      const deadline = performance.now() + 20;
      while (performance.now() < deadline && (evoA.history.length < targetGens || evoB.history.length < targetGens)) {
        if (evoA.history.length < targetGens) evoA.step();
        if (evoB.history.length < targetGens) evoB.step();
      }

      histA = [...evoA.history];
      histB = [...evoB.history];
      const curG = Math.min(histA.length, histB.length);
      runBtn.textContent = `Running (Gen ${curG} / ${targetGens})...`;

      const ctx = setupHiDPICanvas(chartCanvas, 640, 210);
      drawDualCurveChart(ctx, histA, histB, activeScenario.labelA, activeScenario.labelB, 640, 210);

      if (histA.length >= targetGens && histB.length >= targetGens) {
        runningAB = false;
        runBtn.disabled = false;
        runBtn.textContent = 'Run 14-Gen Comparison';
        const bestA = Math.max(...histA.map((d) => d.bestPct));
        const bestB = Math.max(...histB.map((d) => d.bestPct));
        if (summaryEl) {
          summaryEl.textContent = `Result after ${targetGens} gens: Regime A peaked at ${bestA}% vs. Regime B at ${bestB}%. ${activeScenario.note}`;
        }
      }
    } else if (isPageActive() && !runningAB && histA.length === 0) {
      const ctx = setupHiDPICanvas(chartCanvas, 640, 210);
      drawDualCurveChart(ctx, [], [], activeScenario.labelA, activeScenario.labelB, 640, 210);
    }
    requestAnimationFrame(stepAB);
  }

  requestAnimationFrame(stepAB);
}
