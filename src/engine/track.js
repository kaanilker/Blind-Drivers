/**
 * track.js
 * Long, multi-sector closed-loop racing circuits built from Catmull-Rom splines,
 * accelerated by a 16x10 spatial grid for fast raycasting and wall collision checks.
 *
 * Logical canvas space: 1120 x 680
 */

export const WORLD_WIDTH = 1120;
export const WORLD_HEIGHT = 680;

const GRID_COLS = 16;
const GRID_ROWS = 10;
const CELL_W = WORLD_WIDTH / GRID_COLS;
const CELL_H = WORLD_HEIGHT / GRID_ROWS;

function catmullRom(p0, p1, p2, p3, t) {
  const t2 = t * t;
  const t3 = t2 * t;
  return {
    x:
      0.5 *
      (2 * p1.x +
        (-p0.x + p2.x) * t +
        (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
        (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
    y:
      0.5 *
      (2 * p1.y +
        (-p0.y + p2.y) * t +
        (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
        (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
  };
}

function resampleClosed(points, targetCount) {
  const n = points.length;
  const cumLen = [0];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = points[i];
    const b = points[(i + 1) % n];
    total += Math.hypot(b.x - a.x, b.y - a.y);
    cumLen.push(total);
  }
  if (total < 1) return points;

  const out = [];
  const step = total / targetCount;
  let seg = 0;
  for (let k = 0; k < targetCount; k++) {
    const dist = k * step;
    while (seg < n - 1 && cumLen[seg + 1] < dist) {
      seg++;
    }
    const segStart = cumLen[seg];
    const segLen = Math.max(1e-6, cumLen[seg + 1] - segStart);
    const localT = (dist - segStart) / segLen;
    const a = points[seg];
    const b = points[(seg + 1) % n];
    out.push({
      x: a.x + (b.x - a.x) * localT,
      y: a.y + (b.y - a.y) * localT,
    });
  }
  return out;
}

function smoothClosed(points, iterations = 2) {
  let pts = points.map((p) => ({ x: p.x, y: p.y }));
  for (let iter = 0; iter < iterations; iter++) {
    const next = [];
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const prev = pts[(i - 1 + n) % n];
      const curr = pts[i];
      const nxt = pts[(i + 1) % n];
      next.push({
        x: prev.x * 0.2 + curr.x * 0.6 + nxt.x * 0.2,
        y: prev.y * 0.2 + curr.y * 0.6 + nxt.y * 0.2,
      });
    }
    pts = next;
  }
  return pts;
}

/**
 * Strict interior segment-segment intersection test (ignores shared endpoints).
 */
function strictSegmentsIntersect(ax, ay, bx, by, cx, cy, dx, dy) {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-8) return false;
  const qpX = cx - ax;
  const qpY = cy - ay;
  const t = (qpX * sY - qpY * sX) / denom;
  const u = (qpX * rY - qpY * rX) / denom;
  return t > 0.01 && t < 0.99 && u > 0.01 && u < 0.99;
}

/**
 * Simple deterministic pseudo-random generator (Linear Congruential Generator).
 * Given a numeric seed, produces repeatable numbers in [0, 1) so the same seed
 * always rebuilds the exact same procedural circuit.
 */
function createSeededRandom(seed) {
  let state = Math.abs(Math.floor(seed)) % 2147483647;
  if (state <= 0) state = 1;
  return () => {
    state = (state * 48271) % 2147483647;
    return (state - 1) / 2147483646;
  };
}

export class Track {
  constructor({ id, name, subtitle = '', controlPoints, halfWidth = 34, samples = 240, isUnseen = false }) {
    this.id = id;
    this.name = name;
    this.subtitle = subtitle;
    this.halfWidth = halfWidth;
    this.isUnseen = isUnseen;

    const raw = [];
    const cp = controlPoints;
    const n = cp.length;
    const stepsPerSeg = 16;
    for (let i = 0; i < n; i++) {
      const p0 = cp[(i - 1 + n) % n];
      const p1 = cp[i];
      const p2 = cp[(i + 1) % n];
      const p3 = cp[(i + 2) % n];
      for (let s = 0; s < stepsPerSeg; s++) {
        raw.push(catmullRom(p0, p1, p2, p3, s / stepsPerSeg));
      }
    }

    this.centerline = smoothClosed(resampleClosed(raw, samples), 6);
    const m = this.centerline.length;

    this.innerWall = [];
    this.outerWall = [];
    this.tangents = [];
    this.normals = [];

    for (let i = 0; i < m; i++) {
      const prev = this.centerline[(i - 1 + m) % m];
      const next = this.centerline[(i + 1) % m];
      const dx = next.x - prev.x;
      const dy = next.y - prev.y;
      const len = Math.hypot(dx, dy) || 1;
      const tx = dx / len;
      const ty = dy / len;
      const nx = -ty;
      const ny = tx;

      this.tangents.push({ x: tx, y: ty });
      this.normals.push({ x: nx, y: ny });

      const c = this.centerline[i];
      this.outerWall.push({ x: c.x + nx * halfWidth, y: c.y + ny * halfWidth });
      this.innerWall.push({ x: c.x - nx * halfWidth, y: c.y - ny * halfWidth });
    }

    this.outerWall = smoothClosed(this.outerWall, 7);
    this.innerWall = smoothClosed(this.innerWall, 7);

    // Flat wall segment list + precomputed AABBs
    this.wallSegments = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % m;
      const o1 = this.outerWall[i];
      const o2 = this.outerWall[j];
      const i1 = this.innerWall[i];
      const i2 = this.innerWall[j];
      this.wallSegments.push({
        id: i * 2,
        ring: 0,
        ringIdx: i,
        x1: o1.x, y1: o1.y, x2: o2.x, y2: o2.y,
        minX: Math.min(o1.x, o2.x), maxX: Math.max(o1.x, o2.x),
        minY: Math.min(o1.y, o2.y), maxY: Math.max(o1.y, o2.y),
        _stamp: 0,
      });
      this.wallSegments.push({
        id: i * 2 + 1,
        ring: 1,
        ringIdx: i,
        x1: i1.x, y1: i1.y, x2: i2.x, y2: i2.y,
        minX: Math.min(i1.x, i2.x), maxX: Math.max(i1.x, i2.x),
        minY: Math.min(i1.y, i2.y), maxY: Math.max(i1.y, i2.y),
        _stamp: 0,
      });
    }

    // Build 16x10 2D spatial grid so rays & collisions only inspect nearby wall segments
    this.grid = Array.from({ length: GRID_COLS * GRID_ROWS }, () => []);
    this._queryStamp = 0;
    this._queryScratch = [];

    for (let w = 0; w < this.wallSegments.length; w++) {
      const seg = this.wallSegments[w];
      const c0 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(seg.minX / CELL_W)));
      const c1 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(seg.maxX / CELL_W)));
      const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(seg.minY / CELL_H)));
      const r1 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(seg.maxY / CELL_H)));
      for (let r = r0; r <= r1; r++) {
        const rowOff = r * GRID_COLS;
        for (let c = c0; c <= c1; c++) {
          this.grid[rowOff + c].push(seg);
        }
      }
    }

    this.startPos = { ...this.centerline[0] };
    this.startAngle = Math.atan2(this.tangents[0].y, this.tangents[0].x);

    this.sectorIndices = [
      0,
      Math.floor(m * 0.25),
      Math.floor(m * 0.5),
      Math.floor(m * 0.75),
    ];

    this.totalLength = 0;
    for (let i = 0; i < m; i++) {
      const a = this.centerline[i];
      const b = this.centerline[(i + 1) % m];
      this.totalLength += Math.hypot(b.x - a.x, b.y - a.y);
    }
  }

  /**
   * Returns a deduplicated list of wall segments overlapping the given world AABB.
   * Reuses an internal scratch array to avoid per-frame garbage collection!
   */
  querySegments(minX, minY, maxX, maxY) {
    const out = this._queryScratch;
    out.length = 0;
    const stamp = ++this._queryStamp;

    const c0 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(minX / CELL_W)));
    const c1 = Math.max(0, Math.min(GRID_COLS - 1, Math.floor(maxX / CELL_W)));
    const r0 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(minY / CELL_H)));
    const r1 = Math.max(0, Math.min(GRID_ROWS - 1, Math.floor(maxY / CELL_H)));

    for (let r = r0; r <= r1; r++) {
      const rowOff = r * GRID_COLS;
      for (let c = c0; c <= c1; c++) {
        const bucket = this.grid[rowOff + c];
        for (let i = 0; i < bucket.length; i++) {
          const seg = bucket[i];
          if (seg._stamp !== stamp) {
            seg._stamp = stamp;
            if (seg.maxX >= minX && seg.minX <= maxX && seg.maxY >= minY && seg.minY <= maxY) {
              out.push(seg);
            }
          }
        }
      }
    }
    return out;
  }

  /**
   * Checks whether any non-adjacent wall segments intersect (pinched corner or crossing track).
   */
  hasSelfIntersection() {
    const ws = this.wallSegments;
    const m = this.centerline.length;
    for (let i = 0; i < ws.length; i++) {
      const a = ws[i];
      const nearby = this.querySegments(a.minX, a.minY, a.maxX, a.maxY);
      for (let k = 0; k < nearby.length; k++) {
        const b = nearby[k];
        if (b.id <= a.id) continue;
        // Ignore neighboring segments on the same ring
        if (a.ring === b.ring) {
          const diff = Math.abs(a.ringIdx - b.ringIdx);
          if (diff <= 2 || diff >= m - 2) continue;
        }
        if (strictSegmentsIntersect(a.x1, a.y1, a.x2, a.y2, b.x1, b.y1, b.x2, b.y2)) {
          return true;
        }
      }
    }
    return false;
  }
}

