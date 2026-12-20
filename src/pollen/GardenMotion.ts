import * as T from 'three'
import { sites } from './map'

const turn = Math.PI * 2
// Creature, wing colour, trailing light, wingspan scale, flock size, orbital period.
const habitats = [
  ['swallow', '#fff4bd', '#ffae29', .56, 9, 17],
  ['swallow', '#ffdfef', '#ff739b', .88, 14, 13],
  ['ray', '#a2fff9', '#0dcedf', .95, 7, 22],
  ['jelly', '#ffd7a4', '#ff8744', .64, 13, 38],
  ['swallow', '#fff1cc', '#ff913b', 1.18, 11, 18],
  ['jelly', '#e1d8ff', '#9173ff', 1.12, 9, 43],
  ['lantern', '#fcff9a', '#9fed36', .68, 23, 37],
  ['ray', '#c1f5ff', '#73a4ff', 1.52, 6, 25],
  ['ray', '#b5ffed', '#44edb5', 2.12, 8, 21],
  ['ray', '#c6fff0', '#44daca', 2.65, 5, 34],
  ['lantern', '#ffeb76', '#ff481a', .96, 22, 23],
  ['jelly', '#ffedc7', '#ffa763', 1.35, 12, 39],
] as const

type Species = typeof habitats[number][0]

// Low-poly folded wings, or a scalloped bell with tapering streamers.
// Negative Z points forward. The last component controls the luminous rim.
function silhouette(kind: Species) {
  const vertices: number[] = []
  const triangle = (...points: number[][]) => points.forEach(p => vertices.push(...p))
  if (kind === 'ray' || kind === 'swallow') {
    const ray = kind === 'ray'
    for (const side of [-1, 1]) {
      const nose = [0, 0, -.68, 1]
      const ridge = [0, .14, -.12, .45]
      const shoulder = [side * (ray ? .44 : .19), .03, -.27, .18]
      const tip = [side, .12, ray ? .22 : -.46, 1]
      const elbow = [side * .48, .04, ray ? .31 : .08, .3]
      const back = [0, 0, .43, .2]
      triangle(nose, ridge, shoulder)
      triangle(shoulder, ridge, elbow)
      triangle(shoulder, elbow, tip)
      triangle(elbow, ridge, back)
      triangle(back, ridge, [side * (ray ? .025 : .23), .11, ray ? 1.63 : .87, 1])
      if (ray) triangle(nose, shoulder, [side * .24, .08, -.65, .9])
    }
  } else {
    const jelly = kind === 'jelly'
    const ring = (i: number, r: number, y: number, glow: number) =>
      [Math.cos(i * turn / 12) * r, y, Math.sin(i * turn / 12) * r, glow]
    for (let i = 0; i < 12; i++) {
      const a = ring(i, .38, .23, .22), b = ring(i + 1, .38, .23, .22)
      const hem = (j: number) => ring(j, jelly ? .54 : .24, jelly ? -.09 + .08 * (j % 2) : -.39, 1)
      triangle([0, .52, 0, 1], a, b)
      triangle(a, b, hem(i))
      triangle(b, hem(i + 1), hem(i))
      triangle(hem(i), hem(i + 1), [0, -.24, 0, .9])
      if (jelly && i % 2 === 0 || !jelly && i === 0) {
        for (let j = 0; j < 8; j++) {
          const end = (k: number, offset: number) => ring(i + offset, jelly ? .32 : .08, -.15 - k * (.14 + .035 * (i % 3)), .88)
          triangle(end(j, 0), end(j, .4), end(j + 1, 0))
          triangle(end(j, .4), end(j + 1, .4), end(j + 1, 0))
        }
      }
    }
  }
  const data = new T.InterleavedBuffer(new Float32Array(vertices), 4)
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.InterleavedBufferAttribute(data, 3, 0))
  geo.setAttribute('rim', new T.InterleavedBufferAttribute(data, 1, 3))
  return geo
}

