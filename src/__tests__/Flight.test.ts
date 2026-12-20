import { describe, expect, it } from 'vitest'
import { Scene, Vector3 } from 'three'
import { Flyer, waterLevel } from '../pollen/Flight'
import { floor, sites } from '../pollen/map'

function fly(duck: Flyer, seconds: number, ...codes: string[]) {
  const held = new Set(codes)
  for (let i = 0; i < seconds * 60; i++) duck.update(1 / 60, held, 0, i / 60)
}

describe('Last Pollinator traversal', () => {
  it('launches, brakes in midair, then lands back on the nursery', () => {
    const duck = new Flyer(new Scene(), 0)
    fly(duck, 1, 'Space')
    expect(duck.position.y).toBeGreaterThan(5)
    fly(duck, 1)
    expect(duck.velocity.length()).toBeLessThan(0.1)
    fly(duck, 2, 'ShiftLeft')
    expect(duck.grounded).toBe(true)
    expect(duck.position.y).toBeCloseTo(0, 0)
  })

  it('can cross the waterline in both directions over the open sea', () => {
    const duck = new Flyer(new Scene(), 0)
    duck.place(-25, 3, 20)
    fly(duck, 2, 'ShiftLeft')
    expect(duck.position.y).toBeLessThan(waterLevel)
    fly(duck, 3, 'Space')
    expect(duck.position.y).toBeGreaterThan(waterLevel)
  })

  it.each(sites)('lands at $name without sinking through the platform', site => {
    const duck = new Flyer(new Scene(), 0)
    expect(floor(site.x, site.z)).toBe(site.y)
    duck.place(site.x, site.y + 5, site.z)
    fly(duck, 2, 'ShiftLeft')
    expect(duck.position.y).toBeCloseTo(site.y, 0)
    expect(duck.grounded).toBe(true)
  })

  it('keeps player inputs independent', () => {
    const scene = new Scene()
    const solo = new Flyer(scene, 0)
    const partner = new Flyer(scene, 1)
    fly(solo, 1, 'KeyW', 'ArrowRight')
    fly(partner, 1, 'KeyW', 'ArrowRight')
    expect(solo.position.x).toBe(0)
    expect(solo.position.z).toBeLessThan(3)
    expect(partner.position.x).toBeGreaterThan(5)
    expect(partner.position.z).toBe(7)
  })
})

it('can fly the complete route using only movement controls', () => {
  const duck = new Flyer(new Scene(), 0)
  const route = [1, 2, 3, 0]
  for (const index of route) {
    const goal = sites[index]
    // Climb above every island, line up over the bloom, then dive.
    for (let frame = 0; frame < 1800; frame++) {
      const keys = new Set<string>()
      const dx = goal.x - duck.position.x
      const dz = goal.z - duck.position.z
      if (Math.hypot(dx, dz) < 1.5 && duck.grounded && Math.abs(duck.position.y - goal.y) < 0.2) break
      if (Math.hypot(dx, dz) < 1.5) keys.add('ShiftLeft')
      else if (duck.position.y < 21) keys.add('Space')
      else {
        if (Math.abs(dx - duck.velocity.x / 6) > 0.5) keys.add(dx > 0 ? 'KeyD' : 'KeyA')
        if (Math.abs(dz - duck.velocity.z / 6) > 0.5) keys.add(dz > 0 ? 'KeyS' : 'KeyW')
      }
      duck.update(1 / 60, keys, 0, frame / 60)
    }
    expect(duck.position.distanceTo(new Vector3(goal.x, goal.y, goal.z)), goal.name).toBeLessThan(2)
  }
})
