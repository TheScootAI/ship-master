import { describe, expect, it } from 'vitest';
import { SHARED, SQUAD } from '../src/game/config';
import { FLEETS, Game } from '../src/game/game';
import { MAKES } from '../src/game/pelican';
import { Ace } from './ace';
import { Clerk } from './clerk';
import { endless } from './endless';
import { Packer } from './packer';
import { Tongs } from './tongs';
import { STRATAGEMS, byId, decode, type Arrow } from '../src/game/stratagems';
import { send } from './drive';

const ALL: Arrow[] = ['up', 'down', 'left', 'right'];
const A: Record<string, Arrow> = { '↑': 'up', '↓': 'down', '←': 'left', '→': 'right' };
// Copied from the plan's table, not from the data file.
const PLAN: [string, string, string, number][] = [
  ['Orbital Precision Strike', 'red', '→→↑', 80],
  ['Orbital Airburst Strike', 'red', '→→→', 90],
  ['Orbital Gatling Barrage', 'red', '→↓←↑↑', 70],
  ['Orbital Railcannon Strike', 'red', '→↑↓↓→', 180],
  ['Orbital Laser', 'red', '→↓↑→↓', 300],
  ['Orbital 120mm HE Barrage', 'red', '→→↓←→↓', 180], // these two are not in the plan: from the Helldivers Wiki
  ['Orbital Napalm Barrage', 'red', '→→↓←→↑', 240],
  ['Orbital 380mm HE Barrage', 'red', '→↓↑↑←↓↓', 240],
  ['Orbital Gas Strike', 'red', '→→↓→', 75], // not in the plan: from the Helldivers Wiki
  ['Orbital EMS Strike', 'red', '→→←↓', 75], // not in the plan: from the Helldivers Wiki
  ['Orbital Confetti', 'red', '→↓↓↑↑↓↓↑↑', 80], // the same
  ['Orbital Smoke Strike', 'red', '→→↓↑', 75],
  ['Eagle Fly-By', 'red', '↑↓↓↑↑↓↓↑', 15],
  ['Eagle Strafing Run', 'red', '↑→→', 15], // not in the plan: from the Helldivers Wiki
  ['Eagle Airstrike', 'red', '↑→↓→', 15], // not in the plan: the first Eagle, added later
  ['Eagle Cluster Bomb', 'red', '↑→↓↓→', 15], // these three are not in the plan: from the Helldivers Wiki
  ['Eagle Smoke Strike', 'red', '↑→↑↓', 15],
  ['Eagle Gas Airstrike', 'red', '↑→←→', 15],
  ['Eagle 110mm Rocket Pods', 'red', '↑→↑←', 15],
  ['Eagle 500kg Bomb', 'red', '↑→↓↓↓', 15], // not in the plan: from the Helldivers Wiki
  ['Resupply', 'blue', '↓↓↑→', 180],
  ['Eagle Rearm', 'blue', '↑↑←↑→', 150], // not in the plan: from the Helldivers Wiki
  ['NUX-223 Hellbomb', 'blue', '↓↑←↓↑→↓↑', 30], // from the Helldivers Wiki
  ['Reinforce', 'blue', '↑↓→←↑', 0],
  ['EAT-17 Expendable Anti-Tank', 'blue', '↓↓←↑→', 70],
  ['MG-43 Machine Gun', 'blue', '↓←↓↑→', 480],
  ['M-105 Stalwart', 'blue', '↓←↓↑↑←', 480], // not in the plan: from the Helldivers Wiki, like the next one
  ['MG-206 Heavy Machine Gun', 'blue', '↓←↑↓↓', 480],
  ['B-1 Supply Pack', 'blue', '↓←↓↑↑↓', 480],
  ['B-100 Portable Hellbomb', 'blue', '↓→↑↑↑', 300],
  ['AX/AR-23 Guard Dog', 'blue', '↓↑←↑→↓', 480], // not in the plan: from the Helldivers Wiki, like the next four
  ['AX/LAS-5 Rover', 'blue', '↓↑←↑→→', 480],
  ['AX/FLAM-75 Hot Dog', 'blue', '↓↑←↑←←', 480],
  ['AX/ARC-3 K-9', 'blue', '↓↑←↑→←', 480],
  ['AX/TX-13 Dog Breath', 'blue', '↓↑←↑→↑', 480],
  ['GL-28 Belt-Fed Grenade Launcher', 'blue', '↓←↑←↑↑', 480], // the same
  ['B/FLAM-80 Cremator', 'blue', '↓↓→↓↑↑', 480],
  ['CQC-20 Breaching Hammer', 'blue', '↓←→←↑', 480], // the same
  ['SH-20 Ballistic Shield Backpack', 'blue', '↓←↓↓↑←', 240],
  ['SH-51 Directional Shield', 'blue', '↓↑←→↑↑', 300],
  ['M-1000 Maxigun', 'blue', '↓←→↓↑↑', 480], // the same
  ['FAF-14 Spear', 'blue', '↓↓↑↓↓', 480], // the same
  ['StA-X3 W.A.S.P. Launcher', 'blue', '↓↓↑↓→', 480], // the same
  ['CQC-1 One True Flag', 'blue', '↓←→→↑', 480], // the same
  ['LIFT-182 Warp Pack', 'blue', '↓←→↓←→', 480], // the same
  ['LIFT-860 Hover Pack', 'blue', '↓↑↑↓←→', 480], // the same
  ['EXO-45 Patriot Exosuit', 'blue', '←↓→↑←↓↓', 420], // these two are not in the plan: from the Helldivers Wiki
  ['M-102 Gunner FRV', 'blue', '←↓→↓→↓↑', 480],
  ['S-11 Speargun', 'blue', '↓→↓←↑→', 480], // the same
  ['TX-41 Sterilizer', 'blue', '↓←↑↓←', 480], // the same
  ['RL-77 Airburst Rocket Launcher', 'blue', '↓↑↑←→', 480], // Scott asked for it, from the same wiki
  ['EXO-49 Emancipator Exosuit', 'blue', '←↓→↑←↓↑', 420], // the same, and the next four
  ['EXO-51 Lumberer Exosuit', 'blue', '←↓→↑→←↑', 420],
  ['EXO-55 Breakthrough Exosuit', 'blue', '←↓→←→↓↑', 420],
  ['M-103 Supply FRV', 'blue', '←↓←←↓↑→', 480],
  ['M-104 Incinerator FRV', 'blue', '←↓→←↓↑↑', 480],
  ['TD-220 Bastion MK XVI', 'blue', '←↓→↓←↓↑↓↑', 780], // Scott asked for both tanks
  ['TD-110 Maelstrom', 'blue', '←↓→↓←↓↑←→', 780],
  ['LAS-98 Laser Cannon', 'blue', '↓←↓↑←', 480], // Scott asked for it, from the same wiki
  ['APW-1 Anti-Materiel Rifle', 'blue', '↓←→↑↓', 480], // Scott asked for both rifles
  ['AMW-20 Apex', 'blue', '↓←←↑↓←', 480],
  ['FX-12 Shield Generator Relay', 'blue', '↓↓←→←→', 90],
  ['A/MG-43 Machine Gun Sentry', 'blue', '↓↑→→↑', 90], // not in the plan: from the Helldivers Wiki
  ['LAS-99 Quasar Cannon', 'blue', '↓↓↑←→', 480], // from the Helldivers Wiki
  ['LIFT-850 Jump Pack', 'blue', '↓↑↑↓↑', 480],
  ['RS-422 Railgun', 'blue', '↓→↓↑←→', 480],
  ['GL-52 De-Escalator', 'blue', '↓→↑←→', 480],
  ['MLS-4X Commando', 'blue', '↓←↑↓→', 120],
  ['A/MLS-4X Rocket Sentry', 'blue', '↓↑→→←', 150], // from the Helldivers Wiki
  ['A/FLAM-40 Flame Sentry', 'blue', '↓↑→↓↑↑', 100], // from the Helldivers Wiki
  ['A/AC-8 Autocannon Sentry', 'blue', '↓↑→↑←↑', 150], // from the Helldivers Wiki
  ['A/LAS-98 Laser Sentry', 'blue', '↓↑→↓↑→', 150], // from the Helldivers Wiki
  ['A/M-12 Mortar Sentry', 'blue', '↓↑→→↓', 180], // the wiki again, both
  ['A/M-23 EMS Mortar Sentry', 'blue', '↓↑→↓→', 180],
  ['A/GM-17 Gas Mortar Sentry', 'blue', '↓↑→↓←', 180],
  ['A/ARC-3 Tesla Tower', 'blue', '↓↑→↑←→', 120], // the same
  ['MD-6 Anti-Personnel Minefield', 'blue', '↓←↑→', 120], // the same
  ['MD-I4 Incendiary Mines', 'blue', '↓←←↓', 120],
  ['MD-8 Gas Mines', 'blue', '↓←←→', 120],
  ['MD-17 Anti-Tank Mines', 'blue', '↓←↑↑', 120],
  ['E/MG-101 HMG Emplacement', 'blue', '↓↑←→→←', 180], // not in the plan: from the Helldivers Wiki, like the next two
  ['E/GL-21 Grenadier Battlement', 'blue', '↓→↓←→', 120],
  ['E/AT-12 Anti-Tank Emplacement', 'blue', '↓↑←→→→', 180],
];

