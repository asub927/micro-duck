import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdir } from 'node:fs/promises'

const shots = process.env.GAME_SHOTS
if (shots) await mkdir(shots, {recursive:true})
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: ['--enable-unsafe-swiftshader'] })
try {
  const page = await browser.newPage({viewport:{width:800,height:500}})
  page.setDefaultTimeout(90000)
  const errors = []
  page.on('pageerror', e => errors.push(e.message))
  page.on('console', msg => { if(msg.type()==='error' && /WebGL|THREE|shader/i.test(msg.text())) errors.push(msg.text()) })
  await page.goto(process.env.GAME_URL || 'http://127.0.0.1:5173/')
  await page.locator('.pollen-title').waitFor()
  await page.keyboard.press('Enter')
  const state = () => page.evaluate(() => window.__pollen.state())
  const shot = async name => {
    assert.deepEqual(errors, [])
    const {x,y,z,cameraY,wings,grounded} = await state()
    console.log(name, {x,y,z,cameraY,wings,grounded})
    if (shots) await page.screenshot({path:shots+'/'+name+'.jpg',quality:90})
  }
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.__pollen.state().y > 4)
  await page.keyboard.up('Space')
  await shot('launch')
  assert.equal((await state()).wings,true)
  await page.evaluate(() => window.__pollen.scene('coast'))
  await page.waitForFunction(() => window.__pollen.state().x < -25)
  await shot('coast')
  await page.keyboard.down('ShiftLeft')
  await page.waitForFunction(() => window.__pollen.state().y < -4)
  await page.keyboard.up('ShiftLeft')
  await shot('surface')
  await page.keyboard.down('ShiftLeft')
  await page.waitForFunction(() => window.__pollen.state().cameraY < -9)
  await page.keyboard.up('ShiftLeft')
  await shot('dive')
  await page.keyboard.down('Space')
  await page.waitForFunction(() => window.__pollen.state().cameraY > 0)
  await page.keyboard.up('Space')
  await shot('resurface')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
