// Online play for the ape playground, on Photon Realtime (JavaScript SDK, net/photon-realtime.js).
// Everyone in the same Photon room sees each other's apes (head, hands, finger curls, jaw, height),
// the same dummies (same coats, same tears, parts that are carried or thrown), and hears each other
// (WebRTC voice, signalled through the room: see voice-chat.js). You start in the public room; the
// terminal next to spawn (terminal.js) joins a room by number code.
//
// The game (index.html) hands over what this needs in one object (G) and calls NET.step every frame.
// Its hooks: NET.onRip(dummyId, partA, partB) after a local tear, NET.onReset(seed) after Y,
// NET.lookSeed (which coat each dummy gets), body.netHeld (another player moves this body).
// Dummies are ragdolls: a moved body sends its root pose plus every part's pose (G.ragNetPose), and the
// other players ease theirs to it (G.ragNetApply), so the arms and head they see swing the same way.
// Each map has its own rooms: the playground's (up to 8 apes) and the baboon map's (up to 20, see
// baboon/game.js); NET.setMap moves you to the same kind of room (same code, or public) on the other
// map. The baboon game sends its own messages (EV.GAME) and reads who is here from NET.roster.
import * as THREE from 'three';
import { createRemoteApes, BONES } from './remote-apes.js';
import { createVoiceChat } from './voice-chat.js';
import { createTerminal } from './terminal.js';

const APP_ID = '652007c5-c37a-4678-b144-86c853f2cce6';   // Photon Realtime app (free plan: 20 players online at once)
const APP_VERSION = 'ape-playground-1';                   // only clients with the same version meet
const URLQ = new URLSearchParams(location.search);
const REGION = (URLQ.get('region') || 'eu').toLowerCase(); // one fixed region, so everyone ends up on the same servers
const MAX_PLAYERS = { playground: 8, baboon: 20 };
const PUBLIC_ROOMS = 20;                                    // public rooms 1..20: the next one when one is full
const EV = { POSE: 1, RIP: 2, RESET: 3, STATE_REQ: 4, STATE: 5, RTC: 6, GAME: 7 };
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

const r3 = (v) => Math.round(v * 1000) / 1000;
const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _s = new THREE.Vector3();
function pose7(m) {
  m.decompose(_p, _q, _s);
  return [r3(_p.x), r3(_p.y), r3(_p.z), r3(_q.x), r3(_q.y), r3(_q.z), r3(_q.w)];
}

