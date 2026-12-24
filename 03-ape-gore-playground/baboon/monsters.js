// The monsters you can be on Bonegrin's maps, and what makes each one move its own way (monster.js reads `body`).
// The store in the lobby (lobby/monsters.js) sells them; whoever the wheel picks plays as the one they have equipped
// (wallet.js). `nr` goes over the net with your pose, so never renumber them: add new ones at the end.
//   ai: what is different about the computer one (baboon/game.js AI, SENSE), voice: how deep it sounds
import * as THREE from 'three';

const V = (x, y, z) => new THREE.Vector3(x, y, z);

export const MONSTERS = [
  { nr: 0, id: 'bonegrin', name: 'BONEGRIN', price: 0, url: 'assets/baboon.glb', line: 'BIG, LOUD, SEES FAR', color: 0xd02020, voice: 1, ai: {}, body: { smooth: true, fine: { tiles: 26, deep: 0.5 } } },   // (skin.js: a finer mesh, creases in the skin)
  {
    nr: 1, id: 'gravetail', name: 'GRAVETAIL', price: 250, url: 'assets/gravetail.glb', line: 'HEARS ALL. TAIL KILLS', color: 0x4a9a8a, voice: 0.8,
    // one eye hangs on its chest: it sees less, and hears you much further off
    ai: { see: 8, chaseSee: 15, hear: 5, hearFast: 11, chaseSpeed: 4.1, walkSpeed: 1.5 },
    // Shady's second monster (assets/gravetail.glb, made with Tripo, rebuilt by tools/gravetail/): an ape's torso with a
    // skull for a face and a tail instead of legs. Standing still it rises up on its tail and sways, its claws hanging;
    // to move it drops to the ground and drags itself along hand over hand with the tail snaking behind.
    body: {
      scale: 1.9, eyes: V(0, 0.638, 0.21), waist: V(0, 0.36, -0.1), eyeHeight: 1.2, legs: false, rears: true,
      home: { L: V(0.31, 0, 0.17), R: V(-0.31, 0, 0.17) },
      hand: { len: 1, wide: 1, up: 0.085 }, head: 0.62, look: { rough: 1, metal: 0, normal: 1.2, env: 0.8 },
      lean: { idle: 0.02, walk: 0.5, run: 0.6, attack: 0.35, feast: 0.85, roar: 0.1 },
      sink: { idle: 0, walk: 0.27, run: 0.3, attack: 0.08, feast: 0.36, roar: 0, jump: 0.2 }, sinkMax: 0.36,   // m: how far its body drops
      gallop: {
        stride: 1.75, fMin: 1.4, fMax: 2.7, reach: 0.12,
        L: { land: 0, air: 0.52, lift: 0.34 }, R: { land: 0.5, air: 0.52, lift: 0.34 },
        bob: [[0, -0.03], [0.14, 0.05], [0.36, 0.0], [0.5, -0.03], [0.64, 0.05], [0.86, 0.0]],
        pitch: [[0, 0.06], [0.2, -0.05], [0.5, 0.06], [0.7, -0.05]],
        arch: [[0, 0.05], [0.25, -0.08], [0.5, 0.05], [0.75, -0.08]],
        roll: [[0, -0.05], [0.25, 0.2], [0.5, 0.05], [0.75, -0.2]],   // rolls over the hand that pulls, and turns into it
        yaw: [[0, -0.22], [0.25, 0], [0.5, 0.22], [0.75, 0]],
      },
      tail: { bones: 10, thick: [0.075, 0.02] },   // Tail1.. ; how thick it lies on the ground, m (root, tip)
      jaw: 0.5,
    },
  },
];
export const monsterOf = (nr) => MONSTERS[nr] ?? MONSTERS[0];
