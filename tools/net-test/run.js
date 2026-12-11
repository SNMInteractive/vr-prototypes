// Headless test of 03-ape-gore-playground/net/ with three browser clients and a mock Photon server in Node
// (Photon's servers are not reachable from the cloud sessions). Checks: public room, shared coats, tears,
// carried and dropped parts, the other player's ape, late joiner catch-up, WebRTC voice, the terminal's
// room codes, shared reset. Screenshots go to OUT.
// Run: npm pack three@0.170.0 && tar xzf three-0.170.0.tgz   (in some folder, then)
//      THREE_DIR=<that folder>/package node tools/net-test/run.js
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../03-ape-gore-playground');
const THREE_DIR = process.env.THREE_DIR || '/tmp/nettest/package';
const OUT = process.env.OUT || '/tmp/nettest';
const ORIGIN = 'https://ape.test';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary' };

const MOCK = `
(() => {
  const State = { Error: -1, Uninitialized: 0, ConnectingToNameServer: 1, ConnectedToNameServer: 2, ConnectingToMasterserver: 3, ConnectedToMaster: 4, JoinedLobby: 5, ConnectingToGameserver: 6, ConnectedToGameserver: 7, Joined: 8, Disconnected: 10 };
  class LBC {
    constructor() { this.st = 0; this.nr = -1; this.actors = []; this.room = null; window.__mockClient = this; }
    setLogLevel() {}
    _set(s) { this.st = s; this.onStateChange(s); }
    connectToRegionMaster() { setTimeout(() => this._set(State.JoinedLobby), 20); return true; }
    joinRoom(name, o, c) { this._set(State.ConnectingToGameserver); window.__mockSend(JSON.stringify({ op: 'join', name, max: c?.maxPlayers })); return true; }
    leaveRoom() { window.__mockSend(JSON.stringify({ op: 'leave' })); this.room = null; this.actors = []; this._set(State.JoinedLobby); }
    raiseEvent(code, data, opts) { window.__mockSend(JSON.stringify({ op: 'event', code, data, targets: opts?.targetActors })); }
    myActor() { return { actorNr: this.nr }; }
    myRoomActorsArray() { return this.actors.map((n) => ({ actorNr: n })); }
    myRoomActorCount() { return this.actors.length; }
    myRoomMasterActorNr() { return Math.min(...this.actors); }
    isJoinedToRoom() { return this.st === State.Joined; }
    isInLobby() { return this.st === State.JoinedLobby; }
    state() { return this.st; }
    disconnect() {}
    onStateChange() {} onError() {} onOperationResponse() {} onActorJoin() {} onActorLeave() {} onEvent() {}
  }
  LBC.State = State;
  window.Photon = { ConnectionProtocol: { Wss: 1 }, LogLevel: { WARN: 2 }, LoadBalancing: { LoadBalancingClient: LBC, Constants: { OperationCode: { JoinGame: 226 }, ErrorCode: { GameFull: 32765 } } } };
  window.__mockDeliver = (m) => {
    const c = window.__mockClient;
    if (m.type === 'joined') { c.nr = m.nr; c.actors = m.actors; c.room = m.name; c._set(State.Joined); }
    else if (m.type === 'full') c.onOperationResponse(32765, 'Game full', 226);
    else if (m.type === 'actorJoin') { c.actors.push(m.nr); c.onActorJoin({ actorNr: m.nr }); }
    else if (m.type === 'actorLeave') { c.actors = c.actors.filter((n) => n !== m.nr); c.onActorLeave({ actorNr: m.nr }); }
    else if (m.type === 'event') c.onEvent(m.code, m.data, m.from);
  };
})();`;

const rooms = new Map();   // name -> { next, members: Map nr -> page }
const where = new Map();   // page -> { name, nr }
async function deliver(page, m) { try { await page.evaluate((x) => window.__mockDeliver(x), m); } catch (e) { /* closed */ } }
function leave(page) {
  const w = where.get(page);
  if (!w) return;
  const r = rooms.get(w.name);
  r.members.delete(w.nr);
  where.delete(page);
  for (const p of r.members.values()) deliver(p, { type: 'actorLeave', nr: w.nr });
}
async function onSend(page, raw) {
  const m = JSON.parse(raw);
  if (m.op === 'join') {
    leave(page);
    if (!rooms.has(m.name)) rooms.set(m.name, { next: 1, members: new Map() });
    const r = rooms.get(m.name);
    if (r.members.size >= (m.max || 8)) { setTimeout(() => deliver(page, { type: 'full' }), 5); return; }
    const nr = r.next++;
    const others = [...r.members.keys()];
    r.members.set(nr, page);
    where.set(page, { name: m.name, nr });
    setTimeout(() => {
      deliver(page, { type: 'joined', nr, name: m.name, actors: [...others, nr] });
      for (const n of others) deliver(r.members.get(n), { type: 'actorJoin', nr });
    }, 10);
  } else if (m.op === 'leave') leave(page);
  else if (m.op === 'event') {
    const w = where.get(page);
    if (!w) return;
    const r = rooms.get(w.name);
    for (const [n, p] of r.members) {
      if (n === w.nr) continue;
      if (m.targets && !m.targets.includes(n)) continue;
      deliver(p, { type: 'event', code: m.code, data: m.data, from: w.nr });
    }
  }
}