export async function startNet(G) {
  const NET = G.NET;
  const net = {
    status: 'LOADING', region: REGION, room: '', code: null, players: 0, max: MAX_PLAYERS.playground, myNr: 0, map: NET.map || 'playground',
    error: '', joined: false, get voice() { return voice; },
  };
  NET.state = net;
  const remotes = createRemoteApes(G);
  let client = null, LBC = null, Photon = null;
  let pubIndex = 1, wantCode = null, retry = 0, retryTimer = null;
  let ripLog = [];                    // [dummyId, partA, partB] since the last reset: replayed by late joiners
  const owned = new Map();            // bodies this client moves for everyone: body -> last time held (s)
  let sendTimer = 0, now = 0;

  const send = (code, data, opts) => { if (client?.isJoinedToRoom()) { try { client.raiseEvent(code, data, opts); } catch (e) { console.warn('net send failed', e); } } };
  const voice = createVoiceChat(G, remotes, (nr, msg) => send(EV.RTC, msg, { targetActors: [nr] }));
  const terminal = createTerminal(G, net, {
    join: (code) => joinRoom(code),
    joinPublic: () => joinRoom(null),
    toggleMic: () => voice.setMuted(!voice.muted),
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

  const prefix = () => (net.map === 'baboon' ? 'baboon' : 'ape');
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
    net.status = 'JOINING';
    terminal.dirty();
    client.joinRoom(roomName(), { createIfNotExists: true }, { maxPlayers: net.max, isVisible: !wantCode, emptyRoomLiveTime: 5000 });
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
    for (const b of G.bodies) if (b.netHeld) { b.netHeld = false; b.netTarget = null; b.sleeping = false; }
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
    if (err === GAME_FULL && !wantCode && pubIndex < PUBLIC_ROOMS) { pubIndex++; enterRoom(); return; }
    net.error = err === GAME_FULL ? 'THAT ROOM IS FULL' : err === MAX_CCU ? 'SERVER FULL, TRY LATER' : String(msg || err).toUpperCase().slice(0, 40);
    net.status = 'ONLINE';
    terminal.dirty();
    if (wantCode) setTimeout(() => joinRoom(null), 1500);   // back to the public room
  };

  function onJoined() {
    net.joined = true;
    net.status = 'ONLINE';
    net.error = '';
    net.room = wantCode ? wantCode : `PUBLIC ${pubIndex}`;
    net.code = wantCode;
    net.myNr = client.myActor().actorNr;
    const others = client.myRoomActorsArray().filter((a) => a.actorNr !== net.myNr);
    for (const a of others) remotes.add(a.actorNr);
    net.players = others.length + 1;
    // others are here: take their dummies (who is torn where) from the master client
    if (others.length) send(EV.STATE_REQ, 1, { targetActors: [client.myRoomMasterActorNr()] });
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
    for (const b of G.bodies) if (b.netOwner === a.actorNr && b.netHeld) { b.netHeld = false; b.netTarget = null; b.sleeping = false; }
    net.players = client.myRoomActorCount();
    terminal.dirty();
  };
  client.onEvent = (code, data, from) => {
    try { onEvent(code, data, from); } catch (e) { console.warn('net event failed', code, e); }
  };

  // ---------- Dummies ----------
  const findBody = (d, part) => G.bodies.find((b) => b.ape?.id === d && b.pieces?.some((p) => p.name === part));
  const heldHere = (b) => G.hands.some((h) => h.held === b);
  function applyRip(d, a, bName, quiet) {
    const b = findBody(d, a);
    if (!b) return false;
    const pA = b.pieces.find((p) => p.name === a), pB = b.pieces.find((p) => p.name === bName);
    if (!pA || !pB) return false;
    return G.ripApe(b, null, null, pA, pB, { remote: true, quiet });
  }
  // v: the body's root pose (7); links: its ragdoll's link poses (7 each, see ragNetPose), if sent
  function placeBody(b, v, sleep, links = null) {
    b.pinned = false;
    b.obj.position.set(v[0], v[1], v[2]);
    b.obj.quaternion.set(v[3], v[4], v[5], v[6]).normalize();
    b.obj.updateMatrixWorld();
    if (b.rag) G.ragNetApply(b, links, 1);
    if (sleep) { b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); b.sleeping = true; }
  }
  // a body message: [dummy, part, root pose (7), done, ...ragdoll link poses]
  const linksOf = (e) => (e.length > 10 ? e.slice(10) : null);
  const ragPose = (b) => (b.rag ? G.ragNetPose(b) : []);
  NET.onRip = (d, a, b) => { ripLog.push([d, a, b]); send(EV.RIP, [d, a, b]); };
  // the maps and the baboon game
  net.max = MAX_PLAYERS[net.map] ?? 8;
  NET.setMap = (m) => {
    if (m === net.map) return;
    net.map = m;
    net.max = MAX_PLAYERS[m] ?? 8;
    ripLog = [];
    owned.clear();
    joinRoom(wantCode);   // the same code (or the public rooms) on the other map
  };
  NET.sendGame = (data, targets) => send(EV.GAME, data, targets ? { targetActors: targets } : undefined);
  NET.roster = () => (net.joined && client ? { me: net.myNr, master: client.myRoomMasterActorNr(), players: client.myRoomActorsArray().map((a) => a.actorNr) } : null);
  NET.remote = (nr) => remotes.players.get(nr) ?? null;
  NET.setRemoteLook = (nr, look) => remotes.setLook(nr, look);
  NET.onReset = (seed) => { ripLog = []; owned.clear(); send(EV.RESET, seed); };

  function onEvent(code, data, from) {
    if (code === EV.POSE) {
      remotes.push(from, data);
      if (data.b) for (const e of data.b) bodyUpdate(from, e);
    } else if (code === EV.RIP) {
      if (applyRip(data[0], data[1], data[2], false)) ripLog.push(data);
    } else if (code === EV.RESET) {
      NET.lookSeed = data;
      ripLog = [];
      owned.clear();
      G.resetDummies();
    } else if (code === EV.STATE_REQ) {
      const poses = G.bodies.filter((b) => b.ape && !b.pinned && !b.netHeld).map((b) => [b.ape.id, b.pieces[0].name, ...pose7(b.obj.matrixWorld), 0, ...ragPose(b)]);
      send(EV.STATE, { seed: NET.lookSeed, rips: ripLog, poses }, { targetActors: [from] });
    } else if (code === EV.STATE) {
      NET.lookSeed = data.seed;
      G.resetDummies();
      owned.clear();
      ripLog = [];
      for (const r of data.rips || []) if (applyRip(r[0], r[1], r[2], true)) ripLog.push(r);
      for (const e of data.poses || []) { const b = findBody(e[0], e[1]); if (b) placeBody(b, e.slice(2), true, linksOf(e)); }
    } else if (code === EV.RTC) {
      voice.signal(from, data);
    } else if (code === EV.GAME) {
      NET.onGame?.(data, from);
    }
  }
  // another player holds or threw this body: follow their updates (the game skips its physics meanwhile)
  function bodyUpdate(from, e) {
    const [d, part] = e;
    const b = findBody(d, part);
    if (!b || heldHere(b)) return;
    owned.delete(b);
    if (e[9]) { b.netHeld = false; b.netTarget = null; placeBody(b, e.slice(2), true, linksOf(e)); return; }
    b.pinned = false;
    b.netHeld = true;
    b.netOwner = from;
    b.netTarget = { p: new THREE.Vector3(e[2], e[3], e[4]), q: new THREE.Quaternion(e[5], e[6], e[7], e[8]).normalize(), t: now, links: linksOf(e) };
  }
  function stepNetBodies(dt) {
    const k = 1 - Math.exp(-dt * 18);
    for (const b of G.bodies) {
      if (!b.netHeld) continue;
      const t = b.netTarget;
      if (!t || now - t.t > BODY_TIMEOUT) { b.netHeld = false; b.netTarget = null; b.sleeping = false; b.vel.set(0, 0, 0); b.ang.set(0, 0, 0); continue; }
      b.obj.position.lerp(t.p, k);
      b.obj.quaternion.slerp(t.q, k);
      b.obj.updateMatrixWorld();
      if (b.rag) G.ragNetApply(b, t.links, k);   // its arms and head swing the way the sender's do
    }
  }
  // bodies this client moves: held by a hand here, or thrown from here and still flying
  function ownedBodies() {
    for (const h of G.hands) {
      const b = h.held;
      if (b?.ape && (b.primary === h || b.secondary === h)) { owned.set(b, now); b.netHeld = false; b.netTarget = null; }
    }
    const out = [];
    for (const [b, t] of owned) {
      if (!G.bodies.includes(b)) { owned.delete(b); continue; }
      const holding = heldHere(b);
      const done = !holding && (b.sleeping || now - t > THROW_FOLLOW);
      out.push([b.ape.id, b.pieces[0].name, ...pose7(b.obj.matrixWorld), done ? 1 : 0, ...ragPose(b)]);
      if (done) owned.delete(b);
    }
    return out;
  }

  // ---------- Your ape, sent ~10-15 times a second ----------
  function myPose() {
    G.apeHead.updateMatrixWorld();   // your ape's head: on the headset in VR
    const headM = G.playerForm ? G.camera.matrixWorld : G.apeHead.matrixWorld;   // the baboon: its eyes are your eyes
    const msg = { h: pose7(headM), c: [0, 0, 0, 0, 0, 0], j: r3(voice.muted ? 0 : G.voice.level), w: [0, 0, 0, 0, 0, 0], wq: [0, 0, 0, 1, 0, 0, 0, 1] };
    for (const h of G.hands) {   // hands (world): the baboon game poses a baboon from them (wrists too) and catches apes by them
      const o = (h.source ? h.handedness === 'left' : h.i === 0) ? 0 : 3;
      h.grip.getWorldPosition(_p);
      msg.w[o] = r3(_p.x); msg.w[o + 1] = r3(_p.y); msg.w[o + 2] = r3(_p.z);
      h.grip.getWorldQuaternion(_q);
      const oq = o / 3 * 4;
      msg.wq[oq] = r3(_q.x); msg.wq[oq + 1] = r3(_q.y); msg.wq[oq + 2] = r3(_q.z); msg.wq[oq + 3] = r3(_q.w);
    }
    if (G.flashlight?.on) { msg.f = 1; G.flashDir(_s); msg.fd = [r3(_s.x), r3(_s.y), r3(_s.z)]; }
    for (const h of G.hands) {   // which side: as updateApe picks it
      const c = h.apeHand.curl, o = (h.source ? h.handedness === 'left' : h.i === 0) ? 0 : 3;
      msg.c[o] = r3(c.index); msg.c[o + 1] = r3(c.big); msg.c[o + 2] = r3(c.thumb);
    }
    // your ape's body and arm bones as the game posed them this frame (local matrices, 3x4)
    const PA = G.playerApe;
    if (PA) {
      const byName = { chest: PA.chest, belly: PA.belly };
      for (const S of ['L', 'R']) Object.assign(byName, { [`upperarm_${S}`]: PA.sides[S].upper.bone, [`forearm_${S}`]: PA.sides[S].fore.bone, [`hand_${S}`]: PA.sides[S].hand, [`ftwist_${S}`]: PA.sides[S].twist });
      msg.k = BONES.map((n) => {
        const b = byName[n];
        if (!b) return 0;
        if (b.matrixAutoUpdate) b.updateMatrix();
        const e = b.matrix.elements, r4 = (v) => Math.round(v * 1e4) / 1e4;
        return [r4(e[0]), r4(e[1]), r4(e[2]), r4(e[4]), r4(e[5]), r4(e[6]), r4(e[8]), r4(e[9]), r4(e[10]), r4(e[12]), r4(e[13]), r4(e[14])];
      });
    }
    return msg;
  }

  NET.step = (dt) => {
    now += dt;
    stepNetBodies(dt);
    remotes.step(dt);
    voice.step(dt);
    terminal.step(dt);
    if (!net.joined) return;
    sendTimer += dt;
    // Photon counts a message once per receiver and the free plan allows about 500 a second per room,
    // so the more apes, the fewer updates each sends (20 apes: 4 a second; the apes are interpolated)
    const n = net.players, interval = n <= 4 ? 1 / 15 : n <= 6 ? 1 / 10 : n <= 8 ? 1 / 8 : n <= 12 ? 1 / 6 : 1 / 4;
    if (sendTimer < interval || net.players < 2) return;
    sendTimer = 0;
    const bodies = ownedBodies();
    if (G.renderer.xr.isPresenting || window.__netSendAlways) {
      const msg = myPose();
      if (bodies.length) msg.b = bodies;
      send(EV.POSE, msg);
    } else if (bodies.length) send(EV.POSE, { b: bodies });
  };

  window.addEventListener('pagehide', () => { try { client.disconnect(); } catch { /* ignore */ } });
  connect();
  window.__net = { G, net, client, remotes, voice, terminal, get ripLog() { return ripLog; } };   // for tests and the console
  return net;
}
