export interface Vec2 {
  x: number;
  z: number;
}

export const v2 = (x = 0, z = 0): Vec2 => ({ x, z });

export const add2 = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x + b.x, z: a.z + b.z });
export const sub2 = (a: Vec2, b: Vec2): Vec2 => ({ x: a.x - b.x, z: a.z - b.z });
export const scale2 = (a: Vec2, s: number): Vec2 => ({ x: a.x * s, z: a.z * s });

export const dot2 = (a: Vec2, b: Vec2): number => a.x * b.x + a.z * b.z;
export const len2 = (a: Vec2): number => Math.hypot(a.x, a.z);
export const dist2 = (a: Vec2, b: Vec2): number => Math.hypot(a.x - b.x, a.z - b.z);
export const distSq2 = (a: Vec2, b: Vec2): number => {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return dx * dx + dz * dz;
};

export function normalize2(a: Vec2): Vec2 {
  const length = len2(a);
  return length < 1e-6 ? v2(0, 0) : scale2(a, 1 / length);
}

export function clamp2(p: Vec2, minX: number, maxX: number, minZ: number, maxZ: number): Vec2 {
  return {
    x: Math.min(maxX, Math.max(minX, p.x)),
    z: Math.min(maxZ, Math.max(minZ, p.z)),
  };
}

/** Steps from `from` toward `to` by at most `step`, reporting arrival. */
export function toward(from: Vec2, to: Vec2, step: number): { pos: Vec2; arrived: boolean } {
  const delta = sub2(to, from);
  const distance = len2(delta);
  if (distance <= step || distance < 1e-6) return { pos: { ...to }, arrived: true };
  return { pos: add2(from, scale2(delta, step / distance)), arrived: false };
}

/** Heading in radians for a model whose front is +Z. */
export function headingOf(dir: Vec2): number {
  return Math.atan2(dir.x, dir.z);
}

/** Shortest distance from a point to a segment, used by dash and line hits. */
export function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const ab = sub2(b, a);
  const lengthSq = dot2(ab, ab);
  if (lengthSq < 1e-9) return dist2(p, a);
  const t = Math.max(0, Math.min(1, dot2(sub2(p, a), ab) / lengthSq));
  return dist2(p, add2(a, scale2(ab, t)));
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}