/** How many calls it takes until everything was asked for, with only one of the exosuits, one of the FRVs and one of the tanks. Eagle Rearm comes on top, but not in every round. */
const ROUND = STRATAGEMS.length - 1 - FLEETS.flat().length + FLEETS.length;
/** And how many of those until the biggest of these groups has all had a turn. */
const LAPS = Math.max(...FLEETS.map((f) => f.length));

/** Plays until the wanted stratagem is the active request. */
function gameAsking(id: string): Game {
  const g = endless('standard', 7);
  for (let i = 0; i < ROUND * (LAPS + 1) && g.active.stratagemId !== id; i++) finish(g);
  expect(g.active.stratagemId).toBe(id);
  return g;
}
function finish(g: Game, pick = g.active.stratagemId) {
  byId.get(g.active.stratagemId)!.code.forEach((a) => g.arrow(a));
  g.lock(pick);
  if (g.pack) for (const bot = new Packer(g.pack); g.pack;) { bot.step(); g.advance(1 / 60); } // without a clock it is over when it is packed
  if (g.flyby) for (const ace = new Ace(g.flyby); g.flyby;) { ace.step(); g.advance(1 / 60); }
  if (g.confetti) for (const clerk = new Clerk(g.confetti); g.confetti;) { clerk.step(); g.advance(1 / 60); }
  if (g.core) for (const hand = new Tongs(g.core); g.core;) { hand.step(); g.advance(1 / 60); }
  while (g.away || g.errorLeft) { g.sew?.salute(); // the flag waits for that
    if (g.clone) { g.clone.grab(0); g.clone.turn(9); g.clone.forget(); } // a recruit has all day, so it waits for you
    g.advance(0.25);
  } // a strike or a pod has to finish and a crashed computer has to restart before the next call
}