async function openClient(browser, name, query = '') {
  const ctx = await browser.newContext({ viewport: { width: 900, height: 600 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['microphone'], { origin: ORIGIN });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${name}] ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => console.log(`[${name}] PAGEERROR ${e.message}`));
  await page.exposeFunction('__mockSend', (raw) => onSend(page, raw));
  await page.addInitScript(MOCK);
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    let file = null;
    if (url.hostname === 'cdn.jsdelivr.net') file = path.join(THREE_DIR, url.pathname.replace(/^\/npm\/three@0\.170\.0\//, ''));
    else if (url.hostname === 'ape.test') file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'nope' });
    route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await page.goto(`${ORIGIN}/${query}`);
  await page.waitForFunction(() => window.__net?.net?.joined, null, { timeout: 30000 });
  await page.waitForFunction(() => window.__net.remotes.kitReady.then(() => true), null, { timeout: 30000 });
  return page;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}`); if (!c) process.exitCode = 1; };
const jointState = (page) => page.evaluate(() => JSON.stringify(window.__proto.bodies.filter((b) => b.ape).map((b) => [b.ape.id, b.pieces.map((p) => p.name).sort().join(',')]).sort()));

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const A = await openClient(browser, 'A');
  const B = await openClient(browser, 'B');
  await sleep(500);
  const st = async (p) => p.evaluate(() => ({ room: window.__net.net.room, players: window.__net.net.players, nr: window.__net.net.myNr }));
  console.log('A', await st(A), 'B', await st(B));
  ok((await st(A)).players === 2 && (await st(B)).players === 2, 'both in the public room');
  ok(await A.evaluate(() => window.__proto.bodies[0].ape.look) !== undefined, 'dummies are apes');
  ok(await A.evaluate(() => window.__net.G.NET.lookSeed) === await B.evaluate(() => window.__net.G.NET.lookSeed), 'B took A\'s coats (look seed)');

  // A tears dummy 1: arm off at the shoulder, then the torso in half
  await A.evaluate(() => {
    const P = window.__proto, b = P.bodies.find((x) => x.ape?.id === 1);
    const pick = (n) => b.pieces.find((p) => p.name === n);
    P.ripApe(b, null, null, pick('hand_L'), pick('torso_L'));
  });
  await A.evaluate(() => {
    const P = window.__proto, b = P.bodies.find((x) => x.ape?.id === 1 && x.pieces.some((p) => p.name === 'torso_L'));
    P.ripApe(b, null, null, b.pieces.find((p) => p.name === 'torso_L'), b.pieces.find((p) => p.name === 'torso_R'));
  });
  await sleep(300);
  const jA = await jointState(A), jB = await jointState(B);
  ok(jA === jB, 'B has the same tears as A');
  console.log('  parts of dummy 1:', JSON.parse(jA).filter((x) => x[0] === 1).map((x) => x[1]).join(' | '));

  // A carries a dummy by its chest: fake a held hand, lift it, then let go asleep. The dummy is a ragdoll,
  // so its arms and head swing below the hand while A carries it.
  // each link's position, and where it sits from the body's chest link
  const links = (p) => p.evaluate(() => { const R = window.__proto.bodies.find((x) => x.ape?.id === 2).rag; return R.links.map((L) => [...L.x.toArray(), ...L.x.clone().sub(R.root.x).toArray()]); });
  const restLinks = await links(B);
  await A.evaluate(() => {
    const P = window.__proto, h = P.hands[0];
    const b = P.bodies.find((x) => x.ape?.id === 2);
    b.obj.position.set(0.5, 1.2, 1.0);
    b.obj.updateMatrixWorld(true);
    b.pinned = true;   // attachHand reads the parts' poses from the moved body
    window.__net.G.scene.attach(h.grip);   // off the orbiting desktop rig, so the fake hand stays still
    h.grip.updateMatrixWorld();
    h.piece = b.pieces.find((p) => p.name === 'torso_L');
    h.pos.copy(b.obj.position);
    P.attachHand(b, h);   // the hand holds the chest right there
  });
  await sleep(1500);
  const bpos = await B.evaluate(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 2); return { held: !!b.netHeld, p: b.obj.position.toArray().map((v) => +v.toFixed(3)) }; });
  // the body's root follows its chest link, a few cm from where the test put the body
  const apos = await A.evaluate(() => window.__proto.bodies.find((x) => x.ape?.id === 2).obj.position.toArray().map((v) => +v.toFixed(3)));
  console.log('  B sees dummy 2', bpos, 'A has it at', apos);
  ok(bpos.held && Math.abs(apos[1] - 1.2) < 0.15 && Math.hypot(bpos.p[0] - apos[0], bpos.p[1] - apos[1], bpos.p[2] - apos[2]) < 0.05, 'B follows the part A carries');
  const la = await links(A), lb = await links(B);
  const dist = (u, v, o = 0) => Math.hypot(u[o] - v[o], u[o + 1] - v[o + 1], u[o + 2] - v[o + 2]);
  const linkDiff = Math.max(...la.map((x, i) => dist(x, lb[i])));
  const swung = Math.max(...lb.map((x, i) => dist(x, restLinks[i], 3)));
  console.log(`  ragdoll links: A vs B differ by ${linkDiff.toFixed(3)} m at most; B's arms moved up to ${swung.toFixed(2)} m from where they stood`);
  ok(linkDiff < 0.06 && swung > 0.05, 'B sees the carried dummy\'s arms and head hang the way A\'s do');
  await A.evaluate(() => {
    const P = window.__proto, h = P.hands[0], b = h.held;
    h.held = null; b.primary = null; b.heldLink = null;
    b.obj.position.set(0.5, 0.3, 1.0); b.obj.updateMatrixWorld(true);
    P.ragFromNodes(b);
    for (const L of b.rag.links) { L.v.set(0, 0, 0); L.w.set(0, 0, 0); }
    b.sleeping = true;
  });
  await sleep(400);
  const bpos2 = await B.evaluate(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 2); return { held: !!b.netHeld, sleeping: b.sleeping, p: b.obj.position.toArray().map((v) => +v.toFixed(3)) }; });
  console.log('  after release', bpos2);
  ok(!bpos2.held && bpos2.sleeping && Math.abs(bpos2.p[1] - 0.3) < 0.01, 'B puts it down where A dropped it');

  // A's ape: A sends its pose as if it were in VR (its desktop ape stands at spawn facing the mirror)
  await A.evaluate(() => { window.__netSendAlways = true; for (const h of window.__proto.hands) h.apeHand.curl.index = 0.8; });
  await sleep(1000);
  const rv = await B.evaluate(() => { const p = [...window.__net.remotes.players.values()][0]; return { visible: p.group.visible, built: !!p.ape, head: p.head.position.toArray().map((v) => +v.toFixed(3)) }; });
  console.log('  B sees A\'s ape', rv);
  ok(rv.visible && rv.built, 'remote ape built and visible');
  // every bone of B's copy sits where A's own ape has it (fingers included)
  const worlds = (p, remote) => p.evaluate((remote) => {
    const { G, remotes } = window.__net;
    let root;
    if (remote) root = [...remotes.players.values()][0].ape.rig;
    else { root = G.playerApe.chest; while (root.parent && root.parent.type === 'Bone') root = root.parent; root = root.parent; }
    root.updateMatrixWorld(true);
    const out = {};
    root.traverse((o) => { if (o.isBone) out[o.name] = o.matrixWorld.elements.map((v) => +v.toFixed(3)); });
    return out;
  }, remote);
  const wa = await worlds(A, false), wb = await worlds(B, true);
  let worst = 0, worstName = '';
  for (const n of Object.keys(wa)) { const d = Math.max(...wa[n].map((v, i) => Math.abs(v - (wb[n]?.[i] ?? 99)))); if (d > worst) { worst = d; worstName = n; } }
  console.log(`  ${Object.keys(wa).length} bones, largest difference ${worst} (${worstName})`);
  ok(worst < 0.02, 'remote ape bones match the sender\'s ape');
  // A talks loudly: B's copy of A's ape opens its jaw and sticks its tongue out
  await A.evaluate(() => { window.__net.G.voice.level = 1; });
  await sleep(800);
  const talk = await B.evaluate(() => { const A_ = [...window.__net.remotes.players.values()][0].ape; return { jaw: +A_.jaw.rotation.x.toFixed(2), tongueZ: +A_.mouth.tongue.position.z.toFixed(3), neck: !!A_.rig.getObjectByName('neck_foot') }; });
  console.log('  B sees A talk', talk);
  ok(talk.jaw < -0.4 && talk.tongueZ < -0.15 && talk.neck, 'remote ape opens its mouth and sticks its tongue out with A\'s voice');
  await B.evaluate(() => { let r = window.__net.G.playerApe.chest; while (r.parent && r.parent.parent) r = r.parent; r.visible = false; window.__net.G.apeHead.visible = false; });   // hide B's own ape for the picture
  // render B's view of A's ape from in front
  const shot = await B.evaluate(() => {
    const { G } = window.__net, THREE_ = G.camera.constructor;
    const cam = G.camera.clone();
    cam.position.set(1.3, 0.62, 2.0);   // in front of A's ape at spawn (it faces the mirror, +x)
    cam.lookAt(0, 0.45, 2.0);
    cam.updateMatrixWorld();
    cam.layers.enableAll();
    G.renderer.render(G.scene, cam);
    return G.renderer.domElement.toDataURL('image/png');
  });
  fs.writeFileSync(path.join(OUT, 'remote-ape.png'), Buffer.from(shot.split(',')[1], 'base64'));
  // the terminal from the spawn side
  const shot2 = await B.evaluate(() => {
    const { G } = window.__net;
    const cam = G.camera.clone();
    cam.position.set(-1.0, 0.7, 2.15);
    cam.lookAt(-1.75, 0.55, 2.15);
    cam.updateMatrixWorld();
    G.renderer.render(G.scene, cam);
    return G.renderer.domElement.toDataURL('image/png');
  });
  fs.writeFileSync(path.join(OUT, 'terminal.png'), Buffer.from(shot2.split(',')[1], 'base64'));

  // late joiner C: same tears, same coats, sees A's dropped part where it lies
  const C = await openClient(browser, 'C');
  await sleep(800);
  ok(await jointState(C) === jA, 'late joiner C caught up on the tears');
  const cpos = await C.evaluate(() => window.__proto.bodies.find((x) => x.ape?.id === 2).obj.position.toArray().map((v) => +v.toFixed(3)));
  ok(Math.abs(cpos[1] - 0.3) < 0.01 && Math.abs(cpos[0] - 0.5) < 0.01, 'C sees the dropped part where it lies');
  ok(await C.evaluate(() => window.__net.net.players) === 3, 'three apes in the room');

  // voice: B and C open a (fake) mic, A got one too; A called both on join
  for (const p of [A, B, C]) await p.evaluate(async () => { window.__net.G.voice.stream = await navigator.mediaDevices.getUserMedia({ audio: true }); window.__net.G.listener.context.resume(); });
  // the calls started before the mics: they pick the mic up without a new negotiation
  await sleep(2500);
  const linked = async (p) => p.evaluate(() => window.__net.voice.linked);
  console.log('  voice links A/B/C', await linked(A), await linked(B), await linked(C));
  ok(await linked(B) >= 1 && await linked(C) >= 1, 'voice connected');

  // terminal: A goes to room 42, B stays
  await A.evaluate(() => { const t = window.__net.terminal; t.press('4'); t.press('2'); t.press('JOIN'); });
  await sleep(500);
  console.log('A', await st(A), 'B', await st(B));
  ok((await st(A)).room === '42' && (await st(A)).players === 1, 'A in room 42 alone');
  ok((await st(B)).players === 2, 'B and C stay in public');
  const rb = await B.evaluate(() => window.__net.remotes.players.size);
  ok(rb === 1, 'B no longer has A\'s ape');
  await A.evaluate(() => { window.__netSendAlways = false; });
  // B joins 42 too
  await B.evaluate(() => { const t = window.__net.terminal; t.press('4'); t.press('2'); t.press('JOIN'); });
  await sleep(500);
  ok((await st(A)).players === 2 && (await st(B)).room === '42', 'B joined A in room 42');
  ok(await jointState(B) === await jointState(A), 'B took room 42\'s dummies from A');
  // reset from A (Y): everyone resets with the same coats
  await A.evaluate(() => { const N = window.__net.G.NET; N.lookSeed = 4; window.__proto.resetDummies(); N.onReset(4); });
  await sleep(300);
  ok(await B.evaluate(() => window.__net.G.NET.lookSeed) === 4 && await jointState(B) === await jointState(A), 'reset shared');
  await A.screenshot({ path: path.join(OUT, 'A-desktop.png') });
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
