// The second dozen of weapons (Shady, Dec 23: "add moreeeee weapons"): what they look like. Built from the same simple
// shapes, colours and frame as the first ones (models.js hands its helpers in): guns point down -z with the barrel at
// y = 0.068, everything else stands up +y with its edge toward +x, the middle of the fist is the origin. What flies
// (spear, bolt, missile) flies point (+y) first; the saw disc lies in the xy plane.
import * as THREE from 'three';

export function moreModels({ part, blade, cyl, bx, extruded, C }) {
  const { STEEL, EDGE, DARK, BRASS, BONE, WOOD, WOOD2, LEATHER } = C, PI = Math.PI, RED = 0x8e2018, CORD = 0x2c2026, OLIVE = 0x5c6238, RUST = 0x7c4426;
  const ring = (r, t, color, x, y, z, rx = PI / 2, ry = 0, rz = 0, n = 10) => part(new THREE.TorusGeometry(r, t, 5, n), color, x, y, z, rx, ry, rz);
  const ball = (r, color, x, y, z, sx = 1, sy = 1, sz = 1) => part(new THREE.SphereGeometry(r, 9, 7).scale(sx, sy, sz), color, x, y, z);
  const spike = (r, h, color, x, y, z, rx = 0, ry = 0, rz = 0) => part(new THREE.ConeGeometry(r, h, 6), color, x, y, z, rx, ry, rz);
  const barrel = (r0, r1, len, color, z, x = 0, y = 0.068, n = 10) => part(cyl(r0, r1, len, n), color, x, y, z, PI / 2);
  const wraps = (list, n, r, t, color, y0, dy, tilt = 0.22) => { for (let i = 0; i < n; i++) list.push(ring(r, t, color, 0, y0 + i * dy, 0, PI / 2 + tilt, 0, 0, 9)); };
  const guard = (list, z = -0.036) => list.push(part(new THREE.TorusGeometry(0.02, 0.004, 5, 10, PI), BRASS, 0, 0.012, z, 0, PI / 2, PI), part(bx(0.006, 0.02, 0.006), BRASS, 0, 0.006, z + 0.006, 0.3));
  const pistolGrip = (color) => part(extruded([[-0.01, 0.035], [0.028, 0.035], [0.034, 0.0], [0.046, -0.06], [0.054, -0.086], [0.014, -0.094], [0.004, -0.06], [-0.006, -0.01]], 0.027, 0.006), color, 0, 0, 0, 0, -PI / 2, 0);
  // an ape's skull, its face toward -z
  const skull = (list, s, x, y, z) => {
    list.push(ball(0.05 * s, BONE, x, y, z, 1, 0.92, 1), part(bx(0.052 * s, 0.036 * s, 0.05 * s), BONE, x, y - 0.034 * s, z - 0.024 * s), part(bx(0.074 * s, 0.014 * s, 0.022 * s), BONE, x, y + 0.012 * s, z - 0.042 * s));
    for (const k of [-1, 1]) list.push(ball(0.0135 * s, 0x1a0c0c, x + k * 0.02 * s, y - 0.004 * s, z - 0.044 * s));
    for (let i = -1.5; i <= 1.5; i++) list.push(part(bx(0.0028 * s, 0.014 * s, 0.002 * s), 0x1a0c0c, x + i * 0.011 * s, y - 0.044 * s, z - 0.0495 * s));
  };

  return {
    bloodglass() {   // a long shard of black glass chipped along its back, its edge lit red from inside; a ribcage for a guard, a spine for a grip
      const rows = [], glow = [], N = 16, mid = (u) => 0.012 * Math.sin(u * 3.3), half = (u) => 0.031 - 0.011 * u - 0.012 * Math.max(0, u - 0.8) / 0.2;
      for (let i = 0; i <= N; i++) { const u = i / N, y = 0.1 + 0.7 * u, m = mid(u), w = half(u), chip = i % 3 === 1 ? 0.0075 : i % 3 === 2 ? -0.002 : 0; rows.push([y, m - w + chip, m + w, 0.0085 - 0.004 * u, 0.5]); glow.push([y, m + w - 0.0075, m + w + 0.0035, 0.0046 - 0.0016 * u, 0.4]); }
      rows.push([0.872, 0.011, 0.0135, 0.0008, 0.5]); glow.push([0.876, 0.011, 0.0145, 0.0012, 0.4]);
      const metal = [blade(rows, 0x16121a, 0x2a2030), part(bx(0.05, 0.03, 0.026), 0x23252a, 0, 0.088, 0), part(cyl(0.02, 0.016, 0.022, 8), 0x23252a, 0, -0.112, 0)];
      const matte = [part(cyl(0.0125, 0.0125, 0.18, 8), CORD, 0, -0.012, 0)];
      for (let i = 0; i < 8; i++) matte.push(part(cyl(0.0182, 0.0162, 0.0145, 7), BONE, 0, -0.088 + i * 0.0215, 0), part(bx(0.012, 0.009, 0.01), BONE, -0.021, -0.09 + i * 0.0215, 0, 0, 0, 0.5));
      for (const s of [-1, 1]) for (let i = 0; i < 3; i++) matte.push(part(new THREE.TorusGeometry(0.036 + i * 0.011, 0.0055 - i * 0.0007, 5, 8, PI * 0.62), BONE, s * 0.018, 0.098 - i * 0.012, 0, 0, s > 0 ? 0 : PI, -0.55 - i * 0.16));
      const red = [blade(glow, 0xff2a18, 0xff5a34)];
      for (let i = 0; i < 4; i++) red.push(part(bx(0.0022, 0.05 + 0.02 * (i % 2), 0.0175 - 0.0012 * i), 0xd01410, mid(0.12 + i * 0.2) - 0.004 + 0.004 * (i % 2), 0.19 + i * 0.14, 0, 0, 0, i % 2 ? 0.35 : -0.3));   // cracks with the light in them
      return { metal, matte, glow: red.concat(ball(0.0105, 0xff2a18, 0, -0.128, 0)) };
    },
    cleaver() {   // a butcher's cleaver as big as your head, a bite out of its edge, a hole to hang it by
      const out = [[-0.03, 0.095], [0.082, 0.1], [0.094, 0.15], [0.096, 0.205], [0.081, 0.22], [0.098, 0.237], [0.1, 0.3], [0.094, 0.345], [0.02, 0.36], [-0.034, 0.345]];
      const s = new THREE.Shape(out.map(([x, y]) => new THREE.Vector2(x, y))), h = new THREE.Path();
      h.absarc(-0.004, 0.322, 0.0135, 0, PI * 2, true); s.holes.push(h);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.015, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -0.0075), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) if (p.getX(i) > 0.075) p.setZ(i, p.getZ(i) * 0.08);
      const b = part(g, STEEL), q = b.attributes.position, c = b.attributes.color;
      for (let i = 0; i < q.count; i++) if (q.getX(i) > 0.075) c.setXYZ(i, 0.85, 0.89, 0.91);
      const metal = [b, part(bx(0.022, 0.25, 0.02), DARK, -0.03, 0.222, 0), part(cyl(0.021, 0.023, 0.022, 8), BRASS, 0, 0.085, 0), part(cyl(0.021, 0.018, 0.016, 8), BRASS, 0, -0.088, 0)];
      for (const y of [-0.045, 0.0, 0.045]) metal.push(part(cyl(0.005, 0.005, 0.041, 6), BRASS, 0, y, 0, PI / 2));
      return { metal, matte: [part(cyl(0.0185, 0.0205, 0.16, 8).scale(1, 1, 0.9), WOOD, 0, -0.004, 0)] };
    },
    scythe() {   // a crooked haft with a long hooked blade, bound on with cord, a small skull where they meet
      const N = 14, rows = [];
      for (let i = 0; i <= N; i++) { const u = i / N; rows.push([0.04 + 0.5 * u, -0.012 + 0.17 * u * u + 0.012 * (1 - u), 0.052 * (1 - u ** 1.7) + 0.006 + 0.17 * u * u, 0.0075 * (1 - u * 0.75), 0.4]); }
      const b = blade(rows, STEEL, EDGE);
      b.applyMatrix4(new THREE.Matrix4().makeRotationZ(-PI / 2 - 0.05)).translate(-0.02, 0.83, 0);   // out forward, its edge down toward your hand
      const metal = [b, part(bx(0.075, 0.085, 0.044), DARK, 0.012, 0.832, 0), part(cyl(0.021, 0.004, 0.09, 6), DARK, -0.012, -0.44, 0)], matte = [];
      const bend = [[0.0, -0.4], [0.004, -0.15], [0.0, 0.1], [-0.018, 0.38], [-0.02, 0.62], [-0.004, 0.9]];
      for (let i = 0; i < bend.length - 1; i++) { const [x0, y0] = bend[i], [x1, y1] = bend[i + 1]; matte.push(part(cyl(0.0165, 0.0175, Math.hypot(x1 - x0, y1 - y0) + 0.012, 8), i % 2 ? WOOD : 0x6c4226, (x0 + x1) / 2, (y0 + y1) / 2, 0, 0, 0, Math.atan2(x0 - x1, y1 - y0))); }
      wraps(matte, 7, 0.019, 0.0048, LEATHER, -0.066, 0.022); wraps(matte, 5, 0.022, 0.005, CORD, 0.735, 0.012); wraps(matte, 3, 0.021, 0.005, BONE, 0.895, 0.011, -0.2);
      const sk = []; skull(sk, 0.62, 0, 0, 0); for (const g of sk) matte.push(g.applyMatrix4(new THREE.Matrix4().makeRotationY(-PI / 2)).translate(0.0, 0.945, 0));
      return { metal, matte };
    },
    spear() {   // a long shaft, a leaf of a blade with two barbs, a ruff of red cloth and teeth under it
      const N = 9, rows = [];
      for (let i = 0; i <= N; i++) { const u = i / N, w = 0.034 * Math.sin(PI * Math.min(1, 0.2 + u * 0.8)) ** 0.8 + 0.001; rows.push([0.9 + 0.29 * u, -w, w, 0.0085 * (1 - u * 0.75), 0.5]); }
      rows.push([1.22, -0.0008, 0.0008, 0.0008, 0.5]);
      const metal = [blade(rows, STEEL, EDGE), part(cyl(0.0135, 0.019, 0.09, 8), DARK, 0, 0.875, 0), part(cyl(0.017, 0.003, 0.08, 6), DARK, 0, -0.6, 0)], matte = [part(cyl(0.0135, 0.0155, 1.42, 8), WOOD, 0, 0.145, 0)];
      for (const s of [-1, 1]) metal.push(spike(0.0085, 0.075, STEEL, s * 0.034, 0.885, 0, 0, 0, s * 2.35));
      wraps(matte, 8, 0.0165, 0.004, LEATHER, -0.075, 0.021); wraps(matte, 4, 0.018, 0.0045, CORD, 0.79, 0.012);
      for (let i = 0; i < 7; i++) { const a = i / 7 * PI * 2; matte.push(part(bx(0.016, 0.1 + 0.03 * (i % 3), 0.003), i % 2 ? RED : 0x6c1512, Math.cos(a) * 0.024, 0.74 - 0.012 * (i % 3), Math.sin(a) * 0.024, Math.sin(a) * 0.3, -a + PI / 2, -Math.cos(a) * 0.3)); if (i % 2) matte.push(spike(0.006, 0.03, BONE, Math.cos(a) * 0.026, 0.775, Math.sin(a) * 0.026, PI)); }
      return { metal, matte };
    },
    bat() {   // a club of a bat, nails and teeth driven through it, taped at the grip
      const prof = [[0, -0.1], [0.026, -0.1], [0.027, -0.088], [0.0165, -0.078], [0.0165, 0.1], [0.022, 0.25], [0.035, 0.42], [0.0405, 0.55], [0.0395, 0.63], [0.03, 0.665], [0, 0.672]];
      const matte = [part(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 12), WOOD)], metal = [ring(0.0395, 0.0045, DARK, 0, 0.5, 0, PI / 2, 0, 0, 14), ring(0.033, 0.0045, DARK, 0, 0.385, 0, PI / 2, 0, 0, 14)];
      wraps(matte, 8, 0.0168, 0.0042, 0xcabfa6, -0.062, 0.0205, 0.3);
      for (let i = 0; i < 15; i++) {
        const a = i * 2.4, y = 0.41 + i * 0.0155, r = 0.036, x = Math.cos(a), z = Math.sin(a), tooth = i % 5 === 2;
        const g = tooth ? spike(0.0085, 0.045, BONE, 0, r + 0.016, 0) : part(cyl(0.0012, 0.0036, 0.05, 5), i % 2 ? STEEL : RUST, 0, r + 0.019, 0);
        g.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -a, -PI / 2 + 0.25 * Math.sin(i * 3.1), 'YXZ'))).translate(0, y, 0);
        (tooth ? matte : metal).push(g);
        if (!tooth) { const h = part(cyl(0.0065, 0.0065, 0.003, 6), DARK, 0, -r - 0.002, 0); h.applyMatrix4(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, -a, -PI / 2, 'YXZ'))).translate(0, y, 0); metal.push(h); }
      }
      return { metal, matte };
    },
    hammer() {   // a block of iron on a pole, banded in brass, a skull carved into one end and studs on the other
      const metal = [part(bx(0.2, 0.125, 0.125), DARK, 0.005, 0.64, 0), part(cyl(0.08, 0.072, 0.04, 8), STEEL, -0.112, 0.64, 0, 0, 0, PI / 2), part(cyl(0.07, 0.082, 0.045, 8), STEEL, 0.122, 0.64, 0, 0, 0, PI / 2), part(cyl(0.022, 0.026, 0.05, 8), DARK, 0, -0.15, 0), spike(0.02, 0.07, STEEL, 0, 0.735, 0)];
      for (const x of [-0.07, 0.078]) metal.push(part(bx(0.02, 0.137, 0.137), BRASS, x, 0.64, 0));
      for (const [y, z] of [[0, 0], [0.034, 0.034], [-0.034, 0.034], [0.034, -0.034], [-0.034, -0.034]]) metal.push(spike(0.013, 0.026, EDGE, 0.156, 0.64 + y, z, 0, 0, -PI / 2));
      const matte = [part(cyl(0.017, 0.019, 0.76, 8), WOOD2, 0, 0.23, 0)];
      wraps(matte, 10, 0.02, 0.005, LEATHER, -0.1, 0.023);
      for (const s of [-1, 1]) matte.push(part(bx(0.075, 0.075, 0.004), RED, 0.004, 0.64, s * 0.0645));
      for (const s of [-1, 1]) { const k = []; skull(k, 0.62, 0, 0, 0); for (const g of k) { g.applyMatrix4(new THREE.Matrix4().makeRotationY(s > 0 ? PI : 0)).translate(0.004, 0.648, s * 0.056); matte.push(g); } }
      return { metal, matte };
    },
    disc() {   // a saw blade with a taped grip across a hole near its rim
      const s = new THREE.Shape(), T = 14, R = 0.13;
      for (let i = 0; i < T; i++) { const a = i / T * PI * 2, b = (i + 0.72) / T * PI * 2, p0 = [Math.cos(a) * R * 0.86, Math.sin(a) * R * 0.86], p1 = [Math.cos(b) * R * 1.06, Math.sin(b) * R * 1.06]; if (i) s.lineTo(...p0); else s.moveTo(...p0); s.lineTo(...p1); }
      s.closePath();
      const eye = new THREE.Path(); eye.absarc(0, 0, 0.022, 0, PI * 2, true); s.holes.push(eye);
      const slot = new THREE.Path(); slot.absellipse(0, -0.077, 0.052, 0.026, 0, PI * 2, true); s.holes.push(slot);
      const g = new THREE.ExtrudeGeometry(s, { depth: 0.007, bevelEnabled: false, curveSegments: 8 }).translate(0, 0, -0.0035), b = part(g, STEEL), q = b.attributes.position, c = b.attributes.color;
      for (let i = 0; i < q.count; i++) { const r = Math.hypot(q.getX(i), q.getY(i)); if (r > R) { q.setZ(i, q.getZ(i) * 0.15); c.setXYZ(i, 0.88, 0.92, 0.95); } }
      const metal = [b, ring(0.026, 0.006, BRASS, 0, 0, 0, 0, 0, 0, 14)], matte = [part(cyl(0.0105, 0.0105, 0.115, 7), LEATHER, 0, -0.113, 0, 0, 0, PI / 2)];
      for (let i = 0; i < 6; i++) matte.push(ring(0.0115, 0.003, RED, -0.04 + i * 0.016, -0.113, 0, 0, PI / 2, 0.2, 8));
      for (const x of [-1, 1]) metal.push(part(bx(0.012, 0.026, 0.018), DARK, x * 0.054, -0.107, 0));
      for (const m of [...metal, ...matte]) m.translate(0, 0.113, 0);
      return { metal, matte };
    },
    smg() {   // a stubby machine gun: a drilled jacket round the barrel, a fat drum of shots, a bone grip
      const metal = [barrel(0.0115, 0.0115, 0.3, DARK, -0.19), part(bx(0.044, 0.062, 0.2), DARK, 0, 0.062, -0.03), part(bx(0.03, 0.012, 0.17), STEEL, 0, 0.097, -0.03), barrel(0.021, 0.021, 0.018, BRASS, -0.135), barrel(0.021, 0.021, 0.018, BRASS, -0.29), barrel(0.016, 0.014, 0.036, STEEL, -0.325), barrel(0.009, 0.009, 0.002, 0x08080a, -0.3442),
        part(cyl(0.058, 0.058, 0.036, 16), STEEL, 0, 0.0, -0.092, PI / 2), part(cyl(0.046, 0.046, 0.042, 16), DARK, 0, 0.0, -0.092, PI / 2), part(cyl(0.012, 0.012, 0.05, 8), BRASS, 0, 0.0, -0.092, PI / 2), part(bx(0.012, 0.012, 0.03), BRASS, 0.03, 0.078, -0.01), part(bx(0.006, 0.02, 0.008), BRASS, 0, 0.108, -0.105)];
      for (let i = 0; i < 6; i++) { const a = i / 6 * PI * 2; metal.push(part(bx(0.006, 0.006, 0.14), STEEL, Math.cos(a) * 0.0195, 0.068 + Math.sin(a) * 0.0195, -0.212)); metal.push(ball(0.0055, BRASS, Math.cos(a) * 0.035, Math.sin(a) * 0.035, -0.0715)); }
      guard(metal, -0.034);
      return { metal, matte: [pistolGrip(BONE), part(bx(0.03, 0.05, 0.1), WOOD, 0, 0.055, 0.115), part(bx(0.034, 0.085, 0.024), WOOD2, 0, 0.042, 0.172)] };
    },
    rifle() {   // a long hunting rifle: octagon barrel, brass sight tube, a stock carved from one plank
      const metal = [part(cyl(0.0145, 0.0185, 0.56, 8), DARK, 0, 0.068, -0.44, PI / 2, PI / 8), barrel(0.0205, 0.0205, 0.03, STEEL, -0.71), barrel(0.009, 0.009, 0.002, 0x08080a, -0.7262), part(bx(0.04, 0.05, 0.17), STEEL, 0, 0.066, -0.085), part(cyl(0.007, 0.007, 0.06, 6), STEEL, 0.045, 0.078, -0.03, 0, 0, PI / 2 + 0.35), ball(0.012, BRASS, 0.073, 0.067, -0.03),
        barrel(0.0155, 0.0155, 0.21, BRASS, -0.13, 0, 0.125), barrel(0.021, 0.0165, 0.035, DARK, -0.248, 0, 0.125), barrel(0.0165, 0.019, 0.028, DARK, -0.016, 0, 0.125), barrel(0.0165, 0.0165, 0.002, 0x7ab0c0, -0.2662, 0, 0.125), part(bx(0.006, 0.018, 0.006), BRASS, 0, 0.09, -0.7)];
      for (const z of [-0.18, -0.07]) metal.push(part(bx(0.012, 0.026, 0.016), DARK, 0, 0.102, z));
      guard(metal, -0.034);
      const matte = [part(bx(0.044, 0.036, 0.4), WOOD, 0, 0.043, -0.24), part(bx(0.03, 0.012, 0.3), WOOD2, 0, 0.02, -0.22), pistolGrip(WOOD),
        part(extruded([[-0.02, 0.075], [0.09, 0.06], [0.235, 0.062], [0.24, -0.045], [0.215, -0.05], [0.1, 0.012], [-0.02, 0.022]], 0.03, 0.006), WOOD, 0, 0, 0, 0, -PI / 2, 0), part(bx(0.044, 0.118, 0.014), BONE, 0, 0.008, 0.249)];
      for (const z of [-0.35, -0.375, -0.4]) matte.push(part(new THREE.TorusGeometry(0.028, 0.005, 4, 9), LEATHER, 0, 0.055, z, 0, 0, 0));
      return { metal, matte };
    },
    crossbow() {   // two ribs for a bow, a cord drawn back, a bolt lying ready
      const metal = [part(bx(0.022, 0.012, 0.3), STEEL, 0, 0.055, -0.16), part(bx(0.05, 0.03, 0.03), DARK, 0, 0.05, -0.335), part(cyl(0.012, 0.012, 0.045, 8), BRASS, 0, 0.066, -0.03, 0, 0, PI / 2), part(new THREE.TorusGeometry(0.026, 0.005, 5, 12), DARK, 0, 0.045, -0.375, PI / 2)];
      guard(metal, -0.034);
      const matte = [part(bx(0.042, 0.036, 0.38), WOOD, 0, 0.034, -0.155), pistolGrip(WOOD2), part(bx(0.034, 0.05, 0.1), WOOD, 0, 0.04, 0.08), part(bx(0.038, 0.075, 0.02), WOOD2, 0, 0.032, 0.135)];
      for (const s of [-1, 1]) {
        const tip = [s * 0.235, 0.06, -0.255], path = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.012, 0.052, -0.345), new THREE.Vector3(s * 0.15, 0.056, -0.36), new THREE.Vector3(...tip));
        const g = new THREE.TubeGeometry(path, 7, 0.0135, 7, false), p = g.attributes.position, m = new THREE.Vector3(), v = new THREE.Vector3();
        for (let i = 0; i <= 7; i++) { path.getPointAt(i / 7, m); for (let j = 0; j <= 7; j++) { const k = i * 8 + j; v.fromBufferAttribute(p, k).sub(m).multiplyScalar(1.15 - 0.65 * i / 7).add(m); p.setXYZ(k, v.x, v.y, v.z); } }
        g.computeVertexNormals();
        matte.push(part(g, BONE), ball(0.011, BONE, ...tip));
        const a = new THREE.Vector3(...tip), b = new THREE.Vector3(0, 0.066, -0.04), c = part(cyl(0.0022, 0.0022, a.distanceTo(b), 4), 0xd8c8a0), q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
        c.applyMatrix4(new THREE.Matrix4().compose(a.add(b).multiplyScalar(0.5), q, new THREE.Vector3(1, 1, 1))); matte.push(c);
      }
      for (let i = 0; i < 4; i++) matte.push(part(new THREE.TorusGeometry(0.031, 0.005, 4, 9).scale(1, 0.8, 1), RED, 0, 0.044, -0.32 + i * 0.011));
      matte.push(barrel(0.006, 0.006, 0.28, WOOD2, -0.19, 0, 0.069, 6)); metal.push(part(new THREE.ConeGeometry(0.012, 0.045, 4), EDGE, 0, 0.069, -0.352, -PI / 2));
      return { metal, matte };
    },
    bolt() {   // what the crossbow shoots: a barbed head and three red feathers
      const metal = [part(new THREE.ConeGeometry(0.014, 0.055, 4), EDGE, 0, 0.0, 0), part(new THREE.ConeGeometry(0.017, 0.026, 4), STEEL, 0, -0.026, 0)], matte = [part(cyl(0.0062, 0.0062, 0.27, 6), WOOD2, 0, -0.16, 0)];
      metal[0].translate(0, -0.0275 + 0.0, 0);
      for (let i = 0; i < 3; i++) matte.push(part(extruded([[0.004, -0.29], [0.026, -0.3], [0.026, -0.25], [0.004, -0.215]], 0.002, 0), RED, 0, 0, 0, 0, i * 2.094, 0));
      return { metal, matte };
    },
    flamer() {   // two fuel bottles under a scorched pipe, a skull at its end with the fire coming out of its mouth
      const metal = [barrel(0.015, 0.015, 0.34, DARK, -0.22), barrel(0.028, 0.022, 0.05, BRASS, -0.4), barrel(0.021, 0.021, 0.002, 0x120604, -0.4262), part(bx(0.046, 0.056, 0.14), DARK, 0, 0.062, -0.01), part(cyl(0.004, 0.004, 0.07, 6), BRASS, 0, 0.041, -0.385, PI / 2), part(cyl(0.017, 0.017, 0.014, 10), BRASS, 0.03, 0.075, -0.01, 0, 0, PI / 2), part(cyl(0.013, 0.013, 0.016, 10), 0xe8dcc0, 0.031, 0.075, -0.01, 0, 0, PI / 2)];
      for (const s of [-1, 1]) metal.push(part(cyl(0.0325, 0.0325, 0.15, 12), s > 0 ? 0xa03018 : OLIVE, s * 0.034, 0.012, -0.17, PI / 2), ball(0.0325, s > 0 ? 0xa03018 : OLIVE, s * 0.034, 0.012, -0.245, 1, 1, 0.6), ball(0.0325, s > 0 ? 0xa03018 : OLIVE, s * 0.034, 0.012, -0.095, 1, 1, 0.6), part(new THREE.TorusGeometry(0.0335, 0.004, 5, 12), BRASS, s * 0.034, 0.012, -0.2), part(new THREE.TorusGeometry(0.0335, 0.004, 5, 12), BRASS, s * 0.034, 0.012, -0.14), part(new THREE.TorusGeometry(0.03, 0.005, 5, 9, PI), DARK, s * 0.02, 0.045, -0.265, 0, PI / 2, 0));
      guard(metal, -0.034);
      const matte = [pistolGrip(0x3a2420), part(bx(0.036, 0.05, 0.05), WOOD2, 0, 0.055, 0.08)];
      skull(matte, 0.72, 0, 0.112, -0.345);
      for (const z of [-0.3, -0.12]) matte.push(part(new THREE.TorusGeometry(0.02, 0.005, 4, 9), LEATHER, 0, 0.068, z));
      return { metal, matte };
    },
    rocket() {   // a fat tube with a jaw of teeth painted round its mouth, a missile's nose looking out
      const metal = [barrel(0.05, 0.05, 0.6, OLIVE, -0.08, 0, 0.1, 14), barrel(0.058, 0.052, 0.05, DARK, -0.4, 0, 0.1, 14), barrel(0.052, 0.066, 0.07, DARK, 0.25, 0, 0.1, 14), barrel(0.045, 0.045, 0.002, 0x08080a, -0.4262, 0, 0.1, 14), barrel(0.05, 0.05, 0.002, 0x08080a, 0.2862, 0, 0.1, 14), part(new THREE.ConeGeometry(0.036, 0.075, 10), RED, 0, 0.1, -0.455, -PI / 2), ball(0.01, BRASS, 0, 0.1, -0.488),
        part(bx(0.012, 0.05, 0.012), DARK, -0.058, 0.14, -0.2), part(new THREE.TorusGeometry(0.018, 0.0035, 5, 12), BRASS, -0.058, 0.176, -0.2)];
      for (const z of [-0.28, 0.12]) metal.push(barrel(0.0535, 0.0535, 0.018, BRASS, z, 0, 0.1, 14));
      guard(metal, -0.034);
      const matte = [pistolGrip(WOOD), part(bx(0.034, 0.05, 0.034), WOOD2, 0, 0.026, -0.19), part(bx(0.05, 0.018, 0.14), WOOD, 0, 0.044, -0.0)];
      for (let i = 0; i < 12; i++) { const a = i / 12 * PI * 2; const g = part(new THREE.ConeGeometry(0.0105, 0.042, 4), BONE, 0, 0, 0, PI / 2); g.translate(Math.cos(a) * 0.052, 0.1 + Math.sin(a) * 0.052, -0.352); matte.push(g); }
      for (const s of [-1, 1]) matte.push(part(new THREE.CircleGeometry(0.017, 10), 0xe8dcc0, s * 0.0478, 0.117, -0.225, 0, s * PI / 2), part(new THREE.CircleGeometry(0.007, 8), 0x1a0c0c, s * 0.0488, 0.115, -0.229, 0, s * PI / 2));
      for (const z of [-0.02, 0.0, 0.02]) matte.push(part(new THREE.TorusGeometry(0.0525, 0.005, 4, 14), LEATHER, 0, 0.1, z));
      return { metal, matte };
    },
    missile() {
      const metal = [part(new THREE.ConeGeometry(0.036, 0.08, 10), RED, 0, -0.04, 0), part(cyl(0.034, 0.034, 0.17, 10), OLIVE, 0, -0.16, 0), part(cyl(0.036, 0.036, 0.014, 10), BRASS, 0, -0.1, 0), part(cyl(0.02, 0.03, 0.03, 10), DARK, 0, -0.258, 0)], matte = [];
      for (let i = 0; i < 4; i++) matte.push(part(extruded([[0.03, -0.25], [0.07, -0.27], [0.07, -0.22], [0.03, -0.165]], 0.004, 0), BONE, 0, 0, 0, 0, i * PI / 2, 0));
      return { metal, matte };
    },
    grenade() {   // an iron pineapple with an angry face scratched into it, a brass lever and a ring
      const g = new THREE.SphereGeometry(0.041, 16, 12), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i), a = Math.atan2(z, x), groove = 1 - 0.075 * Math.max(0, Math.cos(a * 8)) ** 6 - 0.075 * Math.max(0, Math.cos(y * 230)) ** 6; p.setXYZ(i, x * groove, y * 1.22, z * groove); }
      g.computeVertexNormals();
      const metal = [part(g, OLIVE), part(cyl(0.015, 0.018, 0.03, 8), DARK, 0, 0.058, 0), part(cyl(0.017, 0.017, 0.01, 8), BRASS, 0, 0.075, 0), part(bx(0.014, 0.006, 0.03), BRASS, 0, 0.081, 0.016), part(bx(0.014, 0.075, 0.005), BRASS, 0, 0.046, 0.044, 0.18), part(new THREE.TorusGeometry(0.0145, 0.0026, 5, 12), STEEL, 0.03, 0.068, 0)];
      const matte = [], ink = 0xe8dcc0, on = (geo, u, y) => part(geo, ink, Math.sin(u) * 0.0415, y, Math.cos(u) * 0.0415, 0, u, 0);
      for (const s of [-1, 1]) matte.push(on(bx(0.013, 0.005, 0.003).rotateZ(s * 0.5), PI / 2 + s * 0.28, 0.012));
      for (let i = -2; i <= 2; i++) matte.push(on(bx(0.0028, 0.013, 0.003).rotateZ(i % 2 ? 0.5 : -0.5), PI / 2 + i * 0.15, -0.014));
      return { metal, matte };
    },
  };
}
