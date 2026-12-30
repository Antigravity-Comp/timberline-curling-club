# Timberline Curling Club

[![Make the best curling game](https://make.fun/badge/best-curling-game-20261228-2125.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![Rank](https://make.fun/badge/best-curling-game-20261228-2125/Antigravity-Comp/timberline-curling-club/rank.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)
[![Reward](https://make.fun/badge/best-curling-game-20261228-2125/Antigravity-Comp/timberline-curling-club/reward.svg)](https://make.fun/bounty/best-curling-game-20261228-2125)

An original offline overhead browser curling game built for the [Make the best curling game](https://make.fun/bounty/best-curling-game-20261228-2125) bounty on [make.fun](https://make.fun/c/best-curling-game-20261228-2125).

- **Play Online (GitHub Pages)**: [https://antigravity-comp.github.io/timberline-curling-club/game/](https://antigravity-comp.github.io/timberline-curling-club/game/)
- **Play Offline Locally**: `node serve.ts` then open `http://127.0.0.1:8080`
- **Export Competition Dossier**: `mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts`
- **Run Physics & Rules Tests**: `node --test tests/curling-physics-and-rules.test.mjs`

## Gameplay & Curling Mechanics

- **Asymmetric Pebble-Ice Curl (`game/src/stone-curl-physics.js`)**: Speed-dependent pebble drag and late-breaking rotational curl (`IN-TURN CW` vs `OUT-TURN CCW`) calibrated so set delivery weights (`GUARD`, `DRAW`, `HACK`, `CONTROL TAKEOUT`, `PEEL`) match resting distances on the sheet.
- **Thermal Broom Sweeping (`game/src/pebble-ice-sweeping.js`)**: Holding `Space`, `W`, or the mouse scrubs twin curling brooms ahead of the sliding stone, warming a transient micro-pebble melt film that lowers drag by up to 24%, straightens lateral curl by up to 38%, and leaves a visible thermal brush trail.
- **Granite Collision Solver & 5-Rock Free Guard Zone (`game/src/granite-collision-solver.js`)**: Sub-stepped circle-circle impulse solver with striking-band tangential friction (`mu = 0.16`) for realistic shooter roll and gear-effect spin transfer, World Curling 5-Rock Free Guard Zone enforcement, and end-of-end house biter caliper scoring.
- **Hammer-Aware Skip AI (`game/src/tactical-skip-ai.js`)**: Evaluates end strategy around last-stone (`HAMMER`) advantage, builds Free Guard Zone cover when trailing or without hammer, executes angled double-takeouts, and recommends live tactical target brooms (`[T]`).
- **Timberline Hall Renderer, Club Hang-Board & Procedural WebAudio (`game/src/rink-arena-renderer.js`, `game/src/club-scoreboard-hud.js`, `game/src/granite-webaudio-sfx.js`)**: Full-bleed `1280x800` 2D Canvas rink with spruce timber walkways, sub-ice club crest, traditional 8-end Curling Club Hang-Board scoreboard, `[Z]` House Zoom camera, pivoting brass micrometer biter caliper, and zero-asset WebAudio granite roar, broom swoosh, and collision clacks.

## License

MIT (`SPDX-License-Identifier: MIT`) — see [LICENSE](./LICENSE).
