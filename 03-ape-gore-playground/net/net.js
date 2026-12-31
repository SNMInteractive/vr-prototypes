// Online play for the ape playground, on Photon Realtime (JavaScript SDK, net/photon-realtime.js).
// Everyone in the same Photon room sees each other's apes (head, hands, finger curls, jaw, height),
// the same dummies (same coats, same tears, parts that are carried or thrown), and hears each other
// (WebRTC voice, signalled through the room: see voice-chat.js). You start in the public room; the
// terminal next to spawn (terminal.js) joins a room by number code.
//
// The game (index.html) hands over what this needs in one object (G) and calls NET.step every frame.
// Its hooks: NET.onRip(dummyId, partA, partB, cut) after a local tear, NET.onReset(seed) after Y,
// NET.lookSeed (which coat each dummy gets), body.netHeld (another player moves this body).
// Dummies are ragdolls: a moved body sends its root pose plus every part's pose (G.ragNetPose), and the
// other players ease theirs to it (G.ragNetApply), so the arms and head they see swing the same way.
// Each map has its own rooms: the playground's (up to 8 apes) and the baboon map's (up to 20, see
// baboon/game.js) and the Arena's (up to 20, see arena/game.js); NET.setMap moves you to the same kind of room (same code, or public) on the other
// map. The two games send their own messages (EV.GAME) and reads who is here from NET.roster.
import * as THREE from 'three';
import { createRemoteApes, BONES } from './remote-apes.js';
import { createVoiceChat } from './voice-chat.js';
import { createTerminal } from './terminal.js';
import { bracket, nlerpQ } from './smooth.js';

const APP_ID = '652007c5-c37a-4678-b144-86c853f2cce6';   // Photon Realtime app (free plan: 20 players online at once)
const APP_VERSION = 'ape-playground-19';                   // only clients with the same version meet (2: integer messages with sender clock; 3: weapons on two maps; 4: cuts anywhere, eyes, dagger; 5: Bonegrin's fruit in the playground; 6: fists; 8: bigger Arena maps; 9: the map wheel, the crypt and Gravetail; 10: twelve more weapons, wider 'aw'; 11: the Jawsaw; 12: the bigger Lair; 13: the bloodglass sword; 14: dummies that react; 15: broken bones; 16: props in every map; 18: things that break; 19: stolen arms, playing dead, lights out)
const URLQ = new URLSearchParams(location.search);
const REGION = (URLQ.get('region') || 'eu').toLowerCase(); // one fixed region, so everyone ends up on the same servers
const MAX_PLAYERS = { lobby: 12, playground: 8, baboon: 20, arena: 20, roulette: 6 };
const PUBLIC_ROOMS = 20;                                    // public rooms 1..20: the next one when one is full
const EV = { POSE: 1, RIP: 2, RESET: 3, STATE_REQ: 4, STATE: 5, RTC: 6, GAME: 7, HANDBLOOD: 8, STAB: 9, GORE: 10, CHECK: 11, FIX_ASK: 12, FIX: 13 };
const BODY_TIMEOUT = 2;      // s without updates before a body another player moved falls back to local physics
const THROW_FOLLOW = 10;     // s a released body keeps being sent while it flies (until it lands and sleeps)

function loadSdk() {
  if (window.Photon) return Promise.resolve(window.Photon);
  return new Promise((ok, no) => {
    const s = document.createElement('script');
    s.src = new URL('./photon-realtime.js', import.meta.url).href;
    s.onload = () => (window.Photon ? ok(window.Photon) : no(new Error('Photon SDK missing')));
    s.onerror = () => no(new Error('Photon SDK did not load'));
    document.head.appendChild(s);
  });
}

// Messages are JSON on the wire (Photon's JavaScript protocol), so numbers go as short integers:
// positions in mm, rotations (quaternions, matrix entries) x 10000, curls and the jaw x 100. That is about
// a third shorter than the decimals sent before. remote-apes.js and decode7 turn them back.
const mm = (v) => Math.round(v * 1000), q4 = (v) => Math.round(v * 1e4);
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function pose7(m) {
  m.decompose(_p, _q, _s);
  return [mm(_p.x), mm(_p.y), mm(_p.z), q4(_q.x), q4(_q.y), q4(_q.z), q4(_q.w)];
}
// poses of 7 numbers (x y z in mm, then a quaternion x 10000), one after the other, back to metres
function decode7(a, from = 0) {
  if (!a || a.length <= from) return null;
  const out = new Float32Array(a.length - from);
  for (let i = 0; i < out.length; i++) out[i] = a[from + i] / (i % 7 < 3 ? 1000 : 1e4);
  return out;
}
const encode7 = (a) => a.map((v, i) => (i % 7 < 3 ? mm(v) : q4(v)));
const clock = () => Math.round(performance.now());   // the sender's clock on every update (ms)

