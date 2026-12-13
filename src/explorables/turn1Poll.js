/**
 * turn1Poll.js
 * Micro-Explorable #5 (Page 3 Intro Prediction Poll):
 * "Who Survives Turn 1?"
 * Before launching the full 5-car Grand Prix, the reader predicts which of three
 * drivers (Hand-Tuned Reflex, Oval Specialist, 13-Neuron Champion) clears the first
 * right-hand hairpin on Alpine Switchbacks — then watches a crisp 4-second zoomed micro-race!
 */

import { createTrack } from '../engine/track.js';
import { Car } from '../engine/physics.js';
import {
  buildHandWiredBrain,
  getChampionBrain,
  getOvalSpecialistBrain,
} from '../engine/presets.js';
import {
  drawCarBody,
  drawSensorRays,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick, playMilestoneChime } from '../engine/sound.js';

export function initTurn1Poll({ isPageActive, onDiscovery }) {
  const canvas = document.getElementById('p3-poll-canvas');
  const choiceBtns = document.querySelectorAll('[data-poll-choice]');
  const verdictEl = document.getElementById('p3-poll-verdict');
  const replayBtn = document.getElementById('p3-poll-replay');
  if (!canvas || !choiceBtns.length) return;

  const track = createTrack('unseen-alpine');
  const W = 680;
  const H = 250;

  // Zoom tightly on Alpine Switchbacks opening straight + Turn 1 right hairpin (x: 110..1085, y: 20..280)
  const viewX = 110;
  const viewY = 22;
  const viewW = 975;
  const viewH = 260;

  const sx = W / viewW;
  const sy = H / viewH;

  let cars = [];
  let sparks = new SparkSystem();
  let running = false;
  let ticks = 0;
  let userChoice = null;
  let verdictShown = false;

  function buildContenders() {
    sparks = new SparkSystem();
    ticks = 0;
    verdictShown = false;
    cars = [
      new Car(track, getChampionBrain(), {
        id: 'champ',
        label: 'CHAMP',
        color: '#10B981',
        lateralOffset: -8,
        recordTrail: true,
      }),
      new Car(track, getOvalSpecialistBrain(), {
        id: 'oval',
        label: 'OVAL',
        color: '#F43F5E',
        lateralOffset: 0,
        recordTrail: true,
      }),
      new Car(track, buildHandWiredBrain(), {
        id: 'reflex',
        label: 'REFLEX',
        color: '#A78BFA',
        lateralOffset: 8,
        recordTrail: true,
      }),
    ];
  }

  choiceBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      userChoice = btn.dataset.pollChoice;
      choiceBtns.forEach((b) => {
        const picked = b === btn;
        b.classList.toggle('bg-zinc-900', picked);
        b.classList.toggle('text-white', picked);
        b.classList.toggle('border-zinc-900', picked);
        b.classList.toggle('bg-white', !picked);
        b.classList.toggle('text-zinc-800', !picked);
      });
      playClickTick(620);
      buildContenders();
      running = true;
      replayBtn?.classList.remove('hidden');
      if (verdictEl) {
        verdictEl.textContent = 'Running Turn 1 micro-race... watch the three cars enter the right-hand hairpin!';
        verdictEl.className = 'mt-3 text-xs font-mono text-zinc-600';
      }
      onDiscovery?.('overfit');
    });
  });

  replayBtn?.addEventListener('click', () => {
    buildContenders();
    running = true;
    playClickTick(560);
  });

  buildContenders();

  function showVerdict() {
    verdictShown = true;
    if (!verdictEl) return;

    // Dynamically inspect actual simulation outcomes instead of hardcoding!
    const champ = cars.find((c) => c.id === 'champ');
    const oval = cars.find((c) => c.id === 'oval');
    const reflex = cars.find((c) => c.id === 'reflex');
    const champOk = !!(champ && champ.alive);
    const ovalOk = !!(oval && oval.alive);
    const reflexOk = !!(reflex && reflex.alive);

    const actualOutcome =
      champOk && ovalOk && reflexOk
        ? 'all-3'
        : champOk && reflexOk && !ovalOk
          ? 'champ-reflex'
          : 'champ-only';

    const isCorrect = userChoice === actualOutcome;
    const summary = `Live outcome — CHAMP: ${champOk ? 'Cleared Turn 1' : `DNF ${Math.round(champ.lapProgressPercent)}%`}, OVAL: ${ovalOk ? 'Cleared' : `Crashed at ${Math.round(oval.lapProgressPercent)}%`}, REFLEX: ${reflexOk ? 'Cleared' : `Crashed at ${Math.round(reflex.lapProgressPercent)}%`}.`;

    if (isCorrect) {
      playMilestoneChime(4);
      verdictEl.innerHTML = `<strong class="text-emerald-700">Spot on!</strong> ${summary} The Oval Specialist looked fast down the straight, then failed the moment the road turned right.`;
    } else {
      verdictEl.innerHTML = `<strong class="text-amber-700">Surprise result:</strong> ${summary} The Oval Specialist memorized only left turns, so its very first right-hand corner was fatal.`;
    }
    verdictEl.className =
      'mt-3 text-xs sm:text-sm text-zinc-800 leading-relaxed bg-amber-50 border border-amber-200 rounded-lg p-3';
  }

  let visible = false;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(canvas);

  function frame() {
    if (isPageActive() && visible) {
      if (running) {
        for (let s = 0; s < 2; s++) {
          ticks++;
          cars.forEach((c) => c.step());
          sparks.trackCars(cars, true);
        }
        if (ticks >= 320 || cars.every((c) => !c.alive)) {
          running = false;
          if (!verdictShown && userChoice) showVerdict();
        }
      }

      const ctx = setupHiDPICanvas(canvas, W, H);
      ctx.fillStyle = '#11141C';
      ctx.fillRect(0, 0, W, H);

      ctx.save();
      ctx.scale(sx, sy);
      ctx.translate(-viewX, -viewY);

      // Draw zoomed Alpine Switchbacks Turn 1
      ctx.beginPath();
      track.outerWall.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
      ctx.closePath();
      for (let i = track.innerWall.length - 1; i >= 0; i--) {
        const p = track.innerWall[i];
        if (i === track.innerWall.length - 1) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
      ctx.fillStyle = '#1E2433';
      ctx.fill('evenodd');

      // Walls + red-cream apex kerbs
      const strokeW = (pts) => {
        ctx.beginPath();
        pts.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
        ctx.closePath();
        ctx.strokeStyle = '#64748B';
        ctx.lineWidth = 3;
        ctx.stroke();
      };
      strokeW(track.outerWall);
      strokeW(track.innerWall);

      for (let i = 32; i < 72; i++) {
        const a = track.outerWall[i];
        const b = track.outerWall[i + 1];
        ctx.strokeStyle = i % 2 === 0 ? '#E85028' : '#F6F3EC';
        ctx.lineWidth = 5;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
      }

      // Trails & cars
      cars.forEach((c) => {
        if (c.trail.length > 1) {
          ctx.beginPath();
          c.trail.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
          ctx.strokeStyle = c.color;
          ctx.globalAlpha = 0.5;
          ctx.lineWidth = 3;
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
      });

      if (cars[0]?.alive) drawSensorRays(ctx, cars[0], false);
      cars.forEach((c) => drawCarBody(ctx, c, { isFocus: c.id === 'champ', showLabel: true, color: c.color, scale: 1.2 }));
      sparks.updateAndDraw(ctx);

      ctx.restore();

      // Corner callout inside canvas
      ctx.fillStyle = 'rgba(17, 20, 28, 0.8)';
      ctx.beginPath();
      ctx.roundRect(W - 180, 12, 168, 22, 5);
      ctx.fill();
      ctx.fillStyle = '#F59E0B';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('TURN 1 · FIRST RIGHT BEND', W - 170, 26);
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
