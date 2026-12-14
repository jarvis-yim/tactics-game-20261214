// Bannerfall Tactics — static game data: terrain, unit classes, abilities,
// and the seven-battle campaign. Pure data, no logic, so the engine and the
// renderer can both read it and the headless simulator can import it too.

export const GRID_W = 10;
export const GRID_H = 8;

// Terrain kinds. `cost` is movement points to enter; Infinity = impassable.
// `def` is flat damage reduction for a unit standing there (cover).
// `acc` shifts the attacker's hit chance when shooting INTO the tile.
// `height` grants a damage bonus when attacking from higher ground.
export const TERRAIN = {
  '.': { name: 'Plains', cost: 1, def: 0, acc: 0, height: 0, glyph: '' },
  'F': { name: 'Forest', cost: 2, def: 2, acc: -15, height: 0, glyph: '♣' },
  'H': { name: 'Hill', cost: 2, def: 1, acc: 0, height: 1, glyph: '▲' },
  'W': { name: 'Water', cost: Infinity, def: 0, acc: 0, height: 0, glyph: '≈' },
  '#': { name: 'Wall', cost: Infinity, def: 0, acc: 0, height: 2, glyph: '▦' },
  '+': { name: 'Shrine', cost: 1, def: 1, acc: 0, height: 0, glyph: '✚', heal: 4 },
  'R': { name: 'Road', cost: 1, def: 0, acc: 0, height: 0, glyph: '·' },
};

// Unit classes. range is [min, max] in Manhattan tiles. `ability` keys into
// ABILITIES below. `glyph` is drawn on the unit token; `hue` colours it.
export const CLASSES = {
  knight: {
    name: 'Knight', glyph: '♞', hue: '#e8b34b', hp: 34, atk: 9, def: 3,
    move: 4, range: [1, 1], hit: 90, ability: 'shieldwall',
    blurb: 'Armoured front line. Shield Wall guards nearby allies.',
  },
  archer: {
    name: 'Archer', glyph: '➶', hue: '#7ec850', hp: 22, atk: 8, def: 1,
    move: 4, range: [2, 4], hit: 85, ability: 'volley',
    blurb: 'Longbow sniper. Volley rains arrows on a 3x3 area.',
  },
  mage: {
    name: 'Mage', glyph: '✦', hue: '#b07fe8', hp: 20, atk: 10, def: 0,
    move: 3, range: [1, 3], hit: 85, ability: 'fireball',
    blurb: 'Glass cannon. Fireball blasts and burns a cluster.',
  },
  cleric: {
    name: 'Cleric', glyph: '✚', hue: '#f2e6c9', hp: 24, atk: 6, def: 1,
    move: 4, range: [1, 2], hit: 85, ability: 'mend',
    blurb: 'Battle healer. Mend restores an ally and cleanses poison.',
  },
  rogue: {
    name: 'Rogue', glyph: '☾', hue: '#5ec8d8', hp: 24, atk: 8, def: 1,
    move: 6, range: [1, 1], hit: 92, ability: 'shadowstep',
    blurb: 'Flanker. Shadowstep teleports behind a foe and stuns.',
  },
  // Enemy-only classes.
  goblin: {
    name: 'Goblin', glyph: 'g', hue: '#9db35c', hp: 16, atk: 6, def: 0,
    move: 5, range: [1, 1], hit: 80, ability: null,
    blurb: 'Fast and fragile.',
  },
  orc: {
    name: 'Orc Brute', glyph: 'o', hue: '#c96f4a', hp: 30, atk: 9, def: 2,
    move: 3, range: [1, 1], hit: 82, ability: null,
    blurb: 'Slow, tough, hits hard.',
  },
  cultist: {
    name: 'Cultist', glyph: 'c', hue: '#a04a6e', hp: 18, atk: 8, def: 0,
    move: 3, range: [1, 3], hit: 82, ability: 'hex',
    blurb: 'Hexes heroes with poison.',
  },
  skeleton: {
    name: 'Skeleton', glyph: 's', hue: '#cfd4d8', hp: 20, atk: 7, def: 1,
    move: 4, range: [1, 1], hit: 84, ability: null,
    blurb: 'Relentless undead infantry.',
  },
  wraith: {
    name: 'Wraith', glyph: 'w', hue: '#7a8fd0', hp: 22, atk: 9, def: 0,
    move: 5, range: [1, 2], hit: 86, ability: null,
    blurb: 'Drifts over the field, striking from two tiles away.',
  },
  warlord: {
    name: 'Warlord Vex', glyph: '♜', hue: '#e84a4a', hp: 68, atk: 11, def: 3,
    move: 4, range: [1, 1], hit: 88, ability: 'cleave',
    blurb: 'The banner-thief himself. Cleave hits everyone adjacent.',
  },
};