describe('stratagem data', () => {
  it('has exactly the ones in the list above', () => expect(STRATAGEMS.length).toBe(PLAN.length));
  it('sits in the rack grouped by icon color: yellow, red, blue, green', () => expect(STRATAGEMS.map((s) => s.id)).toEqual([
    'reinforce', 'resupply', 'hellbomb', 'rearm',
    'confetti', 'gatling', 'airburst', 'barrage120', 'barrage380', 'napalm', 'laser', 'railcannon', 'precision', 'orbitalgas', 'ems', 'orbitalsmoke', 'flyby', 'strafing', 'airstrike', 'cluster', 'smoke', 'gas', 'rocketpods', 'bomb500',
    'machinegun', 'stalwart', 'heavygun', 'lasercannon', 'antimateriel', 'eat', 'apex', 'airburstlauncher', 'sterilizer', 'beltlauncher', 'cremator', 'breachinghammer', 'maxigun', 'trueflag', 'speargun', 'spear', 'wasp', 'quasar', 'jumppack', 'railgun', 'deescalator', 'commando', 'supplypack', 'ballistic', 'directional', 'portablehellbomb', 'guarddog', 'rover', 'hotdog', 'k9', 'dogbreath', 'warppack', 'hoverpack', 'mech', 'emancipator', 'lumberer', 'breakthrough', 'frv', 'supplyfrv', 'incinerator', 'bastion', 'maelstrom',
    'hmg', 'shield', 'sentry', 'rocketsentry', 'autocannonsentry', 'flamesentry', 'lasersentry', 'mortar', 'emsmortar', 'gasmortar', 'tesla', 'battlement', 'mines', 'incendiary', 'gasmines', 'tankmines', 'antitank',
  ]));
  it.each(PLAN)('%s matches the plan and decodes', (name, beam, code, cooldown) => {
    const s = decode([...code].map((c) => A[c]))!;
    expect(s).toMatchObject({ name, beam, cooldown });
    expect(s.fallTime).toBe(name === 'Orbital Confetti' ? 6 : beam === 'red' ? 3 : 4); // no hurry with a party
  });
  it('has no code that is the start of another', () => {
    for (const a of STRATAGEMS) for (const b of STRATAGEMS)
      if (a !== b) expect(b.code.join().startsWith(a.code.join())).toBe(false);
  });
});

