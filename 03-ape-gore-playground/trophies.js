// The skulls you have earned, kept on this headset like your coins (wallet.js): how many of each monster. They stand on
// your own shelf in the lobby (lobby/trophies.js); nobody else sees them. You get one when you kill a player's monster
// (the Arena, the playground), when you are still whole at the end of a round against one, and alone when you stay out
// there with it for a minute and a half in one life and make it back to the safe zone (baboon/game.js).
import { MONSTERS } from './baboon/monsters.js';

const KEY = 'ape-trophies';
export function createTrophies() {
  const counts = MONSTERS.map(() => 0), listeners = [];
  try { const s = JSON.parse(localStorage.getItem(KEY) ?? 'null'); MONSTERS.forEach((m, i) => { if (Number.isFinite(s?.[m.id])) counts[i] = Math.max(0, Math.floor(s[m.id])); }); } catch { /* a broken save: start again */ }
  return {
    counts,
    earn(nr, say) {
      if (!MONSTERS[nr]) nr = 0;
      counts[nr]++;
      try { localStorage.setItem(KEY, JSON.stringify(Object.fromEntries(MONSTERS.map((m, i) => [m.id, counts[i]])))); } catch { /* not kept */ }
      say?.(`YOU GOT ${MONSTERS[nr].name}'S SKULL`, 'IT IS ON YOUR SHELF IN THE LOBBY', 4, '#ffd070');
      for (const f of listeners) f();
    },
    onChange(f) { listeners.push(f); },
  };
}
