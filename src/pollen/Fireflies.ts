import * as T from 'three'
import { sites } from './map'

// Each wing hinges around the body's local Z axis. Both wings and the
// trailing sparks share a clock so a paused frame holds the entire flock.
export class Fireflies {
  private readonly wings: T.InstancedMesh
  private readonly sparks: T.Points<T.BufferGeometry, T.ShaderMaterial>
  private readonly pivot = new T.Object3D()
  private readonly origin = new T.Vector3()
  private born = -Infinity
  private readonly reduced = matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(scene: T.Scene) {
    const shape = new T.Shape()
    shape.moveTo(0, 0)
    shape.bezierCurveTo(.3, -.7, 1.2, -.97, 1, -.34)
    shape.quadraticCurveTo(.96, -.06, .57, .07)
    shape.bezierCurveTo(1, .54, .43, .86, 0, 0)
    const wing = new T.ShapeGeometry(shape, 5).rotateX(Math.PI / 2)
    this.wings = new T.InstancedMesh(wing, new T.MeshBasicMaterial({
      side: T.DoubleSide, toneMapped: false,
    }), 32)
    this.wings.frustumCulled = false
    for (let i = 0; i < 32; i++) {
      this.wings.setColorAt(i, new T.Color(i % 6 < 2 ? '#a2fff3' : '#ffdb70'))
    }
    const dust = new T.BufferGeometry()
    dust.setAttribute('position', new T.Float32BufferAttribute(new Float32Array(16 * 12 * 3), 3))
    this.sparks = new T.Points(dust, new T.ShaderMaterial({
      uniforms: { fade: { value: 1 } },
      transparent: true, depthWrite: false, blending: T.AdditiveBlending,
      vertexShader: `
        varying float strength;
        void main() {
          float age = mod(float(gl_VertexID), 12.);
          vec4 view = modelViewMatrix * vec4(position, 1.);
          gl_Position = projectionMatrix * view;
          strength = (1.-age/12.) * smoothstep(.35,1.,-view.z);
          gl_PointSize = clamp((age==0.?340.:55.) * strength / max(.1,-view.z), 1., 128.);
        }`,
      fragmentShader: `
        uniform float fade;
        varying float strength;
        void main() {
          vec2 p = gl_PointCoord * 2. - 1.;
          float r = dot(p,p);
          gl_FragColor = vec4(1.,.61,.14,fade*strength*(.52*exp(-5.*r)+.48*exp(-55.*r)));
        }`,
    }))
    this.sparks.frustumCulled = false
    this.sparks.renderOrder = 3
    scene.add(this.wings, this.sparks)
  }

  bloom(index: number, time: number) {
    const site = sites[index]
    this.origin.set(site.x, site.y + 1.4, site.z)
    this.born = time
  }

  update(time: number, player: T.Vector3, title: boolean) {
    const age = time - this.born
    const burst = !this.reduced && age < 4
    const count = burst ? 16 : title ? 5 : 0
    this.wings.count = count * 2
    this.sparks.geometry.setDrawRange(0, count * 12)
    this.wings.visible = this.sparks.visible = count > 0
    if (!count) return
    this.sparks.material.uniforms.fade.value = title ? 1 : 1 - T.MathUtils.smoothstep(age, 2, 4)
    const points = this.sparks.geometry.attributes.position
    const center = title ? player : this.origin
    const t = this.reduced ? 0 : time
    for (let i = 0; i < count; i++) {
      const phase = i * 2.4
      for (let j = 0; j < 12; j++) {
        const u = title ? t - j * .033 : Math.max(0, age - j * .026 - i * .023)
        const a = phase + u * (title ? .48 : .95)
        const radius = title ? 1.24 + i * .32 : (.8 + i % 5) * (1 - Math.exp(-1.6 * u))
        const height = title ? 1.67 + .64 * Math.sin(a * 1.7) : u * (1 + i % 4 * .42)
        const x = center.x + Math.cos(a) * radius
        const y = center.y + height + .11 * Math.sin(4 * u + phase)
        const z = center.z + Math.sin(a) * radius * (title ? .42 : 1)
        points.setXYZ(i * 12 + j, x, y, z)
        if (j) continue
        const size = title ? .085 : .16 * T.MathUtils.smoothstep(u, 0, .25) * (1 - T.MathUtils.smoothstep(age, 2, 4))
        this.pivot.position.set(x, y, z)
        for (let side = 0; side < 2; side++) {
          const sign = side ? -1 : 1
          this.pivot.scale.set(size, size, size)
          this.pivot.rotation.set(.42, -a, sign * (.48 + .75 * Math.sin(t * 16 + phase)) + side * Math.PI, 'YXZ')
          this.pivot.updateMatrix()
          this.wings.setMatrixAt(i * 2 + side, this.pivot.matrix)
        }
      }
    }
    this.wings.instanceMatrix.needsUpdate = points.needsUpdate = true
  }
}
