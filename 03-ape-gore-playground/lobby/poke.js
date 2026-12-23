// The low consoles in the stores: a sloped iron deck with a big round button that you poke with a palm or a
// fingertip (or click on the desktop page).
import * as THREE from 'three';

const btnGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.05, 24), rimGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.03, 24);
// the deck on a console whose top is at y; ry: which way it slopes down (0: south)
export function makeDeck(group, MAT, x, y, z, ry = 0) {
  const deck = new THREE.Group(); deck.position.set(x, y + 0.02, z); deck.rotation.set(0.3, ry, 0, 'YXZ'); group.add(deck);
  const top = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.36), MAT.iron); top.position.y = -0.02; deck.add(top);
  const rim = new THREE.Mesh(rimGeo, MAT.iron); rim.position.y = 0.015; deck.add(rim);
  const btnMat = new THREE.MeshBasicMaterial({ color: 0x555555 });
  const btn = new THREE.Mesh(btnGeo, btnMat); btn.position.y = 0.035; deck.add(btn);
  return { deck, btn, btnMat, down: 0, cool: 0 };
}
// stands: [{ ...makeDeck(), show (what it sells, clickable too) or null }]; press(stand, hand) when one is poked
export function createPokes(G, stands, press) {
  const inside = new Map(), _l = new THREE.Vector3();
  function step(dt) {
    for (const st of stands) {
      st.cool -= dt; st.down = Math.max(0, st.down - dt);
      st.btn.position.y = 0.035 - (st.down > 0 ? 0.022 : 0);
    }
    if (!G.renderer.xr.isPresenting) return;
    for (const h of G.hands) {
      if (!h.source) continue;
      let hit = null;
      for (const st of stands) {   // the palm, or the tip of the finger you see
        st.deck.worldToLocal(_l.copy(h.pos));
        if (_l.y > -0.03 && _l.y < 0.1 && Math.hypot(_l.x, _l.z) < 0.15) hit = st;
        else if (G.indexTip(h, _l) && st.deck.worldToLocal(_l) && _l.y > -0.03 && _l.y < 0.055 && Math.hypot(_l.x, _l.z) < 0.12) hit = st;
      }
      const was = inside.get(h);
      inside.set(h, hit);
      if (hit && hit !== was) press(hit, h);   // a poke counts when the hand comes onto it
    }
  }
  // desktop page: click a button (or the piece)
  function click(ray) {
    const hit = ray.intersectObjects(stands.flatMap((s) => [s.btn, ...(s.show ? [s.show] : [])]), true)[0];
    if (!hit) return false;
    const st = stands.find((s) => { let o = hit.object; while (o) { if (o === s.btn || o === s.show) return true; o = o.parent; } return false; });
    if (st) { st.cool = 0; press(st, null); }
    return !!st;
  }
  return { step, click };
}
