import * as T from 'three'
import { waterLevel, type Flyer } from './Flight'

// All spray, breath and bubbles share a fixed instance buffer per swimmer.
export class Wake {
  private readonly drops = Array.from({length: 96}, () => ({
    p: new T.Vector3(), v: new T.Vector3(), life: 0, radius: 0, bubble: false,
  }))
  private readonly spray = new T.InstancedMesh(new T.IcosahedronGeometry(1,1),
    new T.MeshPhongMaterial({color:0xbdfbff, specular:0xffffff, shininess:70, emissive:0x507e86,
      transparent:true, opacity:.64, depthWrite:false}), this.drops.length)
  private readonly rings = Array.from({length: 6}, () => {
    const mesh = new T.Mesh(new T.RingGeometry(.92,1,64),
      new T.MeshBasicMaterial({color:0xd7fffc, transparent:true, depthWrite:false, side:T.DoubleSide}))
    mesh.rotation.x = -Math.PI / 2
    mesh.visible = false
    mesh.renderOrder = 4
    return {mesh, age:2, speed:1}
  })
  private readonly shape = new T.Object3D()
  private cursor = 0
  private ring = 0
  private breathe = 0
  private ripple = 0
  private readonly last = new T.Vector3()
  private initialized = false

  constructor(scene:T.Scene) {
    this.spray.frustumCulled = false
    this.spray.count = 0
    this.spray.renderOrder = 4
    this.spray.instanceMatrix.setUsage(T.DynamicDrawUsage)
    scene.add(this.spray, ...this.rings.map(r => r.mesh))
  }

  private circle(p:T.Vector3, speed:number) {
    const r = this.rings[this.ring++ % this.rings.length]
    r.mesh.position.set(p.x, waterLevel+.08, p.z)
    r.age = 0
    r.speed = speed
  }

  private emit(p:T.Vector3, bubble:boolean, force:number) {
    const d = this.drops[this.cursor++ % this.drops.length]
    const angle = Math.random() * Math.PI * 2
    const x = Math.cos(angle), z = Math.sin(angle)
    d.bubble = bubble
    d.radius = .028 + Math.random()*.075
    d.life = bubble ? 1.9 : 1
    if (bubble) {
      d.p.set(p.x+.4*x, Math.min(waterLevel-.12,p.y+.65), p.z+.4*z)
      d.v.set(x*.55, .9+Math.random()*1.6, z*.55)
    } else {
      const out = (1.2 + Math.random()*3.5)*force
      d.p.set(p.x+.35*x, waterLevel+.06, p.z+.35*z)
      d.v.set(x*out, (2+Math.random()*6)*force, z*out)
    }
  }

  update(dt:number, duck: Flyer) {
    const p = duck.position
    const speed = duck.velocity.length()
    const entered = p.y < waterLevel
    const crossed = this.initialized && this.last.distanceToSquared(p) < 9 && entered !== (this.last.y < waterLevel)
    this.last.copy(p)
    this.initialized = true
    this.ripple -= dt
    this.breathe -= dt
    if (crossed) {
      const force = T.MathUtils.clamp(Math.abs(duck.velocity.y)*.12,.45,1.3)
      this.circle(p, 3.7*force)
      for (let i=0;i<44;i++) this.emit(p,false,force)
      if (entered) for (let i=0;i<18;i++) this.emit(p,true,1)
    }
    if (Math.abs(p.y+.45-waterLevel)<.72 && this.ripple <= 0) {
      this.circle(p, 1.3+speed*.12)
      this.ripple = speed > 1 ? .12 : .82
      if (speed>2) for (let i=0;i<4;i++) this.emit(p,false,.42)
    }
    if (p.y < waterLevel-1 && this.breathe <= 0) {
      this.emit(p,true,1)
      this.breathe = speed > 1 ? .047 : .47
    }
    for (const r of this.rings) {
      r.age += dt
      r.mesh.visible = r.age < 1.45
      if (!r.mesh.visible) continue
      r.mesh.scale.setScalar(.43 + r.age*r.speed)
      r.mesh.material.opacity = .58 * (1-r.age/1.45)**2
    }
    let count = 0
    for (const d of this.drops) {
      if (d.life <= 0) continue
      d.life -= dt
      if (!d.bubble) d.v.y -= 18*dt
      d.p.addScaledVector(d.v,dt)
      if (d.bubble ? d.p.y > waterLevel : d.p.y < waterLevel-.05) {
        d.life = 0
        continue
      }
      const radius = d.radius * T.MathUtils.clamp(d.life*3,0,1)
      this.shape.position.copy(d.p)
      this.shape.scale.set(radius, radius*(d.bubble ? 1 : 1+Math.abs(d.v.y)*.18), radius)
      this.shape.updateMatrix()
      this.spray.setMatrixAt(count++,this.shape.matrix)
    }
    this.spray.count = count
    this.spray.instanceMatrix.needsUpdate = true
    return crossed
  }
}
