/**
 * tapeVsNet.js
 * Micro-Explorable (Page 4 · Mechanism 04):
 * "Open-Loop Memorization (TAPE) vs. Closed-Loop Generalization (13N)"
 *
 * Pre-records the exact steering & throttle timeline of a clean lap on Grand Circuit Alpha.
 * On the original unmodified track, TAPE drives just as cleanly as the 13-neuron brain.
 * Flip TWO switches to expose the difference between memorizing and learning:
 *   1. Nudge Start (+16px sideways): TAPE crashes on its OWN memorized track in ~2s; 13N self-corrects!
 *   2. Mirror Track (L <-> R): TAPE steers backwards into Turn 1; OVAL crashes; 13N drives cleanly!
 */

import { Track, TRACK_CONFIGS, WORLD_HEIGHT, WORLD_WIDTH } from '../engine/track.js';
import { Car } from '../engine/physics.js';
import { getChampionBrain, getOvalSpecialistBrain } from '../engine/presets.js';
import {
  drawTrackScene,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick } from '../engine/sound.js';

function createAlphaTrack(mirrored = false) {
  const cfg = TRACK_CONFIGS['grand-alpha'];
  const pts = mirrored
    ? cfg.controlPoints.map((p) => ({ x: WORLD_WIDTH - p.x, y: p.y }))
    : cfg.controlPoints;
  return new Track({
    ...cfg,
    id: mirrored ? 'grand-alpha-mirror' : 'grand-alpha',
    name: mirrored ? 'Grand Alpha (Mirrored L <-> R)' : 'Grand Circuit Alpha',
    controlPoints: pts,
  });
}

/**
 * Record an open-loop replay tape of Champion driving Grand Circuit Alpha unmodified.
 */
function recordChampionTape(baseTrack, maxTicks = 1400) {
  const recorder = new Car(baseTrack, getChampionBrain());
  const tape = [];
  for (let t = 0; t < maxTicks && recorder.alive; t++) {
    recorder.step();
    tape.push({ steer: recorder.lastSteer, throttle: recorder.lastThrottle });
  }
  return tape;
}

