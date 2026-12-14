// Bannerfall Tactics — browser UI: canvas renderer, input, campaign flow.
// All rules live in engine.js; this file only presents and drives them.

import { GRID_W, GRID_H, TERRAIN, CLASSES, ABILITIES, SQUAD, BATTLES, UPGRADES } from './data.js';
import {
  newSquad, newBattle, reachable, pathTo, unitAt, living, terrainAt,
  moveUnit, attack, waitUnit, useAbility, abilityReady, canAttack,
  hitChance, previewDamage, flankBonus, heightBonus, threatTiles,
  endPlayerTurn, endEnemyTurn, aiActivate, checkEnd, allActed,
  harvestSquad, makeRng, key, manhattan,
} from './engine.js';
import { sfx, setMuted, isMuted } from './audio.js';

const TILE = 80;
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const $ = (id) => document.getElementById(id);

const params = new URLSearchParams(location.search);
const shotMode = params.get('shot');
let seed = parseInt(params.get('seed') || '', 10);
if (!Number.isFinite(seed)) seed = Math.floor(Math.random() * 900000) + 1000;
$('seed-input').value = seed;

// --- Campaign + battle state --------------------------------------------------
let campaign = null;   // { seed, squad, battleIndex, totalScore, kills, turns }
let battle = null;     // engine state
let selected = null;   // selected hero unit
let mode = 'move';     // move | attack | ability
let hover = null;      // {x, y}
let showThreat = false;
let busy = false;      // enemy phase animating
let paused = false;
let floaters = [];     // {x, y, text, color, born}
let flashes = [];      // {x, y, radius, born}
let logRendered = 0;

function startCampaign(newSeed) {
  seed = newSeed;
  campaign = {
    seed, squad: newSquad(), battleIndex: 0,
    totalScore: 0, kills: 0, turns: 0, battlesWon: 0,
  };
  startBattle(0);
}

function startBattle(index) {
  campaign.battleIndex = index;
  battle = newBattle(index, campaign.squad, seed * 31 + index * 1013 + 7);
  selected = living(battle, 'player').find((u) => !u.acted) || null;
  mode = 'move';
  busy = false;
  logRendered = 0;
  $('log').innerHTML = '';
  closeOverlays();
  showBanner(BATTLES[index].name, BATTLES[index].intro, 1900);
  sfx.turn();
  renderAll();
}

function closeOverlays() {
  for (const id of ['ov-title', 'ov-help', 'ov-upgrade', 'ov-results', 'ov-pause']) {
    $(id).classList.remove('open');
  }
  paused = false;
}

let bannerTimer = null;
function showBanner(title, sub, ms = 1400) {
  $('banner-title').textContent = title;
  $('banner-sub').textContent = sub || '';
  $('banner').style.display = 'flex';
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => { $('banner').style.display = 'none'; }, ms);
}

// --- Events -> floaters / sound ------------------------------------------------
function drainEvents() {
  if (!battle) return;
  for (const ev of battle.events.splice(0)) {
    if (ev.type === 'damage') {
      floaters.push({ x: ev.x, y: ev.y, text: '-' + ev.amount, color: '#ff6b5e', born: performance.now() });
      sfx.hit();
    } else if (ev.type === 'miss') {
      floaters.push({ x: ev.x, y: ev.y, text: 'MISS', color: '#cfd8e6', born: performance.now() });
      sfx.miss();
    } else if (ev.type === 'crit') {
      floaters.push({ x: ev.x, y: ev.y - 0.4, text: 'CRIT!', color: '#ffd94d', born: performance.now() });
      sfx.crit();
    } else if (ev.type === 'heal') {
      floaters.push({ x: ev.x, y: ev.y, text: '+' + ev.amount, color: '#8fe388', born: performance.now() });
      sfx.heal();
    } else if (ev.type === 'death') {
      floaters.push({ x: ev.x, y: ev.y, text: '✕', color: '#ffffff', born: performance.now() });
      sfx.death();
      if (ev.unit && ev.unit.side === 'enemy') campaign.kills++;
    } else if (ev.type === 'blast') {
      flashes.push({ x: ev.x, y: ev.y, radius: ev.radius, born: performance.now() });
      sfx.blast();
    } else if (ev.type === 'shield') {
      floaters.push({ x: ev.x, y: ev.y, text: '⛨', color: '#5ec8d8', born: performance.now() });
      sfx.shield();
    } else if (ev.type === 'poison') {
      floaters.push({ x: ev.x, y: ev.y, text: '☠', color: '#b6e36b', born: performance.now() });
      sfx.poison();
    } else if (ev.type === 'move') {
      sfx.move();
    }
  }
}

