export interface Vec2 {
  x: number;
  y: number;
}

export interface TrackSpline {
  points: Vec2[];
  tangents: Vec2[];
  normals: Vec2[];
  arcLengths: number[];
  totalLength: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}

export interface SplineProjection {
  index: number;
  closest: Vec2;
  tangent: Vec2;
  normal: Vec2;
  lateralOffset: number;
  distSq: number;
  progress: number;
}

function catmullRom(p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 {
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

export function buildTrackSpline(controlPoints: Vec2[], samplesPerSegment = 18): TrackSpline {
  const n = controlPoints.length;
  const points: Vec2[] = [];
  for (let i = 0; i < n; i++) {
    const p0 = controlPoints[(i - 1 + n) % n];
    const p1 = controlPoints[i];
    const p2 = controlPoints[(i + 1) % n];
    const p3 = controlPoints[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      points.push(catmullRom(p0, p1, p2, p3, s / samplesPerSegment));
    }
  }

  const count = points.length;
  const tangents: Vec2[] = [];
  const normals: Vec2[] = [];
  const arcLengths: number[] = [0];
  let totalLength = 0;
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (let i = 0; i < count; i++) {
    const prev = points[(i - 1 + count) % count];
    const curr = points[i];
    const next = points[(i + 1) % count];
    const dx = next.x - prev.x;
    const dy = next.y - prev.y;
    const len = Math.hypot(dx, dy) || 1;
    const tx = dx / len;
    const ty = dy / len;
    tangents.push({ x: tx, y: ty });
    normals.push({ x: -ty, y: tx });

    if (i > 0) {
      totalLength += Math.hypot(curr.x - points[i - 1].x, curr.y - points[i - 1].y);
      arcLengths.push(totalLength);
    }

    if (curr.x < minX) minX = curr.x;
    if (curr.x > maxX) maxX = curr.x;
    if (curr.y < minY) minY = curr.y;
    if (curr.y > maxY) maxY = curr.y;
  }

  totalLength += Math.hypot(points[0].x - points[count - 1].x, points[0].y - points[count - 1].y);

  return {
    points,
    tangents,
    normals,
    arcLengths,
    totalLength,
    minX,
    maxX,
    minY,
    maxY,
  };
}

export function projectPointToSpline(spline: TrackSpline, x: number, y: number): SplineProjection {
  const { points, tangents, normals, arcLengths, totalLength } = spline;
  let bestIdx = 0;
  let bestDistSq = Infinity;

  for (let i = 0; i < points.length; i++) {
    const dx = x - points[i].x;
    const dy = y - points[i].y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestDistSq) {
      bestDistSq = d2;
      bestIdx = i;
    }
  }

  const closest = points[bestIdx];
  const tangent = tangents[bestIdx];
  const normal = normals[bestIdx];
  const lateralOffset = (x - closest.x) * normal.x + (y - closest.y) * normal.y;
  const progress = arcLengths[bestIdx] / (totalLength || 1);

  return {
    index: bestIdx,
    closest,
    tangent,
    normal,
    lateralOffset,
    distSq: bestDistSq,
    progress,
  };
}

export function sampleSplineAtProgress(spline: TrackSpline, progress: number): {
  point: Vec2;
  tangent: Vec2;
  normal: Vec2;
  index: number;
} {
  const p = ((progress % 1) + 1) % 1;
  const targetLen = p * spline.totalLength;
  let idx = 0;
  for (let i = 1; i < spline.arcLengths.length; i++) {
    if (spline.arcLengths[i] >= targetLen) {
      idx = i;
      break;
    }
    idx = i;
  }
  return {
    point: spline.points[idx],
    tangent: spline.tangents[idx],
    normal: spline.normals[idx],
    index: idx,
  };
}

function segmentsProperlyIntersect(a: Vec2, b: Vec2, c: Vec2, d: Vec2): boolean {
  const orient = (p: Vec2, q: Vec2, r: Vec2) => (q.y - p.y) * (r.x - q.x) - (q.x - p.x) * (r.y - q.y);
  const o1 = orient(a, b, c);
  const o2 = orient(a, b, d);
  const o3 = orient(c, d, a);
  const o4 = orient(c, d, b);
  return o1 * o2 < 0 && o3 * o4 < 0;
}

/**
 * Checks whether any two non-adjacent segments of the closed spline intersect.
 */
export function hasSelfIntersection(spline: TrackSpline): boolean {
  const pts = spline.points;
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    for (let j = i + 2; j < n; j++) {
      // Skip adjacent wrap-around pair
      if (i === 0 && j === n - 1) continue;
      const c = pts[j];
      const d = pts[(j + 1) % n];
      if (segmentsProperlyIntersect(a, b, c, d)) {
        return true;
      }
    }
  }
  return false;
}
