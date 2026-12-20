export const worldRadius = 360
export const minAltitude = -65
export const maxAltitude = 85
export const sites = [
  { name: 'Golden Nursery', x: 0, y: 0, z: 0, r: 16,
    lore: 'Your chest opens at the sound of the flower. Inside, three empty chambers are lined with gold dust.' },
  { name: 'Wind Orchard', x: 9, y: 16, z: -51, r: 19,
    lore: 'The orchard kept a record of each passing flock. In the final season, a single pair of metal feet crossed the landing pad.' },
  { name: 'Bell Reef', x: -43, y: -16, z: -24, r: 18,
    lore: 'The bells still play a recording from the flood. A child asks if the little bird can swim. Someone laughs and says, “It can now.”' },
  { name: 'Deep Archive', x: 48, y: -32, z: -14, r: 19,
    lore: 'A blueprint bears your serial number. Beneath it, in small handwriting, “When the water settles, carry the gardens back to the sun.”' },
  { name: 'Copper Spires', x: 142, y: 32, z: -84, r: 34,
    lore: 'The spires hum in the wind. Their lowest note matches the little motor inside your chest.' },
  { name: 'Tide Cathedral', x: -144, y: -41, z: -107, r: 36,
    lore: 'The tide marks climb past the ceiling. The choir kept singing as the sea rose.' },
  { name: 'Lantern Fen', x: -118, y: 3, z: 119, r: 37,
    lore: 'Every lantern contains a seed. A faded label reads “For the birds who come after us.”' },
  { name: 'Glass Observatory', x: 123, y: 45, z: 138, r: 38,
    lore: 'The great lens faces down. Its makers spent their last summer watching the gardens from above.' },
  { name: 'Aurora Crown', x: 12, y: 56, z: -296, r: 43,
    lore: 'Your reflection multiplies across a hundred mirrors. Each one once guided a flock home.' },
  { name: 'Leviathan Grave', x: -294, y: -49, z: 14, r: 46,
    lore: 'The giant was a ferry. Inside its ribs sit a thousand empty seed trays, their latches open.' },
  { name: 'Ember Caldera', x: 37, y: 19, z: 294, r: 42,
    lore: 'Warm ash lifts from the vents. Beneath it, the first green shoot has already broken through.' },
  { name: 'Sunken Palace', x: 296, y: -34, z: 22, r: 44,
    lore: 'The throne holds a charging cradle just your size. Someone waited here until the last light went out.' },
]

export function floor(x: number, z: number) {
  for (const site of sites) {
    if (Math.hypot(x - site.x, z - site.z) <= site.r) return site.y
  }
  return -72
}

export interface Frame {
  x: number
  y: number
  z: number
  target: number
  goalY: number
  action: string
  distance: number
  /** Signed radians relative to the camera. Positive is right. */
  bearing: number
  restored: ReadonlySet<number>
  complete: boolean
  coop: boolean
  ultra: boolean
  message: string
  inRange: boolean
}

export const sceneNames = ['nursery', 'orchard', 'reef', 'archive', 'spires', 'cathedral', 'fen',
  'observatory', 'crown', 'grave', 'caldera', 'palace']

export function availableSites(restored: ReadonlySet<number>) {
  if (!restored.has(0)) return [0]
  for (let start = 0; start < sites.length; start += 4) {
    const pending = [start, start + 1, start + 2, start + 3].filter(i => !restored.has(i))
    if (pending.length) return pending
  }
  return [0]
}