export function initTapeVsNet({ isPageActive }) {
  const canvas = document.getElementById('p4-gen-canvas');
  const nudgeCheck = document.getElementById('p4-gen-nudge');
  const mirrorCheck = document.getElementById('p4-gen-mirror');
  const relaunchBtn = document.getElementById('p4-gen-relaunch');
  const tapeStatEl = document.getElementById('p4-stat-tape');
  const netStatEl = document.getElementById('p4-stat-net');
  const ovalStatEl = document.getElementById('p4-stat-oval');
  const noteEl = document.getElementById('p4-gen-note');
  if (!canvas) return;

  const normalTrack = createAlphaTrack(false);
  const mirroredTrack = createAlphaTrack(true);
  const recordedTape = recordChampionTape(normalTrack, 1600);

  let nudged = false;
  let mirrored = false;
  let activeTrack = normalTrack;
  let sparks = new SparkSystem();
  let tick = 0;

  let tapeCar = null;
  let netCar = null;
  let ovalCar = null;

  function launch() {
    activeTrack = mirrored ? mirroredTrack : normalTrack;
    const lat = nudged ? 16 : 0;
    sparks = new SparkSystem();
    tick = 0;

    // Open-loop TAPE driver (ignores sensors — blindly replays memorized commands!)
    tapeCar = new Car(activeTrack, null, {
      id: 'tape',
      label: 'TAPE',
      color: '#38BDF8',
      lateralOffset: lat,
      recordTrail: true,
    });
    tapeCar.speed = 1.9;

    // Closed-loop 13-Neuron Champion (memoryless, reactive)
    netCar = new Car(activeTrack, getChampionBrain(), {
      id: '13n',
      label: '13N',
      color: '#10B981',
      lateralOffset: lat,
      recordTrail: true,
    });

    // Overfitted Oval Specialist
    ovalCar = new Car(activeTrack, getOvalSpecialistBrain(), {
      id: 'oval',
      label: 'OVAL',
      color: '#F43F5E',
      lateralOffset: lat,
      recordTrail: true,
    });

    if (noteEl) {
      if (!nudged && !mirrored) {
        noteEl.textContent =
          'Baseline (unmodified training track): TAPE replays memorized commands perfectly alongside 13N. Now toggle Nudge Start or Mirror Track!';
      } else if (nudged && !mirrored) {
        noteEl.textContent =
          'Start nudged +16px sideways: TAPE blindly replays old timing and drifts into the wall on its OWN training track. 13N immediately senses the offset and recovers.';
      } else if (!nudged && mirrored) {
        noteEl.textContent =
          'Circuit mirrored Left <-> Right: TAPE turns the wrong way at Turn 1 and crashes; OVAL fails on flipped bends; 13N drives cleanly because its rules are purely geometric.';
      } else {
        noteEl.textContent =
          'Both Nudged + Mirrored: only the memoryless, balanced 13-neuron policy survives.';
      }
    }
  }

  function stepTapeCar() {
    if (!tapeCar.alive) return;
    const cmd = recordedTape[tick % recordedTape.length] || { steer: 0, throttle: 0 };
    tapeCar.age++;
    tapeCar.lastSteer = cmd.steer;
    tapeCar.lastThrottle = cmd.throttle;
    const targetSpd = tapeCar.minSpeed + ((cmd.throttle + 1) * 0.5) * (tapeCar.maxSpeed - tapeCar.minSpeed);
    tapeCar.speed += (targetSpd - tapeCar.speed) * 0.22;
    tapeCar.angle += cmd.steer * tapeCar.turnRate;
    tapeCar.x += Math.cos(tapeCar.angle) * tapeCar.speed;
    tapeCar.y += Math.sin(tapeCar.angle) * tapeCar.speed;
    if (tapeCar.age % 2 === 0) {
      tapeCar.trail.push({ x: tapeCar.x, y: tapeCar.y, speed: tapeCar.speed, maxSpeed: tapeCar.maxSpeed });
      if (tapeCar.trail.length > 72) tapeCar.trail.shift();
    }
    tapeCar.updateProgress();
    if (tapeCar.checkWallCollision()) {
      tapeCar.alive = false;
      tapeCar.crashReason = 'wall';
    }
  }

  nudgeCheck?.addEventListener('change', () => {
    nudged = nudgeCheck.checked;
    playClickTick(nudged ? 680 : 480);
    launch();
  });

  mirrorCheck?.addEventListener('change', () => {
    mirrored = mirrorCheck.checked;
    playClickTick(mirrored ? 720 : 480);
    launch();
  });

  relaunchBtn?.addEventListener('click', () => {
    playClickTick(560);
    launch();
  });

  launch();

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(canvas);

  function fmtStatus(c) {
    const pct = Math.round(c.lapProgressPercent);
    return c.alive ? `Driving · ${pct}%` : `Crashed · ${pct}%`;
  }

  function frame() {
    if (isPageActive() && visible) {
      for (let s = 0; s < 2; s++) {
        stepTapeCar();
        netCar.step();
        ovalCar.step();
        sparks.trackCars([tapeCar, netCar, ovalCar], false);
        tick++;
      }

      if (tapeStatEl) {
        tapeStatEl.textContent = fmtStatus(tapeCar);
        tapeStatEl.className = `text-xs font-mono font-semibold ${tapeCar.alive ? 'text-sky-700' : 'text-rose-600'}`;
      }
      if (netStatEl) {
        netStatEl.textContent = fmtStatus(netCar);
        netStatEl.className = `text-xs font-mono font-semibold ${netCar.alive ? 'text-emerald-700' : 'text-rose-600'}`;
      }
      if (ovalStatEl) {
        ovalStatEl.textContent = fmtStatus(ovalCar);
        ovalStatEl.className = `text-xs font-mono font-semibold ${ovalCar.alive ? 'text-amber-700' : 'text-rose-600'}`;
      }

      const ctx = setupHiDPICanvas(canvas, WORLD_WIDTH, WORLD_HEIGHT);
      drawTrackScene(ctx, activeTrack, [ovalCar, tapeCar, netCar], {
        focusCar: netCar,
        focusColor: '#10B981',
        raceMode: true,
        showDead: true,
        showSectors: false,
        sparks,
      });
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
