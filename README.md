# MicroDuck · The Last Pollinator

A short, open-world flying adventure for desktop browsers. Start in the Golden Nursery. Pulse to wake the flower, then choose your own route through the Wind Orchard, Bell Reef and Deep Archive. Return to the nursery with all four flowers awake and pulse once more.

## Play

Run `npm ci` and `npm run dev`, then open the address printed by Vite. The game uses Three.js and WebGL 2. A keyboard is required. Select **Local co-op** before starting to share a camera and progress on one keyboard.

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | WASD | Arrow keys |
| Rise | Space | / |
| Dive | Left Shift | . |
| Pulse | E | , |

Drag to look around, scroll to zoom, press **J** for the field journal and **R** to bring player two back beside player one. Fly beyond the island edge before diving. When approaching a garden from below, rise above its rim before flying inward.

Restorations save in this browser. Select **Start fresh** before beginning to clear expedition progress. The title’s Classic link opens the original Pollen Valley game with its own save.

## Verify

Run `npm run typecheck`, `npm test` and `npm run build`. For a browser journey, install Chromium with `npx playwright install chromium`, leave the dev server running and run `npm run test:journey` in a second terminal. Set `GAME_URL` if the server uses a different port from 5173. Set `GAME_SHOTS` to a directory to capture images.

Use `?scene=orchard`, `?scene=reef`, `?scene=archive` or `?scene=nursery` to inspect an approach. The console helper `window.__pollen.state()` reports positions, progress, frame rate estimates and rendering counts. The browser test jumps between named scenes. The flight simulation test covers traveling between the same locations with movement inputs.

See [the design brief](DESIGN.md) for the creative direction and review criteria.
