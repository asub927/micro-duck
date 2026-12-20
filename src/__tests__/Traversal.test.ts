import { gardenSolids } from './gardenSolids'
import { expect, it } from 'vitest'
import { Box3, Scene, Vector3 } from 'three'
import { Flyer, waterLevel } from '../pollen/Flight'

it('stops walking at the solid nursery flower', () => {
  const player = new Flyer(new Scene(), 0, gardenSolids())
  for (let i=0;i<160;i++) player.update(1/60, new Set(['KeyW']), 0, i/60)
  expect(player.position.z).toBeGreaterThan(1.5)
})

it('deploys visible flight surfaces on takeoff', () => {
  const player = new Flyer(new Scene(), 0)
  const wings = player.duck.root.getObjectByName('flight-wings')!
  expect(wings.visible).toBe(false)
  for (let i=0;i<60;i++) player.update(1/60, new Set(['Space']), 0, i/60)
  expect(wings.visible).toBe(true)
  const span = () => {
    player.duck.root.updateMatrixWorld(true)
    return new Box3().setFromObject(wings, true).getSize(new Vector3()).x
  }
  const flight = span()
  expect(flight).toBeGreaterThan(2.5)
  player.place(-29, waterLevel - 4, 10)
  for (let i=0;i<60;i++) player.update(1/60, new Set(['ShiftLeft']), 0, i/60)
  expect(span()).toBeLessThan(flight * .75)
  expect(player.duck.bodyTiltPivot.rotation.x).toBeGreaterThan(.75)
})

it('coasts to the water surface when the dive key is released near it', () => {
  const player = new Flyer(new Scene(), 0)
  player.place(-29,waterLevel - 1.6,10)
  for (let i=0;i<180;i++) player.update(1/60,new Set(),0,i/60)
  expect(player.position.y).toBeGreaterThan(waterLevel - 1)
})
