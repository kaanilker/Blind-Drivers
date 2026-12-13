/**
 * page3_race.js
 * PAGE 03 — THE RACE
 *   3.0 NEW: "Who Survives Turn 1?" Interactive Prediction Poll (turn1Poll.js)
 *   3.1 5-Car Multi-Lap Unseen Grand Prix (F1 kerbs, sparks, stable leaderboard, custom track studio, join race)
 *   3.2 Live Fault Injection + FIX stale DNA on Human Driver
 *   3.3 Async Time-Sliced 5-Circuit Championship Points Table (zero frame stutter!)
 */

import {
  buildTrackFromUserStroke,
  createTrack,
  generateRandomTrack,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from '../engine/track.js';
import { Car } from '../engine/physics.js';
import { describeParameter, NeuralNetwork } from '../engine/neuralNet.js';
import {
  buildHandWiredBrain,
  getChampionBrain,
  getEnduranceBrain,
  getOvalSpecialistBrain,
} from '../engine/presets.js';
import {
  drawNeuralNetwork,
  drawTrackScene,
  hitTestNeuron,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick, playMilestoneChime } from '../engine/sound.js';
import { initTurn1Poll } from '../explorables/turn1Poll.js';

export function initPage3({ isPageActive, onDiscovery }) {
  initTurn1Poll({ isPageActive, onDiscovery });

  const trackCanvas = document.getElementById('p3-track-canvas');
  const netCanvas = document.getElementById('p3-net-canvas');
  if (!trackCanvas || !netCanvas) return null;

  const trackBtns = document.querySelectorAll('[data-p3-track]');
  const genBtn = document.getElementById('p3-gen-track');
  const genCompSlider = document.getElementById('p3-gen-comp');
  const genWidthSlider = document.getElementById('p3-gen-width');
  const genCompVal = document.getElementById('p3-gen-comp-val');
  const genWidthVal = document.getElementById('p3-gen-width-val');

  const drawBtn = document.getElementById('p3-draw-btn');
  const drawBar = document.getElementById('p3-draw-bar');
  const drawWidthSlider = document.getElementById('p3-draw-width');
  const drawWidthVal = document.getElementById('p3-draw-width-val');
  const drawCancelBtn = document.getElementById('p3-draw-cancel');
  const drawErrorEl = document.getElementById('p3-draw-error');

  const lapsSelect = document.getElementById('p3-laps-select');
  const speedBtns = document.querySelectorAll('[data-p3-speed]');
  const restartBtn = document.getElementById('p3-restart');
  const pauseBtn = document.getElementById('p3-pause');
  const blindfoldBtn = document.getElementById('p3-blindfold');
  const humanToggle = document.getElementById('p3-human-toggle');

  const trackTitleEl = document.getElementById('p3-track-title');
  const trackMetaEl = document.getElementById('p3-track-meta');
  const leaderboardBody = document.getElementById('p3-leaderboard');
  const focusNameEl = document.getElementById('p3-focus-name');
  const faultStatusEl = document.getElementById('p3-fault-status');
  const noiseSlider = document.getElementById('p3-noise-slider');
  const noiseVal = document.getElementById('p3-noise-val');
  const healBtn = document.getElementById('p3-heal-btn');
  const dnaGridEl = document.getElementById('p3-dna-grid');
  const dnaReadoutEl = document.getElementById('p3-dna-readout');

  const champRunBtn = document.getElementById('p3-champ-run');
  const champTableBody = document.getElementById('p3-champ-body');

  let currentTrack = createTrack('unseen-alpine');
  let targetLaps = 2;
  let speed = 1;
  let paused = false;
  let blindfold = false;
  let humanInRace = false;
  let savedUserEntry = null;
  let championshipInitialized = false;
  let championshipRunning = false;

  let drawMode = false;
  let isDrawing = false;
  let strokePts = [];
  let drawHalfWidth = 34;

  let cars = [];
  let sparks = new SparkSystem();
  let focusCarId = 'alpha';
  const rowRefs = new Map();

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

  window.addEventListener('keydown', (e) => {
    if (!isPageActive() || !humanInRace) return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;
    const rect = trackCanvas.getBoundingClientRect();
    const inView = rect.top < window.innerHeight * 0.9 && rect.bottom > window.innerHeight * 0.1;
    if (!inView) return;

    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) {
      if (e.key.startsWith('Arrow')) e.preventDefault();
      if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = true;
      if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = true;
      if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = true;
      if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = true;
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') keys.left = false;
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') keys.right = false;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') keys.up = false;
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') keys.down = false;
  });

  function getFocusedCar() {
    return cars.find((c) => c.id === focusCarId) || cars[0] || null;
  }

  // FIX: Properly clear stale DNA grid when Human Driver is selected!
  function renderDNA(car) {
    if (!dnaGridEl) return;
    if (!car || car.isManual || !car.brain) {
      dnaGridEl.innerHTML =
        '<div class="col-span-10 py-3 text-center text-[11px] font-mono text-zinc-500 bg-zinc-50 rounded border border-zinc-200">Manual Human Driver · No 50-parameter neural weights</div>';
      if (dnaReadoutEl) dnaReadoutEl.textContent = 'Human control active';
      return;
    }

    const dna = car.brain.toDNA();
    dnaGridEl.innerHTML = '';
    if (dnaReadoutEl) dnaReadoutEl.textContent = 'Tap or hover a tile';
    dna.forEach((v, i) => {
      const cell = document.createElement('button');
      cell.type = 'button';
      const mag = Math.min(1, Math.abs(v) / 2.2);
      cell.className = 'h-4 rounded-[2px] hover:scale-110 transition-transform cursor-pointer';
      cell.style.backgroundColor =
        v >= 0
          ? `rgba(16, 185, 129, ${(0.18 + mag * 0.82).toFixed(2)})`
          : `rgba(244, 63, 94, ${(0.18 + mag * 0.82).toFixed(2)})`;
      const desc = `${describeParameter(i, 65)} = ${v >= 0 ? '+' : ''}${v.toFixed(3)}`;
      cell.title = desc;
      const show = () => {
        if (dnaReadoutEl) dnaReadoutEl.textContent = desc;
      };
      cell.addEventListener('mouseenter', show);
      cell.addEventListener('click', show);
      dnaGridEl.appendChild(cell);
    });
  }

  function syncNoiseSliderToFocused() {
    const fc = getFocusedCar();
    const pct = fc && fc.brain ? Math.round(fc.brain.sensorNoise * 100) : 0;
    if (noiseSlider) {
      noiseSlider.value = String(pct);
      noiseSlider.disabled = !fc || !fc.brain;
    }
    if (noiseVal) noiseVal.textContent = `${pct}%`;
  }

  function updateFaultText() {
    const fc = getFocusedCar();
    if (!faultStatusEl || !fc) return;
    if (fc.isManual || !fc.brain) {
      faultStatusEl.textContent = 'Human driver selected. Click an AI driver in the standings to inspect or inject faults.';
      faultStatusEl.className = 'text-xs font-mono text-sky-700';
      return;
    }
    const b = fc.brain;
    const brokenS = b.mutedInputs.filter(Boolean).length;
    const mutedH = b.mutedHidden.filter(Boolean).length;
    const noisePct = Math.round(b.sensorNoise * 100);
    if (brokenS === 0 && mutedH === 0 && noisePct === 0) {
      faultStatusEl.textContent = 'All 13 neurons nominal. Click any sensor or hidden node above to inject a fault mid-race.';
      faultStatusEl.className = 'text-xs font-mono text-zinc-500';
    } else {
      faultStatusEl.textContent = `Faults on ${fc.label}: ${brokenS} sensor(s) offline · ${mutedH} hidden muted · ${noisePct}% Gaussian noise`;
      faultStatusEl.className = 'text-xs font-mono text-rose-600 font-semibold';
    }
  }

  function selectDriver(carId) {
    focusCarId = carId;
    const fc = getFocusedCar();
    if (!fc) return;
    if (focusNameEl) focusNameEl.textContent = `${fc._fullName} (${fc.label})`;
    renderDNA(fc);
    syncNoiseSliderToFocused();
    updateFaultText();
    updateLeaderboard();
  }

  function buildLeaderboardRows() {
    if (!leaderboardBody) return;
    leaderboardBody.innerHTML = '';
    rowRefs.clear();

    cars.forEach((car) => {
      const tr = document.createElement('tr');
      tr.className = 'border-t border-zinc-200 cursor-pointer transition-colors';
      tr.innerHTML = `
        <td class="py-2 pl-2.5 pr-1 font-mono text-xs text-zinc-500"></td>
        <td class="py-2 px-1.5">
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-sm shrink-0" style="background:${car.color}"></span>
            <div>
              <div class="text-xs font-semibold text-zinc-900 leading-tight">${car._fullName}</div>
              <div class="text-[10px] font-mono text-zinc-500">${car._origin}</div>
            </div>
          </div>
        </td>
        <td class="py-2 px-1.5 text-right font-mono text-xs text-zinc-700 tabular-nums">--</td>
        <td class="py-2 pl-1.5 pr-2.5 text-right"></td>
      `;
      tr.addEventListener('click', () => {
        playClickTick(620);
        selectDriver(car.id);
      });
      leaderboardBody.appendChild(tr);

      const cells = tr.querySelectorAll('td');
      rowRefs.set(car.id, {
        tr,
        posTd: cells[0],
        lapTd: cells[2],
        statusTd: cells[3],
      });
    });
  }

  function sortedStandings() {
    return [...cars].sort((a, b) => {
      if (a.finished && b.finished) return a.finishTick - b.finishTick;
      if (a.finished) return -1;
      if (b.finished) return 1;
      if (a.alive !== b.alive) return a.alive ? -1 : 1;
      return b.netProgressGates - a.netProgressGates;
    });
  }

  function updateLeaderboard() {
    if (!leaderboardBody) return;
    const ranked = sortedStandings();

    ranked.forEach((car, pos) => {
      const ref = rowRefs.get(car.id);
      if (!ref) return;

      const isFocused = car.id === focusCarId;
      ref.tr.className = `border-t border-zinc-200 cursor-pointer transition-colors ${
        isFocused ? 'bg-amber-50/90' : 'bg-white hover:bg-zinc-50'
      }`;

      ref.posTd.textContent = String(pos + 1);
      ref.lapTd.textContent = car.bestLapTicks ? `${(car.bestLapTicks / 60).toFixed(1)}s` : '--';

      let badgeHtml;
      if (car.finished) {
        badgeHtml = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-emerald-100 text-emerald-900 border border-emerald-300 font-semibold">FIN ${(car.finishTick / 60).toFixed(1)}s</span>`;
      } else if (!car.alive) {
        badgeHtml = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-rose-100 text-rose-800 border border-rose-200">DNF ${Math.round(car.lapProgressPercent)}%</span>`;
      } else if (!car.crossedStart) {
        badgeHtml = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-zinc-100 text-zinc-600">GRID</span>`;
      } else {
        const lapStr = targetLaps > 0 ? `L${Math.min(targetLaps, car.laps + 1)}/${targetLaps}` : `L${car.laps + 1}`;
        badgeHtml = `<span class="px-1.5 py-0.5 rounded text-[10px] font-mono bg-sky-100 text-sky-900">${lapStr} · S${car.sector}</span>`;
      }
      if (ref.statusTd.innerHTML !== badgeHtml) {
        ref.statusTd.innerHTML = badgeHtml;
      }

      if (leaderboardBody.children[pos] !== ref.tr) {
        leaderboardBody.insertBefore(ref.tr, leaderboardBody.children[pos] || null);
      }
    });
  }

  function startRace() {
    clearKeys();
    sparks = new SparkSystem();
    const gridSlots = [
      { startOffsetGates: 0, lateralOffset: -8 },
      { startOffsetGates: -2, lateralOffset: 8 },
      { startOffsetGates: -4, lateralOffset: -8 },
      { startOffsetGates: -6, lateralOffset: 8 },
      { startOffsetGates: -8, lateralOffset: 0 },
    ];

    const roster = [
      {
        id: 'alpha',
        label: 'ALP',
        fullName: 'Alpha Champion',
        origin: 'Independent Lineage A',
        color: '#F59E0B',
        brain: getChampionBrain(),
      },
      {
        id: 'endurance',
        label: 'END',
        fullName: 'Endurance Champ',
        origin: 'Independent Lineage B',
        color: '#10B981',
        brain: getEnduranceBrain(),
      },
      {
        id: 'oval',
        label: 'OVL',
        fullName: 'Oval Specialist',
        origin: 'Trained: Left Oval Only',
        color: '#F43F5E',
        brain: getOvalSpecialistBrain(),
      },
      {
        id: 'reflex',
        label: 'REF',
        fullName: 'Hand-Tuned Reflex',
        origin: 'Linear Rule Baseline',
        color: '#8B5CF6',
        brain: buildHandWiredBrain(),
      },
    ];

    if (humanInRace) {
      roster.push({
        id: 'human',
        label: 'YOU',
        fullName: 'You (Manual)',
        origin: 'WASD / Arrow Keys',
        color: '#0EA5E9',
        isManual: true,
        brain: null,
      });
    } else if (savedUserEntry) {
      roster.push({
        id: 'user',
        label: 'USR',
        fullName: `Your ${savedUserEntry.label}`,
        origin: `Saved from ${savedUserEntry.source}`,
        color: '#0EA5E9',
        brain: savedUserEntry.brain.clone(),
      });
    } else {
      roster.push({
        id: 'random',
        label: 'G0',
        fullName: 'Gen 0 Untrained',
        origin: '50 Random Weights',
        color: '#94A3B8',
        brain: new NeuralNetwork(),
      });
    }

    cars = roster.map((entry, idx) => {
      const slot = gridSlots[idx];
      const car = new Car(currentTrack, entry.brain, {
        id: entry.id,
        label: entry.label,
        color: entry.color,
        isManual: !!entry.isManual,
        targetLaps,
        recordTrail: true,
        startOffsetGates: slot.startOffsetGates,
        lateralOffset: slot.lateralOffset,
      });
      car._fullName = entry.fullName;
      car._origin = entry.origin;
      return car;
    });

    if (!cars.some((c) => c.id === focusCarId)) {
      focusCarId = cars[0].id;
    }

    if (trackTitleEl) trackTitleEl.textContent = currentTrack.name;
    if (trackMetaEl) {
      trackMetaEl.textContent = `${currentTrack.subtitle} · Perimeter ${Math.round(currentTrack.totalLength)}px · Half-width ${currentTrack.halfWidth}px`;
    }

    buildLeaderboardRows();
    selectDriver(focusCarId);
  }

  function setActiveTrackBtn(id) {
    trackBtns.forEach((b) => {
      const on = b.dataset.p3Track === id;
      b.classList.toggle('bg-zinc-900', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('bg-white', !on);
      b.classList.toggle('text-zinc-700', !on);
    });
  }

  trackBtns.forEach((b) => {
    b.addEventListener('click', () => {
      exitDrawMode();
      currentTrack = createTrack(b.dataset.p3Track);
      setActiveTrackBtn(b.dataset.p3Track);
      playClickTick(580);
      startRace();
    });
  });

  genCompSlider?.addEventListener('input', () => {
    if (genCompVal) genCompVal.textContent = genCompSlider.value;
  });
  genWidthSlider?.addEventListener('input', () => {
    if (genWidthVal) genWidthVal.textContent = `${Number(genWidthSlider.value) * 2}px`;
  });

  genBtn?.addEventListener('click', () => {
    exitDrawMode();
    const complexity = Number(genCompSlider?.value || 4);
    const halfWidth = Number(genWidthSlider?.value || 33);
    currentTrack = generateRandomTrack(Date.now() + Math.floor(Math.random() * 10000), {
      complexity,
      halfWidth,
    });
    setActiveTrackBtn('');
    playClickTick(660);
    startRace();
  });

  function enterDrawMode() {
    drawMode = true;
    strokePts = [];
    if (drawErrorEl) {
      drawErrorEl.textContent = '';
      drawErrorEl.classList.add('hidden');
    }
    drawBar?.classList.remove('hidden');
    drawBtn?.classList.add('bg-[#e85028]', 'text-white', 'border-[#e85028]');
    drawBtn?.classList.remove('bg-white', 'text-zinc-800', 'border-zinc-300');
    trackCanvas.style.cursor = 'crosshair';
  }
  function exitDrawMode() {
    drawMode = false;
    isDrawing = false;
    strokePts = [];
    drawBar?.classList.add('hidden');
    drawBtn?.classList.remove('bg-[#e85028]', 'text-white', 'border-[#e85028]');
    drawBtn?.classList.add('bg-white', 'text-zinc-800', 'border-zinc-300');
    trackCanvas.style.cursor = 'default';
  }

  drawBtn?.addEventListener('click', () => (drawMode ? exitDrawMode() : enterDrawMode()));
  drawCancelBtn?.addEventListener('click', exitDrawMode);
  drawWidthSlider?.addEventListener('input', () => {
    drawHalfWidth = Number(drawWidthSlider.value);
    if (drawWidthVal) drawWidthVal.textContent = `${drawHalfWidth * 2}px`;
  });

  function worldCoords(e) {
    const rect = trackCanvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * WORLD_WIDTH,
      y: ((e.clientY - rect.top) / rect.height) * WORLD_HEIGHT,
    };
  }

  trackCanvas.addEventListener('pointerdown', (e) => {
    if (!drawMode) return;
    isDrawing = true;
    strokePts = [worldCoords(e)];
    if (drawErrorEl) drawErrorEl.classList.add('hidden');
    trackCanvas.setPointerCapture(e.pointerId);
  });

  trackCanvas.addEventListener('pointermove', (e) => {
    if (!drawMode || !isDrawing) return;
    const pt = worldCoords(e);
    const last = strokePts[strokePts.length - 1];
    if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > 9) {
      strokePts.push(pt);
    }
  });

  const completeStroke = () => {
    if (!drawMode || !isDrawing) return;
    isDrawing = false;
    const { track: custom, error } = buildTrackFromUserStroke(strokePts, drawHalfWidth);
    if (custom) {
      currentTrack = custom;
      setActiveTrackBtn('');
      exitDrawMode();
      playMilestoneChime(4);
      onDiscovery?.('architect');
      startRace();
    } else {
      strokePts = [];
      if (drawErrorEl && error) {
        drawErrorEl.textContent = error;
        drawErrorEl.classList.remove('hidden');
      }
    }
  };
  trackCanvas.addEventListener('pointerup', completeStroke);
  trackCanvas.addEventListener('pointercancel', completeStroke);

  lapsSelect?.addEventListener('change', () => {
    targetLaps = Number(lapsSelect.value);
    startRace();
  });

  function setSpeed(s) {
    speed = s;
    speedBtns.forEach((b) => {
      const on = Number(b.dataset.p3Speed) === s;
      b.classList.toggle('bg-zinc-900', on);
      b.classList.toggle('text-white', on);
      b.classList.toggle('bg-white', !on);
      b.classList.toggle('text-zinc-700', !on);
    });
  }
  speedBtns.forEach((b) => b.addEventListener('click', () => setSpeed(Number(b.dataset.p3Speed))));
  setSpeed(1);

  restartBtn?.addEventListener('click', startRace);
  pauseBtn?.addEventListener('click', () => {
    paused = !paused;
    pauseBtn.textContent = paused ? 'Resume' : 'Pause';
  });

  blindfoldBtn?.addEventListener('click', () => {
    blindfold = !blindfold;
    blindfoldBtn.textContent = blindfold ? 'Show Track' : 'Blindfold';
    blindfoldBtn.classList.toggle('bg-zinc-900', blindfold);
    blindfoldBtn.classList.toggle('text-white', blindfold);
    blindfoldBtn.classList.toggle('bg-white', !blindfold);
    blindfoldBtn.classList.toggle('text-zinc-800', !blindfold);
    playClickTick(560);
  });

  humanToggle?.addEventListener('change', () => {
    humanInRace = humanToggle.checked;
    if (humanInRace) focusCarId = 'human';
    startRace();
  });

  netCanvas.style.cursor = 'pointer';
  netCanvas.addEventListener('click', (e) => {
    const fc = getFocusedCar();
    if (!fc || !fc.brain) return;
    const rect = netCanvas.getBoundingClientRect();
    const mx = ((e.clientX - rect.left) / rect.width) * 340;
    const my = ((e.clientY - rect.top) / rect.height) * 235;
    const hit = hitTestNeuron(mx, my, 340, 235, 2);
    if (!hit) return;
    if (hit.layer === 0) fc.brain.mutedInputs[hit.index] = !fc.brain.mutedInputs[hit.index];
    else if (hit.layer === 1) fc.brain.mutedHidden[hit.index] = !fc.brain.mutedHidden[hit.index];
    playClickTick(460);
    onDiscovery?.('overfit');
    updateFaultText();
  });

  noiseSlider?.addEventListener('input', () => {
    const pct = Number(noiseSlider.value);
    if (noiseVal) noiseVal.textContent = `${pct}%`;
    const fc = getFocusedCar();
    if (fc && fc.brain) {
      fc.brain.sensorNoise = pct / 100;
      if (pct > 0) onDiscovery?.('overfit');
    }
    updateFaultText();
  });

  healBtn?.addEventListener('click', () => {
    cars.forEach((c) => {
      if (c.brain) {
        c.brain.mutedInputs.fill(false);
        c.brain.mutedHidden.fill(false);
        c.brain.sensorNoise = 0;
      }
    });
    syncNoiseSliderToFocused();
    updateFaultText();
  });

  /**
   * FIX: Async time-sliced Championship simulator (1 circuit per animation frame — zero UI hitch!)
   */
  function runChampionshipAsync() {
    if (!champTableBody || championshipRunning) return;
    championshipInitialized = true;
    championshipRunning = true;
    if (champRunBtn) {
      champRunBtn.disabled = true;
      champRunBtn.textContent = 'Simulating Circuit 1 / 6...';
    }

    const circuits = [
      { name: 'Alpine Switchbacks', track: createTrack('unseen-alpine'), unseen: true },
      { name: 'Narrow Canyon Run', track: createTrack('unseen-canyon'), unseen: true },
      { name: 'Apex Valley GP', track: createTrack('unseen-monza'), unseen: true },
      { name: 'Serpent Basin', track: createTrack('unseen-serpent'), unseen: true },
      { name: 'Fresh Procedural GP', track: generateRandomTrack(Date.now()), unseen: true },
      { name: 'Left-Turn Speedway (Control)', track: createTrack('oval-speedway'), unseen: false },
    ];

    const drivers = [
      { id: 'alpha', name: 'Alpha Champion', color: '#F59E0B', brain: getChampionBrain(), pts: 0, results: [] },
      { id: 'endurance', name: 'Endurance Champ', color: '#10B981', brain: getEnduranceBrain(), pts: 0, results: [] },
      { id: 'reflex', name: 'Hand-Tuned Reflex', color: '#8B5CF6', brain: buildHandWiredBrain(), pts: 0, results: [] },
      { id: 'oval', name: 'Oval Specialist', color: '#F43F5E', brain: getOvalSpecialistBrain(), pts: 0, results: [] },
    ];

    if (savedUserEntry) {
      drivers.push({
        id: 'user',
        name: `Your ${savedUserEntry.label}`,
        color: '#0EA5E9',
        brain: savedUserEntry.brain.clone(),
        pts: 0,
        results: [],
      });
    }

    const POINTS = [25, 18, 15, 12, 10];
    let cIdx = 0;

    function stepOneCircuit() {
      const c = circuits[cIdx];
      const runs = drivers.map((d) => {
        const car = new Car(c.track, d.brain.clone(), { targetLaps: 1 });
        for (let t = 0; t < 2400 && car.alive && !car.finished; t++) car.step();
        return {
          driver: d,
          finished: car.finished,
          finishTick: car.finishTick,
          pct: Math.round(car.lapProgressPercent),
        };
      });

      runs.sort((a, b) => {
        if (a.finished && b.finished) return a.finishTick - b.finishTick;
        if (a.finished) return -1;
        if (b.finished) return 1;
        return b.pct - a.pct;
      });

      runs.forEach((r, rank) => {
        const awarded = c.unseen && r.finished ? POINTS[rank] || 8 : 0;
        r.driver.pts += awarded;
        r.driver.results.push({
          finished: r.finished,
          time: r.finishTick ? `${(r.finishTick / 60).toFixed(1)}s` : `${r.pct}%`,
          rank: rank + 1,
        });
      });

      cIdx++;
      if (cIdx < circuits.length) {
        if (champRunBtn) champRunBtn.textContent = `Simulating Circuit ${cIdx + 1} / ${circuits.length}...`;
        requestAnimationFrame(stepOneCircuit);
      } else {
        drivers.sort((a, b) => b.pts - a.pts);
        champTableBody.innerHTML = '';
        drivers.forEach((d, idx) => {
          const tr = document.createElement('tr');
          tr.className = 'border-t border-zinc-200 text-xs font-mono';
          const cells = d.results
            .map((res) =>
              res.finished
                ? `<td class="py-2.5 px-2 text-center"><span class="px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-900 border border-emerald-300">P${res.rank} · ${res.time}</span></td>`
                : `<td class="py-2.5 px-2 text-center"><span class="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 border border-rose-200">DNF ${res.time}</span></td>`
            )
            .join('');

          tr.innerHTML = `
            <td class="py-2.5 pr-3 text-zinc-900 whitespace-nowrap">
              <span class="text-zinc-400 mr-1.5">${idx + 1}.</span>
              <span class="inline-block w-2.5 h-2.5 rounded-sm mr-1.5 align-middle" style="background:${d.color}"></span>
              <span class="font-sans font-semibold">${d.name}</span>
            </td>
            ${cells}
            <td class="py-2.5 pl-3 text-right font-bold text-[#c23b18]">${d.pts} pts</td>
          `;
          champTableBody.appendChild(tr);
        });

        championshipRunning = false;
        if (champRunBtn) {
          champRunBtn.disabled = false;
          champRunBtn.textContent = 'Re-Run Championship (New Random GP)';
        }
      }
    }

    requestAnimationFrame(stepOneCircuit);
  }

  champRunBtn?.addEventListener('click', runChampionshipAsync);

  setActiveTrackBtn('unseen-alpine');
  startRace();

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(trackCanvas);
  let uiCounter = 0;

  function frame() {
    if (isPageActive() && visible) {
      if (!paused && !drawMode) {
        const steps = humanInRace ? 1 : speed;
        for (let s = 0; s < steps; s++) {
          for (let i = 0; i < cars.length; i++) {
            const c = cars[i];
            if (!c.alive || c.finished) continue;
            if (c.isManual) {
              const steer = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
              const throttle = (keys.up ? 1 : 0) - (keys.down ? 1 : 0);
              c.step({ steer, throttle });
            } else {
              c.step();
            }
          }
          sparks.trackCars(cars, steps <= 2);
        }
      }

      uiCounter++;
      if (uiCounter % 8 === 0) {
        updateLeaderboard();
      }

      const fc = getFocusedCar();
      const tCtx = setupHiDPICanvas(trackCanvas, WORLD_WIDTH, WORLD_HEIGHT);
      drawTrackScene(tCtx, currentTrack, cars, {
        blindfold: blindfold && !drawMode,
        focusCar: fc,
        focusColor: fc?.color || '#F59E0B',
        raceMode: true,
        showDead: true,
        customStroke: drawMode ? strokePts : null,
        drawWidth: drawHalfWidth,
        sparks,
      });

      const nCtx = setupHiDPICanvas(netCanvas, 340, 235);
      if (fc && fc.brain) {
        drawNeuralNetwork(nCtx, fc.brain, 340, 235, {
          interactiveHint: 'Click any sensor or hidden neuron to inject a fault',
        });
      } else {
        nCtx.fillStyle = '#11141C';
        nCtx.fillRect(0, 0, 340, 235);
        nCtx.fillStyle = '#94A3B8';
        nCtx.font = '500 11px ui-monospace, SFMono-Regular, Menlo, monospace';
        nCtx.textAlign = 'center';
        nCtx.fillText('Human Driver Active (No Neural Net)', 170, 118);
      }
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);

  return {
    onPageEnter() {
      if (!championshipInitialized) {
        runChampionshipAsync();
      }
    },
    registerUserBrain(entry) {
      savedUserEntry = entry;
      if (!humanInRace) {
        focusCarId = 'user';
      }
      startRace();
      if (championshipInitialized) runChampionshipAsync();
    },
  };
}
