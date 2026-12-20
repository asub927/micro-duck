import * as T from 'three'
import { World } from '../src/pollen/World'
import { sites } from '../src/pollen/map'

const scene = new T.Scene()
const world = new World(scene)
const camera = new T.PerspectiveCamera(54, 16/9, .12, 820)
const renderer = new T.WebGLRenderer({canvas: document.querySelector('canvas')!, antialias: true})
renderer.toneMapping = T.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.18
const focus = new T.Vector3()
const restored = new Set<number>()

// Each garden gets a six-second approach with a pulse at second two.
// Both playback and arbitrary HyperFrames seeks run the real world code.
function draw(seconds: number) {
  const time = T.MathUtils.clamp(seconds, 0, sites.length * 6 - .001)
  const index = Math.floor(time / 6)
  const local = time - index * 6
  const site = sites[index]
  restored.clear()
  if (local >= 2) restored.add(index)
  world.bloom(index, index * 6 + 2)
  focus.set(site.x, site.y + 1.65, site.z)
  const u = T.MathUtils.smoothstep(local, 0, 6)
  camera.position.set(site.x + 5 - 8*u, site.y + 5.5 - 2*u, site.z + 14 - 5*u)
  camera.lookAt(focus)
  world.update(time, focus, restored, true, false, camera.position)
  renderer.render(scene, camera)
}

Object.assign(window, { drawGarden: draw })
window.addEventListener('hf-seek', event => draw((event as CustomEvent<{time: number}>).detail.time))
draw(0)
