// Voice chat: Photon Voice has no JavaScript SDK, so voice goes peer to peer over WebRTC, and the Photon
// room carries the call setup (offer, answer and network candidates as targeted events). Each other
// player's voice plays from their ape's head (positional audio, under the master volume). The player
// already in the room calls each newcomer. The mic is the one the game opens in VR (index.html
// startMic); until it is open, calls still connect and you hear others. No TURN relay: on a few strict
// networks (some company or mobile networks) two players may not hear each other.
import * as THREE from 'three';

const ICE = [{ urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'] }];

const RETRY = { times: 4, wait: 1500 };   // ms

export function createVoiceChat(G, remotes, send) {
  const supported = typeof RTCPeerConnection !== 'undefined';
  const peers = new Map();   // actorNr -> { pc, tr, queue, audio, el }
  const vc = { muted: false, supported, get linked() { return [...peers.values()].filter((p) => p.audio).length; } };

  function micTrack() { return G.voice.stream?.getAudioTracks()[0] ?? null; }
  function useMic(p) {
    const t = micTrack();
    if (t && p.tr && p.tr.sender.track !== t) p.tr.sender.replaceTrack(t).catch((e) => console.warn('voice: mic not sent', e));
  }

  function make(nr) {
    hangUp(nr);
    const pc = new RTCPeerConnection({ iceServers: ICE });
    const p = { pc, caller: false, tries: 0, tr: null, queue: [], audio: null, el: null };
    peers.set(nr, p);
    pc.onicecandidate = (e) => { if (e.candidate) send(nr, { t: 'ice', c: e.candidate.toJSON() }); };
    pc.ontrack = (e) => attach(nr, p, e.streams[0] ?? new MediaStream([e.track]));
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') p.tries = 0;
      if (pc.connectionState !== 'failed') return;
      console.warn('voice: no connection to', nr);
      // the line dropped (or never came up): the one who called calls again, a few times
      if (p.caller && p.tries < RETRY.times) setTimeout(() => { if (peers.get(nr) === p) call(nr, p.tries + 1); }, RETRY.wait);
    };
    return p;
  }
  function attach(nr, p, stream) {
    if (p.audio) return;
    // Chrome only feeds a remote WebRTC stream into Web Audio while a media element plays it (muted here)
    p.el = new Audio();
    p.el.srcObject = stream;
    p.el.muted = true;
    p.el.play().catch(() => {});
    p.audio = new THREE.PositionalAudio(G.listener);
    p.audio.setRefDistance(1.2);
    p.audio.setRolloffFactor(1.2);
    p.audio.setMediaStreamSource(stream);
    remotes.headOf(nr).add(p.audio);
  }
  async function flush(p) {
    for (const c of p.queue.splice(0)) await p.pc.addIceCandidate(c).catch(() => {});
  }

  async function call(nr, tries = 0) {
    if (!supported) return;
    try {
      const p = make(nr);
      p.caller = true; p.tries = tries;
      p.tr = p.pc.addTransceiver('audio', { direction: 'sendrecv' });
      useMic(p);
      const offer = await p.pc.createOffer();
      await p.pc.setLocalDescription(offer);
      send(nr, { t: 'offer', sdp: offer.sdp });
    } catch (e) { console.warn('voice: call failed', e); }
  }
  async function signal(nr, m) {
    if (!supported || !m) return;
    try {
      if (m.t === 'offer') {
        const p = make(nr);
        await p.pc.setRemoteDescription({ type: 'offer', sdp: m.sdp });
        p.tr = p.pc.getTransceivers()[0];
        if (p.tr) { p.tr.direction = 'sendrecv'; useMic(p); }
        const answer = await p.pc.createAnswer();
        await p.pc.setLocalDescription(answer);
        send(nr, { t: 'answer', sdp: answer.sdp });
        await flush(p);
      } else if (m.t === 'answer') {
        const p = peers.get(nr);
        if (!p) return;
        await p.pc.setRemoteDescription({ type: 'answer', sdp: m.sdp });
        await flush(p);
      } else if (m.t === 'ice') {
        const p = peers.get(nr);
        if (!p) return;
        if (p.pc.remoteDescription) await p.pc.addIceCandidate(m.c).catch(() => {});
        else p.queue.push(m.c);
      }
    } catch (e) { console.warn('voice: signal failed', m.t, e); }
  }
  function hangUp(nr) {
    const p = peers.get(nr);
    if (!p) return;
    try { p.pc.close(); } catch { /* ignore */ }
    if (p.audio) { try { p.audio.disconnect(); } catch { /* ignore */ } p.audio.removeFromParent(); }
    if (p.el) p.el.srcObject = null;
    peers.delete(nr);
  }
  function clear() { for (const nr of [...peers.keys()]) hangUp(nr); }
  function setMuted(m) {
    vc.muted = m;
    const t = micTrack();
    if (t) t.enabled = !m;
  }
  let micSeen = null;
  function step() {
    const t = micTrack();
    if (t && t !== micSeen) { micSeen = t; t.enabled = !vc.muted; for (const p of peers.values()) useMic(p); }   // the mic opened: send it on every call
  }
  return Object.assign(vc, { call, signal, hangUp, clear, setMuted, step });
}
