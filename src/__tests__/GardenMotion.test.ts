import { InstancedMesh, Scene, Vector3 } from 'three'
import { expect, it } from 'vitest'
import { GardenMotion } from '../pollen/GardenMotion'
import { sites } from '../pollen/map'

it('replays each garden at the same pose after a backward HyperFrames seek', () => {
  const scene = new Scene()
  const motion = new GardenMotion(scene)
  for (const [index, site] of sites.entries()) {
    const camera = new Vector3(site.x, site.y + 4, site.z + 9)
    const group = scene.children[index]
    const bodies = group.children[0] as InstancedMesh
    const sample = (time: number) => {
      motion.seek(time, camera, new Set([index]), false)
      expect(group.visible).toBe(true)
      return bodies.instanceMatrix.array.slice()
    }
    const first = sample(3.5)
    expect(first.every(Number.isFinite)).toBe(true)
    expect(sample(11)).not.toEqual(first)
    expect(sample(3.5)).toEqual(first)
  }
  motion.seek(3.5, new Vector3(), new Set(), true)
  expect(scene.children.every(group => !group.visible)).toBe(true)
})
