// Simple 3D props built from basic shapes, so the game needs no model files.
// Each maker takes the item's colour (and an optional second colour) and returns a Group.
import * as THREE from 'three';

const mat = (c, metal = 0.2, rough = 0.6, glow = 0) => new THREE.MeshStandardMaterial({
  color: c, metalness: metal, roughness: rough, emissive: new THREE.Color(c).multiplyScalar(glow) });
const metal = (c) => mat(c, 0.85, 0.3, 0.12);
const mesh = (g, m, x = 0, y = 0, z = 0) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); return o; };
const group = (...kids) => { const g = new THREE.Group(); kids.forEach((k) => g.add(k)); return g; };
const DARK = 0x222222, LIGHT = 0xfaf6ea;

export const MODELS = {
  watch: (c) => { const g = group(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.02, 40), metal(c)),
      mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.022, 40), mat(LIGHT)),
      mesh(new THREE.BoxGeometry(0.006, 0.004, 0.045), mat(DARK), 0, 0.013, -0.018),
      mesh(new THREE.BoxGeometry(0.032, 0.004, 0.006), mat(DARK), 0.014, 0.013, 0));
    const r = mesh(new THREE.TorusGeometry(0.018, 0.005, 12, 24), metal(c), 0, 0, -0.088); r.rotation.x = Math.PI / 2; g.add(r);
    g.scale.setScalar(1.5); return g; },
  compass: (c, c2 = 0xb3261e) => { const g = MODELS.watch(c); g.add(mesh(new THREE.ConeGeometry(0.008, 0.05, 8).rotateX(Math.PI / 2), mat(c2), 0, 0.015, -0.012)); return g; },
  key: (c) => { const bow = mesh(new THREE.TorusGeometry(0.028, 0.008, 12, 32), metal(c), -0.07); bow.rotation.x = Math.PI / 2;
    const shaft = mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.11, 16), metal(c), 0.012); shaft.rotation.z = Math.PI / 2;
    const g = group(bow, shaft, mesh(new THREE.BoxGeometry(0.008, 0.008, 0.03), metal(c), 0.05, 0, 0.015), mesh(new THREE.BoxGeometry(0.008, 0.008, 0.022), metal(c), 0.035, 0, 0.011));
    g.scale.setScalar(1.6); return g; },
  ankh: (c) => { const loop = mesh(new THREE.TorusGeometry(0.03, 0.009, 12, 32), metal(c), 0, 0.09); loop.scale.y = 1.3;
    return group(loop, mesh(new THREE.BoxGeometry(0.018, 0.1, 0.018), metal(c), 0, 0.02), mesh(new THREE.BoxGeometry(0.1, 0.018, 0.018), metal(c), 0, 0.05)); },
  chest: (c, c2 = 0xc79a3a) => group(mesh(new THREE.BoxGeometry(0.36, 0.2, 0.24), mat(c), 0, 0.1),
      mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.36, 24, 1, false, 0, Math.PI).rotateZ(Math.PI / 2), mat(c), 0, 0.2),
      mesh(new THREE.BoxGeometry(0.37, 0.03, 0.25), metal(c2), 0, 0.2), mesh(new THREE.BoxGeometry(0.05, 0.06, 0.02), metal(c2), 0, 0.19, 0.125)),
  box: (c, c2 = 0xc79a3a) => group(mesh(new THREE.BoxGeometry(0.3, 0.22, 0.3), mat(c), 0, 0.11),
      mesh(new THREE.BoxGeometry(0.32, 0.03, 0.32), metal(c2), 0, 0.235), mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24), metal(c2), 0, 0.26)),
  book: (c, c2 = 0xc79a3a) => group(mesh(new THREE.BoxGeometry(0.2, 0.05, 0.26), mat(c)), mesh(new THREE.BoxGeometry(0.19, 0.042, 0.25), mat(LIGHT), 0.006),
      mesh(new THREE.BoxGeometry(0.06, 0.052, 0.06), metal(c2), 0, 0, 0)),
  scroll: (c) => { const r = mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.22, 20), mat(c)); r.rotation.z = Math.PI / 2; return group(r); },
  gear: (c) => { const g = group(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.02, 24), metal(c)));
    for (let i = 0; i < 10; i++) { const t = mesh(new THREE.BoxGeometry(0.02, 0.02, 0.022), metal(c)); const a = i * Math.PI / 5; t.position.set(Math.cos(a) * 0.058, 0, Math.sin(a) * 0.058); t.rotation.y = -a; g.add(t); }
    g.add(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.024, 16), mat(DARK))); g.scale.setScalar(1.4); return g; },
  orb: (c) => group(mesh(new THREE.SphereGeometry(0.07, 32, 16), mat(c, 0.1, 0.15, 0.6), 0, 0.07), mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.03, 24), metal(0x444444), 0, 0.01)),
  gem: (c) => group(mesh(new THREE.OctahedronGeometry(0.055), mat(c, 0.3, 0.1, 0.35), 0, 0.055)),
  stone: (c, c2 = 0x3fbf8f) => { const s = mesh(new THREE.SphereGeometry(0.06, 20, 12), mat(c, 0, 0.9), 0, 0.03); s.scale.y = 0.5;
    return group(s, mesh(new THREE.BoxGeometry(0.05, 0.004, 0.012), mat(c2, 0, 0.5, 0.8), 0, 0.062)); },
  coin: (c) => group(mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.01, 32), metal(c), 0, 0.005), mesh(new THREE.TorusGeometry(0.038, 0.003, 8, 32).rotateX(Math.PI / 2), metal(c), 0, 0.011)),
  bottle: (c, c2 = 0xf6ecd9) => { const b = group(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 24), mat(c, 0.1, 0.1), 0, 0, 0),
      mesh(new THREE.CylinderGeometry(0.018, 0.04, 0.06, 16), mat(c, 0.1, 0.1), 0, 0.11), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 12), mat(0x8a5a2b), 0, 0.15),
      mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.1, 12).rotateZ(Math.PI / 2), mat(c2), 0, 0, 0));
    b.rotation.z = Math.PI / 2; b.position.y = 0.05; return group(b); },
  lens: (c) => { const rim = mesh(new THREE.TorusGeometry(0.05, 0.008, 12, 32).rotateX(Math.PI / 2), metal(c));
    const glass = mesh(new THREE.CylinderGeometry(0.046, 0.046, 0.004, 32), new THREE.MeshStandardMaterial({ color: 0xbfe6ff, transparent: true, opacity: 0.5 }));
    const h = mesh(new THREE.CylinderGeometry(0.009, 0.009, 0.09, 12).rotateZ(Math.PI / 2), mat(0x5a3a1a), 0.1); return group(rim, glass, h); },
  tube: (c, c2 = 0xc79a3a) => { const t = mesh(new THREE.CylinderGeometry(0.025, 0.03, 0.2, 20).rotateZ(Math.PI / 2), mat(c, 0.6, 0.4));
    return group(t, mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.02, 20).rotateZ(Math.PI / 2), metal(c2), 0.1), mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.02, 20).rotateZ(Math.PI / 2), metal(c2), -0.1)); },
  battery: (c, c2 = 0xdddddd) => group(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.09, 20), mat(c, 0.3, 0.4, 0.2), 0, 0.045), mesh(new THREE.CylinderGeometry(0.01, 0.01, 0.015, 12), metal(c2), 0, 0.097)),
  card: (c, c2 = 0xffffff) => group(mesh(new THREE.BoxGeometry(0.086, 0.004, 0.054), mat(c, 0.2, 0.4, 0.2), 0, 0.002), mesh(new THREE.BoxGeometry(0.02, 0.005, 0.016), metal(c2), -0.025, 0.003, 0)),
  lamp: (c, c2 = 0xffb347) => { const body = mesh(new THREE.SphereGeometry(0.06, 20, 12), metal(c), 0, 0.03); body.scale.y = 0.55;
    const spout = mesh(new THREE.ConeGeometry(0.02, 0.08, 12).rotateZ(-Math.PI / 2), metal(c), 0.08, 0.04);
    return group(body, spout, mesh(new THREE.SphereGeometry(0.016, 12, 8), mat(c2, 0, 0.3, 1), 0.12, 0.05)); },
  wheel: (c) => { const g = group(mesh(new THREE.TorusGeometry(0.09, 0.012, 12, 40).rotateX(Math.PI / 2), metal(c)), mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.03, 16), metal(c)));
    for (let i = 0; i < 4; i++) { const s = mesh(new THREE.BoxGeometry(0.18, 0.008, 0.012), metal(c)); s.rotation.y = i * Math.PI / 4; g.add(s); } g.position.y = 0.02; return group(g); },
  pendulum: (c) => group(mesh(new THREE.CylinderGeometry(0.004, 0.004, 0.22, 8).rotateZ(Math.PI / 2), metal(c), 0, 0.02), mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.012, 32).rotateZ(Math.PI / 2), metal(c), 0.12, 0.02)),
  scarab: (c, c2 = 0x1f7a5a) => { const b = mesh(new THREE.SphereGeometry(0.06, 24, 12), mat(c2, 0.5, 0.25, 0.15), 0, 0.03); b.scale.set(1, 0.5, 1.35);
    return group(b, mesh(new THREE.SphereGeometry(0.025, 16, 8), metal(c), 0, 0.03, 0.08), mesh(new THREE.BoxGeometry(0.004, 0.032, 0.15), metal(c), 0, 0.045)); },
  cauldron: (c, c2 = 0x3fbf8f) => { const pot = mesh(new THREE.SphereGeometry(0.15, 24, 16, 0, Math.PI * 2, Math.PI * 0.3, Math.PI * 0.7), mat(c, 0.6, 0.5), 0, 0.15);
    pot.material.side = THREE.DoubleSide;
    return group(pot, mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.01, 32), mat(c2, 0, 0.3, 0.9), 0, 0.22), mesh(new THREE.TorusGeometry(0.125, 0.012, 10, 32).rotateX(Math.PI / 2), metal(c), 0, 0.235)); },
  // Wall props stand upright, facing out of the wall.
  panel: (c, c2 = 0xc79a3a) => { const g = group(mesh(new THREE.BoxGeometry(0.4, 0.3, 0.02), mat(c)), mesh(new THREE.BoxGeometry(0.42, 0.32, 0.012), metal(c2), 0, 0, -0.006));
    for (let i = 0; i < 6; i++) g.add(mesh(new THREE.CircleGeometry(0.018, 16), mat(c2, 0.4, 0.4, 0.5), -0.15 + i * 0.06, 0.07 * Math.sin(i * 1.7), 0.012));
    return g; },
  wallclock: (c, c2 = 0x8a5a2b) => { const body = mesh(new THREE.BoxGeometry(0.22, 0.3, 0.1), mat(c2), 0, 0, 0.05);
    const face = mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.01, 32).rotateX(Math.PI / 2), mat(LIGHT), 0, 0.04, 0.105);
    const roof = mesh(new THREE.ConeGeometry(0.17, 0.1, 4).rotateY(Math.PI / 4), mat(c2), 0, 0.2, 0.05); roof.scale.z = 0.45;
    return group(body, face, roof, mesh(new THREE.BoxGeometry(0.03, 0.03, 0.01), metal(c), 0, -0.07, 0.105)); },
};

export function makeProp(spec) {
  const make = MODELS[spec.model] || MODELS.box;
  const g = make(spec.color ?? 0xc79a3a, spec.color2);
  const hb = new THREE.Mesh(new THREE.SphereGeometry(spec.hit || 0.16, 12, 8), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
  hb.position.y = 0.05; g.add(hb);
  g.userData.hb = hb;
  return g;
}