export const TRACK_CONFIGS = {
  'grand-alpha': {
    id: 'grand-alpha',
    name: 'Grand Circuit Alpha',
    subtitle: 'Long balanced training circuit with back straight, chicane, and infield hairpin',
    halfWidth: 35,
    samples: 250,
    isUnseen: false,
    controlPoints: [
      { x: 165, y: 82 },
      { x: 420, y: 74 },
      { x: 740, y: 76 },
      { x: 985, y: 92 },
      { x: 1042, y: 185 },
      { x: 965, y: 270 },
      { x: 780, y: 240 },
      { x: 645, y: 185 },
      { x: 520, y: 245 },
      { x: 590, y: 345 },
      { x: 785, y: 360 },
      { x: 995, y: 375 },
      { x: 1030, y: 505 },
      { x: 920, y: 605 },
      { x: 680, y: 595 },
      { x: 515, y: 505 },
      { x: 355, y: 595 },
      { x: 155, y: 590 },
      { x: 86, y: 485 },
      { x: 185, y: 380 },
      { x: 335, y: 355 },
      { x: 295, y: 245 },
      { x: 112, y: 235 },
      { x: 88, y: 140 },
    ],
  },

  'endurance-beta': {
    id: 'endurance-beta',
    name: 'Endurance Technical Loop',
    subtitle: 'Long rhythm circuit with alternating S-bends and twin switchbacks',
    halfWidth: 34,
    samples: 260,
    isUnseen: false,
    controlPoints: [
      { x: 175, y: 95 },
      { x: 365, y: 78 },
      { x: 530, y: 155 },
      { x: 695, y: 82 },
      { x: 945, y: 88 },
      { x: 1040, y: 178 },
      { x: 945, y: 272 },
      { x: 765, y: 248 },
      { x: 690, y: 342 },
      { x: 875, y: 392 },
      { x: 1035, y: 472 },
      { x: 970, y: 602 },
      { x: 745, y: 600 },
      { x: 575, y: 515 },
      { x: 475, y: 602 },
      { x: 250, y: 604 },
      { x: 95, y: 535 },
      { x: 120, y: 405 },
      { x: 295, y: 425 },
      { x: 390, y: 325 },
      { x: 235, y: 285 },
      { x: 98, y: 225 },
    ],
  },

  'oval-speedway': {
    id: 'oval-speedway',
    name: 'Left-Turn Speedway',
    subtitle: 'Counter-clockwise oval with 100% left turns (overfitting control)',
    halfWidth: 40,
    samples: 180,
    isUnseen: false,
    controlPoints: [
      { x: 260, y: 585 },
      { x: 560, y: 595 },
      { x: 860, y: 585 },
      { x: 1020, y: 480 },
      { x: 1035, y: 340 },
      { x: 1020, y: 200 },
      { x: 860, y: 95 },
      { x: 560, y: 85 },
      { x: 260, y: 95 },
      { x: 100, y: 200 },
      { x: 85, y: 340 },
      { x: 100, y: 480 },
    ],
  },

  'unseen-alpine': {
    id: 'unseen-alpine',
    name: 'Alpine Switchbacks',
    subtitle: 'Unseen GP #1 with heavy braking hairpins and reverse sweeps',
    halfWidth: 33,
    samples: 265,
    isUnseen: true,
    controlPoints: [
      { x: 150, y: 86 },
      { x: 465, y: 78 },
      { x: 860, y: 82 },
      { x: 1038, y: 145 },
      { x: 985, y: 220 },
      { x: 760, y: 215 },
      { x: 640, y: 300 },
      { x: 775, y: 375 },
      { x: 1032, y: 400 },
      { x: 1020, y: 515 },
      { x: 860, y: 604 },
      { x: 640, y: 595 },
      { x: 540, y: 465 },
      { x: 420, y: 440 },
      { x: 350, y: 590 },
      { x: 165, y: 596 },
      { x: 88, y: 495 },
      { x: 190, y: 390 },
      { x: 380, y: 325 },
      { x: 445, y: 215 },
      { x: 265, y: 225 },
      { x: 96, y: 270 },
      { x: 86, y: 160 },
    ],
  },

  'unseen-canyon': {
    id: 'unseen-canyon',
    name: 'Narrow Canyon Run',
    subtitle: 'Unseen GP #2 with tight 31px corridor and continuous chicanes',
    halfWidth: 31,
    samples: 260,
    isUnseen: true,
    controlPoints: [
      { x: 160, y: 102 },
      { x: 335, y: 78 },
      { x: 485, y: 165 },
      { x: 645, y: 82 },
      { x: 825, y: 160 },
      { x: 980, y: 95 },
      { x: 1045, y: 215 },
      { x: 945, y: 320 },
      { x: 780, y: 290 },
      { x: 690, y: 395 },
      { x: 870, y: 445 },
      { x: 1025, y: 520 },
      { x: 925, y: 610 },
      { x: 660, y: 595 },
      { x: 515, y: 495 },
      { x: 385, y: 602 },
      { x: 180, y: 595 },
      { x: 85, y: 495 },
      { x: 175, y: 385 },
      { x: 345, y: 405 },
      { x: 415, y: 290 },
      { x: 235, y: 285 },
      { x: 92, y: 215 },
    ],
  },

  'unseen-monza': {
    id: 'unseen-monza',
    name: 'Apex Valley GP',
    subtitle: 'Unseen GP #3 with long straights into technical infield corners',
    halfWidth: 34,
    samples: 245,
    isUnseen: true,
    controlPoints: [
      { x: 145, y: 90 },
      { x: 540, y: 82 },
      { x: 965, y: 92 },
      { x: 1042, y: 195 },
      { x: 985, y: 320 },
      { x: 825, y: 340 },
      { x: 760, y: 235 },
      { x: 615, y: 240 },
      { x: 565, y: 385 },
      { x: 725, y: 455 },
      { x: 965, y: 475 },
      { x: 1015, y: 585 },
      { x: 725, y: 605 },
      { x: 405, y: 598 },
      { x: 140, y: 585 },
      { x: 88, y: 470 },
      { x: 235, y: 420 },
      { x: 355, y: 335 },
      { x: 225, y: 255 },
      { x: 92, y: 215 },
    ],
  },

  'unseen-serpent': {
    id: 'unseen-serpent',
    name: 'Serpent Basin',
    subtitle: 'Unseen GP #4 running counter-clockwise with sweeping esses and infield right bends',
    halfWidth: 33,
    samples: 255,
    isUnseen: true,
    controlPoints: [
      { x: 210, y: 595 },
      { x: 480, y: 590 },
      { x: 640, y: 490 },
      { x: 810, y: 595 },
      { x: 1005, y: 565 },
      { x: 1035, y: 455 },
      { x: 870, y: 410 },
      { x: 745, y: 315 },
      { x: 895, y: 235 },
      { x: 1025, y: 185 },
      { x: 995, y: 95 },
      { x: 845, y: 80 },
      { x: 650, y: 95 },
      { x: 545, y: 215 },
      { x: 410, y: 110 },
      { x: 190, y: 86 },
      { x: 88, y: 175 },
      { x: 185, y: 275 },
      { x: 345, y: 295 },
      { x: 290, y: 415 },
      { x: 115, y: 430 },
      { x: 96, y: 545 },
    ],
  },
};