export const ABILITIES = {
  shieldwall: {
    name: 'Shield Wall', icon: '⛨', cooldown: 3, target: 'self',
    desc: 'Gain Shield 8; adjacent allies gain Shield 5.',
  },
  volley: {
    name: 'Volley', icon: '☂', cooldown: 3, target: 'tile', range: [2, 4], radius: 1,
    desc: 'Arrows fall on a 3x3 area for 60% damage.',
  },
  fireball: {
    name: 'Fireball', icon: '✺', cooldown: 3, target: 'tile', range: [1, 3], radius: 1,
    desc: 'Blast a 3x3 area for full damage and apply Burn.',
  },
  mend: {
    name: 'Mend', icon: '✚', cooldown: 2, target: 'ally', range: [0, 3],
    desc: 'Heal an ally for 14 and cleanse poison/burn.',
  },
  shadowstep: {
    name: 'Shadowstep', icon: '☾', cooldown: 3, target: 'enemy', range: [1, 4],
    desc: 'Teleport beside a foe, strike for 130% and Stun it.',
  },
  hex: {
    name: 'Hex', icon: '☠', cooldown: 3, target: 'enemy', range: [1, 3],
    desc: 'Poison a hero for 3 turns.',
  },
  cleave: {
    name: 'Cleave', icon: '⚔', cooldown: 2, target: 'self',
    desc: 'Strike every adjacent hero.',
  },
};

// The hero squad, in deployment order.
export const SQUAD = ['knight', 'archer', 'mage', 'cleric', 'rogue'];

