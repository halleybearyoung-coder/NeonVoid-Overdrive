# NeonVoid: Overdrive

A new Three.js arcade run inspired by the neon combat language of **NeonVoid**, rebuilt as a horizontal, continuously scrolling flight through nine handcrafted sectors on a seeded zig-zag route.

## Play

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:5188`.

- `W` / `S` or `↑` / `↓`: vector the ship across the route
- Hold `Space` or `Shift`: engage overdrive
- Touch: virtual stick and boost button

Collect void shards, dodge sector-specific hazards, preserve hull integrity, and breach all nine sectors. Hull failure restarts the current sector rather than the full run.

## Production

```bash
npm run build
npm run preview
```

The game exposes deterministic `window.__THREE_GAME_TEST_HOOKS__` and renderer/gameplay diagnostics through `window.__THREE_GAME_DIAGNOSTICS__` for automated visual and playtest tooling.
