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

// a round dial that fills up again after something with a cooldown was used, for the back of a wrist (0.14 m, faces +z):
// draw(k): k 0..1 ready, the seconds left in the middle; icon(ctx, 128 px) is drawn there once it is ready
export function createRing(seconds, icon = null) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.14, 0.14), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
  function draw(k) {
    const x = canvas.getContext('2d');
    x.clearRect(0, 0, 128, 128);
    x.fillStyle = 'rgba(10,14,12,0.55)'; x.beginPath(); x.arc(64, 64, 60, 0, Math.PI * 2); x.fill();
    x.lineWidth = 9; x.strokeStyle = 'rgba(255,255,255,0.15)'; x.beginPath(); x.arc(64, 64, 52, 0, Math.PI * 2); x.stroke();
    x.strokeStyle = k >= 1 ? '#5cff9a' : '#ffb040'; x.beginPath(); x.arc(64, 64, 52, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * k); x.stroke();
    if (k < 1) { x.fillStyle = '#ffd9a0'; x.font = 'bold 34px monospace'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(Math.ceil(seconds * (1 - k))), 64, 66); }
    else icon?.(x);
    tex.needsUpdate = true;
  }
  draw(1);
  return { mesh, draw };
}