function procession(index: number) {
  const [kind, pearl, tint, size, count, period] = habitats[index]
  const floats = kind === 'jelly' || kind === 'lantern'
  const uniforms = {
    time: { value: 0 }, tint: { value: new T.Color(tint) }, pearl: { value: new T.Color(pearl) },
    fade: { value: 1 },
  }
  const bodies = new T.InstancedMesh(silhouette(kind), new T.ShaderMaterial({
    uniforms, side: T.DoubleSide, transparent: true, depthWrite: false, forceSinglePass: true,
    vertexShader: `
      attribute float rim;
      varying float light, alpha;
      uniform float time;
      void main(){
        vec3 p = position;
        float phase = time * ${kind === 'swallow' ? '7.4' : '2.8'} + float(gl_InstanceID)*2.4;
        ${floats ? `
          p.xz *= 1. + .12*sin(phase+p.y*3.);
          p.x += max(-p.y,0.)*.18*sin(phase+p.y*4.);
        ` : `
          p.y += pow(abs(p.x),1.55)*.56*sin(phase-abs(p.x)*1.8);
          p.x *= 1.-.11*abs(sin(phase));
          p.x += max(0.,p.z-.5)*.15*sin(phase-p.z);
        `}
        vec4 v = modelViewMatrix*instanceMatrix*vec4(p,1.);
        light = rim;
        alpha = smoothstep(1.2,3.6,-v.z);
        gl_Position = projectionMatrix*v;
      }`,
    fragmentShader: `
      uniform vec3 pearl,tint;
      uniform float fade;
      varying float light,alpha;
      void main(){
        gl_FragColor=vec4(mix(tint,pearl,light),alpha*fade*(.54+.46*light));
        #include <colorspace_fragment>
      }`,
  }), count)
  bodies.frustumCulled = false
  const trails = new T.BufferGeometry()
  const points = new T.BufferAttribute(new Float32Array(count * 20 * 3), 3)
  trails.setAttribute('position', points)
  const sparks = new T.Points(trails, new T.ShaderMaterial({
    uniforms, transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      varying float energy;
      void main(){
        float j=mod(float(gl_VertexID),20.);
        vec4 v=modelViewMatrix*vec4(position,1.);
        energy=(1.-j/20.)*smoothstep(1.2,3.6,-v.z);
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((j==0.?1650.:120.)*${size.toFixed(2)}*energy/max(.1,-v.z),1.,190.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      uniform float fade;
      varying float energy;
      void main(){
        float r=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4(tint,fade*energy*(.53*exp(-5.*r*r)+.35*exp(-68.*r*r)));
        #include <colorspace_fragment>
      }`,
  }))
  sparks.frustumCulled = false
  const pivot = new T.Object3D()
  const radius = sites[index].r
  const group = new T.Group()
  group.add(bodies, sparks)
  function seek(time: number, fade: number, awake: boolean) {
    uniforms.time.value = time
    uniforms.fade.value = fade
    for (let i = 0; i < count; i++) {
      const phase = i * 2.4
      const r = 4 + (radius * .73 - 4) * ((i * .618) % 1)
      const scale = size * (.72 + .28 * Math.cos(phase)) * (awake ? 1.18 : 1)
      for (let j = 0; j < 20; j++) {
        const u = time - j * .041
        const a = u * turn / period + phase
        const lift = floats ? 1.35 * Math.sin(u * .63 + phase) : .67 * Math.sin(2 * a + phase)
        const x = Math.cos(a) * r
        const y = 2.1 + (i % 4) * .68 + lift + (awake ? .52 : 0)
        const z = Math.sin(a) * r
        points.setXYZ(i * 20 + j, x, y, z)
        if (j) continue
        pivot.position.set(x, y, z)
        pivot.scale.setScalar(scale)
        pivot.rotation.set(0, Math.PI - a, floats ? .11 * Math.sin(a) : -.28, 'YXZ')
        pivot.updateMatrix()
        bodies.setMatrixAt(i, pivot.matrix)
      }
    }
    bodies.instanceMatrix.needsUpdate = points.needsUpdate = true
  }
  return { group, seek }
}

export class GardenMotion {
  private readonly flocks = sites.map((site, index) => {
    const flock = procession(index)
    flock.group.position.set(site.x, site.y, site.z)
    return flock
  })
  private readonly reduced = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

  constructor(scene: T.Scene) {
    scene.add(...this.flocks.map(f => f.group))
  }

  seek(time: number, camera: T.Vector3, restored: ReadonlySet<number>, title: boolean) {
    this.flocks.forEach(({group, seek}, i) => {
      const distance = camera.distanceTo(group.position) - sites[i].r
      const fade = 1 - T.MathUtils.smoothstep(distance, 15, 55)
      group.visible = !title && fade > 0
      if (group.visible) seek(this.reduced ? 0 : time, fade, restored.has(i))
    })
  }
}

// A branching field of luminous veins. The fronts run outward from the
// central flower, leaving a quieter pattern on permanently restored ground.
export function rootLight(radius: number, color: string) {
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { time: { value: 0 }, age: { value: -1 }, tint: { value: new T.Color(color) } },
    vertexShader: `
      varying vec2 p;
      void main(){
        p=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float time,age;
      uniform vec3 tint;
      void main(){
        float r=length(p);
        if(r>1.||r<.055) discard;
        float theta=atan(p.y,p.x);
        float a=theta*8.+sin(r*13.)+.48*sin(theta*12.-r*22.);
        float line=abs(sin(a));
        float veins=exp(-line*28.)+.21*exp(-line*5.);
        float buds=pow(max(0.,cos(r*57.+sin(theta*8.)*2.)),16.)*exp(-line*6.);
        float edge=1.-smoothstep(.75,1.,r);
        float front=age*.41-r;
        float pulse=exp(-abs(front)*17.)+exp(-abs(front-.08)*48.)*.5;
        float shimmer=.5+.5*cos(time*2.3-r*23.+sin(theta*5.));
        float calm=(veins+buds)*(.14+.34*shimmer);
        float litArea=smoothstep(-.04,.05,front);
        float strength=age<0.?calm*.32:litArea*calm+pulse*(.36+veins+buds);
        gl_FragColor=vec4(tint,edge*strength);
        #include <colorspace_fragment>
      }`,
  })
  const mesh = new T.Mesh(new T.PlaneGeometry(radius*2, radius*2), material)
  mesh.rotation.x = -Math.PI / 2
  mesh.position.y = .045
  return mesh
}

// Traveling pulses carry each garden's colour back toward the nursery.
export function pollenCurrent(color: string) {
  return new T.ShaderMaterial({
    uniforms: { time: { value: 0 }, tint: { value: new T.Color(color) } },
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    vertexShader: `
      uniform float time;
      varying float intensity;
      void main(){
        float i=float(gl_VertexID);
        float wave=fract(time*.32-i/38.);
        float head=pow(1.-wave,6.);
        vec3 p=position+vec3(.32*sin(.27*i+time),.42*cos(.22*i-time),.23*sin(.16*i-time));
        vec4 v=modelViewMatrix*vec4(p,1.);
        intensity=(.5+head)*smoothstep(1.,4.,-v.z)*(1.-smoothstep(50.,145.,-v.z));
        gl_Position=projectionMatrix*v;
        gl_PointSize=clamp((130.+410.*head)/max(.1,-v.z),2.,65.);
      }`,
    fragmentShader: `
      uniform vec3 tint;
      varying float intensity;
      void main(){
        vec2 p=gl_PointCoord*2.-1.;
        float d=dot(p,p);
        gl_FragColor=vec4(tint,intensity*(.48*exp(-5.*d)+exp(-45.*d)));
        #include <colorspace_fragment>
      }`,
  })
}
