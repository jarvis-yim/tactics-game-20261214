// Bannerfall Tactics — game engine. Pure logic, no DOM: the browser UI and
// the headless simulator both drive this. Every random draw comes from a
// seeded RNG so a battle is fully deterministic for a given seed.

import { GRID_W, GRID_H, TERRAIN, CLASSES, ABILITIES, SQUAD, BATTLES } from './data.js';

// --- Seeded RNG (mulberry32) -------------------------------------------------
export function makeRng(seed) {
  let a = (seed >>> 0) || 1;
  return function rng() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const key = (x, y) => x + ',' + y;
export const inGrid = (x, y) => x >= 0 && y >= 0 && x < GRID_W && y < GRID_H;
export const manhattan = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);

// --- Persistent squad (survives between battles) -----------------------------
export function newSquad() {
  return SQUAD.map((cls) => ({
    cls, maxHp: CLASSES[cls].hp, hp: CLASSES[cls].hp,
    bonusHp: 0, bonusAtk: 0, bonusDef: 0, bonusMove: 0, bonusHit: 0, cdCut: 0,
    kills: 0,
  }));
}

// --- Battle construction ------------------------------------------------------
let nextUnitId = 1;

function makeUnit(cls, side, x, y, scale, heroState) {
  const base = CLASSES[cls];
  const maxHp = Math.round((base.hp + (heroState ? heroState.bonusHp : 0)) * (side === 'enemy' ? scale : 1));
  return {
    id: nextUnitId++, cls, side, x, y,
    name: base.name, glyph: base.glyph, hue: base.hue,
    maxHp,
    hp: heroState ? Math.min(heroState.hp, maxHp) : maxHp,
    atk: Math.round((base.atk + (heroState ? heroState.bonusAtk : 0)) * (side === 'enemy' ? scale : 1)),
    def: base.def + (heroState ? heroState.bonusDef : 0),
    move: base.move + (heroState ? heroState.bonusMove : 0),
    range: base.range.slice(),
    hit: base.hit + (heroState ? heroState.bonusHit : 0),
    ability: base.ability, cd: 0, cdCut: heroState ? heroState.cdCut : 0,
    moved: false, acted: false, alive: true,
    poison: 0, burn: 0, stun: 0, shield: 0,
    heroIndex: heroState ? SQUAD.indexOf(cls) : -1,
  };
}

export function newBattle(battleIndex, squad, seed) {
  const def = BATTLES[battleIndex];
  const state = {
    battleIndex, name: def.name, intro: def.intro,
    map: def.map, turn: 1, phase: 'player', // player | enemy | won | lost
    units: [], log: [], score: 0, rng: makeRng(seed),
    seed, events: [],
  };
  for (const [cls, x, y] of def.heroes) {
    const heroState = squad[SQUAD.indexOf(cls)];
    state.units.push(makeUnit(cls, 'player', x, y, 1, heroState));
  }
  for (const [cls, x, y] of def.enemies) {
    state.units.push(makeUnit(cls, 'enemy', x, y, def.scale, null));
  }
  pushLog(state, def.name + ' — ' + def.intro);
  return state;
}

export function pushLog(state, text) {
  state.log.push(text);
  if (state.log.length > 60) state.log.shift();
}

export const terrainAt = (state, x, y) => TERRAIN[state.map[y][x]];
export const unitAt = (state, x, y) =>
  state.units.find((u) => u.alive && u.x === x && u.y === y) || null;
export const living = (state, side) => state.units.filter((u) => u.alive && u.side === side);

// --- Movement -----------------------------------------------------------------
// Dijkstra over terrain costs. Occupied tiles block passage and landing;
// allies may be passed through but not landed on (classic tactics rule).
export function reachable(state, unit) {
  const dist = new Map([[key(unit.x, unit.y), 0]]);
  const prev = new Map();
  const queue = [[0, unit.x, unit.y]];
  while (queue.length) {
    queue.sort((a, b) => a[0] - b[0]);
    const [d, x, y] = queue.shift();
    if (d > dist.get(key(x, y))) continue;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const nx = x + dx, ny = y + dy;
      if (!inGrid(nx, ny)) continue;
      const cost = terrainAt(state, nx, ny).cost;
      if (!isFinite(cost)) continue;
      const occ = unitAt(state, nx, ny);
      if (occ && occ.side !== unit.side) continue; // enemies block
      const nd = d + cost;
      if (nd > unit.move) continue;
      if (nd < (dist.get(key(nx, ny)) ?? Infinity)) {
        dist.set(key(nx, ny), nd);
        prev.set(key(nx, ny), key(x, y));
        queue.push([nd, nx, ny]);
      }
    }
  }
  // Landing tiles: reachable and unoccupied (or the unit's own tile).
  const land = new Map();
  for (const [k, d] of dist) {
    const [x, y] = k.split(',').map(Number);
    const occ = unitAt(state, x, y);
    if (!occ || occ === unit) land.set(k, d);
  }
  return { dist, prev, land };
}

