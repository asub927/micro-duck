import { build } from 'vite'
import { copyFile } from 'node:fs/promises'

// Keep the original library modules local and separate from the composition.
await build({
  configFile: false,
  root: 'hyperframes',
  base: './',
  build: {
    outDir: 'dist', target: 'es2022', modulePreload: false,
    rollupOptions: {
      external: ['three'],
      output: { paths: { three: './three.module.min.js' } },
    },
  },
})
for (const file of ['three.core.min.js', 'three.module.min.js']) {
  await copyFile('node_modules/three/build/' + file, 'hyperframes/dist/assets/' + file)
}
await copyFile('node_modules/gsap/dist/gsap.min.js', 'hyperframes/dist/assets/gsap.min.js')
