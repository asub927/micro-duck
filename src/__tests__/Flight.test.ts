import { describe, expect, it } from 'vitest'
import { Scene, Vector3 } from 'three'
import { Flyer, waterLevel } from '../pollen/Flight'
import { floor, sites, worldRadius, maxAltitude, minAltitude } from '../pollen/map'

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
    expect(solo.position.z).toBeLessThan(4)
    expect(partner.position.x).toBeGreaterThan(4.5)
    expect(partner.position.z).toBe(7)
  })
})

it('can fly the complete route using only movement controls', () => {
  const duck = new Flyer(new Scene(), 0)
  const route = [...sites.slice(1).map((_, i) => i+1), 0]
  for (const index of route) {
    const goal = sites[index]
    // Climb above every island, line up over the bloom, then dive.
    for (let frame = 0; frame < 3600; frame++) {
      const keys = new Set<string>()
      const dx = goal.x - duck.position.x
      const dz = goal.z - duck.position.z
      if (Math.hypot(dx, dz) < 1.5 && duck.grounded && Math.abs(duck.position.y - goal.y) < 0.2) break
      if (Math.hypot(dx, dz) < 1.5) keys.add('ShiftLeft')
      else if (duck.position.y < 64) keys.add('Space')
      else {
        if (Math.abs(dx - duck.velocity.x / 6) > 0.5) keys.add(dx > 0 ? 'KeyD' : 'KeyA')
        if (Math.abs(dz - duck.velocity.z / 6) > 0.5) keys.add(dz > 0 ? 'KeyS' : 'KeyW')
      }
      duck.update(1 / 60, keys, 0, frame / 60)
    }
    expect(duck.position.distanceTo(new Vector3(goal.x, goal.y, goal.z)), goal.name).toBeLessThan(2)
  }
})

it('keeps a walking duck on the island until intentional takeoff', () => {
  const duck = new Flyer(new Scene(), 0)
  fly(duck, 10, 'KeyS')
  expect(duck.position.z).toBeLessThanOrEqual(sites[0].r)
  expect(duck.grounded).toBe(true)
})

it('plants alternating feet during forward travel', () => {
  const duck = new Flyer(new Scene(), 0)
  fly(duck, .25, 'KeyW')
  const planted = [0, 0]
  const feet = [duck.duck.leftLeg.anklePitch, duck.duck.rightLeg.anklePitch]
  const last = feet.map(foot => foot.getWorldPosition(new Vector3()))
  for (let frame=0;frame<60;frame++) {
    fly(duck, 1/60, 'KeyW')
    feet.forEach((foot,i) => {
      const now = foot.getWorldPosition(new Vector3())
      if (now.distanceTo(last[i]) < .009) planted[i]++
      last[i].copy(now)
    })
  }
  expect(Math.min(...planted)).toBeGreaterThan(12)
})

it('extends the expedition beyond the four starting gardens', () => {
  expect(sites.length).toBeGreaterThanOrEqual(12)
  expect(Math.max(...sites.map(s => Math.hypot(s.x,s.z)))).toBeGreaterThan(250)
})

it.each([0, 1])('keeps flyer %i within the visible perimeter and altitude limits', id => {
  const duck = new Flyer(new Scene(), id)
  duck.place(250, 80, 250)
  fly(duck, 2, ...(id ? ['ArrowRight','ArrowDown','Slash'] : ['KeyD','KeyS','Space']))
  expect(Math.hypot(duck.position.x, duck.position.z)).toBeCloseTo(worldRadius)
  expect(duck.position.y).toBe(maxAltitude)
  expect(duck.velocity.length()).toBeLessThan(.001)
  fly(duck, 18, id ? 'Period' : 'ShiftLeft')
  expect(duck.position.y).toBe(minAltitude)
  expect(duck.velocity.y).toBe(0)
})