// Campaign: seven battles. `map` rows are GRID_H strings of GRID_W chars.
// `heroes` / `enemies` are [classKey, x, y] deployment tiles.
// `scale` multiplies enemy HP/ATK so later battles bite harder.
export const BATTLES = [
  {
    name: 'Battle 1 · The Broken Ford',
    intro: 'Goblins hold the ford. Drive them off and raise the banner.',
    scale: 1.0,
    map: [
      '....WW....',
      '.FF.WW..F.',
      '.FF.WW....',
      '....RR.HH.',
      '..F.RR....',
      '....WW.FF.',
      '.HH.WW.FF.',
      '....WW....',
    ],
    heroes: [['knight', 1, 3], ['archer', 0, 2], ['mage', 0, 4], ['cleric', 1, 5], ['rogue', 2, 3]],
    enemies: [['goblin', 7, 2], ['goblin', 8, 3], ['goblin', 7, 5], ['goblin', 8, 5], ['orc', 8, 4]],
  },
  {
    name: 'Battle 2 · Whisperwood',
    intro: 'Cultists chant in the deep forest. Their hexes poison — cleanse fast.',
    scale: 1.05,
    map: [
      '.FF....FF.',
      '.FFF..FFF.',
      '..FF++FF..',
      '...F..F...',
      '.F..HH..F.',
      '.FF.HH.FF.',
      '..F....F..',
      '.FF....FF.',
    ],
    heroes: [['knight', 4, 6], ['archer', 3, 7], ['mage', 5, 7], ['cleric', 4, 7], ['rogue', 6, 6]],
    enemies: [['cultist', 2, 1], ['cultist', 7, 1], ['goblin', 4, 2], ['goblin', 5, 2], ['orc', 4, 1], ['goblin', 1, 3]],
  },
  {
    name: 'Battle 3 · The Sunken Chapel',
    intro: 'The dead do not rest here. Hold the shrine and break their line.',
    scale: 1.08,
    map: [
      '..##..##..',
      '..#....#..',
      '....++....',
      '.F......F.',
      '.F..HH..F.',
      '....HH....',
      '..W....W..',
      '..WW..WW..',
    ],
    heroes: [['knight', 4, 5], ['archer', 2, 6], ['mage', 7, 6], ['cleric', 5, 6], ['rogue', 3, 5]],
    enemies: [['skeleton', 3, 2], ['skeleton', 6, 2], ['skeleton', 4, 1], ['skeleton', 5, 1], ['cultist', 4, 0], ['wraith', 8, 3]],
  },
  {
    name: 'Battle 4 · Ember Ridge',
    intro: 'High ground wins wars. Take the hills before the brutes do.',
    scale: 1.1,
    map: [
      '....HH....',
      '..HHHHHH..',
      '.HHHFFHHH.',
      '..HH..HH..',
      '.F......F.',
      '....RR....',
      '.FF.RR.FF.',
      '....RR....',
    ],
    heroes: [['knight', 4, 6], ['archer', 3, 7], ['mage', 6, 7], ['cleric', 5, 6], ['rogue', 2, 6]],
    enemies: [['orc', 4, 2], ['orc', 5, 2], ['archer', 2, 1], ['goblin', 7, 1], ['goblin', 3, 3], ['goblin', 6, 3], ['cultist', 5, 0]],
  },
  {
    name: 'Battle 5 · The Drowned Gate',
    intro: 'One bridge, too many wraiths. Cross quickly or be picked apart.',
    scale: 1.14,
    map: [
      '...WWWW...',
      '.F.WWWW.F.',
      '...WWWW...',
      '...RRRR...',
      '...WWWW...',
      '.H.WWWW.H.',
      '...WWWW...',
      '...WWWW...',
    ],
    heroes: [['knight', 1, 3], ['archer', 0, 2], ['mage', 0, 4], ['cleric', 1, 5], ['rogue', 2, 3]],
    enemies: [['wraith', 7, 2], ['wraith', 7, 5], ['skeleton', 8, 3], ['skeleton', 8, 4], ['cultist', 9, 3], ['orc', 8, 2], ['goblin', 9, 5]],
  },
  {
    name: 'Battle 6 · Ashes of the Banner',
    intro: 'Vex burned the old standard here. His guard will not yield it.',
    scale: 1.14,
    map: [
      '.F..##..F.',
      '....##....',
      '..F....F..',
      '....++....',
      '.HH....HH.',
      '.HH.FF.HH.',
      '....FF....',
      '..F....F..',
    ],
    heroes: [['knight', 4, 6], ['archer', 3, 7], ['mage', 6, 7], ['cleric', 5, 7], ['rogue', 7, 6]],
    enemies: [['orc', 3, 2], ['orc', 6, 2], ['wraith', 2, 1], ['wraith', 7, 1], ['cultist', 4, 1], ['cultist', 5, 1], ['skeleton', 4, 3]],
  },
  {
    name: 'Final Battle · Warlord Vex',
    intro: 'Vex himself, banner in hand. End this.',
    scale: 1.16,
    map: [
      '....##....',
      '.F..##..F.',
      '....HH....',
      '..F.HH.F..',
      '..........',
      '.HH....HH.',
      '.HH.++.HH.',
      '....++....',
    ],
    heroes: [['knight', 4, 6], ['archer', 3, 7], ['mage', 6, 7], ['cleric', 5, 7], ['rogue', 7, 6]],
    enemies: [['warlord', 4, 2], ['cultist', 2, 1], ['cultist', 7, 1], ['wraith', 3, 3], ['wraith', 6, 3], ['orc', 4, 4], ['orc', 5, 4]],
  },
];

// Between-battle upgrade choices. `apply` mutates the persistent squad state.
export const UPGRADES = [
  {
    id: 'vigor', icon: '♥', name: 'Field Vigor',
    desc: 'Every hero +6 max HP and heals 12.',
    apply(squad) { for (const h of squad) { h.bonusHp += 6; h.hp = Math.min(h.maxHp + h.bonusHp, h.hp + 12); } },
  },
  {
    id: 'steel', icon: '⚔', name: 'Sharpened Steel',
    desc: 'Every hero +2 ATK.',
    apply(squad) { for (const h of squad) h.bonusAtk += 2; },
  },
  {
    id: 'boots', icon: '»', name: 'Swift Boots',
    desc: 'Every hero +1 movement.',
    apply(squad) { for (const h of squad) h.bonusMove += 1; },
  },
  {
    id: 'wards', icon: '⛨', name: 'Iron Wards',
    desc: 'Every hero +1 DEF.',
    apply(squad) { for (const h of squad) h.bonusDef += 1; },
  },
  {
    id: 'focus', icon: '◎', name: 'Battle Focus',
    desc: 'Every hero +6% hit chance; abilities recharge 1 turn faster.',
    apply(squad) { for (const h of squad) { h.bonusHit += 6; h.cdCut = Math.min(1, h.cdCut + 1); } },
  },
  {
    id: 'rest', icon: '✚', name: 'Full Rest',
    desc: 'Fully heal the whole squad.',
    apply(squad) { for (const h of squad) h.hp = h.maxHp + h.bonusHp; },
  },
];
