import { expect, it } from 'vitest'
import { Scene, Vector3 } from 'three'
import { Flyer } from '../pollen/Flight'
import { availableSites, sites } from '../pollen/map'
import { Trials } from '../pollen/Trials'
import { gardenSolids } from './gardenSolids'

it('accepts a pulse at a distant bell before the central chapter is complete', () => {
  const trials = new Trials(new Scene())
  const bell = trials.goal(5)!
  const player = { position: new Vector3(bell.x, bell.y, bell.z), grounded: false }
  trials.update(.02, availableSites(new Set([0])), [player])
  trials.pulse(5, player)
  expect(trials.goal(5)?.action).toContain('middle bell')
})

it('continues beating both wings during sustained forward flight without holding rise', () => {
  const player = new Flyer(new Scene(), 0)
  player.place(0, 74, 0)
  const wings = player.duck.root.getObjectByName('flight-wings')!
  const samples = wings.children.map(() => [] as number[])
  const keys = new Set(['KeyW'])
  for (let i = 0; i < 180; i++) {
    player.update(1/60, keys, 0, i/60)
    if (i >= 120) wings.children.forEach((side, j) => samples[j].push(side.children.find(child => child.type === 'Group')!.rotation.z))
  }
  for (const values of samples) expect(Math.max(...values) - Math.min(...values)).toBeGreaterThan(.8)
})

it('keeps walkers grounded around the rocky perimeter until explicit lift', () => {
  const player = new Flyer(new Scene(), 0, gardenSolids())
  const keys = new Set(['KeyS'])
  for (const site of sites) {
    for (let i=0;i<24;i++) {
      const a = i*Math.PI/12
      player.place(site.x+Math.sin(a)*site.r*.40, site.y+.06, site.z+Math.cos(a)*site.r*.40)
      for(let j=0;j<105;j++) {
        player.update(.05,keys,a,j*.05)
        if (!player.grounded) throw new Error(`${site.name} lost ground at angle ${i}, frame ${j}, height ${player.position.y}`)
      }
    }
  }
}, 20000)
