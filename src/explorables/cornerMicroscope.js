/**
 * cornerMicroscope.js
 * Micro-Explorable #3 (Inside Stage 1.2):
 * 4x Zoomed 90° Hairpin Microscope with:
 *   - Policy Field Mode: live directional steering vector field across the entire corner
 *   - Hidden Neuron X-Ray Mode: click any Hidden Neuron H1..H6 to paint the corner as a
 *     spatial activation heatmap (-1 coral .. +1 emerald) revealing what feature that single neuron detects!
 *   - Dirty-flag rendering: ZERO wasted CPU cycles when idle!
 */

import { drawCarBody, drawSensorRays, setupHiDPICanvas } from '../engine/renderer.js';

const W = 520;
const H = 330;

function raySegHit(ox, oy, dx, dy, maxDist, x1, y1, x2, y2) {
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

function buildCornerGeometry() {
  const cx = 140;
  const cy = 290;
  const rInner = 115;
  const rOuter = 235;

  const outerPts = [{ x: 20, y: cy - rOuter }];
  const innerPts = [{ x: 20, y: cy - rInner }];

  const arcSteps = 22;
  for (let i = 0; i <= arcSteps; i++) {
    const ang = -Math.PI / 2 + (i / arcSteps) * (Math.PI * 0.56);
    outerPts.push({ x: cx + Math.cos(ang) * rOuter, y: cy + Math.sin(ang) * rOuter });
    innerPts.push({ x: cx + Math.cos(ang) * rInner, y: cy + Math.sin(ang) * rInner });
  }

  const segs = [];
  for (let i = 0; i < outerPts.length - 1; i++) {
    segs.push({ x1: outerPts[i].x, y1: outerPts[i].y, x2: outerPts[i + 1].x, y2: outerPts[i + 1].y });
    segs.push({ x1: innerPts[i].x, y1: innerPts[i].y, x2: innerPts[i + 1].x, y2: innerPts[i + 1].y });
  }
  return { cx, cy, rInner, rOuter, outerPts, innerPts, segs };
}

export function createCornerMicroscope({ canvas, getBrain, getSpreadDeg, onDiscovery, onPoseEval }) {
  if (!canvas) return null;

  const geo = buildCornerGeometry();
  const sensorRange = 220;
  let showPolicyField = true;
  let xrayHiddenIndex = null; // null = Policy Field; 0..5 = X-Ray activation heatmap of Hidden Neuron H(idx+1)!
  let dirty = true;

  const car = {
    x: 205,
    y: 112,
    angle: 0.12,
    lastSteer: 0,
    lastThrottle: 0,
    alive: true,
    sensorRange,
    sensors: [],
  };

  let dragging = null;

  function isInsideRoad(x, y) {
    if (x < 24 || x > W - 20 || y < 24 || y > H - 20) return false;
    if (x <= geo.cx) {
      return y >= geo.cy - geo.rOuter + 12 && y <= geo.cy - geo.rInner - 12;
    }
    const r = Math.hypot(x - geo.cx, y - geo.cy);
    return r >= geo.rInner + 12 && r <= geo.rOuter - 12;
  }

  function tangentAt(x, y) {
    if (x <= geo.cx) return 0;
    const ang = Math.atan2(y - geo.cy, x - geo.cx);
    return ang + Math.PI / 2;
  }

  function evalAt(x, y, angle, brain, spreadDeg) {
    const spread = (spreadDeg * Math.PI) / 180;
    const offsets = [-spread, -spread * 0.5, 0, spread * 0.5, spread];
    const sensors = new Array(5);
    for (let i = 0; i < 5; i++) {
      const a = angle + offsets[i];
      const dx = Math.cos(a);
      const dy = Math.sin(a);
      let best = sensorRange;
      for (let w = 0; w < geo.segs.length; w++) {
        const s = geo.segs[w];
        const hit = raySegHit(x, y, dx, dy, best, s.x1, s.y1, s.x2, s.y2);
        if (hit !== null && hit < best) best = hit;
      }
      sensors[i] = {
        angle: a,
        dist: best,
        norm: best / sensorRange,
        hitX: x + dx * best,
        hitY: y + dy * best,
        muted: false,
      };
    }
    const [steer, throttle] = brain.forward(sensors.map((s) => s.norm));
    return { sensors, steer, throttle, hiddenAct: brain.activations[1] ? [...brain.activations[1]] : [] };
  }

  function toLocal(e) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  }

  canvas.style.cursor = 'grab';
  canvas.addEventListener('pointerdown', (e) => {
    const p = toLocal(e);
    const hx = car.x + Math.cos(car.angle) * 44;
    const hy = car.y + Math.sin(car.angle) * 44;
    if (Math.hypot(p.x - hx, p.y - hy) <= 18) {
      dragging = 'heading';
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      onDiscovery?.('blindfold');
      return;
    }
    if (Math.hypot(p.x - car.x, p.y - car.y) <= 32 || isInsideRoad(p.x, p.y)) {
      dragging = 'car';
      if (isInsideRoad(p.x, p.y)) {
        car.x = p.x;
        car.y = p.y;
        car.angle = tangentAt(p.x, p.y);
      }
      canvas.setPointerCapture(e.pointerId);
      canvas.style.cursor = 'grabbing';
      onDiscovery?.('blindfold');
      markDirty();
      renderIfDirty();
    }
  });

  canvas.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = toLocal(e);
    if (dragging === 'heading') {
      car.angle = Math.atan2(p.y - car.y, p.x - car.x);
    } else if (dragging === 'car' && isInsideRoad(p.x, p.y)) {
      car.x = p.x;
      car.y = p.y;
      car.angle = tangentAt(p.x, p.y);
    }
    markDirty();
    renderIfDirty();
  });

  const endDrag = () => {
    dragging = null;
    canvas.style.cursor = 'grab';
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointercancel', endDrag);

  function markDirty() {
    dirty = true;
  }

  function renderIfDirty() {
    if (!dirty) return false;
    dirty = false;
    render();
    return true;
  }

  function render() {
    const brain = getBrain();
    const spreadDeg = getSpreadDeg();
    if (!brain) return;

    const ctx = setupHiDPICanvas(canvas, W, H);
    ctx.fillStyle = '#11141C';
    ctx.fillRect(0, 0, W, H);

    // Draw zoomed asphalt road
    ctx.beginPath();
    ctx.moveTo(geo.outerPts[0].x, geo.outerPts[0].y);
    for (let i = 1; i < geo.outerPts.length; i++) ctx.lineTo(geo.outerPts[i].x, geo.outerPts[i].y);
    for (let i = geo.innerPts.length - 1; i >= 0; i--) ctx.lineTo(geo.innerPts[i].x, geo.innerPts[i].y);
    ctx.closePath();
    ctx.fillStyle = '#1E2433';
    ctx.fill();

    // Spatial Overlay: Either Hidden Neuron X-Ray Heatmap OR Steering Policy Field!
    if (showPolicyField) {
      const cloneBrain = brain.clone();
      const isXray = xrayHiddenIndex !== null && cloneBrain.layerSizes.length >= 3;
      const step = isXray ? 18 : 24;

      for (let gx = 32; gx < W - 20; gx += step) {
        for (let gy = 32; gy < H - 18; gy += step) {
          if (!isInsideRoad(gx, gy)) continue;
          const baseAng = tangentAt(gx, gy);
          const res = evalAt(gx, gy, baseAng, cloneBrain, spreadDeg);

          if (isXray) {
            // Paint crisp tile colored by THIS single hidden neuron's activation (-1..+1)!
            const act = res.hiddenAct[xrayHiddenIndex] ?? 0;
            const mag = Math.min(1, Math.abs(act));
            ctx.fillStyle =
              act >= 0
                ? `rgba(16, 185, 129, ${(0.08 + mag * 0.72).toFixed(2)})`
                : `rgba(244, 63, 94, ${(0.08 + mag * 0.72).toFixed(2)})`;
            ctx.fillRect(gx - step / 2 + 1, gy - step / 2 + 1, step - 2, step - 2);
          } else {
            const steer = res.steer;
            const mag = Math.min(1, Math.abs(steer));
            const col =
              steer < -0.08
                ? `rgba(56, 189, 248, ${0.28 + mag * 0.65})`
                : steer > 0.08
                  ? `rgba(232, 80, 40, ${0.28 + mag * 0.65})`
                  : 'rgba(246, 243, 236, 0.25)';

            const arrowAng = baseAng + steer * 0.72;
            const len = 8 + mag * 6;
            ctx.save();
            ctx.translate(gx, gy);
            ctx.rotate(arrowAng);
            ctx.strokeStyle = col;
            ctx.lineWidth = 1.6;
            ctx.beginPath();
            ctx.moveTo(-len * 0.5, 0);
            ctx.lineTo(len * 0.5, 0);
            ctx.lineTo(len * 0.5 - 3.5, -3);
            ctx.moveTo(len * 0.5, 0);
            ctx.lineTo(len * 0.5 - 3.5, 3);
            ctx.stroke();
            ctx.restore();
          }
        }
      }
    }

    // F1 apex kerbs
    for (let i = 0; i < geo.innerPts.length - 1; i++) {
      ctx.strokeStyle = i % 2 === 0 ? '#E85028' : '#F6F3EC';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(geo.innerPts[i].x, geo.innerPts[i].y);
      ctx.lineTo(geo.innerPts[i + 1].x, geo.innerPts[i + 1].y);
      ctx.stroke();

      ctx.strokeStyle = i > 4 ? (i % 2 === 0 ? '#E85028' : '#F6F3EC') : '#64748B';
      ctx.lineWidth = i > 4 ? 4 : 2.5;
      ctx.beginPath();
      ctx.moveTo(geo.outerPts[i].x, geo.outerPts[i].y);
      ctx.lineTo(geo.outerPts[i + 1].x, geo.outerPts[i + 1].y);
      ctx.stroke();
    }

    // Evaluate live car pose on the actual brain
    const live = evalAt(car.x, car.y, car.angle, brain, spreadDeg);
    car.sensors = live.sensors;
    car.lastSteer = live.steer;
    car.lastThrottle = live.throttle;

    // Predicted steering trajectory arc
    ctx.save();
    ctx.beginPath();
    let px = car.x;
    let py = car.y;
    let pa = car.angle;
    ctx.moveTo(px, py);
    for (let s = 0; s < 26; s++) {
      pa += car.lastSteer * 0.068;
      px += Math.cos(pa) * 3.4;
      py += Math.sin(pa) * 3.4;
      ctx.lineTo(px, py);
    }
    ctx.strokeStyle =
      car.lastSteer > 0.1
        ? '#E85028'
        : car.lastSteer < -0.1
          ? '#38BDF8'
          : '#10B981';
    ctx.lineWidth = 3;
    ctx.setLineDash([6, 4]);
    ctx.stroke();
    ctx.restore();

    drawSensorRays(ctx, car, false);
    drawCarBody(ctx, car, { isFocus: true, color: '#F59E0B', scale: 1.45 });

    // Draggable heading knob
    const hx = car.x + Math.cos(car.angle) * 44;
    const hy = car.y + Math.sin(car.angle) * 44;
    ctx.fillStyle = '#38BDF8';
    ctx.beginPath();
    ctx.arc(hx, hy, 5.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#11141C';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Top-left mode badge inside canvas
    if (xrayHiddenIndex !== null && showPolicyField) {
      ctx.fillStyle = 'rgba(17, 20, 28, 0.88)';
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.55)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(12, 10, 290, 24, 5);
      ctx.fill();
      ctx.stroke();
      ctx.font = '700 10px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.fillStyle = '#6EE7B7';
      ctx.fillText(`NEURON X-RAY · HIDDEN H${xrayHiddenIndex + 1} FEATURE MAP`, 21, 25);
    }

    // Legend pill
    ctx.fillStyle = 'rgba(17, 20, 28, 0.84)';
    ctx.beginPath();
    ctx.roundRect(12, H - 30, 385, 22, 5);
    ctx.fill();
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    if (xrayHiddenIndex !== null && showPolicyField) {
      ctx.fillStyle = '#10B981';
      ctx.fillText('Green: H' + (xrayHiddenIndex + 1) + ' fires (+1)', 20, H - 16);
      ctx.fillStyle = '#F43F5E';
      ctx.fillText('Coral: inhibits (-1)', 142, H - 16);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('Click STEER for Policy', 268, H - 16);
    } else {
      ctx.fillStyle = '#38BDF8';
      ctx.fillText('← Left Steer', 20, H - 16);
      ctx.fillStyle = '#E85028';
      ctx.fillText('Right Steer →', 108, H - 16);
      ctx.fillStyle = '#94A3B8';
      ctx.fillText('Click H1..H6 for Neuron X-Ray', 202, H - 16);
    }

    onPoseEval?.(brain, live);
  }

  return {
    markDirty,
    renderIfDirty,
    render() {
      dirty = false;
      render();
    },
    setPolicyField(on) {
      showPolicyField = on;
      markDirty();
      renderIfDirty();
    },
    setXrayHidden(idxOrNull) {
      xrayHiddenIndex = idxOrNull;
      markDirty();
      renderIfDirty();
    },
  };
}
