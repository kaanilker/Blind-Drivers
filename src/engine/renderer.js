/**
 * renderer.js
 * High-DPI 2D Canvas renderers with motorsport art direction:
 *   - Curvature-based F1 apex kerbs (red & cream), runoff shadow, sector gates
 *   - Detailed cars: sculpted nose, rear wing, turning front wheels, glowing brake lights
 *   - Speed-heatmap motion trails (coral braking -> amber cornering -> emerald full throttle)
 *   - Lightweight crash spark & shock-ring particle system
 *   - Blindfold sonar radar rings & radial hit glows
 *   - Onion-skin milestone overlays, live 13-neuron graph, and telemetry charts
 */

import { CAR_LENGTH, CAR_WIDTH } from './physics.js';
import { WORLD_HEIGHT, WORLD_WIDTH } from './track.js';
import { playCrashSpark } from './sound.js';

export function setupHiDPICanvas(canvas, logicalW, logicalH) {
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== logicalW * dpr || canvas.height !== logicalH * dpr) {
    canvas.width = logicalW * dpr;
    canvas.height = logicalH * dpr;
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return ctx;
}

export function sensorColor(norm, alpha = 1) {
  if (norm < 0.3) return `rgba(244, 63, 94, ${alpha})`;
  if (norm < 0.6) return `rgba(245, 158, 11, ${alpha})`;
  return `rgba(16, 185, 129, ${alpha})`;
}

/**
 * Maps normalized car speed (0..1) into a racing telemetry color:
 * Braking/slow = coral-red, cornering = amber, full throttle = vibrant emerald-teal.
 */
function speedColor(normSpeed, alpha = 0.65) {
  const t = Math.max(0, Math.min(1, normSpeed));
  if (t < 0.45) {
    const k = t / 0.45;
    const r = Math.round(244 + (245 - 244) * k);
    const g = Math.round(63 + (158 - 63) * k);
    const b = Math.round(94 + (11 - 94) * k);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }
  const k = (t - 0.45) / 0.55;
  const r = Math.round(245 + (16 - 245) * k);
  const g = Math.round(158 + (185 - 158) * k);
  const b = Math.round(11 + (129 - 11) * k);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

/**
 * Lightweight crash spark & shock-ring particle pool.
 */
export class SparkSystem {
  constructor() {
    this.sparks = [];
    this.rings = [];
    this.wasAlive = new WeakMap();
  }

  emit(x, y, withSound = true) {
    if (this.sparks.length > 260) return;
    for (let i = 0; i < 8; i++) {
      const ang = Math.random() * Math.PI * 2;
      const spd = 1.1 + Math.random() * 2.8;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        life: 1.0,
        decay: 0.045 + Math.random() * 0.035,
        hot: i < 3,
      });
    }
    this.rings.push({ x, y, r: 4, maxR: 22, life: 1.0 });
    if (withSound) playCrashSpark();
  }

  /**
   * Automatically emits sparks whenever any car transitions from alive -> crashed.
   */
  trackCars(cars, withSound = true) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      const prev = this.wasAlive.get(c);
      if (prev === true && !c.alive && c.crashReason === 'wall') {
        this.emit(c.x, c.y, withSound);
      }
      this.wasAlive.set(c, c.alive);
    }
  }

  updateAndDraw(ctx) {
    // Expanding shock rings
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const ring = this.rings[i];
      ring.r += (ring.maxR - ring.r) * 0.22;
      ring.life -= 0.065;
      if (ring.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = `rgba(251, 146, 60, ${ring.life * 0.7})`;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(ring.x, ring.y, ring.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Spark streaks
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      const px = p.x;
      const py = p.y;
      p.x += p.vx;
      p.y += p.vy;
      p.vx *= 0.92;
      p.vy *= 0.92;
      p.life -= p.decay;
      if (p.life <= 0) {
        this.sparks.splice(i, 1);
        continue;
      }
      ctx.save();
      ctx.strokeStyle = p.hot
        ? `rgba(254, 243, 199, ${p.life})`
        : `rgba(232, 80, 40, ${p.life})`;
      ctx.lineWidth = p.hot ? 1.8 : 1.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(px, py);
      ctx.lineTo(p.x, p.y);
      ctx.stroke();
      ctx.restore();
    }
  }
}