// --- Rendering ------------------------------------------------------------------
const TERRAIN_FILL = {
  '.': ['#4a6b45', '#52754c'], 'R': ['#8a7a56', '#96865f'],
  'F': ['#33513a', '#38573f'], 'H': ['#7a6a4a', '#857550'],
  'W': ['#2b5a8a', '#31659a'], '#': ['#5a5f6e', '#646a7a'],
  '+': ['#6b7a52', '#75855a'],
};

function drawTerrainTile(x, y) {
  const ch = battle.map[y][x];
  const px = x * TILE, py = y * TILE;
  ctx.fillStyle = TERRAIN_FILL[ch][(x + y) % 2];
  ctx.fillRect(px, py, TILE, TILE);
  ctx.strokeStyle = 'rgba(0,0,0,0.18)';
  ctx.strokeRect(px + 0.5, py + 0.5, TILE - 1, TILE - 1);
  const cx = px + TILE / 2, cy = py + TILE / 2;
  if (ch === 'F') {
    ctx.fillStyle = '#1e3a26';
    for (const [ox, oy, s] of [[-18, 10, 26], [14, 14, 22], [0, -12, 30]]) {
      ctx.beginPath();
      ctx.moveTo(cx + ox, cy + oy - s);
      ctx.lineTo(cx + ox - s * 0.55, cy + oy + s * 0.6);
      ctx.lineTo(cx + ox + s * 0.55, cy + oy + s * 0.6);
      ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#5a4230';
    ctx.fillRect(cx - 3, cy + 8, 6, 12);
  } else if (ch === 'H') {
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.beginPath();
    ctx.moveTo(px + 10, py + TILE - 14);
    ctx.lineTo(cx, py + 16);
    ctx.lineTo(px + TILE - 10, py + TILE - 14);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e8e2d0';
    ctx.beginPath();
    ctx.moveTo(cx - 9, py + 30); ctx.lineTo(cx, py + 16); ctx.lineTo(cx + 9, py + 30);
    ctx.closePath(); ctx.fill();
  } else if (ch === 'W') {
    ctx.strokeStyle = 'rgba(190,225,255,0.75)';
    ctx.lineWidth = 3;
    for (const oy of [-16, 2, 20]) {
      ctx.beginPath();
      for (let i = 0; i <= 4; i++) {
        const wx = px + 10 + i * 15;
        const wy = cy + oy + (i % 2 ? -4 : 4);
        if (i === 0) ctx.moveTo(wx, wy); else ctx.lineTo(wx, wy);
      }
      ctx.stroke();
    }
    ctx.lineWidth = 1;
  } else if (ch === '#') {
    ctx.fillStyle = '#454a59';
    ctx.fillRect(px + 6, py + 10, TILE - 12, TILE - 20);
    ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    for (let r = 0; r < 3; r++) {
      ctx.strokeRect(px + 6, py + 10 + r * 20, TILE - 12, 20);
      ctx.beginPath();
      ctx.moveTo(px + 6 + ((r % 2) ? 22 : 44), py + 10 + r * 20);
      ctx.lineTo(px + 6 + ((r % 2) ? 22 : 44), py + 30 + r * 20);
      ctx.stroke();
    }
  } else if (ch === '+') {
    ctx.fillStyle = 'rgba(255,244,200,0.28)';
    ctx.beginPath(); ctx.arc(cx, cy, 27, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fff3c4';
    ctx.fillRect(cx - 5, cy - 17, 10, 34);
    ctx.fillRect(cx - 17, cy - 5, 34, 10);
  } else if (ch === 'R') {
    ctx.fillStyle = 'rgba(0,0,0,0.16)';
    ctx.beginPath(); ctx.arc(cx - 14, cy + 8, 4, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(cx + 16, cy - 10, 3, 0, Math.PI * 2); ctx.fill();
  }
}

function highlight(x, y, fill, stroke) {
  ctx.fillStyle = fill;
  ctx.fillRect(x * TILE + 2, y * TILE + 2, TILE - 4, TILE - 4);
  if (stroke) {
    ctx.strokeStyle = stroke; ctx.lineWidth = 2;
    ctx.strokeRect(x * TILE + 3, y * TILE + 3, TILE - 6, TILE - 6);
    ctx.lineWidth = 1;
  }
}

function drawUnit(u, now) {
  const cx = u.x * TILE + TILE / 2;
  const cy = u.y * TILE + TILE / 2 - 2;
  const bob = u.side === 'player' && !u.acted && battle.phase === 'player'
    ? Math.sin(now / 300 + u.id) * 2 : 0;
  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  ctx.beginPath(); ctx.ellipse(cx, cy + 26, 22, 7, 0, 0, Math.PI * 2); ctx.fill();
  // body token
  const r = u.cls === 'warlord' ? 30 : 25;
  const grad = ctx.createRadialGradient(cx - 8, cy - 10 + bob, 6, cx, cy + bob, r + 4);
  grad.addColorStop(0, '#ffffff');
  grad.addColorStop(0.25, u.hue);
  grad.addColorStop(1, '#20242e');
  ctx.fillStyle = grad;
  ctx.beginPath(); ctx.arc(cx, cy + bob, r, 0, Math.PI * 2); ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = u.side === 'player' ? '#ffd94d' : '#ff5e4d';
  ctx.stroke(); ctx.lineWidth = 1;
  if (u.acted && u.side === 'player') {
    ctx.fillStyle = 'rgba(10,14,24,0.45)';
    ctx.beginPath(); ctx.arc(cx, cy + bob, r, 0, Math.PI * 2); ctx.fill();
  }
  ctx.fillStyle = '#141a26';
  ctx.font = 'bold ' + (u.cls === 'warlord' ? 34 : 28) + 'px Georgia, serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(u.glyph, cx, cy + bob + 1);
  // status pips
  const pips = [];
  if (u.poison > 0) pips.push('☠');
  if (u.burn > 0) pips.push('♨');
  if (u.stun > 0) pips.push('✶');
  if (u.shield > 0) pips.push('⛨' + u.shield);
  if (pips.length) {
    ctx.font = 'bold 14px sans-serif';
    ctx.fillStyle = '#fff';
    ctx.strokeStyle = 'rgba(0,0,0,0.7)'; ctx.lineWidth = 3;
    const label = pips.join(' ');
    ctx.strokeText(label, cx, cy - r - 8);
    ctx.fillText(label, cx, cy - r - 8);
    ctx.lineWidth = 1;
  }
  // HP bar + numbers
  const bw = 56, bx = cx - bw / 2, by = u.y * TILE + TILE - 15;
  ctx.fillStyle = 'rgba(0,0,0,0.65)';
  ctx.fillRect(bx - 1, by - 1, bw + 2, 11);
  const frac = Math.max(0, u.hp / u.maxHp);
  ctx.fillStyle = frac > 0.5 ? '#5fd35f' : frac > 0.25 ? '#ffb84d' : '#ff5e4d';
  ctx.fillRect(bx, by, bw * frac, 9);
  ctx.font = 'bold 12px sans-serif';
  ctx.fillStyle = '#fff';
  ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 3;
  const hpText = u.hp + '/' + u.maxHp;
  ctx.strokeText(hpText, cx, by + 5);
  ctx.fillText(hpText, cx, by + 5);
  ctx.lineWidth = 1;
  // cooldown badge
  if (u.side === 'player' && u.ability && u.cd > 0) {
    ctx.fillStyle = 'rgba(16,24,42,0.9)';
    ctx.beginPath(); ctx.arc(cx + r - 2, cy - r + 4, 11, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#9fb0c9'; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 13px sans-serif';
    ctx.fillText(String(u.cd), cx + r - 2, cy - r + 5);
  }
}

function currentHighlights() {
  const move = new Set(), atk = new Set(), abil = new Set();
  let path = [];
  if (!battle || battle.phase !== 'player' || busy || !selected || !selected.alive || selected.acted) {
    return { move, atk, abil, path };
  }
  if (mode === 'move' && !selected.moved) {
    const reach = reachable(battle, selected);
    for (const k of reach.land.keys()) move.add(k);
    if (hover && reach.land.has(key(hover.x, hover.y))) path = pathTo(reach, hover.x, hover.y);
  }
  if (mode === 'attack' || (mode === 'move' && selected.moved)) {
    for (const foe of living(battle, 'enemy')) {
      if (canAttack(battle, selected, foe)) atk.add(key(foe.x, foe.y));
    }
  }
  if (mode === 'ability' && abilityReady(selected)) {
    const ab = ABILITIES[selected.ability];
    if (ab.target === 'tile' || ab.target === 'enemy' || ab.target === 'ally') {
      for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) {
        const d = Math.abs(x - selected.x) + Math.abs(y - selected.y);
        if (d >= ab.range[0] && d <= ab.range[1]) abil.add(key(x, y));
      }
    }
  }
  return { move, atk, abil, path };
}

function draw(now) {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  if (!battle) {
    ctx.fillStyle = '#1e2739';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = '#9fb0c9';
    ctx.font = '28px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚑ Bannerfall Tactics', canvas.width / 2, canvas.height / 2);
    return;
  }
  for (let y = 0; y < GRID_H; y++) for (let x = 0; x < GRID_W; x++) drawTerrainTile(x, y);

  if (showThreat && battle.phase === 'player') {
    for (const k of threatTiles(battle)) {
      const [x, y] = k.split(',').map(Number);
      highlight(x, y, 'rgba(232,74,74,0.30)');
    }
  }
  const hl = currentHighlights();
  for (const k of hl.move) {
    const [x, y] = k.split(',').map(Number);
    highlight(x, y, 'rgba(80,160,255,0.34)', 'rgba(160,210,255,0.8)');
  }
  for (const k of hl.abil) {
    const [x, y] = k.split(',').map(Number);
    highlight(x, y, 'rgba(176,127,232,0.34)', 'rgba(210,180,255,0.85)');
  }
  // ability area preview around hover
  if (mode === 'ability' && hover && selected && abilityReady(selected)) {
    const ab = ABILITIES[selected.ability];
    if (ab.radius) {
      for (let dy = -ab.radius; dy <= ab.radius; dy++) {
        for (let dx = -ab.radius; dx <= ab.radius; dx++) {
          const x = hover.x + dx, y = hover.y + dy;
          if (x >= 0 && y >= 0 && x < GRID_W && y < GRID_H) {
            highlight(x, y, 'rgba(255,150,60,0.4)', '#ffb84d');
          }
        }
      }
    }
  }
  for (const k of hl.atk) {
    const [x, y] = k.split(',').map(Number);
    highlight(x, y, 'rgba(255,60,40,0.30)', 'rgba(255,120,90,0.95)');
  }
  if (hl.path.length > 1) {
    ctx.strokeStyle = '#ffe27a'; ctx.lineWidth = 5; ctx.lineJoin = 'round';
    ctx.beginPath();
    hl.path.forEach((p, i) => {
      const px = p.x * TILE + TILE / 2, py = p.y * TILE + TILE / 2;
      if (i === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
    });
    ctx.stroke(); ctx.lineWidth = 1;
    const end = hl.path[hl.path.length - 1];
    ctx.fillStyle = '#ffe27a';
    ctx.beginPath();
    ctx.arc(end.x * TILE + TILE / 2, end.y * TILE + TILE / 2, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  if (hover) {
    ctx.strokeStyle = 'rgba(255,255,255,0.9)'; ctx.lineWidth = 2;
    ctx.strokeRect(hover.x * TILE + 2, hover.y * TILE + 2, TILE - 4, TILE - 4);
    ctx.lineWidth = 1;
  }
  if (selected && selected.alive) {
    ctx.strokeStyle = '#ffd94d'; ctx.lineWidth = 3;
    const px = selected.x * TILE, py = selected.y * TILE;
    const c = 18;
    ctx.beginPath();
    for (const [ox, oy, dx, dy] of [[4, 4, 1, 1], [TILE - 4, 4, -1, 1], [4, TILE - 4, 1, -1], [TILE - 4, TILE - 4, -1, -1]]) {
      ctx.moveTo(px + ox + dx * c, py + oy);
      ctx.lineTo(px + ox, py + oy);
      ctx.lineTo(px + ox, py + oy + dy * c);
    }
    ctx.stroke(); ctx.lineWidth = 1;
  }
  // blast flashes
  flashes = flashes.filter((f) => now - f.born < 450);
  for (const f of flashes) {
    const t = (now - f.born) / 450;
    ctx.fillStyle = 'rgba(255,170,60,' + (0.55 * (1 - t)) + ')';
    const r = f.radius * TILE + TILE / 2;
    ctx.beginPath();
    ctx.arc(f.x * TILE + TILE / 2, f.y * TILE + TILE / 2, r * (0.6 + 0.4 * t), 0, Math.PI * 2);
    ctx.fill();
  }
  const sorted = battle.units.filter((u) => u.alive).sort((a, b) => a.y - b.y);
  for (const u of sorted) drawUnit(u, now);
  // floaters
  floaters = floaters.filter((f) => now - f.born < 1100);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  for (const f of floaters) {
    const t = (now - f.born) / 1100;
    ctx.font = 'bold 26px sans-serif';
    ctx.globalAlpha = 1 - t * t;
    ctx.strokeStyle = 'rgba(0,0,0,0.85)'; ctx.lineWidth = 4;
    const fx = f.x * TILE + TILE / 2, fy = f.y * TILE + 18 - t * 34;
    ctx.strokeText(f.text, fx, fy);
    ctx.fillStyle = f.color;
    ctx.fillText(f.text, fx, fy);
    ctx.globalAlpha = 1; ctx.lineWidth = 1;
  }
}

function loop(now) {
  draw(now);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);

// --- DOM panels -------------------------------------------------------------------
function statusText(u) {
  const parts = [];
  if (u.poison > 0) parts.push('☠ Poison ' + u.poison + 't');
  if (u.burn > 0) parts.push('♨ Burn ' + u.burn + 't');
  if (u.stun > 0) parts.push('✶ Stunned');
  if (u.shield > 0) parts.push('⛨ Shield ' + u.shield);
  if (u.ability) {
    const ab = ABILITIES[u.ability];
    parts.push(ab.icon + ' ' + ab.name + (u.cd > 0 ? ' (ready in ' + u.cd + ')' : ' READY'));
  }
  return parts.join(' · ');
}

function renderPanels() {
  if (!battle) return;
  $('hud-battle').querySelector('b').textContent = (campaign.battleIndex + 1) + ' / ' + BATTLES.length;
  $('hud-turn').querySelector('b').textContent = battle.turn;
  const phaseEl = $('hud-phase').querySelector('b');
  phaseEl.textContent = battle.phase === 'player' ? 'YOUR TURN'
    : battle.phase === 'enemy' ? 'ENEMY' : battle.phase.toUpperCase();
  phaseEl.style.color = battle.phase === 'player' ? '#7ec850'
    : battle.phase === 'enemy' ? '#e84a4a' : '#e8b34b';
  $('hud-score').querySelector('b').textContent = campaign.totalScore + battle.score;
  $('hud-foes').querySelector('b').textContent = living(battle, 'enemy').length;

  const u = selected && selected.alive ? selected : null;
  if (u) {
    $('uc-name').textContent = u.glyph + ' ' + u.name + (u.side === 'enemy' ? ' (foe)' : '');
    $('uc-name').style.color = u.hue;
    const terr = terrainAt(battle, u.x, u.y);
    $('uc-meta').textContent = CLASSES[u.cls].blurb + ' Standing on ' + terr.name
      + (terr.def ? ' (cover −' + terr.def + ')' : '') + '.';
    $('uc-hpfill').style.width = Math.max(0, (u.hp / u.maxHp) * 100) + '%';
    $('uc-hpbar').className = 'hpbar' + (u.hp / u.maxHp <= 0.3 ? ' low' : '');
    $('uc-nums').innerHTML =
      '<span>♥ HP <b>' + u.hp + '/' + u.maxHp + '</b></span>'
      + '<span>⚔ ATK <b>' + u.atk + '</b></span>'
      + '<span>⛨ DEF <b>' + u.def + '</b></span>'
      + '<span>» Move <b>' + u.move + '</b></span>'
      + '<span>◎ Range <b>' + u.range[0] + '–' + u.range[1] + '</b></span>';
    let status = statusText(u);
    // attack preview when hovering a foe
    if (hover && u.side === 'player' && !u.acted) {
      const foe = unitAt(battle, hover.x, hover.y);
      if (foe && foe.side === 'enemy' && canAttack(battle, u, foe)) {
        const extras = [];
        if (flankBonus(battle, u, foe)) extras.push('flank +2');
        if (heightBonus(battle, u, foe)) extras.push('high ground +2');
        status = '⚔ vs ' + foe.name + ': ' + previewDamage(battle, u, foe) + ' dmg, '
          + hitChance(battle, u, foe) + '% hit' + (extras.length ? ' (' + extras.join(', ') + ')' : '')
          + ' — click to strike!';
      }
    }
    $('uc-status').textContent = status;
  } else {
    $('uc-name').textContent = 'No unit selected';
    $('uc-name').style.color = '';
    $('uc-meta').textContent = 'Click a hero to command them.';
    $('uc-nums').innerHTML = '';
    $('uc-status').textContent = '';
  }

  const myTurn = battle.phase === 'player' && !busy && !paused;
  const hero = u && u.side === 'player' && !u.acted ? u : null;
  $('btn-attack').disabled = !myTurn || !hero
    || !living(battle, 'enemy').some((f) => canAttack(battle, hero, f));
  $('btn-attack').classList.toggle('armed', mode === 'attack');
  const abBtn = $('btn-ability');
  if (hero && hero.ability) {
    const ab = ABILITIES[hero.ability];
    abBtn.textContent = ab.icon + ' ' + ab.name + (hero.cd > 0 ? ' (' + hero.cd + ')' : '');
    abBtn.title = ab.desc;
  } else {
    abBtn.textContent = '✦ Ability';
    abBtn.title = '';
  }
  abBtn.disabled = !myTurn || !hero || !abilityReady(hero);
  abBtn.classList.toggle('armed', mode === 'ability');
  $('btn-wait').disabled = !myTurn || !hero;
  $('btn-endturn').disabled = !myTurn;
  $('btn-threat').classList.toggle('armed', showThreat);

  const logEl = $('log');
  while (logRendered < battle.log.length) {
    const div = document.createElement('div');
    div.textContent = battle.log[logRendered++];
    logEl.appendChild(div);
  }
  logEl.scrollTop = logEl.scrollHeight;
}

function renderAll() { drainEvents(); renderPanels(); }

// --- Flow after an action ----------------------------------------------------------
function afterAction() {
  drainEvents();
  checkEnd(battle);
  if (battle.phase === 'won') return onBattleWon();
  if (battle.phase === 'lost') return onCampaignLost();
  if (selected && (selected.acted || !selected.alive)) {
    selected = living(battle, 'player').find((u) => !u.acted) || selected;
    mode = 'move';
  }
  renderPanels();
  if (battle.phase === 'player' && allActed(battle, 'player')) {
    setTimeout(() => { if (battle.phase === 'player' && !busy) runEnemyPhaseUI(); }, 350);
  }
}

function onBattleWon() {
  busy = true;
  campaign.totalScore += battle.score;
  campaign.turns += battle.turn;
  campaign.battlesWon++;
  harvestSquad(battle, campaign.squad);
  renderPanels();
  sfx.victory();
  showBanner('VICTORY!', BATTLES[campaign.battleIndex].name + ' cleared · +' + battle.score + ' score', 1700);
  setTimeout(() => {
    if (campaign.battleIndex + 1 >= BATTLES.length) showResults(true);
    else showUpgrade();
  }, 1750);
}

function onCampaignLost() {
  busy = true;
  campaign.totalScore += battle.score;
  campaign.turns += battle.turn;
  renderPanels();
  sfx.defeat();
  showBanner('DEFEAT', 'The banner falls… this time.', 1700);
  setTimeout(() => showResults(false), 1750);
}

function showUpgrade() {
  const rng = makeRng(seed * 7 + campaign.battleIndex * 131);
  const pool = UPGRADES.slice();
  const picks = [];
  while (picks.length < 3 && pool.length) {
    picks.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  $('upgrade-kicker').textContent = 'Victory — battle ' + (campaign.battleIndex + 1)
    + ' of ' + BATTLES.length + ' cleared';
  $('upgrade-title').textContent = 'Choose an upgrade';
  $('upgrade-sub').textContent = 'Next: ' + BATTLES[campaign.battleIndex + 1].name
    + '. The squad also recovers 50% HP.';
  const wrap = $('upgrade-cards');
  wrap.innerHTML = '';
  for (const up of picks) {
    const btn = document.createElement('button');
    btn.className = 'card-btn';
    btn.innerHTML = '<span class="icon">' + up.icon + '</span><b>' + up.name + '</b><span>' + up.desc + '</span>';
    btn.onclick = () => {
      sfx.click();
      up.apply(campaign.squad);
      for (const h of campaign.squad) {
        h.hp = Math.min(h.maxHp + h.bonusHp, h.hp + Math.round((h.maxHp + h.bonusHp) * 0.5));
      }
      startBattle(campaign.battleIndex + 1);
    };
    wrap.appendChild(btn);
  }
  $('ov-upgrade').classList.add('open');
}

function showResults(won) {
  closeOverlays();
  const grade = !won ? '—'
    : campaign.totalScore >= 5200 ? 'S' : campaign.totalScore >= 4400 ? 'A'
    : campaign.totalScore >= 3600 ? 'B' : 'C';
  $('results-kicker').textContent = won ? 'Campaign complete' : 'Campaign ended';
  $('results-title').textContent = won ? '⚑ VICTORY!' : 'DEFEAT';
  $('results-sub').textContent = won
    ? 'Warlord Vex is routed and the royal banner flies again. Grade ' + grade + '!'
    : 'The squad fell in ' + BATTLES[campaign.battleIndex].name + '. Regroup and try again, commander.';
  $('results-table').innerHTML =
    '<tr><td>Battles won</td><td>' + campaign.battlesWon + ' / ' + BATTLES.length + '</td></tr>'
    + '<tr><td>Enemies defeated</td><td>' + campaign.kills + '</td></tr>'
    + '<tr><td>Total turns</td><td>' + campaign.turns + '</td></tr>'
    + '<tr><td>Final score</td><td>' + campaign.totalScore + '</td></tr>'
    + '<tr><td>Campaign seed</td><td>' + campaign.seed + '</td></tr>';
  $('ov-results').classList.add('open');
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function runEnemyPhaseUI() {
  if (!battle || battle.phase !== 'player' || busy) return;
  busy = true;
  mode = 'move';
  endPlayerTurn(battle);
  drainEvents();
  showBanner('ENEMY PHASE', 'Hold the line!', 800);
  sfx.turn();
  renderPanels();
  await wait(650);
  for (const foe of living(battle, 'enemy')) {
    if (battle.phase !== 'enemy') break;
    while (paused) await wait(200);
    if (!foe.alive || foe.acted) continue;
    selected = foe;
    renderPanels();
    await wait(320);
    aiActivate(battle, foe);
    drainEvents();
    checkEnd(battle);
    renderPanels();
    await wait(430);
  }
  if (battle.phase === 'enemy') {
    endEnemyTurn(battle);
    drainEvents();
    checkEnd(battle);
  }
  busy = false;
  if (battle.phase === 'won') return onBattleWon();
  if (battle.phase === 'lost') return onCampaignLost();
  selected = living(battle, 'player').find((u) => !u.acted) || null;
  showBanner('YOUR TURN', 'Turn ' + battle.turn + ' — command your heroes.', 800);
  sfx.turn();
  renderPanels();
}

// --- Input ---------------------------------------------------------------------------
function tileFromEvent(ev) {
  const rect = canvas.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - rect.left) / rect.width) * GRID_W);
  const y = Math.floor(((ev.clientY - rect.top) / rect.height) * GRID_H);
  if (x < 0 || y < 0 || x >= GRID_W || y >= GRID_H) return null;
  return { x, y };
}

function onTileClick(tile) {
  if (!battle || busy || paused || battle.phase !== 'player') return;
  const clicked = unitAt(battle, tile.x, tile.y);

  // Ability targeting first.
  if (mode === 'ability' && selected && abilityReady(selected)) {
    const ab = ABILITIES[selected.ability];
    let ok = false;
    if (ab.target === 'tile') ok = useAbility(battle, selected, tile);
    else if (ab.target === 'enemy' && clicked && clicked.side === 'enemy') ok = useAbility(battle, selected, clicked);
    else if (ab.target === 'ally' && clicked && clicked.side === 'player') ok = useAbility(battle, selected, clicked);
    else if (ab.target === 'self') ok = useAbility(battle, selected, null);
    if (ok) { mode = 'move'; return afterAction(); }
    sfx.error();
    return;
  }

  // Attack a clicked foe when in range.
  if (selected && !selected.acted && clicked && clicked.side === 'enemy'
      && canAttack(battle, selected, clicked)) {
    const ranged = manhattan(selected, clicked) > 1;
    if (attack(battle, selected, clicked)) {
      if (ranged) sfx.shoot(); else sfx.attack();
      mode = 'move';
      return afterAction();
    }
  }

  // Select one of our heroes.
  if (clicked && clicked.side === 'player') {
    selected = clicked;
    mode = 'move';
    sfx.select();
    return renderPanels();
  }

  // Inspect a foe.
  if (clicked && clicked.side === 'enemy') {
    selected = clicked;
    sfx.select();
    return renderPanels();
  }

  // Move the selected hero.
  if (selected && selected.side === 'player' && !selected.moved && !selected.acted) {
    if (moveUnit(battle, selected, tile.x, tile.y)) {
      mode = living(battle, 'enemy').some((f) => canAttack(battle, selected, f)) ? 'attack' : 'move';
      drainEvents();
      renderPanels();
      return;
    }
    sfx.error();
  }
}

canvas.addEventListener('pointermove', (ev) => {
  hover = tileFromEvent(ev);
  renderPanels();
});
canvas.addEventListener('pointerleave', () => { hover = null; renderPanels(); });
canvas.addEventListener('click', (ev) => {
  const tile = tileFromEvent(ev);
  if (tile) onTileClick(tile);
});

$('btn-attack').onclick = () => { mode = mode === 'attack' ? 'move' : 'attack'; sfx.click(); renderPanels(); };
$('btn-ability').onclick = () => {
  if (!selected || !abilityReady(selected)) return;
  const ab = ABILITIES[selected.ability];
  if (ab.target === 'self') {
    if (useAbility(battle, selected, null)) { mode = 'move'; afterAction(); }
    return;
  }
  mode = mode === 'ability' ? 'move' : 'ability';
  sfx.click();
  renderPanels();
};
$('btn-wait').onclick = () => {
  if (selected && selected.side === 'player' && !selected.acted) {
    waitUnit(battle, selected);
    sfx.click();
    afterAction();
  }
};
$('btn-threat').onclick = () => { showThreat = !showThreat; sfx.click(); renderPanels(); };
$('btn-endturn').onclick = () => { if (!busy && battle && battle.phase === 'player') runEnemyPhaseUI(); };
$('btn-mute').onclick = () => {
  setMuted(!isMuted());
  $('btn-mute').textContent = isMuted() ? '🔇 Muted' : '🔊 Sound';
  if (!isMuted()) sfx.click();
};
$('btn-help').onclick = () => { $('ov-help').classList.add('open'); sfx.click(); };
$('btn-title-help').onclick = () => { $('ov-help').classList.add('open'); sfx.click(); };
$('btn-help-close').onclick = () => { $('ov-help').classList.remove('open'); sfx.click(); };
$('btn-pause').onclick = () => {
  if (!battle) return;
  paused = true;
  $('ov-pause').classList.add('open');
};
$('btn-resume').onclick = () => { paused = false; $('ov-pause').classList.remove('open'); sfx.click(); };
$('btn-pause-help').onclick = () => { $('ov-help').classList.add('open'); };
$('btn-restart').onclick = () => { sfx.click(); startCampaign(seed); };
$('btn-pause-restart').onclick = () => { sfx.click(); startCampaign(seed); };
$('btn-start').onclick = () => {
  const v = parseInt($('seed-input').value, 10);
  sfx.click();
  startCampaign(Number.isFinite(v) ? v : seed);
};
$('btn-again').onclick = () => { sfx.click(); startCampaign(seed); };
$('btn-results-title').onclick = () => {
  closeOverlays();
  $('ov-title').classList.add('open');
  sfx.click();
};

document.addEventListener('keydown', (ev) => {
  const k = ev.key.toLowerCase();
  if (k === 'escape') {
    if ($('ov-help').classList.contains('open')) $('ov-help').classList.remove('open');
    else if (paused) { paused = false; $('ov-pause').classList.remove('open'); }
    else if (mode !== 'move') { mode = 'move'; renderPanels(); }
    else if (battle) { paused = true; $('ov-pause').classList.add('open'); }
    return;
  }
  if (!battle || busy || paused) return;
  if (k === 'tab') {
    ev.preventDefault();
    const ready = living(battle, 'player').filter((u) => !u.acted);
    if (ready.length) {
      const idx = ready.indexOf(selected);
      selected = ready[(idx + 1) % ready.length];
      mode = 'move';
      sfx.select();
      renderPanels();
    }
  } else if (k === 'e') {
    if (battle.phase === 'player') runEnemyPhaseUI();
  } else if (k === 't') {
    showThreat = !showThreat; renderPanels();
  } else if (k === 'h') {
    $('ov-help').classList.add('open');
  } else if (k === 'p') {
    paused = true; $('ov-pause').classList.add('open');
  } else if (k === 'm') {
    $('btn-mute').click();
  } else if (k === 'a') {
    $('btn-attack').click();
  } else if (k === 'q') {
    $('btn-ability').click();
  } else if (k === 'w') {
    $('btn-wait').click();
  }
});

// --- Title heroes + boot / shot deep-links ----------------------------------------------
$('title-heroes').innerHTML = SQUAD.map((cls) => {
  const c = CLASSES[cls];
  return '<div class="hero"><span class="g" style="color:' + c.hue + '">' + c.glyph + '</span>'
    + '<b>' + c.name + '</b>' + ABILITIES[c.ability].name + '<br>HP ' + c.hp + ' · ATK ' + c.atk + '</div>';
}).join('');

function bootShot() {
  // Deterministic staged states for screenshots / playtests.
  if (shotMode === 'battle' || shotMode === 'boss' || shotMode === 'upgrade' || shotMode === 'victory') {
    startCampaign(seed);
    if (shotMode === 'boss') {
      for (const h of campaign.squad) { h.bonusAtk += 4; h.bonusHp += 12; h.hp = h.maxHp + h.bonusHp; }
      campaign.totalScore = 3900;
      startBattle(BATTLES.length - 1);
      selected = living(battle, 'player')[0];
      showThreat = true;
    } else if (shotMode === 'upgrade') {
      campaign.battlesWon = 1;
      campaign.totalScore = 720;
      showUpgrade();
    } else if (shotMode === 'victory') {
      campaign.battlesWon = BATTLES.length;
      campaign.kills = 44;
      campaign.turns = 38;
      campaign.totalScore = 5360;
      showResults(true);
    } else {
      // Mid-battle: advance heroes toward the ford, show move range + threat.
      const knight = living(battle, 'player').find((u) => u.cls === 'knight');
      moveUnit(battle, knight, 3, 3);
      const rogue = living(battle, 'player').find((u) => u.cls === 'rogue');
      moveUnit(battle, rogue, 3, 4);
      selected = living(battle, 'player').find((u) => u.cls === 'archer');
      showThreat = true;
      hover = { x: 7, y: 2 };
    }
    $('banner').style.display = 'none';
    renderAll();
  }
}
bootShot();

// Exposed for automated playtests (read-only handle + click helper).
window.__game = {
  get battle() { return battle; },
  get campaign() { return campaign; },
  get selected() { return selected; },
  clickTile(x, y) { onTileClick({ x, y }); },
  startCampaign,
};
