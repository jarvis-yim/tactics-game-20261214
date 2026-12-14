# ⚑ Bannerfall Tactics

[![make.fun bounty](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600.svg)](https://make.fun/bounty/best-turn-based-tactics-game-20261213-1600) [![rank](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/jarvis-yim/tactics-game-20261214/rank.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600) [![reward](https://make.fun/badge/best-turn-based-tactics-game-20261213-1600/jarvis-yim/tactics-game-20261214/reward.svg)](https://make.fun/c/best-turn-based-tactics-game-20261213-1600)

A complete turn-based tactics campaign in the browser: command five heroes —
knight, archer, mage, cleric, rogue — across **seven battles** to take the
royal banner back from Warlord Vex. Pure HTML/CSS/ES modules and Canvas 2D,
no build step, no network, no external assets; sound is synthesized with
WebAudio.

## How to play

- **Your phase:** each hero may move once (blue tiles, with path preview) and
  act once — attack, use a cooldown ability, or wait. When everyone has
  acted, the enemy phase starts automatically.
- **Attack:** select a hero, then click a foe in range. Hovering a foe shows
  exact damage and hit chance before you commit.
- **Terrain matters:** forest is cover (−15% to be hit, −2 damage), hills
  grant +2 damage and +10% hit from above, shrines heal 4 HP, water and
  walls block movement.
- **Flanking:** attacking a foe that stands beside another of your heroes
  deals +2 damage. The rogue's Shadowstep teleports in and stuns.
- **Abilities:** Shield Wall, Volley (3×3 arrows), Fireball (3×3 + burn),
  Mend (heal + cleanse poison), Shadowstep (stun) — all on cooldowns.
  Cultists poison your heroes; Vex cleaves everyone adjacent.
- **Threat range** (T) paints every tile enemies can hit next phase.
- **Between battles** choose one of three upgrades; fallen heroes return at
  25% HP. Lose the whole squad and the campaign ends.
- **Score** rewards kills, fast victories and survivors; win all seven
  battles for a grade up to S.
- **Controls:** mouse, touch, or keyboard — Tab next hero, A attack,
  Q ability, W wait, E end turn, T threat, H help, P/Esc pause, M mute.
- **Seeded campaigns:** add `?seed=1234` to replay the exact same war.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Or just open `game/index.html` in a browser (ES modules need a server in
some browsers, so `serve.ts` is the reliable path). Screenshot deep links:
`?shot=title|battle|boss|upgrade|victory`.

## Layout

- `game/index.html` — page, HUD, overlays
- `game/src/data.js` — terrain, classes, abilities, the 7 battle maps
- `game/src/engine.js` — pure rules engine (movement, combat, statuses, AI);
  DOM-free and deterministic per seed, so battles can be simulated headlessly
- `game/src/main.js` — canvas renderer, input, campaign flow
- `game/src/audio.js` — WebAudio synth SFX
- `main.ts` — hand-in program: copies `game/` + `screenshots/` to the output
  directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — real rendered captures of the game

## License

MIT — see [LICENSE](LICENSE).
