# MicroDuck · The Last Pollinator

## The first minute

A tiny machine wakes in the grass. Above its head, a river spills from a floating orchard into the sea. A broken ring taller than the trees frames the falling water. At the duck's feet, a flower carries a miniature copy of the ring.

Pulse beside the flower. Its petals lift, the robot answers with a chirp, and flecks of gold cling to its shell. Walk to the edge, launch, then follow the waterfall down through the surface. Look up. The same orchard is still there.

That shot is the design test. The player should feel small, capable and curious enough to jump.

## Art direction

Frame the title like the cover of an illustrated expedition journal. Reserve a quiet patch of sky on the left for ivory lettering. Place the robot low on the right in warm grazing light. Keep its feet, beak and mechanical joints legible against cool grass. Subtle idle motion sells the scale before the first input.

Paint in three distances. Wash distant landforms into the sky, cut distinct silhouettes in the middle distance and concentrate texture, pollen and moving leaves within a few strides of the duck. Repeat the split ring in architecture, seed pods and the pulse wave. Reserve moving gold for living pollen. Unlit flowers have folded profiles so the change reads without color.

| Place | Recognizable from afar | Evidence up close |
| --- | --- | --- |
| Nursery | A broad crown of sunlit grass | Small docking hollows face one surviving bloom |
| High orchard | Hanging roots and wind-bent trees | Old vanes turn in the same wind that carries seeds |
| Drowned reef | Turquoise shafts between bell towers | Corals grow inside the bells |
| Buried archive | A dark shelf cut by amber windows | Rows of seed vessels echo the robot's shell |

The revelation is that the vanished builders designed a garden that could outlive them. Show the same seed shape in a machine, a ruin and a living plant. Let the journal confirm what the player has already seen.

## Play and pacing

1. Teach interaction at the nursery. A pulse should give immediate feedback even when nothing is in range.
2. Let the player choose the next silhouette. Support walking, lifting off, gliding, diving and landing in a single journey. Give the duck a little momentum and an unmistakable braking pose.
3. At a dormant flower, transfer pollen. Open the flower, change the local sound and leave a permanent visible signal. Keep a record of each unique restoration.
4. Interrupt quiet exploration occasionally. Telegraph a gust or discharge with motion and sound, give the player room to dodge, then let a hit displace the duck briefly. Preserve restored flowers. Leave safe stretches for chasing drifting seeds and splashing through the surface.
5. Return to the nursery for the payoff. Reprise each flower's note in one chord and let the landscape answer in gold. Leave the world open for another flight.

Optional local co-op shares progress. Either player can contribute, simultaneous pulses count once, and every destination is reachable solo. Keep both players visible or provide an obvious way to regroup.

## Implementation sequence

These are design targets and review criteria. The running game defines the shipped controls and available features.

- **Shared geography.** Establish one list of sites with positions, radii, names and discoveries. Share the same elevation samples between contact physics and visible ground. Stagger the islands horizontally so a height query can represent the playable route. Give the archive a side entrance with room for the chase camera.
- **World.** Build the skyline and waterline first. Check the route from spawn and from underwater before adding foliage. Seed decorative placement for repeatable shots. Animate from one simulation clock. Instance repeated forms and spend detail near the camera.
- **Game.** Connect the existing robot to movement and a damped camera. Test shallow approaches, fast descents and surfacing. Drive pulse, audio, persistence and the ending from one restoration state. Restore a known safe position after a fall or invalid save.
- **Interface.** Compose the live title view, then reduce the HUD to the next useful action, progress and direction. Reveal narrative fragments on discovery. Keep type and prompts clear of the duck and its target.
- **Integration.** Play the route in both directions before polishing. Compare screenshots at spawn, above the orchard, just below water and inside the archive. Check the returning player's view against the opening composition.

## Review gates

Run a fresh solo journey, reload midway, repeat an interaction, finish and revisit. Try two players separating vertically. Resize to a short laptop viewport and a wide desktop. Check keyboard focus after pausing. Verify that crossing water never hides the destination behind an opaque plane or leaves the camera inside rock.

Measure frame time, draw calls and triangle counts during the same descent on each quality setting. Target 60 fps on a modern desktop. In adaptive mode, adjust resolution and decorative density after sustained pressure, with a longer recovery window to avoid flicker. Ultra favors rich detail. Keep collision, interaction ranges and landmark silhouettes consistent across settings.

The review process follows [Building games with Astra](https://developers.openai.com/blog/how-to-build-games-with-astra). Choose a memorable journey, make every scale agree on the geography, then inspect the actual flight and measure slow frames.