export async function startNet(G) {
  const NET = G.NET;
  const net = {
    status: 'LOADING', region: REGION, room: '', code: null, players: 0, max: MAX_PLAYERS.playground, myNr: 0, map: NET.map || 'playground',
    error: '', joined: false, get voice() { return voice; },
  };
  NET.state = net;
  const remotes = createRemoteApes(G);
  let client = null, LBC = null, Photon = null;
  let pubIndex = 1, wantCode = null, retry = 0, retryTimer = null, joinTimer = null;
  let asked = '';                     // the room last asked for (you can change map or code while the answer is on its way)
  let ripLog = [];                    // [dummyId, partA, partB, 1 if a weapon cut it], or a cut anywhere (4th: 3, gore/cut.js) since the last reset: replayed by late joiners
  let goreLog = [];                   // and after them: half torn bodies, organs taken out, opened bellies, the dead (gore/)
  const owned = new Map();            // bodies this client moves for everyone: body -> last time held (s)
  let sendTimer = 0, now = 0;

  const send = (code, data, opts) => { if (client?.isJoinedToRoom()) { try { client.raiseEvent(code, data, opts); } catch (e) { console.warn('net send failed', e); } } };
  const voice = createVoiceChat(G, remotes, (nr, msg) => send(EV.RTC, msg, { targetActors: [nr] }));
  // room computers: one in the lobby (the main one), one in the playground. They share the code you type
  // only through the room you end up in.
  const termActions = {
    join: (code) => joinRoom(code),
    joinPublic: () => joinRoom(null),
    toggleMic: () => voice.setMuted(!voice.muted),
  };
  const terminals = [];
  if (G.lobby) terminals.push(createTerminal(G, net, termActions, { parent: G.lobby.group, colliders: G.lobby.colliders, pos: G.lobby.terminal.pos, yaw: G.lobby.terminal.yaw }));
  terminals.push(createTerminal(G, net, termActions));
  NET.addTerminal = (at) => terminals.push(createTerminal(G, net, termActions, at));   // (the Arena loads later and has one too)
  for (const at of NET.terminalQueue ?? []) NET.addTerminal(at);
  const terminal = Object.assign(Object.create(terminals[0]), {
    dirty: () => { for (const t of terminals) t.dirty(); },
    step: (dt) => { for (const t of terminals) t.step(dt); },
    all: terminals,
  });

  try {
    Photon = await loadSdk();
  } catch (e) {
    net.status = 'OFFLINE';
    net.error = 'NETWORK CODE DID NOT LOAD';
    terminal.dirty();
    console.warn(e);
    return net;
  }
  LBC = Photon.LoadBalancing.LoadBalancingClient;
  const OP_JOIN = Photon.LoadBalancing.Constants?.OperationCode?.JoinGame ?? 226;
  const ERR = Photon.LoadBalancing.Constants?.ErrorCode ?? {};
  const GAME_FULL = ERR.GameFull ?? 32765, MAX_CCU = ERR.MaxCcuReached ?? 32757;

  client = new LBC(Photon.ConnectionProtocol.Wss, APP_ID, APP_VERSION);
  client.setLogLevel?.(Photon.LogLevel.WARN);

  const prefix = () => (net.map === 'baboon' ? 'baboon' : net.map === 'lobby' ? 'lobby' : net.map === 'arena' ? 'arena' : net.map === 'roulette' ? 'roulette' : 'ape');
  function roomName() { return wantCode ? `${prefix()}-code-${wantCode}` : `${prefix()}-public-${pubIndex}`; }
  function connect() {
    clearTimeout(retryTimer);
    net.status = 'CONNECTING';
    net.error = '';
    terminal.dirty();
    try {
      if (!client.connectToRegionMaster(REGION)) scheduleRetry();
    } catch (e) { console.warn(e); scheduleRetry(); }
  }
  function scheduleRetry() {
    clearTimeout(retryTimer);
    retry = Math.min(retry + 1, 6);
    retryTimer = setTimeout(connect, 1000 * Math.min(30, 2 ** retry));
  }
  function enterRoom() {
    clearTimeout(joinTimer);
    net.status = 'JOINING';
    terminal.dirty();
    asked = roomName();
    client.joinRoom(asked, { createIfNotExists: true }, { maxPlayers: net.max, isVisible: !wantCode, emptyRoomLiveTime: 5000 });
  }
  // the terminal: a code joins that room, null goes back to the public rooms
  function joinRoom(code) {
    wantCode = code || null;
    pubIndex = 1;
    if (!client) return;
    if (client.isJoinedToRoom()) { leftRoom(); client.leaveRoom(); }   // the client returns to the lobby, then enterRoom
    else if (client.isInLobby?.() || client.state() === LBC.State.JoinedLobby) enterRoom();
    else if (client.state() === LBC.State.Disconnected || client.state() === LBC.State.Error) connect();
  }
  function leftRoom() {
    net.joined = false;
    net.players = 0;
    remotes.clear();
    voice.clear();
    for (const b of G.bodies) if (b.netHeld) { b.netHeld = false; b.netSnaps = null; b.sleeping = false; }
    terminal.dirty();
  }

  client.onStateChange = (st) => {
    if (st === LBC.State.JoinedLobby) { retry = 0; enterRoom(); }
    else if (st === LBC.State.Joined) onJoined();
    else if (st === LBC.State.Disconnected || st === LBC.State.Error) {
      if (net.joined) leftRoom();
      net.status = 'OFFLINE';
      scheduleRetry();
    } else if (st === LBC.State.ConnectingToNameServer || st === LBC.State.ConnectingToMasterserver) net.status = 'CONNECTING';
    terminal.dirty();
  };
  client.onError = (code, msg) => { console.warn('Photon error', code, msg); net.error = String(msg || code).toUpperCase().slice(0, 40); terminal.dirty(); };
  client.onOperationResponse = (err, msg, op) => {
    if (!err || op !== OP_JOIN) return;
    if (asked !== roomName()) { enterRoom(); return; }   // you want another room by now
    if (err === GAME_FULL && !wantCode && pubIndex < PUBLIC_ROOMS) { pubIndex++; enterRoom(); return; }
    net.error = err === GAME_FULL ? 'THAT ROOM IS FULL' : err === MAX_CCU ? 'SERVER FULL, TRY LATER' : String(msg || err).toUpperCase().slice(0, 40);
    net.status = 'ONLINE';
    terminal.dirty();
    const no = asked;   // back to the public rooms; those refused too: again in a while (unless you went somewhere yourself)
    clearTimeout(joinTimer);
    joinTimer = setTimeout(() => { if (asked === no && !net.joined) joinRoom(null); }, wantCode ? 1500 : 8000);
  };

  function onJoined() {
    if (asked !== roomName()) {   // you changed map or code on the way in: out again, to the right one (JoinedLobby -> enterRoom)
      setTimeout(() => { if (!net.joined && client.isJoinedToRoom()) client.leaveRoom(); }, 0);
      return;
    }
    net.joined = true;
    net.status = 'ONLINE';
    net.error = '';
    net.room = wantCode ? wantCode : `PUBLIC ${pubIndex}`;
    net.code = wantCode;
    net.myNr = client.myActor().actorNr;
    const others = client.myRoomActorsArray().filter((a) => a.actorNr !== net.myNr);
    for (const a of others) remotes.add(a.actorNr);
    net.players = others.length + 1;
    // just came onto the gore map: fresh dummies for everyone in the room (index.html applyMap sets the flag)
    if (NET.freshOnJoin && net.map === 'playground') {
      NET.freshOnJoin = false;
      if (others.length) {
        NET.lookSeed = (Math.random() * 1000) | 0;
        G.resetDummies();
        NET.onReset(NET.lookSeed);
      }
    // others are here: take their dummies (who is torn where) from the master client
    } else if (others.length) send(EV.STATE_REQ, 1, { targetActors: [client.myRoomMasterActorNr()] });
    terminal.dirty();
  }
  client.onActorJoin = (a) => {
    if (a.actorNr === net.myNr || !net.joined) return;
    remotes.add(a.actorNr);
    voice.call(a.actorNr);   // the player already in the room starts the voice call
    net.players = client.myRoomActorCount();
    terminal.dirty();
    G.playSound('click', G.camera.getWorldPosition(_p), 0.4, 0.6);
  };
  client.onActorLeave = (a) => {
    remotes.remove(a.actorNr);
    voice.hangUp(a.actorNr);
    const first = a.actorNr !== net.myNr && client.myRoomMasterActorNr() === net.myNr;
    for (const b of G.bodies) if (b.netOwner === a.actorNr) {
      if (b.netHeld) { b.netHeld = false; b.netSnaps = null; b.sleeping = false; }
      if (first) G.reacting.adopt(b);   // (a living dummy that player moved: someone has to)
    }
    net.players = client.myRoomActorCount();
    terminal.dirty();
  };
  client.onEvent = (code, data, from) => {
    try { onEvent(code, data, from); } catch (e) { console.warn('net event failed', code, e); }
  };

  // ---------- Dummies ----------
  // (an organ taken out of a body goes by its ape and its own name, 'heart@torso_L': gore/organs.js)
  const findBody = (d, part) => G.bodies.find((b) => (b.organ ? b.organ.id === d && b.organ.name === part : b.ape?.id === d && b.pieces?.some((p) => p.name === part)));
  const keyOf = (b) => (b.organ ? [b.organ.id, b.organ.name] : [b.ape.id, b.pieces[0].name]);
  const heldHere = (b) => G.hands.some((h) => h.held === b);
  function applyRip(r, quiet) {
    touched.set(r[0], secs());
    if (r[3] === 3) return !!G.cutting.run(G.cutting.unpack(r), { remote: true, quiet });
    const [d, a, bName, cut] = r;
    const b = findBody(d, a);
    if (!b) return false;
    const pA = b.pieces.find((p) => p.name === a), pB = b.pieces.find((p) => p.name === bName);
    if (!pA || !pB) return false;
    return G.ripApe(b, null, null, pA, pB, { remote: true, quiet, cut: !!cut });
  }
  // ---------- Is every dummy in the same parts for everyone? ----------
  // A cut is done here at once and told to the others. Two of them that cross on the way are done in another order on each
  // screen, and the second may not find its part any more: then an arm is off on one screen and on on the other, for good.
  // So the room's master now and then says what every ape is in pieces of; whoever has something else, twice in a row and
  // with nobody at it, asks what was done to it, puts it up new and does the same to it in the master's order.
  function newLogs() { ripLog = []; goreLog = []; touched.clear(); odd.clear(); given.clear(); }
  const CHECK_EVERY = 4, QUIET = 2.5;   // s; s an ape has to be left alone before it is compared
  const touched = new Map(), odd = new Map(), given = new Map();   // ape id -> when it was last cut; what the master had when it differed; what we put right already
  let checkT = 0;
  function partsOf() {   // ape id -> [its parts as one number, is it dead]
    const by = new Map(), out = new Map();
    for (const b of G.bodies) if (b.ape?.again) { let l = by.get(b.ape.id); if (!l) by.set(b.ape.id, (l = [])); l.push(b.pieces.map((p) => p.name).sort().join('+')); if (b.ape.dead) l.dead = 1; }
    for (const [id, l] of by) { let h = 7; for (const c of l.sort().join('|')) h = (h * 31 + c.charCodeAt(0)) | 0; out.set(id, [h, l.dead ?? 0]); }
    return out;
  }
  const secs = () => performance.now() / 1000;   // (real time, also when the game runs slow)
  const quiet = (id) => secs() - (touched.get(id) ?? -99) > QUIET;
  function stepCheck() {
    if (secs() - checkT < CHECK_EVERY) return;
    checkT = secs();
    if (!net.joined || net.players < 2 || net.map !== 'playground' || client.myRoomMasterActorNr() !== net.myNr) return;
    const list = [...partsOf()].filter(([id]) => quiet(id)).map(([id, s]) => [id, ...s]);
    if (list.length) send(EV.CHECK, list);
  }
  function onCheck(list, from) {
    if (net.map !== 'playground' || from !== client.myRoomMasterActorNr()) return;
    const mine = partsOf();
    for (const [id, h, dead] of list) {
      const m = mine.get(id);
      if (!m || !quiet(id)) continue;
      if (dead !== m[1]) {   // dead on one screen is dead on all
        const b = G.bodies.find((x) => x.ape?.id === id && x.pieces.some((p) => p.kind === 'torso')) ?? G.bodies.find((x) => x.ape?.id === id), k = { k: 'k', d: id, p: b.pieces[0].name };
        if (dead) G.netGore?.(k, from); else NET.onGore(k);
      }
      if (m[0] === h || given.get(id) === h) { odd.delete(id); continue; }
      if (odd.get(id) === h) { odd.delete(id); send(EV.FIX_ASK, id, { targetActors: [from] }); } else odd.set(id, h);
    }
  }
  const posesOf = (ok) => G.bodies.filter((b) => (b.ape || b.organ) && !b.pinned && !b.netHeld && ok(b)).map((b) => [...keyOf(b), ...pose7(b.obj.matrixWorld), 0, ...ragPose(b)]);
  function onFix(d, from) {
    if (net.map !== 'playground' || !quiet(d.d) || G.rebuildApe?.(d.d) !== true) return;   // (the next check asks again)
    given.set(d.d, d.h);
    for (const [b] of owned) if (!G.bodies.includes(b)) owned.delete(b);
    ripLog = [...ripLog.filter((r) => r[0] !== d.d), ...d.r];
    goreLog = [...goreLog.filter((g) => g.d !== d.d), ...d.g];
    for (const r of d.r) applyRip(r, true);
    touched.delete(d.d);
    for (const g of d.g) G.netGore?.(g, from, true);
    for (const e of d.b) { const b = findBody(e[0], e[1]); if (b) placeBody(b, rootOf(e), true, linksOf(e)); }
  }
  // v: the body's root pose (7, metres); links: its ragdoll's link poses (7 each, see ragNetPose), if sent
  function placeBody(b, v, sleep, links = null) {
    b.pinned = false;
    b.obj.position.set(v[0], v[1], v[2]);
    b.obj.quaternion.set(v[3], v[4], v[5], v[6]).normalize();
    b.obj.updateMatrixWorld();
    if (b.rag) G.ragNetApply(b, links, 1);
    if (sleep) { b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); b.sleeping = true; }
  }
  // a body message: [dummy, part, root pose (7), done, ...ragdoll link poses (7 each)], integers (see pose7)
  const rootOf = (e) => decode7(e.slice(2, 9));
  const linksOf = (e) => decode7(e, 10);
  const ragPose = (b) => (b.rag ? encode7(G.ragNetPose(b)) : []);
  NET.onRip = (d, a, b, cut = 0) => { touched.set(d, secs()); const r = cut ? [d, a, b, 1] : [d, a, b]; ripLog.push(r); send(EV.RIP, r); };
  NET.onCut = (r) => { touched.set(r[0], secs()); ripLog.push(r); send(EV.RIP, r); };   // a blade through a part, anywhere (gore/cut.js)
  // a bone stabbed in or pulled out, or a part left stuck in a body (index.html stepStabs / netStab)
  NET.onStab = (msg) => send(EV.STAB, { ...msg, t: clock() });
  // a body you move without holding it (a body your stuck bone drags): your updates move it for everyone
  NET.onGore = (msg) => { logGore(msg); send(EV.GORE, msg); };
  // a slow tear ('t'), an organ taken ('o'), a heart squeezed ('b'), a belly opened ('g'), a kill ('k'), a player
  // stabbed ('p') or dead ('d'): what someone joining later has to know is kept
  function logGore(m) {
    if (m.k === 't') goreLog = goreLog.filter((g) => g.k !== 't' || g.d !== m.d);
    if (m.k === 't' || m.k === 'o' || m.k === 'g' || m.k === 'k' || m.k === 'x') goreLog.push(m);
  }
  NET.ownBody = (b) => { if (b.ape && !b.netHeld) owned.set(b, now); };
  NET.ownApe = (id) => { for (const b of G.bodies) if (b.ape?.id === id) NET.ownBody(b); };   // someone died: whoever says so moves the body and its parts, or it lies somewhere else on every screen
  NET.moves = (b) => !net.joined || net.players < 2 || owned.has(b) || heldHere(b);   // is it this client that says where it is?
  NET.moving = (b) => owned.has(b);
  NET.disownBody = (b) => owned.delete(b);   // a part left stuck in a body: everyone keeps it there themselves
  // the maps and the baboon game
  net.max = MAX_PLAYERS[net.map] ?? 8;
  NET.setMap = (m) => {
    if (m === net.map) return;
    net.map = m;
    net.max = MAX_PLAYERS[m] ?? 8;
    newLogs();
    owned.clear();
    joinRoom(wantCode);   // the same code (or the public rooms) on the other map
  };
  NET.sendGame = (data, targets) => send(EV.GAME, data, targets ? { targetActors: targets } : undefined);
  NET.roster = () => (net.joined && client ? { me: net.myNr, master: client.myRoomMasterActorNr(), players: client.myRoomActorsArray().map((a) => a.actorNr) } : null);
  NET.apes = () => remotes.players.values();
  NET.remote = (nr) => remotes.players.get(nr) ?? null;
  NET.setRemoteLook = (nr, look) => remotes.setLook(nr, look);
  // blood on your hands, for the others to see: [S, x, y, z, r, amt] splats (hand bone frame), sent in
  // batches of at most 5 a second; small splats are merged by adding up their amounts
  let bloodOut = [], bloodAt = 0;
  NET.onHandBlood = (list) => {
    for (const [S, x, y, z, r, a] of list) {
      const last = bloodOut.find((e) => e[0] === (S === 'R' ? 1 : 0) && Math.hypot(e[1] - x * 1000, e[2] - y * 1000, e[3] - z * 1000) < 15);
      if (last) last[5] = Math.min(400, last[5] + a * 100);
      else bloodOut.push([S === 'R' ? 1 : 0, Math.round(x * 1000), Math.round(y * 1000), Math.round(z * 1000), Math.round(r * 1000), a * 100]);
    }
    flushBlood();
  };
  const flushBlood = () => {
    const now = performance.now();
    if (now - bloodAt < 200 || !bloodOut.length) return;
    bloodAt = now;
    send(EV.HANDBLOOD, bloodOut.slice(0, 60).flatMap((e) => [e[0], e[1], e[2], e[3], e[4], Math.max(1, Math.round(e[5]))]));
    bloodOut = [];
  };
  NET.onReset = (seed) => { newLogs(); owned.clear(); send(EV.RESET, seed); };

  function onEvent(code, data, from) {
    if (code === EV.POSE) {
      remotes.push(from, data);   // (sets this player's clock, also for the bodies below)
      if (data.o) NET.phys?.fromNet(data.o, from);
      if (data.b) for (const e of data.b) bodyUpdate(from, e, (data.t ?? 0) / 1000);
    } else if (code === EV.RIP) {
      if (applyRip(data, false)) ripLog.push(data);
    } else if (code === EV.RESET) {
      NET.lookSeed = data;
      newLogs();
      owned.clear();
      G.resetDummies();
    } else if (code === EV.STATE_REQ) {
      const poses = posesOf(() => true);
      send(EV.STATE, { seed: NET.lookSeed, rips: ripLog, gore: goreLog, poses, things: NET.phys?.all(), radio: net.map === 'lobby' ? NET.radioState?.() : undefined }, { targetActors: [from] });
    } else if (code === EV.STATE) {
      NET.lookSeed = data.seed;
      G.resetDummies();
      owned.clear();
      newLogs();
      for (const r of data.rips || []) if (applyRip(r, true)) ripLog.push(r);
      for (const g of data.gore || []) { logGore(g); G.netGore?.(g, from, true); }
      for (const e of data.poses || []) { const b = findBody(e[0], e[1]); if (b) placeBody(b, rootOf(e), true, linksOf(e)); }
      NET.phys?.catchUp(data.things, from);   // crates that were moved or broken before you came
      if (data.radio) NET.onRadio?.(data.radio);   // the lobby boombox: its track and where it is
    } else if (code === EV.CHECK) {
      onCheck(data, from);
    } else if (code === EV.FIX_ASK) {
      const s = partsOf().get(data);
      if (s && quiet(data)) send(EV.FIX, { d: data, h: s[0], r: ripLog.filter((r) => r[0] === data), g: goreLog.filter((g) => g.d === data), b: posesOf((b) => (b.organ ?? b.ape).id === data) }, { targetActors: [from] });
    } else if (code === EV.FIX) {
      onFix(data, from);
    } else if (code === EV.RTC) {
      voice.signal(from, data);
    } else if (code === EV.GAME) {
      NET.onGame?.(data, from);
    } else if (code === EV.HANDBLOOD) {
      remotes.handBlood(from, data);
    } else if (code === EV.STAB) {
      G.netStab?.(data, from);
    } else if (code === EV.GORE) {
      logGore(data);
      G.netGore?.(data, from);
    }
  }
  // another player holds or threw this body: follow their updates (the game skips its physics meanwhile).
  // Like the apes, a body plays back on its mover's clock, a little late and blended between updates
  // (remote-apes.js renderTime), so it glides instead of lurching when packets bunch up.
  function bodyUpdate(from, e, t) {
    const [d, part] = e;
    const b = findBody(d, part);
    if (!b || heldHere(b)) return;
    // two of you hurt the same dummy at once and both move it: the one who was in the room first goes on
    if (e[9] === 2 && b.drive && owned.has(b) && net.myNr < from) return;
    if (b.lodge) {   // stuck in a body: an update from before it was left there doesn't pull it out
      if (b.lodge.from === from && t <= b.lodge.t) return;
      b.lodge = null;
    }
    owned.delete(b);
    if (!b.netHeld || b.netOwner !== from) b.netSnaps = [];
    b.pinned = false;
    b.netHeld = true;
    b.netOwner = from;
    b.netRecv = now;
    const snaps = b.netSnaps, last = snaps[snaps.length - 1];
    if (last && t <= last.t) return;
    snaps.push({ t, r: rootOf(e), links: linksOf(e), done: e[9] === 1 });
    if (snaps.length > 40) snaps.shift();
  }
  const _r = new Float32Array(7);
  let _links = null;
  function stepNetBodies() {
    for (const b of G.bodies) {
      if (!b.netHeld) continue;
      const snaps = b.netSnaps;
      if (!snaps?.length || now - b.netRecv > BODY_TIMEOUT) { b.netHeld = false; b.netSnaps = null; b.sleeping = false; b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); continue; }
      const rt = remotes.renderTime(b.netOwner);
      const { a, b: c, k: k0 } = bracket(snaps, rt);
      const fin = c.done ? c : a.done ? a : null;
      if (fin && rt >= fin.t) {   // they let go and it came to rest: put it there, asleep
        b.netHeld = false; b.netSnaps = null; placeBody(b, fin.r, true, fin.links); continue;
      }
      const k = c.done ? Math.min(k0, 1) : Math.min(k0, 1.5);   // a thrown body keeps flying a moment past the last update
      for (let i = 0; i < 3; i++) _r[i] = a.r[i] + (c.r[i] - a.r[i]) * k;
      nlerpQ(_r, 3, a.r, c.r, 3, k);
      b.obj.position.set(_r[0], _r[1], _r[2]);
      b.obj.quaternion.set(_r[3], _r[4], _r[5], _r[6]);
      b.obj.updateMatrixWorld();
      if (b.rag) {   // its arms and head swing the way the sender's do
        let L = null;
        if (a.links && c.links && a.links.length === c.links.length) {
          if (!_links || _links.length !== a.links.length) _links = new Float32Array(a.links.length);
          L = _links;
          for (let o = 0; o < L.length; o += 7) {
            for (let i = 0; i < 3; i++) L[o + i] = a.links[o + i] + (c.links[o + i] - a.links[o + i]) * k;
            nlerpQ(L, o + 3, a.links, c.links, o + 3, k);
          }
        }
        G.ragNetApply(b, L, 1);
      }
    }
  }
  // bodies this client moves: held by a hand here, or thrown from here and still flying
  function ownedBodies() {
    for (const h of G.hands) {
      const b = h.held;
      if ((b?.ape || b?.organ) && (b.primary === h || b.secondary === h)) { owned.set(b, now); b.netHeld = false; b.netSnaps = null; }
    }
    const out = [];
    for (const [b, t] of owned) {
      if (!G.bodies.includes(b)) { owned.delete(b); continue; }
      const holding = heldHere(b);
      const done = !holding && (b.sleeping || now - t > THROW_FOLLOW);
      out.push([...keyOf(b), ...pose7(b.obj.matrixWorld), done ? 1 : b.drive ? 2 : 0, ...ragPose(b)]);
      if (done) owned.delete(b);
    }
    return out;
  }

  // ---------- Your ape, sent 4-20 times a second (fewer the more apes are in the room) ----------
  function myPose() {
    G.apeHead.updateMatrixWorld();   // your ape's head: on the headset in VR
    const headM = G.playerForm ? G.camera.matrixWorld : G.apeHead.matrixWorld;   // the baboon: its eyes are your eyes
    const c100 = (v) => Math.round(v * 100);
    const msg = { col: G.myColor, h: pose7(headM), c: [0, 0, 0, 0, 0, 0], j: c100(voice.muted ? 0 : G.voice.level), w: [0, 0, 0, 0, 0, 0], wq: [0, 0, 0, 10000, 0, 0, 0, 10000] };
    if (G.myCosmetics) msg.cos = G.myCosmetics;
    const sc = G.scannerPose?.();   // the Bonegrin scanner in your hand (baboon/scanner.js): which hand, its tilt
    if (sc) msg.sc = sc;   // what your ape wears (cosmetics.js bits)
    const aw = G.weaponPose?.();   // the weapons in your hands, in the Arena and the playground (weapons/arms.js)
    if (aw) msg.aw = aw;
    const ga = G.graft?.code;   // the fur of the arms you stole (gore/graft.js)
    if (ga) msg.ga = ga;
    if (G.HOOKS.lying > 0.5) msg.pd = 1;   // playing dead: no name over you
    const mon = G.wallet?.equipped.nr;   // the monster you play as when the wheel picks you
    if (mon) msg.mon = mon;
    for (const h of G.hands) {   // hands (world): the baboon game poses a baboon from them (wrists too) and catches apes by them
      const o = (h.source ? h.handedness === 'left' : h.i === 0) ? 0 : 3;
      h.grip.getWorldPosition(_p);
      msg.w[o] = mm(_p.x); msg.w[o + 1] = mm(_p.y); msg.w[o + 2] = mm(_p.z);
      h.grip.getWorldQuaternion(_q);
      const oq = o / 3 * 4;
      msg.wq[oq] = q4(_q.x); msg.wq[oq + 1] = q4(_q.y); msg.wq[oq + 2] = q4(_q.z); msg.wq[oq + 3] = q4(_q.w);
    }
    if (G.flashlight?.on) { msg.f = G.flashlight.hand?.handedness === 'left' ? 2 : 1;   // (2: in the left hand, the right one holds something)
      G.flashDir(_s); msg.fd = [c100(_s.x), c100(_s.y), c100(_s.z)]; }
    for (const h of G.hands) {   // which side: as updateApe picks it
      const c = h.apeHand.curl, o = (h.source ? h.handedness === 'left' : h.i === 0) ? 0 : 3;
      msg.c[o] = c100(c.index); msg.c[o + 1] = c100(c.big); msg.c[o + 2] = c100(c.thumb);
    }
    // your ape's body and arm bones as the game posed them this frame (local matrices, 3x4, x 10000),
    // all in one list (12 numbers a bone, BONES order); km: which bones are in it (bit i = BONES[i])
    const PA = G.playerApe;
    if (PA) {
      const byName = { chest: PA.chest, belly: PA.belly };
      for (const S of ['L', 'R']) Object.assign(byName, { [`upperarm_${S}`]: PA.sides[S].upper.bone, [`forearm_${S}`]: PA.sides[S].fore.bone, [`hand_${S}`]: PA.sides[S].hand, [`ftwist_${S}`]: PA.sides[S].twist });
      const k = [];
      let km = 0;
      BONES.forEach((n, i) => {
        const b = byName[n];
        if (b) {
          if (b.matrixAutoUpdate) b.updateMatrix();
          const e = b.matrix.elements;
          k.push(q4(e[0]), q4(e[1]), q4(e[2]), q4(e[4]), q4(e[5]), q4(e[6]), q4(e[8]), q4(e[9]), q4(e[10]), q4(e[12]), q4(e[13]), q4(e[14]));
          km |= 1 << i;
        } else k.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
      });
      msg.k = k;
      msg.km = km;
    }
    return msg;
  }

  NET.step = (dt) => {
    flushBlood();
    now += dt;
    stepCheck();
    remotes.step(dt);
    stepNetBodies();
    voice.step(dt);
    terminal.step(dt);
    if (!net.joined) return;
    sendTimer += dt;
    // Photon counts a message once per receiver and the free plan is meant for about 500 a second per room,
    // so the more apes, the fewer updates each sends: 20 a second up to 5 apes, 15 at 6, 8 at 8, never
    // under 4 (the apes are interpolated). More updates = less waiting behind them on the other side.
    const n = net.players, interval = 1 / Math.min(20, Math.max(4, 450 / (n * (n - 1) || 1)));
    if (sendTimer < interval || net.players < 2) return;
    sendTimer = Math.min(sendTimer - interval, interval);   // keeps an even beat (frames don't line up with it)
    const bodies = ownedBodies(), things = NET.phys?.out() ?? null;   // (loose things and weapons on the move: phys/world.js)
    if (G.renderer.xr.isPresenting || window.__netSendAlways) {
      const msg = myPose();
      msg.t = clock();
      if (bodies.length) msg.b = bodies;
      if (things) msg.o = things;
      send(EV.POSE, msg);
    } else if (bodies.length || things) send(EV.POSE, { t: clock(), b: bodies, ...(things ? { o: things } : {}) });
  };

  window.addEventListener('pagehide', () => { try { client.disconnect(); } catch { /* ignore */ } });
  connect();
  window.__net = { G, net, client, remotes, voice, terminal, get ripLog() { return ripLog; } };   // for tests and the console
  return net;
}
