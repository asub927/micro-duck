# MicroDuck · The Last Pollinator

Explore twelve gardens in a continuous world. Press **E** beside the Golden Nursery flower to enter the first jump course.

| Chapter | Destinations | Objective |
| --- | --- | --- |
| I · The Valley | Golden Nursery, Wind Orchard, Bell Reef, Deep Archive | Wake all four flowers in the central valley. |
| II · The Tide Atlas | Copper Spires, Tide Cathedral, Lantern Fen, Glass Observatory | Fly the hoop course, ring submerged bells, escort a firefly and align the lenses. |
| III · The Sky Engine | Aurora Crown, Leviathan Grave, Ember Caldera, Sunken Palace | Race below the surface, settle on each patch, open the timed gate and deliver the palace core. |

Visit gardens in any order. Chapters group nearby gardens. Pulse within 5 m of a marked trial ring or 8.5 m of a central flower. Follow the glowing markers in chapters II and III, then pulse the central flower to enter its course. Clear the course to restore the garden. After all twelve, pulse the nursery again. The field journal shows your position, active destination and discoveries.

## Play

Run `npm ci` and `npm run dev`, then open the address printed by Vite. The game uses Three.js and WebGL 2. A keyboard is required. Select **Local co-op** before starting to share a camera and progress on one keyboard.

| Action | Player 1 | Player 2 |
| --- | --- | --- |
| Move | WASD | Arrow keys |
| Rise | Space | / |
| Dive | Left Shift | . |
| Pulse | E | , |

Drag to look around, scroll to zoom, press **J** for the field journal and **R** to bring player two back beside player one. Walking stops at the rim. Hold Rise to take off before crossing the edge, then dive over open water. A luminous curtain marks the outer boundary. When approaching a garden from below, rise above its rim before flying inward.

Restored flowers and completed trials save on this browser origin. Reloading restarts an unfinished trial. Earlier four-garden saves retain their progress. Select **Start fresh** before beginning to clear expedition progress. The title’s Classic link opens the original Pollen Valley game with its own save.

## Jump courses

Each garden has a different side-scrolling route. Run with **A/D** and tap **Space** to jump. Steer in midair and release the direction key to brake. Player two uses **←/→** and **/**. Flight is disabled inside a course.

Land on all three gold pollen platforms, then reach the big ring. Each pod sets a shared checkpoint. Blue platforms rise and fall, pink petals launch you, and orange ledges fold away. Stomp red beetles from above for a bounce. A side hit or missed jump sends you back to the checkpoint with unlimited retries.

Press **Esc** to leave an unfinished course and discard its checkpoints. Pulse a restored flower to replay it. Existing saves keep their gardens, and the final nursery pulse still triggers the ending.

## Verify

Run `npm run typecheck`, `npm test` and `npm run build`. For a browser journey, install Chromium with `npx playwright install chromium`, leave the dev server running and run `npm run test:journey` in a second terminal. Set `GAME_URL` if the server uses a different port from 5173. Set `GAME_SHOTS` to a directory to capture images.

In development, use `?scene=spires`, `?scene=palace`, `?scene=orchard`, `?scene=reef`, `?scene=archive` or `?scene=nursery` to inspect an approach. The console helper `window.__pollen.state()` reports positions, progress, frame rate estimates and rendering counts. The browser test jumps between named scenes and seeds progress for the migration and ending checks. The movement tests fly between all twelve sites and navigate each trial from its first checkpoint.

See [the design brief](DESIGN.md) for the creative direction and review criteria.

## Flight and water

Hold Space to unfold the wings and climb. Steer to bank, release the climb key to glide, and hold Left Shift over open water to dive. Release near the waterline to float. Deeper down the duck holds its depth, so you can explore without fighting a constant upward pull. Hold Space to surface again.

Solid scenery blocks the duck’s body. Approach a flower from the side, steer around tree trunks and use the openings between columns and ribs. The camera shortens its follow distance near solid objects. Leaves, petals and visual effects remain passable.

With the development server running, use `node scripts/traversal.mjs` to check takeoff, ocean entry and resurfacing. The script accepts the same environment variables as the journey test.

## Garden motion preview

Run `npm run build:gardens` and open `/hyperframes/preview.html` on the Vite dev server. Select a garden, pause, or scrub the 72-second tour. Each six-second shot shows the flower waking at second two. Rebuild the preview after changing the world code.

The HyperFrames composition in `hyperframes/dist` uses the same Three.js world as the game. The preview drives it from a paused GSAP timeline or an `hf-seek` event. During play the game clock drives the wildlife, ground light and pollen currents, and a successful pulse triggers the bloom. Previewing doesn't read or write game saves.