function drawBlueprintGrid(ctx, w, h, blindfold) {
  ctx.fillStyle = blindfold ? '#07090F' : '#11141C';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = blindfold ? 'rgba(56, 189, 248, 0.04)' : 'rgba(148, 163, 184, 0.05)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  for (let x = 0; x <= w; x += 48) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = 0; y <= h; y += 48) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();
}

/**
 * Draw F1 curvature-based red & cream kerbs along sharp corners.
 */
function drawApexKerbs(ctx, track) {
  const tangents = track.tangents;
  const outer = track.outerWall;
  const inner = track.innerWall;
  const m = tangents.length;

  ctx.save();
  ctx.lineWidth = 4.2;
  ctx.lineCap = 'butt';

  for (let i = 0; i < m; i++) {
    const prev = tangents[(i - 1 + m) % m];
    const next = tangents[(i + 1) % m];
    // Signed cross product = sin(turnAngle)
    const cross = prev.x * next.y - prev.y * next.x;
    if (Math.abs(cross) < 0.045) continue;

    // Paint kerb on the apex wall (and outer exit wall) in alternating vermilion / cream
    const wall = cross > 0 ? outer : inner;
    const a = wall[i];
    const b = wall[(i + 1) % m];
    ctx.strokeStyle = i % 2 === 0 ? '#E85028' : '#F6F3EC';
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawTrackGeometry(ctx, track, showSectors = true) {
  const outer = track.outerWall;
  const inner = track.innerWall;
  if (!outer.length || !inner.length) return;

  const tracePoly = (pts) => {
    ctx.beginPath();
    ctx.moveTo(pts[0].x, pts[0].y);
    for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
    ctx.closePath();
  };

  // 1. Soft dark runoff border around circuit silhouette
  ctx.save();
  tracePoly(outer);
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
  ctx.lineWidth = 14;
  ctx.lineJoin = 'round';
  ctx.stroke();
  tracePoly(inner);
  ctx.stroke();
  ctx.restore();

  // 2. Filled tarmac asphalt surface
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(outer[0].x, outer[0].y);
  for (let i = 1; i < outer.length; i++) ctx.lineTo(outer[i].x, outer[i].y);
  ctx.closePath();
  ctx.moveTo(inner[0].x, inner[0].y);
  for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(inner[i].x, inner[i].y);
  ctx.closePath();

  ctx.fillStyle = '#1E2433';
  ctx.fill('evenodd');
  ctx.restore();

  // Subtle racing groove sheen along centerline
  ctx.save();
  tracePoly(track.centerline);
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.032)';
  ctx.lineWidth = track.halfWidth * 0.9;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();

  // 3. Centerline dashed guide
  ctx.save();
  tracePoly(track.centerline);
  ctx.setLineDash([7, 11]);
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.16)';
  ctx.lineWidth = 1.2;
  ctx.stroke();
  ctx.restore();

  // 4. Sector markers (S2, S3, S4)
  if (showSectors && track.sectorIndices) {
    ctx.save();
    for (let s = 1; s < track.sectorIndices.length; s++) {
      const idx = track.sectorIndices[s];
      const o = outer[idx];
      const inn = inner[idx];
      ctx.beginPath();
      ctx.moveTo(inn.x, inn.y);
      ctx.lineTo(o.x, o.y);
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.34)';
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.setLineDash([]);

      const n = track.normals[idx];
      const lx = o.x + n.x * 15;
      const ly = o.y + n.y * 15;
      ctx.fillStyle = 'rgba(148, 163, 184, 0.72)';
      ctx.font = '600 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`S${s + 1}`, lx, ly);
    }
    ctx.restore();
  }

  // 5. Crisp track edge barriers + F1 apex kerbs
  ctx.save();
  tracePoly(outer);
  ctx.strokeStyle = '#64748B';
  ctx.lineWidth = 2.2;
  ctx.lineJoin = 'round';
  ctx.stroke();
  tracePoly(inner);
  ctx.stroke();
  ctx.restore();

  drawApexKerbs(ctx, track);

  // 6. Start / Finish checkered gate
  const o0 = outer[0];
  const i0 = inner[0];
  const segs = 8;
  ctx.save();
  for (let s = 0; s < segs; s++) {
    const t0 = s / segs;
    const t1 = (s + 1) / segs;
    ctx.beginPath();
    ctx.moveTo(i0.x + (o0.x - i0.x) * t0, i0.y + (o0.y - i0.y) * t0);
    ctx.lineTo(i0.x + (o0.x - i0.x) * t1, i0.y + (o0.y - i0.y) * t1);
    ctx.strokeStyle = s % 2 === 0 ? '#F6F3EC' : '#1E293B';
    ctx.lineWidth = 5;
    ctx.stroke();
  }

  // Subtle start arrow
  const p = track.centerline[3];
  const ang = Math.atan2(track.tangents[3].y, track.tangents[3].x);
  ctx.translate(p.x, p.y);
  ctx.rotate(ang);
  ctx.fillStyle = 'rgba(246, 243, 236, 0.55)';
  ctx.beginPath();
  ctx.moveTo(9, 0);
  ctx.lineTo(-4, -4.5);
  ctx.lineTo(-4, 4.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawGhostPath(ctx, path, color = 'rgba(16, 185, 129, 0.55)', dashed = true) {
  if (!path || path.length < 2) return;
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) {
    ctx.lineTo(path[i].x, path[i].y);
  }
  if (dashed) ctx.setLineDash([5, 6]);
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.2;
  ctx.stroke();

  const end = path[path.length - 1];
  ctx.setLineDash([]);
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(end.x, end.y, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/**
 * Detailed motorsport car body:
 *   - 4 tires (2 front tires rotate live with car.lastSteer!)
 *   - Sculpted tapered nose cone + rear wing spoiler
 *   - Cockpit visor + headlights + glowing red brake lights
 */
export function drawCarBody(ctx, car, opts = {}) {
  const dead = !car.alive;
  const isFocus = !!opts.isFocus;
  const fillColor = opts.color || car.color || '#38BDF8';
  const scale = opts.scale || 1;

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.angle);
  if (scale !== 1) ctx.scale(scale, scale);

  const hl = CAR_LENGTH / 2;
  const hw = CAR_WIDTH / 2;

  if (dead) {
    ctx.beginPath();
    ctx.roundRect(-hl, -hw, CAR_LENGTH, CAR_WIDTH, 3);
    ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(244, 63, 94, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Tires (drawn under body edges)
  const wheelW = 4.6;
  const wheelH = 2.2;
  const steerAngle = (car.lastSteer || 0) * 0.55;

  // Rear wheels (fixed)
  ctx.fillStyle = '#090B10';
  ctx.fillRect(-hl + 1.5, -hw - 1.1, wheelW, wheelH);
  ctx.fillRect(-hl + 1.5, hw - 1.1, wheelW, wheelH);

  // Front wheels (visibly turning with neural steering output!)
  const drawFrontWheel = (wy) => {
    ctx.save();
    ctx.translate(hl - 4.2, wy);
    ctx.rotate(steerAngle);
    ctx.fillStyle = '#090B10';
    ctx.fillRect(-wheelW / 2, -wheelH / 2, wheelW, wheelH);
    ctx.restore();
  };
  drawFrontWheel(-hw - 0.1);
  drawFrontWheel(hw + 0.1);

  if (isFocus) {
    ctx.shadowColor = fillColor;
    ctx.shadowBlur = 11;
  }

  // Sculpted tapered race chassis
  ctx.beginPath();
  ctx.moveTo(-hl, -hw + 0.5);
  ctx.lineTo(hl - 4, -hw + 0.3);
  ctx.lineTo(hl + 1, -hw * 0.45);
  ctx.lineTo(hl + 1, hw * 0.45);
  ctx.lineTo(hl - 4, hw - 0.3);
  ctx.lineTo(-hl, hw - 0.5);
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = isFocus ? '#FFFDF7' : 'rgba(255, 255, 255, 0.55)';
  ctx.lineWidth = isFocus ? 1.25 : 0.8;
  ctx.stroke();
  ctx.shadowBlur = 0;

  // Rear aerodynamic spoiler wing
  ctx.fillStyle = '#0F172A';
  ctx.fillRect(-hl - 0.8, -hw + 0.2, 2.4, CAR_WIDTH - 0.4);

  // Cockpit visor
  ctx.fillStyle = '#0B1120';
  ctx.beginPath();
  ctx.roundRect(-1.2, -hw + 2.1, 5.4, CAR_WIDTH - 4.2, 1.8);
  ctx.fill();

  // Headlights
  ctx.fillStyle = '#FEF9C3';
  ctx.fillRect(hl - 1.2, -hw * 0.52, 1.8, 1.5);
  ctx.fillRect(hl - 1.2, hw * 0.52 - 1.5, 1.8, 1.5);

  // Glowing red brake lights when decelerating or braking
  const isBraking = (car.lastThrottle ?? 0) < -0.15;
  if (isBraking) {
    ctx.save();
    ctx.shadowColor = '#FF2D55';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#FF3B5C';
    ctx.fillRect(-hl - 1.2, -hw + 1.0, 2.0, 2.1);
    ctx.fillRect(-hl - 1.2, hw - 3.1, 2.0, 2.1);
    ctx.restore();
  }

  ctx.restore();

  // Optional race driver tag
  if (opts.showLabel && car.label) {
    ctx.save();
    ctx.font = '700 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    const tagW = ctx.measureText(car.label).width + 8;
    const tx = car.x;
    const ty = car.y - 16;
    ctx.fillStyle = dead ? 'rgba(15, 23, 42, 0.72)' : 'rgba(17, 20, 28, 0.9)';
    ctx.strokeStyle = dead ? 'rgba(244, 63, 94, 0.5)' : fillColor;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(tx - tagW / 2, ty - 7, tagW, 13, 3);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = dead ? '#FDA4AF' : '#F8FAFC';
    ctx.textBaseline = 'middle';
    ctx.fillText(car.label, tx, ty - 0.5);
    ctx.restore();
  }
}

export function drawSensorRays(ctx, car, blindfold = false) {
  const sensors = car.sensors;
  if (!sensors || !sensors.length) return;

  // Blindfold sonar radar rings around the car
  if (blindfold) {
    ctx.save();
    const rings = [55, 115, car.sensorRange || 185];
    rings.forEach((r, idx) => {
      ctx.beginPath();
      ctx.arc(car.x, car.y, r, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(56, 189, 248, ${0.14 - idx * 0.03})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
    });
    ctx.restore();
  }

  for (let i = 0; i < sensors.length; i++) {
    const s = sensors[i];
    ctx.save();
    if (s.muted) {
      const endX = car.x + Math.cos(s.angle) * 44;
      const endY = car.y + Math.sin(s.angle) * 44;
      ctx.setLineDash([4, 4]);
      ctx.strokeStyle = 'rgba(244, 63, 94, 0.65)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(car.x, car.y);
      ctx.lineTo(endX, endY);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = '#FB7185';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(endX - 4, endY - 4);
      ctx.lineTo(endX + 4, endY + 4);
      ctx.moveTo(endX + 4, endY - 4);
      ctx.lineTo(endX - 4, endY + 4);
      ctx.stroke();
      ctx.restore();
      continue;
    }

    ctx.strokeStyle = sensorColor(s.norm, blindfold ? 0.94 : 0.72);
    ctx.lineWidth = blindfold ? 2.1 : 1.5;
    ctx.beginPath();
    ctx.moveTo(car.x, car.y);
    ctx.lineTo(s.hitX, s.hitY);
    ctx.stroke();

    if (s.norm < 0.995) {
      // Soft radial glow at wall impact point
      const glowR = blindfold ? 13 : 8;
      const grad = ctx.createRadialGradient(s.hitX, s.hitY, 1, s.hitX, s.hitY, glowR);
      grad.addColorStop(0, sensorColor(s.norm, 0.7));
      grad.addColorStop(1, sensorColor(s.norm, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(s.hitX, s.hitY, glowR, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = sensorColor(s.norm, 1);
      ctx.beginPath();
      ctx.arc(s.hitX, s.hitY, blindfold ? 4.0 : 2.9, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

/**
 * Speed-heatmap trail (or solid colored trail in multi-car races).
 */
function drawTrail(ctx, car, hexColor = '#F59E0B', useSpeedHeatmap = false) {
  const tr = car.trail;
  if (!tr || tr.length < 2) return;
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 1; i < tr.length; i++) {
    const pt = tr[i];
    const alpha = (i / tr.length) * 0.62;
    if (useSpeedHeatmap && pt.speed !== undefined) {
      const minS = 1.1;
      const maxS = pt.maxSpeed || 3.9;
      const normS = (pt.speed - minS) / Math.max(0.1, maxS - minS);
      ctx.strokeStyle = speedColor(normS, alpha);
    } else {
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = hexColor;
    }
    ctx.lineWidth = 1.6 + (i / tr.length) * 2.4;
    ctx.beginPath();
    ctx.moveTo(tr[i - 1].x, tr[i - 1].y);
    ctx.lineTo(pt.x, pt.y);
    ctx.stroke();
  }
  ctx.restore();
}

export function drawTrackScene(ctx, track, cars, opts = {}) {
  const blindfold = !!opts.blindfold;
  const focusCar = opts.focusCar || cars[0] || null;
  const showDead = opts.showDead ?? true;
  const showRays = opts.showRays ?? true;
  const raceMode = !!opts.raceMode;
  const showSectors = opts.showSectors ?? true;
  const speedHeatmap = opts.speedHeatmap ?? !raceMode;

  drawBlueprintGrid(ctx, WORLD_WIDTH, WORLD_HEIGHT, blindfold);

  if (!blindfold && track) {
    drawTrackGeometry(ctx, track, showSectors);
  }

  // Optional Onion-Skin milestone layers (Page 2 Evolution Filmstrip)
  if (!blindfold && opts.onionLayers && opts.onionLayers.length) {
    opts.onionLayers.forEach((layer) => {
      drawGhostPath(ctx, layer.path, layer.color, false);
    });
  }

  if (!blindfold && opts.ghostPath) {
    drawGhostPath(ctx, opts.ghostPath);
  }

  if (opts.customStroke && opts.customStroke.length > 1) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(opts.customStroke[0].x, opts.customStroke[0].y);
    for (let i = 1; i < opts.customStroke.length; i++) {
      ctx.lineTo(opts.customStroke[i].x, opts.customStroke[i].y);
    }
    ctx.strokeStyle = 'rgba(232, 80, 40, 0.22)';
    ctx.lineWidth = (opts.drawWidth || 34) * 2;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    ctx.setLineDash([7, 7]);
    ctx.strokeStyle = '#E85028';
    ctx.lineWidth = 2.5;
    ctx.stroke();
    ctx.restore();
  }

  if (showDead && !blindfold) {
    for (let i = 0; i < cars.length; i++) {
      const c = cars[i];
      if (!c.alive && c !== focusCar) {
        drawCarBody(ctx, c, { isFocus: false, showLabel: raceMode, color: c.color });
      }
    }
  }

  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    if (c.alive && c !== focusCar) {
      if (raceMode) drawTrail(ctx, c, c.color || '#38BDF8', false);
      drawCarBody(ctx, c, {
        isFocus: false,
        showLabel: raceMode,
        color: raceMode ? c.color : 'rgba(56, 189, 248, 0.58)',
      });
    }
  }

  if (focusCar) {
    const focusColor = opts.focusColor || focusCar.color || '#F59E0B';
    drawTrail(ctx, focusCar, focusColor, speedHeatmap);
    if (showRays && focusCar.alive) {
      drawSensorRays(ctx, focusCar, blindfold);
    }
    drawCarBody(ctx, focusCar, {
      isFocus: true,
      showLabel: raceMode,
      color: focusColor,
    });
  }

  // Crash sparks & shock rings
  if (opts.sparks) {
    opts.sparks.updateAndDraw(ctx);
  }

  if (blindfold) {
    ctx.save();
    ctx.fillStyle = 'rgba(11, 15, 25, 0.88)';
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.roundRect(16, 16, 254, 28, 6);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#7DD3FC';
    ctx.font = '600 11px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.fillText('BLINDFOLD MODE · SONAR RAYS ONLY', 26, 34);
    ctx.restore();
  }
}

export function findCarAtPoint(cars, wx, wy, maxRadius = 26) {
  let best = null;
  let bestD = maxRadius;
  for (let i = 0; i < cars.length; i++) {
    const c = cars[i];
    const d = Math.hypot(c.x - wx, c.y - wy);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  return best;
}

export function getNetworkLayout(w, h) {
  const layerXs = [w * 0.21, w * 0.52, w * 0.81];
  const counts = [5, 6, 2];
  const padY = 34;
  const usableH = h - padY * 2;
  const nodes = [];

  for (let l = 0; l < 3; l++) {
    const count = counts[l];
    const layerNodes = [];
    for (let i = 0; i < count; i++) {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const y =
        l === 2
          ? h * 0.5 + (i === 0 ? -usableH * 0.23 : usableH * 0.23)
          : padY + t * usableH;
      layerNodes.push({ x: layerXs[l], y, layer: l, index: i });
    }
    nodes.push(layerNodes);
  }
  return nodes;
}

export function drawNeuralNetwork(ctx, brain, w, h, opts = {}) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#11141C';
  ctx.fillRect(0, 0, w, h);
  if (!brain) return;

  const nodes = getNetworkLayout(w, h);
  const sp = Math.round(opts.spreadDeg ?? 65);
  const half = Math.round(sp / 2);
  const inputLabels = [`L ${sp}°`, `L ${half}°`, 'MID', `R ${half}°`, `R ${sp}°`];
  const outputLabels = ['STEER', 'SPEED'];
  const sel = opts.selectedNode || null;

  ctx.fillStyle = '#64748B';
  ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'center';
  ctx.fillText('5 INPUTS', nodes[0][0].x, 15);
  ctx.fillText('6 HIDDEN', nodes[1][0].x, 15);
  ctx.fillText('2 OUTPUTS', nodes[2][0].x, 15);

  for (let l = 0; l < brain.weights.length; l++) {
    const wLayer = brain.weights[l];
    const srcAct = brain.activations[l];
    for (let j = 0; j < wLayer.length; j++) {
      const dstNode = nodes[l + 1][j];
      const dstMuted = l === 0 && brain.mutedHidden[j];
      for (let i = 0; i < wLayer[j].length; i++) {
        const srcNode = nodes[l][i];
        const srcMuted = (l === 0 && brain.mutedInputs[i]) || (l === 1 && brain.mutedHidden[i]);
        const weight = wLayer[j][i];
        const absW = Math.min(2.5, Math.abs(weight));
        const signal = l === 0 ? srcAct[i] * 2 - 1 : srcAct[i];
        const strength = Math.min(1, Math.abs(signal * weight));

        const connectedToSelected =
          !sel ||
          (sel.layer === l && sel.index === i) ||
          (sel.layer === l + 1 && sel.index === j);

        ctx.beginPath();
        ctx.moveTo(srcNode.x, srcNode.y);
        ctx.lineTo(dstNode.x, dstNode.y);

        if (srcMuted || dstMuted) {
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.1)';
          ctx.lineWidth = 0.6;
        } else {
          const baseAlpha = connectedToSelected ? 0.2 + strength * 0.72 : 0.06;
          ctx.strokeStyle =
            weight >= 0 ? `rgba(16, 185, 129, ${baseAlpha})` : `rgba(244, 63, 94, ${baseAlpha})`;
          ctx.lineWidth = (connectedToSelected ? 0.85 : 0.5) + absW * (connectedToSelected ? 1.2 : 0.4);
        }
        ctx.stroke();
      }
    }
  }

  for (let l = 0; l < 3; l++) {
    const act = brain.activations[l];
    for (let i = 0; i < nodes[l].length; i++) {
      const n = nodes[l][i];
      const val = act[i] ?? 0;
      const isMuted =
        (l === 0 && brain.mutedInputs[i]) || (l === 1 && brain.mutedHidden[i]);
      const isSelected = sel && sel.layer === l && sel.index === i;
      const radius = l === 2 ? 12 : 10;

      ctx.save();
      if (isSelected) {
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius + 4.5, 0, Math.PI * 2);
        ctx.strokeStyle = '#E85028';
        ctx.lineWidth = 2;
        ctx.stroke();
      }

      ctx.beginPath();
      ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);

      if (isMuted) {
        ctx.fillStyle = '#1E1B2E';
        ctx.fill();
        ctx.strokeStyle = '#F43F5E';
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.strokeStyle = '#FB7185';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(n.x - 4, n.y - 4);
        ctx.lineTo(n.x + 4, n.y + 4);
        ctx.moveTo(n.x + 4, n.y - 4);
        ctx.lineTo(n.x - 4, n.y + 4);
        ctx.stroke();
      } else {
        if (l === 0) {
          ctx.fillStyle = sensorColor(val, 0.92);
          ctx.fill();
          ctx.strokeStyle = '#E2E8F0';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        } else {
          const mag = Math.min(1, Math.abs(val));
          ctx.fillStyle =
            val >= 0
              ? `rgba(16, 185, 129, ${0.22 + mag * 0.78})`
              : `rgba(244, 63, 94, ${0.22 + mag * 0.78})`;
          ctx.fill();
          ctx.strokeStyle = val >= 0 ? '#6EE7B7' : '#FDA4AF';
          ctx.lineWidth = 1.3;
          ctx.stroke();
        }

        if (l === 2) {
          ctx.fillStyle = '#F8FAFC';
          ctx.font = '700 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText(val >= 0 ? `+${val.toFixed(1)}` : val.toFixed(1), n.x, n.y + 0.5);
        }
      }

      ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textBaseline = 'middle';
      if (l === 0) {
        ctx.textAlign = 'right';
        ctx.fillStyle = isMuted ? '#FB7185' : '#94A3B8';
        ctx.fillText(inputLabels[i], n.x - 14, n.y);
      } else if (l === 2) {
        ctx.textAlign = 'left';
        ctx.fillStyle = '#E2E8F0';
        ctx.fillText(outputLabels[i], n.x + 15, n.y - 5);
        ctx.font = '500 8.5px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.fillStyle = '#64748B';
        if (i === 0) {
          ctx.fillText(val < -0.12 ? 'LEFT' : val > 0.12 ? 'RIGHT' : 'CENTER', n.x + 15, n.y + 7);
        } else {
          ctx.fillText(val > 0.2 ? 'ACCEL' : val < -0.2 ? 'BRAKE' : 'CRUISE', n.x + 15, n.y + 7);
        }
      }
      ctx.restore();
    }
  }

  if (opts.interactiveHint) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText(opts.interactiveHint, w / 2, h - 7);
  }
}

export function hitTestNeuron(mx, my, w, h, maxLayer = 2) {
  const nodes = getNetworkLayout(w, h);
  for (let l = 0; l < maxLayer; l++) {
    for (let i = 0; i < nodes[l].length; i++) {
      const n = nodes[l][i];
      if (Math.hypot(mx - n.x, my - n.y) <= 15) {
        return { layer: l, index: i };
      }
    }
  }
  return null;
}

export function drawFitnessChart(ctx, history, w, h, oneLapFitness = 2500) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#11141C';
  ctx.fillRect(0, 0, w, h);

  const padL = 38;
  const padR = 12;
  const padT = 18;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (!history.length) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Curve plots after Generation 0 completes...', w / 2, h / 2 + 4);
    return;
  }

  const maxVal = Math.max(oneLapFitness * 1.1, ...history.map((d) => d.maxFitness), 500);
  const lapY = padT + plotH - (oneLapFitness / maxVal) * plotH;

  if (lapY >= padT && lapY <= padT + plotH) {
    ctx.save();
    ctx.setLineDash([4, 4]);
    ctx.strokeStyle = 'rgba(16, 185, 129, 0.38)';
    ctx.beginPath();
    ctx.moveTo(padL, lapY);
    ctx.lineTo(padL + plotW, lapY);
    ctx.stroke();
    ctx.fillStyle = '#34D399';
    ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'right';
    ctx.fillText('1 FULL LAP', padL + plotW, lapY - 4);
    ctx.restore();
  }

  const xOf = (idx) =>
    history.length === 1 ? padL + plotW / 2 : padL + (idx / (history.length - 1)) * plotW;
  const yOf = (val) => padT + plotH - (Math.min(val, maxVal) / maxVal) * plotH;

  ctx.beginPath();
  ctx.moveTo(xOf(0), padT + plotH);
  history.forEach((d, idx) => ctx.lineTo(xOf(idx), yOf(d.maxFitness)));
  ctx.lineTo(xOf(history.length - 1), padT + plotH);
  ctx.closePath();
  const grad = ctx.createLinearGradient(0, padT, 0, padT + plotH);
  grad.addColorStop(0, 'rgba(232, 80, 40, 0.28)');
  grad.addColorStop(1, 'rgba(232, 80, 40, 0)');
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.beginPath();
  history.forEach((d, idx) => (idx === 0 ? ctx.moveTo(xOf(idx), yOf(d.avgFitness)) : ctx.lineTo(xOf(idx), yOf(d.avgFitness))));
  ctx.strokeStyle = '#38BDF8';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  ctx.beginPath();
  history.forEach((d, idx) => (idx === 0 ? ctx.moveTo(xOf(idx), yOf(d.maxFitness)) : ctx.lineTo(xOf(idx), yOf(d.maxFitness))));
  ctx.strokeStyle = '#F59E0B';
  ctx.lineWidth = 2.1;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(Math.round(maxVal), padL - 5, padT + 4);
  ctx.fillText('0', padL - 5, padT + plotH + 3);
  ctx.textAlign = 'left';
  ctx.fillText(`G${history[0].gen}`, padL, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(`G${history[history.length - 1].gen}`, padL + plotW, h - 5);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#F59E0B';
  ctx.fillText('Best', padL + 4, 11);
  ctx.fillStyle = '#38BDF8';
  ctx.fillText('Avg', padL + 40, 11);
}

export function drawAttemptChart(ctx, history, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#11141C';
  ctx.fillRect(0, 0, w, h);

  const padL = 34;
  const padR = 12;
  const padT = 16;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  if (!history.length) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 10px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Attempt progress plots as the car crashes and retries...', w / 2, h / 2 + 4);
    return;
  }

  const maxVal = Math.max(100, ...history.map((d) => d.bestPct));
  const xOf = (i) => (history.length === 1 ? padL + plotW / 2 : padL + (i / (history.length - 1)) * plotW);
  const yOf = (v) => padT + plotH - (Math.min(v, maxVal) / maxVal) * plotH;

  history.forEach((d, i) => {
    ctx.fillStyle = d.improved ? '#10B981' : 'rgba(148, 163, 184, 0.35)';
    ctx.beginPath();
    ctx.arc(xOf(i), yOf(d.attemptPct), d.improved ? 3.2 : 2, 0, Math.PI * 2);
    ctx.fill();
  });

  ctx.beginPath();
  history.forEach((d, i) => (i === 0 ? ctx.moveTo(xOf(i), yOf(d.bestPct)) : ctx.lineTo(xOf(i), yOf(d.bestPct))));
  ctx.strokeStyle = '#10B981';
  ctx.lineWidth = 2;
  ctx.stroke();

  ctx.fillStyle = '#64748B';
  ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${maxVal}%`, padL - 4, padT + 4);
  ctx.fillText('0%', padL - 4, padT + plotH + 3);
  ctx.textAlign = 'left';
  ctx.fillText(`Try ${history[0].attempt}`, padL, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(`Try ${history[history.length - 1].attempt}`, padL + plotW, h - 5);
}

export function drawDualCurveChart(ctx, histA, histB, labelA, labelB, w, h) {
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#11141C';
  ctx.fillRect(0, 0, w, h);

  const padL = 36;
  const padR = 12;
  const padT = 20;
  const padB = 20;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;

  const n = Math.max(histA.length, histB.length);
  if (n === 0) {
    ctx.fillStyle = '#64748B';
    ctx.font = '500 10.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('Click Run 14-Gen Comparison to race two evolution regimes side-by-side', w / 2, h / 2 + 4);
    return;
  }

  const maxVal = Math.max(
    100,
    ...histA.map((d) => d.bestPct),
    ...histB.map((d) => d.bestPct)
  );
  const xOf = (i) => (n === 1 ? padL + plotW / 2 : padL + (i / (n - 1)) * plotW);
  const yOf = (v) => padT + plotH - (Math.min(v, maxVal) / maxVal) * plotH;

  const y100 = yOf(100);
  ctx.save();
  ctx.setLineDash([4, 4]);
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.25)';
  ctx.beginPath();
  ctx.moveTo(padL, y100);
  ctx.lineTo(padL + plotW, y100);
  ctx.stroke();
  ctx.restore();

  const drawSeries = (arr, color) => {
    if (!arr.length) return;
    ctx.beginPath();
    arr.forEach((d, i) => (i === 0 ? ctx.moveTo(xOf(i), yOf(d.bestPct)) : ctx.lineTo(xOf(i), yOf(d.bestPct))));
    ctx.strokeStyle = color;
    ctx.lineWidth = 2.2;
    ctx.stroke();
  };

  drawSeries(histA, '#10B981');
  drawSeries(histB, '#E85028');

  ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'left';
  ctx.fillStyle = '#10B981';
  ctx.fillText(`A: ${labelA}`, padL + 4, 12);
  ctx.fillStyle = '#E85028';
  ctx.fillText(`B: ${labelB}`, padL + plotW * 0.5, 12);

  ctx.fillStyle = '#64748B';
  ctx.font = '500 9px ui-monospace, SFMono-Regular, Menlo, monospace';
  ctx.textAlign = 'right';
  ctx.fillText(`${maxVal}%`, padL - 5, padT + 4);
  ctx.fillText('0%', padL - 5, padT + plotH + 3);
  ctx.textAlign = 'left';
  ctx.fillText('Gen 0', padL, h - 5);
  ctx.textAlign = 'right';
  ctx.fillText(`Gen ${n - 1}`, padL + plotW, h - 5);
}
