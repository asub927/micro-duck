import { gardenSolids } from './gardenSolids'
import { Scene } from 'three'
import { expect, it } from 'vitest'
import { Flyer } from '../pollen/Flight'
import { Trials } from '../pollen/Trials'
import { sites, availableSites } from '../pollen/map'

it('keeps every unrestored field active for existing saves', () => {
  expect(availableSites(new Set([0,1,2,3]))).toEqual([4,5,6,7,8,9,10,11])
  expect(availableSites(new Set(sites.map((_,i) => i)))).toEqual([0])
})

// Approach each trial from above its first checkpoint, then fly or walk
// the entire sequence with movement inputs and ordinary interaction ranges.
const solids = gardenSolids()

it.each(sites.slice(4).map((site,i) => [site.name, i+4] as const))('can navigate the trial at %s', (_,index) => {
  const scene = new Scene()
  const player = new Flyer(scene, 0, solids)
  const trials = new Trials(scene)
  const first = trials.goal(index)!
  player.place(first.x, first.y + 5, first.z)
  const step = 1/50
  // Navigate the gaps between the ribs of the ferry and the palace colonnade.
  const detours: Record<number, number[][]> = index === 11
    ? { 2: [[-9,13.3]], 19: [[10,-4],[17,-4]] }
    : index === 9 ? { 13: [[6,9],[13,9]], 27: [[13,9],[27,9]] } : {}
  for (let frame = 0; frame < 50 * 90; frame++) {
    const goal = trials.goal(index)
    if (!goal) break
    const held = new Set<string>()
    const {position,velocity} = player
    const site = sites[index]
    const path = detours[goal.x - site.x]
    const via = path?.[0]
    const dx = (via ? site.x + via[0] : goal.x) - position.x
    const dz = (via ? site.z + via[1] : goal.z) - position.z
    if (via && Math.hypot(dx,dz) < .55) path.shift()
    const dy = goal.y - position.y
    const groundGoal = goal.y === sites[index].y
    const stopping = player.grounded ? .06 : .145
    if (Math.abs(dx - velocity.x * stopping) > .35) held.add(dx > 0 ? 'KeyD' : 'KeyA')
    if (Math.abs(dz - velocity.z * stopping) > .35) held.add(dz > 0 ? 'KeyS' : 'KeyW')
    if (groundGoal || dy - velocity.y * .14 < -.3) held.add('ShiftLeft')
    else if (dy - velocity.y * .14 > .3) held.add('Space')
    player.update(step, held, 0, step * frame)
    trials.update(step, [index], [player])
    if (frame % 10 === 0 && Math.hypot(dx,dy,dz) < 3) trials.pulse(index,player)
  }
  expect(trials.goal(index), JSON.stringify(player.position)).toBeNull()
})