export function pathTo(reach, x, y) {
  const path = [];
  let k = key(x, y);
  if (!reach.dist.has(k)) return path;
  while (k) {
    const [px, py] = k.split(',').map(Number);
    path.unshift({ x: px, y: py });
    k = reach.prev.get(k);
  }
  return path;
}

// Tiles a unit could attack from a given position (for threat display).
export function attackTilesFrom(unit, x, y) {
  const tiles = [];
  for (let ty = 0; ty < GRID_H; ty++) {
    for (let tx = 0; tx < GRID_W; tx++) {
      const d = Math.abs(tx - x) + Math.abs(ty - y);
      if (d >= unit.range[0] && d <= unit.range[1]) tiles.push(key(tx, ty));
    }
  }
  return tiles;
}

// Every tile any living enemy could hit next phase (move + attack reach).
export function threatTiles(state) {
  const threat = new Set();
  for (const e of living(state, 'enemy')) {
    if (e.stun > 0) continue;
    const reach = reachable(state, e);
    for (const k of reach.land.keys()) {
      const [x, y] = k.split(',').map(Number);
      for (const t of attackTilesFrom(e, x, y)) threat.add(t);
    }
  }
  return threat;
}

// --- Combat -------------------------------------------------------------------
export function flankBonus(state, attacker, defender) {
  // +2 damage if another ally of the attacker stands beside the defender.
  const supported = state.units.some((u) =>
    u.alive && u !== attacker && u.side === attacker.side && manhattan(u, defender) === 1);
  return supported ? 2 : 0;
}

export function heightBonus(state, attacker, defender) {
  const ha = terrainAt(state, attacker.x, attacker.y).height;
  const hd = terrainAt(state, defender.x, defender.y).height;
  return ha > hd ? 2 : 0;
}

export function hitChance(state, attacker, defender) {
  const cover = terrainAt(state, defender.x, defender.y).acc;
  const height = heightBonus(state, attacker, defender) ? 10 : 0;
  return Math.max(30, Math.min(100, attacker.hit + cover + height));
}

export function previewDamage(state, attacker, defender, mult = 1) {
  const cover = terrainAt(state, defender.x, defender.y).def;
  const raw = attacker.atk * mult + flankBonus(state, attacker, defender)
    + heightBonus(state, attacker, defender) - defender.def - cover;
  return Math.max(1, Math.round(raw));
}

function applyDamage(state, target, amount, source) {
  let remaining = amount;
  if (target.shield > 0) {
    const absorbed = Math.min(target.shield, remaining);
    target.shield -= absorbed;
    remaining -= absorbed;
  }
  target.hp -= remaining;
  state.events.push({ type: 'damage', x: target.x, y: target.y, amount, absorbed: amount - remaining });
  if (target.hp <= 0 && target.alive) {
    target.hp = 0;
    target.alive = false;
    pushLog(state, target.name + ' falls!');
    state.events.push({ type: 'death', x: target.x, y: target.y, unit: target });
    if (target.side === 'enemy') state.score += 100;
    if (source && source.side === 'player') state.score += 25;
  }
  return remaining;
}

function strike(state, attacker, defender, mult = 1, opts = {}) {
  const chance = opts.alwaysHit ? 100 : hitChance(state, attacker, defender);
  const roll = state.rng() * 100;
  if (roll >= chance) {
    pushLog(state, attacker.name + ' misses ' + defender.name + '.');
    state.events.push({ type: 'miss', x: defender.x, y: defender.y });
    return { hit: false, damage: 0 };
  }
  const crit = state.rng() < 0.12;
  let dmg = previewDamage(state, attacker, defender, mult);
  if (crit) dmg = Math.round(dmg * 1.5);
  const dealt = applyDamage(state, defender, dmg, attacker);
  pushLog(state, attacker.name + ' hits ' + defender.name + ' for ' + dmg + (crit ? ' (CRIT!)' : '') + '.');
  if (crit) state.events.push({ type: 'crit', x: defender.x, y: defender.y });
  return { hit: true, damage: dealt, crit };
}

