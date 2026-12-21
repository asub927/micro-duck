import { runCourse } from './course.mjs'
// Run against a Vite dev server so the test can use its named scene controls.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { mkdir } from 'node:fs/promises'

const url = process.env.GAME_URL ?? 'http://127.0.0.1:5173/'
const shots = process.env.GAME_SHOTS
if (shots) await mkdir(shots, { recursive: true })
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
const errors = []
try {
  const page = await browser.newPage({ viewport: { width: 800, height: 500, }, deviceScaleFactor: 0.65 })
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => {
    if (msg.type() === 'error' && /WebGL|THREE|shader/i.test(msg.text())) errors.push(msg.text())
  })
  const launch = page.getByRole('button', { name: /Begin expedition|Continue expedition|Resume expedition/i })
  const shot = async name => {
    console.log(name); if (shots) await page.screenshot({ path: `${shots}/${name}.jpg`, quality: 90 })
  }
  const count = async n => {
    await page.locator('.pollen-count').filter({ hasText: `${n} / 12` }).waitFor({ timeout: 15000 })
  }
  await page.goto(url)
  await launch.waitFor()
  await shot('title')
  await page.keyboard.press('Enter')
  await count(0)
  await shot('spawn')
  await page.keyboard.down('w')
  await page.waitForFunction(() => window.__pollen.state().z < 6, null, { timeout: 15000 })
  await page.keyboard.up('w')
  await page.keyboard.press('e')
  await page.waitForSelector('.course-hud')
  assert.deepEqual(await page.evaluate(() => window.__pollen.state().restored), [])
  await page.keyboard.down('d')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.__pollen.state().course.runners[0].y > 1)
  await page.keyboard.up('Space')
  await page.keyboard.up('d')
  await shot('jump')
  await page.keyboard.press('Escape')
  await page.waitForSelector('.course-hud', {state:'hidden'})
  await count(0)
  await page.keyboard.press('e')
  await runCourse(page)
  await count(1)
  await page.keyboard.press('j')
  await page.locator('#pollen-journal').waitFor()
  await page.keyboard.press('Escape')
  await page.reload()
  await launch.waitFor()
  await page.keyboard.press('Enter')
  await count(1)
  for (const [name, n] of [['orchard', 2], ['reef', 3], ['archive', 4]]) {
    await page.evaluate(scene => window.__pollen.scene(scene), name)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    console.log(name, await page.evaluate(() => window.__pollen.state()))
    await shot(name)
    await page.keyboard.press('e')
    await runCourse(page)
    await count(n)
  }
  // Check that the original ending now opens chapter two, even with an old completed save.
  const resume = async (restored, solved, complete = false) => {
    await page.evaluate(data => localStorage.setItem('microduck.pollen.progress.v1', JSON.stringify(data)),
      { restored, solved, complete })
    await page.reload()
    await launch.waitFor()
    await page.keyboard.press('Enter')
    await count(restored.length)
  }
  await resume([0, 1, 2, 3], [], true)
  await page.evaluate(() => window.__pollen.scene('spires'))
  await page.waitForFunction(() => window.__pollen.state().target === 4)
  await page.keyboard.press('e')
  await count(4)
  assert.match((await page.evaluate(() => window.__pollen.state())).goal.action, /hoop/)
  await shot('spires')
  await page.keyboard.press('j')
  await page.locator('.pollen-chart').waitFor()
  await shot('chart')
  await page.keyboard.press('Escape')
  // Trial mechanics run independently in Trials.test.ts. Resume at the final flower.
  await resume(Array.from({ length: 11 }, (_, i) => i), [4,5,6,7,8,9,10,11])
  await page.evaluate(() => window.__pollen.scene('palace'))
  await page.waitForFunction(() => window.__pollen.state().inRange)
  await shot('palace')
  await page.keyboard.press('e')
  await runCourse(page)
  await count(12)
  await page.evaluate(() => window.__pollen.scene('nursery'))
  await page.keyboard.press('e')
  await page.getByRole('button', { name: /Keep exploring/ }).click({ timeout: 15000 })
  await shot('ending')
  await page.reload()
  await page.getByLabel(/Start fresh/i).check()
  await page.getByLabel('Local co-op').check()
  await page.getByLabel('Ultra detail').check()
  await launch.press('Enter')
  await page.locator('.pollen-second-keys').waitFor()
  await count(0)
  await page.keyboard.press(',')
  await runCourse(page,true)
  await count(1)
  await page.keyboard.down('ArrowRight')
  await page.waitForFunction(() => window.__pollen.state().players[1][0] > 3, null, { timeout: 15000 })
  await page.keyboard.up('ArrowRight')
  await shot('coop')
  await page.keyboard.press('r')
  await page.waitForFunction(() => window.__pollen.state().players[1][0] < 2)
  await page.goto(new URL('?classic', url).href)
  await page.getByText('Robotics Pavilion', { exact: true }).first().waitFor({ state: 'attached' })
  assert.deepEqual(errors, [])
  console.log('Journey passed')
} finally {
  if (errors.length) console.error(errors)
  await browser.close()
}