describe('entering codes', () => {
  it.each(STRATAGEMS.map((s) => [s.name, s] as const))('%s: right code decodes, any wrong arrow clears', (_n, s) => {
    const g = gameAsking(s.id);
    s.code.forEach((right, at) => {
      for (const wrong of ALL.filter((a) => a !== right)) {
        s.code.slice(0, at).forEach((a) => g.arrow(a));
        g.arrow(wrong);
        expect(g.active.entered).toEqual([]);
        expect(g.active.decodedId).toBeNull();
      }
    });
    s.code.forEach((a) => g.arrow(a));
    expect(g.active.decodedId).toBe(s.id);
  });
  it('keeps the progress of a request you leave and come back to, if there is ever more than one', () => {
    SHARED.calls = 2;
    const g = new Game('standard', 3);
    SHARED.calls = 1;
    const [a, b] = g.requests;
    g.arrow(byId.get(a.stratagemId)!.code[0]);
    g.work(b.id);
    g.work(a.id);
    expect(g.active.entered.length).toBe(1);
  });
});

describe('locking a tile', () => {
  it('works without entering the code', () => {
    const g = new Game('recruit', 1);
    const asked = g.active.stratagemId;
    g.arrow(byId.get(asked)!.code[0]);
    g.lock(asked);
    expect(g.lastPick).toMatchObject({ askedId: asked, correct: true });
    expect(g.stats).toMatchObject({ calls: 1, correct: 1, streak: 1, typos: 0 });
    expect(g.active.entered).toEqual([]);
  });
  it('does not let a double tap answer the next call', () => {
    const g = new Game('recruit', 1);
    g.miniGames = false; // a strike would hold the second tap back by itself
    const asked = g.active.stratagemId;
    g.lock(asked);
    g.advance(0.2);
    g.lock(asked);
    expect(g.stats.calls).toBe(1);
    g.advance(0.25); g.advance(0.25);
    g.lock(asked);
    expect(g.stats.calls).toBe(2);
  });
  it('crashes the computer for two seconds after a wrong tile, and only then', () => {
    const g = new Game('standard', 1), { active: first } = g;
    const wrong = first.stratagemId === 'shield' ? 'reinforce' : 'shield';
    g.miniGames = false; // nothing to play in between
    g.lock(wrong);
    expect(g.drops).toHaveLength(0); // nothing goes down
    expect(g.active).toBe(first);
    const code = byId.get(g.active.stratagemId)!.code, right = g.active.stratagemId, on = g.activeId;
    for (let i = 0; i < 7; i++) g.advance(0.25); // 1.75 s
    g.arrow(code[0]); g.lock(right);
    expect(g.active.entered).toEqual([]);
    expect(g.stats).toMatchObject({ calls: 1, typos: 0 });
    expect(g.activeId).toBe(on);
    g.advance(0.25); g.advance(0.05);
    expect(g.errorLeft).toBe(0);
    g.lock(right);
    expect(g.stats).toMatchObject({ calls: 2, correct: 1 });
    expect(g.errorLeft).toBe(0);
  });
  it('a wrong strike opens no mini-game, whatever its color', () => {
    for (const { id } of STRATAGEMS) {
      const g = new Game('standard', 7); if (g.active.stratagemId === id) continue;
      const { active } = g; g.lock(id);
      expect(g.away, id).toBe(false); expect(g.drops).toHaveLength(0); expect(g.active).toBe(active); expect(g.errorLeft).toBeGreaterThan(1.9);
    }
  });
  it('accepts a wrong tile and records it', () => {
    const g = gameAsking('reinforce');
    const before = g.stats.correct;
    finish(g, 'airburst');
    expect(g.lastPick).toMatchObject({ askedId: 'reinforce', pickedId: 'airburst', correct: false });
    expect(g.stats).toMatchObject({ streak: 0, correct: before });
  });
});

