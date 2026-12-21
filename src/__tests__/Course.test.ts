import { expect, it } from 'vitest'
import { Course, hidden } from '../pollen/Course'
import { sites } from '../pollen/map'

const silent = () => {}

it.each(sites.map((s,i) => [s.name,i] as const))('clears %s with run and jump alone', (_,index) => {
  const course = new Course(index,false,silent)
  const runner = course.runners[0]
  let target = 0
  for (let frame = 0; frame < 6000 && !course.won; frame++) {
    const keys = new Set<string>()
    const pad = course.pads[runner.pad]
    if (pad) target = runner.pad+1
    if (course.pads[target]?.kind === 'S' && runner.vy > 14) target++
    if (runner.x + runner.vx*.05 < course.pads[target].x) keys.add('KeyD')
    if (pad && runner.x >= pad.x+.3) keys.add('Space')
    course.update(.02,keys)
  }
  expect(course.pollen).toBe(3)
  expect(course.won).toBe(true)
})

it('does not allow pulses or held jump to fly through a course', () => {
  const course = new Course(0,false,silent)
  const keys = new Set(['Space','KeyE'])
  for (let i=0; i<100; i++) course.update(.02,keys)
  expect(course.runners[0].pad).toBe(0)
  expect(course.won).toBe(false)
})

it('shares the checkpoint and returns a fallen partner there', () => {
  const course = new Course(0,true,silent)
  const pod = course.pads.find(p => p.kind === 'P')!
  Object.assign(course.runners[0], {x:pod.x,y:pod.y+.01,vy:-2,pad:-1})
  course.update(.02,new Set())
  expect(course.pollen).toBe(1)
  expect(course.runners[1].x).toBe(pod.x)
  course.runners[1].pad = -1
  course.runners[1].y = -12
  course.update(.02,new Set())
  expect(course.runners[1].pad).toBe(course.checkpoint)
  expect(course.pollen).toBe(1)
})

it('bounces off a shell from above and removes the beetle', () => {
  const course = new Course(0,false,silent)
  const pad = course.pads.find(p => p.beetle)!
  const r = course.runners[0]
  Object.assign(r, {pad:-1,x:pad.x+Math.sin(pad.x)*1.55,y:pad.y+1.01,vy:-6})
  course.update(.02,new Set())
  expect(pad.beetle).toBe(false)
  expect(r.vy).toBeGreaterThan(0)
})

it('drops a stalled duck and brings the ledge back', () => {
  const course = new Course(3,false,silent)
  const pad = course.pads.find(p => p.kind === 'F')!
  const r = course.runners[0]
  Object.assign(r, {pad:-1,x:pad.x,y:pad.y+.01,vy:-2})
  for (let i=0;i<65;i++) course.update(.02,new Set())
  expect(hidden(pad)).toBe(true)
  expect(r.vy).toBeLessThan(0)
  for (let i=0;i<100;i++) course.update(.02,new Set())
  expect(hidden(pad)).toBe(false)
  expect(r.pad).toBe(0)
})
