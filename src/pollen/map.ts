export const sites = [
  { name: 'Golden Nursery', x: 0, y: 0, z: 0, r: 16,
    lore: 'Your chest opens at the sound of the flower. Inside, three empty chambers are lined with gold dust.' },
  { name: 'Wind Orchard', x: 9, y: 16, z: -51, r: 19,
    lore: 'The orchard kept a record of each passing flock. In the final season, a single pair of metal feet crossed the landing pad.' },
  { name: 'Bell Reef', x: -43, y: -16, z: -24, r: 18,
    lore: 'The bells still play a recording from the flood. A child asks if the little bird can swim. Someone laughs and says, “It can now.”' },
  { name: 'Deep Archive', x: 48, y: -32, z: -14, r: 19,
    lore: 'A blueprint bears your serial number. Beneath it, in small handwriting, “When the water settles, carry the gardens back to the sun.”' },
]

export function floor(x: number, z: number) {
  let height = -55
  for (const site of sites) {
    const edge = Math.hypot(x - site.x, z - site.z) - site.r
    if (edge < 4) height = Math.max(height, site.y - Math.max(0, edge) * (site.y + 55) / 4)
  }
  return height
}

export interface Frame {
  x: number
  y: number
  z: number
  target: number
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
