// What the monster modes show on your headset: a message in front of your eyes (say) and a red flash (redOut).
// createHud(G) makes one set per mode; its game steps the banner and hides both when you leave.
import * as THREE from 'three';

export function createHud(G) {
  // ---------- a message in front of your eyes ----------
  const bannerCanvas = document.createElement('canvas');
  bannerCanvas.width = 1024; bannerCanvas.height = 192;
  const bannerTex = new THREE.CanvasTexture(bannerCanvas);
  bannerTex.colorSpace = THREE.SRGBColorSpace;
  const banner = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.169), new THREE.MeshBasicMaterial({ map: bannerTex, transparent: true, depthTest: false, depthWrite: false }));
  banner.position.set(0, -0.08, -1.1);
  banner.renderOrder = 999;
  banner.visible = false;
  G.camera.add(banner);
  let bannerT = 0;
  function say(text, sub = '', secs = 3.5, color = '#ff4a30') {
    const c = bannerCanvas.getContext('2d');
    c.clearRect(0, 0, 1024, 192);
    c.fillStyle = 'rgba(8,4,4,0.72)'; c.beginPath(); c.roundRect(8, 8, 1008, 176, 40); c.fill();
    c.textAlign = 'center'; c.fillStyle = color; c.font = 'bold 64px monospace';
    c.fillText(text, 512, sub ? 92 : 118);
    if (sub) { c.fillStyle = '#e8d8c8'; c.font = 'bold 36px monospace'; c.fillText(sub, 512, 150); }
    bannerTex.needsUpdate = true;
    banner.visible = true;
    banner.material.opacity = 1;
    bannerT = secs;
  }
  // a red flash when you are torn apart
  const redOut = new THREE.Mesh(new THREE.SphereGeometry(0.25, 12, 8), new THREE.MeshBasicMaterial({ color: 0x8a0000, transparent: true, opacity: 0, side: THREE.BackSide, depthTest: false, depthWrite: false }));
  redOut.renderOrder = 998;
  redOut.visible = false;
  G.camera.add(redOut);
  function step(dt) {   // the banner fades out over its last second
    if (bannerT > 0) { bannerT -= dt; if (bannerT < 1) banner.material.opacity = Math.max(0, bannerT); if (bannerT <= 0) banner.visible = false; }
  }
  function hide() { banner.visible = false; bannerT = 0; redOut.visible = false; }
  return { say, step, hide, redOut };
}
