// Drive the live course at fixed steps between renders for slow software WebGL.
export async function runCourse(page, second = false) {
  await page.waitForSelector('.course-hud')
  await page.evaluate(second => {
    const course = window.__pollen.state().course
    const runner = course.runners[Number(second)]
    let target = 0
    for (let frame=0; frame<6000 && !course.won; frame++) {
      const pad = course.pads[runner.pad]
      if (pad) target = runner.pad + 1
      if (course.pads[target]?.kind === 'S' && runner.vy > 14) target++
      const keys = new Set()
      if (pad && runner.x >= pad.x + .3) keys.add(second ? 'Slash' : 'Space')
      if (runner.x + runner.vx*.05 < course.pads[target].x) keys.add(second ? 'ArrowRight' : 'KeyD')
      course.update(.02,keys)
    }
    if (!course.won) throw new Error('Course stalled at ' + runner.x)
  }, second)
  await page.waitForSelector('.course-hud', {state:'hidden'})
}
