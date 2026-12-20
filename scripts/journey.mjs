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
  const page = await browser.newPage({ viewport: { width: 960, height: 600 } })
  page.on('pageerror', err => errors.push(err.message))
  page.on('console', msg => {
    if (msg.type() === 'error' && /WebGL|THREE|shader/i.test(msg.text())) errors.push(msg.text())
  })
  const launch = page.getByRole('button', { name: /Begin expedition|Continue expedition|Resume expedition/i })
  const shot = async name => {
    console.log(name); if (shots) await page.screenshot({ path: `${shots}/${name}.jpg`, quality: 90 })
  }
  const count = async n => {
    await page.locator('.pollen-count').filter({ hasText: `${n} / 4` }).waitFor({ timeout: 5000 })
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
  await count(1)
  await page.keyboard.press('j')
  await page.locator('#pollen-journal').waitFor()
  await page.keyboard.press('Escape')
  await page.reload()
  await launch.click()
  await count(1)
  for (const [name, n] of [['orchard', 2], ['reef', 3], ['archive', 4], ['nursery', 4]]) {
    await page.evaluate(scene => window.__pollen.scene(scene), name)
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
    console.log(name, await page.evaluate(() => window.__pollen.state()))
    await shot(name)
    await page.keyboard.press('e')
    await count(n)
  }
  await page.getByRole('button', { name: /Keep exploring/ }).click({ timeout: 5000 })
  await shot('ending')
  await page.reload()
  await page.getByLabel(/Start fresh/i).check()
  await page.getByLabel('Local co-op').check()
  await page.getByLabel('Ultra detail').check()
  await launch.click()
  await page.locator('.pollen-second-keys').waitFor()
  await count(0)
  await page.keyboard.press(',')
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
