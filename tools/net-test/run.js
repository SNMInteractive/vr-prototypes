// Headless test of 03-ape-gore-playground/net/ with three browser clients and a mock Photon server in Node
// (Photon's servers are not reachable from the cloud sessions). Checks: public room, shared coats, tears,
// carried and dropped parts, the other player's ape, late joiner catch-up, WebRTC voice, the terminal's
// room codes, shared reset, the baboon map (rooms, wheel, one baboon, kills, back). Screenshots go to OUT.
// Run: npm pack three@0.170.0 && tar xzf three-0.170.0.tgz   (in some folder, then)
//      THREE_DIR=<that folder>/package node tools/net-test/run.js
// A bad connection: NET_LAT=<ms> one-way delay, NET_JIT=<ms> extra random delay, NET_STALL=<0..1> share of
// packets held up 250 ms more (a resend). Messages between two players stay in order, as on a WebSocket.
// SMOOTH_ONLY=1 runs only the smoothness check (A's head on a circle, B watches); APP_ROOT=<folder>
// serves another copy of the game (to compare with an older version).
// The Arena's checks put two clients in a pretend headset (IWER, Meta's WebXR emulator), so their hands, grips and
// triggers are the real path: npm pack iwer@2.9.2, unpack it, and give IWER_JS=<that folder>/package/build/iwer.min.js
// (without it they are skipped). ARENA_ONLY=1 runs only those. GORE_ONLY=1 runs only the checks of gore/ (slow tears,
// organs, the heart, guts, deadly stabs, stabbed players). CUTS_ONLY=1: cuts through any part, eyes, a shotgun's blast.
// FUZZ_ONLY=1 [MAP=playground|baboon|arena|lobby] [SEED=1] [SECS=40]: two apes doing random things with everything (IWER too):
// nothing may throw (an error in a frame stops the game for good), leave the room, or turn into NaN. The game's clock goes on
// 1/72 s a picture there however slow this machine is (FAST: SECS are game seconds); REAL=1: the real clock. LONG=1 lists the frames that took longest and what was going on.
// LOADING=1: with the loading screen.
// JUMPS_ONLY=1: turning with the stick is no punch, cut or throw; bodies stay inside the playground (IWER too).
// HICCUPS_ONLY=1: a headset that slept, controllers that come back swapped, a map that didn't load at once (the controllers: IWER too).
// WALL_ONLY=1: pushing off walls and running along them.
// REACT_ONLY=1: only how living dummies react: a hand on the wound, the limp, the crawl, who moves them online.
// MOVE_ONLY=1: smooth moving: two hands share a push, jumps and throws don't depend on the frame rate, strokes flow, turning.
// FIRES_ONLY=1: only the Arena map's own fires, that they burn (IWER too).
// RIPS_ONLY=1: only the dummies' motion while they are ripped: no part may jump or shake.
// BREAKS_ONLY=1: only bones that break: in the hands, from hits, torn off there, on both screens.
// PUNCH_ONLY=1: only the fists: dummies, players, the Arena, the computer Bonegrin (IWER too); =apes or =bonegrin: that half.
// BLOOD_ONLY=1: hearts that slow down as they die, bruises, bloody hand prints (IWER too).
// FEEL_ONLY=1: only the gore's sounds (all made, no hiss) and what the hands feel while tearing, plucking and squeezing.
// MAIN_ONLY=1: without the rips, weapons, monsters and Arena at the end (they have their own switches: run them side by side).
// MONSTERS_ONLY=1: only Bonegrin mode's two maps and the monster you equipped (IWER too). LOBBY_ONLY=1: the lobby's buttons and the watch.
// WATCH_ONLY=1: only the watch's buttons (IWER too).
// BONEGRIN_ONLY=1: only how the computer Bonegrin moves: its limp, its speed, its hands on the ground.
// LAIR_ONLY=1: only the two Bonegrin maps' ground: he can get everywhere you can, and does, without getting stuck.
// JAWSAW_ONLY=1: only the Jawsaw (IWER too).
// ROULETTE_ONLY=1: only the Russian roulette den (IWER too).
// LIMITS_ONLY=1: only how much gore may move at once (gore/limits.js): slots used again, torn parts coming to rest.
// LOADING_ONLY=1: only the loading screen: the game stands still behind it, and after it nothing on the map is new to the graphics chip (IWER too).
// TORCH_ONLY=1: only another player's flashlight.
// WEAPONS_ONLY=1: only the playground's weapons (IWER too). MORE_ONLY=1: only the later twelve (IWER too; =a and =b: a half of them each).
// SOLID_ONLY=1: only that held weapons are solid, and the sword that cuts straight through (IWER too; =a and =b: half each).
// FRUIT_ONLY=1: only the fruit there (IWER too).
// IDEAS_ONLY=1: only stolen arms, playing dead, lights out and the skulls (IWER too; =arms, =alone and =round: a third each).
// PHYS_ONLY=1: only the loose things (phys/): crates, drums, balls, pushed, thrown, stood on, shot, the same for both (IWER too).
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const ROOT = process.env.APP_ROOT || path.join(__dirname, '../../03-ape-gore-playground');
const NET_LAT = +(process.env.NET_LAT || 0), NET_JIT = +(process.env.NET_JIT || 0), NET_STALL = +(process.env.NET_STALL || 0);
const chanAt = new Map();   // "room:from>to" -> when its last message arrives (ms): keeps each channel in order
function overNet(key, fn) {
  if (!NET_LAT && !NET_JIT && !NET_STALL) return fn();
  const t = Date.now(), at = Math.max(chanAt.get(key) || 0, t + NET_LAT + Math.random() * NET_JIT + (Math.random() < NET_STALL ? 250 : 0));
  chanAt.set(key, at);
  setTimeout(fn, at - t);
}
const THREE_DIR = process.env.THREE_DIR || '/tmp/nettest/package';
const OUT = process.env.OUT || '/tmp/nettest';
const ORIGIN = 'https://ape.test';
const types = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.glb': 'model/gltf-binary', '.jpg': 'image/jpeg', '.wasm': 'application/wasm' };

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

const poseBytes = { n: 0, sum: 0 };   // size of the ape pose updates (JSON, as Photon sends them)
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
    if (m.code === 1 && m.data?.h) { poseBytes.n++; poseBytes.sum += JSON.stringify(m.data).length; }
    const w = where.get(page);
    if (!w) return;
    const r = rooms.get(w.name);
    for (const [n, p] of r.members) {
      if (n === w.nr) continue;
      if (m.targets && !m.targets.includes(n)) continue;
      overNet(`${w.name}:${w.nr}>${n}`, () => deliver(p, { type: 'event', code: m.code, data: m.data, from: w.nr }));
    }
  }
}

// a clock that goes on 1/72 s with every picture, so a slow machine plays the game as smoothly as a headset does
const FAST = `(() => { let t = performance.now(); const real = performance.now.bind(performance), long = (window.__long = []), raf = window.requestAnimationFrame.bind(window), now = () => t, tick = () => { t += 1000 / 72; raf(tick); }; performance.now = now; window.requestAnimationFrame = (f) => raf(() => { const a = real(); f(t); const d = real() - a; if (d > 12) long.push([+d.toFixed(0), window.__doing?.() ?? '']); }); raf(tick); })();`;
async function openClient(browser, name, query = '?map=playground', iwer = null, init = null) {   // (the dummy checks need the playground; the lobby is the default map)
  // (a small window: every page is drawn by the processor here, and slow frames upset the checks that watch the clock)
  const ctx = await browser.newContext({ viewport: { width: 540, height: 360 }, deviceScaleFactor: 1 });
  await ctx.grantPermissions(['microphone'], { origin: ORIGIN });
  const page = await ctx.newPage();
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log(`[${name}] ${m.type()}: ${m.text()}`); if (/FRAME ERROR/.test(m.text())) ok(false, `a step of the game threw on ${name}'s screen`); });
  page.on('pageerror', (e) => console.log(`[${name}] PAGEERROR ${e.message}`));
  await page.exposeFunction('__mockSend', (raw) => onSend(page, raw));
  if (init) await page.addInitScript(init);
  await page.addInitScript(MOCK);
  if (query.includes('map=roulette')) await page.addInitScript('window.__rouletteOn = true;');   // (the mode is taken out of the game: index.html ROULETTE_ON)
  if (iwer) { await page.addInitScript(iwer); await page.addInitScript('window.__xr = new IWER.XRDevice(IWER.metaQuest3); window.__xr.installRuntime({ forceInstall: true });'); }
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    let file = null;
    if (url.hostname === 'cdn.jsdelivr.net') file = path.join(THREE_DIR, url.pathname.replace(/^\/npm\/three@0\.170\.0\//, ''));
    else if (url.hostname === 'ape.test') file = path.join(ROOT, url.pathname === '/' ? 'index.html' : url.pathname);
    if (!file || !fs.existsSync(file)) return route.fulfill({ status: 404, body: 'nope' });
    route.fulfill({ status: 200, body: fs.readFileSync(file), contentType: types[path.extname(file)] || 'application/octet-stream' });
  });
  await page.goto(`${ORIGIN}/${query}${query.includes('loading=') ? '' : `${query.includes('?') ? '&' : '?'}loading=0`}`);   // (without the loading screen, unless a check is about it)
  await page.waitForFunction(() => window.__net?.net?.joined, null, { timeout: 120000 });   // (a third page loads slowly on a busy machine)
  await page.waitForFunction(() => window.__net.remotes.kitReady.then(() => true), null, { timeout: 120000 });
  return page;
}

// Bonegrin mode's maps underfoot (baboon/nav.js): no spot on the ground where an ape is out of his reach, and 40 chases
// from one random spot to another, each of which has to get there in about the time the way takes
async function lairChecks(browser) {
  for (const id of ['lair', 'crypt']) {
    const A = await openClient(browser, 'A', `?map=baboon&monstermap=${id}`);
    await A.waitForFunction(() => window.__proto.baboon?.debug.soloSpin >= 0);
    const o = await A.evaluate(async () => {
      const P = window.__proto, g = P.baboon, m = g.map, N = m.nav, ai = g.ai, D = g.debug, cam = P.G.camera, S = m.safe, C = m.colliders, lim = m.half - 0.5;
      P.G.renderer.setAnimationLoop(null);
      await Promise.all([m.loadPiles(), m.loadStatues()]); N.build();
      const pockets = [];
      for (let z = -lim; z < lim; z += 0.5) for (let x = -lim; x < lim; x += 0.5) {
        const y = m.groundAt(x, z, 0.75);
        if (y < -1 || Math.hypot(x - S.x, z - S.z) < S.r + 1) continue;
        if (C.some(({ min: a, max: b }) => b.y > y + 0.1 && a.y < y + 0.75 && Math.hypot(x - Math.max(a.x, Math.min(x, b.x)), z - Math.max(a.z, Math.min(z, b.z))) < 0.16)) continue;
        if (!N.reaches(x, z, 1.4)) pockets.push(`${x} ${z}`);
      }
      D.skipWheel(); P.G.scene.attach(cam); D.aiReset();
      let sd = 7; const R = () => (sd = sd * 16807 % 2147483647) / 2147483647, late = [];
      for (let i = 0; i < 40; i++) {
        let x, z, h;
        do { x = (R() - 0.5) * 2 * lim; z = (R() - 0.5) * 2 * lim; h = N.heightAt(x, z); } while (Number.isNaN(h) || Math.hypot(x - S.x, z - S.z) < S.r + 3);
        cam.position.set(x, h + 0.8, z); cam.updateMatrixWorld(true);
        const way = N.search(N.nearest(ai.pos.x, ai.pos.z, 2), N.nearest(x, z)), max = 6 + way.length * 0.6 / 4 * 2;
        let t = 0;
        ai.state = 'run'; ai.t = 0; ai.stuck = 0; ai.jump = null;
        while (t < max && Math.hypot(ai.pos.x - x, ai.pos.z - z) > 1.7) { ai.lostT = 0; ai.seen.copy(cam.position); ai.ballT = ai.whipT = 9; if (ai.state !== 'jump') ai.state = 'run'; D.stepAI(1 / 45); t += 1 / 45; }
        if (t >= max) { late.push(`at ${ai.pos.toArray().map((v) => v.toFixed(1))} for ${x.toFixed(1)} ${z.toFixed(1)}`); ai.pos.set(x, h, z); }
      }
      return { pockets, late };
    });
    ok(!o.pockets.length, `${id}: no spot on the ground is out of the monster's reach ${o.pockets.slice(0, 12).join(', ')}`);
    ok(!o.late.length, `${id}: 40 chases across the map all get there ${o.late.join('; ')}`);
    await A.close();
  }
}

const dead = (p, id) => p.evaluate((d) => window.__proto.bodies.find((x) => x.ape?.id === d)?.ape.dead === true, id);
// gore/: what A does to the dummies and to B, as B sees it, and what someone who joins A's room by code gets
// a page that has just opened stands still for seconds while its shaders are built (no GPU here): wait until it draws
const settled = (p) => p.evaluate(() => new Promise((done) => { const gl = window.__net.G.renderer.getContext(), px = new Uint8Array(4); let last = performance.now(), n = 0; const end = last + 25000; const f = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const t = performance.now(); n = t - last < 300 ? n + 1 : 0; last = t; if (n > 7 || t > end) done([n, Math.round(t - end + 25000)]); else requestAnimationFrame(f); }; f(); }));
async function goreChecks(A, B) {
  for (const P of [A, B]) await P.evaluate(() => { window.__net.G.scene.traverse((o) => { if (o.isMesh) o.frustumCulled = true; }); window.__net.G.renderer.setPixelRatio(0.25); window.__net.G.world.visible = false; });   // (frames often enough)
  const until = (p, f, arg, ms = 12000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  console.log('  settled', JSON.stringify(await Promise.all([A, B].map(settled))));
  // a slow tear: B sees it half way, then the halves apart
  await A.evaluate(() => { const P = window.__proto; P.tearing.auto(P.bodies.find((x) => x.ape?.id === 1), 0.36, 4); });
  const half = await until(B, () => { const P = window.__proto, T = P.tearing.tears[0]; return T && T.yt - T.yb > 0.15 && T.yt - T.yb < 0.85 && P.bodies.filter((x) => x.ape?.id === 1).length === 1; });
  ok(half, 'B sees the body half torn while A tears it');
  ok(await until(B, () => window.__proto.bodies.filter((x) => x.ape?.id === 1).length === 2 && !window.__proto.tearing.tears.length), 'then it comes apart on B\'s screen too');
  ok(await until(B, () => window.__proto.guts.spills.length === 2), 'and the intestines pour out of both halves');
  // A takes the heart out and squeezes it on the beat
  const took = await A.evaluate(async () => { const P = window.__proto, p = P.bodies.find((x) => x.ape?.id === 1 && x.pieces.some((q) => q.name === 'torso_L')).pieces.find((q) => q.name === 'torso_L'), h = P.hands[1];
    window.__net.G.scene.attach(h.grip); h.source = { handedness: 'right', gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0] } }; h.grip.matrixAutoUpdate = true;
    for (let n = 0, still = 0, was = null; n < 400 && still < 5; n++) { await new Promise((r) => requestAnimationFrame(r)); const at = p.node.getWorldPosition(h.pos.clone()); still = was && at.distanceTo(was) < 0.002 ? still + 1 : 0; was = at; }   // (the half has come to rest)
    const m = p.midFace.organs.find((q) => q.userData.organ === 'heart'); m.updateWorldMatrix(true, false); m.geometry.boundingBox.getCenter(h.grip.position).applyMatrix4(m.matrixWorld); h.grip.updateMatrixWorld(true);
    // (its skins hold it: the hand has to pull it out, a little every frame)
    h.pos.copy(h.grip.position);
    P.grab(h); const first = [h.eye?.organ, !!h.held], from = p.node.worldToLocal(h.grip.position.clone()), out = from.clone(), S = [...P.hold.parts.values()].find((x) => x.p === p), webs = S?.webs.filter((w) => w.a === 'heart' || w.b === 'heart') ?? [];
    let way = 0;
    while (!h.held && way < 0.3) { way += 0.006; p.node.localToWorld(h.grip.position.copy(from)).addScaledVector(out.copy(p.openCaps[0].n).transformDirection(p.node.matrixWorld), way); h.grip.updateMatrixWorld(true); h.pos.copy(h.grip.position); await new Promise((r) => requestAnimationFrame(r)); }
    await new Promise((r) => requestAnimationFrame(r));
    const name = h.held?.organ?.name, snapped = webs.filter((w) => w.torn).length; h.grip.position.y = 1.2; h.grip.updateMatrixWorld(true); return { name, first, way, webs: webs.length, snapped }; });
  ok(took.name === 'heart@torso_L', `A's hand takes the heart out of the half ${JSON.stringify(took)}`);
  ok(took.first[0] === 'heart' && !took.first[1] && took.way > 0.08 && took.snapped === took.webs, 'the thin skins hold it first: they stretch, and snap as it comes out');
  ok(await until(B, () => window.__proto.organs.loose.some((o) => o.organ.name === 'heart@torso_L' && o.netHeld)), 'B sees the heart in A\'s hand');
  const life = await A.evaluate(() => new Promise((done) => { const P = window.__proto, H = P.organs.hearts.find((x) => x.b), h = P.hands[1]; H.life = 0.3; let n = 0; const t = setInterval(() => { if (H.ph < 0.12 && H.life > 0) { P.organs.pressed(H, h); if (++n === 3) { clearInterval(t); done([H.life, H.streak]); } } }, 4); }));
  ok(life[0] > 0.6 && life[1] === 3, `three squeezes on the beat keep it alive (${life[0].toFixed(2)})`);
  ok(await until(B, () => { const H = window.__proto.organs.hearts.find((x) => x.b); return H && H.life > 0.5; }), 'and on B\'s screen');
  // stabs: the belly of dummy 3 twice (it opens), the brain of dummy 2
  const stab = (id, part, at) => A.evaluate(([i, n, q]) => { const P = window.__proto, V = P.G.camera.position.constructor, T = P.bodies.find((x) => x.ape?.id === i), tp = T.pieces.find((p) => p.name === n), hole = new V(...q).sub(tp.kit.center), N = new V(0, 0, 1);
    P.netStab({ k: 's', d: i, p: n, h: [hole.x, hole.y, hole.z].map((v) => v * 1000), n: [0, 0, 1000], v: 100 }); P.wounds.stabbed(T, tp, hole, N, 1, new V(0, 0, -1)); }, [id, part, at]);
  await stab(3, 'torso_L', [0.02, 0.14, 0.05]); await stab(3, 'torso_L', [0.03, 0.12, 0.05]);
  ok(await until(B, () => window.__proto.bodies.find((x) => x.ape?.id === 3).ape.gutsOut && window.__proto.guts.spills.length === 3), 'a belly stabbed twice opens on both screens');
  ok(await until(B, () => window.__proto.bodies.find((x) => x.ape?.id === 3).ape.dead, null, 20000), 'and the dummy dies of it');
  // the room's state, as someone joining by code gets it (B asks for it again): the heart out, dummy 3 dead and open
  await B.evaluate(() => { window.__before = window.__proto.bodies.find((x) => x.ape?.id === 3); window.__mockSend(JSON.stringify({ op: 'event', code: 4, data: 1, targets: [1] })); });
  ok(await until(B, () => { const P = window.__proto, d = P.bodies.find((x) => x.ape?.id === 3); return d !== window.__before && P.organs.loose.length === 1 && P.bodies.filter((x) => x.ape?.id === 1).length === 2 && d.ape.dead && d.ape.gutsOut; }), 'someone joining the room later finds it all that way');
  // A stabs B in the heart with dummy 1's torn-off arm: B dies, its body lies there on A's screen, 4 s later it is back
  await B.evaluate(() => { window.__netSendAlways = true; });
  const nr = await B.evaluate(() => window.__net.net.myNr);
  await until(A, (n) => window.__net.remotes.players.get(n)?.group.visible, nr);
  const hit = await A.evaluate((n) => { const P = window.__proto, V = P.G.camera.position.constructor, p = window.__net.remotes.players.get(n), eye = p.head.position.clone().add(p.group.position), f = new V(0, 0, -1).applyQuaternion(p.head.quaternion).setY(0).normalize();
    const a = eye.clone().addScaledVector(f, 0.4); a.y -= 0.33; const b = eye.clone().addScaledVector(f, 0.05); b.y -= 0.33;
    const o = P.duel.find(a, b, f.clone().negate(), 0.08); if (o) window.__net.G.NET.onGore({ k: 'p', v: n, n: o.spot ? 250 : 40, p: o.part, s: o.spot ?? 0, a: o.at.toArray(), d: f.clone().negate().toArray() }); return o && { nr: o.nr, part: o.part, spot: o.spot }; }, nr);
  console.log('  the bone finds', hit);
  ok(hit?.nr === nr && hit.spot === 'heart', 'a bone thrust at a player\'s chest reaches the heart');
  ok(await until(B, () => window.__proto.duel.me.dead), 'B is dead at once');
  ok(await until(A, () => window.__proto.bodies.some((x) => x.ape?.id >= 700000 && x.ape.dead)), 'A sees B\'s body drop');
  ok(await until(B, () => !window.__proto.duel.me.dead && window.__proto.duel.me.hp === 100, null, 25000), 'B is back a few seconds later');   // (4 s of the game's own time: at 8 frames a second here that is over 10)
}

// look/torch.js: B holds a lit flashlight; A sees it in B's hand, its glass bright from the front and nothing of it from behind
async function torchChecks(A, B) {
  await B.evaluate(() => { const G = window.__net.G, h = G.hands.find((x) => x.handedness === 'right') ?? G.hands[1]; window.__netSendAlways = true; window.__torch = h;
    G.setFlashlight(true, true); G.scene.attach(h.grip); h.grip.matrixAutoUpdate = true; h.grip.position.set(1, 1.3, 3); h.grip.quaternion.identity(); h.grip.updateMatrixWorld(true); });
  const nr = await B.evaluate(() => window.__net.net.myNr);
  const seen = await A.waitForFunction((n) => { const t = window.__net.remotes.players.get(n)?.torch; return t?.visible && Math.hypot(t.position.x - 1, t.position.y - 1.3, t.position.z - 2.99 - 0.02) < 0.03; }, nr, { timeout: 20000 }).then(() => true, () => false);
  ok(seen, 'A sees the flashlight in B\'s hand');
  if (!seen) return;
  // how bright the middle of the picture is, A's eye 0.6 m from the torch: in the beam, beside it, behind it
  const lum = await A.evaluate((n) => { const G = window.__net.G, r = G.renderer, V = G.camera.position.constructor, t = window.__net.remotes.players.get(n).torch, gl = r.getContext(), px = new Uint8Array(4), at = t.children[1].getWorldPosition(new V());
    return [[0, 0, -0.6], [-0.6, 0, 0], [0, 0, 0.75]].map((o) => { const c = G.camera.clone(); c.layers.set(0); c.position.set(...o).add(at); c.lookAt(at); c.updateMatrixWorld(true); r.render(G.scene, c);
      gl.readPixels(gl.drawingBufferWidth >> 1, gl.drawingBufferHeight >> 1, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return Math.min(px[0], px[1], px[2]); }); }, nr);
  ok(lum[0] > 235 && lum[1] < 150 && lum[2] < 150, `its glass is bright when it points at A, not from beside or behind it (${lum.join(', ')} of 255)`);
  await B.evaluate(() => { window.__net.G.setFlashlight(false, true); });
  ok(await A.waitForFunction((n) => !window.__net.remotes.players.get(n).torch.visible, nr, { timeout: 20000 }).then(() => true, () => false), 'switched off, it is gone from B\'s hand');
  // a hat put on while its ape is out of sight (it is Bonegrin now) stays out of sight, and comes back with the ape
  const hat = await A.evaluate(async (n) => { const R = window.__net.remotes, p = R.players.get(n), seen = () => p.head.children.filter((c) => c.visible).length, wait = (ms) => new Promise((r) => setTimeout(r, ms)); const cos = p.cos;
    R.setLook(p.nr, { hidden: true }); const n0 = p.head.children.length; Object.defineProperty(p, 'cos', { get: () => 1 | 32, set() {}, configurable: true }); for (let i = 0; i < 60 && p.head.children.length < n0 + 2; i++) await wait(250); await wait(300); const out = { more: p.head.children.length - n0, hidden: seen() };
    R.setLook(p.nr, {}); p.inside = null; await wait(600); out.back = seen(); delete p.cos; p.cos = cos; return out; }, nr);
  ok(hat.more >= 2 && hat.hidden === 0 && hat.back > 2, `no hat floats about where a hidden ape is (${JSON.stringify(hat)})`);
}

// gore/cut.js, the eyes and a shotgun's blast: what A does, B sees, and so does someone who comes later
const CUTS = `(() => { const P = window.__proto; return [0, 1, 2, 3].map((id) => P.bodies.filter((b) => b.ape?.id === id).map((b) => b.pieces.map((q) => q.name + ':' + q.skins[0].geometry.attributes.position.count + (q.eye ? 'e' : '')).sort().join('+')).sort()); })()`;
async function cutChecks(A, B) {
  for (const P of [A, B]) await P.evaluate(() => { window.__net.G.scene.traverse((o) => { if (o.isMesh) o.frustumCulled = true; }); window.__net.G.renderer.setPixelRatio(0.25); window.__net.G.world.visible = false; });
  const same = async (ms = 8000) => { const t0 = Date.now(); for (;;) { const [a, b] = await Promise.all([A, B].map((p) => p.evaluate(CUTS))); if (JSON.stringify(a) === JSON.stringify(b)) return a; if (Date.now() - t0 > ms) { console.log('  A', JSON.stringify(a), '\n  B', JSON.stringify(b)); return null; } await sleep(150); } };
  console.log('  settled', JSON.stringify(await Promise.all([A, B].map(settled))));
  const cut = (d, p, n, q, a) => A.evaluate(([d, p, n, q, a]) => { const P = window.__proto, V = P.G.camera.position.constructor; return !!P.cutting.cut({ d, p, n: new V(...n).normalize(), q: new V(...q), a: new V(...a), lo: -1, hi: 1, v: new V(0, 1, 0), k: 0 }); }, [d, p, n, q, a]);
  // dummy 0: across the waist, then the top of the head, then through a hand (each of its three fingers falls by itself)
  await cut(0, ['torso_L', 'torso_R'], [0.1, 1, 0], [0, 0.2, 0], [1, 0, 0]);
  await cut(0, ['head_L', 'head_R'], [0, 1, 0.2], [0, 0.78, 0], [1, 0, 0]);
  await cut(0, ['hand_L'], [0, 0.3, 1], [0.38, 0.08, 0.45], [1, 0, 0]);
  let s = await same();
  ok(s && s[0].length === 6 && s[0].filter((x) => x.includes('~')).length === 5, `a body cut through the waist, the head and a hand lies in the same 6 pieces on both screens`);
  // one of the pieces again, and the arm of what is left torn off at the joint
  await A.evaluate(() => { const P = window.__proto, b = P.bodies.find((x) => x.ape?.id === 0 && x.pieces.some((q) => q.name === 'upperarm_R')), n = (k) => b.pieces.find((q) => q.name === k); P.ripApe(b, null, null, n('upperarm_R'), n('torso_R')); });
  s = await same();
  ok(s && s[0].length === 7, 'and what is left can still be torn apart, the same for both');
  // A pulls an eye of dummy 2 out with the hand
  const eye = await A.evaluate(async () => { const P = window.__proto, h = P.hands[1], q = P.bodies.find((x) => x.ape?.id === 2).pieces.find((p) => p.name === 'head_L'), e = P.organs.eyeAt(q), wait = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
    window.__net.G.scene.attach(h.grip); h.source = { handedness: 'right', gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0] } }; h.grip.matrixAutoUpdate = true;
    const n = e.n.clone().transformDirection(q.eye.matrixWorld), at = e.c.clone().applyMatrix4(q.eye.matrixWorld).addScaledVector(n, 0.03);
    const put = (k) => { h.grip.position.copy(at).addScaledVector(n, k); h.grip.updateMatrixWorld(true); h.grip.getWorldPosition(h.pos); };
    put(0); P.grab(h); const took = !!h.eye;
    for (let i = 1; i <= 10; i++) { put(0.013 * i); await wait(1); }
    put(0.3); return { took, name: h.held?.organ?.name, left: !!q.eye }; });
  ok(eye.took && eye.name === 'eye@head_L' && !eye.left, `an eye is pulled out by hand (${JSON.stringify(eye)})`);
  ok(await B.waitForFunction(() => { const P = window.__proto; return P.organs.loose.some((o) => o.organ.name === 'eye@head_L' && o.organ.id === 2 && o.netHeld) && !P.bodies.find((x) => x.ape?.id === 2).pieces.find((p) => p.name === 'head_L').eye; }, null, { timeout: 8000 }).then(() => true, () => false), 'B sees it in A\'s hand and the socket empty');
  // someone who joins later gets it all (B asks for the room again)
  await B.evaluate(() => { window.__before = window.__proto.bodies.find((x) => x.ape?.id === 2); window.__mockSend(JSON.stringify({ op: 'event', code: 4, data: 1, targets: [1] })); });
  await B.waitForFunction(() => window.__proto.bodies.find((x) => x.ape?.id === 2) !== window.__before, null, { timeout: 8000 }).catch(() => {});
  s = await same();
  ok(s && s[0].length === 7 && s[2][0].includes('head_L:') && !/head_L:\d+e/.test(s[2][0]) && /head_R:\d+e/.test(s[2][0]), 'someone joining later gets the same pieces and the empty socket');
  // a blade that takes only a sliver off: the ragdoll is made anew, and the hand (or the dummy itself) goes on moving it
  const nick = await A.evaluate(async () => {
    const P = window.__proto, V = P.G.camera.position.constructor, wait = (n) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); }), of = (id) => P.bodies.find((b) => b.ape?.id === id && b.pieces.some((p) => p.kind === 'torso'));
    // the tip of a hand, from the side where that is no more than a sliver
    const shave = (b) => { const R = b.rag, p = b.pieces.find((q) => q.name === 'hand_L'), g = p.kit.meshes[0].geo.attributes.position, v = new V(); let best = null;
      for (let x = -2; x <= 2; x++) for (let y = -2; y <= 2; y++) for (let z = -2; z <= 2; z++) if (x || y || z) { const n = new V(x, y, z).normalize(), min = new V(9, 9, 9), max = new V(-9, -9, -9); let top = -9, k = 0; for (let i = 0; i < g.count; i++) top = Math.max(top, v.fromBufferAttribute(g, i).dot(n));
        for (let i = 0; i < g.count; i++) if (v.fromBufferAttribute(g, i).dot(n) > top - 0.003) { min.min(v); max.max(v); k++; } const size = max.sub(min).length(); if (k > 3 && (!best || size < best.size)) best = { size, n, d: top - 0.002 }; }
      P.cutting.cut({ d: b.ape.id, p: ['hand_L'], n: best.n, q: best.n.clone().multiplyScalar(best.d), a: new V(best.n.y, best.n.z, best.n.x).cross(best.n).normalize(), lo: -1, hi: 1, v: new V(0, 0.1, 0), k: 0 });
      return !P.bodies.includes(b) ? 'cut off' : b.rag !== R || 'missed'; };
    // one in the hand
    const h = P.hands[0], T = of(1), t = T.pieces.find((p) => p.name === 'torso_L');
    window.__net.G.scene.attach(h.grip); h.source = { handedness: 'left', gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0] } }; h.grip.matrixAutoUpdate = true;
    const put = (v) => { h.grip.position.copy(v); h.grip.updateMatrixWorld(true); h.grip.getWorldPosition(h.pos); };
    put(t.node.getWorldPosition(new V())); P.grab(h); const at = h.pos.clone(); at.y += 0.5; put(at); await wait(20);
    const out = { held: h.held === T, nick: shave(T) }; await wait(3);
    const y = T.rag.linkByPiece.get(h.piece).x.y; await wait(60);
    out.fell = +(y - T.rag.linkByPiece.get(h.piece).x.y).toFixed(3); out.link = T.rag.links.includes(T.heldLink);
    P.release(h); h.source = null;
    // one that limps away
    P.resetDummies(); await wait(3); const L = of(1), q = L.pieces.find((p) => p.name === 'torso_R'); P.reacting.hit(L, q, new V(0, 0, 0.1), new V(0, 0, 1), { pain: 0.9 }); await wait(30);
    out.walks = !!L.drive; out.nick2 = shave(L); await wait(2); out.drives = !L.drive || L.rag.links.includes(L.drive.L); out.on = !!L.drive;
    return out; });
  console.log('  nick', JSON.stringify(nick));
  ok(nick.held && nick.nick === true && nick.link && Math.abs(nick.fell) < 0.1, `a body in your hand stays in it when a blade takes a sliver off (${nick.fell} m)`);
  ok(nick.walks && nick.nick2 === true && nick.drives && nick.on, 'and one that limps away goes on limping');
}

// A's head goes round a 1 m circle at 2 m/s; B records where it sees A's head every frame. A smooth
// copy moves about 2 m/s every frame; a frame where it stands still or leaps (under half or over 1.6x
// the speed) is a visible stutter.
async function smoothness(A, B) {
  for (const P of [A, B]) await P.evaluate(() => { window.__net.G.scene.visible = false; window.__net.G.renderer.setPixelRatio(0.25); });   // headless frames are slow: draw nothing, so frames come often
  await A.evaluate(() => {
    window.__netSendAlways = true;
    const h = window.__net.G.apeHead;
    h.__umw = h.updateMatrixWorld;
    h.updateMatrixWorld = function (f) { this.__umw(f); const t = performance.now() / 1000; this.matrixWorld.makeRotationY(t * 2).setPosition(Math.cos(t * 2), 1.4, Math.sin(t * 2) + 3); };
  });
  await sleep(1500);
  const rec = await B.evaluate(() => new Promise((done) => {
    const p = [...window.__net.remotes.players.values()][0], out = [], t0 = performance.now();
    const tick = () => {
      out.push([performance.now(), p.head.position.x, p.head.position.z]);
      if (performance.now() - t0 < 5000) requestAnimationFrame(tick); else done({ out, delay: p.tl ? p.tl.delay : null, jit: p.tl ? p.tl.jit : null });
    };
    requestAnimationFrame(tick);
  }));
  await A.evaluate(() => { const h = window.__net.G.apeHead; h.updateMatrixWorld = h.__umw; window.__netSendAlways = false; });
  for (const P of [A, B]) await P.evaluate(() => { window.__net.G.scene.visible = true; window.__net.G.renderer.setPixelRatio(1); });
  const v = [];
  for (let i = 1; i < rec.out.length; i++) {
    const [t0, x0, z0] = rec.out[i - 1], [t1, x1, z1] = rec.out[i];
    if (t1 > t0) v.push(Math.hypot(x1 - x0, z1 - z0) / ((t1 - t0) / 1000));
  }
  const bad = v.filter((s) => s < 1 || s > 3.2).length / v.length;
  const mean = v.reduce((a, b) => a + b, 0) / v.length, dev = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length);
  console.log(`  smoothness (lat ${NET_LAT} ms, jitter ${NET_JIT} ms, stalls ${NET_STALL}): ${v.length} frames, speed ${mean.toFixed(2)} ± ${dev.toFixed(2)} m/s (2.00 is right), stutter frames ${(bad * 100).toFixed(1)}%, pose update ${Math.round(poseBytes.sum / (poseBytes.n || 1))} bytes` + (rec.delay != null ? `, playback delay ${(rec.delay * 1000).toFixed(0)} ms (jitter seen ${(rec.jit * 1000).toFixed(0)} ms)` : ''));
  ok(bad < 0.1, 'B sees A\'s head move smoothly');
  return bad;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ok = (c, msg) => { console.log(`${c ? 'PASS' : 'FAIL'} ${msg}`); if (!c) process.exitCode = 1; };
const jointState = (page) => page.evaluate(() => JSON.stringify(window.__proto.bodies.filter((b) => b.ape).map((b) => [b.ape.id, b.pieces.map((p) => p.name).sort().join(',')]).sort()));

// ---------- the Arena: two apes in pretend headsets vote, fight, and one eats the fruit ----------
// In the page: X.hand(side, pos, dir) puts a hand's grip at a world point (dir: where the controller points),
// X.head(x, y, z, look) puts the eyes over a point, looking along [x, z], X.press(side, button, value), X.frames(n) waits for drawn frames.
const XR_HELP = `window.X = (() => {
  const P = () => window.__proto, G = () => window.__net.G, V = (a) => new (G().camera.position.constructor)(...a), Q = () => new (G().camera.quaternion.constructor)();
  const frames = async (n = 2) => { for (let i = 0; i < n; i++) { const f0 = G().renderer.info.render.frame, t0 = performance.now(); while (G().renderer.info.render.frame === f0 && performance.now() - t0 < 4000) await new Promise((r) => setTimeout(r, 4)); } };
  const hand = async (side, pos, dir = null) => {
    const c = window.__xr.controllers[side], h = G().hands.find((x) => x.handedness === side), body = P().playerBody;
    if (dir) { const q = Q().setFromUnitVectors(V([0, 0, -1]), V(dir).normalize()).premultiply(body.getWorldQuaternion(Q()).invert()); c.quaternion.set(q.x, q.y, q.z, q.w); await frames(2); }
    for (let i = 0; i < 2; i++) {
      const at = body.worldToLocal(h.grip.getWorldPosition(V([0, 0, 0]))), to = body.worldToLocal(V(pos));
      c.position.set(c.position.x + to.x - at.x, c.position.y + to.y - at.y, c.position.z + to.z - at.z);
      await frames(2);
    }
    return h.grip.getWorldPosition(V([0, 0, 0])).distanceTo(V(pos));
  };
  const head = async (x, y, z, look = null) => { G().teleport(V([x, y, z]), look ? Math.atan2(-look[0], -look[1]) : G().rig.rotation.y); G().velocity.set(0, 0, 0); await frames(3); return G().camera.getWorldPosition(V([0, 0, 0])).toArray(); };
  const press = async (side, id, v) => { window.__xr.controllers[side].updateButtonValue(id, v); await frames(2); };
  return { frames, hand, head, press, V, get g() { return P().arena; }, get d() { return P().arena.debug; } };
})();`;
async function enterVR(p) {
  await p.evaluate(XR_HELP);
  await p.evaluate(async () => {
    const G = window.__net.G;
    G.scene.visible = !!window.__draw;   // (nothing drawn: frames come often)
    G.renderer.setPixelRatio(0.25);
    G.renderer.xr.setFramebufferScaleFactor(0.1);
    window.__xr.position.set(0, 1.6, 0);
    window.__xr.controllers.left.position.set(-0.25, 1.35, -0.3); window.__xr.controllers.right.position.set(0.25, 1.35, -0.3);
    await G.renderer.xr.setSession(await navigator.xr.requestSession('immersive-vr', { optionalFeatures: ['local-floor'] }));
  });
  await p.waitForFunction(() => window.__net.G.hands.every((h) => h.source), null, { timeout: 20000 });
  await p.evaluate(() => X.frames(4));
}
// ---------- the playground's weapons: two apes in pretend headsets, the rack, the dummies, each other ----------
// On top of X: X.w (the weapons), X.turn(side, up, edge) (how a blade is held: where it points, where its edge faces),
// X.sweep(side, from, to, ms, turns, after) moves a hand along a line, X.dummy(id) its bodies.
const WEAPON_HELP = `Object.assign(X, (() => {
  const P = window.__proto, V = X.V, T = P.G.camera.quaternion.constructor, M = P.G.camera.matrixWorld.constructor;
  const body = () => P.playerBody.getWorldQuaternion(new T()), hold = (side) => X.w.hands[side === 'left' ? 'L' : 'R'];
  // the controller's turn (in your space) that gives what you hold this turn in the world
  const toC = (side, q) => { const H = hold(side), c = window.__xr.controllers[side], cq = new T(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w); const off = body().multiply(cq).invert().multiply(H.h.grip.getWorldQuaternion(new T())); return body().invert().multiply(q.clone().multiply(H.mesh.quaternion.clone().invert())).multiply(off.invert()); };
  const turn = (side, up, edge) => { const u = V(up).normalize(), e = V(edge); e.addScaledVector(u, -e.dot(u)).normalize(); return toC(side, new T().setFromRotationMatrix(new M().makeBasis(e, u, e.clone().cross(u)))); };
  const point = (side, dir) => { const z = V(dir).normalize().negate(), x = V([0, 1, 0]).cross(z).normalize(); return toC(side, new T().setFromRotationMatrix(new M().makeBasis(x, z.clone().cross(x), z))); };
  const set = (side, q) => window.__xr.controllers[side].quaternion.set(q.x, q.y, q.z, q.w);
  const sweep = async (side, from, to, ms, turns = null, after = 0) => {
    const c = window.__xr.controllers[side], w = hold(side).h.grip.getWorldPosition(V([0, 0, 0]));
    await X.hand(side, [w.x, 2.4, w.z]);   // (there over their heads: a blade cuts what it passes)
    if (turns) { set(side, turns[0]); await X.frames(2); }
    await X.hand(side, [from[0], 2.4, from[2]]); await X.hand(side, from); await X.frames(6);
    const p0 = V([c.position.x, c.position.y, c.position.z]), d = V(to).sub(V(from)).applyQuaternion(body().invert()), t0 = performance.now();
    for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); c.position.set(p0.x + d.x * k, p0.y + d.y * k, p0.z + d.z * k); if (turns) set(side, turns[0].clone().slerp(turns[1], k)); if (after && k > after) { after = 0; window.__xr.controllers[side].updateButtonValue('squeeze', 0); } await X.frames(1); if (k >= 1) break; }
    await X.frames(2);
  };
  const take = async (kind, side = 'right') => {   // off the rack, with the grip
    const i = X.w.pads.findIndex((p) => p.kind === kind && p.t <= 0), p = X.w.pads[i]?.pos;
    if (!p) return null;
    await X.head(p.x + 1, 0, p.z, [-1, 0]); await X.hand(side, [p.x + 0.7, 1.1, p.z]); await X.hand(side, [p.x + 0.06, p.y, p.z]); await X.press(side, 'squeeze', 1);
    return { i, kind: hold(side)?.kind, ammo: hold(side)?.ammo };
  };
  const at = (id, part) => P.bodies.filter((b) => b.ape?.id === id).flatMap((b) => b.pieces).find((q) => q.name === part).node.getWorldPosition(V([0, 0, 0]));
  const shoot = async (side = 'right') => { await X.press(side, 'trigger', 1); await X.press(side, 'trigger', 0); };
  const aim = async (side, from, to) => { const d = V(to).sub(V(from)); for (let i = 0; i < 2; i++) { set(side, point(side, d.toArray())); await X.frames(2); } const H = hold(side); H.mesh.updateWorldMatrix(true, false); await X.hand(side, V(from).add(H.h.grip.getWorldPosition(V([0, 0, 0]))).sub(V([0, 0.068, 0]).applyMatrix4(H.mesh.matrixWorld)).toArray()); };
  return { turn, point, sweep, take, at, shoot, aim, get w() { return P.armory.debug; }, dummy: (id) => P.bodies.filter((b) => b.ape?.id === id).map((b) => ({ parts: b.pieces.map((q) => q.name), dead: !!b.ape.dead, stands: !!(b.pinned || b.drive || b.netHeld),   /* (drive: it moves by itself, gore/react.js; netHeld: on the other screen) */ wounds: b.pieces.reduce((n, q) => n + (q.shapes?.length ?? 0), 0), black: Math.max(...b.pieces.map((q) => q.charred ?? 0)), fire: b.pieces.some((q) => q.fire?.left > 0) })) };
})()); Object.defineProperty(X, 'w', { get: () => window.__proto.armory.debug });`;
async function weaponChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of the playground\'s weapons are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); }
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const both = async (fn, arg = null, ms = 8000) => (await Promise.all([A, B].map((p) => until(p, fn, arg, ms)))).every(Boolean);
  const nr = (p) => p.evaluate(() => window.__net.net.myNr);
  const nA = await nr(A), nB = await nr(B);
  await B.evaluate(() => X.head(2.6, 0, 3.4, [-1, -1]));
  // the rack: A takes the katana
  const took = await A.evaluate(() => X.take('katana'));
  const seen = await until(B, ([n, i]) => X.w.theirs.get(n)?.R?.kind === 'katana' && X.w.pads[i].t > 0, [nA, took?.i]);
  const at = await B.evaluate((n) => { const m = X.w.theirs.get(n)?.R?.mesh; return m ? m.position.distanceTo(window.__net.remotes.players.get(n).hands.R) : 9; }, nA);
  ok(took?.kind === 'katana' && seen && at < 0.06, 'A takes the katana off the rack: B sees it in A\'s hand and its hooks empty');
  // the katana's point drawn over the floor: a mark there for both (look/marks.js), in the same place
  const mk = (p) => p.evaluate(() => { const M = window.__proto.marks, a = M.mesh.geometry.attributes, out = []; for (let i = 0; i < M.count * 90; i++) if (a.position.getY(i) > -900 && a.info.getX(i) > 3.5) out.push([a.position.getX(i), a.position.getY(i), a.position.getZ(i)]); return out.length ? [0, 1, 2].map((k) => out.reduce((t, v) => t + v[k], 0) / out.length) : null; });
  const wallZ = await A.evaluate(() => -X.w.rayWorld(X.V([2, 1.2, 0]), X.V([0, 0, -1]), 30));
  await A.evaluate(async () => { await X.head(2.5, 0, 3, [0, -1]); const t = X.turn('right', [0, -1, 0], [1, 0, 0]); await X.sweep('right', [2.2, 0.72, 2.6], [2.9, 0.72, 2.5], 160, [t, t]); });
  const scored = await both(() => window.__proto.marks.count > 0, null, 4000), [mA, mB] = [await mk(A), await mk(B)];
  ok(scored && mA && mB && Math.abs(mA[1]) < 0.03 && Math.hypot(...mA.map((v, i) => v - mB[i])) < 0.05, `a blade drawn over the floor scores it, in the same place on both screens (${JSON.stringify(mA?.map((v) => +v.toFixed(2)))})`);
  // down on dummy 0's left arm: it comes off where the blade goes through, the dummy stays on its feet
  await A.evaluate(async () => { const e = X.at(0, 'forearm_L'); await X.head(e.x, 0, e.z + 1.1, [0, -1]); await X.sweep('right', [e.x, 0.95, e.z + 0.45], [e.x, 0.08, e.z + 0.45], 280, [X.turn('right', [0, 0.6, -1], [0, -1, 0]), X.turn('right', [0, -0.4, -1], [0, -1, 0])]); });
  const cut = await both(() => { const d = X.dummy(0), rest = d.find((b) => b.parts.includes('torso_L')); return d.length >= 2 && rest.stands && !rest.dead && !rest.parts.includes('hand_L') && rest.parts.includes('hand_R'); });
  ok(cut, `a cut through the arm takes the hand off, on both screens, and the dummy stays standing (${JSON.stringify(await B.evaluate(() => X.dummy(0).map((b) => b.parts.length)))} parts)`);
  const blade = (p, who) => p.evaluate((n) => (n ? X.w.theirs.get(n)?.R : X.w.hands.R)?.mesh.userData.gore?.mean() ?? 0, who);
  const red1 = await blade(A, 0);
  // across dummy 1's neck: its head falls
  await A.evaluate(async () => { const t = X.at(1, 'head_L'); await X.head(0, 0, t.z + 1.3, [0, -1]); await X.sweep('right', [0.45, 0.55, t.z + 0.65], [-0.45, 0.55, t.z + 0.65], 240, [X.turn('right', [0.2, 0, -1], [-1, 0, 0]), X.turn('right', [-0.4, 0, -1], [-1, 0, 0])]); });
  const head = await both(() => { const d = X.dummy(1), h = d.find((b) => b.parts.includes('head_L')); return d.length === 2 && !h.parts.includes('torso_L') && d.every((b) => b.dead || b === h) && d.find((b) => b.parts.includes('torso_L')).dead; });
  ok(head, 'a cut through the neck takes the head off, and it is dead on both screens');
  const red2 = await blade(A, 0), redB = await blade(B, nA);
  ok(red1 > 0.005 && red1 < 0.4 && red2 > red1 && red2 < 0.8 && redB > 0.005, `blood builds up on the blade cut by cut, and B sees it on A's katana (${red1.toFixed(3)}, ${red2.toFixed(3)}; on B's screen ${redB.toFixed(3)})`);
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  ok(await both(() => [...X.w.items.values()].some((i) => i.kind === 'katana' && i.mesh.userData.gore?.mean() > 0.005)), 'it is still on it when it lies on the floor, on both screens');
  // the katana dropped; the dagger goes into dummy 2 and stays there when A lets go: B sees it sticking in it
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  const dagger = await A.evaluate(() => X.take('dagger'));
  await A.evaluate(async () => { const t = X.at(2, 'torso_R'); await X.head(t.x, 0, t.z + 1.2, [0, -1]); const up = X.turn('right', [0, 0, -1], [0, -1, 0]); await X.sweep('right', [t.x, 0.26, t.z + 0.75], [t.x, 0.26, t.z + 0.3], 200, [up, up]); await X.press('right', 'squeeze', 0); });
  const stuck = await both(() => { const it = [...X.w.items.values()].find((i) => i.kind === 'dagger'); return it?.in?.d === 2 && it.mesh.position.distanceTo(X.at(2, 'torso_R')) < 0.45; });
  ok(dagger?.kind === 'dagger' && stuck, 'a dagger left in a dummy stays in it, on both screens');
  // a pistol shot in dummy 2's belly leaves a hole for both
  const gun = await A.evaluate(() => X.take('pistol'));
  const n0 = await B.evaluate(() => X.dummy(2)[0].wounds);
  await A.evaluate(async () => { const t = X.at(2, 'torso_L'); await X.head(t.x, 0, t.z + 1.7, [0, -1]); await X.aim('right', [t.x + 0.03, 0.6, t.z + 1.3], [t.x + 0.03, 0.36, t.z]); await X.shoot(); });
  ok(gun?.kind === 'pistol' && await both((n) => X.dummy(2)[0].wounds > n, n0) && await A.evaluate(() => X.w.hands.R.ammo) === 5, 'a pistol shot leaves its hole in a dummy on both screens');
  // and one into the wall
  const m0 = await Promise.all([A, B].map((q) => q.evaluate(() => window.__proto.marks.count)));
  await A.evaluate(async (z) => { await X.head(2, 0, z + 1.6, [0, -1]); await X.aim('right', [2, 1.3, z + 1.2], [2.1, 1.4, z]); await X.shoot(); }, wallZ);
  await sleep(500);
  const m1 = await Promise.all([A, B].map((q) => q.evaluate(() => window.__proto.marks.count)));
  ok(m1.every((n, i) => n === m0[i] + 1) && m1[0] === m1[1], `a shot leaves its hole in the wall on both screens (${m0} -> ${m1} marks)`);
  await A.evaluate(() => { X.w.hands.R.ammo = 5; });
  // A shoots B in the chest until it drops: a whole body with the holes in it, and B is back a few seconds later
  await B.evaluate(async () => { await X.head(1.6, 0, 3.6, [-1, 0]); window.__xr.controllers.left.position.set(-0.25, 1.25, 0.45); window.__xr.controllers.right.position.set(0.25, 1.25, 0.45); window.__proto.duel.me.safe = 0; await X.frames(6); });
  await A.evaluate(() => X.head(-0.4, 0, 3.6, [1, 0]));
  await sleep(600);
  let shots = 0, worn = null;
  for (; shots < 5 && !(await B.evaluate(() => window.__proto.duel.me.dead)); shots++) {
    const saw = await A.evaluate(async (n) => { const s = X.w.shapesOf(n).find((x) => x.part === 'body'); if (!s) return false; const t = s.a.clone().lerp(s.b, 0.4).toArray(); await X.aim('right', [t[0] - 1.3, t[1], t[2]], t); await X.shoot(); return true; }, nB);
    if (!saw) console.log('  A doesn\'t see B');
    await sleep(350);
    if (shots === 1) { const n = (q, k) => q.evaluate((key) => { const P = window.__proto, W = P.holes.worn.get(P.spatter.hosts.get(key)); return W ? [W.list.filter((e) => !e.out).length, W.list.filter((e) => e.out).length, [...W.meshes.values()].reduce((t, m) => t + m.geometry.index.count, 0) > 0] : [0, 0, false]; }, k); worn = [await n(A, nB), await n(B, 'me')]; }
  }
  ok(worn?.every(([i, o, drawn]) => i === 2 && o >= 1 && drawn), `two shots in, B is alive with two bullet holes in it, on both screens (${JSON.stringify(worn)}: in, out)`);
  const dead = await until(B, () => window.__proto.duel.me.dead, null, 3000);
  const holes = await both(() => window.__proto.bodies.some((b) => b.ape?.id >= 700000 && b.ape.dead && b.pieces.length > 8 && b.ape.holed >= 4 && b.pieces.reduce((n, q) => n + (q.shapes?.filter((e) => e.hole).length ?? 0), 0) >= 4)) && await both(() => !window.__proto.holes.worn.size);
  ok(dead && shots === 4 && holes, `A shoots B: dead after ${shots} shots in the chest, its body with all those holes in it on both screens`);
  ok(await until(B, () => !window.__proto.duel.me.dead && window.__proto.duel.me.hp === 100, null, 7000), 'B is back a few seconds later');
  // A swings the katana across B's chest: a gash there while B lives, in the same place on both screens; then B is shot, and its body has it
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  await A.evaluate(() => X.take('katana'));
  await B.evaluate(async () => { await X.head(1.6, 0, 3.6, [-1, 0]); window.__xr.controllers.left.position.set(-0.3, 1.25, 0.45); window.__xr.controllers.right.position.set(0.3, 1.25, 0.45); window.__proto.duel.me.safe = 0; await X.frames(6); });
  await A.evaluate(() => X.head(0.5, 0, 3.6, [1, 0]));
  await sleep(700);
  const swing = await A.evaluate(async (n) => { const s = X.w.shapesOf(n).find((q) => q.part === 'body'), t = s.a.clone().lerp(s.b, 0.35), how = X.turn('right', [1, 0, 0], [0, 0, 1]); await X.sweep('right', [t.x - 0.75, t.y, t.z - 0.55], [t.x - 0.75, t.y, t.z + 0.5], 170, [how, how]); return X.w.hands.R?.kind; }, nB);
  const gashOf = (q, k) => q.evaluate((key) => { const P = window.__proto, l = (P.holes.worn.get(P.spatter.hosts.get(key))?.list ?? []).filter((e) => e.ends); return l.map((e) => [e.len, ...e.uv.toArray()].map((v) => Math.round(v * 1000) / 1000)); }, k);
  await sleep(500);
  const [gA, gB] = [await gashOf(A, nB), await gashOf(B, 'me')];
  ok(swing === 'katana' && gA.length === 1 && gB.length === 1 && gA[0][0] > 0.07 && Math.hypot(gA[0][1] - gB[0][1], gA[0][2] - gB[0][2]) < 0.03 && await B.evaluate(() => !window.__proto.duel.me.dead), `a swing leaves a gash in B, alive, in the same place on both screens (${JSON.stringify([gA, gB])}: length, where on the skin)`);
  await B.evaluate((n) => { const G = window.__proto.G, c = G.camera.getWorldPosition(X.V([0, 0, 0])); window.__proto.duel.takeHit({ n: 300, p: 'body', s: 0, w: 'pistol', a: [c.x, c.y - 0.3, c.z], d: [1, 0, 0] }, n); }, nA);
  ok(await both(() => window.__proto.bodies.some((b) => b.ape?.id >= 700000 && b.pieces.some((q) => q.shapes?.some((e) => e.hole && e.col[1] >= 2)))), 'and B\'s body has that gash, on both screens');
  await until(B, () => !window.__proto.duel.me.dead, null, 7000);
  // a molotov thrown at dummy 3: fire there for both, it burns to death; B steps in it and burns too
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  const bottle = await A.evaluate(() => X.take('molotov'));
  await A.evaluate(async () => { const t = X.at(3, 'torso_L'); await X.head(t.x + 0.4, 0, t.z + 2.4, [0, -1]); const f = [t.x + 0.05, 1.15, t.z + 2.2]; await X.sweep('right', f, [t.x + 0.05, 1.2, t.z + 1.5], 200, null, 0.55); });
  const fires = await both(() => X.w.fires.pools.length === 1);
  const p = await Promise.all([A, B].map((q) => q.evaluate(() => X.w.fires.pools[0]?.p.toArray())));
  ok(bottle?.kind === 'molotov' && fires && Math.hypot(...p[0].map((v, i) => v - p[1][i])) < 0.02, 'a thrown molotov breaks and burns in the same place for both');
  const burns = await both(() => X.dummy(3).some((b) => b.fire), null, 5000);
  await B.evaluate(async (c) => { await X.head(c[0], c[1], c[2] + 0.1, [0, -1]); }, p[0]);
  const hot = await until(B, () => window.__proto.duel.me.hp < 90, null, 4000), onA = await until(A, (n) => (window.__net.remotes.players.get(n)?.aw ?? 0) & 16384, nB, 3000);
  await B.evaluate(() => X.head(2.6, 0, 3.4, [-1, -1]));
  ok(hot && onA, `standing in the fire hurts, and A sees B burn (B has ${await B.evaluate(() => Math.round(window.__proto.duel.me.hp))} of 100)`);
  ok(burns && await both(() => { const d = X.dummy(3); return d.every((b) => b.dead) && d.some((b) => b.black > 0.5); }, null, 12000), 'the dummy catches fire, blackens and dies on both screens');
  // someone who comes in later is told what lies about (B asks for it again); a reset clears it all for both
  await B.evaluate(() => { X.w.clearItems(); for (const p of X.w.pads) p.t = 0; window.__net.G.NET.sendGame({ k: 'hi' }, [window.__net.G.NET.roster().master]); });
  const again = await until(B, () => ['katana', 'pistol'].every((k) => [...X.w.items.values()].some((i) => i.kind === k)));
  await A.evaluate(() => { window.__proto.resetDummies(); window.__net.G.NET.onReset(window.__net.G.NET.lookSeed); });   // (the Y button)
  ok(again && await both(() => !X.w.items.size && !X.w.fires.pools.length && !window.__proto.marks.count && [0, 1, 2, 3].every((i) => X.dummy(i).length === 1 && !X.dummy(i)[0].dead && !X.dummy(i)[0].wounds)), 'someone coming in later gets the weapons on the floor; a reset clears weapons, wounds, marks and all');
  for (const q of [A, B]) { leave(q); await q.close(); }
}

// ---------- the second dozen of weapons (weapons/flight.js, flesh.js club / impale / slice / explode) ----------
// a picture for OUT, taken from a camera of its own (the page itself is black while it is in VR)
async function picture(p, name, from, to) {
  if (!process.env.OUT) return;
  const url = await p.evaluate(async ([from, to]) => {
    const T3 = await import('three'), { G } = window.__net, r = G.renderer, W = 1200, H = 800, cam = new T3.PerspectiveCamera(55, W / H, 0.03, 100), rt = Object.assign(new T3.WebGLRenderTarget(W, H, { colorSpace: T3.SRGBColorSpace }), { isXRRenderTarget: true }), px = new Uint8Array(W * H * 4), on = r.xr.enabled, was = r.getRenderTarget();
    cam.layers.mask = G.camera.layers.mask; cam.layers.enable(0); cam.position.set(...from); cam.lookAt(...to); cam.updateMatrixWorld();
    const seen = G.scene.visible; G.scene.visible = true; r.xr.enabled = false; r.setRenderTarget(rt); r.clear(); r.render(G.scene, cam); G.scene.visible = seen; r.readRenderTargetPixels(rt, 0, 0, W, H, px); r.setRenderTarget(was); r.xr.enabled = on;
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H;
    const d = x.createImageData(W, H); for (let y = 0; y < H; y++) d.data.set(px.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4); x.putImageData(d, 0, 0);
    rt.dispose(); return c.toDataURL('image/png');
  }, [from, to]);
  fs.writeFileSync(path.join(process.env.OUT, name), Buffer.from(url.split(',')[1], 'base64'));
}
// the Jawsaw: off its rack, started both ways, seen running by the other, through an arm and a waist, both hands, B killed
async function jawsawChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the Jawsaw\'s checks are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, undefined, iwer)));
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); }
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const both = async (fn, arg = null, ms = 8000) => (await Promise.all([A, B].map((p) => until(p, fn, arg, ms)))).every(Boolean);
  const nr = (p) => p.evaluate(() => window.__net.net.myNr), nA = await nr(A), nB = await nr(B);
  const shot = (name, from, to, p = A) => picture(p, name, from, to);
  await B.evaluate(() => X.head(2.6, 0, 3.4, [-1, -1]));
  const phase = (p, n) => p.evaluate((n) => (n ? X.w.theirs.get(n)?.R?.mesh : X.w.hands.R?.mesh)?.userData.saw?.U.jPhase.value ?? -1, n);
  const runs = async (p, n) => { const a = await phase(p, n); await p.evaluate(() => X.frames(3)); const b = await phase(p, n); return a >= 0 && a !== b; };

  const took = await A.evaluate(() => X.take('jawsaw'));
  ok(took?.kind === 'jawsaw' && await until(B, ([n, i]) => X.w.theirs.get(n)?.R?.kind === 'jawsaw' && X.w.pads[i].t > 0, [nA, took?.i]), 'A takes the Jawsaw off its rack: B sees it in A\'s hand and the rack empty');
  await shot('jawsaw-rack.png', [-2.2, 1.35, 8.6], [-4.6, 1, 8.2], B);
  ok(!await runs(A), 'its chain stands still until it is started');

  // the cord: the other hand takes it and pulls
  const pulled = await A.evaluate(async () => {
    const H = X.w.hands.R, m = H.mesh; m.updateWorldMatrix(true, false);
    const c = V3([-0.065, -0.03, -0.165]).applyMatrix4(m.matrixWorld);
    function V3(a) { return X.V(a); }
    await X.hand('left', c.toArray()); await X.press('left', 'squeeze', 1);
    const on = H.other?.on; if (on !== 'cord') return { on, d: X.w.hands.L };
    await X.hand('left', [c.x + 0.28, c.y - 0.05, c.z + 0.12]); await X.frames(4);
    const out = H.out, rope = m.userData.saw.rope.visible, running = !!H.running;
    await X.press('left', 'squeeze', 0); await X.frames(12);
    return { on, out, rope, running, back: H.out, free: !H.other };
  });
  ok(pulled.on === 'cord' && pulled.out > 0.2 && pulled.rope && pulled.running && pulled.free && pulled.back < 0.1, `pulling the cord with the other hand starts it, and the cord runs back (${JSON.stringify(pulled)})`);
  ok(await runs(A), 'it idles: the chain creeps');
  await A.evaluate(() => X.press('right', 'trigger', 1));
  ok(await until(A, () => X.w.hands.R.on) && await until(B, (n) => X.w.theirs.get(n)?.R?.rev > 0.5, nA) && await runs(B, nA), 'the trigger runs the chain, and B sees it run in A\'s hand');

  // pushed down on dummy 0's left arm until the hand comes off
  const down = async (id, part, off, low, twoHands) => A.evaluate(async ([id, part, off, low, twoHands]) => {
    const t = X.at(id, part), x = t.x + off, z = t.z + 0.55;
    await X.press('right', 'trigger', 0); await X.head(x, 0, z + 0.5, [0, -1]); const f = X.point('right', [0, 0, -1]); await X.sweep('right', [x, 0.95, z], [x, 0.9, z], 60, [f, f]);
    if (twoHands) { const H = X.w.hands.R, m = H.mesh; m.updateWorldMatrix(true, false); await X.hand('left', X.V([0, 0.167, -0.298]).applyMatrix4(m.matrixWorld).toArray()); await X.press('left', 'squeeze', 1); }
    await X.press('right', 'trigger', 1); await X.frames(6);
    const c = window.__xr.controllers, y0 = 0.9, t0 = performance.now(), n0 = X.dummy(id).length, held = X.w.hands.R.other?.on; let load = 0;
    const at = { x: t.x, z: t.z };   // (hurt, it limps off: the saw stays over it, as a player would)
    const follow = () => { const n = X.at(id, part); if (!n) return; const dx = n.x - at.x, dz = n.z - at.z; at.x = n.x; at.z = n.z; for (const h of twoHands ? [c.right, c.left] : [c.right]) { h.position.x += dx; h.position.z += dz; } };
    for (let y = y0; y > low && X.dummy(id).length === n0 && performance.now() - t0 < 20000;) { const d = X.w.hands.R.load > 0.3 ? 0.004 : 0.02; y -= d; c.right.position.y -= d; if (twoHands) c.left.position.y -= d; follow(); await X.frames(1); load = Math.max(load, X.w.hands.R.load ?? 0); }
    for (let i = 0; i < 60 && X.dummy(id).length === n0; i++) { follow(); await X.frames(1); load = Math.max(load, X.w.hands.R.load ?? 0); }
    const tip = X.V([0, 0.02, -0.6]).applyMatrix4(X.w.hands.R.mesh.matrixWorld); return { load, held, parts: X.dummy(id).map((b) => b.parts.length), bar: tip.toArray().map((v) => +v.toFixed(2)), at: X.at(id, part).toArray().map((v) => +v.toFixed(2)), ms: Math.round(performance.now() - t0), rev: X.w.hands.R.rev };
  }, [id, part, off, low, twoHands]);
  const arm = await down(0, 'forearm_L', 0, 0.02, false);
  await shot('jawsaw-arm.png', [arm.at[0] + 1, 1.1, arm.at[2] + 1], [arm.at[0], 0.45, arm.at[2]]);
  ok(await both(() => { const d = X.dummy(0); return d.length >= 2 && d.some((b) => b.parts.includes('torso_L') && !(b.parts.includes('hand_L') && b.parts.includes('hand_R'))); }), `it saws a hand off dummy 0, on both screens (${JSON.stringify(arm)})`);
  // both hands on it, down through dummy 1's head and body
  const mid = await down(1, 'torso_L', 0.02, 0.12, true);
  await shot('jawsaw-body.png', [mid.at[0] + 1, 1.1, mid.at[2] + 1], [mid.at[0], 0.45, mid.at[2]]);
  ok(mid.held === 'handle' && await both(() => { const d = X.dummy(1); return d.length >= 2 && d.some((b) => b.dead); }), `held with both hands it goes down through dummy 1 and kills it, on both screens (${JSON.stringify(mid)})`);
  ok(await until(A, () => X.w.hands.R.mesh.userData.gore?.mean() > 0.2) && await until(B, (n) => X.w.theirs.get(n)?.R?.mesh.userData.gore?.mean() > 0.05, nA), 'it is bloody afterwards, on both screens');
  await A.evaluate(async () => { await X.press('left', 'squeeze', 0); });

  // B: held against the chest until dead
  await B.evaluate(async () => { await X.head(1.6, 0, 3.6, [-1, 0]); window.__xr.controllers.left.position.set(-0.25, 1.25, 0.45); window.__xr.controllers.right.position.set(0.25, 1.25, 0.45); window.__proto.duel.me.safe = 0; await X.frames(6); });
  await A.evaluate(async () => { await X.press('right', 'trigger', 0); await X.head(0.2, 0, 3.6, [1, 0]); const f = X.point('right', [1, 0, 0]); await X.sweep('right', [0.7, 1.3, 3.6], [0.7, 1.2, 3.6], 60, [f, f]); await X.press('right', 'trigger', 1); });
  await sleep(500);
  const hp = []; let gashes = 0;
  for (let i = 0; i < 40 && !(await B.evaluate(() => window.__proto.duel.me.dead)); i++) {
    await A.evaluate(async (n) => { const s = X.w.shapesOf(n).find((x) => x.part === 'body'); if (!s) return; const t = s.a.clone().lerp(s.b, 0.4); await X.hand('right', [t.x - 0.6, t.y, t.z]); await X.frames(2); }, nB);
    hp.push(await B.evaluate(() => Math.round(window.__proto.duel.me.hp)));
    const n = (p, k) => p.evaluate((k) => window.__proto.holes.worn.get(window.__proto.spatter.hosts.get(k))?.list.length ?? 0, k);
    gashes = Math.max(gashes, Math.min(await n(A, nB), await n(B, 'me')));
  }
  ok(await until(B, () => window.__proto.duel.me.dead, null, 3000) && hp.some((h) => h > 0 && h < 100) && gashes > 0, `held against B it kills bite by bite and leaves gashes on both screens (health: ${[...new Set(hp)].join(', ')}; gashes: ${gashes})`);
  await shot('jawsaw-player.png', [0.9, 1.5, 5.2], [0.9, 0.9, 3.6]);

  // let go: it stops, for both; started again with the trigger alone
  await A.evaluate(async () => { await X.press('right', 'trigger', 0); await X.press('right', 'squeeze', 0); await X.frames(5); });
  ok(await until(B, (n) => !X.w.theirs.get(n)?.R, nA) && await A.evaluate(() => !X.w.hands.R && [...X.w.items.values()].some((i) => i.kind === 'jawsaw')), 'let go it falls and lies there');
  await A.evaluate(() => { for (const p of X.w.pads) if (p.kind === 'jawsaw') p.t = 0; });
  await A.evaluate(async () => { window.__xr.controllers.left.position.y = 1.5; await X.frames(3); await X.take('jawsaw'); });   // (the other hand off the floor: it held A up, out of reach of the rack)
  await A.evaluate(() => X.press('right', 'trigger', 1));
  ok(await until(A, () => X.w.hands.R?.running && X.w.hands.R.on, null, 12000), 'holding the trigger starts it too');
  await A.evaluate(async () => { await X.press('right', 'trigger', 0); await X.press('right', 'squeeze', 0); });
}
async function moreChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of the later weapons are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); }
  // (a slow frame leaves a hand short of where it was sent: again until it is there)
  await A.evaluate(() => { const once = X.hand; X.off = 0; X.hand = async (...a) => { let e = 9; for (let i = 0; i < 6 && e > 0.03; i++) e = await once(...a); X.off = e; return e; }; });
  const part = (n) => !/^[ab]$/.test(process.env.MORE_ONLY ?? '') || process.env.MORE_ONLY === n;   // (MORE_ONLY=a and =b: half each, side by side)
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const both = async (fn, arg = null, ms = 8000) => (await Promise.all([A, B].map((p) => until(p, fn, arg, ms)))).every(Boolean);
  const nr = (p) => p.evaluate(() => window.__net.net.myNr), nA = await nr(A), nB = await nr(B);
  const drop = () => A.evaluate(() => X.press('right', 'squeeze', 0)), away = () => B.evaluate(() => X.head(8, 0, 9, [-1, -1]));
  const reset = async () => { await drop(); await A.evaluate(() => { window.__proto.resetDummies(); window.__net.G.NET.onReset(window.__net.G.NET.lookSeed); for (const p of X.w.pads) if (p.kind !== 'fruit') p.t = 0; }); await sleep(500); };
  await away();
  if (part('a')) {
  const missing = [];
  for (const kind of ['cleaver', 'scythe', 'spear', 'bat', 'hammer', 'disc', 'smg', 'rifle', 'crossbow', 'flamer', 'rocket', 'grenade']) {
    const t = await A.evaluate((k) => X.take(k), kind);
    if (t?.kind !== kind || !await until(B, ([n, k]) => X.w.theirs.get(n)?.R?.kind === k, [nA, kind], 5000)) missing.push(`${kind} (${t?.kind})`);
    await drop();
  }
  ok(!missing.length, `A takes each of the twelve off the rack and B sees it in A's hand${missing.length ? `; not: ${missing}` : ''}`);
  await reset();
  }
  // blades and clubs, swung flat across a dummy's neck or head
  const across = (kind, id, y, ms, dist) => A.evaluate(async ([kind, id, y, ms, dist]) => {
    const got = await X.take(kind), t = X.at(id, 'head_L');
    await X.head(t.x, 0, t.z + dist + 0.55, [0, -1]);
    await X.sweep('right', [t.x + 0.6, t.y + y, t.z + dist], [t.x - 0.6, t.y + y, t.z + dist], ms, [X.turn('right', [0.35, 0, -1], [-1, 0, 0]), X.turn('right', [-0.35, 0, -1], [-1, 0, 0])]);
    await X.press('right', 'squeeze', 0);
    return got?.kind;
  }, [kind, id, y, ms, dist]);
  if (part('a')) {
  await across('cleaver', 0, -0.13, 170, 0.24);
  ok(await both(() => X.dummy(0).length > 1 && X.dummy(0).some((b) => b.dead)), 'the cleaver cuts a dummy apart, on both screens');
  await across('bat', 1, 0.02, 170, 0.5);
  const batted = await A.evaluate(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 1); return { hurt: b.ape.hurt ?? 0, wounds: X.dummy(1)[0].wounds, parts: X.dummy(1).length }; });
  ok(batted.hurt > 0.5 && batted.parts === 1 && await until(B, () => X.dummy(1)[0].wounds > 0), `the bat hurts and leaves nail holes but cuts nothing off (${JSON.stringify(batted)})`);
  await across('hammer', 2, 0.02, 150, 0.62);
  ok(await both(() => X.dummy(2).length > 1 && X.dummy(2).some((b) => b.dead)), 'the hammer bursts a head, dead on both screens');
  await reset();
  await A.evaluate(async () => { await X.take('scythe'); const t = X.at(0, 'torso_L'); await X.head(t.x, 0, t.z + 1.4, [0, -1]); const how = X.turn('right', [0, 0, -1], [0, -1, 0]); await X.sweep('right', [t.x + 0.6, 0.72, t.z + 0.76], [t.x - 0.6, 0.72, t.z + 0.76], 170, [how, how]); await X.press('right', 'squeeze', 0); });
  ok(await both(() => X.dummy(0).length > 1 || X.dummy(0)[0].wounds > 0), `the scythe cuts, on both screens (${JSON.stringify(await B.evaluate(() => X.dummy(0).map((b) => b.parts.length)))} parts)`);
  await reset();
  }
  // thrown: straight at dummy 1 from in front
  const throwAt = (kind, id, part, z = 2.0, up = 0.1) => A.evaluate(async ([kind, id, part, z, up]) => {
    await X.take(kind); const t = X.at(id, part);
    await X.head(t.x + 0.3, 0, t.z + z + 0.5, [0, -1]);
    const f = [t.x, t.y + up, t.z + z + 0.4];
    await X.sweep('right', f, [t.x, t.y + up, t.z + z - 0.2], 170, null, 0.6);
    return [...X.w.items.values()].filter((i) => i.kind === kind).map((i) => ({ fly: i.fly, v: i.v.length() }));
  }, [kind, id, part, z, up]);
  const inIt = (kind) => both((k) => [...X.w.items.values()].some((i) => i.kind === k && i.in?.d === 1), kind);
  if (part('a')) {
  const flew = await throwAt('spear', 1, 'torso_L', 1.8, 0.04);
  ok(await inIt('spear'), `a thrown spear stays in the dummy, on both screens (${JSON.stringify(flew)})`);
  const out = await A.evaluate(async () => { const it = [...X.w.items.values()].find((i) => i.kind === 'spear'); if (!it) return null; let k; for (let i = 0; i < 4 && !k; i++) { await X.head(it.p.x, 0, it.p.z + 0.5, [0, -1]); await X.hand('right', it.p.toArray()); await X.hand('right', it.p.toArray()); await X.press('right', 'squeeze', 1); k = X.w.hands.R?.kind; if (!k) await X.press('right', 'squeeze', 0); }   // (the dummy may be limping off with it: go after it)
    await X.press('right', 'squeeze', 0); return k; });
  ok(out === 'spear', 'and it can be taken hold of again');
  await reset();
  await throwAt('disc', 1, 'torso_L', 1.6, 0.03);
  ok(await both(() => X.dummy(1).length > 1), `a thrown saw disc goes through a dummy, on both screens (${JSON.stringify(await Promise.all([A, B].map((p) => p.evaluate(() => X.dummy(1).map((b) => [b.parts.length, b.wounds])))))})`);
  await reset();
  }
  const seesB = (x, z) => until(A, ([n, x, z]) => { const s = X.w.shapesOf(n).find((q) => q.part === 'body'); return s && Math.hypot(s.a.x - x, s.a.z - z) < 0.15; }, [nB, x, z]);   // (B glides to where it was put)
  // guns at dummy 1
  const shootAt = (kind, id, part, back, hold = 0) => A.evaluate(async ([kind, id, part, back, hold]) => {
    await X.take(kind); const t = X.at(id, part);
    await X.head(t.x, 0, t.z + back + 0.45, [0, -1]);
    await X.aim('right', [t.x + 0.02, t.y + 0.05, t.z + back], [t.x + 0.02, t.y, t.z]);
    if (hold) { await X.press('right', 'trigger', 1); await new Promise((r) => setTimeout(r, hold)); await X.press('right', 'trigger', 0); } else await X.shoot();
    return X.w.hands.R?.ammo;
  }, [kind, id, part, back, hold]);
  if (part('b')) {
  const left = await shootAt('smg', 1, 'torso_L', 1.4, 900);
  ok(left < 29 && await both(() => X.dummy(1).reduce((n, b) => n + b.wounds, 0) >= 3), `the machine gun goes on while the trigger is held (${left} of 32 left), its holes on both screens`);
  await reset();
  await shootAt('rifle', 1, 'head_L', 3);
  ok(await both(() => X.dummy(1).some((b) => b.dead)), 'a rifle shot in the head kills a dummy');
  await reset();
  await shootAt('crossbow', 1, 'torso_L', 2);
  ok(await inIt('bolt'), 'the crossbow\'s bolt sticks in the dummy, on both screens');
  await reset();
  // past the dummies: what flies into the wall leaves its mark there
  await A.evaluate(async () => { const z = window.__proto.G.colliders.reduce((m, c) => (c.max.y > 2 && c.min.x < 2 && c.max.x > 2.2 && c.max.z < m ? c.max.z : m), 0); await X.take('crossbow'); await X.head(2, 0, z + 1.6, [0, -1]); await X.aim('right', [2, 1.3, z + 1.2], [2.1, 1.4, z]); await X.shoot(); });
  ok(await both(() => window.__proto.marks.count === 1 && [...X.w.items.values()].some((i) => i.kind === 'bolt' && i.rest)), 'a bolt sticks in the wall in a hole of its own, on both screens');
  await reset();
  await shootAt('flamer', 1, 'torso_L', 1.3, 700);
  const alight = await both(() => X.dummy(1).some((b) => b.fire)), fuel = await A.evaluate(() => X.w.hands.R?.ammo);
  ok(alight && fuel < 60 && fuel > 40, `the flamethrower sets a dummy alight, on both screens (${fuel} of 60 fuel left)`);
  await B.evaluate(async () => { await X.head(1.6, 0, 3.6, [-1, 0]); window.__proto.duel.me.safe = 0; });
  await seesB(1.6, 3.6);
  await A.evaluate(async (n) => { await X.head(-0.4, 0, 3.6, [1, 0]); await X.frames(20); const s = X.w.shapesOf(n).find((x) => x.part === 'body'), t = s.a.clone().lerp(s.b, 0.4).toArray(); await X.aim('right', [t[0] - 1.4, t[1], t[2]], t); await X.press('right', 'trigger', 1); }, nB);
  const jetSeen = await until(B, (n) => ((window.__net.remotes.players.get(n)?.aw ?? 0) & 131072) !== 0, nA, 4000), hot = await until(B, () => window.__proto.duel.me.hp < 85, null, 5000), burns = await until(A, (n) => ((window.__net.remotes.players.get(n)?.aw ?? 0) & 16384) !== 0, nB, 3000);
  await A.evaluate(() => X.press('right', 'trigger', 0));
  ok(jetSeen && hot && burns, 'the jet burns B, who sees it pouring; A sees B on fire' + ` (${[jetSeen, hot, burns]})`);
  await reset();
  // explosions
  await away();
  await until(B, () => !window.__proto.duel.me.dead && window.__proto.duel.me.hp === 100, null, 15000);
  await shootAt('rocket', 1, 'torso_L', 4.6);
  const parts = await both(() => X.dummy(1).length > 1 && X.dummy(1).every((b) => b.dead));
  await sleep(900);
  const same = await Promise.all([A, B].map((p) => p.evaluate(() => X.dummy(1).map((b) => b.parts.slice().sort().join()).sort().join('|'))));
  ok(parts && same[0] === same[1], `a rocket blows a dummy into ${same[0].split('|').length} pieces, the same on both screens`);
  await reset();
  await throwAt('grenade', 1, 'torso_L', 2.6, 0.5);
  await A.evaluate(() => X.head(6, 0, 9.5, [0, -1]));
  ok(await both(() => ![...X.w.items.values()].some((i) => i.kind === 'grenade') && [0, 1, 2].some((i) => X.dummy(i).some((b) => b.dead)), null, 9000), 'a thrown grenade goes off next to the dummies and kills, on both screens');
  await reset();
  await B.evaluate(async () => { await X.head(4.5, 0, 6, [-1, 0]); await X.frames(4); window.__proto.duel.me.safe = 0; });
  await A.evaluate(() => X.take('rocket'));
  await seesB(4.5, 6);
  await A.evaluate(async (n) => { await X.head(-0.5, 0, 6, [1, 0]); await X.frames(20); const s = X.w.shapesOf(n).find((x) => x.part === 'body'), t = s.a.clone().lerp(s.b, 0.4).toArray(); await X.aim('right', [t[0] - 4.5, t[1], t[2]], t); await X.shoot(); }, nB);
  ok(await until(B, () => window.__proto.duel.me.dead, null, 6000) && await until(A, () => window.__proto.bodies.some((b) => b.ape?.id >= 700000)) && !await A.evaluate(() => window.__proto.duel.me.dead), 'a rocket kills B, not A who stands well away');
  }
  const errors = await Promise.all([A, B].map((p) => p.evaluate(() => X.w.air.blasts.length)));
  ok(errors.every((n) => n < 5), 'the fires of the explosions go out');
  for (const q of [A, B]) { leave(q); await q.close(); }
}

// ---------- weapons are solid, and the sword that cuts straight through (weapons/solid.js) ----------
const SOLID_KINDS = ['katana', 'sword', 'axe', 'dagger', 'pistol', 'shotgun', 'bloodglass', 'cleaver', 'scythe', 'spear', 'bat', 'hammer', 'disc', 'smg', 'rifle', 'crossbow', 'flamer', 'rocket', 'grenade', 'jawsaw', 'molotov'];   // (the molotov last: let go of there, it burns where A stands)
const SOLID_HELP = `Object.assign(X, (() => {
  const P = window.__proto, V = X.V, W = () => X.w.W;
  // how deep the weapon is in the floor or a box: every corner of its model
  const deep = (H) => {
    let most = 0; const v = V([0, 0, 0]);
    H.mesh.updateWorldMatrix(true, true);
    for (const s of W().shape(H.kind)) for (let i = 0; i < s.length; i += 3) {
      v.set(s[i], s[i + 1], s[i + 2]).applyMatrix4(H.mesh.matrixWorld);
      for (const c of P.colliders) most = Math.max(most, Math.min(v.x - c.min.x, c.max.x - v.x, v.y - c.min.y, c.max.y - v.y, v.z - c.min.z, c.max.z - v.z));
    }
    return most;
  };
  const lowest = (b) => { let m = 9; const v = V([0, 0, 0]); for (const L of b.rag.links) for (const s of L.samples) m = Math.min(m, v.copy(s).applyQuaternion(L.q).add(L.x).y); return m; };
  const quat = (side, q) => window.__xr.controllers[side].quaternion.set(q.x, q.y, q.z, q.w);
  // (a slow frame leaves a hand short of the rack: again, from above it)
  const once = X.take, take = async (kind, side = 'right') => { let t = null; for (let i = 0; i < 4 && t?.kind !== kind; i++) { if (i) { await X.press(side, 'squeeze', 0); window.__xr.controllers[side].position.y = 1.9; await X.frames(20); } t = await once(kind, side); } return t; };
  return { deep, lowest, quat, take };
})())`;
async function solidChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of solid weapons are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8'), part = (n) => !/^[ab]$/.test(process.env.SOLID_ONLY ?? '') || process.env.SOLID_ONLY === n;   // (SOLID_ONLY=a and =b: half each, side by side)
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); await p.evaluate(SOLID_HELP); }
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const both = async (fn, arg = null, ms = 8000) => (await Promise.all([A, B].map((p) => until(p, fn, arg, ms)))).every(Boolean);
  const nr = (p) => p.evaluate(() => window.__net.net.myNr), nA = await nr(A), nB = await nr(B);
  const reset = async () => { await A.evaluate(async () => { await X.press('right', 'squeeze', 0); window.__proto.resetDummies(); window.__net.G.NET.onReset(window.__net.G.NET.lookSeed); for (const p of X.w.pads) if (p.kind !== 'fruit') p.t = 0; }); await sleep(500); };
  await B.evaluate(() => X.head(8, 0, 9, [-1, -1]));
  if (part('a')) {
    const bad = [];
    let stopped = 0, moved = 0, far = 0, whose = '';
    for (const kind of SOLID_KINDS) {
      const r = await A.evaluate(async (kind) => {
        const t = await X.take(kind), H = X.w.hands.R, c = window.__xr.controllers.right, body = window.__proto.playerBody, out = { kind: t?.kind, deep: 0, met: 0, moved: 0 };
        if (t?.kind !== kind) return out;
        const w = H.h.grip.getWorldPosition(X.V([0, 0, 0]));
        await X.hand('right', [w.x, 1.95, w.z]); await X.head(3, 0, 3, [0, -1]);
        for (const [up, edge, y] of [[[0.05, -1, 0.05], [1, 0, 0], 0.3], [[0.3, -1, -1], [0, -1, 0], 0.25], [[0, 0, -1], [0, -1, 0], 0.13]]) {
          if (X.w.hands.R !== H) return { ...out, kind: `${kind} fell` };
          X.quat('right', X.turn('right', up, edge)); await X.frames(2);
          await X.hand('right', [3, 1.95, 2.45]);
          const b0 = body.position.clone(), y0 = c.position.y;
          for (let i = 1; i <= 20; i++) { c.position.y = y0 - (1.95 - y) * i / 20; await X.frames(1); if (i > 8) out.deep = Math.max(out.deep, X.deep(H)); }   // (down onto the floor in a third of a second)
          await X.frames(4);
          out.deep = Math.max(out.deep, X.deep(H)); out.met += H.met ? 1 : 0; out.moved = Math.max(out.moved, body.position.distanceTo(b0));
        }
        return out;
      }, kind);
      if (r.kind !== kind || r.deep > 0.02) bad.push(`${kind} ${JSON.stringify(r)}`);
      stopped += r.met; moved = Math.max(moved, r.moved);
      if (r.kind === kind) await until(B, (n) => { const H = X.w.theirs.get(n)?.R; return H && X.deep(H) < 0.03; }, nA, 2000);   // (its place comes a moment later)
      if (r.kind === kind) { const d = await B.evaluate((n) => { const H = X.w.theirs.get(n)?.R; return H ? X.deep(H) : 9; }, nA); if (d > far) { far = d; whose = kind; } }
      await A.evaluate(() => X.press('right', 'squeeze', 0));
    }
    ok(!bad.length && stopped >= 20, `none of the ${SOLID_KINDS.length} weapons goes into the floor when you push it down (${stopped} of ${SOLID_KINDS.length * 3} pushes met it)${bad.length ? `: ${bad.join(' ')}` : ''}`);
    ok(moved < 0.01, `and none of it moves your body (${(moved * 1000).toFixed(1)} mm)`);
    ok(far < 0.03, `B sees them lie on the floor too (at most ${(far * 1000).toFixed(0)} mm in it${whose && `: the ${whose}`})`);
    // the bench of the rack, from above and from the front, and the wall behind it
    const props = await A.evaluate(async () => {
      const got = await X.take('sword'), H = X.w.hands.R, c = window.__xr.controllers.right, w = H.h.grip.getWorldPosition(X.V([0, 0, 0])), out = [got?.kind], body = window.__proto.playerBody;
      await X.hand('right', [w.x + 0.5, 1.5, w.z]);
      X.quat('right', X.turn('right', [-1, 0, 0], [0, -1, 0])); await X.frames(3); await X.hand('right', [w.x + 0.75, 1.0, w.z]);
      const b0 = body.position.clone(), into = X.V([-1, 0, 0]).applyQuaternion(body.getWorldQuaternion(body.quaternion.clone()).invert()), down = X.V([0, -1, 0]);
      let deep = 0, met = 0;
      for (const [d, m] of [[into, 0.55], [down, 0.8]]) { for (let i = 0; i < 16; i++) { for (const k of ['x', 'y', 'z']) c.position[k] += d[k] * m / 16; await X.frames(1); deep = Math.max(deep, X.deep(H)); met += H.met ? 1 : 0; } }
      out.push(+deep.toFixed(3), met, +body.position.distanceTo(b0).toFixed(3));
      await X.press('right', 'squeeze', 0);
      return out;
    });
    ok(props[0] === 'sword' && props[1] < 0.02 && props[2] > 2 && props[3] < 0.01, `the wall and the bench stop it as well (${props})`);
    await reset();
    // a body on the blade, pushed down hard
    const on = [];
    for (const kind of ['katana', 'dagger', 'spear']) {
      on.push(await A.evaluate(async (kind) => {
        await X.take(kind); const t = X.at(2, 'torso_R'), H = X.w.hands.R, c = window.__xr.controllers.right, L = X.w.SPEC[kind].blade[1];
        await X.head(t.x, 0, t.z + 1.6, [0, -1]);
        const up = X.turn('right', [0, 0, -1], [0, -1, 0]);
        await X.sweep('right', [t.x, 0.3, t.z + L + 0.3], [t.x, 0.3, t.z + 0.05], 200, [up, up]); await X.frames(8);
        for (let i = 0; i < 20; i++) { c.position.y += 0.045; await X.frames(1); }
        const b = window.__proto.bodies.find((x) => x.spit); if (!b) return { kind, none: true };
        let low = 9; const high = X.lowest(b);
        for (let i = 0; i < 28; i++) { c.position.y -= 0.04; await X.frames(1); low = Math.min(low, X.lowest(b)); }
        for (let i = 0; i < 40; i++) { await X.frames(1); low = Math.min(low, X.lowest(b)); }
        const end = { kind, high: +high.toFixed(2), low: +low.toFixed(3), still: !!b.spit };
        await X.press('right', 'squeeze', 0);
        return end;
      }, kind));
      await reset();
    }
    ok(on.every((r) => r.still && r.low > -0.02), `a body stuck on your weapon stays above the ground however hard you push it down (${JSON.stringify(on)})`);
  }
  if (part('b')) {
    // one swing each, not a hard one
    const cut = async (name, from, to, up, ms) => {
      const kind = await A.evaluate(async ([name, from, to, up, ms]) => {
        const got = await X.take('bloodglass'), t = X.at(1, name), at = (p) => [t.x + p[0], t.y + p[1], t.z + p[2]];
        await X.head(t.x, 0, t.z + 1.25, [0, -1]);
        const edge = X.V(to).sub(X.V(from)).normalize().toArray(), q = X.turn('right', up, edge);
        await X.sweep('right', at(from), at(to), ms, [q, q]); await X.press('right', 'squeeze', 0); window.__xr.controllers.right.position.y = 1.9; await X.frames(20);   // (up again: a hand on the floor would throw A into the air)
        return got?.kind;
      }, [name, from, to, up, ms]);
      return kind;
    };
    const pieces = () => B.evaluate(() => X.dummy(1).map((b) => b.parts.length).join('+'));
    await cut('head_L', [0.55, -0.12, 0.62], [-0.55, -0.12, 0.62], [0, 0, -1], 260);
    ok(await both(() => { const d = X.dummy(1), h = d.find((b) => b.parts.some((n) => n.startsWith('head_L'))); return d.length > 1 && !h.parts.some((n) => n.startsWith('torso')) && d.some((b) => b.dead); }), `the bloodglass sword takes a head off in one swing, on both screens (${await pieces()} parts)`);
    await reset();
    await cut('torso_L', [0.62, -0.02, 0.62], [-0.62, -0.02, 0.62], [0, 0, -1], 260);
    ok(await both(() => { const d = X.dummy(1); return d.length > 1 && d.filter((b) => b.parts.some((n) => n.startsWith('torso') || n.startsWith('belly'))).length > 1; }), `and goes clean through a body (${await pieces()} parts)`);
    await reset();
    await cut('forearm_L', [0, 0.5, 0.45], [0, -0.4, 0.45], [0, 0, -1], 300);
    ok(await both(() => { const d = X.dummy(1), t = d.find((b) => b.parts.includes('torso_L')); return d.length > 1 && !t.parts.includes('hand_L') && !t.dead; }), `and through an arm (${await pieces()} parts)`);
    await reset();
    // B's arm: off, on both screens, and B lives on with what it was holding on the ground
    await B.evaluate(async () => { await X.take('dagger'); await X.head(1.6, 0, 3.6, [-1, 0]); window.__xr.controllers.left.position.set(-0.55, 1.1, -0.35); window.__xr.controllers.right.position.set(0.55, 1.1, -0.35); window.__proto.duel.me.safe = 0; });
    await until(A, (n) => { const s = X.w.shapesOf(n).find((q) => q.part === 'body'); return s && Math.hypot(s.a.x - 1.6, s.a.z - 3.6) < 0.15; }, nB); await sleep(800);
    const armed = await B.evaluate(() => X.w.hands.R?.kind);
    const how = await A.evaluate(async (n) => {
      const got = await X.take('bloodglass'), s = X.w.shapesOf(n).find((q) => q.part === 'R'), t = s.a.clone().lerp(s.b, 0.75);
      await X.head(t.x - 1.0, 0, t.z - 0.1, [1, 0]);
      const q = X.turn('right', [1, 0, 0], [0, -1, 0]);
      await X.sweep('right', [t.x - 0.6, t.y + 0.5, t.z], [t.x - 0.6, t.y - 0.3, t.z], 260, [q, q]);
      return [got?.kind, X.w.hands.R?.kind, s.a.toArray(), s.b.toArray()];
    }, nB);
    const off = await until(B, () => window.__proto.G.LOST_ARMS.R || window.__proto.G.LOST_ARMS.L), live = await B.evaluate(() => { const m = window.__proto.duel.me; return [!m.dead, m.hp, X.w.hands.R?.kind ?? null]; });
    const fell = await both(() => window.__proto.bodies.some((b) => b.ape?.id >= 100000 && b.ape.id < 700000)), dropped = await until(A, () => [...X.w.items.values()].some((i) => i.kind === 'dagger'));
    ok(armed === 'dagger' && off && fell && live[0] && live[1] > 40 && !live[2] && dropped, `one swing takes B's arm off: it falls on both screens with the dagger, and B lives on (${JSON.stringify([armed, off, fell, live, dropped, how])})`);
    await B.evaluate(async () => { const c = window.__proto.G.camera.getWorldPosition(X.V([0, 0, 0])); for (const [h, d] of [['left', -0.25], ['right', 0.25]]) await X.hand(h, [c.x + d, c.y + 0.35, c.z]); });   // (its hands up, out of the blade's way)
    await sleep(600);
    const dead = await A.evaluate(async (n) => {
      const s = X.w.shapesOf(n).find((q) => q.part === 'body'), t = s.a.clone().lerp(s.b, 0.4);
      await X.head(t.x - 1.0, 0, t.z, [1, 0]); const q = X.turn('right', [1, 0, 0], [0, 0, 1]);
      await X.sweep('right', [t.x - 0.65, t.y, t.z - 0.6], [t.x - 0.65, t.y, t.z + 0.6], 260, [q, q]);
    }, nB).then(() => until(B, () => window.__proto.duel.me.dead, null, 4000));
    ok(dead, 'and one across the body kills');
  }
  for (const q of [A, B]) { leave(q); await q.close(); }
}

// ---------- fists (gore/punch.js) ----------
// X.fist(from, to, ms, closed): the right hand to `from`, the grip closed there (or not), then along to `to`
const FIST_HELP = `X.fist = async (from, to, ms = 90, closed = true) => {
  const c = window.__xr.controllers.right, body = window.__proto.playerBody;
  await X.press('right', 'squeeze', 0); await X.hand('right', from, [to[0] - from[0], 0, to[2] - from[2]]); await X.hand('right', from); await X.press('right', 'squeeze', closed ? 1 : 0); await X.frames(6);
  const p0 = { ...{ x: c.position.x, y: c.position.y, z: c.position.z } }, d = X.V(to).sub(X.V(from)).transformDirection(body.matrixWorld.clone().invert()).multiplyScalar(X.V(to).distanceTo(X.V(from))), t0 = performance.now();
  for (;;) { const k = Math.min(1, (performance.now() - t0) / ms); c.position.set(p0.x + d.x * k, p0.y + d.y * k, p0.z + d.z * k); await X.frames(1); if (k >= 1) break; }
  await X.frames(2); await X.press('right', 'squeeze', 0);
};`;
// ---------- loose things (phys/world.js) ----------
async function physChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of loose things are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) {
    await p.waitForFunction(() => window.__proto.armory && window.__proto.phys.on, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); await p.evaluate(FIST_HELP);
    await p.evaluate(() => { X.ph = window.__proto.phys; X.props = () => [...X.ph.things.values()].filter((T) => T.prop); X.t = (k) => X.ph.things.get(k); X.pos = (k) => X.t(k).mesh.position.toArray().map((v) => +v.toFixed(3)); X.key = (kind, mass, n = 0) => X.props().filter((T) => T.kind === kind && T.mass === mass)[n].key; });
  }
  await B.evaluate(() => X.head(-6, 0, 3, [1, 0]));
  await sleep(1500);
  const calm = await A.evaluate(() => X.props().filter((T) => T.mesh.position.distanceTo(T.home.p) > 0.02).map((T) => [T.key, T.kind, X.pos(T.key)]));
  ok(!calm.length, `left alone, the stacks stand (${JSON.stringify(calm)})`);
  const rest = (k, ms = 12000) => Promise.all([A, B].map((p) => until(p, (k) => !X.t(k).rb || X.t(k).rb.isSleeping(), k, ms)));
  const same = async (k) => { await rest(k); await sleep(400); const [a, b] = await Promise.all([A, B].map((p) => p.evaluate((k) => X.pos(k), k))); return { a, b, off: +Math.hypot(...a.map((v, i) => v - b[i])).toFixed(3) }; };
  // an open hand shoves the ball, and you stay where you are
  const ball = await A.evaluate(() => X.key('rubber', 0.9));
  const shove = await A.evaluate(async (k) => { const p = X.pos(k); await X.head(p[0], 0, p[2] + 0.75, [0, -1]); const r0 = window.__proto.rig.position.clone(); await X.fist([p[0], 0.2, p[2] + 0.4], [p[0], 0.2, p[2] - 0.05], 160, false); return { p, me: window.__proto.rig.position.distanceTo(r0) }; }, ball);
  let s = await same(ball);
  ok(Math.hypot(s.a[0] - shove.p[0], s.a[2] - shove.p[2]) > 0.4 && s.off < 0.05, `a hand rolls the ball away, to the same place for both (${JSON.stringify(s)}, you moved ${shove.me.toFixed(3)} m)`);
  // a crate: picked up, seen in A's hand by B, thrown at a dummy
  const small = await A.evaluate(() => X.key('wood', 3.8));
  const lift = await A.evaluate(async (k) => {
    const p = X.pos(k); await X.head(p[0], 0, p[2] + 0.62, [0, -1]);
    await X.hand('right', [p[0], p[1] + 0.3, p[2] + 0.2]); await X.hand('right', [p[0], p[1], p[2] + 0.13]); await X.press('right', 'squeeze', 1);
    const got = X.t(k).held.length; await X.hand('right', [p[0], 1.05, p[2] + 0.2]); await X.frames(30);
    return { got, y: X.pos(k)[1], from: p[1] };
  }, small);
  ok(lift.got === 1 && lift.y > lift.from + 0.15 && await until(B, ([k, y]) => Math.abs(X.t(k).mesh.position.y - y) < 0.06, [small, lift.y]), `a crate comes along in the hand, and B sees it there (${JSON.stringify(lift)})`);
  const thrown = await A.evaluate(async (k) => {
    const T = window.__proto.bodies.find((b) => b.ape?.id === 1), d = X.at(1, 'torso_L'), c = window.__xr.controllers.right; await X.head(d.x, 0, d.z + 1.3, [0, -1]); await X.hand('right', [d.x, 0.75, d.z + 1.15]); await X.press('right', 'squeeze', 1); { const h = window.__proto.hands.find((q) => q.squeeze); X.t(k).rb.setTranslation(h.pos, true); X.ph.take(X.t(k), h); } await X.frames(20);
    const z0 = c.position.z, t0 = performance.now(); for (;;) { const q = Math.min(1, (performance.now() - t0) / 110); c.position.z = z0 - 0.45 * q; await X.frames(1); if (q >= 1) break; } await X.press('right', 'squeeze', 0);
    const v = X.t(k).v.length(); await X.frames(60); return { v, hurt: T.ape.hurt ?? 0, stands: !!T.pinned, rocks: !!(T.stand || T.drive) };
  }, small);
  ok(thrown.v > 2 && thrown.hurt > 0, `thrown at a dummy it hurts it (${JSON.stringify(thrown)})`);
  s = await same(small); ok(s.off < 0.05, `and lies in the same place for both (${JSON.stringify(s)})`);
  // a heavy drum swung into another dummy knocks it over
  const over = await A.evaluate(async () => { const T = window.__proto.bodies.find((b) => b.ape?.id === 2), d = X.at(2, 'torso_L'), k = X.key('drum', 24), D = X.t(k); X.ph.take(D, window.__proto.hands[1]); window.__proto.release(window.__proto.hands[1], true); D.rb.setTranslation({ x: d.x, y: 0.5, z: d.z + 0.9 }, true); D.rb.setLinvel({ x: 0, y: 0.6, z: -5 }, true); await X.frames(70); return { pinned: T.pinned, y: X.at(2, 'head_R').y, hurt: T.ape.hurt, k }; });
  ok(!over.pinned && over.y < 0.45, `a flying drum knocks a dummy over (${JSON.stringify(over)})`);
  ok(await until(B, () => X.at(2, 'head_R').y < 0.45, null, 6000), 'on B\'s screen too');
  // standing on a crate, and a side that gives way
  const stand = await A.evaluate(async () => {
    const k = X.key('drum', 24, 2), p = X.pos(k), P = window.__proto; await X.hand('left', [p[0] - 1, 1.3, p[2] + 1]); await X.hand('right', [p[0] + 1, 1.3, p[2] + 1]); await X.head(p[0], 0.7, p[2], [0, -1]); await X.frames(50); const y = P.rig.position.y; await X.frames(60);
    return { y, later: P.rig.position.y, off: X.t(k).mesh.position.distanceTo(X.t(k).home.p) };
  });
  ok(Math.abs(stand.y - 0.56) < 0.03 && Math.abs(stand.later - stand.y) < 0.02 && stand.off < 0.05, `you stand on a drum (${JSON.stringify(stand)})`);
  // the seesaw goes down where you stand
  const see = await A.evaluate(async () => { const P = window.__proto, T = X.t(X.key('wood', 15)), p = T.mesh.position; await X.head(p.x + 0.85, 0.5, p.z, [0, -1]); await X.frames(110); const V = X.V, tip = (s) => T.mesh.localToWorld(V([s, 0, 0])).y; return { me: tip(1), other: tip(-1), feet: P.rig.position.y }; });
  ok(see.me < 0.1 && see.other > 0.35, `the seesaw goes down under you (${JSON.stringify(see)})`);
  await A.evaluate(() => X.head(2.0, 0, 5.6, [1, 0]));
  // a sword let go of over the stack lies on something, turned the same for both
  const drop = await A.evaluate(async () => { await X.take('sword'); await X.head(3.99, 0, 5.4, [0, -1]); await X.hand('right', [3.99, 1.0, 4.75]); await X.frames(5); const id0 = new Set(X.w.items.keys()); await X.press('right', 'squeeze', 0); return [...X.w.items.keys()].find((i) => !id0.has(i)); });
  await until(A, (i) => X.w.items.get(i)?.rest, drop, 12000); await sleep(800);
  const lies = await Promise.all([A, B].map((p) => p.evaluate((i) => { const it = X.w.items.get(i); return it ? [...it.mesh.position.toArray(), ...it.mesh.quaternion.toArray()].map((v) => +v.toFixed(3)) : null; }, drop)));
  ok(lies[0] && lies[1] && lies[0][1] > 0.005 && lies[0].every((v, i) => Math.abs(v - lies[1][i]) < 0.06), `a dropped sword tumbles to rest the same for both (${JSON.stringify(lies)})`);
  // a shot and a blast push things
  const shot = await A.evaluate(async () => { await X.take('pistol'); const k = X.key('wood', 11), p = X.pos(k); await X.head(p[0], 0, p[2] + 1.6, [0, -1]); await X.aim('right', [p[0], 0.45, p[2] + 1.2], p); await X.shoot(); await X.frames(20); return { k, p, q: X.pos(k), ammo: X.w.hands.R?.ammo }; });
  s = await same(shot.k); ok(Math.hypot(s.a[0] - shot.p[0], s.a[2] - shot.p[2]) > 0.01 && s.off < 0.05, `a bullet knocks a crate back (${JSON.stringify([shot, s])})`);
  const boom = await A.evaluate(async () => { const at = X.pos(X.key('wood', 11, 1)), was = X.props().map((T) => [T, T.mesh.position.clone()]); X.ph.blast(X.V([at[0], 0.1, at[2] + 0.4]), 2, true); let top = 0; for (let i = 0; i < 40; i++) { await X.frames(1); top = Math.max(top, ...X.props().map((T) => T.v.length())); } return { n: was.filter(([T, p]) => T.broken || T.mesh.position.distanceTo(p) > 0.1).length, top }; });
  ok(boom.n >= 4 && boom.top < 15, `a blast throws the stack about (${JSON.stringify(boom)})`);
  await Promise.all([A, B].map((p) => until(p, () => X.props().every((T) => !T.rb || T.rb.isSleeping()), null, 20000))); await sleep(1200);
  let ruin = [];
  const offs = async () => { const [a, b] = await Promise.all([A, B].map((p) => p.evaluate(() => X.props().map((T) => [T.key, !!T.broken, ...X.pos(T.key)])))), other = new Map(b.map((v) => [v[0], v])); ruin = [a, b].map((l) => l.filter((v) => v[1]).map((v) => v[0]).join()); return a.filter((v) => !v[1] && other.has(v[0])).map((v) => +Math.hypot(...v.slice(2).map((x, k) => x - other.get(v[0])[k + 2])).toFixed(3)); };
  let d = await offs(); ok(Math.max(...d) < 0.06, `after all that everything lies the same for both (${Math.max(...d)} m at most, ${d.filter((x) => x > 0.06).length} off)`);
  ok(ruin[0] === ruin[1], `and the same things are in pieces (${ruin.join(' / ')})`);

  // B comes in again: a fresh room, then everything as it lies for A
  await B.evaluate(() => { window.__proto.resetDummies(); X.back = X.props().every((T) => !T.broken && T.mesh.position.distanceTo(T.home.p) < 0.02); window.__mockSend(JSON.stringify({ op: 'event', code: 4, data: 1, targets: [1] })); });
  await sleep(2500); d = await offs();
  ok(await B.evaluate(() => X.back) && Math.max(...d) < 0.06 && ruin[0] === ruin[1], `someone who comes in late finds them as they lie (${Math.max(...d)} m at most, broken: ${ruin.join(' / ')})`);
  // B takes what A holds, A lets go, then B: it still has its weight
  const both = await (async () => {
    const k = await A.evaluate(async () => { const T = X.props().find((q) => q.mass < 5 && !q.broken); X.k = T.key; const h = window.__proto.hands.find((q) => q.handedness === 'left'); const p = T.mesh.position; await X.head(p.x, 0, p.z + 0.7, [0, -1]); await X.hand('left', p.toArray()); X.ph.take(T, h); await X.hand('left', [p.x, 0.7, p.z]); return T.key; });
    await sleep(400);
    await B.evaluate(async (k) => { const T = X.t(k), h = window.__proto.hands.find((q) => q.handedness === 'left'), p = T.mesh.position; await X.head(p.x, 0, p.z - 0.7, [0, 1]); await X.hand('left', p.toArray()); X.ph.take(T, h); await X.frames(3); }, k);
    await A.evaluate(() => X.ph.release(window.__proto.hands.find((q) => q.handedness === 'left'))); await sleep(600);
    await B.evaluate(() => X.ph.release(window.__proto.hands.find((q) => q.handedness === 'left'))); await rest(k); await sleep(1500);
    return Promise.all([A, B].map((p) => p.evaluate((k) => +X.pos(k)[1].toFixed(2), k)));
  })();
  ok(both.every((y) => y < 0.45) && Math.abs(both[0] - both[1]) < 0.06, `a crate that went from hand to hand falls (${both.join(', ')} m up)`);

  await A.evaluate(() => window.__proto.resetDummies());
  await sleep(300);
  ok(await A.evaluate(() => X.props().every((T) => T.mesh.position.distanceTo(T.home.p) < 0.02)), 'a reset puts everything back');
  const errs = await A.evaluate(() => X.ph.on); ok(errs, 'the engine ran through it all without an error');
  // ---- round two (Dec 27): what breaks, what lands on things, who sways ----
  const again = () => A.evaluate(() => { const N = window.__proto.G.NET; N.lookSeed = 3; window.__proto.resetDummies(); N.onReset(3); });
  await again();
  await sleep(1300);   // (a break right after a reset is taken for a late message)
  const smash = await A.evaluate(async () => {   // a war hammer comes down on a crate
    await X.press('right', 'squeeze', 0); await X.frames(10); await X.take('hammer'); const all = X.props().filter((T) => T.kind === 'wood' && T.mass === 11), T = all[0], p = X.pos(T.key);
    await X.head(p[0], 0, p[2] + 1.0, [0, -1]);
    const how = X.turn('right', [0, 0, -1], [1, 0, 0]);
    let n = 0; for (; n < 5 && !T.broken; n++) { const q = X.pos(T.key); await X.sweep('right', [q[0] - 0.75, 0.2, q[2] + 0.66], [q[0] + 0.5, 0.2, q[2] + 0.66], 170, [how, how]); await X.frames(12); }
    return { k: T.key, n, broken: !!T.broken, harm: T.harm, bits: X.ph.bits.length };
  });
  ok(smash.broken && smash.bits >= 6, `a hammer breaks a crate into boards (${JSON.stringify(smash)})`);
  ok(await until(B, (k) => X.t(k).broken && X.ph.bits.length >= 6, smash.k, 4000), 'and B sees it in pieces');
  await Promise.all([A, B].map((p) => until(p, () => X.props().every((T) => !T.rb || T.rb.isSleeping()), null, 20000))); await sleep(3000);
  d = await offs(); ok(Math.max(...d) < 0.08, `its boards lie the same for both (${Math.max(...d)} m at most of ${d.length})`);
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  const piece = await A.evaluate(async () => { const h = window.__proto.hands.find((q) => q.handedness === 'left'), T = X.ph.bits.filter((q) => !X.ph.bits.some((o) => o !== q && o.mesh.position.distanceTo(q.mesh.position) < 0.2) && X.w.rayWorld(q.mesh.position.clone().add(X.V([0, 0.03, 0])), X.V([0, 1, 0]), 2) > 1).sort((a, b) => a.mesh.position.distanceTo(X.V([3.9, 0, 5])) - b.mesh.position.distanceTo(X.V([3.9, 0, 5])))[0] ?? X.ph.bits[0], p = X.pos(T.key);   /* (one with nothing over it) */ await X.head(p[0] + 0.1, 0, p[2] + 0.5, [0, -1]); await X.hand('left', [p[0], p[1] + 0.2, p[2]]); await X.hand('left', [p[0], p[1] + 0.03, p[2]]); await X.press('left', 'squeeze', 1); const got = h.thing?.piece ?? null, near = X.ph.bits.map((q) => +q.mesh.position.distanceTo(h.pos).toFixed(2)).sort()[0], at = [h.pos.toArray(), p]; for (const y of [0.3, 0.5, 0.7]) { await X.hand('left', [p[0], y, p[2] + 0.1]); await X.frames(8); } const y = h.thing ? X.pos(h.thing.key)[1] : 0; await X.press('left', 'squeeze', 0); return { got, y, near, at }; });
  ok(piece.got && piece.y > 0.4, `a board can be picked up (${JSON.stringify(piece)})`);
  // a bit of meat stays on top of a crate, and falls when the crate goes
  const meat = await A.evaluate(async () => {
    const P = window.__proto, T = X.props().find((q) => q.mass === 26 && !q.broken), p = T.mesh.position; const n0 = new Set(P.bodies); P.gibbing.spawn(X.V([p.x + 0.05, p.y + 0.6, p.z + 0.05]), X.V([0, 0, 0])); const g = P.bodies.find((b) => !n0.has(b)) ?? P.gibbing.list.at(-1);
    await X.frames(110); const on = g.obj.position.y - T.mesh.position.y, slept = g.sleeping; T.owner = null; X.ph.hurt(T, 3); await X.frames(110); return { on, slept, later: g.obj.position.y, broken: !!T.broken };
  });
  ok(meat.on > 0.19 && meat.on < 0.3 && meat.broken && meat.later < 0.2, `a bit of meat lies on a crate, and falls when it breaks (${JSON.stringify(meat)})`);
  // a palm against a standing dummy: it sways and steps back; two hard ones and it is down, and gets up again
  await again(); await sleep(1500);
  const palm = await A.evaluate(async () => {
    const T = window.__proto.bodies.find((b) => b.ape?.id === 0), d = X.at(0, 'torso_L'), was = d.clone(); await X.head(d.x, 0, d.z + 0.8, [0, -1]);
    await X.fist([d.x, 0.36, d.z + 0.38], [d.x, 0.36, d.z + 0.1], 170, false); await X.frames(4); const lean = X.ph.apes.get(T)?.lean?.length() ?? 0; let sway = 0; for (let i = 0; i < 70; i++) { await X.frames(1); sway = Math.max(sway, Math.abs(T.drive?.a ?? 0)); } const e = X.at(0, 'torso_L'); return { lean, sway, moved: Math.hypot(e.x - was.x, e.z - was.z), z: e.z - was.z, up: e.y, hurt: T.ape.hurt ?? 0, held: T.primary != null };
  });
  ok(palm.sway > 0.01 && palm.z < 0.01 && !(palm.hurt > 0), `a palm makes a dummy sway (${JSON.stringify(palm)})`);
  const down = await A.evaluate(async () => { const P = window.__proto, T = P.bodies.find((b) => b.ape?.id === 0), A = X.ph.apes.get(T); A.lean = X.V([0, 0, -90]); A.leanAt = A.parts[0]; A.byMe = true; await X.frames(60); const low = X.at(0, 'head_R').y; return { low }; });
  ok(down.low < 0.45, `pushed too hard it goes over (${JSON.stringify(down)})`);
  ok(await until(A, () => X.at(0, 'head_R').y > 0.52, null, 15000), 'and gets back up');
  ok(await until(B, () => X.at(0, 'head_R').y > 0.5, null, 8000), 'for B too');
  // a part so thin that all its points lie in one plane is solid too (it used to switch the whole engine off)
  const thin = await A.evaluate(async () => { const P = window.__proto, b = P.bodies.find((x) => x.ape?.id === 1), L = X.ph.apes.get(b)?.rag.links[0] ?? b.rag.links[0], keep = L.samples; await X.head(b.obj.position.x + 0.9, 0, b.obj.position.z, [-1, 0]); L.samples = keep.slice(0, 5).map((s, i) => X.V([i * 0.02, 0, (i % 2) * 0.03]));
    P.ragFromNodes?.(b); const A0 = X.ph.apes.get(b); if (A0) { A0.rag = null; } await X.frames(12); L.samples = keep; return { on: X.ph.on, solid: !!X.ph.apes.get(b)?.parts.length }; });
  ok(thin.on && thin.solid, `a paper-thin slice doesn't stop the engine (${JSON.stringify(thin)})`);
  // the lobby has things of its own; B stays and its things are not touched
  const room = await A.evaluate(async () => { await window.__proto.G.setMap('lobby'); await X.frames(80); return { n: X.props().length, keys: X.props().map((T) => T.key), off: Math.max(...X.props().map((T) => T.mesh.position.distanceTo(T.home.p))) }; });
  ok(room.n === 12 && room.keys.every((k) => k < -100) && room.off < 0.03, `the lobby has its own loose things (${JSON.stringify({ n: room.n, off: room.off })})`);
  ok(await A.evaluate(() => X.ph.on) && await B.evaluate(() => X.ph.on), 'and still no error');
}
async function punchChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the punching checks are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  if (process.env.PUNCH_ONLY !== 'bonegrin') await punchApes(browser, iwer, until);
  if (process.env.PUNCH_ONLY !== 'apes') for (const [map, name] of [['lair', 'Bonegrin'], ['crypt', 'Gravetail']]) await punchBonegrin(browser, iwer, until, map, name);
}
async function punchApes(browser, iwer, until) {
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); await p.evaluate(FIST_HELP); }
  const nr = (p) => p.evaluate(() => window.__net.net.myNr), nB = await nr(B);
  await B.evaluate(() => X.head(2.6, 0, 3.4, [-1, -1]));
  // a dummy: an open hand and a slow fist do nothing, a fast fist rocks it on both screens
  const at = (id, part, closed, ms, n = 1) => A.evaluate(async ([id, part, closed, ms, n]) => {
    const T = window.__proto.bodies.find((b) => b.ape?.id === id && b.pieces.some((p) => p.name === part)), h0 = T.ape.hurt ?? 0, h = X.at(id, part);
    await X.head(h.x, 0, h.z + 0.75, [0, -1]);
    const log = [];
    for (let i = 0; i < n && !T.ape.dead; i++) { const p = X.at(id, part), was = T.ape.hurt ?? 0; await X.fist([p.x + 0.03, p.y, h.z + 0.5], [p.x + 0.03, p.y, p.z + 0.02], ms, closed); log.push(+((T.ape.hurt ?? 0) - was).toFixed(2)); }
    return { hurt: (T.ape.hurt ?? 0) - h0, rocks: !!(T.stand || T.drive), dead: !!T.ape.dead, log };
  }, [id, part, closed, ms, n]);
  const open = await at(1, 'head_R', false, 90), slow = await at(1, 'head_R', true, 700);
  ok(!open.hurt && !slow.hurt, 'an open hand or a slow fist does not hurt a dummy');
  // how much blood is on a right hand: yours, or player n's
  const RED = (n) => { const st = (n ? window.__net.remotes.players.get(n)?.ape?.handMeshes.R : window.__proto.playerApe.sides.R.palm)?.userData.stain; let t = 0; if (st) for (let i = 0; i < st.a.count; i++) t += st.a.getX(i) / st.a.count; return t; };
  const clean = await A.evaluate(RED, 0);
  const rockB = until(B, () => ['stand', 'drive', 'netHeld'].some((k) => window.__proto.bodies.find((b) => b.ape?.id === 1)?.[k]), null, 15000), hit = await at(1, 'head_R', true, 90);
  ok(hit.hurt > 0.25 && hit.hurt < 1 && hit.rocks && await rockB, `one punch in the face counts once and rocks the dummy, on both screens (${JSON.stringify(hit)})`);
  const one = await A.evaluate(RED, 0);
  const gone = await at(1, 'head_R', true, 90, 14);
  ok(gone.dead && await until(B, () => X.dummy(1).every((b) => b.dead)), `enough punches kill it, on both screens (${gone.log.join(', ')})`);
  const fist = [await A.evaluate(RED, 0), await B.evaluate(RED, await nr(A))];
  ok(clean < 0.02 && one > clean && fist[0] > one && fist[1] > 0.01, `blood builds up on the fist punch by punch, and B sees it (${[clean, one, fist[0]].map((v) => v.toFixed(3)).join(', ')}; on B's screen ${fist[1].toFixed(3)})`);
  // it lies there: a punch knocks it on, and both see it in the same place
  await sleep(2500);
  const away = await A.evaluate(async () => {
    const T = window.__proto.bodies.find((b) => b.ape?.id === 1), h = X.at(1, 'torso_L');
    await X.head(h.x, 0, h.z + 0.6, [0, -1]); const p = X.at(1, 'torso_L'); let top = 0; const w = setInterval(() => { top = Math.max(top, ...T.rag.links.map((l) => l.v.length())); }, 4);
    await X.fist([p.x, p.y + 0.35, p.z + 0.2], [p.x, p.y, p.z], 80); clearInterval(w);
    return { top, y: p.y };
  });
  await sleep(3000);
  const lie = await Promise.all([A, B].map((p) => p.evaluate(() => X.at(1, 'torso_L').toArray())));
  ok(away.top > 1 && away.top < 10 && Math.hypot(...lie[0].map((v, i) => v - lie[1][i])) < 0.1, `a loose body is knocked away and lies in the same place for both (${away.top.toFixed(1)} m/s)`);
  // hard punches on another dummy's arm: the bone breaks, on both screens, and the arm stays on
  const BROKE = () => window.__proto.bodies.find((b) => b.ape?.id === 2)?.ape.joints.some((j) => j.kind === 'break' && j.intact) ?? false;
  let blows = 0;
  while (blows < 4 && !(await A.evaluate(BROKE))) { await at(2, 'forearm_R', true, 70); blows++; }
  ok(await A.evaluate(BROKE) && await until(B, BROKE), `a hard punch on the arm breaks the bone and the arm stays on, on both screens (blow ${blows})`);
  ok(await until(A, () => { const b = window.__proto.bodies.find((q) => q.ape?.id === 2 && q.pieces.some((p) => p.kind === 'torso')); return b.ape.broken?.R && b.drive?.t > 1 && b.drive.L === b.rag.linkByPiece.get(b.pieces.find((p) => p.kind === 'torso')) && b.pieces.some((p) => p.name === 'hand_R'); }, null, 20000), 'it feels that: it gets away from you, the broken arm hanging');
  // B in the face, until B is dead; a hand held out beside them does not count
  await A.evaluate(() => X.head(-0.4, 0, 3.6, [1, 0]));
  await B.evaluate(async () => { await X.head(0.35, 0, 3.6, [-1, 0]); window.__xr.controllers.left.position.set(-0.3, 1.2, 0.4); window.__xr.controllers.right.position.set(0.3, 1.2, 0.4); window.__proto.duel.me.safe = 0; await X.frames(6); });
  await sleep(700);
  let n = 0, gashes = 0; const hp = [];
  for (; n < 12 && !(await B.evaluate(() => window.__proto.duel.me.dead)); n++) {
    await A.evaluate(async (nr) => { const s = X.w.shapesOf(nr).find((x) => x.part === 'head'); if (!s) return; const t = s.a.clone(), e = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])), d = t.clone().sub(e).setY(0).normalize(); await X.fist(t.clone().addScaledVector(d, -0.5).toArray(), t.toArray(), 90); }, nB);
    await sleep(250);
    hp.push(await B.evaluate(() => Math.round(window.__proto.duel.me.hp)));
    await B.evaluate(() => { if (!window.__proto.duel.me.dead) return X.head(0.35, 0, 3.6, [-1, 0]); });
  }
  const body = await Promise.all([A, B].map((p) => until(p, () => window.__proto.bodies.some((b) => b.ape?.id >= 700000 && b.ape.dead && b.pieces.length > 8), null, 4000)));
  ok(hp[0] < 95 && hp[0] > 65 && n >= 4 && n < 11 && body.every(Boolean), `punches in the face kill another player, who drops whole (health after each: ${hp.join(', ')})`);
  ok(await until(B, () => !window.__proto.duel.me.dead && window.__proto.duel.me.hp === 100, null, 8000), 'and is back a few seconds later');
  await A.evaluate(() => { window.__proto.resetDummies(); window.__net.G.NET.onReset(window.__net.G.NET.lookSeed); });
  // the Arena: a match, A punches B
  for (const p of [A, B]) { await p.evaluate(() => window.__proto.setMap('arena')); await until(p, () => window.__proto.arena && window.__net.net.map === 'arena' && window.__net.net.joined, null, 120000); }
  const [aA, aB] = [await nr(A), await nr(B)], M = aA < aB ? A : B;
  await until(M, () => X.d.game.ph === 'vote', null, 20000);
  await M.evaluate(() => X.d.setPhase('match', 300, { m: 0, votes: {}, bg: -1, fr: null }));
  await until(A, () => X.d.area === X.d.maps[0]); await until(B, () => X.d.area === X.d.maps[0]);
  await sleep(3500);
  const spot = await A.evaluate(() => { const s = X.d.area.spawns[0]; return [s.x, s.y, s.z]; }), in2 = Math.hypot(spot[0], spot[2]), dir = [-spot[0] / in2, -spot[2] / in2];
  await A.evaluate(([s, d]) => X.head(...s, d), [spot, dir]);
  await B.evaluate(async ([s, d]) => { window.__xr.controllers.left.position.set(-0.3, 1.2, 0.4); window.__xr.controllers.right.position.set(0.3, 1.2, 0.4); await X.head(s[0] + d[0] * 0.75, s[1], s[2] + d[1] * 0.75, [-d[0], -d[1]]); }, [spot, dir]);
  await sleep(700);
  await A.evaluate(async (nr) => { const s = X.d.shapesOf(nr).find((x) => x.part === 'head'); if (!s) return; const t = s.a.clone(), e = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])), d = t.clone().sub(e).setY(0).normalize(); await X.fist(t.clone().addScaledVector(d, -0.5).toArray(), t.toArray(), 90); }, aB);
  await sleep(300);
  const ahp = await B.evaluate(() => X.d.me.hp);
  ok(ahp < 95 && ahp > 65, `a punch in an Arena match takes health (${Math.round(ahp)} left)`);
  for (const q of [A, B]) { leave(q); await q.close(); }
}
// ---------- the computer Bonegrin's limp (baboon/limp.js) ----------
async function limpChecks(browser) {
  const C = await openClient(browser, 'C', '?map=baboon&monstermap=lair');
  await C.waitForFunction(() => window.__proto.baboon?.ai.m?.root.visible, null, { timeout: 120000 });
  const got = await C.evaluate(() => {
    // it runs on its own clock here: 60 steps a second, the ape held in front of it or out of its sight
    const g = window.__proto.baboon, ai = g.ai, cam = window.__net.G.camera, V = ai.pos.constructor, dt = 1 / 60, was = cam.position.clone(), w = new V();
    const run = (secs, chase) => {
      const o = { surge: 0, n: 0, went: 0, miss: 0, down: 0, headMin: 9, headMax: 0, jump: 0, bad: 0 }, prev = ai.pos.clone(), head = ai.m.model.getObjectByName('Head'), h0 = new V(), h1 = new V();
      let first = true;
      for (let i = 0; i < secs / dt; i++) {
        if (chase) { ai.state = 'run'; ai.lostT = 0; ai.t = Math.min(ai.t, 0.5); ai.stuck = 0; ai.ballT = 9; cam.position.set(ai.pos.x + Math.sin(i * dt * 0.7) * 6, 1, ai.pos.z + Math.cos(i * dt * 0.7) * 6); }
        else cam.position.set(0, 60, 0);
        cam.updateMatrixWorld(true);
        g.debug.stepAI(dt);
        o.n++; o.surge += ai.m.surge; o.went += Math.hypot(ai.pos.x - prev.x, ai.pos.z - prev.z); prev.copy(ai.pos);
        head.getWorldPosition(h1); if (!isFinite(h1.x + h1.y + h1.z)) o.bad++;
        o.headMin = Math.min(o.headMin, h1.y - ai.pos.y); o.headMax = Math.max(o.headMax, h1.y - ai.pos.y);
        if (!first) o.jump = Math.max(o.jump, h1.distanceTo(h0)); first = false; h0.copy(h1);
        for (const l of ai.m.limbs) if (l.hand && l.plant && !l.sw && ai.state !== 'notice') { ai.m.model.getObjectByName(l.k + '_Hand').getWorldPosition(w); o.down++; o.miss += Math.hypot(w.x - l.cur.x, w.z - l.cur.z); }
      }
      return { surge: +(o.surge / o.n).toFixed(2), speed: +(o.went / secs).toFixed(2), miss: +(o.miss / Math.max(1, o.down)).toFixed(3), headMin: +o.headMin.toFixed(2), headMax: +o.headMax.toFixed(2), jump: +o.jump.toFixed(2), bad: o.bad };
    };
    ai.state = 'walk'; ai.t = 0; ai.alert = 0;
    const walk = run(60, false);
    // the chase in the open, round in a circle: nothing in the way for a while, and no walls in its map of the ground
    const walls = g.map.colliders.splice(0), nav = g.map.nav, { toward } = nav; nav.toward = (p, x, z, _dt, out) => out.set(x - p.x, 0, z - p.z); ai.pos.set(0, 0, -8); ai.vel.set(0, 0, 0); ai.jump = null; ai.m.teleport();
    const chase = run(120, true);   // (long enough that a few hard turns do not decide it)
    nav.toward = toward; g.map.colliders.push(...walls); cam.position.copy(was);
    return { walk, chase };
  });
  ok(got.walk.speed > 0.5 && got.walk.headMax - got.walk.headMin > 0.2 && got.walk.headMin > 0.4 && got.walk.miss < 0.06 && !got.walk.bad, `Bonegrin limps about: it gets somewhere, its body heaves, its head stays off the ground, its hands stay where they are planted (${JSON.stringify(got.walk)})`);
  ok(got.chase.speed > 3.3 && got.chase.speed < 3.9 && got.chase.headMin > 0.4 && got.chase.miss < 0.12 && got.chase.jump < 0.35 && !got.chase.bad, `its chase lurches but is as fast on average as the smooth one was (3.6 m/s round this circle), and nothing jumps (${JSON.stringify(got.chase)})`);
  leave(C); await C.close();
}

// ---------- living dummies react to hits (gore/react.js) ----------
async function reactChecks(A, B) {
  const until = (p, f, arg, ms = 60000) => p.waitForFunction(f, arg, { timeout: ms }).then(() => true, () => false);
  for (const p of [A, B]) await p.evaluate(() => {
    const P = window.__proto, V = P.G.camera.position.constructor;
    window.R = {
      body: (id) => P.bodies.find((b) => b.ape?.id === id && b.pieces.some((p) => p.kind === 'torso')),
      // a stab from the front at (x, y) of the dummy
      stab: (id, x, y, k) => { const b = R.body(id), tp = b.pieces.find((p) => p.name === (Math.abs(x) > 0.25 ? 'upperarm_' : 'torso_') + (x > 0 ? 'L' : 'R')); b.obj.updateMatrixWorld(true); const o = tp.node.localToWorld(new V(x, y, 0.5).sub(tp.kit.center)), d = new V(0, 0, -1).transformDirection(tp.node.matrixWorld), h = P.flesh.ray(o, d, 1, 0); if (h?.T !== b) return false; P.wounds.stabbed(b, h.tp, h.hole, h.n, k, d); return true; },
      at: (id) => R.body(id).obj.position.toArray(),
      palm: (id) => { const b = R.body(id), w = b.ape.re.spots.at(-1), at = w.tp.node.localToWorld(w.hole.clone()); return Math.min(...['L', 'R'].filter((s) => s !== w.tp.side || w.tp.kind === 'torso').map((s) => { const p = b.pieces.find((q) => q.name === 'hand_' + s); return p ? p.node.getWorldPosition(new V()).distanceTo(at) : 9; })); },
    };
  });
  const far = (a, b) => Math.hypot(a[0] - b[0], a[2] - b[2]), at = (p, id) => p.evaluate((i) => R.at(i), id);
  const s0 = await at(A, 0), s1 = await at(A, 1), s2 = await at(A, 2);
  ok(await A.evaluate(() => R.stab(0, 0.05, 0.3, 0.1)), 'A stabs a dummy in the chest');
  ok(await until(A, () => R.body(0).drive && R.palm(0) < 0.14), 'its hand goes to the wound');
  ok(await until(B, () => R.body(0).ape.re && R.palm(0) < 0.16), 'and on B\'s screen too');
  ok(await until(A, () => R.body(0).ape.re.left < 1.2 && !R.body(0).ape.re.down), 'it limps away');
  const w0 = await at(A, 0);
  ok(far(w0, s0) > 0.8, `it got ${far(w0, s0).toFixed(2)} m away`);
  await sleep(700);
  const [pA, pB] = await Promise.all([at(A, 0), at(B, 0)]);
  ok(far(pA, pB) < 0.35, `B sees it in the same place (${far(pA, pB).toFixed(2)} m apart)`);
  // B hurts the one that A's screen moves: it goes down there, and everyone sees that
  await B.evaluate(() => { R.stab(0, -0.1, 0.42, 1); });
  ok(await until(A, () => R.body(0).ape.re.down && R.body(0).drive?.pitch > 0.9), 'hurt again, by B this time, it goes down on its belly');
  const c0 = await at(A, 0);
  ok(await until(A, (p) => { const q = R.at(0); return Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.5; }, c0), 'and drags itself on');
  // both at the same moment
  await Promise.all([A, B].map((p) => p.evaluate(() => { R.stab(1, 0.05, 0.3, 0.2); })));
  await sleep(1500);
  const who = await Promise.all([A, B].map((p) => p.evaluate(() => !!R.body(1).drive)));
  ok(who[0] !== who[1], `hurt by both at once, one of them moves it (${who})`);
  // an arm torn off
  await A.evaluate(() => { const P = window.__proto, b = R.body(2), n = (k) => b.pieces.find((p) => p.name === k); P.ripApe(b, null, null, n('upperarm_L'), n('torso_L')); });
  ok(await until(A, () => R.body(2).drive && R.body(2).ape.re.down), 'an arm torn off: it falls and then crawls');
  ok(await until(A, (p) => { const q = R.at(2); return Math.hypot(q[0] - p[0], q[2] - p[2]) > 0.6; }, s2, 90000), 'on the arm it has left');
  // whoever moved them leaves: the other one takes over
  leave(A); await A.close();
  ok(await until(B, () => R.body(0).drive || R.body(0).ape.dead), 'A leaves the room: B moves what A moved');
  await B.evaluate(() => { for (const i of [0, 2]) { const r = R.body(i)?.ape.re; if (r) { r.bled = 33; r.open = true; r.down = true; } } });
  ok(await until(B, () => [0, 2].some((i) => R.body(i).ape.dead)), 'with open wounds it bleeds out in the end');
  leave(B); await B.close();
}

async function punchBonegrin(browser, iwer, until, map, name) {
  // alone with the computer Bonegrin: a hard punch staggers him, a second right after does not, he comes on
  const C = await openClient(browser, 'C', `?map=baboon&monstermap=${map}`, iwer);
  await until(C, () => window.__proto.baboon?.ai.m?.root.visible, null, 120000); await enterVR(C); await C.evaluate(FIST_HELP);
  const bone = await C.evaluate(async () => {
    const g = window.__proto.baboon, ai = g.ai, out = [];
    const stand = ai.pos.clone(); ai.state = 'idle'; ai.t = 0;
    const pin = setInterval(() => { if (ai.state !== 'hurt') { ai.pos.copy(stand); ai.vel.set(0, 0, 0); } }, 2);   // (he waits for the fist)
    for (let i = 0; i < 2; i++) {
      const e = () => ai.m.eyeWorld(X.V([0, 0, 0]));
      let p = e(); const f = X.V([Math.sin(ai.yaw), 0, Math.cos(ai.yaw)]), h = p.clone().addScaledVector(f, 0.85);
      await X.head(h.x, 0, h.z, [-f.x, -f.z]);
      ai.state = i ? 'idle' : 'attack'; ai.t = 0; if (!i) ai.attack = { side: 'R', t: -9 };
      await X.frames(i ? 1 : 25);   // (Gravetail's head comes up with its body: where it ends up)
      p = e(); const eye = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])), d = p.clone().sub(eye).setY(0).normalize(), was = ai.pos.clone();
      await X.fist(p.clone().addScaledVector(d, -0.55).toArray(), p.clone().addScaledVector(d, 0.05).toArray(), 90);
      out.push({ state: ai.state, hurtT: +ai.hurtT.toFixed(2), back: +ai.pos.distanceTo(was).toFixed(2), alert: ai.alert });
    }
    clearInterval(pin);
    const t0 = performance.now(); while (['hurt', 'idle', 'look'].includes(ai.state) && performance.now() - t0 < 6000) await X.frames(1);
    out.push(ai.state, g.dead, stand.toArray());
    return out;
  });
  ok(bone[0].state === 'hurt' && bone[1].state !== 'hurt' && bone[1].hurtT < bone[0].hurtT, `a hard punch makes ${name} stagger, not twice in a row, and he comes on (${JSON.stringify(bone)})`);
  leave(C); await C.close();
}

// Bonegrin mode's maps and monsters: the wheel puts everybody on the same map (a late one too), and whoever is picked
// is the monster they bought, on every screen, tears apes apart as it and is paid for it
async function monsterChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the monster checks are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, '?map=baboon&monstermap=crypt&prices=1', iwer)));
  for (const p of [A, B]) { await until(p, () => { try { return !!window.__proto.baboon && window.__proto.currentMap === 'baboon'; } catch { return false; } }, null, 120000); await enterVR(p); }
  const bought = await B.evaluate(() => { const W = window.__net.G.wallet, [bone, grave] = window.__net.G.lobby.beasts.stands.map((s) => s.m), no = W.buy(grave); W.earn(200); return [no, W.buy(grave), W.equip(grave), W.coins, W.equipped.id, W.buy(bone)].join(); });
  ok(bought === 'false,true,true,0,gravetail,false', `B earns the coins, buys Gravetail and equips it (${bought})`);
  const nB = await B.evaluate(() => window.__net.net.myNr), nA = await A.evaluate(() => window.__net.net.myNr);
  const mapWheel = await until(A, () => window.__proto.baboon.game.ph === 'map', null, 20000), after = await until(A, () => window.__proto.baboon.game.ph === 'spin', null, 20000);
  const where = (p) => p.evaluate(() => { const P = window.__proto, g = P.baboon; return [g.map.id, P.colliders === g.map.colliders, g.maps.filter((m) => m.group.visible).map((m) => m.id).join('+')].join(); });
  await sleep(600);
  ok(mapWheel && after && await where(A) === 'crypt,true,crypt' && await where(B) === 'crypt,true,crypt', `the map wheel, then everybody is in the crypt (A ${await where(A)}, B ${await where(B)})`);
  const master = await A.evaluate(() => { const r = window.__net.G.NET.roster(); return r.master === r.me; }) ? A : B;   // (its word counts)
  const start = (nr) => master.evaluate((n) => window.__proto.baboon.debug.setPhase('round', 170, { order: [1, 2], pick: n, dead: new Set(), win: null }), nr);
  const seenAs = (p, nr) => p.evaluate((n) => { const m = window.__proto.baboon.debug.remoteMonsters.get(n); return m ? `${m.monster.id}${m.root.visible ? '' : ' hidden'}` : 'none'; }, nr);
  await start(nB);
  await until(B, () => window.__proto.baboon.iAmBaboon); await until(A, (n) => window.__proto.baboon.debug.remoteMonsters.get(n)?.monster.id === 'gravetail', nB);
  const mine = await B.evaluate(() => { const g = window.__proto.baboon; return `${g.debug.monster.monster.id} ${window.__proto.playerBody.scale.x} ${window.__net.G.playerForm.height}`; });
  ok(mine === 'gravetail 1.6 1.2' && await seenAs(A, nB) === 'gravetail', `B is picked: it plays as Gravetail (${mine}) and A sees Gravetail (${await seenAs(A, nB)})`);
  // the tail whip: hold a trigger to aim, let go to strike; one death, then 20 s until the next
  await A.evaluate(() => X.head(1.2, 0.2, 8.6, [0, 1])); await B.evaluate(() => X.head(1.2, 0, 12.2, [0, -1])); await sleep(1200);
  const kills0 = await B.evaluate(() => window.__proto.baboon.game.dead.size);
  const aimAt = (yaw) => B.evaluate(async ([y, nA]) => {
    const G = window.__proto.G, W = window.__proto.baboon.debug.whip, h = G.hands.find((o) => o.handedness === 'right'), c = window.__xr.controllers.right, eye = G.camera.getWorldPosition(X.V([0, 0, 0]));
    await X.hand('right', [eye.x + 0.3, eye.y - 0.2, eye.z - 0.4]);
    const p = window.__net.remotes.players.get(nA), to = p.head.position.clone().add(p.group.position); to.y -= 0.3; to.sub(h.ctrl.getWorldPosition(X.V([0, 0, 0])));   // at A's chest, turned aside by y
    const e = new h.ctrl.rotation.constructor(Math.atan2(to.y, Math.hypot(to.x, to.z)), Math.atan2(-to.x, -to.z) + y - G.rig.rotation.y, 0, 'YXZ'), q = h.ctrl.quaternion.clone().setFromEuler(e); c.quaternion.set(q.x, q.y, q.z, q.w); await X.frames(3);
    await X.press('right', 'trigger', 1); await new Promise((d) => setTimeout(d, 900)); await X.frames(3);
    return [W.aim?.nr ?? -1, W.line.visible, +(window.__proto.baboon.debug.monster.tail.up).toFixed(1), Math.round(W.cooldown)];
  }, [yaw, nA]);
  const letGo = () => B.evaluate(() => X.press('right', 'trigger', 0));
  const aside = await aimAt(1.2);
  await B.evaluate(() => X.press('right', 'squeeze', 1)); await B.evaluate(() => X.press('right', 'squeeze', 0)); await letGo();
  const calledOff = await B.evaluate(() => window.__proto.baboon.debug.whip.cooldown);
  const on = await aimAt(0), risen = await until(A, (n) => window.__proto.baboon.debug.remoteMonsters.get(n)?.tail.up > 0.6, nB, 4000);
  ok(aside[0] === 0 && aside[1] && calledOff === 0 && on[0] === nA && on[2] > 0.6 && risen, `the tail is aimed: beside A it marks nobody, closing the grip calls it off, on A it locks, and A sees it rise (${aside}; ${calledOff}; ${on}; ${risen})`);
  await letGo();
  const cd = await B.evaluate(() => window.__proto.baboon.debug.whip.cooldown);
  const whipped = await until(A, () => window.__proto.baboon.dead, null, 5000);
  const again = await aimAt(0); await letGo();
  const kills1 = await B.evaluate(() => window.__proto.baboon.game.dead.size);
  ok(whipped && kills1 - kills0 === 1 && !again[1] && cd > 10 && cd <= 20, `let go: the tail kills A, and it is not ready again (${whipped}, ${kills1 - kills0} dead, aiming again shows ${again[1]}, ${cd.toFixed(1)} s to go)`);
  await until(A, () => window.__net.G.wallet.coins === 60, null, 9000);
  // a new round: the tail is fresh; into the safe zone it does nothing
  await start(nB); await until(A, () => !window.__proto.baboon.dead); await until(B, () => window.__proto.baboon.iAmBaboon);
  await A.evaluate(() => { const S = window.__proto.baboon.map.safe; return X.head(S.x, 0.2, S.z - S.r + 0.6, [0, -1]); });
  await B.evaluate(() => { const S = window.__proto.baboon.map.safe; return X.head(S.x, 0, S.z - S.r - 1.5, [0, 1]); }); await sleep(1200);
  const safeAim = await aimAt(0); await letGo(); await sleep(900);
  ok(safeAim[0] === 0 && safeAim[1] && !await A.evaluate(() => window.__proto.baboon.dead), `the tail can't kill in the safe zone (${safeAim})`);
  // it picks A up by the head and the body and pulls
  await A.evaluate(() => X.head(1.2, 0, 11, [0, 1])); await B.evaluate(() => X.head(1.2, 0, 12.2, [0, -1]));
  await sleep(1500);
  const rip = await B.evaluate(async (n) => {
    const p = window.__net.remotes.players.get(n), g = window.__proto.baboon.debug, hd = p.head.position.clone().add(p.group.position);
    await X.hand('right', [hd.x, hd.y + 0.02, hd.z]); await X.press('right', 'squeeze', 1);
    const R = g.holds.get(n)?.parts.R; await X.frames(6);
    const b = p.head.position.clone().add(p.group.position);
    await X.hand('left', [b.x, b.y - 0.42, b.z]); await X.press('left', 'squeeze', 1);
    const L = g.holds.get(n)?.parts.L, c = window.__xr.controllers.right;
    for (let i = 0; i < 14; i++) { c.position.y += 0.03; await X.frames(1); }
    return [R, L].join();
  }, nA);
  const died = await until(A, () => window.__proto.baboon.dead, null, 5000);
  for (const side of ['left', 'right']) await B.evaluate((s) => X.press(s, 'squeeze', 0), side);
  ok(died && /head|body/.test(rip), `Gravetail tears A apart (${rip})`);
  const paid = await until(B, () => window.__net.G.wallet.coins === 110, null, 9000), paidA = await until(A, () => window.__net.G.wallet.coins === 70, null, 3000);
  ok(paid && paidA, `the round pays: Gravetail 10 + 15 for the kill + 30 for winning, the torn ape 10, twice (${await B.evaluate(() => window.__net.G.wallet.coins)}, ${await A.evaluate(() => window.__net.G.wallet.coins)})`);
  // the other way round: A has only Bonegrin
  await start(nA);
  await until(B, (n) => window.__proto.baboon.debug.remoteMonsters.get(n), nA);
  ok(await seenAs(B, nA) === 'bonegrin' && await B.evaluate(() => !window.__proto.baboon.iAmBaboon && window.__proto.playerBody.scale.x === 1), `A is picked: it is Bonegrin, and B is an ape again (${await seenAs(B, nA)})`);
  // someone who comes in the middle of a round, alone on another map a moment ago
  const C = await openClient(browser, 'C', '?map=baboon&monstermap=lair', iwer);
  await until(C, () => { try { return window.__proto.baboon?.game.ph === 'round'; } catch { return false; } }, null, 120000);
  await sleep(500);
  ok(await where(C) === 'crypt,true,crypt' && await until(C, (n) => window.__proto.baboon.debug.remoteMonsters.get(n)?.monster.id === 'bonegrin', nA, 6000), `someone who joins in the middle is on the round's map and sees its monster (${await where(C)})`);
  for (const p of [A, B, C]) { leave(p); await p.close(); }
}

// the fruit on its stand in the playground: B eats it, A sees Bonegrin and is torn apart by it, it is killed, it wears off
async function fruitChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of the playground\'s fruit are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const [A, B] = [await openClient(browser, 'A', undefined, iwer), await openClient(browser, 'B', undefined, iwer)];
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory?.debug.hunt, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP); }
  const until = (p, fn, arg = null, ms = 8000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const nr = (p) => p.evaluate(() => window.__net.net.myNr), nA = await nr(A), nB = await nr(B);
  await A.evaluate(() => X.head(-0.4, 0, 3.2, [1, 0]));
  const eat = () => B.evaluate(async () => {
    const i = X.w.pads.findIndex((p) => p.kind === 'fruit'), p = X.w.pads[i].pos, me = window.__proto.G.camera;
    if (X.w.pads[i].t > 0) return 'none there';
    await X.head(p.x - 0.55, 0, p.z, [1, 0]); await X.hand('right', [p.x - 0.35, p.y + 0.6, p.z]); await X.hand('right', [p.x, p.y + 0.42, p.z]); await X.press('right', 'squeeze', 1);
    const got = X.w.hands.R?.kind, e = me.getWorldPosition(X.V([0, 0, 0]));
    await X.hand('right', [e.x, e.y - 0.1, e.z]); await X.press('right', 'squeeze', 0);
    return got;
  });
  const got = await eat();
  const big = await until(B, () => X.w.hunt.on && window.__proto.duel.me.hp === X.w.BONE.hp && window.__proto.playerBody.scale.x > 1.5, null, 5000), sees = await until(A, (n) => X.w.hunt.remoteMonsters.has(n) && X.w.pads.find((p) => p.kind === 'fruit').t > 0, nB, 6000);
  ok(got === 'fruit' && big && sees, `B eats the fruit off its stand and is Bonegrin (${got}); A sees the monster and an empty stand`);
  // it takes A in both hands and pulls
  await B.evaluate(() => X.head(0.6, 0, 3.2, [-1, 0]));
  await A.evaluate(() => { window.__proto.duel.me.safe = 0; });
  await sleep(1200);
  const rip = await B.evaluate(async (n) => {
    const p = window.__net.remotes.players.get(n), hd = p.head.position.clone(), out = {};
    await X.hand('right', [hd.x, hd.y + 0.02, hd.z]); await X.press('right', 'squeeze', 1);
    out.R = X.w.hunt.holds.get(n)?.parts.R;
    await X.frames(6);
    const b = p.head.position.clone().add(p.group.position);
    await X.hand('left', [b.x, b.y - 0.42, b.z]); await X.press('left', 'squeeze', 1);
    out.L = X.w.hunt.holds.get(n)?.parts.L;
    const c = window.__xr.controllers.right;
    for (let i = 0; i < 14; i++) { c.position.y += 0.03; await X.frames(1); }
    return out;
  }, nA);
  const ripped = await until(A, () => window.__proto.duel.me.dead, null, 4000);
  for (const side of ['left', 'right']) await B.evaluate((s) => X.press(s, 'squeeze', 0), side);
  ok(rip.R && rip.L && ripped && await until(A, () => !window.__proto.duel.me.dead, null, 8000), `Bonegrin tears A apart by hand (${JSON.stringify(rip)}); A is back a few seconds later`);
  // the end of its minute: an ape again, for both
  await B.evaluate(() => { X.w.boneT = 0.3; });
  const ape = await until(B, () => !X.w.hunt.on && window.__proto.playerBody.scale.x === 1 && window.__proto.duel.me.hp === 100, null, 4000), seen = await until(A, (n) => !X.w.hunt.remoteMonsters.has(n), nB, 6000);
  ok(ape && seen, 'the fruit wears off: B is an ape with its own health, and A sees the ape again');
  // the next one grows; as Bonegrin again B can be killed
  for (const p of [A, B]) await p.evaluate(() => { X.w.pads.find((q) => q.kind === 'fruit').t = 0; });
  await sleep(300);
  const again = await eat();
  await until(B, () => X.w.hunt.on, null, 5000);
  await sleep(400);
  await B.evaluate((n) => { const me = window.__proto.duel.me; for (let i = 0; i < 2; i++) { me.safe = 0; window.__proto.duel.takeHit({ n: 249, p: 'body', s: 0, w: 'sword', a: [0, 0.8, 2], d: [0, 0, 1] }, n); } }, nA);
  const fell = await until(B, () => window.__proto.duel.me.dead && !X.w.hunt.on, null, 3000), gone = await until(A, (n) => !X.w.hunt.remoteMonsters.has(n), nB, 6000);
  ok(again === 'fruit' && fell && gone && await until(B, () => !window.__proto.duel.me.dead && window.__proto.duel.me.hp === 100, null, 8000), 'a new fruit makes it Bonegrin again; killed, it comes back as an ape');
  for (const q of [A, B]) { leave(q); await q.close(); }
}

async function arenaChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the Arena checks are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const A = await openClient(browser, 'A', '?map=arena', iwer), B = await openClient(browser, 'B', '?map=arena', iwer);
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.arena && window.__net.net.map === 'arena' && window.__net.net.joined, null, { timeout: 120000 }); await enterVR(p); }
  const until = (p, fn, ms = 8000, arg = null) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  // the voices a page starts (arena/cries.js, and the roar), by name
  for (const p of [A, B]) await p.evaluate(() => {
    const start = AudioBufferSourceNode.prototype.start; window.__cries = [];
    AudioBufferSourceNode.prototype.start = function (...a) { for (const n of ['cry', 'choke', 'burn', 'roar']) if ([X.d.SND[n]].flat().includes(this.buffer)) window.__cries.push(n); return start.apply(this, a); };
  });
  const heard = async () => { const l = []; for (const p of [A, B]) l.push(await p.evaluate(() => window.__cries.splice(0).join('+'))); return l.join(' / '); };
  const nr = (p) => p.evaluate(() => window.__net.net.myNr);
  const nA = await nr(A), nB = await nr(B);
  ok(rooms.get('arena-public-1')?.members.size === 2 && await until(B, () => X.d.game.ph === 'vote') && await A.evaluate(() => X.d.game.ph === 'vote' && X.d.area === X.d.lobby), 'Arena: two apes in its lobby, the vote opens');
  // both put a hand on the second picture (The Meatworks)
  await A.evaluate(() => { X.d.game.t = 20; });   // (getting here takes a slow machine most of the vote's 20 s: then the match started before B's hand was there)
  for (const p of [A, B]) await p.evaluate(async () => {
    const q = X.d.lobby.panels[1].pic.position;
    await X.head(q.x, 0, q.z + 0.75);
    await X.hand('right', [q.x, q.y - 0.2, q.z + 0.3], [0, 0, -1]);
    await X.hand('right', [q.x, q.y - 0.2, q.z + 0.04]);
    await X.hand('right', [q.x + 0.2, 0.6, q.z + 0.5]);
  });
  const voted = await until(A, () => Object.values(X.d.game.votes).join() === '1,1') && await until(B, () => X.d.game.votes[window.__net.net.myNr] === 1);
  if (!voted) console.log('  vote', JSON.stringify(await Promise.all([A, B].map((p) => p.evaluate(() => ({ ph: X.d.game.ph, t: X.d.game.t, votes: X.d.game.votes, me: window.__net.net.myNr, at: X.d.lobby.panels[1].pic.position.toArray(), hands: window.__proto.hands.map((h) => h.pos.toArray().map((v) => +v.toFixed(2))) }))))));
  ok(voted && await A.evaluate(() => X.d.game.t) <= 5, 'a hand on a picture votes for it; everyone voted: the match starts in 5 s');
  const inMap = await until(A, () => X.d.area === X.d.maps[1], 12000) && await until(B, () => X.d.area === X.d.maps[1] && X.d.game.ph === 'match', 5000);
  const spots = await Promise.all([A, B].map((p) => p.evaluate(() => window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])).toArray())));
  ok(inMap && Math.hypot(spots[0][0] - spots[1][0], spots[0][2] - spots[1][2]) > 4, 'the match starts in The Meatworks, the two apes far apart');
  await sleep(3200);   // (nobody can be hurt in the first 3 s)
  // A picks a pistol up from its pad: it is gone for B, and B sees it in A's hand
  const took = await A.evaluate(async () => {
    const i = X.d.area.pads.findIndex((p) => p.kind === 'pistol'), p = X.d.area.pads[i].pos;
    window.__pad = i;
    await X.head(p.x + 0.45, p.y, p.z);
    await X.hand('right', [p.x + 0.1, p.y + 0.45, p.z], [-1, 0, 0]);
    await X.press('right', 'squeeze', 1);
    return { i, kind: X.d.hands.R?.kind, ammo: X.d.hands.R?.ammo };
  });
  const seenGun = await until(B, ([n, i]) => X.d.theirs.get(n)?.R?.kind === 'pistol' && X.d.area.pads[i].t > 0, 6000, [nA, took.i]);
  const gunAt = await B.evaluate((n) => { const p = window.__net.remotes.players.get(n), m = X.d.theirs.get(n)?.R?.mesh; return m ? m.position.distanceTo(p.hands.R) : 9; }, nA);
  ok(took.kind === 'pistol' && took.ammo === 6 && seenGun && gunAt < 0.05, 'A takes a pistol off its pad: B sees it in A\'s hand and the pad empty');
  // face to face, 2 m apart, on open floor: A shoots B in the chest until it drops
  const spot = await A.evaluate(() => { const s = X.d.area.spawns; for (const a of s) for (const [dx, dz] of [[2, 0], [0, 2], [-2, 0], [0, -2]]) { const o = X.V([a.x, 0.6, a.z]), d = X.V([dx / 2, 0, dz / 2]); if (X.d.rayWorld(o, d, 3) >= 3 && X.d.rayWorld(o.clone().setY(0.3), d, 3) >= 3) return [a.x, a.z, dx, dz]; } return null; });
  const [sx, sz, dx, dz] = spot;
  await A.evaluate((s) => X.head(s[0], 0, s[1], [s[2], s[3]]), spot);
  await B.evaluate((s) => X.head(s[0] + s[2], 0, s[1] + s[3], [-s[2], -s[3]]), spot);
  await sleep(600);
  await B.evaluate(() => { window.__xr.controllers.left.position.set(-0.25, 1.25, 0.45); window.__xr.controllers.right.position.set(0.25, 1.25, 0.45); });   // (its arms out of the way)
  await sleep(300);
  const aim = (part, back = 1.6) => A.evaluate(async ([n, part, d, back]) => {   // the gun's barrel on that part of B
    const s = X.d.shapesOf(n).find((x) => x.part === part);
    if (!s) return null;
    const t = s.a.clone().lerp(s.b, 0.4), dir = X.V([d[0] / 2, 0, d[1] / 2]), H = X.d.hands.R, h = H.h;
    const from = t.clone().addScaledVector(dir, -back);
    await X.hand('right', from.toArray(), dir.toArray());
    H.mesh.updateWorldMatrix(true, false);
    const m = X.V([0, 0.068, 0]).applyMatrix4(H.mesh.matrixWorld).sub(h.grip.getWorldPosition(X.V([0, 0, 0])));
    await X.hand('right', from.sub(m).toArray());
    H.mesh.updateWorldMatrix(true, false);
    return X.V([0, 0, -1]).transformDirection(H.mesh.matrixWorld).dot(dir);
  }, [nB, part, [dx, dz], back]);
  const shoot = () => A.evaluate(async () => { await X.press('right', 'trigger', 1); await X.press('right', 'trigger', 0); await new Promise((r) => setTimeout(r, 300)); return X.d.hands.R?.ammo; });
  const straight = await aim('body');
  await shoot();
  await until(B, () => X.d.me.hp < 100, 3000);
  const hp1 = await B.evaluate(() => X.d.me.hp);
  ok(straight > 0.99 && Math.abs(hp1 - 73) < 1.5, `the pistol shoots where the hand points: one shot in the chest takes 27 (B has ${Math.round(hp1)} of 100)`);
  for (let i = 0; i < 4 && !(await B.evaluate(() => X.d.me.dead)); i++) { await aim('body'); await shoot(); await sleep(150); }
  const died = await until(B, () => X.d.me.dead, 3000);
  await sleep(500);
  const holed = (p) => until(p, () => window.__proto.bodies.some((b) => b.ape?.id >= 500000 && b.ape.dead && b.pieces.some((q) => q.shapes?.length)), 3000);
  const sc = await B.evaluate(() => X.d.game.sc);
  ok(died && sc[nA]?.[0] === 1 && sc[nB]?.[1] === 1 && await holed(A) && await holed(B), `4 shots kill: 1 point for A, a death for B, a body with the holes in it on both screens (${JSON.stringify(sc)})`);
  const h1 = await heard();
  ok(h1 === 'cry / cry', `a shot ape cries out, for both, and no monster roars (${h1})`);
  const back = await until(B, () => !X.d.me.dead && X.d.me.hp === 100, 7000);
  ok(back && await B.evaluate(() => { const c = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])); return X.d.area.spawns.some((s) => Math.hypot(s.x - c.x, s.z - c.z) < 1.2); }), 'B is back at a spawn a few seconds later, whole');
  // A lets go: the pistol lies there for both; an empty gun clicks
  await A.evaluate(() => X.press('right', 'squeeze', 0));
  await sleep(500);
  await Promise.all([A, B].map((p) => until(p, () => [...X.d.items.values()].find((x) => x.kind === 'pistol')?.rest, null, 6000)));   // (it tumbles until it lies)
  const lie = await Promise.all([A, B].map((p) => p.evaluate(() => { const it = [...X.d.items.values()].find((x) => x.kind === 'pistol'); return it ? { p: it.p.toArray(), ammo: it.ammo, rest: it.rest } : null; })));
  ok(lie[0] && lie[1] && lie[0].rest && lie[1].rest && lie[0].ammo === lie[1].ammo && Math.hypot(...lie[0].p.map((v, i) => v - lie[1].p[i])) < 0.03, `a dropped pistol lies in the same place for both, with its ${lie[0]?.ammo} shots (${JSON.stringify(lie)})`);
  // the sword: a swing cuts, holding it still against someone doesn't
  await B.evaluate((s) => X.head(s[0] + s[2] / 2.6, 0, s[1] + s[3] / 2.6, [-s[2], -s[3]]), spot);
  await A.evaluate((s) => X.head(s[0], 0, s[1], [s[2], s[3]]), spot);
  await B.evaluate(() => { X.d.me.safeT = 0; });
  await sleep(700);
  const cut = await A.evaluate(async ([n, d]) => {
    const h = window.__net.G.hands.find((x) => x.handedness === 'left'), dir = X.V([d[0] / 2, 0, d[1] / 2]), side = X.V([-dir.z, 0, dir.x]);
    X.d.hold(h, 'sword', 0, 'test');
    const s = X.d.shapesOf(n).find((x) => x.part === 'body'), t = s.a.clone().lerp(s.b, 0.5), sent = [];
    const real = window.__net.G.NET.sendGame; window.__net.G.NET.sendGame = (m, to) => { if (m.k === 'hit') sent.push(m); return real(m, to); };
    // hand beside them, the blade up; then swept through them in a bit over a quarter of a second (at a third the damage sat right at the 30 asked for below, and the timing of the frames decided)
    const c = window.__xr.controllers.left, at = t.clone().addScaledVector(dir, -0.12).addScaledVector(side, -0.55).setY(Math.max(t.y - 0.25, 0.12));   // (the hand stays off the floor)
    await X.hand('left', at.toArray(), dir.toArray());
    await X.frames(10);
    sent.length = 0;
    await X.frames(6);
    const still = sent.length, p0 = { x: c.position.x, y: c.position.y, z: c.position.z }, body = window.__proto.playerBody, l = side.clone().transformDirection(body.matrixWorld.clone().invert()), t0 = performance.now();
    while (performance.now() - t0 < 280) { const k = (performance.now() - t0) / 280 * 1.1; c.position.set(p0.x + l.x * k, p0.y + l.y * k, p0.z + l.z * k); await X.frames(1); }
    await X.frames(2);
    window.__net.G.NET.sendGame = real;
    X.d.drop('L');
    return { still, sent, vis: s.r };
  }, [nB, [dx, dz]]);
  await sleep(500);
  const hp2 = await B.evaluate(() => X.d.me.hp);
  ok(cut.still === 0 && cut.sent.length === 1 && cut.sent[0].n >= 30 && hp2 < 75, `a sword swing cuts once (${cut.sent.map((x) => `${x.n} ${x.p}`).join()}; B has ${Math.round(hp2)})`);
  // one minute in: the fruit grows, on both screens in the same hidden spot; B eats it and is Bonegrin
  ok(await A.evaluate(() => !X.d.game.fr && X.d.game.frT > 0 && X.d.T.fruit === 60 && ![...X.d.items.values()].some((x) => x.kind === 'fruit')), 'no fruit in the first minute');
  await A.evaluate(() => { X.d.game.frT = 0; });
  const fruit = () => [...X.d.items.values()].find((x) => x.kind === 'fruit')?.p.toArray();
  await until(B, () => [...X.d.items.values()].some((x) => x.kind === 'fruit'), 4000);
  const fA = await A.evaluate(fruit), fB = await B.evaluate(fruit);
  ok(fA && fB && Math.hypot(fA[0] - fB[0], fA[2] - fB[2]) < 0.05, `the bone fruit grows in the same spot for both (${fB?.map((v) => v.toFixed(1))})`);
  const ate = await B.evaluate(async (f) => {
    // from an open side. (Two of the hiding places are under a table: a hand that jumps there from far off hits the table
    // on its way and pushes you back out, so then step in again, with the hand already in front of you)
    const open = [[0, 1], [1, 0], [0, -1], [-1, 0]].filter(([x, z]) => X.d.rayWorld(X.V([f[0], f[1] + 0.4, f[2]]), X.V([x, 0, z]), 2) > 0.9);
    for (const [ox, oz] of [0, 1, 2].flatMap(() => (open.length ? open : [[0, 1]]))) {
      await X.head(f[0] + ox * 0.45, f[1], f[2] + oz * 0.45, [-ox, -oz]);
      if (await X.hand('right', [f[0], f[1] + 0.15, f[2]], [0, 0, -1]) < 0.15) break;
    }
    await X.press('right', 'squeeze', 1);
    const got = X.d.hands.R?.kind, e = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0]));
    const before = X.d.game.bg;
    await X.hand('right', [e.x, e.y - 0.1, e.z]);
    await X.press('right', 'squeeze', 0);
    return { got, before };
  }, fB);
  console.log('  the fruit', ate);
  const isBone = await until(B, () => X.d.hunt.on && X.d.me.hp > 300 && window.__proto.playerBody.scale.x > 1.5, 5000);
  const seesBone = await until(A, (n) => X.d.game.bg === n && X.d.hunt.remoteMonsters.has(n), 6000, nB);
  ok(ate.got === 'fruit' && ate.before === -1 && isBone && seesBone, 'B picks the fruit up, eats it and is Bonegrin; A sees the monster');
  // his hands are where yours are, out as far as you reach, and there is no flashlight in them
  const as = await B.evaluate(async () => {
    const G = window.__net.G, e = X.V([0, 0, 0]), f = X.V([0, 0, 0]), gap = [];
    const d = X.V([0, 0, -1]).applyQuaternion(G.camera.getWorldQuaternion(G.camera.quaternion.clone())).setY(0).normalize();
    let M = null; G.scene.traverse((o) => { if (!M && o.isSkinnedMesh && o.skeleton.bones.some((b) => b.name === 'L_Forearm')) { let v = true; for (let a = o; a && a !== G.scene; a = a.parent) v &&= a.visible; if (v) M = o; } });
    for (const far of [0.35, 0.65]) {
      G.camera.getWorldPosition(e);
      await X.hand('right', [e.x + d.x * far - d.z * 0.2, e.y - 0.1, e.z + d.z * far + d.x * 0.2], d.toArray());
      await X.frames(20);
      gap.push(+M.skeleton.bones.find((b) => b.name === 'R_Mid1').getWorldPosition(f).distanceTo(G.hands.find((h) => h.handedness === 'right').grip.getWorldPosition(e)).toFixed(2));
    }
    await X.press('right', 'a-button', 1); await X.press('right', 'a-button', 0);
    const torch = G.flashlight.on; G.setFlashlight(true);
    const on = G.flashlight.on, H = [...G.spatter.hosts.values()].find((h) => h.dress && h.shown()), marks = () => G.spatter.pics.get(H)?.todo.length ?? -1;
    for (let i = 0; i < 90 && marks() !== 0; i++) await X.frames(2);   // (what he has on him from the start gets painted)
    const start = marks(), c = H?.ball().center.clone().addScaledVector(d, 0.9);
    if (H) G.spatter.shower(c, 1);
    return { gap, torch: torch || on, tris: M.geometry.index.count / 3, start, more: marks() };
  });
  ok(as.gap.every((g) => g < 0.3), `Bonegrin's hands reach where yours are (the knuckles ${as.gap.join(' and ')} m from the controller)`);
  ok(!as.torch, 'Bonegrin cannot switch the flashlight on');
  ok(as.tris > 70000 && as.start === 0 && as.more > 3, `close up he is drawn smooth (${as.tris} triangles), and blood lands on him (${as.more} marks)`);
  // Bonegrin grabs A with both hands and pulls: A is torn apart, 1 point
  await heard();
  await A.evaluate((s) => X.head(s[0], 0, s[1], [s[2], s[3]]), spot);
  await B.evaluate((s) => X.head(s[0] + s[2] / 2.2, 0, s[1] + s[3] / 2.2, [-s[2], -s[3]]), spot);
  await A.evaluate(() => { X.d.me.safeT = 0; });
  await sleep(1200);
  const rip = await B.evaluate(async (n) => {
    const p = window.__net.remotes.players.get(n), hd = p.head.position.clone(), out = {};
    await X.hand('right', [hd.x, hd.y + 0.02, hd.z]); await X.press('right', 'squeeze', 1);
    out.R = X.d.hunt.holds.get(n)?.parts.R;
    await X.frames(6);
    const b = p.head.position.clone().add(p.group.position);
    await X.hand('left', [b.x, b.y - 0.42, b.z]); await X.press('left', 'squeeze', 1);
    out.L = X.d.hunt.holds.get(n)?.parts.L;
    const c = window.__xr.controllers.right;
    for (let i = 0; i < 14; i++) { c.position.y += 0.03; await X.frames(1); }
    return out;
  }, nA);
  const ripped = await until(A, () => X.d.me.dead, 4000);
  await sleep(600);
  const sc2 = await A.evaluate(() => X.d.game.sc);
  for (const side of ['left', 'right']) await B.evaluate((s) => X.press(s, 'squeeze', 0), side);
  ok(rip.R && rip.L && ripped && sc2[nB]?.[0] === 1 && sc2[nA]?.[1] === 1, `Bonegrin rips A apart by hand (${JSON.stringify(rip)}): 1 point (${JSON.stringify(sc2)})`);
  const h2 = await heard();
  ok(/^roar\+(cry|choke) \/ roar\+(cry|choke)$/.test(h2), `the torn ape cries and Bonegrin roars over it (${h2})`);
  await until(A, () => !X.d.me.dead, 7000);
  // killing Bonegrin: 3 points, and it is an ape again
  await B.evaluate((n) => { X.d.takeHit(window.__net.net.myNr, n, 249, 'head', 'shotgun', X.V([0, 0, 1])); X.d.takeHit(window.__net.net.myNr, n, 249, 'head', 'shotgun', X.V([0, 0, 1])); }, nA);
  await until(A, () => X.d.game.bg === -1, 4000);
  const k3 = await A.evaluate(() => ({ sc: X.d.game.sc, bg: X.d.game.bg, m: X.d.hunt.remoteMonsters.size }));
  await until(B, () => !X.d.me.dead, 7000);
  ok(k3.sc[nA][0] === 4 && k3.bg === -1 && await B.evaluate(() => !X.d.hunt.on && window.__proto.playerBody.scale.x === 1), 'killing Bonegrin is 3 points, and it comes back as an ape');
  const h3 = await heard();
  ok(h3 === 'roar / roar', `a dying Bonegrin roars, it doesn't cry like an ape (${h3})`);
  // burnt, stabbed: these deaths used to be silent
  for (const [kind, want] of [['molotov', 'burn'], ['bone', 'choke']]) {
    await B.evaluate(([n, k]) => { X.d.me.safeT = 0; X.d.me.stab = null; X.d.takeHit(window.__net.net.myNr, n, 249, 'body', k, X.V([0, 0, 1])); }, [nB, kind]);
    await sleep(800);
    const h = await heard();
    ok(h === `${want} / ${want}`, `killed by a ${kind}: ${want}, for both (${h})`);
    await until(B, () => !X.d.me.dead, 7000);
  }
  // a third ape comes in during the match, and gets what is going on
  const C = await openClient(browser, 'C', '?map=arena');
  const cIn = await until(C, () => window.__proto.arena?.debug.game.ph === 'match' && window.__proto.arena.debug.area === window.__proto.arena.debug.maps[1], 60000);
  ok(cIn && await C.evaluate((n) => window.__proto.arena.debug.game.sc[n]?.[0], nA) === 4, 'an ape coming in late is put into the running match with its points');
  await C.close(); leave(C);
  // time up: a winner, then everyone is back in the lobby and votes again
  await A.evaluate(() => { X.d.game.t = 0.3; });
  const end = await until(B, () => X.d.game.ph === 'end' && X.d.game.last?.[0], 5000) && await B.evaluate(() => X.d.game.last[0]);
  await A.evaluate(() => { X.d.game.t = Math.min(X.d.game.t, 1); });
  const again = await until(A, () => X.d.game.ph === 'vote' && X.d.area === X.d.lobby, 6000) && await until(B, () => X.d.game.ph === 'vote' && X.d.area === X.d.lobby, 4000);
  ok(end?.[0] === nA && end?.[1] === 4 && again, 'time up: A wins with 4 points, then the vote again');
  // one leaves for the main lobby: hands, form and look as before; the other waits for apes
  await B.evaluate(async () => { await window.__proto.setMap('lobby'); });
  await sleep(800);
  ok(await B.evaluate(() => !X.d.hands.L && !X.d.hands.R && !window.__proto.arena.root.visible && window.__proto.HOOKS.canRip() && !window.__proto.HOOKS.noRespawn) && await until(A, () => X.d.game.ph === 'gather', 5000), 'B leaves for the main lobby; A alone waits for apes');
  for (const p of [A, B]) { leave(p); await p.close(); }
}

// ---------- two apes doing anything, anywhere: grabbing, throwing, tearing, shooting, pressing, changing maps ----------
const FUZZ = `window.fuzz = async (seed, secs, maps) => {
  const P = window.__proto, G = window.__net.G, V = X.V, xr = window.__xr, log = [], bad = [];
  let s = seed; const R = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = (a) => a[(R() * a.length) | 0];
  const at = (o) => o.getWorldPosition(V([0, 0, 0])).toArray();
  const num = (o) => Number.isFinite(o.x + o.y + o.z);
  const spots = () => {   // everything there is to put a hand on
    const out = [];
    for (const b of G.bodies) for (const q of b.pieces ?? []) out.push(['piece ' + q.name, at(q.node)]);
    for (const b of G.bodies) if (b.organ) out.push(['organ ' + b.organ.name, at(b.obj)]);
    if (window.__map === 'playground' && P.armory) for (const p of P.armory.debug.pads) for (const dy of [0, 0.3]) out.push(['pad ' + p.kind, [p.pos.x, p.pos.y + dy, p.pos.z]]);
    if (window.__map === 'arena' && P.arena) for (const p of (X.d.area?.pads ?? X.d.pads ?? [])) out.push(['pad ' + p.kind, p.pos.toArray()]);
    if (window.__map === 'baboon' && P.baboon?.scanner) out.push(['scanner', at(P.baboon.scanner.dockProp)]);
    for (const T of G.phys.things.values()) if (T.prop && T.rb) out.push(['thing ' + T.kind, at(T.mesh)]);
    for (const c of G.colliders) if (R() < 0.05) out.push(['box', [c.min.x + R() * (c.max.x - c.min.x), Math.min(2, c.max.y), c.min.z + R() * (c.max.z - c.min.z)]]);
    for (const b of P.mapButtons ?? []) if (R() < 0.2 && b.pos) out.push(['button', b.pos.toArray()]);
    for (const r of window.__net.remotes.players.values()) for (const S of ['L', 'R']) if (r.hands?.[S] && num(r.hands[S])) out.push(['player', r.hands[S].toArray()], ['player', r.hands[S].toArray().map((v, k) => v + (k === 1 ? 0.3 : 0.2 * (R() - 0.5)))]);
    if (window.__map === 'arena' && P.arena) for (const it of X.d.items.values()) out.push(['item ' + it.kind, at(it.mesh)], ['item ' + it.kind, at(it.mesh)]);
    return out;
  };
  window.__doing = () => window.__map + ': ' + log.slice(-2).join(', ');
  const check = () => {
    if (!num(P.rig.position) || !num(P.velocity)) bad.push('rig NaN');
    if (P.rig.position.y < -25) bad.push('fell out of the world ' + P.rig.position.toArray().map((v) => v.toFixed(1)));
    for (const b of G.bodies) if (!num(b.obj.position) || (b.rag && b.rag.links.some((l) => !num(l.x) || !Number.isFinite(l.q.w)))) { bad.push('body NaN ' + (b.ape?.id ?? '') + ' ' + (b.pieces?.map((q) => q.name) ?? '')); break; }
    for (const T of G.phys.things.values()) if (T.rb && (!num(T.rb.translation()) || !T.prop && !T.item)) bad.push('thing NaN ' + T.kind);
    for (const T of G.phys.things.values()) { T.light = T.prop && T.rb && !T.held.length && !T.aim && T.rb.gravityScale() !== 1 ? (T.light ?? 0) + 1 : 0; if (T.light > 4) bad.push('thing without weight ' + T.key); }
    if (bad.length) { throw new Error(bad.join('; ') + ' after ' + log.slice(-14).join(', ')); }
  };
  const seen = new Set();
  const nudge = () => {   // the waits of the two games: short
    if (window.__map === 'arena' && P.arena) { const g = X.d.game; seen.add('arena ' + g.ph + (g.bg >= 0 ? ' bonegrin' : '')); if (g.ph === 'vote') g.t = Math.min(g.t, 1); if (g.ph === 'match') g.frT = Math.min(g.frT, 3); }
    if (window.__map === 'baboon' && P.baboon) { const g = P.baboon.game; seen.add('hunt ' + g.ph + (P.baboon.iAmBaboon ? ' as Bonegrin' : '') + (P.baboon.dead ? ' dead' : '')); if (g.ph !== 'round' && g.ph !== 'solo') g.tLeft = Math.min(g.tLeft, 1); P.baboon.debug.skipWheel(); seen.add('in the ' + P.baboon.map.id); }
  };
  const hands = ['left', 'right'], t0 = performance.now();
  let n = 0, mapAt = t0 + 1e3 * secs / maps.length, mi = 0;
  const go = async (m) => { window.__map = m; log.push('map ' + m); await P.setMap(m); await X.frames(6); };
  await go(maps[0]);
  while (performance.now() - t0 < secs * 1000) {
    n++; nudge();
    if (performance.now() > mapAt && mi < maps.length - 1) { await go(maps[++mi]); mapAt += 1e3 * secs / maps.length; }
    const all = spots(), side = pick(hands), a = R(), near = R() < 0.35 ? all.filter((o) => /player|item|pad|thing/.test(o[0])) : [], to = near.length ? pick(near) : all.length ? pick(all) : ['none', [0, 0.5, 0]];
    if (a < 0.3) { const [x, , z] = to[1], an = R() * 6.28; log.push('head by ' + to[0]); await X.head(x + Math.cos(an) * 0.6, Math.max(0, to[1][1] - 0.9), z + Math.sin(an) * 0.6, [-Math.cos(an), -Math.sin(an)]); }
    else if (a < 0.62) { log.push(side + ' to ' + to[0]); await X.hand(side, to[1].map((v) => v + (R() - 0.5) * 0.08), [R() - 0.5, R() - 0.5, R() - 0.5]); if (R() < 0.75) { log.push(side + ' grip'); await X.press(side, 'squeeze', 1); } }
    else if (a < 0.72) { log.push(side + ' trigger'); await X.press(side, 'trigger', 1); await X.press(side, 'trigger', 0); }
    else if (a < 0.8) { log.push(side + ' let go'); await X.press(side, 'squeeze', 0); }
    else if (a < 0.96) {   // a swing or a pull, both hands
      const f = 3 + ((R() * 10) | 0), d = hands.map(() => [R() - 0.5, R() - 0.5, R() - 0.5].map((v) => v * 1.6 / f)); log.push('swing ' + f);
      for (let i = 0; i < f; i++) { hands.forEach((h, k) => { const c = xr.controllers[h]; c.position.set(Math.max(-0.8, Math.min(0.8, c.position.x + d[k][0])), Math.max(0.2, Math.min(2.2, c.position.y + d[k][1])), Math.max(-0.9, Math.min(0.5, c.position.z + d[k][2]))); }); await X.frames(1); }
    } else if (a < 0.98) { const id = pick(['a-button', 'b-button']); log.push('press ' + id); try { await X.press('right', id, 1); await X.press('right', id, 0); } catch (e) { /* no such button */ } }
    else { log.push('eat'); await X.hand(side, at(G.camera).map((v, k) => v - (k === 1 ? 0.1 : 0))); }
    check();
  }
  return { n, bodies: G.bodies.length, map: window.__map, saw: [...seen].join(', ') };
};
window.__fuzzLog = [];`;
async function fuzzChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8'), seed = +(process.env.SEED || 1), secs = +(process.env.SECS || 40);
  const maps = (process.env.MAP || 'playground,baboon,arena,lobby').split(',');
  const [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, process.env.LOADING ? '?map=playground&loading=1' : undefined, iwer, process.env.REAL ? null : FAST)));
  const errs = [];
  for (const [n, p] of [['A', A], ['B', B]]) { p.on('pageerror', (e) => errs.push(`${n} ${e.message} ${(e.stack || '').split('\n').slice(1, 6).join(' | ')}`)); p.on('console', (m) => { if (/FRAME ERROR|failed|NaN/.test(m.text())) errs.push(`${n} ${m.text()}`); }); }
  for (const p of [A, B]) { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); await p.evaluate(WEAPON_HELP + ';' + FUZZ); await p.evaluate(() => { const W = window.__net.G.wallet; W.equip(window.__net.G.lobby.beasts.stands[1].m); }); }   // (the monster with a tail)
  const res = await Promise.all([A, B].map((p, i) => p.evaluate(([s, t, m]) => window.fuzz(s, t, m), [seed * 2 + i, secs, maps]).catch((e) => ({ err: e.message.split('\n')[0] }))));
  const alive = await Promise.all([A, B].map((p) => p.evaluate(async () => { const f0 = window.__net.G.renderer.info.render.frame; await new Promise((r) => setTimeout(r, 1500)); return window.__net.G.renderer.info.render.frame - f0; })));
  console.log('  fuzz', JSON.stringify(res), 'frames after', alive.join());
  if (process.env.LONG) for (const p of [A, B]) console.log('  longest frames (ms)', JSON.stringify(await p.evaluate(() => { const l = window.__long.filter((x) => x[1]); return { over12: l.length, over25: l.filter((x) => x[0] > 25).length, top: l.sort((a, b) => b[0] - a[0]).slice(0, 14) }; })));
  // everything let go, and once it lies still both screens show the same (HICCUPS checks how that comes about; here: did anything get past it)
  if (res.every((r) => !r.err)) {
    for (const p of [A, B]) await p.evaluate(async () => { for (const h of ['left', 'right']) { await X.press(h, 'trigger', 0); await X.press(h, 'squeeze', 0); } });
    const look = () => Promise.all([A, B].map((p) => p.evaluate(() => { const G = window.__net.G, r = (v) => Math.round(v * 5) / 5;
      return { map: window.__proto.currentMap, things: [...G.phys.things.values()].filter((T) => T.prop && !T.piece).map((T) => [T.key, T.broken ? 'broken' : [T.mesh.position.x, T.mesh.position.y, T.mesh.position.z].map(r).join()]), pieces: [...G.phys.things.keys()].filter((k) => k <= -1000).length,
        apes: G.bodies.filter((b) => b.ape).map((b) => b.ape.id + ':' + b.pieces.map((q) => q.name).sort().join('+')).sort(), held: G.hands.map((h) => !!(h.held || h.thing || h.piece)), floating: [...G.phys.things.values()].filter((T) => T.rb && T.rb.isSleeping() && T.rb.gravityScale() !== 1).map((T) => T.key) }; })));
    let a, b, diff = [];
    for (let i = 0; i < 12; i++) {
      await sleep(2000); [a, b] = await look();
      if (a.map !== b.map) break;
      const of = new Map(b.things); diff = a.things.filter(([k, v]) => { const w = of.get(k); return v === 'broken' || w === 'broken' ? v !== w : Math.hypot(...v.split(',').map((x, i) => x - w.split(',')[i])) > 0.45; }).map(([k, v]) => `${k}: ${v} / ${of.get(k)}`);
      const x = a.apes.filter((n) => !b.apes.includes(n)), y = b.apes.filter((n) => !a.apes.includes(n)); if (x.length || y.length) diff.push('apes', ...x.map((n) => 'A ' + n), ...y.map((n) => 'B ' + n));
      if (!diff.length) break;
    }
    console.log('  after it', a.map, b.map, 'pieces', a.pieces, b.pieces, 'floating', a.floating.join(), b.floating.join(), 'held', a.held.join(), b.held.join(), diff.join(' | '));
    ok(a.map !== b.map || !diff.length, 'both screens show the same things and bodies afterwards');
  }
  for (const e of [...new Set(errs)].slice(0, 12)) console.log('  ERROR', e);
  ok(!errs.length && res.every((r) => !r.err) && alive.every((n) => n > 3), `${secs} s of anything on ${maps.join(', ')} (seed ${seed}): no errors, and the game still runs`);
}

// ---------- bones that break (gore/breaks.js) ----------
// Two hands on a dummy's arm, stepped by hand at 72 Hz: way 'lift' and 'sway' carry it about, 'snap' turns them against
// each other like breaking a stick, then 'pull' takes hand and body apart. Points on the skin are followed throughout.
function breakMotion([from, to, way]) {
  const P = window.__proto, G = P.G, V = G.scene.position.constructor, Q = G.camera.quaternion.constructor, dt = 1 / 72, H = P.hands, one = new Q();
  G.renderer.setAnimationLoop(null);
  const fresh = () => { for (const h of H) h.held = h.piece = h.eye = null; P.resetDummies(); return P.bodies.find((x) => x.ape?.id === 1); };
  const b = fresh(), at = (n) => b.pieces.find((p) => p.name === n).node.getWorldPosition(new V());
  const put = (h, p, q = one) => { const was = h.pos.clone(); G.scene.attach(h.grip); h.grip.matrixAutoUpdate = true; h.grip.position.copy(p); h.grip.quaternion.copy(q); h.grip.updateMatrixWorld(true); h.pos.copy(p); h.vel.subVectors(p, was).divideScalar(dt); };
  const take = (h, side, p) => { h.source = { handedness: side, gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0] } }; put(h, p); h.vel.set(0, 0, 0); P.grab(h); };
  const a = at(from), c = at(to), n = c.clone().sub(a).normalize(), s = n.clone().cross(new V(0, 1, 0)).normalize(), last = new Map();
  if (way === 'pull') { const p = b.pieces.find((x) => x.name === 'forearm_L'), B = P.breaks.boneOf(p); P.breaks.snap(p, B.from.clone().addScaledVector(B.n, B.len / 2), new V(0, 1, 0)); }
  take(H[0], 'left', a); take(H[1], 'right', c);
  let jump = 0, broke = -1, torn = 0;
  for (let i = 0; i < 108; i++) {
    const t = i / 108, up = new V(0, 0.4 * Math.min(1, t * 3), 0);
    if (way === 'pull') { put(H[0], a); put(H[1], c.clone().addScaledVector(n, 0.45 * t)); }
    else if (way === 'snap') { const k = Math.min(1, t * 1.6); put(H[0], a.clone().add(up), new Q().setFromAxisAngle(s, k)); put(H[1], c.clone().add(up), new Q().setFromAxisAngle(s, -k)); }
    else { const q = new Q().setFromAxisAngle(new V(0, 1, 0), way === 'sway' ? 0.5 * Math.sin(t * 9) : 0), o = a.clone().add(up); if (way === 'sway') o.x += 0.4 * Math.sin(t * 9); put(H[0], o, q); put(H[1], c.clone().sub(a).applyQuaternion(q).add(o), q); }
    P.checkRips(dt);
    for (const o of P.bodies.slice()) if (o.rag && (!o.pinned || o.stand)) P.stepRagdoll(o, dt);
    P.breaks.step(dt);
    const mine = P.bodies.filter((o) => o.ape === b.ape);
    if (broke < 0 && b.ape.joints.some((j) => j.kind === 'break')) { broke = i; last.clear(); }
    if (!torn && mine.length > 1) torn = +H[1].pos.distanceTo(c).toFixed(2);
    for (const o of mine) {
      P.applyStretch(o, dt); o.obj.updateMatrixWorld(true);
      for (const p of o.pieces) for (const u of [0.13, 0.37, 0.61, 0.89]) {
        const m = p.skins[0], pos = m.geometry.attributes.position, v = (u * pos.count) | 0, x = m.applyBoneTransform(v, new V().fromBufferAttribute(pos, v)).applyMatrix4(m.matrixWorld), k = p.name + u, was = last.get(k);
        if (was) jump = Math.max(jump, Number.isFinite(x.x) ? x.distanceTo(was) : Infinity);
        last.set(k, x);
      }
    }
  }
  return { broke, torn, jump: +jump.toFixed(3), parts: P.bodies.filter((o) => o.ape === b.ape).map((o) => o.pieces.map((p) => p.name).filter((x) => /arm_L|hand_L/.test(x)).join('+')) };
}
const BROKEN = `(() => { const P = window.__proto; return P.bodies.filter((b) => b.ape && b.ape.id < 100).map((b) => [b.ape.id, b.pieces.map((q) => q.name + ':' + q.skins[0].geometry.attributes.position.count).sort().join('+'), b.ape.joints.filter((j) => j.kind === 'break' && b.pieces.includes(j.a)).map((j) => j.name + (j.intact ? 'i' : '') + (j.poke ? 'x' : '')).sort().join()]).sort(); })()`;
async function breakChecks(browser) {
  const [A, B] = [await openClient(browser, 'A'), await openClient(browser, 'B')];
  for (const P of [A, B]) await P.evaluate(() => { window.__net.G.renderer.setPixelRatio(0.25); window.__net.G.world.visible = false; });
  const same = async (ms = 8000) => { const t0 = Date.now(); for (;;) { const [a, b] = await Promise.all([A, B].map((p) => p.evaluate(BROKEN))); if (JSON.stringify(a) === JSON.stringify(b)) return a; if (Date.now() - t0 > ms) { console.log('  A', JSON.stringify(a), '\n  B', JSON.stringify(b)); return null; } await sleep(150); } };
  const of = (s, id) => (s ?? []).filter((x) => x[0] === id);
  console.log('  settled', JSON.stringify(await Promise.all([A, B].map(settled))));
  await A.evaluate(() => { const P = window.__proto, V = P.G.scene.position.constructor; window.arm = (id, n) => P.bodies.find((b) => b.ape?.id === id && b.pieces.some((p) => p.name === n)).pieces.find((p) => p.name === n);
    window.snap = (id, n, open = 0) => { const p = arm(id, n), B = P.breaks.boneOf(p); return !!B && P.breaks.snap(p, B.from.clone().addScaledVector(B.n, B.len / 2), new V(0, 1, 0), open); }; });
  const did = await A.evaluate(() => [snap(0, 'forearm_L'), snap(0, 'upperarm_L', 1), snap(0, 'forearm_L')]);
  let s = await same();
  ok(did.join() === 'true,true,false' && s && of(s, 0).length === 1 && of(s, 0)[0][2] === 'break_forearm_L~ki,break_upperarm_L~kix', `a forearm breaks under the skin, an upper arm through it, on both screens, and the arm stays on (${of(s, 0)[0]?.[2]})`);
  await A.evaluate(() => window.__proto.breaks.pokeOut(window.__proto.breaks.breakOf(arm(0, 'forearm_L'))));
  s = await same();
  ok(/forearm_L~kix/.test(of(s, 0)[0]?.[2] ?? ''), 'then the bone comes out of the forearm too, for both');
  // hits: a soft one does nothing, a hard one breaks the arm; a bullet has to meet the bone
  const hits = await A.evaluate(() => { const P = window.__proto, V = P.G.scene.position.constructor, br = P.breaks, n = () => P.bodies.filter((b) => b.ape?.id === 2).flatMap((b) => b.ape.joints).filter((j) => j.kind === 'break').length, out = [];
    const p = arm(2, 'forearm_L'), h = new V(0, 0.03, 0), d = new V(0, -1, 0); br.hit(p, h, d, 0.4, br.BREAK.punch); out.push(n()); br.hit(p, h, d, 0.7, br.BREAK.punch); out.push(n());
    const q = arm(2, 'forearm_R'), B = br.boneOf(q), m = q.node.localToWorld(B.from.clone().addScaledVector(B.n, B.len / 2).sub(q.kit.center)), side = B.n.clone().transformDirection(q.node.matrixWorld).cross(new V(0, 1, 0)).normalize(), up = new V(0, 1, 0);
    for (const off of [0.045, 0]) { const a = m.clone().addScaledVector(side, off).addScaledVector(up, 0.1); br.shot(q, a, a.clone().addScaledVector(up, -0.2), up.clone().negate()); out.push(n()); } return out; });
  ok(hits.join() === '0,1,1,2', `a soft hit leaves the bone, a hard one breaks it, a bullet only when it meets the bone (${hits.join(', ')})`);
  // a blade through the broken arm, above the break: the sticking bone goes with the piece it is in
  const cut = await A.evaluate(() => { const P = window.__proto, V = P.G.scene.position.constructor, p = arm(0, 'forearm_L'), n = P.breaks.breakOf(p).axis.clone(), q = P.breaks.breakOf(p).at.clone().addScaledVector(n, -0.07), a = new V(0, 1, 0).cross(n).normalize();
    P.cutting.cut({ d: 0, p: ['forearm_L'], n, q, a, lo: -1, hi: 1, v: new V(0, 1, 0), k: 0 }); const j = p.ape.joints.find((x) => x.name === 'break_forearm_L~k'); return [j.a.name !== 'forearm_L', j.poke?.mesh.parent === j.a.node, P.bodies.filter((b) => b.ape?.id === 0).length]; });
  s = await same();
  ok(s && cut[0] && cut[1] && cut[2] === 2, `a blade still cuts a broken arm, and the bone goes along (${cut})`);
  // someone who joins later
  await B.evaluate(() => { window.__before = window.__proto.bodies.find((x) => x.ape?.id === 2); window.__mockSend(JSON.stringify({ op: 'event', code: 4, data: 1, targets: [1] })); });
  await B.waitForFunction(() => window.__proto.bodies.find((x) => x.ape?.id === 2) !== window.__before, null, { timeout: 8000 }).catch(() => {});
  s = await same();
  ok(s && of(s, 2)[0][2].includes('forearm_R~kix'), 'someone joining later sees the same broken arms');
  // and in your hands
  const carry = [], snapped = [];
  for (const [f, t] of [['forearm_L', 'upperarm_L'], ['hand_L', 'forearm_L'], ['upperarm_L', 'hand_L']]) { for (const w of ['lift', 'sway']) carry.push(await A.evaluate(breakMotion, [f, t, w])); snapped.push(await A.evaluate(breakMotion, [f, t, 'snap'])); }
  console.log('  snapped', JSON.stringify(snapped));
  ok(carry.every((r) => r.broke < 0), 'carrying and swinging a body by its arm breaks nothing');
  ok(snapped.every((r) => r.broke > 0 && !r.torn && r.jump < 0.2), `bent like a stick the arm breaks and stays on, and nothing jumps (most in a frame: ${Math.max(...snapped.map((r) => r.jump))} m)`);
  const pull = await A.evaluate(breakMotion, ['torso_L', 'hand_L', 'pull']);
  console.log('  pull', JSON.stringify(pull));
  ok(pull.torn && pull.torn < 0.36 && pull.parts.some((x) => x.split('+').sort().join() === 'forearm_L~k,hand_L') && pull.jump < 0.2, `pulled, it comes off at the break (at ${pull.torn} m)`);
}

// ---------- ripping dummies: nothing jumps ----------
// The game's own loop is stopped and stepped by hand at 72 Hz, two hands pull a dummy apart, and points on its skin are
// followed from frame to frame. (Before Dec 23 an arm next to a tear jumped up to 0.9 m in one frame.)
function ripMotion([from, to, speed, dir]) {
  const P = window.__proto, G = P.G, V = G.scene.position.constructor, dt = 1 / 72, [h1, h2] = P.hands;
  G.renderer.setAnimationLoop(null);
  for (const h of P.hands) { h.held = h.piece = h.eye = null; }
  P.resetDummies();
  const b = P.bodies.find((x) => x.ape && x.pinned), at = (n) => b.pieces.find((p) => p.name === n).node.getWorldPosition(new V());
  const put = (h, p) => { const was = h.pos.clone(); G.scene.attach(h.grip); h.grip.matrixAutoUpdate = true; h.grip.position.copy(p); h.grip.updateMatrixWorld(true); h.pos.copy(p); h.vel.subVectors(p, was).divideScalar(dt); };
  const x1 = at(from), x2 = at(to), d = dir ? new V(...dir).normalize() : x2.clone().sub(x1).normalize(), last = new Map();
  [[h1, 'left', x1], [h2, 'right', x2]].forEach(([h, side, x]) => { h.source = { handedness: side, gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0] } }; put(h, x); h.vel.set(0, 0, 0); P.grab(h); });
  let jump = 0, shake = 0, n = 0, torn = false;
  for (let f = 0; f < 150; f++) {
    const m = Math.min(0.75, Math.max(0, (f - 10) * dt * speed)) / 2;
    put(h1, x1.clone().addScaledVector(d, -m)); put(h2, x2.clone().addScaledVector(d, m));
    P.checkRips(dt);
    for (const o of P.bodies.slice()) if (o.rag && !o.pinned) P.stepRagdoll(o, dt);
    P.tearing.step(dt);
    const mine = P.bodies.filter((o) => o.ape === b.ape);
    torn ||= mine.length > 1;
    for (const o of mine) {
      P.applyStretch(o, dt); o.obj.updateMatrixWorld(true);
      for (const p of o.pieces) for (const u of [0.13, 0.37, 0.61, 0.89]) {
        const mesh = p.skins[0], pos = mesh.geometry.attributes.position, i = (u * p.kit.meshes[0].geo.attributes.position.count) | 0;
        const x = mesh.applyBoneTransform(i, new V().fromBufferAttribute(pos, i)).applyMatrix4(mesh.matrixWorld), k = p.name + u, was = last.get(k), v = was && x.clone().sub(was.x);
        if (v) jump = Number.isFinite(v.length()) ? Math.max(jump, v.length()) : Infinity;
        if (was?.v && f > 40) { shake += v.distanceTo(was.v); n++; }
        last.set(k, { x, v });
      }
    }
  }
  return { torn, jump: +jump.toFixed(3), shake: +(1000 * shake / n).toFixed(2) };
}
async function ripChecks(browser) {
  const A = await openClient(browser, 'A');
  const out = {};
  for (const c of [['head_L', 'forearm_R', 0.35], ['upperarm_L', 'forearm_R', 0.35], ['forearm_L', 'head_L', 1.2], ['head_L', 'forearm_L', 0.35], ['hand_L', 'upperarm_R', 0.35], ['torso_L', 'torso_R', 0.35]]) out[c.slice(0, 2).join(' > ')] = await A.evaluate(ripMotion, c);
  console.log('  rips', JSON.stringify(out));
  ok(Object.values(out).every((r) => r.torn && r.jump < 0.2), `ripped anywhere, no part jumps (most in a frame: ${Math.max(...Object.values(out).map((r) => r.jump))} m)`);
  const down = await A.evaluate(ripMotion, ['head_L', 'hand_R', 0.6, [-0.3, 1, 0.2]]);
  console.log('  squeezed', JSON.stringify(down));
  ok(down.shake < 4, `squeezed against the floor it doesn't shake (${down.shake} mm)`);
}

// ---------- what gore sounds like (gore/sounds.js) and feels like (gore/feel.js) ----------
async function feelChecks(browser) {
  const A = await openClient(browser, 'A');
  await A.evaluate(() => window.__net.G.listener.context.resume());
  const made = await A.evaluate(() => {
    const S = window.__proto.sounds; S.gore.work(1e6);
    const out = {};
    for (const [name, takes] of Object.entries(S.SOUNDS)) if (Array.isArray(takes)) {
      let hiss = 0, bad = 0, top = 0;
      for (const b of takes) {   // how much of it is high: what differences of neighbouring samples leave (white noise: 0.38)
        const d = b.getChannelData(0); let all = 0, high = 0;
        for (let i = 2; i < d.length; i++) { if (!Number.isFinite(d[i])) bad++; all += d[i] * d[i]; high += ((d[i] - 2 * d[i - 1] + d[i - 2]) / 4) ** 2; top = Math.max(top, Math.abs(d[i])); }
        hiss = Math.max(hiss, high / all);
      }
      out[name] = { takes: takes.length, bad, top: +top.toFixed(2), hiss: +hiss.toFixed(4) };
    }
    return out;
  });
  console.log('  sounds', JSON.stringify(made));
  ok(Object.keys(made).length >= 20 && Object.values(made).every((s) => s.takes >= 2 && !s.bad && s.top > 0.4 && s.top <= 1 && s.hiss < 0.05), 'every gore sound is made, in several takes, without a hiss');
  const r = await A.evaluate(async () => {
    const P = window.__proto, G = P.G, V = G.scene.position.constructor, S = P.sounds, dt = 1 / 72, [h1, h2] = P.hands, felt = [[], []];
    G.renderer.setAnimationLoop(null);
    let ms = performance.now() + 1000; performance.now = () => ms;   // (a headset's frames, however slow this machine is)
    [h1, h2].forEach((h, i) => { h.held = h.piece = h.eye = null; h.source = { handedness: i ? 'right' : 'left', gamepad: { buttons: [{ value: 0 }], axes: [0, 0, 0, 0], hapticActuators: [{ pulse(s, t) { felt[i].push([ms, s, t]); return Promise.resolve(true); } }] } }; });
    const put = (h, p) => { G.scene.attach(h.grip); h.grip.matrixAutoUpdate = true; h.grip.position.copy(p); h.grip.updateMatrixWorld(true); h.vel.subVectors(p, h.pos).divideScalar(dt); h.pos.copy(p); };
    const at = (b, n) => b.pieces.find((p) => p.name === n).node.getWorldPosition(new V());
    const quiet = () => { for (let i = 0; i < 80; i++) { ms += 14; P.feel.step(); } felt[0].length = felt[1].length = 0; };
    const heard = (f) => { const was = { ...S.lastPlayed }; f(); return Object.keys(S.lastPlayed).filter((k) => S.lastPlayed[k] !== was[k]); };
    const bumps = (list) => { let n = 0, last = -1e9; for (const [t] of list) { if (t - last > 20) n++; last = t; } return n; };
    const out = {};
    quiet();
    P.feel.play(h1, 'snap', 1); for (let i = 0; i < 16; i++) { ms += 1000 / 72; P.feel.step(); } out.snap = bumps(felt[0]); quiet();
    P.feel.pulse(h1, 1, 200); let least = 1; for (let i = 0; i < 10; i++) { P.feel.pulse(h1, 0.1, 15); ms += 1000 / 72; P.feel.step(); least = Math.min(least, felt[0].at(-1)[1]); } out.least = least; quiet();
    const tear = (from, to, id, speed) => {
      const b = P.bodies.find((x) => x.ape?.id === id), x1 = at(b, from), x2 = at(b, to), d = x2.clone().sub(x1).normalize(); let gone = 0;
      for (const [h, x] of [[h1, x1], [h2, x2]]) { put(h, x); h.vel.set(0, 0, 0); P.grab(h); }
      quiet();
      const sounds = heard(() => { for (let f = 0; f < 72 * 5 && (!gone || ms - gone < 300); f++) {
        ms += 1000 / 72; const m = Math.min(0.9, f * dt * speed) / 2;
        put(h1, x1.clone().addScaledVector(d, -m)); put(h2, x2.clone().addScaledVector(d, m));
        P.checkRips(dt); for (const o of P.bodies.slice()) if (o.rag && !o.pinned) P.stepRagdoll(o, dt);
        P.tearing.step(dt); P.stepStrands(dt); P.guts.step(dt); P.feel.step();
        if (!gone && P.bodies.filter((x) => x.ape === b.ape).length > 1) gone = ms;
      } });
      const before = felt[0].filter(([t]) => t < gone).map((x) => x[1]), n = before.length >> 1, mean = (a) => a.reduce((x, y) => x + y, 0) / Math.max(1, a.length);
      const res = { gone: !!gone, sounds, early: +mean(before.slice(0, n)).toFixed(2), late: +mean(before.slice(n)).toFixed(2), kick: Math.max(0, ...felt[1].filter(([t]) => t >= gone && t < gone + 60).map((x) => x[1])) };
      for (const h of [h1, h2]) P.release(h);
      quiet();
      return res;
    };
    out.arm = tear('hand_L', 'torso_L', 0, 0.4);
    out.half = tear('torso_L', 'torso_R', 1, 0.5);
    const open = P.bodies.find((x) => x.ape?.id === 1 && x.pieces.some((q) => q.name === 'torso_L')), m = open.pieces.find((q) => q.name === 'torso_L').midFace.organs.find((q) => q.userData.organ === 'heart');
    out.heart = heard(() => { m.updateWorldMatrix(true, false); put(h2, m.geometry.boundingBox.getCenter(new V()).applyMatrix4(m.matrixWorld)); P.grab(h2); const o = h2.grip.position.clone(); for (let i = 1; i < 40 && !h2.held; i++) { put(h2, o.clone().add(new V(0, 0.006 * i, 0))); P.organs.step(dt); } }); out.held = h2.held?.organ?.kind ?? null;
    quiet();
    const H = P.organs.hearts.find((x) => x.b); H.life = 1; H.ph = 0.98; const n0 = felt[1].length;
    for (let i = 0; i < 26; i++) { ms += 1000 / 72; P.organs.step(dt); P.feel.step(); } out.beat = bumps(felt[1].slice(n0));
    for (let i = 0; i < 60; i++) S.play('bit', new V(0, 1, 0), 1); out.voices = S.voices.length;
    return out;
  });
  console.log('  felt', JSON.stringify(r));
  ok(r.snap >= 2 && r.least > 0.95, 'a bone breaking is felt as separate cracks, and a weak tick no longer cuts off a strong kick');
  ok(r.arm.gone && r.arm.late > r.arm.early && r.arm.kick > 0.9 && ['stretch', 'tearstep', 'rip', 'snap'].every((s) => r.arm.sounds.includes(s)), 'an arm pulled off: it strains harder and harder, kicks as it goes, and skin and bone each sound');
  ok(r.half.gone && r.half.kick > 0.9 && ['tearstep', 'rip', 'pluck', 'guts'].every((s) => r.half.sounds.includes(s)), 'a body torn in half: seams, the rip, and the guts sliding out');
  ok(r.held === 'heart' && r.heart.includes('pluck') && r.beat === 2, 'the heart comes out with a pluck and beats lub-dub in the hand');
  ok(r.voices <= 16, 'sixty bits landing at once stay within the voices there are');
}

// ---------- Russian roulette: two apes in pretend headsets and two computer apes at one table ----------
// X.take(): the gun in the right fist; X.aim(nr): its barrel at that ape's head; X.turn(nr, loaded): the master makes it that ape's turn
const ROULETTE_HELP = `Object.assign(X, (() => {
  const P = window.__proto, D = P.roulette.debug, G = window.__net.G, V = X.V, Q = G.camera.quaternion.constructor, c = window.__xr.controllers.right;
  const headOf = (nr) => nr > 1000 ? D.bots.headOf(nr).position.clone() : nr === window.__net.net.myNr ? G.camera.getWorldPosition(V([0, 0, 0])) : window.__net.remotes.players.get(nr).head.position.clone();
  const take = async () => { const g = D.gun.mesh.position; await X.hand('right', [g.x, g.y + 0.06, g.z]); await X.press('right', 'squeeze', 1); return !!D.me.hold; };
  const aim = async (nr) => {
    const e = G.camera.getWorldPosition(V([0, 0, 0])), to = nr ? headOf(nr) : V([e.x * 1.2, -1, e.z * 1.2]), f = V([-e.x, 0, -e.z]).normalize();
    await X.hand('right', [e.x + f.x * 0.42, e.y - 0.12, e.z + f.z * 0.42]);
    for (let i = 0; i < 4; i++) {
      const m = D.gun.mesh; m.updateWorldMatrix(true, false);
      const q = m.getWorldQuaternion(new Q()), want = to.clone().sub(m.position).normalize(), turn = new Q().setFromUnitVectors(V([0, 0, -1]).applyQuaternion(q), want);
      const b = P.playerBody.getWorldQuaternion(new Q()), n = b.clone().invert().multiply(turn).multiply(b).multiply(new Q(c.quaternion.x, c.quaternion.y, c.quaternion.z, c.quaternion.w));
      c.quaternion.set(n.x, n.y, n.z, n.w); await X.frames(3);
    }
    return D.aimedAcross();
  };
  // (with nothing on the table but what more says)
  const turn = (nr, loaded, more = {}) => { const g = D.game; Object.assign(g, { i: g.o.indexOf(nr), st: 'pass', el: 0, n: g.n + 1, tg: -1, vi: -1, u: -1, bp: -1, x2: 0, r: '', from: -1, it: {} }, more); D.loaded = loaded; };
  // an item of yours, off the table with the left or right hand; then to your eye, or to the gun
  const pick = async (slot, side = 'left') => { const p = D.slotAt(window.__net.net.myNr, slot, V([0, 0, 0])); await X.hand(side, [p.x, p.y + 0.03, p.z]); await X.press(side, 'squeeze', 1); return D.me.items[side === 'left' ? 'L' : 'R']?.kind ?? 0; };
  const near = async (what, side = 'left') => { await new Promise((d) => setTimeout(d, 350)); const e = G.camera.getWorldPosition(V([0, 0, 0])), f = V([-e.x, 0, -e.z]).normalize(), g = D.gun.mesh.position; await X.hand(side, what === 'eye' ? [e.x + f.x * 0.1, e.y - 0.14, e.z + f.z * 0.1] : [g.x, g.y, g.z]); await X.frames(4); await X.press(side, 'squeeze', 0); };
  return { D, take, aim, turn, pick, near, headOf, st: () => { const { ph, st, r, al, tg, c, n, w, vi, x2, lv, ev } = D.game; return { ph, st, r, al: al.slice().sort().join(), tg, c, n, w, vi, x2, lv, ev, turn: D.turnOf() }; } };
})());`;
async function rouletteChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the checks of the roulette den are skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8');
  const [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, '?map=roulette', iwer)));
  for (const p of [A, B]) {
    await p.waitForFunction(() => window.__proto.currentMap === 'roulette' && window.__proto.roulette, null, { timeout: 120000 });
    await enterVR(p); await p.evaluate(ROULETTE_HELP);
    await p.evaluate(() => Object.assign(X.D.T, { spin: 0.6, pass: 0.4, safe: 1, boom: 2.5, bounce: 2.5, end: 4, wait: 0 }));
  }
  const until = (p, fn, arg = null, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  const both = async (fn, arg = null, ms = 12000) => (await Promise.all([A, B].map((p) => until(p, fn, arg, ms)))).every(Boolean);
  const master = await A.evaluate(() => window.__net.net.master === window.__net.net.myNr || window.__net.G.NET.roster().master === window.__net.G.NET.roster().me);
  const [M, O] = master ? [A, B] : [B, A], nr = (p) => p.evaluate(() => window.__net.net.myNr), nM = await nr(M), nO = await nr(O);
  await until(M, () => [...X.D.here.values()].filter(Boolean).length === 2);
  await M.evaluate(() => X.D.begin());
  ok(await both(() => X.D.game.ph === 'play' && X.D.game.o.length === 4 && X.D.me.seat >= 0) && JSON.stringify(await M.evaluate(() => X.D.game.o)) === JSON.stringify(await O.evaluate(() => X.D.game.o)), 'two players and two computer apes sit at the table, the same on both screens');
  await O.evaluate(() => new Promise((d) => setTimeout(d, 600)));
  const sat = await O.evaluate(() => { const G = window.__net.G, s = X.D.seatOf(window.__net.net.myNr).pos, e = G.camera.getWorldPosition(X.V([0, 0, 0])); return { off: Math.hypot(e.x - s.x, e.z - s.z), eye: e.y }; });
  console.log('  seat', JSON.stringify(sat));
  ok(sat.off < 0.12 && Math.abs(sat.eye - 1.02) < 0.03, 'you sit on your own stool');
  // the other player (not the master) takes the gun on its turn, aims at a computer ape, and it clicks
  await M.evaluate((n) => X.turn(n, 5), nM);
  await until(O, (n) => X.st().st === 'turn' && X.st().turn === n, nM);
  ok(!await O.evaluate(() => X.take()), 'the gun can\'t be taken when it isn\'t your turn');
  await O.evaluate(() => X.press('right', 'squeeze', 0));
  await M.evaluate((n) => X.turn(n, 5), nO);
  await until(O, (n) => X.st().st === 'turn' && X.st().turn === n, nO); await sleep(500);
  const took = await O.evaluate(() => X.take());
  await O.evaluate(async () => { await X.aim(0); await X.press('right', 'trigger', 1); await X.press('right', 'trigger', 0); }); await sleep(500);   // (at the floor)
  ok(await O.evaluate((n) => X.st().st === 'turn' && X.st().turn === n, nO), 'pointed at nobody, it doesn\'t go off');
  const aimed = await O.evaluate(() => X.aim(1001));
  ok(took && aimed === 1001, `on your turn you take it and point it at an ape (${aimed})`);
  await sleep(600);
  const seen = await M.evaluate((n) => { const g = X.D.gun.mesh.position, p = window.__net.remotes.players.get(n); return { hand: g.distanceTo(p.hands.R), at: X.D.arrow.visible ? X.D.pointed.v : -1 }; }, nO);
  ok(seen.hand < 0.15 && seen.at === 1001, `the other player sees it in your hand, pointing at that ape (${seen.hand.toFixed(2)} m, ${seen.at})`);
  await O.evaluate(async () => { await X.press('right', 'trigger', 1); await X.press('right', 'trigger', 0); });
  ok(await both(() => X.st().st === 'res' && X.st().r === 'safe' && X.st().tg === 1001 && X.st().c >= 1), 'the trigger: a click, on both screens');
  await O.evaluate(() => X.press('right', 'squeeze', 0));
  ok(await both(() => X.st().turn === 1001 && X.st().r === ''), 'and the ape it was pointed at gets the gun');
  // the master shoots the other player: the first hit takes its left arm, and it gets the gun next
  const shoot = async (p, from, to, chamber, more = {}) => {
    await M.evaluate(([n, c, m]) => X.turn(n, c ?? X.D.game.c, m), [from, chamber, more]);
    await until(p, (n) => X.st().st === 'turn' && X.st().turn === n, from); await sleep(500);
    await p.evaluate(() => X.take());
    const at = await p.evaluate((n) => X.aim(n), to);
    await p.evaluate(async () => { await X.press('right', 'trigger', 1); await X.press('right', 'trigger', 0); });
    return at;
  };
  const letGo = (p) => p.evaluate(async () => { await X.press('right', 'squeeze', 0); await X.press('left', 'squeeze', 0); });
  await shoot(M, nM, nO, null);
  ok(await both((n) => X.st().r === 'boom' && X.st().vi === n && X.st().lv[n] === 1 && X.D.game.al.includes(n) && window.__proto.bodies.some((b) => b.ape?.id >= 600000), nO) && await until(O, () => window.__net.G.LOST_ARMS.L && X.D.me.seat >= 0), 'the first hit takes an arm: it lies there on both screens, and the ape still sits');
  await letGo(M);
  ok(await both((n) => X.st().turn === n && X.st().r === '' && X.st().c === 0 && X.D.game.rd === 1, nO), 'the drum is loaded and spun again, and whoever was hit gets the gun');
  // what lies on the table: O has an arm left, a banana and gunpowder, then a lens and a key
  await M.evaluate((n) => X.turn(n, 3, { it: { [n]: [2, 3, 1] } }), nO);
  await until(O, (n) => X.st().st === 'turn' && X.st().turn === n && X.D.game.it[n]?.[0] === 2, nO); await sleep(300);
  const ate = await O.evaluate(async () => { const k = await X.pick(0, 'right'); return k; });
  await sleep(300);
  const shown = await M.evaluate((n) => X.D.holds.get(n)?.R, nO);
  await O.evaluate(() => X.near('eye', 'right'));
  ok(ate === 2 && shown === 0 && await both((n) => X.st().lv[n] === 2 && X.D.game.it[n][0] === 0, nO) && await until(O, () => !window.__net.G.LOST_ARMS.L), 'a banana to the mouth: the arm is back, on both screens');
  await O.evaluate(async () => { await X.take(); await X.aim(1001); await X.pick(1); });
  await O.evaluate(() => X.near('gun'));
  ok(await both((n) => X.st().x2 === 1 && X.D.game.it[n][1] === 0, nO), 'gunpowder to the gun: the next boom hits twice');
  await letGo(O);
  await M.evaluate((n) => X.turn(n, X.D.game.c, { it: { [n]: [1, 4, 0] } }), nO);
  await until(O, (n) => X.st().st === 'turn' && X.st().turn === n && X.D.game.it[n]?.[0] === 1, nO); await sleep(300);
  await O.evaluate(() => { const f = CanvasRenderingContext2D.prototype.fillText; window.__said = []; CanvasRenderingContext2D.prototype.fillText = function (t, ...a) { window.__said.push(t); return f.call(this, t, ...a); }; });
  await O.evaluate(async () => { await X.pick(0); await X.near('eye'); });
  ok(await until(O, () => window.__said.includes('LOADED')) && await until(M, (n) => X.D.game.it[n][0] === 0, nO), 'the lens to the eye shows a loaded chamber, to that ape alone');
  const drum = await M.evaluate(() => X.D.game.n);
  await O.evaluate(async () => { await X.pick(1); await X.near('gun'); });
  ok(await both((n) => X.D.game.n > n && X.st().c === 0 && X.st().st === 'spin', drum) && await both((n) => X.st().st === 'turn' && X.st().turn === n, nO), 'the key loads and spins the drum again, and it is still that ape\'s turn');
  await letGo(O);
  // the pan: O holds it before its face, and M's bullet flies back at M
  await M.evaluate(([n, o]) => X.turn(n, X.D.game.c, { it: { [o]: [5, 0, 0] } }), [nM, nO]);
  await until(M, (n) => X.st().st === 'turn' && X.st().turn === n, nM); await sleep(400);
  await M.evaluate(() => X.take()); await M.evaluate((n) => X.aim(n), nO);
  const pan = await O.evaluate(async () => {
    const G = window.__net.G, V = X.V, k = await X.pick(0, 'right'), e = G.camera.getWorldPosition(V([0, 0, 0])), g = X.D.gun.mesh.position, w = g.clone().sub(e).normalize();
    // the plate is over the fist: find where the fist goes from where the plate is now
    const c = window.__xr.controllers.right; c.quaternion.set(0, 0, 0, 1); await X.frames(3);
    for (let i = 0; i < 3; i++) { const h = G.hands.find((x) => x.handedness === 'right').grip.getWorldPosition(V([0, 0, 0])), p = X.D.panAt(); await X.hand('right', [h.x + e.x + w.x * 0.25 - p.x, h.y + e.y + w.y * 0.25 - p.y, h.z + e.z + w.z * 0.25 - p.z]); }
    return { k, cover: X.D.me.cover };
  });
  await until(M, (n) => X.D.covers.get(n), nO, 2000);
  await M.evaluate(async () => { await X.press('right', 'trigger', 1); await X.press('right', 'trigger', 0); });
  ok(pan.k === 5 && pan.cover && await both(([m, o]) => X.st().r === 'bounce' && X.st().tg === o && X.st().vi === m && X.st().lv[m] === 1 && X.st().lv[o] === 2, [nM, nO]), `a frying pan before the face sends the bullet back at whoever fired it (${JSON.stringify(pan)})`);
  await letGo(M); await letGo(O);
  // a tomato out of a bucket, thrown at M
  await until(O, () => X.st().r === '');
  const tom = await O.evaluate(async (n) => {
    const e = window.__net.G.camera.getWorldPosition(X.V([0, 0, 0])), b = X.D.buckets.slice().sort((p, q) => p.distanceTo(e) - q.distanceTo(e))[0];
    await X.hand('right', [b.x, b.y + 0.08, b.z]); await X.press('right', 'squeeze', 1);
    const had = X.D.me.items.R?.slot; 
    await X.hand('right', [e.x, e.y + 0.1, e.z]);
    const to = X.headOf(n), h = X.V([e.x, e.y + 0.1, e.z]); X.D.me.items.R.trail = [];
    await X.press('right', 'squeeze', 0);
    X.D.throwIt(h, X.D.tomatoes.lob(h, to, 0.5), window.__net.net.myNr);
    return had;
  }, nM);
  ok(tom === 9 && await until(M, () => X.D.splats > 0) && await until(M, () => window.__net.G.camera.children.some((o) => o.visible && o.material?.color?.getHex() === 0x8a0000)), 'a tomato out of the bucket hits the other player in the face');
  // two bullets' worth: with gunpowder one hit is enough
  // the master shoots the other player, with the loaded chamber next
  const at = await shoot(M, nM, nO, null, { x2: 1 });
  const boom = await both((n) => X.st().r === 'boom' && X.st().tg === n && !X.D.game.al.includes(n) && window.__proto.bodies.some((b) => b.ape?.id >= 600000), nO);
  ok(at === nO && boom, 'a boom with gunpowder takes both lives: the other player is out, and its body lies there on both screens');
  await M.evaluate(() => X.press('right', 'squeeze', 0));
  ok(await until(M, (n) => window.__net.remotes.players.get(n).look.hidden === true, nO, 3000), 'its ape is gone while the body falls');
  ok(await until(O, () => X.D.me.seat < 0 && !window.__net.G.HOOKS.carried) && await until(M, (n) => !window.__net.remotes.players.get(n).look.hidden, nO), 'then it is back on its feet to watch');
  ok(await both(() => X.st().st === 'spin' || X.st().c === 0), 'the drum is loaded and spun again');
  // a computer ape shoots the other one; the master doesn't pull in time: the house wins, then the next game
  await until(M, () => X.st().r === '');
  await M.evaluate(() => { X.turn(1001, 5, { al: [window.__net.net.myNr, 1001, 1002], it: { 1001: [1, 0, 0] } }); });
  ok(await both(() => X.st().st === 'use' && X.D.game.u === 0) && await both(() => X.st().r !== '' && X.st().tg > 0 && X.st().ev[1] === 1001, null, 20000), 'a computer ape uses its lens and takes its turn by itself');
  await M.evaluate((n) => { X.D.T.turn = 1; X.turn(n, 5, { lv: { [n]: 1, 1001: 2, 1002: 2 } }); }, nM);
  ok(await both((n) => X.st().r === 'chicken' && !X.D.game.al.includes(n), nM), 'waiting too long costs a life, and the last one puts you out');
  ok(await both(() => X.st().ph === 'end' && X.st().w === -1), 'no player left at the table: the house wins');
  ok(await both(() => X.st().ph === 'start', null, 15000) && await both(() => !window.__proto.bodies.some((b) => b.ape?.id >= 600000) && X.D.bots.apes.players.size === 0), 'and the table is cleared for the next game');
  // the master leaves in the middle of a game: the other one goes on with it
  await M.evaluate(() => { X.D.T.turn = 25; X.D.begin(); });
  await until(O, () => X.st().ph === 'play');
  await M.evaluate((n) => X.turn(n, 5), nM);
  await until(O, (n) => X.st().turn === n && X.st().st === 'turn', nM);
  leave(M); await M.close();
  ok(await until(O, (n) => !X.D.game.al.includes(n) && X.st().ph === 'play' && X.st().turn !== n, nM, 15000), 'when the master leaves on its turn, the game goes on without it');
  // back to the lobby: nothing of the den stays behind
  await O.evaluate(() => window.__net.G.setMap('lobby'));
  ok(await until(O, () => window.__proto.currentMap === 'lobby' && !window.__net.G.scene.getObjectByName('Roulette').visible && !window.__net.G.HOOKS.carried && !window.__net.G.LOST_ARMS.L && window.__proto.roulette.debug.bots.apes.players.size === 0), 'leaving for the lobby puts everything away');
  leave(O); await O.close();
}

// ---------- the watch on your right wrist, with the left index finger: it grows, every button, sloppy pokes ----------
async function watchChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: skipped)'); return; }
  const A = await openClient(browser, 'A', '?map=lobby', fs.readFileSync(process.env.IWER_JS, 'utf8'));
  await enterVR(A);
  const r = await A.evaluate(async () => {
    const P = window.__proto, G = window.__net.G, V = X.V, O = G.lobby.spawn, out = {}, tip = V([0, 0, 0]);
    await X.head(O.x, 0, O.z, [0, -1]);
    const eye = G.camera.getWorldPosition(V([0, 0, 0]));   // (you are an ape: low)
    const face = P.watch.children[1], left = G.hands.find((q) => q.handedness === 'left'), rest = () => X.hand('left', [eye.x - 0.3, eye.y - 0.2, eye.z - 0.1], [0.6, -0.5, -0.6]);
    // the right arm across your chest, the back of the hand turned up to your eyes
    const right = G.hands.find((q) => q.handedness === 'right'), at = [eye.x - 0.1, eye.y - 0.26, eye.z - 0.34], Q = G.camera.quaternion.constructor, M = G.camera.matrixWorld.constructor;
    await X.hand('right', at, [-1, 0, 0]);
    const body = P.playerBody.getWorldQuaternion(new Q()), turn = window.__xr.controllers.right.quaternion, grip = right.grip.getWorldQuaternion(new Q());
    const want = new Q().setFromRotationMatrix(new M().makeBasis(V([0, 0.8, 0.6]), V([1, 0, 0]), V([0, 0.6, -0.8])));
    const q = body.clone().invert().multiply(want).multiply(grip.invert()).multiply(body).multiply(new Q(turn.x, turn.y, turn.z, turn.w));
    turn.set(q.x, q.y, q.z, q.w); await X.frames(2); await X.hand('right', at);
    // the fingertip to x, y on the face, z m in front of it
    const to = async (x, y, z) => {
      for (let i = 0; i < 3; i++) {
        face.updateWorldMatrix(true, false); const t = face.localToWorld(V([x, y, z]));
        G.indexTip(left, tip); const g = left.grip.getWorldPosition(V([0, 0, 0]));
        await X.hand('left', [g.x + t.x - tip.x, g.y + t.y - tip.y, g.z + t.z - tip.z]);
      }
    };
    const wait = (ms) => new Promise((d) => setTimeout(d, ms)), now = () => JSON.stringify(G.settings), m = 0.07 / 256;
    // one poke: dx, dy: how far off the button's middle (in halves of the button); true: this button and no other
    const poke = async (b, dx, dy, deep) => {
      const x = b.at.x + dx * b.w * m / 2, y = b.at.y + dy * b.h * m / 2, was = { ...G.settings };
      await to(x, y, 0.07); await wait(150); await X.frames(2); await to(x, y, 0.05);
      const early = now() !== JSON.stringify(was);
      await to(x, y, deep); const did = Object.keys(was).filter((k) => was[k] !== G.settings[k]);
      await to(x, y, 0.05);
      const good = !early && did.length === 1 && did[0] === b.key;
      if (!good) (out.bad ??= []).push(`${b.key} ${dx} ${dy}: ${early ? 'too early' : did.join('+') || 'nothing'}`);
      return good;
    };
    const mid = () => { G.settings.volume = 0.5; G.settings.brightness = 1; G.settings.height = 0.7; document.getElementById('goreLow').dispatchEvent(new Event('change')); };   // (that applies them: a height still to come would move you in the middle of a poke)
    await rest(); await wait(200); out.small = face.scale.x;
    out.middle = []; out.sloppy = [];
    for (const b of P.watchButtons) { mid(); out.middle.push(await poke(b, 0, 0, 0.004)); }
    out.big = face.scale.x; out.wide = Math.round(P.watchButtons[0].w * m * face.scale.x * 1000);
    for (const b of P.watchButtons) for (const [dx, dy, deep] of [[-0.8, 0.8, 0.006], [0.8, -0.8, -0.03]]) { mid(); out.sloppy.push(await poke(b, dx, dy, deep)); }
    // a finger that slides from one button onto the next presses only the first
    const [a, , c] = P.watchButtons; mid(); await to(a.at.x, a.at.y, 0.05); await to(a.at.x, a.at.y, 0);
    const light = G.settings.brightness; await to(c.at.x, c.at.y, 0); out.slide = G.settings.brightness === light;
    await to(c.at.x, c.at.y, 0.05);
    await rest(); await wait(300); await X.frames(3); out.after = face.scale.x;
    return out;
  });
  console.log('  watch', JSON.stringify(r));
  ok(r.small === 1 && r.big > 1.5 && r.after === 1 && r.wide >= 25, `the watch grows for a finger and shrinks again (its buttons are ${r.wide} mm wide)`);
  ok(r.middle.every(Boolean), `every button of the watch works with the other hand's fingertip (${r.middle.filter(Boolean).length} of ${r.middle.length})`);
  ok(r.sloppy.every(Boolean), `and when you hit its corner, or push too deep (${r.sloppy.filter(Boolean).length} of ${r.sloppy.length})`);
  ok(r.slide, 'a finger sliding over the watch presses one button, not all');
  leave(A); await A.close();
}

// ---------- the lobby in a pretend headset: every button and paint tin with the tip of the finger you see ----------
async function lobbyChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: skipped)'); return; }
  const A = await openClient(browser, 'A', '?map=lobby', fs.readFileSync(process.env.IWER_JS, 'utf8'));
  await enterVR(A);
  const r = await A.evaluate(async () => {
    const P = window.__proto, G = window.__net.G, V = X.V, L = G.lobby, h = () => G.hands.find((q) => q.handedness === 'right'), out = {};
    const at = (o) => { o.updateWorldMatrix(true, false); return o.getWorldPosition(V([0, 0, 0])); };
    // the right index fingertip to t, coming down on it from 15 cm above; back: which way you stand from it
    const poke = async (t, back, depth = 0.015) => {
      await X.head(t.x + back[0] * 0.6, 0, t.z + back[1] * 0.6, [-back[0], -back[1]]);
      await X.hand('right', [t.x + back[0] * 0.2, t.y + 0.35, t.z + back[1] * 0.2], [-back[0] * 0.3, -1, -back[1] * 0.3]);
      const tip = V([0, 0, 0]), touch = async (y) => { for (let i = 0; i < 2; i++) { G.indexTip(h(), tip); const g = h().grip.getWorldPosition(V([0, 0, 0])); await X.hand('right', [g.x + t.x - tip.x, g.y + y - tip.y, g.z + t.z - tip.z]); } G.indexTip(h(), tip); return tip.distanceTo(V([t.x, y, t.z])); };
      const off = await touch(t.y + 0.15);
      for (const y of [0.09, 0.05, 0.025, 0.01, -depth]) await touch(t.y + y);
      await X.frames(3);
      const high = h().grip.getWorldPosition(V([0, 0, 0])).y - t.y;   // the palm is still well above it
      await touch(t.y + 0.15); await X.hand('right', [t.x + back[0] * 0.4, t.y + 0.4, t.z + back[1] * 0.4]);
      return { off, high };
    };
    const R = L.radio, key = () => JSON.stringify([R.state.track, R.state.playing]);
    out.radio = [];
    for (const i of [2, 0, 1]) { const k = key(), c = at(R.buttons[i].cap); out.palm = await poke(V([c.x, c.y + 0.004, c.z]), [0, -1], 0.004); out.radio.push(key() !== k); }
    out.dye = 0;
    for (const b of L.buckets) { const c = at(b.g); G.setMyColor(0x123456); await poke(V([c.x, c.y + 0.16, c.z]), [-1, 0]); if (G.myColor === b.color) out.dye++; }
    out.tins = L.buckets.length;
    const pk = G.modePickers[0], q = pk.g.getWorldQuaternion(G.camera.quaternion.clone()), side = V([0, 0, 1]).applyQuaternion(q);
    out.modes = [];
    G.scene.visible = true;   // (a button only works where it can be seen)
    for (const t of pk.tiles) { const c = at(t.mesh); await poke(V([c.x, c.y + 0.02, c.z]), [side.x, side.z]); out.modes.push(pk.sel); }
    G.scene.visible = false;
    out.shop = [];
    for (const s of L.store.stands) { const w = G.myCosmetics, c = at(s.btn); await poke(V([c.x, c.y + 0.03, c.z]), s.out); out.shop.push(G.myCosmetics !== w); await new Promise((d) => setTimeout(d, 700)); }
    out.outfit = [];   // the two buttons for everything at once: all off, then all on
    for (const s of [...L.store.sets].reverse()) { const c = at(s.btn); await poke(V([c.x, c.y + 0.03, c.z]), s.out); out.outfit.push(G.myCosmetics); await new Promise((d) => setTimeout(d, 700)); }
    {   // one thing in each place at most, and the cape flies up behind you when you run forward, then hangs again
      const { COSMETICS, oneEach } = await import('./cosmetics.js'), of = (m) => COSMETICS.filter((c) => c.shop && m & c.bit).map((c) => c.shop.section);
      out.places = of(out.outfit[1]).sort().join(); out.clash = of(oneEach(511)).length;
      G.setMyCosmetics(256); await new Promise((d) => setTimeout(d, 500));
      let cloth = null; G.scene.traverse((o) => { if (o.userData.swing) cloth = o; });
      const S = cloth.userData.swing, up = cloth.parent.matrixWorld, was = up.clone(), R = { info: { render: { frame: 1e9 } } }, clock = performance.now;
      let t = clock.call(performance) + 1000; performance.now = () => t;
      const go = (n, v) => { const f = V([0, 0, -1]).transformDirection(up); for (let i = 0; i < n; i++) { t += 14; R.info.render.frame++; for (const k of [0, 1, 2]) up.elements[12 + k] += f.getComponent(k) * v * 0.014; cloth.onBeforeRender(R); } return +S.back.toFixed(2); };
      out.cape = [go(90, 0), go(60, 5), go(150, 0)];
      performance.now = clock; up.copy(was); G.setMyCosmetics(0);
    }
    out.beasts = [];   // the monster store, all free (with prices: monsterChecks): on with one poke, a second changes nothing, the other one again
    {
      const [bone, grave] = L.beasts.stands, W = G.wallet, go = async (s) => { const c = at(s.btn); await poke(V([c.x, c.y + 0.03, c.z]), [1, 0]); out.beasts.push(`${W.coins} ${W.equipped.id}`); await new Promise((d) => setTimeout(d, 700)); };
      await go(grave); W.earn(200); await go(grave); await go(bone);
      out.alive = L.beasts.stands.filter((s) => s.live?.root.visible).length;
    }
    // the flashlight on A, and a snap turn
    const O = L.spawn;
    await X.head(O.x, 0, O.z, [0, -1]);
    await X.press('right', 'a-button', 1); await X.press('right', 'a-button', 0); out.torch = [G.flashlight.on];
    await X.press('right', 'a-button', 1); await X.press('right', 'a-button', 0); out.torch.push(G.flashlight.on);
    const yaw = () => G.rig.rotation.y, y0 = yaw();
    window.__xr.controllers.right.updateAxes('thumbstick', 1, 0); await X.frames(3); window.__xr.controllers.right.updateAxes('thumbstick', 0, 0); await X.frames(3);
    out.turn = Math.round(Math.abs(G.rig.quaternion.angleTo(G.rig.quaternion.clone().setFromAxisAngle(V([0, 1, 0]), y0))) * 57.3);
    return out;
  });
  console.log('  lobby', JSON.stringify(r));
  ok(r.torch[0] === true && r.torch[1] === false && r.turn > 10, `A turns the flashlight on and off, the stick turns you (${r.turn} degrees)`);
  ok(r.radio.every(Boolean), 'the boombox: next, pause and play with a fingertip');
  ok(r.dye === r.tins, `every paint tin dyes your coat when a finger dips in it (${r.dye} of ${r.tins})`);
  ok(new Set(r.modes).size === r.modes.length, `every mode can be picked with a fingertip (${r.modes})`);
  ok(r.shop.length === 8 && r.shop.every(Boolean), `every piece in the cosmetics store goes on with a fingertip (${r.shop.filter(Boolean).length} of ${r.shop.length})`);
  ok(r.outfit[0] === 0 && r.places === 'back,face,head' && r.clash === 3, `the outfit buttons take everything off, and give one thing for each place (${r.outfit}: ${r.places})`);
  ok(r.cape[0] < 0.15 && r.cape[1] > 0.6 && r.cape[2] < 0.15, `the cape hangs, flies out behind a running ape, and hangs again (${r.cape})`);
  ok(r.beasts.join() === '50 gravetail,250 gravetail,250 bonegrin' && r.alive === 2, `the monster store by fingertip: Gravetail is free and on with one poke, no coins taken, then Bonegrin again; both alive in their cages (${r.beasts}; ${r.alive})`);
  leave(A); await A.close();
}

// the fires that belong to a map (arena/pit.js: the bowls) burn whoever puts a hand or himself in them
async function mapFireChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: the map fire checks are skipped)'); return; }
  const A = await openClient(browser, 'A', '?map=arena&solo=1', fs.readFileSync(process.env.IWER_JS, 'utf8'));
  const until = (fn, ms = 8000) => A.waitForFunction(fn, null, { timeout: ms }).then(() => true, () => false);
  await until(() => window.__proto.arena && window.__net.net.map === 'arena' && window.__net.net.joined, 120000);
  await enterVR(A);
  await until(() => X.d.game.ph === 'vote' && (X.d.game.votes = { [window.__net.net.myNr]: 0 }, X.d.game.t = 0, true), 30000);   // (the vote and its end at once: no coin toss between)
  await until(() => X.d.game.ph === 'match' && X.d.area === X.d.maps[0], 20000);
  const at = (hand) => A.evaluate(async (hand) => {   // beside the first bowl, a hand over it or well away from it
    const f = X.d.area.fires[0];
    X.d.me.safeT = 0; X.d.me.hp = 100;
    await X.hand('left', [f.x + 1.1, f.y + 0.3, f.z + 0.3]);
    await X.head(f.x + 0.75, f.y - 1, f.z, [-1, 0]);
    await X.hand('right', hand ? [f.x + 0.1, f.y + 0.35, f.z] : [f.x + 0.75, f.y + 0.3, f.z - 0.5]);
    const hp = X.d.me.hp; await new Promise((r) => setTimeout(r, 1500));
    return Math.round(hp - X.d.me.hp);
  }, hand);
  const fires = await A.evaluate(() => X.d.area.fires.length), near = await at(false), inIt = await at(true);
  ok(fires >= 4 && near <= 0 && inIt >= 10, `a hand in a fire bowl burns (${inIt} health in 1.5 s), beside it nothing happens (${near})`);
  await A.evaluate(async () => { const f = X.d.area.fires[0]; X.d.me.hp = 9; await X.hand('right', [f.x, f.y + 0.3, f.z]); });
  const dead = await until(() => X.d.me.dead, 4000), sc = await A.evaluate(() => X.d.game.sc);
  ok(dead && Object.values(sc).every((v) => v[0] <= 0), `it can kill you, and nobody gets the point (${JSON.stringify(sc)})`);
  leave(A); await A.close();
}

// two map changes while the first room is still answering: you end up in the second map's room
// walls never hold you: a push off one while you fly along it leaves you at the speed you pushed with, whatever
// moving on your hands is smooth (move/flow.js)
async function moveChecks(browser) {
  const A = await openClient(browser, 'A');
  const r = await A.evaluate(() => {
    const P = window.__proto, hs = P.hands, rig = P.rig, D = 1 / 72, out = {};
    P.G.renderer?.setAnimationLoop(null);
    let y0 = 0;   // hand height at which it presses 1 cm into the ground
    const set = (i, y, z) => hs[i].grip.position.set(i ? 0.3 : -0.3, y, z), step = (dt = D, real = dt) => P.stepLocomotion(dt, real), plant = () => { y0 = 0.05 - rig.position.y; };
    const start = (z = 6) => {
      P.G.camera.position.set(0, 0.8, 0); rig.quaternion.identity(); P.wallRun.stop();
      for (const [i, h] of hs.entries()) {
        h.source = { handedness: i ? 'right' : 'left', gamepad: { buttons: [{ value: 0 }, { value: 0 }], axes: [0, 0, 0, 0] } };
        h.handedness = h.source.handedness; rig.add(h.grip); h.grip.matrixAutoUpdate = true; h.anchor = null; h.lastW = null; h.run = undefined; set(i, 0.5, 0);
      }
      rig.position.set(0, 0, z); P.velocity.set(0, 0, 0);
      for (let k = 0; k < 20; k++) step();
      plant();
    };
    // one hand pushes, the other just rests: both count, and nothing jumps when either lets go
    out.pair = [0, 1].flatMap((mover) => [0, 1].map((lift) => {
      start();
      for (let k = 0; k < 20; k++) { set(mover, y0, -0.2 + k * 0.02); set(1 - mover, y0 - 0.004, -0.1); step(); }
      const z = rig.position.z; set(lift, 0.4, 0); step();
      return [+(6 - z).toFixed(3), +Math.abs(z - rig.position.z).toFixed(3)];
    }));
    // both hands just held on the ground: you stay where you are
    start(); for (let k = 0; k < 720; k++) { for (const i of [0, 1]) set(i, y0 + 0.002 * Math.sin(k * 1.7 + i), 0.002 * Math.sin(k * 2.3 + i * 2)); step(); }
    out.still = +Math.hypot(rig.position.x, rig.position.z - 6).toFixed(3);
    // the same push at every frame rate, and with one frame that took far too long
    const push = (hz, late) => {
      start(); const T = 0.16; let t = 0, n = 0;
      const at = (q) => { for (const i of [0, 1]) set(i, y0 - 0.7 * 2 / T * q * q, 0.7 * 2 / T * q * q); };
      at(0); step(1 / hz);
      while (t < T - 1e-6) { const real = Math.min(T - t, ++n === 3 && late ? 0.1 : 1 / hz); t += real; at(t); step(Math.min(real, 0.05), real); }
      set(0, 0.6, 0.3); set(1, 0.6, 0.3); step(1 / hz);
      return +P.velocity.length().toFixed(2);
    };
    out.launch = [36, 60, 72, 90, 120].map((hz) => push(hz)); out.late = push(72, true);
    // running: strokes of 3 m/s, a tenth of a second between them
    start(10); const sp = []; let was = -1;
    for (let t = 0; t < 2.4; t += D) {
      const k = Math.floor(t / 0.3), ph = t - k * 0.3, i = k % 2;
      if (k !== was) { was = k; plant(); }
      set(1 - i, 0.35, 0); set(i, ph < 0.2 ? y0 : 0.35, ph < 0.2 ? -0.3 + 3 * ph : 0.2);
      const z = rig.position.z; step(); if (t > 0.8) sp.push((z - rig.position.z) / D);
    }
    out.run = [Math.min(...sp), Math.max(...sp)].map((x) => +x.toFixed(2));
    for (const i of [0, 1]) set(i, 0.5, 0);
    { const z = rig.position.z; for (let k = 0; k < 72; k++) step(); out.stops = [+(z - rig.position.z).toFixed(2), +P.velocity.length().toFixed(2)]; }
    // a snap turn with both hands on the ground: you turn on the spot
    start(); for (let k = 0; k < 10; k++) { set(0, y0, 0); set(1, y0, 0); step(); }
    { const q = rig.quaternion.clone(), p = rig.position.clone(), ax = hs[1].source.gamepad.axes; ax[2] = 0; P.stepSnapTurn(); ax[2] = 1; P.stepSnapTurn(); ax[2] = 0; for (let k = 0; k < 10; k++) step(); P.stepSnapTurn();
      out.turn = [Math.round(q.angleTo(rig.quaternion) * 180 / Math.PI), +p.distanceTo(rig.position).toFixed(3)]; }
    return out;
  });
  console.log('  moving', JSON.stringify(r));
  ok(r.pair.every(([far, jump]) => far > 0.15 && far < 0.25 && jump < 0.02), `two hands share a push, and letting go with one doesn't throw you (went, jumped: ${r.pair.join(' | ')} m)`);
  ok(r.still < 0.03, `hands held on the ground keep you there (${r.still} m in 10 s)`);
  ok(Math.max(...r.launch) - Math.min(...r.launch) < 0.15 && Math.abs(r.late - r.launch[2]) < 0.8, `a push is as strong at 36 to 120 frames a second (${r.launch} m/s) and with a late frame in it (${r.late})`);
  ok(r.run[0] > 2.4 && r.run[1] < 3.5, `strokes flow into each other (${r.run[0]} to ${r.run[1]} m/s)`);
  ok(r.turn[0] === 30 && r.turn[1] < 0.02, `you can turn with your hands on the ground, on the spot (${r.turn[0]} degrees, ${r.turn[1]} m)`);
  ok(r.stops[0] < 1 && r.stops[1] < 0.05, `and you still stop without them (${r.stops[0]} m)`);
  await A.close();
}

// the wall run (move/wallrun.js) does; and a run still works with nothing but your hands
async function wallChecks(browser) {
  const A = await openClient(browser, 'A');
  const r = await A.evaluate(() => {
    const P = window.__proto, hs = P.hands, rig = P.rig, dt = 1 / 72, WALL = 11.7;   // (the playground's side wall, looking along -z)
    const start = (gap, y, z, v) => {
      P.G.camera.position.set(0, 0.8, 0); rig.quaternion.identity(); P.wallRun.stop();
      for (const [i, h] of hs.entries()) {
        h.source = { handedness: i ? 'right' : 'left', gamepad: { buttons: [{ value: 0 }, { value: 0 }], axes: [0, 0, 0, 0] } };
        rig.add(h.grip); h.grip.matrixAutoUpdate = true; h.grip.position.set(-0.3, 0.6, -0.2); h.anchor = null; h.lastW = null; h.run = undefined;
      }
      rig.position.set(WALL - gap, y, z); P.velocity.set(...v);
    };
    const out = { push: [], run: null };
    for (const push of [0, 0.5, 1, 2, 3]) {   // 0.14 s on the wall: the arm swings back at 3 m/s and pushes off at push m/s
      start(0.6, 1.2, 8, [0.5, 1.5, -4]);
      let x0 = 0, slaps = 0; const v = [];
      for (let k = 0; k < 50; k++) {
        const g = WALL - rig.position.x, p = hs[1].grip.position;
        if (k < 8) p.set(g - 0.25 + k * 0.02, 0.62, -0.3);
        else if (k < 18) { x0 ||= g - 0.05; p.set(x0 + push * (k - 7) * dt, 0.62, -0.3 + (k - 8) * 3 * dt); } else p.set(0.2, 0.62, 0.1);
        const a = rig.position.x; P.stepLocomotion(dt); slaps = Math.max(slaps, P.wallRun.run.left > 0 ? 1 : 0);
        if (k >= 21) v.push((a - rig.position.x) / dt);
      }
      out.push.push([push, +v[0].toFixed(2), +v.at(-1).toFixed(2), slaps]);
    }
    start(0.5, 0.02, 10.5, [0.4, 3, -4]);
    const T = 0.5, len = 3 * 0.42 * T, on = [null, null]; let t = 0, k = 0;
    for (; k < 72 * 5; k++) {
      t += dt; const g = WALL - rig.position.x;
      for (let i = 0; i < 2; i++) {
        const ph = (t / T + i * 0.5) % 1, q = (ph - 0.42) / 0.58;
        if (ph < 0.42) { on[i] ??= Math.min(0.72, g - 0.04); hs[i].grip.position.set(on[i], 0.62 - 0.12 * ph / 0.42, -len * 0.45 + len * ph / 0.42); }
        else { on[i] = null; hs[i].grip.position.set(Math.min(0.72, g - 0.07) - 0.16 * Math.sin(Math.PI * q) - 0.02, 0.56, len * 0.55 - len * q); }
      }
      P.stepLocomotion(dt);
      if ((P.grounded && k > 30) || rig.position.z < -11) break;
    }
    out.run = [+(10.5 - rig.position.z).toFixed(1), P.wallRun.run.slaps];
    return out;
  });
  console.log('  walls', JSON.stringify(r));
  ok(r.push.every(([p, a, b, s]) => s && a >= p * 0.98 && b >= p * 0.9), `no wall pulls you: pushed off at ${r.push.map((x) => x[0])} m/s you leave at ${r.push.map((x) => x[1])} and still go ${r.push.map((x) => x[2])}`);
  ok(r.run[0] > 12 && r.run[1] >= 4, `a wall run goes on with your hands alone (${r.run[0]} m, ${r.run[1]} slaps)`);
  await A.close();
}

// blood that beats and dries, bruises, bloody hand prints
async function bloodChecks(browser) {
  const file = process.env.IWER_JS;
  if (!file) return console.log('(no IWER_JS: the blood checks are skipped)');
  const iwer = fs.readFileSync(file, 'utf8'), [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, undefined, iwer)));
  await Promise.all([A, B].map(async (p) => { await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 }); await enterVR(p); }));
  const until = (p, fn, arg, ms = 20000) => p.waitForFunction(fn, arg, { timeout: ms, polling: 100 }).then(() => true, () => false);
  // a fist's mark: it gets worse for some seconds, and worse again where it is hit again
  const br = await A.evaluate(async () => {
    const P = window.__proto, S = P.spatter, V = X.V, n = P.bodies.find((b) => b.ape?.id === 1).pieces.find((q) => q.name === 'torso_L').node, f = V([0, 0, 1]).transformDirection(n.matrixWorld), at = n.getWorldPosition(V([0, 0, 0])).addScaledVector(f, 0.17);
    S.punched(at, f.clone().negate(), 0.5); const b = S.bruises[0], first = b?.on, k = b?.k; S.punched(at, f.clone().negate(), 0.9);
    const n1 = S.bruises.length; await new Promise((r) => setTimeout(r, 3500));
    return { n1, first, k, again: b?.k, on: b?.on };
  });
  ok(br.n1 === 1 && br.again > br.k && br.on > br.first + 0.1, `a punch leaves a bruise that comes up slowly and gets worse if hit again (${JSON.stringify(br)})`);
  // a hand set down in a pool, then beside it, four times: each print has less blood in it, on both screens
  await B.evaluate(() => X.head(3, 0, 8, [-1, 0]));
  await A.evaluate(async () => {
    await X.head(0, 0, 8, [0, -1]); const b = window.__proto.blood;
    for (let i = 0; i < 60; i++) b.pour(0.3, 0, 7.5, 6, 1, true);
  });
  await B.evaluate(() => { const b = window.__proto.blood; for (let i = 0; i < 60; i++) b.pour(0.3, 0, 7.5, 6, 1, true); });
  await sleep(2500);
  const prints = () => { const d = window.__proto.blood.root.children.find((m) => m.isInstancedMesh), a = d.geometry.attributes.iD, l = []; for (let i = 0; i < d.count; i++) if (a.getX(i) >= 16) l.push(+a.getW(i).toFixed(2)); return l; };
  await A.evaluate(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms)), G = window.__net.G;
    const set = async (x, z) => { await X.head(x - 0.3, 0, z + 0.5, [0, -1]); await X.hand('right', [x, 0.5, z]); await wait(250); await X.hand('right', [x, 0.03, z]); await wait(700); await X.hand('right', [x, 0.5, z]); await wait(300); };
    await set(0.3, 7.5);
    for (let i = 0; i < 3; i++) await set(1.5 + i * 0.45, 7.3);
  });
  const pa = await A.evaluate(prints), pb = await B.evaluate(prints);
  ok(pa.length >= 3 && pa[1] < pa[0] && pa[2] < pa[1], `a hand that was in a pool leaves prints, each fainter (${pa})`);
  ok(pb.length >= 2, `B sees A's prints too (${pb})`);
  // a heart: every beat is slower and weaker once it is dying, then it stands still, and the wounds go on dripping
  const beat = await A.evaluate(async () => {
    const P = window.__proto, b = P.bodies.find((q) => q.ape?.id === 2), wait = (ms) => new Promise((r) => setTimeout(r, ms)), ape = b.ape;
    P.ripApe(b, null, null, b.pieces.find((q) => q.name === 'torso_L'), b.pieces.find((q) => q.name === 'upperarm_L')); await wait(300);
    const rate = async (ms) => { const a = ape.beat.at; await wait(ms); return (ape.beat.at - a) / ms * 1000; }, alive = ape.dead ? null : await rate(1000);
    if (!ape.dead) P.wounds.kill(P.bodies.find((q) => q.ape === ape && q.pieces.some((p) => p.name === 'torso_L')), X.V([0, 0, -1]));
    await wait(4000); const dying = await rate(1000), force = ape.beat.force;
    return { alive, dying, force, left: P.bodies.filter((q) => q.ape === ape).map((q) => +q.bleed.toFixed(1)) };
  });
  ok((beat.alive === null || beat.dying < beat.alive * 0.85) && beat.force < 0.75, `a dying heart beats slower and weaker (${JSON.stringify(beat)})`);
  await A.close(); await B.close();
}

async function roomsCheck(p, room) {
  await p.evaluate(() => { const N = window.__net.G.NET; N.setMap('lobby'); N.setMap('arena'); });
  const size = (m) => rooms.get(`${m}-${room}`)?.members.size ?? 0, t0 = Date.now();
  while (Date.now() - t0 < 8000 && !(size('arena') === 1 && !size('lobby') && await p.evaluate(() => window.__net.net.joined))) await sleep(200);
  await sleep(300);
  ok(size('arena') === 1 && !size('lobby') && await p.evaluate(() => window.__net.net.joined && window.__net.net.map === 'arena'), `changing maps twice in a row lands in the last one's room (${[...rooms].filter(([, r]) => r.members.size).map(([n]) => n)})`);
}

// gore/limits.js: far more gore than there is room for. Stepped by hand at 72 Hz, all in one go.
async function limitChecks(browser) {
  const A = await openClient(browser, 'A');
  const r = await A.evaluate(() => {
    const P = window.__proto, V = P.G.camera.position.constructor, L = P.LIMITS, dt = 1 / 72, out = {}, rnd = (a, b) => a + Math.random() * (b - a);
    // the box finder misses no box, on every map
    let missed = 0;
    const near = (cols) => { for (let i = 0; i < 20000; i++) { const p = new V(rnd(-30, 30), rnd(-0.5, 5), rnd(-30, 30)), n = P.boxes.near(cols, p.x, p.z); for (const c of cols) if (p.x >= c.min.x && p.x <= c.max.x && p.z >= c.min.z && p.z <= c.max.z && !n.includes(c)) missed++; } };
    near(P.colliders); near(P.G.lobby.colliders); near(P.colliders);
    out.missed = missed;
    // nor one that a ball (your body, a hand) only touches from outside
    let grazed = 0;
    for (let i = 0; i < 20000; i++) { const p = new V(rnd(-10, 10), rnd(-0.5, 5), rnd(-10, 10)), n = P.boxes.near(P.colliders, p.x, p.z), q = new V(); for (const c of P.colliders) if (q.copy(p).clamp(c.min, c.max).distanceTo(p) < 0.35 && !n.includes(c)) grazed++; }
    out.grazed = grazed;
    // every dummy torn into all its parts, and thrown up
    for (let k = 0; k < 200; k++) {
      const b = P.bodies.find((x) => x.ape && x.pieces.length > 1 && x.ape.joints.some((j) => j.intact && x.pieces.includes(j.a) && x.pieces.includes(j.b)));
      if (!b) break;
      const j = b.ape.joints.find((q) => q.intact && b.pieces.includes(q.a) && b.pieces.includes(q.b));
      P.ripApe(b, null, null, j.a, j.b);
    }
    const parts = P.bodies.filter((b) => b.rag);
    out.parts = parts.length;
    for (const b of parts) { b.pinned = false; b.sleeping = false; for (const l of b.rag.links) l.v.set(rnd(-1.5, 1.5), rnd(2, 4), rnd(-1.5, 1.5)); }
    const at = new V(0, 1.5, 0), up = new V(0, 1, 0), meshes = new Set();
    for (let i = 0; i < 300; i++) meshes.add(P.gibbing.spawn(at, new V(rnd(-2, 2), 3, rnd(-2, 2))).obj);
    for (let i = 0; i < 200; i++) P.blood.emit(at, up, 40, 2.5, 1.5);
    P.blood.step(dt);
    out.gibs = P.bodies.filter((b) => b.kind === 'gib').length; out.meshes = meshes.size; out.drops = P.blood.live;
    out.most = 0; out.rest = 0; out.fast = 0;
    for (let i = 0; i < 72 * 12; i++) {
      P.loose.step();
      out.most = Math.max(out.most, parts.filter((b) => !b.sleeping && !b.thrift).reduce((n, b) => n + b.rag.links.length, 0));
      for (const b of P.bodies.slice()) if (b.rag && P.bodies.includes(b)) P.stepRagdoll(b, dt);
      P.blood.step(dt);
      for (const b of parts) for (const l of b.rag.links) out.fast = Math.max(out.fast, l.v.length());
      if (parts.some((b) => !b.sleeping)) out.rest = (i + 1) / 72;
    }
    out.low = Math.min(...parts.flatMap((b) => b.rag.links.map((l) => l.x.y)));
    out.end = P.blood.live; out.still = P.bodies.filter((b) => b.rag).length;
    return out;
  });
  console.log('  limits', JSON.stringify(r));
  const L = await A.evaluate(() => window.__proto.LIMITS);
  // what is not worked out again because it didn't move (look/speed.js) is where three.js would put it
  const off = await A.evaluate(() => {
    const G = window.__proto.G, M = G.camera.matrixWorld.constructor, bad = [];
    G.scene.updateMatrixWorld();
    const go = (o, up) => {
      if (!o.visible) return;
      const m = o.matrixAutoUpdate && !Object.hasOwn(o, 'updateMatrix') ? new M().compose(o.position, o.quaternion, o.scale) : o.matrix.clone();
      m.premultiply(up);
      if (o.matrixWorldAutoUpdate && m.elements.some((v, i) => Math.abs(v - o.matrixWorld.elements[i]) > 2e-3)) bad.push(o.name || o.type);
      for (const c of o.children) go(c, o.matrixWorld);
    };
    go(G.scene, new M());
    return bad;
  });
  ok(r.grazed === 0 && off.length === 0, `nor one that a ball only touches; everything is where it should be (${off.slice(0, 5)})`);
  ok(r.missed === 0, 'the box finder misses no wall, floor or box');
  ok(r.gibs === L.gibs && r.meshes === L.gibs && r.drops <= L.drops && r.drops > L.drops * 0.8, `300 bits of meat and 8000 drops use ${r.meshes} and ${r.drops} slots, over and over`);
  ok(r.parts >= 40 && r.most <= L.loose, `of ${r.parts} parts thrown up at once, ${r.most} are worked out in full (at most ${L.loose})`);
  ok(r.still === r.parts && r.low > -0.02 && r.fast < 15 && r.rest < 11, `they all stay, on the floor (lowest ${r.low.toFixed(2)} m, fastest ${r.fast.toFixed(1)} m/s), at rest after ${r.rest.toFixed(1)} s`);
  ok(r.end < L.drops * 0.02, `and the blood has landed (${r.end} drops left)`);
  await A.close();
}

// ---------- hiccups ----------
// what goes wrong now and then: a headset that slept, controllers that come back the other way round, a map that didn't
// load at the first try, a kill whose part is called something else here
async function hiccupChecks(browser) {
  const iwer = process.env.IWER_JS && fs.readFileSync(process.env.IWER_JS, 'utf8');
  const A = await openClient(browser, 'A', '?map=lobby', iwer);
  const t = await A.evaluate(async () => {
    const { Timeline } = await import('./net/smooth.js'), run = (late) => {   // 20 updates a second; after 5 s the sender's clock is `late` s behind
      const T = new Timeline(); let next = 0, sent = 0, past = 0, n = 0;
      for (let now = 0; now < 15; now += 1 / 72) {
        if (now >= next) { next += 0.05; sent = now + 100 - (now > 5 ? late : 0); T.observe(sent, now + 0.04 + 0.02 * Math.abs(Math.sin(next * 91))); }
        const at = T.renderTime(now + 0.06, 1 / 72);
        if (now > 9) { n++; if (at > sent) past++; }
      }
      return { past: past / n, delay: T.delay };
    };
    return { calm: run(0), slept: run(30) };
  });
  console.log('  clocks', JSON.stringify(t));
  ok(t.slept.past < 0.05 && Math.abs(t.slept.delay - t.calm.delay) < 0.08, `an ape whose headset slept for half a minute moves smoothly again (${(t.slept.past * 100).toFixed(0)}% of the time guessed)`);
  // your own monster: its legs and tail know how fast you go
  const m = await A.evaluate(async () => {
    const { createBaboon, loadMonsterKit } = await import('./baboon/monster.js'), { MONSTERS } = await import('./baboon/monsters.js'), G = window.__net.G, V = G.camera.position.constructor, out = [];
    for (const M of MONSTERS) {
      const b = createBaboon(await loadMonsterKit(M, G.envMap), { groundAt: () => 0 }), eye = new V(0, b.eyeHeight, 0), q = new G.camera.quaternion.constructor();
      let slow = 0, jump = 0;
      const go = (dx) => { eye.x += dx; b.pose({ mode: 'player', eye, headQ: q, yaw: 0, hands: {} }, 1 / 72); };
      for (let i = 0; i < 90; i++) go(2.5 / 72);
      slow = Math.hypot(b.vel.x, b.vel.z);
      go(30); jump = Math.hypot(b.vel.x, b.vel.z);
      const bad = []; b.root.traverse((o) => { if (!Number.isFinite(o.matrixWorld.elements[12])) bad.push(o.name); });
      out.push({ id: M.id, slow, jump, bad: bad.length });
      b.dispose();
    }
    return out;
  });
  console.log('  own monster', JSON.stringify(m));
  ok(m.every((x) => Math.abs(x.slow - 2.5) < 0.3 && x.jump < 3 && !x.bad), 'the monster you are walks at the speed you go, and a jump to another place is no stride');
  // a map whose model doesn't come the first time
  let cut = 0;
  await A.route('**/baboon/game.js', (route) => { cut++; return route.abort(); }, { times: 1 });
  await A.evaluate(() => window.__net.G.setMap('baboon')); await sleep(300);
  const first = await A.evaluate(() => window.__net.G.currentMap);
  await A.evaluate(() => window.__net.G.setMap('baboon'));
  const then = await A.evaluate(() => window.__net.G.currentMap);
  ok(cut === 1 && first === 'lobby' && then === 'baboon', `a map that didn't load loads the next time you go there (${first}, then ${then})`);
  // someone else's kill, on a part that is called something else here
  await A.evaluate(() => window.__net.G.setMap('playground'));
  const k = await A.evaluate(() => { const G = window.__net.G, b = G.bodies.find((x) => x.ape && !x.ape.dead); G.netGore({ k: 'k', d: b.ape.id, p: 'torso_L~zz', h: [0, 0, 0], n: [0, 0, 1000], s: 'heart' }, 9); return b.ape.dead; });
  ok(k === true, 'a kill counts even when the part it hit has another name here');
  if (iwer) {
    await enterVR(A);
    const w = await A.evaluate(async () => {
      const P = window.__proto, G = P.G, C = window.__xr.controllers, side = (o) => { while (o && !G.hands.some((h) => h.grip === o)) o = o.parent; return G.hands.find((h) => h.grip === o)?.handedness; }, out = [];
      const look = () => [side(P.watch), side(G.flashlight.on ? P.torch : null)];
      G.setFlashlight(true, true); await X.frames(3); out.push(look());
      for (const s of ['right', 'left', null]) {   // both off, then back on, this one first
        if (!s) break;
        C.left.connected = C.right.connected = false; await X.frames(5);
        C[s].connected = true; await X.frames(5); C[s === 'left' ? 'right' : 'left'].connected = true; await X.frames(5);
        out.push(look(), [G.hands[0].handedness, G.hands[1].handedness]);
      }
      return out;
    });
    console.log('  controllers', JSON.stringify(w));
    ok(w[2][0] !== w[4][0] && [w[0], w[1], w[3]].every((x) => x[0] === 'right' && x[1] === 'right'), 'controllers that come back the other way round: the watch and the torch stay on the right');
  }
  leave(A); await A.close();
  // the body of a player who died lies in one place, on every screen
  const [C, D] = [await openClient(browser, 'C'), await openClient(browser, 'D')];
  for (const p of [C, D]) await p.waitForFunction(() => window.__net.net.players === 2, null, { timeout: 120000 });
  const nC = await C.evaluate(() => window.__net.net.myNr), away = [];
  for (const [w, part] of [['rocket', 'body'], ['katana', 'body'], ['shotgun', 'head']]) {
    await D.evaluate(([n, w, part]) => { const P = window.__proto, c = P.G.camera.getWorldPosition(P.G.camera.position.clone()); P.duel.me.safe = 0; P.duel.takeHit({ n: 999, p: part, s: 0, w, a: [c.x, c.y - (part === 'head' ? 0 : 0.35), c.z], d: [0.6, 0, 0.8] }, n); }, [nC, w, part]);
    const spots = (p) => p.evaluate(() => { const G = window.__net.G, id = Math.max(...G.bodies.map((b) => b.ape?.id ?? 0)); return { id, still: G.bodies.every((b) => b.ape?.id !== id || (b.sleeping && !b.netHeld)), at: Object.fromEntries(G.bodies.filter((b) => b.ape?.id === id).map((b) => [b.pieces.map((q) => q.name).sort().join('+'), b.obj.position.toArray()])) }; });
    for (const p of [C, D]) await p.waitForFunction(() => { const G = window.__net.G, id = Math.max(...G.bodies.map((b) => b.ape?.id ?? 0)); return id >= 700000 && G.bodies.every((b) => b.ape?.id !== id || (b.sleeping && !b.netHeld)); }, null, { timeout: 240000 });
    const [x, y] = [await spots(C), await spots(D)];
    for (const k in x.at) if (y.at[k]) away.push([w, k.slice(0, 24), +Math.hypot(...x.at[k].map((v, i) => v - y.at[k][i])).toFixed(2)]);
    await D.waitForFunction(() => !window.__proto.duel.me.dead, null, { timeout: 240000 });
  }
  console.log('  dead players', JSON.stringify(away));
  ok(away.length >= 5 && away.every((e) => e[2] < 0.1), 'the body of a player who died lies in the same place on every screen');
  // two cuts, and two hands, that cross on the way (whatever the other one does is heard here a second later)
  const slow = (code, ms) => Promise.all([C, D].map((p) => p.evaluate(([code, ms]) => { const c = window.__net.client, on = (window.__on ??= c.onEvent); c.onEvent = (k, ...a) => (k === code && ms ? setTimeout(() => on(k, ...a), ms) : on(k, ...a)); }, [code, ms])));
  const apart = (p) => p.evaluate(() => { const b = window.__net.G.bodies.filter((x) => x.ape?.id === 1); return { parts: b.map((x) => x.pieces.map((q) => q.name).sort().join('+')).sort(), dead: b.some((x) => x.ape.dead), at: Object.fromEntries(b.map((x) => [x.pieces.map((q) => q.name).sort().join('+'), x.obj.position.toArray()])) }; });
  const slice = (p, tilt, part) => p.evaluate(([tilt, part]) => { const P = window.__proto, V = P.G.camera.position.constructor, q = P.bodies.find((b) => b.ape?.id === 1 && b.pieces.some((x) => x.name === part)).pieces.find((x) => x.name === part), n = new V(tilt, 1, 0.1).normalize(); return !!P.cutting.cut({ d: 1, p: [part], n, q: q.kit.center.clone(), a: new V(0, 0, 1).cross(n).normalize(), lo: -1, hi: 1, v: new V(0, 0.5, 0), k: 0 }); }, [tilt, part]);
  await slow(2, 1000);
  const did = await Promise.all([slice(C, 0.1, 'forearm_L'), slice(D, 1.6, 'forearm_L')]);
  await sleep(1500);
  const [c0, d0] = [await apart(C), await apart(D)], t0 = Date.now();
  let [c1, d1] = [c0, d0];
  while (Date.now() - t0 < 60000) { [c1, d1] = [await apart(C), await apart(D)]; if (Date.now() - t0 > 3000 && JSON.stringify(c1.parts) === JSON.stringify(d1.parts) && c1.dead === d1.dead) break; await sleep(500); }
  console.log('  crossed cuts', JSON.stringify([did, c0.parts, d0.parts, c1.parts, d1.parts]));
  await slow(2, 0);
  ok(did.every(Boolean) && JSON.stringify(c0.parts) !== JSON.stringify(d0.parts) && JSON.stringify(c1.parts) === JSON.stringify(d1.parts) && c1.dead === d1.dead, `a dummy two apes cut at the same moment is soon in the same parts for both (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  for (const p of [C, D]) await p.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 });
  const things = [];
  for (const how of ['first drops', 'second drops', 'both drop', 'a moment later']) {   // (their grips are open: what isn't dropped at once is a frame later)
    await slow(7, 0);
    for (const p of [C, D]) await p.evaluate(() => { const w = window.__proto.armory.debug; window.grab = (at) => { const h = w.hands.R ? null : window.__proto.G.hands[1], was = h.pos.clone(); h.pos.copy(at); const did = w.onGrab(h); h.pos.copy(was); return did; }; w.emptyHands(); w.clearItems(); });
    await sleep(300);
    await C.evaluate(() => { const w = window.__proto.armory.debug, i = w.pads.findIndex((p) => p.kind === 'katana'); w.pads[i].t = 0; window.grab(w.pads[i].mesh.position); w.drop('R'); });
    await D.waitForFunction(() => window.__proto.armory.debug.items.size === 1, null, { timeout: 20000 });
    await sleep(500);
    await slow(7, 1000);
    const go = (p, drop) => p.evaluate((drop) => { const w = window.__proto.armory.debug, did = window.grab([...w.items.values()][0].p); if (drop) w.drop('R'); return did; }, drop);
    const g = await Promise.all([go(C, how === 'first drops' || how === 'both drop'), go(D, how === 'second drops' || how === 'both drop')]);
    await sleep(2500);
    for (const p of [C, D]) await p.waitForFunction(() => [...window.__proto.armory.debug.items.values()].every((i) => i.rest), null, { timeout: 60000 }).catch(() => {});
    const see = (p) => p.evaluate(() => { const w = window.__proto.armory.debug; return { lie: [...w.items.values()].map((i) => [i.kind, ...i.p.toArray().map((v) => +v.toFixed(1))]), rest: [...w.items.values()].every((i) => i.rest) }; });
    const [x, y] = [await see(C), await see(D)];
    things.push([how, g.every(Boolean) && JSON.stringify(x.lie) === JSON.stringify(y.lie) && x.lie.length === 1, x, y]);
  }
  await slow(7, 0);
  console.log('  two hands', JSON.stringify(things));
  ok(things.every((e) => e[1]), `two apes that take the same weapon at once: there is one of it, in one place (${things.map((e) => e[0] + ' ' + e[1]).join(', ')})`);
  leave(C); leave(D); await C.close(); await D.close();
}

// ---------- the loading screen (look/loading.js) ----------
async function loadingChecks(browser) {
  const iwer = process.env.IWER_JS && fs.readFileSync(process.env.IWER_JS, 'utf8');
  if (!iwer) { console.log('  (loading: no IWER_JS, skipped)'); return; }
  const A = await openClient(browser, 'A', '?map=lobby&loading=1', iwer);
  const over = () => A.waitForFunction(() => !window.__proto.loading.busy, null, { timeout: 180000 }).then(() => true, () => false);
  // turns the eye all the way round: how many shapes, pictures and shaders come up that weren't there before
  const round = () => A.evaluate(async () => { const G = window.__net.G, I = G.renderer.info, n = () => [I.memory.geometries, I.memory.textures, I.programs.length], was = n(), cam = G.camera.clone();
    G.scene.add(cam); G.camera.getWorldPosition(cam.position); G.scene.updateMatrixWorld();
    for (let i = 0; i < 6; i++) { cam.rotation.set(0, i * Math.PI / 3, 0); cam.updateMatrixWorld(true); G.renderer.xr.enabled = false; G.renderer.render(G.scene, cam); G.renderer.xr.enabled = true; }
    cam.removeFromParent(); return n().map((v, i) => v - was[i]); });
  ok(await A.evaluate(() => /beta version/i.test(document.getElementById('loading').textContent) && /all rights reserved/i.test(document.getElementById('loading').textContent)), 'the page says beta version, loading, and whose it is');
  ok(await over(), 'the first map comes up');
  const first = await round(); console.log('  new when you look round the lobby (shapes, pictures, shaders)', first);
  ok(first[0] <= 3 && first[2] === 0, 'nothing in the lobby is new to the graphics chip any more');
  await A.evaluate(() => document.querySelector('#VRButton').click());
  await A.waitForFunction(() => window.__net.G.renderer.xr.isPresenting);
  ok(await A.waitForFunction(() => window.__proto.loading.on, null, { timeout: 5000 }).then(() => true, () => false), 'coming into the headset you see it too');
  ok(await over(), 'and then the lobby');
  for (const map of ['playground', 'baboon', 'arena', 'lobby']) {
    const o = await A.evaluate(async (m) => { const P = window.__proto, G = window.__net.G; let seen = false, jump = 0; const go = P.setMap(m); await new Promise((r) => setTimeout(r, 50)); seen = P.loading.on; await go; for (const h of G.hands) jump = Math.max(jump, h.vel.length()); return { seen, jump, map: P.currentMap }; }, map);
    ok(o.seen && o.map === map && o.jump < 1 && await over(), `${map}: loads behind it, and your hands haven't thrown anything ${JSON.stringify(o)}`);
    const n = await round(); console.log(`  new when you look round (${map})`, n);
    ok(n[0] <= 6 && n[2] === 0, `${map}: nothing you see is new to the graphics chip`);
  }
  // a map that doesn't come: you are back where you were
  await A.evaluate(() => { window.__proto.loading.behind(() => Promise.reject(new Error('gone'))).catch(() => {}); });
  ok(await over(), 'work that fails behind it does not leave you in the dark');
  await A.close();
  for (const map of ['playground', 'baboon', 'arena']) {   // a link straight to a map
    const B = await openClient(browser, 'B', `?map=${map}&loading=1`, iwer);
    const up = await B.waitForFunction(() => !window.__proto.loading.busy, null, { timeout: 180000 }).then(() => true, () => false), at = await B.evaluate(() => window.__proto.currentMap);
    ok(up && at === map, `a link straight to ${map} opens it (${at})`);
    await B.close();
  }
}

// ---------- turning with the stick, new spots, the playground's edge ----------
// Your hands jump round with you when you turn: that is no throw, punch or cut, and what you hold comes along as it is.
async function jumpChecks(browser) {
  const iwer = process.env.IWER_JS && fs.readFileSync(process.env.IWER_JS, 'utf8');
  if (!iwer) { console.log('  (jumps: no IWER_JS, skipped)'); return; }
  const A = await openClient(browser, 'A', undefined, iwer);
  await A.waitForFunction(() => window.__proto.armory, null, { timeout: 120000 });
  await enterVR(A); await A.evaluate(WEAPON_HELP); await A.evaluate(FIST_HELP);
  const r = await A.evaluate(async () => {
    const P = window.__proto, G = P.G, V = X.V, out = { fist: 0, fast: 0, shape: 0, vel: 0 }, h = G.hands.find((x) => x.handedness === 'right'), R = window.__xr.controllers.right;
    const turn = async (x) => { R.updateAxes('thumbstick', x, 0); await X.frames(1); const v = h.vel.length(); await X.frames(2); out.vel = Math.max(out.vel, v, h.vel.length()); R.updateAxes('thumbstick', 0, 0); await X.frames(3); };
    // the right hand rests beside a dummy's head and jumps across it with the turn, there and back
    const across = async () => {
      const f = X.at(1, 'head_R'), a = 15 * Math.PI / 180, d = 0.55;
      await X.head(f.x, 0, f.z + d, [0, -1]);
      const e = G.camera.getWorldPosition(V([0, 0, 0]));
      await X.hand('right', [e.x + d * Math.sin(a), f.y, e.z - d * Math.cos(a)]); await X.press('right', 'squeeze', 1); await X.frames(12); out.vel = 0; const was = hurt();
      for (let i = 0; i < 4; i++) { await turn(-1); await turn(1); }
      out.fist = hurt() - was; await X.press('right', 'squeeze', 0);
    };
    const hurt = () => P.bodies.reduce((n, b) => n + (b.ape?.hurt ?? 0) + (b.ape?.dead ? 5 : 0), 0);
    await across();
    // a dummy's body in the hand: every part turns with you, none is flung
    const T = P.bodies.find((b) => b.ape?.id === 2), at = X.at(2, 'hand_R');
    await X.head(at.x, 0, at.z + 0.6, [0, -1]); await X.hand('right', at.toArray()); await X.press('right', 'squeeze', 1);
    const e = G.camera.getWorldPosition(V([0, 0, 0])); await X.hand('right', [e.x + 0.1, 1.5, e.z - 0.45]); await X.frames(150);
    out.held = h.held === T;
    const eye = () => G.camera.getWorldPosition(V([0, 0, 0])), shape = () => { const o = eye(); return T.rag.links.map((l) => [Math.hypot(l.x.x - o.x, l.x.z - o.z), l.x.y]); };
    const was = shape(), v0 = Math.max(...T.rag.links.map((l) => l.v.length()));
    R.updateAxes('thumbstick', 1, 0); await X.frames(1);
    out.shape = Math.max(...shape().map((s, i) => Math.hypot(s[0] - was[i][0], s[1] - was[i][1])));
    for (let i = 0; i < 6; i++) { out.fast = Math.max(out.fast, ...T.rag.links.map((l) => l.v.length() - v0)); await X.frames(1); }
    R.updateAxes('thumbstick', 0, 0); await X.press('right', 'squeeze', 0);
    // thrown over the wall, or lost behind it: it comes back to the inside
    P.resetDummies(); await X.frames(3);
    const B = P.bodies.filter((b) => b.rag).slice(0, 3), t = [[11.2, 5.6, 0, 8, 2, 0], [0, 5.4, -11.2, 0, 1, -9], [13.5, 3, 12.6, 4, 0, 4]];
    B.forEach((b, i) => { P.ragFromNodes(b); b.pinned = false; b.sleeping = false; const [x, y, z, ...v] = t[i], o = V([x, y, z]).sub(b.rag.root.x); for (const l of b.rag.links) { l.x.add(o); l.v.set(...v); l.w.set(0, 0, 0); } });
    await X.frames(420);
    out.edge = B.map((b) => P.bodies.includes(b) && b.rag.links.map((l) => l.x).reduce((m, p) => [Math.max(m[0], Math.abs(p.x), Math.abs(p.z)), Math.min(m[1], p.y)], [0, 9]).map((v) => +v.toFixed(2)));
    return out;
  });
  console.log('  jumps', JSON.stringify(r));
  ok(r.fist === 0 && r.vel < 0.6, `turning with the stick is no punch and no throw (hurt ${r.fist}, hand speed ${r.vel.toFixed(2)} m/s)`);
  ok(r.held && r.fast < 1 && r.shape < 0.1, `a body in your hand turns with you as it hangs (${r.fast.toFixed(2)} m/s, ${r.shape.toFixed(3)} m)`);
  ok(r.edge.every((e) => e && e[0] < 11.75 && e[1] > -0.05), `bodies thrown over the playground's walls stay inside (${JSON.stringify(r.edge)})`);
  await A.close();
}

// ---------- arms stolen from others, playing dead, lights out, the skulls in the lobby ----------
async function ideaChecks(browser) {
  if (!process.env.IWER_JS) { console.log('  (no IWER_JS: skipped)'); return; }
  const iwer = fs.readFileSync(process.env.IWER_JS, 'utf8'), only = process.env.IDEAS_ONLY, part = (n) => !/^(arms|alone|round)$/.test(only ?? '') || only === n;   // (IDEAS_ONLY=arms, =alone, =round: a third each, side by side)
  const until = (p, fn, arg = null, ms = 12000) => p.waitForFunction(fn, arg, { timeout: ms }).then(() => true, () => false);
  if (part('arms')) await ideaArms(browser, iwer, until);
  if (part('alone')) await ideaAlone(browser, iwer, until);
  if (part('round')) await ideaRound(browser, iwer, until);
}
// the hand that is left takes a dummy's arm and presses it to the stump: q(ape id) -> what came of it
const STEAL = `window.steal = async (id) => {
  const P = window.__proto, G = window.__net.G, side = G.LOST_ARMS.L ? 'right' : 'left', S = G.LOST_ARMS.L ? 'L' : 'R', V = X.V, h = G.hands.find((q) => q.handedness === side);
  const b = P.bodies.find((q) => q.ape?.id === id && q.pieces.some((p) => p.name === 'forearm_R')), pc = b.pieces.find((p) => p.name === 'forearm_R'), at = pc.node.getWorldPosition(V([0, 0, 0]));
  await X.head(at.x + 0.1, G.rig.position.y, at.z + 0.45, [0, -1]);
  await X.hand(side, at.toArray()); await X.press(side, 'squeeze', 1); await X.frames(3);
  const out = { color: b.ape.look.body.color.getHex(), held: !!h.held, hint: 0 };
  for (let i = 0; i < 40 && G.LOST_ARMS[S]; i++) { const s = G.playerApe.sides[S].upper.bone.getWorldPosition(V([0, 0, 0])); await X.hand(side, s.toArray()); await X.frames(4); }
  await X.press(side, 'squeeze', 0); await X.frames(3);
  return { ...out, back: !G.LOST_ARMS[S], fur: G.graft.mine[S], u: G.myGraft[S].value.w, still: P.bodies.some((q) => q.ape?.id === id && q.pieces.some((p) => p.name === 'forearm_R')), torso: P.bodies.some((q) => q.ape?.id === id && q.pieces.some((p) => p.name === 'torso_R')) };
};`;
async function ideaArms(browser, iwer, until) {
  const A = await openClient(browser, 'A', '?map=playground', iwer), B = await openClient(browser, 'B', '?map=playground', iwer);
  for (const p of [A, B]) { await enterVR(p); await p.evaluate(STEAL); await p.waitForFunction(() => window.__proto.armory?.debug.hunt); }
  const nA = await A.evaluate(() => window.__net.net.myNr);
  await until(B, (n) => !!window.__net.remotes.players.get(n)?.ape, nA);
  await A.evaluate(() => window.__proto.armory.debug.hunt.loseArm('R'));
  const gone = await until(B, (n) => window.__proto.armory.debug.hunt.lost.get(n)?.R, nA);
  const r = await A.evaluate(() => window.steal(1));
  ok(gone && r.held && r.back && r.fur === r.color && r.u === 1 && !r.still && r.torso, `an arm lost, a dummy's arm torn off and stuck on: the hand is back in its fur (${JSON.stringify(r)})`);
  const seen = await until(B, ([n, c]) => { const p = window.__net.remotes.players.get(n), P = window.__proto; return !P.armory.debug.hunt.lost.get(n) && p.ga?.[1] === c && p.ape.graft.R.value.w === 1 && !P.bodies.some((q) => q.ape?.id === 1 && q.pieces.some((x) => x.name === 'forearm_R')); }, [nA, r.color]);
  ok(seen, 'the other ape sees the new arm, and the dummy without it');
  const torn = await A.evaluate(async () => { const G = window.__net.G, P = window.__proto; P.armory.debug.hunt.loseArm('R'); await X.frames(3); const b = P.bodies.find((q) => q.ape?.id >= 100000 && q.pieces.some((p) => p.name === 'forearm_R')); return [b?.ape.look.body.color.getHex(), G.graft.mine.R]; });
  ok(torn[0] !== undefined && torn[1] === null, `cut off again, it is that ape's arm that falls (${torn})`);
  for (const p of [A, B]) { leave(p); await p.close(); }
}
async function ideaAlone(browser, iwer, until) {
  const A = await openClient(browser, 'A', '?map=baboon&monstermap=crypt', iwer);
  await until(A, () => { try { return window.__proto.baboon?.debug.soloSpin >= 0 && window.__proto.currentMap === 'baboon'; } catch { return false; } }, null, 60000);
  await enterVR(A); await A.evaluate(STEAL);
  await A.evaluate(() => window.__proto.baboon.debug.skipWheel());
  ok(await until(A, () => { const D = window.__proto.baboon.debug; return D.soloSpin <= 0 && !D.fallen.left && window.__proto.bodies.filter((b) => b.ape?.id >= 400000).length >= 5; }), 'dead apes lie about on the map');
  const dead = await A.evaluate(async () => {
    const P = window.__proto, G = window.__net.G, g = P.baboon, D = g.debug, m = g.map, [x, z] = m.fallen[0], ai = g.ai, out = {};
    let voice = 0; Object.defineProperty(G.voice, 'level', { get: () => voice, set() {}, configurable: true });   // (the pretend microphone beeps)
    const away = () => { ai.pos.set(0, 0, -12); ai.state = 'idle'; ai.t = -99; ai.alert = 0; ai.yaw = 0; };
    ai.sniffT = 99; away();
    await X.head(x + 0.5, 0, z + 0.9, [0, -1]); const low = window.__xr.position.y;
    const eye = () => G.camera.getWorldPosition(X.V([0, 0, 0])).y;
    window.__xr.position.y -= (eye() - 0.24) / P.playerBody.scale.x; const e = eye();
    for (const s of ['left', 'right']) { const c = window.__xr.controllers[s]; c.position.y = window.__xr.position.y; }
    for (let i = 0; i < 90 && !D.playdead.on; i++) { away(); await X.frames(2); }
    out.on = D.playdead.on; out.fooled = D.playdead.fooled; out.eye = +eye().toFixed(2);
    // it stands right over you, looking at you
    const me = G.camera.getWorldPosition(X.V([0, 0, 0])); ai.pos.set(me.x, 0, me.z - 1.3); ai.yaw = 0; ai.state = 'idle'; ai.t = -99;
    await X.frames(40);
    out.blind = [ai.sees, ai.hears, ai.alert, ai.state];
    ai.sniffT = 0; for (let i = 0; i < 400 && ai.state !== 'sniff'; i++) { ai.t = -99; await X.frames(1); }
    out.sniff = ai.state; for (let i = 0; i < 700 && ai.state === 'sniff'; i++) await X.frames(1);
    out.after = ai.state; out.still = D.playdead.on;
    // a word, and it knows
    for (let i = 0; i < 90 && !D.playdead.on; i++) await X.frames(1);
    voice = 1; for (let i = 0; i < 60 && D.playdead.on; i++) await X.frames(1); out.talk = !D.playdead.on; voice = 0;
    for (let i = 0; i < 200 && !D.playdead.on; i++) { away(); await X.frames(1); }
    // up you get: it has you
    ai.pos.set(me.x, 0, me.z - 1.8); ai.state = 'idle'; ai.t = -99; window.__xr.position.y = low; await X.frames(12);
    out.up = [D.playdead.on, ai.sees, ai.state]; window.__xr.position.y = low; away();
    return out;
  });
  ok(dead.on && dead.fooled && !dead.blind[0] && !dead.blind[1] && dead.blind[2] === 0, `lying still by a body the monster takes you for dead, right next to you (${JSON.stringify(dead)})`);
  ok(dead.sniff === 'sniff' && dead.after === 'walk' && dead.still, `it comes to sniff at you and goes off again (${dead.sniff}, ${dead.after})`);
  ok(dead.talk && !dead.up[0] && dead.up[1], `you talk, or get up: it knows (${dead.talk}, ${dead.up})`);
  const arm = await A.evaluate(async () => {
    const P = window.__proto, G = window.__net.G, g = P.baboon, D = g.debug, ai = g.ai, me = G.camera.getWorldPosition(X.V([0, 0, 0]));
    ai.pos.set(me.x, 0, me.z - 1.2); ai.attack = { side: 'R', t: 0.7 }; D.aiTakeArm('R'); await X.frames(2);
    const out = { lost: G.LOST_ARMS.R, dead: g.dead, state: ai.state }; ai.pos.set(0, 0, -14); ai.state = 'idle'; ai.t = -999; ai.alert = 0;
    await X.frames(40);
    const id = P.bodies.find((b) => b.ape?.id >= 400000 && b.ape.id < 400100 && b.pieces.some((p) => p.name === 'forearm_R') && b.pieces.some((p) => p.name === 'torso_R')).ape.id;
    return { ...out, ...(await window.steal(id)) };
  });
  ok(arm.lost && !arm.dead && arm.state === 'feast' && arm.back && arm.fur === arm.color, `the monster takes an arm and not your life; a dead ape's arm goes on instead (${JSON.stringify(arm)})`);
  const power = await A.evaluate(async () => {
    const P = window.__proto, G = window.__net.G, g = P.baboon, W = g.debug.power, ai = g.ai, gen = W.gens.get(g.map), o = gen.out, coins = G.wallet.coins, out = {};
    ai.pos.set(0, 0, 10); ai.state = 'idle'; ai.t = -999; ai.alert = 0;
    W.plan(0.05); await X.frames(4); out.off = !W.on; for (let i = 0; i < 300 && W.st.k > 0.01; i++) await X.frames(1); out.k = W.st.k;
    const home = gen.home; await X.head(home.x + o.x * 0.75, 0, home.z + o.z * 0.75, [-o.x, -o.z]);
    await X.hand('left', home.toArray()); await X.press('left', 'squeeze', 1); await X.frames(2); out.held = !!W.st.hand; out.heard = [];
    for (let i = 0; i < 3; i++) {
      for (const k of [0.2, 0.55]) await X.hand('left', [home.x + o.x * k, home.y + 0.05, home.z + o.z * k]);
      out.heard.push(ai.state); await X.hand('left', home.toArray()); await X.frames(2);
    }
    out.on = W.on; await X.press('left', 'squeeze', 0); for (let i = 0; i < 300 && W.st.k < 0.99; i++) await X.frames(1); out.k2 = W.st.k; out.coins = G.wallet.coins - coins; return out;
  });
  ok(power.off && power.k === 0 && power.held && power.on && power.k2 === 1 && power.coins === 10, `the power dies; three pulls on the generator's cord bring it back, for coins (${JSON.stringify(power)})`);
  ok(power.heard.includes('look') || power.heard.includes('notice'), `the monster hears the generator (${power.heard})`);
  const skull = await A.evaluate(async () => { const G = window.__net.G, n = [...G.trophies.counts]; G.trophies.earn(1); return [n[1], G.trophies.counts[1], G.lobby.trophies.stands[1].skull.visible, G.lobby.trophies.stands[0].skull.visible, localStorage.getItem('ape-trophies')]; });
  ok(skull[1] === skull[0] + 1 && skull[2] && !skull[3] && /"gravetail":1/.test(skull[4]), `a skull earned stands on the shelf in the lobby and is kept (${skull})`);
  leave(A); await A.close();
}
async function ideaRound(browser, iwer, until) {
  const [A, B] = await Promise.all(['A', 'B'].map((n) => openClient(browser, n, '?map=baboon&monstermap=lair', iwer)));
  for (const p of [A, B]) { await until(p, () => { try { return !!window.__proto.baboon && window.__proto.currentMap === 'baboon'; } catch { return false; } }, null, 60000); await enterVR(p); }
  const [nA, nB] = await Promise.all([A, B].map((p) => p.evaluate(() => window.__net.net.myNr)));
  await until(A, () => window.__net.G.NET.roster()?.players.length === 2);
  const master = await A.evaluate(() => { const r = window.__net.G.NET.roster(); return r.master === r.me; }) ? A : B, other = master === A ? B : A, nO = master === A ? nB : nA;
  await master.evaluate((n) => window.__proto.baboon.debug.setPhase('round', 170, { order: [1, 2], pick: n, dead: new Set(), win: null }), master === A ? nA : nB);   // (the master is the monster, the other one an ape)
  await until(other, () => window.__proto.baboon.game.ph === 'round');
  await master.evaluate(() => window.__proto.baboon.debug.power.plan(0.05));
  const dark = await until(other, () => window.__proto.baboon.debug.power.dark && window.__proto.baboon.debug.power.st.k < 0.01);
  const sees = await master.evaluate(() => window.__proto.baboon.debug.power.dark);
  await other.evaluate(async () => { const n = window.__net.net.myNr, W = window.__proto.baboon.debug.power; for (let i = 0; i < 3; i++) { W.crank(n); window.__net.G.NET.sendGame({ k: 'crank' }); await X.frames(2); } });
  const back = await until(other, () => window.__proto.baboon.debug.power.on && window.__proto.baboon.debug.power.st.k > 0.99) && await master.evaluate(() => window.__proto.baboon.debug.power.on);
  ok(dark && sees && back, `a round: the lights go out for everybody, an ape at the generator brings them back (${dark}, ${sees}, ${back})`);
  await other.evaluate(() => { window.__net.G.HOOKS.lying = 1; window.__proto.baboon.debug.playdead.step = () => {}; });
  await other.evaluate(() => { const G = window.__net.G; Object.defineProperty(G.HOOKS, 'lying', { get: () => 1, set() {}, configurable: true }); });
  ok(await until(master, (n) => window.__net.remotes.players.get(n)?.tag.visible === false, nO), 'no name stands over an ape that plays dead');
  const paid = await other.evaluate(() => { const D = window.__proto.baboon; return [...window.__net.G.trophies.counts]; });
  await master.evaluate(() => window.__proto.baboon.debug.setPhase('end', 6, { win: 'apes' }));
  ok(await until(other, (c) => window.__net.G.trophies.counts[0] + window.__net.G.trophies.counts[1] === c[0] + c[1] + 1, paid), 'whole at the end of the round: the monster\'s skull is yours');
  for (const p of [A, B]) { leave(p); await p.close(); }
}

(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  if (process.env.LOADING_ONLY) { await loadingChecks(browser); await browser.close(); return; }
  if (process.env.LIMITS_ONLY) { await limitChecks(browser); await browser.close(); return; }
  if (process.env.ARENA_ONLY) { await arenaChecks(browser); await browser.close(); return; }
  if (process.env.ROULETTE_ONLY) { await rouletteChecks(browser); await browser.close(); return; }
  if (process.env.WEAPONS_ONLY) { await weaponChecks(browser); await browser.close(); return; }
  if (process.env.JAWSAW_ONLY) { await jawsawChecks(browser); await browser.close(); return; }
  if (process.env.MORE_ONLY) { await moreChecks(browser); await browser.close(); return; }
  if (process.env.SOLID_ONLY) { await solidChecks(browser); await browser.close(); return; }
  if (process.env.PHYS_ONLY) { await physChecks(browser); await browser.close(); return; }
  if (process.env.PUNCH_ONLY) { await punchChecks(browser); await browser.close(); return; }
  if (process.env.BLOOD_ONLY) { await bloodChecks(browser); await browser.close(); return; }
  if (process.env.MONSTERS_ONLY) { await monsterChecks(browser); await browser.close(); return; }
  if (process.env.BONEGRIN_ONLY) { await limpChecks(browser); await browser.close(); return; }
  if (process.env.HICCUPS_ONLY) { await hiccupChecks(browser); await browser.close(); return; }
  if (process.env.JUMPS_ONLY) { await jumpChecks(browser); await browser.close(); return; }
  if (process.env.LAIR_ONLY) { await lairChecks(browser); await browser.close(); return; }
  if (process.env.MOVE_ONLY) { await moveChecks(browser); await browser.close(); return; }
  if (process.env.WALL_ONLY) { await wallChecks(browser); await browser.close(); return; }
  if (process.env.WATCH_ONLY) { await watchChecks(browser); await browser.close(); return; }
  if (process.env.LOBBY_ONLY) { await lobbyChecks(browser); await watchChecks(browser); await browser.close(); return; }
  if (process.env.FIRES_ONLY) { await mapFireChecks(browser); await browser.close(); return; }
  if (process.env.FUZZ_ONLY) { await fuzzChecks(browser); await browser.close(); return; }
  if (process.env.FEEL_ONLY) { await feelChecks(browser); await browser.close(); return; }
  if (process.env.RIPS_ONLY) { await ripChecks(browser); await browser.close(); return; }
  if (process.env.BREAKS_ONLY) { await breakChecks(browser); await browser.close(); return; }
  if (process.env.IDEAS_ONLY) { await ideaChecks(browser); await browser.close(); return; }
  if (process.env.FRUIT_ONLY) { await fruitChecks(browser); await browser.close(); return; }
  const A = await openClient(browser, 'A');
  if (process.env.ROOMS_ONLY) { await roomsCheck(A, 'public-1'); await browser.close(); return; }
  const B = await openClient(browser, 'B');
  await sleep(500);
  const st = async (p) => p.evaluate(() => ({ room: window.__net.net.room, players: window.__net.net.players, nr: window.__net.net.myNr }));
  console.log('A', await st(A), 'B', await st(B));
  ok((await st(A)).players === 2 && (await st(B)).players === 2, 'both in the public room');
  if (process.env.TORCH_ONLY) { await torchChecks(A, B); await browser.close(); return; }
  if (process.env.GORE_ONLY) { await goreChecks(A, B); await browser.close(); return; }
  if (process.env.REACT_ONLY) { await reactChecks(A, B); await browser.close(); return; }
  if (process.env.CUTS_ONLY) { await cutChecks(A, B); await browser.close(); return; }
  if (process.env.SMOOTH_ONLY) { await smoothness(A, B); await browser.close(); return; }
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

  // A throws dummy 1's torn-off arm shoulder bone first into dummy 3's chest: the bone goes in (a wound on
  // both screens) and the arm stays stuck in the chest, on B's screen too
  const wounds = (p) => p.evaluate(() => window.__proto.bodies.find((x) => x.ape?.id === 3).pieces.reduce((n, q) => n + q.wounds.length, 0));
  const sw0 = await wounds(B);
  const thrown = await A.evaluate(() => {
    const P = window.__proto, V = P.G.camera.position.constructor, Q = P.G.camera.quaternion.constructor, dt = 1 / 72;
    const W = P.bodies.find((x) => x.ape?.id === 1 && x.pieces.some((q) => q.blades));
    const T = P.bodies.find((x) => x.ape?.id === 3);
    if (!W || !T) return { W: !!W, T: !!T };
    const p = W.pieces.find((q) => q.blades), bl = p.blades[0];
    const tip = () => bl.tip.clone().applyMatrix4(p.node.matrixWorld), axis = () => bl.dir.clone().transformDirection(p.node.matrixWorld);
    const chest = T.pieces.find((q) => q.name === 'torso_L').node.getWorldPosition(new V()).lerp(T.pieces.find((q) => q.name === 'torso_R').node.getWorldPosition(new V()), 0.5);
    chest.y += 0.05;
    const t0 = tip(), want = chest.clone().sub(t0).setY(0).normalize();
    const R = new Q().setFromUnitVectors(axis(), want), move = chest.clone().addScaledVector(want, -0.35).sub(t0);
    for (const L of W.rag.links) { L.x.sub(t0).applyQuaternion(R).add(t0).add(move); L.q.premultiply(R); L.v.copy(want).multiplyScalar(4); L.w.set(0, 0, 0); }
    W.pinned = false; W.sleeping = false; bl.prevOk = false;
    for (let i = 0; i < 40 && !W.lodge; i++) { P.stepRagdoll(W, dt); P.stepStabs(dt); }
    return { lodged: W.lodge?.tp.name, in: P.bodies.find((x) => x.pieces?.includes(W.lodge?.tp))?.ape.id, tip: tip().toArray() };
  });
  console.log('  A threw the arm:', thrown);
  await sleep(1500);
  await B.waitForFunction(() => window.__proto.bodies.some((x) => x.ape?.id === 1 && x.lodge), null, { timeout: 5000 }).catch(() => {});
  const resting = () => { const T = window.__proto.bodies.find((x) => x.ape?.id === 3); return T.sleeping && !T.netHeld; };
  await A.waitForFunction(resting, null, { timeout: 20000 }).catch(() => {});
  await B.waitForFunction(resting, null, { timeout: 8000 }).catch(() => {});
  const stuck = await B.evaluate(() => { const W = window.__proto.bodies.find((x) => x.ape?.id === 1 && x.lodge); return W ? { tp: W.lodge.tp.name, held: !!W.netHeld, p: W.obj.position.toArray() } : null; });
  const stuckA = await A.evaluate(() => window.__proto.bodies.find((x) => x.ape?.id === 1 && x.lodge)?.obj.position.toArray());
  const sw1 = await wounds(B);
  console.log('  B sees', stuck, 'wounds on dummy 3', sw0, '->', sw1);
  ok(thrown.in === 3 && /^torso/.test(thrown.lodged ?? ''), 'a torn-off arm thrown bone first sticks in a dummy');
  // (a bone in the heart: dummy 3 is dead and falls over with the arm in it; both have it at rest in the same place)
  ok(sw1 === sw0 + 1 && await dead(A, 3) && await dead(B, 3), 'the bone went into its heart: it is dead on both screens, with one wound');
  ok(stuck?.tp === thrown.lodged && !stuck.held && stuckA && Math.hypot(...stuckA.map((v, i) => v - stuck.p[i])) < 0.02, 'B sees the stab wound and the arm stuck in the same place');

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
  await sleep(1500);   // (headless frames can be ~1 a second with the whole map drawn: wait for B to catch up, up to 5 s more)
  await B.waitForFunction(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 2); return b.netHeld && b.obj.position.y > 0.9; }, null, { timeout: 5000 }).catch(() => {});
  const bpos = await B.evaluate(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 2); return { held: !!b.netHeld, p: b.obj.position.toArray().map((v) => +v.toFixed(3)) }; });
  // the body's root follows its chest link, a few cm from where the test put the body
  const apos = await A.evaluate(() => window.__proto.bodies.find((x) => x.ape?.id === 2).obj.position.toArray().map((v) => +v.toFixed(3)));
  console.log('  B sees dummy 2', bpos, 'A has it at', apos);
  ok(bpos.held && Math.abs(apos[1] - 1.2) < 0.15 && Math.hypot(bpos.p[0] - apos[0], bpos.p[1] - apos[1], bpos.p[2] - apos[2]) < 0.05, 'B follows the part A carries');
  // compared once the swing has died down: in the middle of it the parts move further between the two looks (one on A,
  // one on B, at a few frames a second) than the difference this checks
  await A.waitForFunction(() => Math.max(...window.__proto.bodies.find((x) => x.ape?.id === 2).rag.links.map((L) => L.v.length())) < 0.6, null, { timeout: 20000 }).catch(() => {});
  await sleep(600);
  const la = await links(A), lb = await links(B);
  const dist = (u, v, o = 0) => Math.hypot(u[o] - v[o], u[o + 1] - v[o + 1], u[o + 2] - v[o + 2]);
  const linkDiff = Math.max(...la.map((x, i) => dist(x, lb[i])));
  const swung = Math.max(...lb.map((x, i) => dist(x, restLinks[i], 3)));
  console.log(`  ragdoll links: A vs B differ by ${linkDiff.toFixed(3)} m at most; B's arms moved up to ${swung.toFixed(2)} m from where they stood`);
  // (0.08 m: at the real gravity of 9.8 the parts swing faster than the 15 Hz updates follow exactly)
  ok(linkDiff < 0.08 && swung > 0.05, 'B sees the carried dummy\'s arms and head hang the way A\'s do');
  await A.evaluate(() => {
    const P = window.__proto, h = P.hands[0], b = h.held;
    h.held = null; b.primary = null; b.heldLink = null;
    b.obj.position.set(0.5, 0.3, 1.0); b.obj.updateMatrixWorld(true);
    P.ragFromNodes(b);
    for (const L of b.rag.links) { L.v.set(0, 0, 0); L.w.set(0, 0, 0); }
    b.sleeping = true;
  });
  await sleep(400);   // B plays A's updates a little late (net/smooth.js): with slow headless frames, give it up to 3 s
  await B.waitForFunction(() => !window.__proto.bodies.find((x) => x.ape?.id === 2).netHeld, null, { timeout: 3000 }).catch(() => {});
  const bpos2 = await B.evaluate(() => { const b = window.__proto.bodies.find((x) => x.ape?.id === 2); return { held: !!b.netHeld, sleeping: b.sleeping, p: b.obj.position.toArray().map((v) => +v.toFixed(3)) }; });
  console.log('  after release', bpos2);
  ok(!bpos2.held && bpos2.sleeping && Math.abs(bpos2.p[1] - 0.3) < 0.01, 'B puts it down where A dropped it');

  // A's ape: A sends its pose as if it were in VR (its desktop ape stands at spawn facing the mirror)
  await A.evaluate(() => { window.__netSendAlways = true; for (const h of window.__proto.hands) h.apeHand.curl.index = 0.8; });
  await sleep(1000);   // (headless frames are slow: give the first updates up to 5 s more)
  await B.waitForFunction(() => [...window.__net.remotes.players.values()][0]?.group.visible, null, { timeout: 5000 }).catch(() => {});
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
  // (A has no mic here, so its voice level is held at 1 for the check)
  await A.evaluate(() => { const v = window.__net.G.voice; window.__talk = setInterval(() => { v.level = 1; }, 10); });
  await sleep(1500);
  // (a model with a separate jaw drops it; one with the jaw in its head's skin moves the mouth bone, and
  // its tongue is bent out along a curve: its front end, in the head frame, the face looking down -z)
  const seeTalk = () => B.evaluate(() => {
    const A_ = [...window.__net.remotes.players.values()][0].ape, tg = A_.mouth.tongue;
    tg?.geometry.computeBoundingBox();   // (a flat face has none: its drawn mouth only stretches)
    return { jawY: A_.jaw ? +A_.jaw.position.y.toFixed(3) : null, dropY: +(A_.headSk?.userData.mouthBone?.position.y ?? 0).toFixed(3),
      tongueZ: A_.jaw ? +tg.position.z.toFixed(3) : !tg ? null : +tg.geometry.boundingBox.min.z.toFixed(3),
      neck: !!A_.rig.getObjectByName('neck_foot'), eyes: +(A_.rig.parent.getObjectByName('SM_ApeEye_L')?.scale.x ?? 0).toFixed(2) };
  });
  const isOpen = (t) => (t.jawY != null ? t.jawY < -0.15 && t.tongueZ < -0.15 : t.dropY < -0.04 && (t.tongueZ == null || t.tongueZ < -0.08));
  let talk = await seeTalk();
  for (let i = 0; i < 20 && !(isOpen(talk) && talk.eyes > 1.2); i++) { await sleep(300); talk = await seeTalk(); }   // the level eases in (slowly on a busy machine)
  console.log('  B sees A talk', talk);
  await A.evaluate(() => { clearInterval(window.__talk); });
  const opened = isOpen(talk);
  ok(opened && talk.neck && talk.eyes > 1.2, 'remote ape opens its mouth (the lower face stretches down), sticks its tongue out and its eyes grow with A\'s voice');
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

  // late joiner C comes onto the gore map: the dummies reset, for everyone in the room (Shady, Dec 14), with the
  // same coats (the late-joiner catch-up is still used when joining by code on the same map: room 42 below)
  const C = await openClient(browser, 'C');
  await sleep(800);
  const seeds = await Promise.all([A, B, C].map((p) => p.evaluate(() => window.__net.G.NET.lookSeed)));
  const js = await Promise.all([A, B, C].map(jointState));
  console.log('  after C came', seeds, js);
  const whole = (j) => { const a = JSON.parse(j); return a.length > 0 && new Set(a.map((e) => e[0])).size === a.length; };   // one body per dummy: none torn
  ok(seeds[0] === seeds[2] && seeds[1] === seeds[2] && js[0] === js[2] && js[1] === js[2] && whole(js[2]) && js[2] !== jA, 'C coming onto the gore map reset the dummies for everyone, same coats');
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

  // ---------- the baboon map: A and B (room 42) go there together, C goes alone ----------
  // C first: A and B's game clock starts once both are in, and a slow map load on C after that could let the wheel finish before we look
  for (const p of [C, A, B]) await p.evaluate(async () => { window.__netSendAlways = true; await window.__proto.setMap('baboon'); });
  await sleep(1000);
  const live = [...rooms].filter(([, r]) => r.members.size).map(([n, r]) => `${n}:${r.members.size}`).join(' ');
  console.log('  rooms', live);
  ok(rooms.get('baboon-code-42')?.members.size === 2 && rooms.get('baboon-public-1')?.members.size === 1 && !rooms.get('ape-code-42')?.members.size, 'baboon map rooms: A and B keep code 42, C alone in a public one');
  const gs = (p) => p.evaluate(() => { const g = window.__proto.baboon; return { ph: g.game.ph, pick: g.game.pick, order: g.game.order, dead: [...g.game.dead], me: window.__net.net.myNr, baboon: g.iAmBaboon, iDied: g.dead, deaths: g.deaths, rip: window.__proto.HOOKS.canRip(), map: window.__proto.currentMap }; });
  const soloOn = await C.waitForFunction(() => { const g = window.__proto.baboon; return g.ai.m?.root.visible && g.ai.m.monster.nr === g.map.monster; }, null, { timeout: 30000 }).then(() => true, () => false);   // (the wheel picks the map first)
  ok((await gs(C)).ph === 'solo' && soloOn, `C alone: the wheel picks a map and its own monster hunts (${await C.evaluate(() => window.__proto.baboon.map.id + ', ' + window.__proto.baboon.ai.m?.monster.id)})`);
  // the master starts the wait once it sees both apes in the room; on a busy machine that can take a few seconds
  await A.waitForFunction(() => ['wait', 'map', 'spin'].includes(window.__proto.baboon.game.ph), null, { timeout: 12000 }).catch(() => {});
  const w0 = await gs(A), w0b = await gs(B);
  ok(['wait', 'map', 'spin'].includes(w0.ph) && !w0.rip && !w0b.rip, 'A and B: the game starts (wait, then the wheel), nobody can rip yet' + (['wait', 'map', 'spin'].includes(w0.ph) ? '' : ` (A ${w0.ph}, B ${w0b.ph}, rip ${w0.rip}/${w0b.rip})`));
  await A.waitForFunction(() => window.__proto.baboon.game.ph === 'spin', null, { timeout: 20000 });
  await sleep(400);
  const sA = await gs(A), sB = await gs(B);
  console.log('  wheel', sA.order, 'pick', sA.pick);
  const onMap = await Promise.all([A, B].map((p) => p.evaluate(() => window.__proto.baboon.map.id)));
  ok(onMap[0] === onMap[1], `the map wheel puts both on the same map (${onMap})`);
  ok(sB.ph === 'spin' && sB.pick === sA.pick && sA.order.length === 2 && sA.order.includes(sA.pick), 'the wheel spins on both and lands on the same ape');
  const wheelShot = async (p, file) => {
    const shot = await p.evaluate(() => {
      const { G } = window.__net;
      const cam = G.camera.clone();
      cam.position.set(0.4, 2.1, 19.2);
      cam.lookAt(0, 2.2, 15.2);
      cam.updateMatrixWorld();
      G.renderer.render(G.scene, cam);
      return G.renderer.domElement.toDataURL('image/png');
    });
    fs.writeFileSync(path.join(OUT, file), Buffer.from(shot.split(',')[1], 'base64'));
  };
  await sleep(2500);
  await wheelShot(B, 'baboon-wheel.png');
  await A.waitForFunction(() => window.__proto.baboon.game.ph === 'round', null, { timeout: 10000 });
  await sleep(600);
  const bab = sA.pick === sA.me ? A : B, run = bab === A ? B : A;
  const gb = await gs(bab), gr = await gs(run);
  ok(gb.ph === 'round' && gr.ph === 'round' && gb.baboon && !gr.baboon, 'round on: the picked ape is the baboon');
  ok(gb.rip && !gr.rip, 'only the baboon can rip');
  ok(await bab.evaluate(() => window.__proto.playerBody.scale.x) > 1.5, 'the baboon player is baboon-sized');
  const seen = await run.evaluate((nr) => { const m = window.__proto.baboon.debug.remoteMonsters.get(nr); const p = window.__net.remotes.players.get(nr); return { monster: !!m && m.root.visible, apeHidden: !p.rig?.visible || !p.group.visible || p.ape?.rig?.visible === false }; }, gb.me);
  console.log('  runner sees the baboon', seen);
  ok(seen.monster, 'the runner sees a baboon where the other player is');
  // the scanner: the runner's points at the player Bonegrin; Bonegrin's own can't be picked up
  const scan = await run.evaluate((nr) => { const s = window.__proto.baboon.scanner; return { target: s.target() === window.__proto.baboon.debug.remoteMonsters.get(nr), charges: s.state.charges }; }, gb.me);
  const babScan = await bab.evaluate(() => { const s = window.__proto.baboon.scanner, h = window.__proto.hands[1], had = h.source; h.source = h.source ?? { handedness: 'right' }; s.prop.getWorldPosition(h.pos); const got = s.grab(h); h.source = had; return got; });
  ok(scan.target && scan.charges === 3 && !babScan, 'the runner\'s scanner finds the player Bonegrin (3 scans); Bonegrin can\'t take one');
  // the runner takes the table's scanner: a new one comes up in the dock, Bonegrin sees it in the runner's hand,
  // and where it lies once the runner lets go
  const scTook = await run.evaluate(() => { const s = window.__proto.baboon.scanner, h = window.__proto.hands[1];
    h.source = { handedness: 'right', gamepad: { buttons: [{ value: 0 }] } }; h.handedness = 'right';
    s.dockProp.getWorldPosition(h.pos); h.pos.y += 0.05; return s.grab(h) && !s.dockProp.visible && s.poseCode() > 2000; });
  const scInHand = await bab.waitForFunction((nr) => { const r = window.__proto.baboon.scanner.remote.get(nr), p = window.__net.remotes.players.get(nr);
    return r?.held?.visible && p?.hands && r.held.position.distanceTo(p.hands.R) < 0.05; }, gr.me, { timeout: 60000 }).then(() => true, () => false);
  const scDock = await run.waitForFunction(() => window.__proto.baboon.scanner.dockProp.visible, null, { timeout: 30000 }).then(() => true, () => false);
  await run.evaluate(() => { window.__proto.hands[1].source = null; });   // (the controller goes: the hand lets go)
  const scLying = await bab.waitForFunction((nr) => { const r = window.__proto.baboon.scanner.remote.get(nr); return r?.lying && !r.held?.visible; }, gr.me, { timeout: 60000 }).then(() => true, () => false);
  ok(scTook && scInHand && scDock && scLying, `scanner seen by others: taken ${scTook}, in the runner's hand for Bonegrin ${scInHand}, a new one in the dock ${scDock}, lying where dropped ${scLying}`);
  // the baboon picks the runner up by the head: the runner hangs from its hand (on both screens); let go: dropped
  await bab.evaluate(() => { window.__proto.hands.forEach((h, i) => { h.handedness = i ? 'right' : 'left'; h.source = h.source || { handedness: h.handedness }; }); });
  const grabPart = (nr, side, part) => bab.evaluate(([nr, side, part]) => {
    const P = window.__proto, h = P.hands[side === 'L' ? 0 : 1], p = window.__net.remotes.players.get(nr);
    if (h.held) P.release(h);   // let go of what it holds first (a torn-off arm)
    if (part === 'head') p.head.getWorldPosition(h.pos);
    else if (part === 'body') p.head.getWorldPosition(h.pos).y -= 0.4;
    else h.pos.copy(p.hands[part]).add(p.group.position);
    return P.baboon.onGrab(h) !== false;
  }, [nr, side, part]);
  const holdState = (p, nr) => p.evaluate((nr) => { const g = window.__proto.baboon, H = g.debug.holds.get(nr); return { parts: H ? { ...H.parts } : null, carried: window.__proto.HOOKS.carried, lost: { ...window.__proto.G.LOST_ARMS }, lostSeen: { ...(g.debug.lost.get(nr) || {}) } }; }, nr);
  const picked = await grabPart(gr.me, 'R', 'head');
  await sleep(700);
  const inHand = await bab.evaluate((nr) => { const P = window.__proto, p = window.__net.remotes.players.get(nr); return p.head.getWorldPosition(new p.head.position.constructor()).distanceTo(P.hands[1].pos); }, gr.me);
  const hb1 = await holdState(bab, gr.me), hr1 = await holdState(run, gr.me);
  console.log('  picked up', { picked, inHand: +inHand.toFixed(3), baboon: hb1, runner: hr1 });
  ok(picked && hb1.parts?.R === 'head' && hr1.parts?.R === 'head' && hr1.carried && inHand < 0.05, 'one hand picks the runner up by the head (no tearing): it hangs from the baboon\'s hand');
  await bab.evaluate(() => window.__proto.release(window.__proto.hands[1]));
  await sleep(500);
  const hr2 = await holdState(run, gr.me);
  ok(!hr2.parts && !hr2.carried && !(await gs(run)).iDied, 'let go: the runner drops, alive');
  // small hands (Shady: "easily grab a player hands"): a palm at an ape's hand takes the arm, not the body,
  // also with the hand resting against its belly (the body used to win from 48 cm away). The runner's
  // desktop hands float far off, so for the belly case its left hand is put there for a moment.
  const handPick = await bab.evaluate((nr) => {
    const P = window.__proto, g = P.baboon.debug, p = window.__net.remotes.players.get(nr), V = p.head.position.constructor;
    const head = p.head.getWorldPosition(new V()), belly = head.clone().setY(head.y - 0.4), out = {};
    for (const S of ['L', 'R']) out[S] = g.pickPart(p.hands[S].clone().add(p.group.position))?.part;   // (an arm: its desktop hands can lie on each other)
    const keep = p.hands.L.clone(), side = new V(1, 0, 0).applyQuaternion(p.head.quaternion).setY(0).normalize();
    const onBelly = belly.clone().addScaledVector(side, -0.2);   // its left hand 20 cm from the middle of its belly (6 cm off its side)
    p.hands.L.copy(onBelly).sub(p.group.position);
    out.onBelly = g.pickPart(onBelly)?.part;
    out.in5 = g.pickPart(onBelly.clone().addScaledVector(side, 0.05))?.part;   // 5 cm in from it
    out.out5 = g.pickPart(onBelly.clone().addScaledVector(side, -0.05))?.part;
    p.hands.L.copy(keep);
    out.belly = g.pickPart(belly)?.part; out.head = g.pickPart(head)?.part;
    return out;
  }, gr.me);
  console.log('  hand pick', handPick);
  ok(/^[LR]$/.test(handPick.L) && /^[LR]$/.test(handPick.R) && handPick.onBelly === 'L' && handPick.in5 === 'L' && handPick.out5 === 'L' && handPick.belly === 'body' && handPick.head === 'head',
    'Bonegrin\'s palm at an ape\'s hand takes the arm, also with the hand resting on its belly; at the belly the body, at the head the head');
  // hold the head and the left hand, pull: the arm comes off, the runner lives without it
  await grabPart(gr.me, 'R', 'head');
  const gotHand = await grabPart(gr.me, 'L', 'L');
  await sleep(400);
  const pullApart = () => bab.evaluate(() => { const [l, r] = window.__proto.hands; l.pos.addScaledVector(l.pos.clone().sub(r.pos).normalize(), 0.45); });
  await pullApart();
  await sleep(700);
  const hb3 = await holdState(bab, gr.me), hr3 = await holdState(run, gr.me);
  const arms = (p) => p.evaluate(() => window.__proto.bodies.filter((b) => b.ape?.id >= 100000 && b.pieces.every((x) => /arm|hand/.test(x.name))).length);
  console.log('  arm pull', { gotHand, baboon: hb3, runner: hr3, arms: [await arms(bab), await arms(run)], runnerDied: (await gs(run)).iDied });
  ok(gotHand && hr3.lost.L && hb3.lostSeen.L && !(await gs(run)).iDied && hr3.parts?.R === 'head', 'pulling the hand off tears the arm off: the runner lives without its left arm, still held');
  ok(await arms(bab) >= 1 && await arms(run) >= 1, 'both see the torn-off arm');
  // the bite: Bonegrin's mouth on the runner's head while it holds a grip. (Its desktop camera orbits, so
  // the test puts its eyes where the mouth lands on the head: MOUTH in baboon/game.js, headset frame.)
  const MOUTH = [0, -0.18, -0.08];
  const eyesAtHead = (back = 0) => bab.evaluate(([nr, M, back]) => {
    const P = window.__proto, p = window.__net.remotes.players.get(nr), cam = P.G.camera, V = cam.position.constructor;
    const at = p.head.getWorldPosition(new V()).sub(new V(...M));
    if (back) at.add(at.clone().sub(P.hands[0].pos).normalize().multiplyScalar(back));   // away from the left hand
    window.__eyes = at;
    cam.getWorldPosition = (v) => v.copy(window.__eyes);
    cam.getWorldQuaternion = (q) => q.set(0, 0, 0, 1);
  }, [gr.me, MOUTH, back]);
  const grip = (on) => bab.evaluate((on) => { window.__proto.hands[1].squeeze = on; }, on);
  await bab.evaluate(() => window.__proto.release(window.__proto.hands[1]));   // (the right hand had the head)
  await sleep(500);
  await eyesAtHead();
  await grip(true);
  await sleep(600);
  const hb4 = await holdState(bab, gr.me), hr4 = await holdState(run, gr.me);
  console.log('  bite', { baboon: hb4, runner: hr4 });
  ok(hb4.parts?.M === 'head' && hr4.parts?.M === 'head' && hr4.carried, 'Bonegrin bites the runner\'s head while holding a grip: it hangs from its mouth');
  await grip(false);
  await sleep(600);
  const hr5 = await holdState(run, gr.me);
  ok(!hr5.parts && !hr5.carried && !(await gs(run)).iDied, 'every grip let go: the jaws open and the runner drops, alive');
  // a hand on the body, the mouth on the head, pull the head back: the head comes off, the runner is dead
  const deaths0 = (await gs(run)).deaths;
  const gotBody = await grabPart(gr.me, 'L', 'body');
  await sleep(500);
  await eyesAtHead();
  await grip(true);
  await sleep(500);
  const bit = (await holdState(bab, gr.me)).parts;
  await eyesAtHead(0.45);
  // what is in the mouth and the hand, looked at as soon as the head comes off (2.5 s later the round is
  // over and Bonegrin is an ape again, which spits it out; a busy test machine can take that long to answer)
  const inMouth = await bab.evaluate(async (nr) => {
    const g = window.__proto.baboon, t0 = performance.now();
    while (!g.game.dead.has(nr) && performance.now() - t0 < 3000) await new Promise((r) => setTimeout(r, 30));
    const m = g.debug.mouthHead;
    return { head: !!m && m.b.pieces.some((q) => /head/.test(q.name)), body: window.__proto.hands[0].held?.pieces.some((q) => /torso/.test(q.name)), mouth: m ? m.b.pieces.map((q) => q.name).join(' ') : null, ph: g.game.ph, after: Math.round(performance.now() - t0) };
  }, gr.me);
  for (let i = 0; i < 30 && (await gs(run)).deaths === deaths0; i++) await sleep(100);
  const kb = await gs(bab), kr = await gs(run);
  const corpses = (p) => p.evaluate(() => window.__proto.bodies.filter((b) => b.ape?.id >= 100000).length);
  console.log('  after the bite pull', { gotBody, bit, deadOnBaboon: kb.dead, deadOnRunner: kr.dead, runnerDeaths: [deaths0, kr.deaths], inMouth, corpses: [await corpses(bab), await corpses(run)] });
  ok(gotBody && bit?.L === 'body' && bit?.M === 'head' && kb.dead.includes(gr.me) && kr.dead.includes(gr.me) && kr.deaths === deaths0 + 1 && inMouth.head && inMouth.body,
    'a hand on the body and the mouth on the head, pull the head back: the head comes off in Bonegrin\'s mouth, the body stays in its hand, both agree the runner is dead');
  await grip(false);
  await sleep(300);
  ok(await bab.evaluate(() => !window.__proto.baboon.debug.mouthHead), 'every grip let go: Bonegrin spits the head out');
  await bab.evaluate(() => { const c = window.__proto.G.camera; delete c.getWorldPosition; delete c.getWorldQuaternion; });
  ok(await corpses(bab) >= 2 && await corpses(run) >= 2, 'both see the torn body');
  await A.waitForFunction(() => window.__proto.baboon.game.ph === 'end', null, { timeout: 8000 }).catch(() => {});
  await sleep(400);
  const eA = await A.evaluate(() => window.__proto.baboon.game), eB = await B.evaluate(() => window.__proto.baboon.game);
  ok(eA.ph === 'end' && eA.win === 'baboon' && eB.ph === 'end' && eB.win === 'baboon', 'last ape dead: the baboon wins');
  // back to the playground: normal ape again, dummies back, everyone can rip
  for (const p of [A, B, C]) await p.evaluate(async () => { await window.__proto.setMap('playground'); });
  await sleep(1000);
  ok(rooms.get('ape-code-42')?.members.size === 2 && !rooms.get('baboon-code-42')?.members.size, 'back in the playground room 42');
  const back = await bab.evaluate(() => ({ scale: window.__proto.playerBody.scale.x, rip: window.__proto.HOOKS.canRip(), apes: window.__proto.bodies.filter((b) => b.ape && b.ape.id < 100000).length }));
  ok(back.scale === 1 && back.rip && back.apes >= 5, 'the baboon is an ape again, the dummies are back');
  await roomsCheck(bab, 'code-42');
  await A.screenshot({ path: path.join(OUT, 'A-desktop.png') });
  for (const p of [A, B, C]) { leave(p); await p.close(); }
  if (process.env.MAIN_ONLY) { await browser.close(); return; }
  await moveChecks(browser);
  await hiccupChecks(browser);
  await ripChecks(browser);
  await limpChecks(browser);
  await weaponChecks(browser);
  await moreChecks(browser);
  await solidChecks(browser);
  await monsterChecks(browser);
  await arenaChecks(browser);
  await mapFireChecks(browser);
  await rouletteChecks(browser);
  await ideaChecks(browser);
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