describe('pods', () => {
  it('launches for supplies and lands after the fall time', () => {
    const g = gameAsking('reinforce');
    while (g.drops.length || g.away) g.advance(0.1); // from the calls before this one, and an extraction if it is time for that
    const { x, id } = g.active;
    finish(g);
    const drop = g.drops.find((d) => d.requestId === id)!;
    expect(drop).toMatchObject({ stratagemId: 'reinforce', beam: 'blue', x });
    expect(drop.landsAt - drop.launchedAt).toBe(byId.get('reinforce')!.fallTime);
    const events: string[] = [];
    g.onEvent = (e) => events.push(e);
    while (g.seconds < drop.landsAt - 0.15) g.advance(0.1); // it may have left up to a quarter of a second ago
    expect(events).not.toContain('landed');
    for (let t = 0; t < 0.5; t += 0.1) g.advance(0.1);
    expect(events).toContain('landed');
    expect(g.drops).toEqual([]);
  });
  it('sends a pod for supplies, and none for a strike', () => {
    const g = new Game('standard', 7);
    const before = g.drops.length;
    g.miniGames = false; // every pod has something to play first
    send(g, 'shield');
    expect(g.drops.at(-1)).toMatchObject({ stratagemId: 'shield', beam: 'blue' });
    expect(g.drops.length).toBe(before + 1);
    const strike = new Game('standard', 7);
    strike.miniGames = false;
    send(strike, 'precision');
    expect(strike.stats.calls).toBe(1);
    expect(strike.drops).toEqual([]);
  });
  it('asks for one exosuit, one FRV, one tank and one Guard Dog in every round of calls, and for all of them in time', () => {
    for (let seed = 0; seed < 8; seed++) {
      const g = endless('recruit', seed), asked: string[] = [];
      g.miniGames = false;
      let rearms = 0;
      while (asked.length < ROUND * LAPS) { if (g.active.stratagemId === 'rearm') rearms++; else asked.push(g.active.stratagemId); finish(g); }
      for (let r = 0; r < LAPS; r++) for (const fleet of FLEETS) expect(asked.slice(r * ROUND, (r + 1) * ROUND).filter((id) => fleet.includes(id))).toHaveLength(1);
      expect(new Set([...asked, 'rearm'])).toEqual(new Set(STRATAGEMS.map((s) => s.id)));
      expect(rearms).toBeGreaterThan(0); expect(rearms).toBeLessThanOrEqual(LAPS);
    }
  });
  it('a tank is always called by Almo or Ballgame68, who love to team up in one', () => {
    const who = new Set<string>();
    for (let seed = 0; seed < 8; seed++) {
      const g = endless('recruit', seed);
      g.miniGames = false;
      for (let i = 0; i < ROUND * 2; i++) { if (['bastion', 'maelstrom'].includes(g.active.stratagemId)) who.add(g.active.diver); finish(g); }
    }
    expect([...who].sort()).toEqual(['Almo', 'Ballgame68']);
    const g = endless('recruit', 3, ['Axeboy', 'Fibi', 'UncleBob', 'Almo']); // nobody for the gun, so it waits, as long as there is anything else to ask for
    g.miniGames = false;
    for (let i = 0; i < ROUND - 2; i++) { /* no FRV either, without Ballgame68 */ expect(['bastion', 'maelstrom']).not.toContain(g.active.stratagemId); finish(g); }
  });
  it('gives every supply a pod, and no strike, nothing a Pelican carries and nothing for the Eagle', () => {
    for (const s of STRATAGEMS.filter((q) => q.id !== 'rearm')) expect(!!s.pod).toBe(s.beam === 'blue' && !(s.minigame in MAKES));
  });
});

