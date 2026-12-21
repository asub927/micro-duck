import { runCourse } from './course.mjs'
import { chromium } from 'playwright'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ['--enable-unsafe-swiftshader'],
})
try {
  const page = await browser.newPage({viewport:{width:800,height:500}, deviceScaleFactor:.5})
  page.setDefaultTimeout(60000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  await page.goto(process.env.GAME_URL || 'http://127.0.0.1:5173/')
  await page.locator('.pollen-title').waitFor()
  await page.keyboard.press('Enter')
  const state = () => page.evaluate(() => window.__pollen.state())
  const scene = async (name, index) => {
    await page.evaluate(name => window.__pollen.scene(name), name)
    await page.waitForFunction(index => window.__pollen.state().target === index, index)
  }
  await scene('orchard',1)
  await page.keyboard.press('e')
  await runCourse(page)
  assert.deepEqual((await state()).restored,[1])
  await page.keyboard.press('e')
  await page.waitForSelector('.course-hud')
  await page.keyboard.press('Escape')
  assert.deepEqual((await state()).restored,[1])
  await scene('reef',2)
  await page.keyboard.press('e')
  await runCourse(page)
  assert.deepEqual((await state()).restored,[1,2])
  await scene('cathedral',5)
  await page.keyboard.press('e')
  assert.match((await state()).message,/Move closer/)
  assert.deepEqual((await state()).restored,[1,2])
  await scene('nursery',0)
  await page.keyboard.down('s')
  await page.waitForFunction(() => window.__pollen.state().z > 9)
  await page.keyboard.up('s')
  assert.equal((await state()).grounded,true)
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.__pollen.state().y > 2)
  await page.keyboard.up('Space')
  assert.equal((await state()).wings,true)
  assert.deepEqual(errors,[])
  console.log('Out-of-order pulses, repeat pulse, trial range, rocky edge and takeoff passed')
} finally {
  await browser.close()
}