export function canAttack(state, unit, target) {
  if (!unit.alive || !target.alive || unit.side === target.side) return false;
  const d = manhattan(unit, target);
  return d >= unit.range[0] && d <= unit.range[1];
}

export function attack(state, unit, target) {
  if (unit.acted || !canAttack(state, unit, target)) return false;
  unit.acted = true;
  unit.moved = true;
  strike(state, unit, target);
  checkEnd(state);
  return true;
}

export function waitUnit(state, unit) {
  unit.moved = true;
  unit.acted = true;
}

export function moveUnit(state, unit, x, y) {
  if (unit.moved || unit.acted) return false;
  const reach = reachable(state, unit);
  if (!reach.land.has(key(x, y))) return false;
  unit.x = x; unit.y = y; unit.moved = true;
  state.events.push({ type: 'move', unit });
  const t = terrainAt(state, x, y);
  if (t.heal && unit.hp < unit.maxHp) {
    const healed = Math.min(t.heal, unit.maxHp - unit.hp);
    unit.hp += healed;
    pushLog(state, unit.name + ' rests at the shrine (+' + healed + ' HP).');
    state.events.push({ type: 'heal', x, y, amount: healed });
  }
  return true;
}

// --- Abilities ------------------------------------------------------------------
export function abilityReady(unit) {
  return unit.ability && unit.cd <= 0 && !unit.acted;
}

export function useAbility(state, unit, target) {
  // target: {x, y} tile or a unit, depending on the ability.
  if (!abilityReady(unit)) return false;
  const ab = ABILITIES[unit.ability];
  const done = () => {
    unit.acted = true; unit.moved = true;
    unit.cd = Math.max(1, ab.cooldown - unit.cdCut);
    checkEnd(state);
    return true;
  };
  switch (unit.ability) {
    case 'shieldwall': {
      unit.shield += 8;
      for (const ally of living(state, unit.side)) {
        if (ally !== unit && manhattan(ally, unit) === 1) ally.shield += 5;
      }
      pushLog(state, unit.name + ' raises a Shield Wall!');
      state.events.push({ type: 'shield', x: unit.x, y: unit.y });
      return done();
    }
    case 'volley':
    case 'fireball': {
      const d = Math.abs(target.x - unit.x) + Math.abs(target.y - unit.y);
      if (d < ab.range[0] || d > ab.range[1]) return false;
      const mult = unit.ability === 'volley' ? 0.6 : 1.0;
      pushLog(state, unit.name + ' unleashes ' + ab.name + '!');
      state.events.push({ type: 'blast', x: target.x, y: target.y, radius: ab.radius });
      for (const victim of state.units.filter((u) => u.alive
        && Math.abs(u.x - target.x) <= ab.radius && Math.abs(u.y - target.y) <= ab.radius)) {
        if (victim.side === unit.side) continue; // no friendly fire
        strike(state, unit, victim, mult);
        if (unit.ability === 'fireball' && victim.alive) victim.burn = Math.max(victim.burn, 2);
      }
      return done();
    }
    case 'mend': {
      if (!target || target.side !== unit.side || !target.alive) return false;
      if (manhattan(unit, target) > ab.range[1]) return false;
      const healed = Math.min(14, target.maxHp - target.hp);
      target.hp += healed;
      target.poison = 0; target.burn = 0;
      pushLog(state, unit.name + ' mends ' + target.name + ' (+' + healed + ' HP).');
      state.events.push({ type: 'heal', x: target.x, y: target.y, amount: healed });
      if (unit.side === 'player') state.score += 10;
      return done();
    }
    case 'shadowstep': {
      if (!target || target.side === unit.side || !target.alive) return false;
      if (manhattan(unit, target) > ab.range[1]) return false;
      // Land on a free tile beside the target, preferring flanking spots.
      const spots = [[1, 0], [-1, 0], [0, 1], [0, -1]]
        .map(([dx, dy]) => ({ x: target.x + dx, y: target.y + dy }))
        .filter((p) => inGrid(p.x, p.y) && isFinite(terrainAt(state, p.x, p.y).cost)
          && (!unitAt(state, p.x, p.y) || unitAt(state, p.x, p.y) === unit));
      if (!spots.length) return false;
      spots.sort((a, b) => flankBonus(state, { ...unit, x: b.x, y: b.y }, target)
        - flankBonus(state, { ...unit, x: a.x, y: a.y }, target));
      unit.x = spots[0].x; unit.y = spots[0].y;
      pushLog(state, unit.name + ' shadowsteps behind ' + target.name + '!');
      const res = strike(state, unit, target, 1.3);
      if (res.hit && target.alive) {
        target.stun = Math.max(target.stun, 1);
        pushLog(state, target.name + ' is stunned!');
      }
      return done();
    }
    case 'hex': {
      if (!target || target.side === unit.side || !target.alive) return false;
      if (manhattan(unit, target) > ab.range[1]) return false;
      target.poison = Math.max(target.poison, 3);
      pushLog(state, unit.name + ' hexes ' + target.name + ' (poisoned)!');
      state.events.push({ type: 'poison', x: target.x, y: target.y });
      return done();
    }
    case 'cleave': {
      const victims = living(state, unit.side === 'player' ? 'enemy' : 'player')
        .filter((u) => manhattan(u, unit) === 1);
      pushLog(state, unit.name + ' cleaves in a wide arc!');
      state.events.push({ type: 'blast', x: unit.x, y: unit.y, radius: 1 });
      for (const v of victims) strike(state, unit, v, 0.9);
      return done();
    }
    default:
      return false;
  }
}

