// A map is made while you are still standing on another one. In one go that stops the headset's picture for a second or
// more, so it is made in pieces with a few frames between them (Shady, Dec 23: "smooth play").
// (not after every small piece: 8 ms of work at a time, or half as long as the last wait took where frames are slow)
let since = 0, waited = 0;
async function breath() {
  const t = performance.now();
  if (t - since < Math.max(8, waited / 2)) return;
  await new Promise((go) => setTimeout(go, 12));
  since = performance.now(); waited = since - t;
}
let open = null;   // while build() makes something: the slow pieces it leaves for after

// a slow piece of work, written as a generator that stops (yield) wherever a frame may come in between. Inside build()
// it is done in the pieces after; anywhere else at once
export function piece(work) {
  if (open) open.push(work); else while (!work.next().done);
}
// make() is run, then the pieces it left, one by one; gives what make() gave when all of it is done
export async function build(make) {
  const left = open = [];
  let out;
  try { out = make(); } finally { open = null; }
  await breath();
  for (const work of left) while (!work.next().done) await breath();
  await breath();
  return out;
}
// one after the other, a frame or more between (textures: each is made on first use)
export async function oneByOne(jobs) { for (const job of jobs) { job(); await breath(); } }
// the pictures of everything under these groups put on the graphics chip, one at a time, before you see them
export async function sendTextures(renderer, ...groups) {
  const all = new Set();
  for (const g of groups) g.traverse((o) => {
    for (const m of o.material ? [o.material].flat() : []) for (const t of Object.values(m)) if (t?.isTexture && t.image && !t.isRenderTargetTexture && !t.isVideoTexture && t.image.complete !== false) all.add(t);
  });
  for (const t of all) if (renderer.properties.get(t).__version !== t.version) { renderer.initTexture(t); await breath(); }
}
