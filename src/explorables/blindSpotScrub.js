/**
 * blindSpotScrub.js
 * Micro-Explorable #2: Inline Scrubbed Numbers (5 rays, 65° fan, 185px reach) + Live Blind-Spot Diagram!
 * Dragging "5 rays" down to "1 ray" visually demonstrates why a single beam is mathematically
 * blind to Left vs. Right curves, while shrinking spread/reach hides corner apexes.
 */

import { setupHiDPICanvas } from '../engine/renderer.js';
import { playClickTick } from '../engine/sound.js';

export function initBlindSpotScrub() {
  const raysToken = document.getElementById('scrub-rays');
  const spreadToken = document.getElementById('scrub-spread');
  const rangeToken = document.getElementById('scrub-range');
  const canvas = document.getElementById('p1-blindspot-canvas');
  const readoutEl = document.getElementById('p1-blindspot-note');
  if (!spreadToken || !rangeToken || !canvas) return;

  const RAY_OPTIONS = [1, 3, 5, 7];
  let rayIdx = 2; // 5 rays
  let spreadDeg = 65;
  let rangePx = 185;

  function makeScrubbable(el, { get, set, min, max, step, format, pxPerStep = 6 }) {
    if (!el) return;
    let dragging = false;
    let startX = 0;
    let startVal = 0;

    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      dragging = true;
      startX = e.clientX;
      startVal = get();
      el.classList.add('is-dragging');
      el.setPointerCapture(e.pointerId);
    });

    el.addEventListener('pointermove', (e) => {
      if (!dragging) return;
      const deltaSteps = Math.round((e.clientX - startX) / pxPerStep);
      const next = Math.max(min, Math.min(max, startVal + deltaSteps * step));
      if (next !== get()) {
        set(next);
        el.textContent = format(next);
        playClickTick(560 + ((next - min) / Math.max(1, max - min)) * 220);
        draw();
      }
    });

    const end = () => {
      dragging = false;
      el.classList.remove('is-dragging');
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
  }

  makeScrubbable(raysToken, {
    get: () => rayIdx,
    set: (v) => (rayIdx = v),
    min: 0,
    max: RAY_OPTIONS.length - 1,
    step: 1,
    format: (idx) => `${RAY_OPTIONS[idx]} ${RAY_OPTIONS[idx] === 1 ? 'ray' : 'rays'}`,
    pxPerStep: 20,
  });

  makeScrubbable(spreadToken, {
    get: () => spreadDeg,
    set: (v) => (spreadDeg = v),
    min: 15,
    max: 95,
    step: 5,
    format: (v) => `${v}°`,
    pxPerStep: 8,
  });

  makeScrubbable(rangeToken, {
    get: () => rangePx,
    set: (v) => (rangePx = v),
    min: 70,
    max: 240,
    step: 10,
    format: (v) => `${v}px`,
    pxPerStep: 7,
  });

  function draw() {
    const W = 340;
    const H = 205;
    const ctx = setupHiDPICanvas(canvas, W, H);
    ctx.fillStyle = '#11141C';
    ctx.fillRect(0, 0, W, H);

    const rayCount = RAY_OPTIONS[rayIdx];
    const cx = 74;
    const cy = H / 2;
    const visRange = (rangePx / 240) * 215;
    const spreadRad = rayCount === 1 ? 0.04 : (spreadDeg * Math.PI) / 180;

    const hazardX = cx + 102;
    const hazardY = cy - 62;
    const hazardDist = Math.hypot(hazardX - cx, hazardY - cy);
    const hazardAngle = Math.abs(Math.atan2(hazardY - cy, hazardX - cx));
    const seesHazard = rayCount > 1 && hazardAngle <= spreadRad + 0.08 && hazardDist <= visRange;

    // Unseen peripheral blind-spot wedges
    ctx.save();
    ctx.fillStyle = 'rgba(244, 63, 94, 0.16)';
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 220, -Math.PI * 0.55, -spreadRad);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.arc(cx, cy, 220, spreadRad, Math.PI * 0.55);
    ctx.closePath();
    ctx.fill();

    if (rayCount > 1) {
      ctx.fillStyle = 'rgba(16, 185, 129, 0.11)';
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, visRange, -spreadRad, spreadRad);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // Draw N rays
    for (let i = 0; i < rayCount; i++) {
      const ang =
        rayCount === 1
          ? 0
          : -spreadRad + (i / (rayCount - 1)) * (spreadRad * 2);
      const ex = cx + Math.cos(ang) * visRange;
      const ey = cy + Math.sin(ang) * visRange;
      ctx.strokeStyle = rayCount === 1 ? '#F59E0B' : 'rgba(16, 185, 129, 0.85)';
      ctx.lineWidth = rayCount === 1 ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(ex, ey);
      ctx.stroke();

      ctx.fillStyle = rayCount === 1 ? '#FBBF24' : '#34D399';
      ctx.beginPath();
      ctx.arc(ex, ey, 2.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Approaching corner apex dot (and mirrored bottom dot when rayCount === 1 to show ambiguity!)
    const drawHazard = (hx, hy, seen, label) => {
      ctx.save();
      ctx.fillStyle = seen ? '#10B981' : '#F43F5E';
      ctx.beginPath();
      ctx.arc(hx, hy, 6.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = seen ? '#6EE7B7' : '#FDA4AF';
      ctx.font = '600 9px ui-monospace, SFMono-Regular, Menlo, monospace';
      ctx.textAlign = 'left';
      ctx.fillText(label, hx + 10, hy + 3);
      ctx.restore();
    };

    if (rayCount === 1) {
      drawHazard(hazardX, hazardY, false, 'LEFT WALL? (UNSEEN)');
      drawHazard(hazardX, H - hazardY, false, 'RIGHT WALL? (UNSEEN)');
    } else {
      drawHazard(hazardX, hazardY, seesHazard, seesHazard ? 'APEX SEEN' : 'IN BLIND SPOT!');
    }

    // Mini car
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = '#F59E0B';
    ctx.beginPath();
    ctx.roundRect(-11, -6, 22, 12, 3);
    ctx.fill();
    ctx.strokeStyle = '#FFFDF7';
    ctx.lineWidth = 1.2;
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = '#94A3B8';
    ctx.font = '600 9.5px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textAlign = 'left';
    ctx.fillText(`${rayCount} ${rayCount === 1 ? 'ray' : 'rays'} · ±${spreadDeg}° · ${rangePx}px · No speedometer`, 12, H - 10);

    if (readoutEl) {
      if (rayCount === 1) {
        readoutEl.textContent =
          '1 ray only: a left curve and a right curve return the EXACT same number. Steering left vs. right is mathematically impossible!';
        readoutEl.className = 'text-xs font-mono text-rose-700 mt-3 font-semibold';
      } else if (rayCount === 3) {
        readoutEl.textContent =
          '3 rays: unlocks basic left-vs-right steering, but wide gaps between beams miss subtle apex curvature.';
        readoutEl.className = 'text-xs font-mono text-amber-700 mt-3';
      } else if (spreadDeg <= 30) {
        readoutEl.textContent = `Tunnel vision (±${spreadDeg}°): side walls hide completely inside the red blind spot.`;
        readoutEl.className = 'text-xs font-mono text-rose-700 mt-3';
      } else if (rangePx <= 110) {
        readoutEl.textContent = `Short reach (${rangePx}px): the car detects walls too late to brake.`;
        readoutEl.className = 'text-xs font-mono text-amber-700 mt-3';
      } else if (!seesHazard) {
        readoutEl.textContent = `Blind spot: the approaching apex sits just outside the ±${spreadDeg}° cone.`;
        readoutEl.className = 'text-xs font-mono text-rose-700 mt-3';
      } else {
        readoutEl.textContent = `Balanced (${rayCount} rays, ±${spreadDeg}°, ${rangePx}px): even without a speedometer, the car learns to brake early from wall distances alone.`;
        readoutEl.className = 'text-xs font-mono text-emerald-700 mt-3';
      }
    }
  }

  draw();
}