// --- Turn flow --------------------------------------------------------------------
function tickStatuses(state, side) {
  for (const u of living(state, side)) {
    if (u.poison > 0) {
      u.poison--;
      pushLog(state, u.name + ' suffers poison.');
      applyDamage(state, u, 3, null);
    }
    if (u.alive && u.burn > 0) {
      u.burn--;
      pushLog(state, u.name + ' burns.');
      applyDamage(state, u, 4, null);
    }
  }
}

function refreshSide(state, side) {
  for (const u of living(state, side)) {
    u.moved = false; u.acted = false;
    if (u.cd > 0) u.cd--;
    if (u.stun > 0) {
      u.stun--;
      u.moved = true; u.acted = true;
      pushLog(state, u.name + ' is stunned and loses the turn.');
    }
  }
}

export function checkEnd(state) {
  if (state.phase === 'won' || state.phase === 'lost') return state.phase;
  if (living(state, 'enemy').length === 0) {
    state.phase = 'won';
    const survivors = living(state, 'player').length;
    state.score += 300 + survivors * 50 + Math.max(0, 12 - state.turn) * 20;
    pushLog(state, 'Victory! The banner rises again.');
  } else if (living(state, 'player').length === 0) {
    state.phase = 'lost';
    pushLog(state, 'The squad has fallen…');
  }
  return state.phase;
}

export function allActed(state, side) {
  return living(state, side).every((u) => u.acted);
}

export function endPlayerTurn(state) {
  if (state.phase !== 'player') return;
  state.phase = 'enemy';
  tickStatuses(state, 'enemy');
  checkEnd(state);
  if (state.phase === 'enemy') refreshSide(state, 'enemy');
}

export function endEnemyTurn(state) {
  if (state.phase !== 'enemy') return;
  state.turn++;
  state.phase = 'player';
  tickStatuses(state, 'player');
  checkEnd(state);
  if (state.phase === 'player') refreshSide(state, 'player');
}

// Sync hero HP back into the persistent squad after a battle.
export function harvestSquad(state, squad) {
  for (const u of state.units) {
    if (u.side !== 'player') continue;
    const hero = squad[u.heroIndex];
    hero.hp = u.alive ? Math.max(1, u.hp) : 1; // fallen heroes crawl back at 1 HP
    if (!u.alive) hero.hp = Math.max(1, Math.round(hero.maxHp * 0.25));
  }
}