export function createTrack(id) {
  const cfg = TRACK_CONFIGS[id] || TRACK_CONFIGS['grand-alpha'];
  return new Track(cfg);
}

/**
 * Generates a guaranteed non-self-intersecting closed-loop circuit by combining
 * smooth polar sine waves around the arena center. Retries automatically if
 * tight walls pinch or overlap.
 */
export function generateRandomTrack(seed = Date.now(), { halfWidth = 33, complexity = 4 } = {}) {
  for (let attempt = 0; attempt < 24; attempt++) {
    const curSeed = seed + attempt * 7919;
    const rand = createSeededRandom(curSeed);

    const dir = rand() < 0.5 ? 1 : -1;
    const maxFreq = Math.max(3, Math.min(6, complexity + 1));
    // Gentle amplitude scaling prevents tight wall pinches at high complexity
    const damp = Math.max(0.55, 1 - attempt * 0.04);
    const harmonics = [];
    for (let f = 2; f <= maxFreq; f++) {
      const amp = (0.21 / Math.pow(f - 0.7, 0.85)) * (0.45 + rand() * 0.65) * damp;
      harmonics.push({ f, amp, phase: rand() * Math.PI * 2 });
    }

    const numPts = 18 + complexity * 2;
    const controlPoints = [];
    for (let i = 0; i < numPts; i++) {
      const theta = dir * (i / numPts) * Math.PI * 2;
      let mod = 1;
      for (const h of harmonics) {
        mod += h.amp * Math.cos(h.f * theta + h.phase);
      }
      mod = Math.max(0.52, Math.min(1.38, mod));
      const rx = 380 * mod;
      const ry = 222 * mod;
      controlPoints.push({
        x: Math.max(82, Math.min(WORLD_WIDTH - 82, WORLD_WIDTH / 2 + Math.cos(theta) * rx)),
        y: Math.max(74, Math.min(WORLD_HEIGHT - 74, WORLD_HEIGHT / 2 + Math.sin(theta) * ry)),
      });
    }

    const candidate = new Track({
      id: `random-${Math.abs(curSeed) % 10000}`,
      name: `Procedural GP #${(Math.abs(curSeed) % 899) + 100}`,
      subtitle: `Generated unseen circuit (${dir > 0 ? 'Clockwise' : 'Counter-Clockwise'}, complexity ${complexity})`,
      controlPoints,
      halfWidth,
      samples: 240,
      isUnseen: true,
    });

    if (!candidate.hasSelfIntersection()) {
      return candidate;
    }
  }

  // Fallback safe gentle loop if extreme width + complexity collides every time
  return createTrack('unseen-monza');
}

