// Your coins and your monsters. You earn coins by playing on Bonegrin's maps (baboon/game.js PAY) and spend them on
// monsters in the lobby (lobby/monsters.js); they can't be bought. There are no accounts yet, so all of it is kept on
// this headset (localStorage), like your coat and your settings. When accounts exist (the Unity plan), this file is
// what a server takes over: nothing else touches the numbers.
import { MONSTERS } from './baboon/monsters.js';

// Shady, Dec 24: "make everything free for now". While this is true nothing has a price: every monster is yours to equip.
// To bring the prices back (baboon/monsters.js), set it to false; coins earned and monsters bought are kept meanwhile.
// ?prices=1 shows the game with prices.
const ALL_FREE = true;

const KEY = 'ape-wallet', START = 50;   // a little to begin with
export function createWallet() {
  const allFree = ALL_FREE && new URLSearchParams(location.search).get('prices') !== '1';
  let coins = START, owned = new Set(), equipped = MONSTERS[0].id;
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    if (s) {
      if (Number.isFinite(s.coins)) coins = Math.max(0, Math.floor(s.coins));
      owned = new Set((s.owned ?? []).filter((id) => MONSTERS.some((m) => m.id === id)));
      if (typeof s.equipped === 'string') equipped = s.equipped;
    }
  } catch { /* a broken save: start again */ }
  const free = (m) => allFree || m.price === 0, has = (m) => free(m) || owned.has(m.id);
  if (!MONSTERS.some((m) => m.id === equipped && has(m))) equipped = MONSTERS[0].id;
  const listeners = [];
  function changed() {
    try { localStorage.setItem(KEY, JSON.stringify({ coins, owned: [...owned], equipped })); } catch { /* not kept */ }
    for (const f of listeners) f();
  }
  return {
    allFree,
    get coins() { return coins; },
    get equipped() { return MONSTERS.find((m) => m.id === equipped); },
    owns: has,
    earn(n) { n = Math.max(0, Math.floor(n)); if (n) { coins += n; changed(); } return n; },
    buy(m) { if (has(m) || coins < m.price) return false; coins -= m.price; owned.add(m.id); changed(); return true; },
    equip(m) { if (!has(m)) return false; equipped = m.id; changed(); return true; },
    onChange(f) { listeners.push(f); },
  };
}