// --- Enemy AI -----------------------------------------------------------------------
// One enemy activation: use a ready ability if it clearly helps, otherwise
// move to the best reachable tile and attack the most vulnerable target.
// Scoring favours kills, low-HP targets, cover, and not standing in a crowd.
export function aiActivate(state, unit) {
  if (!unit.alive || unit.acted) return;
  const foes = living(state, unit.side === 'player' ? 'enemy' : 'player');
  if (!foes.length) { waitUnit(state, unit); return; }

  // Ability first when it is obviously good.
  if (abilityReady(unit)) {
    if (unit.ability === 'hex') {
      const target = foes.filter((f) => f.poison === 0 && manhattan(unit, f) <= 3)
        .sort((a, b) => b.hp - a.hp)[0];
      if (target && useAbility(state, unit, target)) return;
    }
    if (unit.ability === 'cleave') {
      const adjacent = foes.filter((f) => manhattan(unit, f) === 1);
      if (adjacent.length >= 2 && useAbility(state, unit, null)) return;
    }
    if (unit.ability === 'volley' || unit.ability === 'fireball') {
      // Aim at the tile covering the most foes.
      let best = null, bestCount = 1;
      for (const f of foes) {
        const d = manhattan(unit, f);
        if (d < ABILITIES[unit.ability].range[0] || d > ABILITIES[unit.ability].range[1]) continue;
        const count = foes.filter((g) => Math.abs(g.x - f.x) <= 1 && Math.abs(g.y - f.y) <= 1).length;
        if (count > bestCount) { bestCount = count; best = f; }
      }
      if (best && useAbility(state, unit, { x: best.x, y: best.y })) return;
    }
    if (unit.ability === 'mend') {
      const hurt = living(state, unit.side).filter((a) => a.hp < a.maxHp * 0.55
        && manhattan(unit, a) <= 3).sort((a, b) => a.hp - b.hp)[0];
      if (hurt && useAbility(state, unit, hurt)) return;
    }
    if (unit.ability === 'shieldwall') {
      const near = foes.some((f) => manhattan(unit, f) <= 2);
      if (near && unit.shield === 0 && useAbility(state, unit, null)) return;
    }
    if (unit.ability === 'shadowstep') {
      const target = foes.filter((f) => manhattan(unit, f) <= 4)
        .sort((a, b) => a.hp - b.hp)[0];
      if (target && useAbility(state, unit, target)) return;
    }
  }

  // Evaluate every landing tile: best attack from there, plus positioning.
  const reach = reachable(state, unit);
  let bestPlan = null;
  for (const k of reach.land.keys()) {
    const [x, y] = k.split(',').map(Number);
    const ghost = { ...unit, x, y };
    let planScore = -Infinity, target = null;
    for (const foe of foes) {
      const d = manhattan(ghost, foe);
      if (d < unit.range[0] || d > unit.range[1]) continue;
      const dmg = previewDamage(state, ghost, foe);
      const kill = dmg >= foe.hp + foe.shield;
      let s = dmg * 3 + (kill ? 120 : 0) + (foe.maxHp - foe.hp) * 0.6;
      if (foe.cls === 'cleric' || foe.cls === 'mage') s += 8; // focus squishies
      if (s > planScore) { planScore = s; target = foe; }
    }
    if (!target) {
      // No attack from here: value closing distance and taking cover.
      const nearest = Math.min(...foes.map((f) => manhattan(ghost, f)));
      planScore = -nearest * 4 + terrainAt(state, x, y).def * 3;
      // Ranged units keep their distance instead of hugging foes.
      if (unit.range[1] >= 3 && nearest <= 1) planScore -= 25;
    } else {
      planScore += terrainAt(state, x, y).def * 2;
      // Prefer not to end surrounded.
      const crowd = foes.filter((f) => manhattan(ghost, f) === 1).length;
      planScore -= Math.max(0, crowd - 1) * 6;
    }
    planScore += state.rng() * 0.5; // deterministic tie-break jitter
    if (!bestPlan || planScore > bestPlan.score) {
      bestPlan = { x, y, target, score: planScore };
    }
  }
  if (!bestPlan) { waitUnit(state, unit); return; }
  if (bestPlan.x !== unit.x || bestPlan.y !== unit.y) {
    moveUnit(state, unit, bestPlan.x, bestPlan.y);
  }
  if (bestPlan.target && bestPlan.target.alive && canAttack(state, unit, bestPlan.target)) {
    attack(state, unit, bestPlan.target);
  } else {
    waitUnit(state, unit);
  }
}

// Run a whole enemy phase synchronously (simulator + UI fallback).
export function runEnemyPhase(state) {
  for (const e of living(state, 'enemy')) {
    if (state.phase !== 'enemy') break;
    aiActivate(state, e);
    checkEnd(state);
  }
  if (state.phase === 'enemy') endEnemyTurn(state);
}