/**
 * Validates and builds a closed-loop Track from a freehand stroke drawn by the user.
 * Returns { track, error } so the UI can show clear guidance on invalid drawings.
 */
export function buildTrackFromUserStroke(rawPoints, halfWidth = 34) {
  if (!rawPoints || rawPoints.length < 14) {
    return { track: null, error: 'Stroke too short. Draw a larger closed loop around the canvas.' };
  }

  let len = 0;
  for (let i = 1; i < rawPoints.length; i++) {
    len += Math.hypot(rawPoints[i].x - rawPoints[i - 1].x, rawPoints[i].y - rawPoints[i - 1].y);
  }
  if (len < 360) {
    return { track: null, error: 'Loop is too small. Draw a wider track (at least ~360px around).' };
  }

  // Check bounding box size to reject flat back-and-forth straight lines
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const p of rawPoints) {
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (maxX - minX < 140 || maxY - minY < 110) {
    return { track: null, error: 'Shape is too flat. Draw an open loop with clear width and height.' };
  }

  const gap = Math.hypot(
    rawPoints[rawPoints.length - 1].x - rawPoints[0].x,
    rawPoints[rawPoints.length - 1].y - rawPoints[0].y
  );
  if (gap > Math.max(240, len * 0.35)) {
    return { track: null, error: 'Loop is left open. Bring the end of your stroke closer to where you started.' };
  }

  const targetCP = Math.min(26, Math.max(12, Math.round(len / 95)));
  const resampled = resampleClosed(rawPoints, targetCP);
  const smoothed = smoothClosed(resampled, 3).map((p) => ({
    x: Math.max(halfWidth + 24, Math.min(WORLD_WIDTH - halfWidth - 24, p.x)),
    y: Math.max(halfWidth + 24, Math.min(WORLD_HEIGHT - halfWidth - 24, p.y)),
  }));

  const track = new Track({
    id: 'custom-drawn',
    name: 'Custom Drawn Circuit',
    subtitle: `User-sketched unseen track (${Math.round(len)}px loop)`,
    controlPoints: smoothed,
    halfWidth,
    samples: 240,
    isUnseen: true,
  });

  if (track.hasSelfIntersection()) {
    return {
      track: null,
      error: 'Walls crossed or pinched on a sharp corner. Draw a non-crossing loop or reduce Road Width.',
    };
  }

  return { track, error: null };
}
