/**
 * heroDodge.js
 * Micro-Explorable #1 (Page 1 Hero Hook — live in the first 5 seconds!):
 * A close-up 13-neuron blind car glides through an endless chicane corridor.
 * Click or drag anywhere on the asphalt to drop orange traffic cones and watch
 * the 5 laser rays detect and dodge your brand-new obstacle in real time.
 */

import { getChampionBrain } from '../engine/presets.js';
import {
  drawCarBody,
  drawSensorRays,
  sensorColor,
  setupHiDPICanvas,
  SparkSystem,
} from '../engine/renderer.js';
import { playClickTick } from '../engine/sound.js';

const W = 960;
const H = 260;

function raySegmentHit(ox, oy, dx, dy, maxDist, x1, y1, x2, y2) {
  const sx = x2 - x1;
  const sy = y2 - y1;
  const denom = dx * sy - dy * sx;
  if (Math.abs(denom) < 1e-8) return null;
  const qpx = x1 - ox;
  const qpy = y1 - oy;
  const t = (qpx * sy - qpy * sx) / denom;
  if (t < 0 || t > maxDist) return null;
  const u = (qpx * dy - qpy * dx) / denom;
  if (u < 0 || u > 1) return null;
  return t;
}

export function initHeroDodge({ isPageActive, onDiscovery }) {
  const canvas = document.getElementById('p1-hero-canvas');
  if (!canvas) return;

  const blindBtn = document.getElementById('p1-hero-blind');
  const clearBtn = document.getElementById('p1-hero-clear');
  const countEl = document.getElementById('p1-hero-cones');
  const statusEl = document.getElementById('p1-hero-status');

  const brain = getChampionBrain();
  const sparks = new SparkSystem();
  let blindfold = false;
  let dodges = 0;

  // Build gentle undulating top & bottom corridor walls
  const topWall = [];
  const botWall = [];
  const wallSegs = [];
  const steps = 44;
  for (let i = 0; i <= steps; i++) {
    const x = (i / steps) * W;
    const wave = Math.sin((x / W) * Math.PI * 2) * 26;
    topWall.push({ x, y: 42 + wave });
    botWall.push({ x, y: H - 42 + wave });
  }
  for (let i = 0; i < steps; i++) {
    wallSegs.push({ x1: topWall[i].x, y1: topWall[i].y, x2: topWall[i + 1].x, y2: topWall[i + 1].y });
    wallSegs.push({ x1: botWall[i].x, y1: botWall[i].y, x2: botWall[i + 1].x, y2: botWall[i + 1].y });
  }

  // Start with 2 pre-placed traffic cones so the car is ALREADY visibly dodging on frame 1!
  let cones = [
    { x: 410, y: 125, r: 15, passed: false },
    { x: 720, y: 155, r: 15, passed: false },
  ];

  const car = {
    x: 90,
    y: H / 2,
    angle: 0,
    speed: 3.1,
    lastSteer: 0,
    lastThrottle: 0.4,
    alive: true,
    sensorRange: 185,
    sensors: [],
    trail: [],
    color: '#E85028',
  };

  function resetCar() {
    car.x = 55;
    car.y = H / 2 + Math.sin((55 / W) * Math.PI * 2) * 26;
    car.angle = 0.08;
    car.speed = 2.8;
    car.alive = true;
    car.trail = [];
    cones.forEach((c) => (c.passed = false));
  }

  function allObstacleSegments() {
    const segs = [...wallSegs];
    // Approximate each circular traffic cone as an octagon of wall segments
    for (const c of cones) {
      const sides = 8;
      for (let i = 0; i < sides; i++) {
        const a1 = (i / sides) * Math.PI * 2;
        const a2 = ((i + 1) / sides) * Math.PI * 2;
        segs.push({
          x1: c.x + Math.cos(a1) * c.r,
          y1: c.y + Math.sin(a1) * c.r,
          x2: c.x + Math.cos(a2) * c.r,
          y2: c.y + Math.sin(a2) * c.r,
        });
      }
    }
    return segs;
  }

  function castSensors(segs) {
    const spread = (65 * Math.PI) / 180;
    const offsets = [-spread, -spread * 0.5, 0, spread * 0.5, spread];
    const out = [];
    for (let i = 0; i < 5; i++) {
      const ang = car.angle + offsets[i];
      const dx = Math.cos(ang);
      const dy = Math.sin(ang);
      let best = car.sensorRange;
      for (let w = 0; w < segs.length; w++) {
        const s = segs[w];
        const hit = raySegmentHit(car.x, car.y, dx, dy, best, s.x1, s.y1, s.x2, s.y2);
        if (hit !== null && hit < best) best = hit;
      }
      out.push({
        angle: ang,
        dist: best,
        norm: best / car.sensorRange,
        hitX: car.x + dx * best,
        hitY: car.y + dy * best,
        muted: false,
      });
    }
    car.sensors = out;
  }

  function checkHit() {
    const wave = Math.sin((car.x / W) * Math.PI * 2) * 26;
    if (car.y < 42 + wave + 8 || car.y > H - 42 + wave - 8) return true;
    for (const c of cones) {
      if (Math.hypot(car.x - c.x, car.y - c.y) < c.r + 7) return true;
    }
    return false;
  }

  // Pointer interaction: click to drop a cone, or drag an existing cone!
  let draggedCone = null;

  function toLocal(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }

  canvas.style.cursor = 'crosshair';
  canvas.addEventListener('pointerdown', (e) => {
    const pt = toLocal(e);
    // Check if grabbing existing cone
    const hit = cones.find((c) => Math.hypot(c.x - pt.x, c.y - pt.y) <= c.r + 10);
    if (hit) {
      draggedCone = hit;
      canvas.setPointerCapture(e.pointerId);
      return;
    }
    // Otherwise drop a new traffic cone right inside the road!
    const wave = Math.sin((pt.x / W) * Math.PI * 2) * 26;
    const clampedY = Math.max(58 + wave, Math.min(H - 58 + wave, pt.y));
    const clampedX = Math.max(120, Math.min(W - 60, pt.x));
    const newCone = { x: clampedX, y: clampedY, r: 15, passed: false };
    cones.push(newCone);
    if (cones.length > 7) cones.shift();
    draggedCone = newCone;
    canvas.setPointerCapture(e.pointerId);
    playClickTick(620);
    if (countEl) countEl.textContent = `${cones.length} obstacle${cones.length === 1 ? '' : 's'}`;
    onDiscovery?.('dodge');
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!draggedCone) return;
    const pt = toLocal(e);
    const wave = Math.sin((pt.x / W) * Math.PI * 2) * 26;
    draggedCone.x = Math.max(110, Math.min(W - 55, pt.x));
    draggedCone.y = Math.max(58 + wave, Math.min(H - 58 + wave, pt.y));
  });

  const endDrag = () => {
    draggedCone = null;
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  blindBtn?.addEventListener('click', () => {
    blindfold = !blindfold;
    blindBtn.textContent = blindfold ? 'Show Corridor' : 'Blindfold View';
    blindBtn.classList.toggle('bg-zinc-900', blindfold);
    blindBtn.classList.toggle('text-white', blindfold);
    blindBtn.classList.toggle('bg-white', !blindfold);
    blindBtn.classList.toggle('text-zinc-800', !blindfold);
    playClickTick(520);
  });

  clearBtn?.addEventListener('click', () => {
    cones = [];
    if (countEl) countEl.textContent = '0 obstacles';
    playClickTick(420);
  });

  if (countEl) countEl.textContent = `${cones.length} obstacles`;

  let visible = true;
  new IntersectionObserver((e) => (visible = e[0].isIntersecting), { threshold: 0.02 }).observe(canvas);
  let deadPause = 0;

  function frame() {
    if (isPageActive() && visible) {
      const segs = allObstacleSegments();

      if (car.alive) {
        castSensors(segs);
        const [steer, throttle] = brain.forward(car.sensors.map((s) => s.norm));
        car.lastSteer = steer;
        car.lastThrottle = throttle;

        const targetSpd = 1.6 + ((throttle + 1) * 0.5) * 2.2;
        car.speed += (targetSpd - car.speed) * 0.2;
        car.angle += steer * 0.068;
        // Gently prevent turning completely backward in the endless corridor
        if (car.angle > Math.PI * 0.45) car.angle = Math.PI * 0.45;
        if (car.angle < -Math.PI * 0.45) car.angle = -Math.PI * 0.45;

        car.x += Math.cos(car.angle) * car.speed;
        car.y += Math.sin(car.angle) * car.speed;

        car.trail.push({ x: car.x, y: car.y, speed: car.speed, maxSpeed: 3.8 });
        if (car.trail.length > 65) car.trail.shift();

        // Count clean dodges
        for (const c of cones) {
          if (!c.passed && car.x > c.x + c.r + 6) {
            c.passed = true;
            dodges++;
            if (statusEl) statusEl.textContent = `13 neurons · ${dodges} obstacle${dodges === 1 ? '' : 's'} dodged live`;
          }
        }

        if (checkHit()) {
          car.alive = false;
          sparks.emit(car.x, car.y, true);
          deadPause = 0;
        } else if (car.x > W - 12) {
          resetCar();
        }
        castSensors(segs);
      } else {
        deadPause++;
        if (deadPause > 42) resetCar();
      }

      // Render close-up corridor
      const ctx = setupHiDPICanvas(canvas, W, H);
      ctx.fillStyle = blindfold ? '#07090F' : '#11141C';
      ctx.fillRect(0, 0, W, H);

      // Subtle blueprint grid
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

      if (!blindfold) {
        // Road asphalt fill
        ctx.beginPath();
        ctx.moveTo(topWall[0].x, topWall[0].y);
        for (let i = 1; i < topWall.length; i++) ctx.lineTo(topWall[i].x, topWall[i].y);
        for (let i = botWall.length - 1; i >= 0; i--) ctx.lineTo(botWall[i].x, botWall[i].y);
        ctx.closePath();
        ctx.fillStyle = '#1E2433';
        ctx.fill();

        // Center dashed line
        ctx.save();
        ctx.setLineDash([10, 14]);
        ctx.strokeStyle = 'rgba(203,213,225,0.16)';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let i = 0; i < topWall.length; i++) {
          const mx = topWall[i].x;
          const my = (topWall[i].y + botWall[i].y) * 0.5;
          if (i === 0) ctx.moveTo(mx, my);
          else ctx.lineTo(mx, my);
        }
        ctx.stroke();
        ctx.restore();

        // Alternating F1 red-cream kerbs on top & bottom edges
        for (let i = 0; i < steps; i++) {
          ctx.strokeStyle = i % 2 === 0 ? '#E85028' : '#F6F3EC';
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(topWall[i].x, topWall[i].y);
          ctx.lineTo(topWall[i + 1].x, topWall[i + 1].y);
          ctx.stroke();
          ctx.beginPath();
          ctx.moveTo(botWall[i].x, botWall[i].y);
          ctx.lineTo(botWall[i + 1].x, botWall[i + 1].y);
          ctx.stroke();
        }

        // Traffic cones / obstacles
        for (const c of cones) {
          ctx.save();
          ctx.fillStyle = 'rgba(0,0,0,0.35)';
          ctx.beginPath();
          ctx.arc(c.x + 2, c.y + 3, c.r + 1, 0, Math.PI * 2);
          ctx.fill();

          ctx.fillStyle = '#E85028';
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = '#F6F3EC';
          ctx.lineWidth = 2.5;
          ctx.stroke();

          ctx.fillStyle = '#F6F3EC';
          ctx.beginPath();
          ctx.arc(c.x, c.y, c.r * 0.42, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }

      // Speed trail
      if (car.trail.length > 1) {
        ctx.save();
        ctx.lineCap = 'round';
        for (let i = 1; i < car.trail.length; i++) {
          const p0 = car.trail[i - 1];
          const p1 = car.trail[i];
          const normS = Math.max(0, Math.min(1, (p1.speed - 1.5) / 2.3));
          ctx.strokeStyle = sensorColor(normS, (i / car.trail.length) * 0.65);
          ctx.lineWidth = 2 + (i / car.trail.length) * 2.5;
          ctx.beginPath();
          ctx.moveTo(p0.x, p0.y);
          ctx.lineTo(p1.x, p1.y);
          ctx.stroke();
        }
        ctx.restore();
      }

      if (car.alive) drawSensorRays(ctx, car, blindfold);
      drawCarBody(ctx, car, { isFocus: true, color: '#F59E0B', scale: 1.25 });
      sparks.updateAndDraw(ctx);

      // Subtle interactive prompt inside corner
      ctx.save();
      ctx.fillStyle = 'rgba(17, 20, 28, 0.78)';
      ctx.beginPath();
      ctx.roundRect(12, 10, 290, 24, 5);
      ctx.fill();
      ctx.fillStyle = '#CBD5E1';
      ctx.font = '600 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillText('CLICK OR DRAG ON ROAD TO DROP OBSTACLES', 22, 26);
      ctx.restore();
    }
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
}