describe('sessions', () => {
  it.each(['recruit', 'standard', 'veteran'] as const)('%s shows one call at a time', (d) => {
    for (let seed = 0; seed < 50; seed++) {
      const g = endless(d, seed);
      g.miniGames = false;
      for (let i = 0; i < 60; i++) {
        expect(g.requests).toHaveLength(1);
        finish(g);
      }
    }
  });
  it('deals every one of a round before any repeats: all of them, with one exosuit, one FRV and one tank', () => {
    const g = endless('standard', 99);
    const seen = new Set<string>();
    for (let i = 0; i < ROUND; i++) { seen.add(g.active.stratagemId); finish(g); }
    expect(seen.size).toBe(ROUND);
    expect([...seen].filter((id) => FLEETS.flat().includes(id))).toHaveLength(FLEETS.length);
  });
  it('replays the same from the same seed', () => {
    const play = () => {
      const g = endless('veteran', 42);
      for (let i = 0; i < 30; i++) { g.advance(0.1); finish(g); }
      return JSON.stringify([g.requests, g.stats, g.seconds]);
    };
    expect(play()).toBe(play());
  });
});

describe('a page that starts over', () => {
  it('goes on with the shift: same tally, same diver waiting', () => {
    const g = new Game('veteran', 11);
    g.miniGames = false; g.mission.progress = -1; // not home before the end of this
    for (let i = 0; i < 4; i++) { g.advance(0.25); g.advance(0.25); g.lock(g.active.stratagemId); for (let t = 0; t < 12; t++) g.advance(0.25); }
    const kept = JSON.parse(JSON.stringify(g.keep())), back = Game.resume(kept, 999);
    expect(back.difficulty).toBe('veteran');
    expect(back.stats).toEqual(g.stats);
    expect(back.stats.calls).toBe(4);
    expect([back.active.diver, back.active.stratagemId]).toEqual([g.active.diver, g.active.stratagemId]);
    g.arrow('up'); g.lock(g.active.stratagemId); // what happens later does not reach into what was kept
    expect(kept.stats.calls).toBe(4);
    back.lock(back.active.stratagemId);
    expect(back.stats.correct).toBe(5);
  });

  it('gives the call to someone in the squad when the diver was kept under a name that has changed', () => {
    const kept = new Game('standard', 3).keep();
    const back = Game.resume({ ...kept, call: { ...kept.call, diver: 'Firo-Agent' } }, 4);
    expect(SQUAD).toContain(back.active.diver);
    expect(back.active.stratagemId).toBe(kept.call.stratagemId);
  });
});
