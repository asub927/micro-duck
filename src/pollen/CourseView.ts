import * as T from 'three'
import { Course, hidden } from './Course'
import { Flyer } from './Flight'

const palettes = [
  [0xffe2ad, 0x75ac91, 0x337568, 0xa9dc59], [0xffd5ca, 0xbb90ab, 0x654b70, 0xffb3ba],
  [0x86e6e8, 0x319aba, 0x235382, 0x70ffdb], [0x678eb7, 0x486492, 0x252e60, 0xffc270],
  [0xffbd86, 0xb16f58, 0x713e46, 0xffce72], [0x75dcd4, 0x38989b, 0x164364, 0x98ffdd],
  [0x536595, 0x384e72, 0x193549, 0xadfc66], [0xe4cfff, 0x957cc5, 0x614987, 0xffadee],
  [0xadebf9, 0x659dcd, 0x416287, 0xd7ffff], [0x407aa1, 0x325578, 0x1c3152, 0x96dfed],
  [0xff9969, 0xc05448, 0x592f48, 0xffb258], [0x727eb6, 0x565084, 0x34294d, 0xffdf90],
]

export class CourseView {
  readonly scene = new T.Scene()
  private camera = new T.PerspectiveCamera(43, 1, .1, 160)
  private ducks: Flyer[]
  private animate: ((t: number) => void)[] = []
  private focus = new T.Vector3(4,2,0)

  constructor(readonly course: Course) {
    const [sky, hills, rock, grass] = palettes[course.index]
    this.scene.background = new T.Color(sky)
    this.scene.fog = new T.Fog(sky, 23, 74)
    const sun = new T.DirectionalLight(0xffecd1, 2.4)
    sun.position.set(-6,12,7)
    this.scene.add(sun, new T.HemisphereLight(0xfffaff, 0xffdccd, 1.85))
    this.ducks = course.runners.map((_,i) => new Flyer(this.scene, i))
    this.ducks.forEach(duck => { duck.heading = Math.PI / 2 })
    const ball = new T.SphereGeometry(1, 20, 12)
    const drum = new T.CylinderGeometry(1,.87,1,32)
    const halo = new T.TorusGeometry(1,.078,10,48)
    const materials = new Map<number,T.Material>()
    function shape(parent: T.Object3D, geo: T.BufferGeometry, color: number, x: number, y: number, z: number, w: number, h = w, d = w) {
      if (!materials.has(color)) materials.set(color, new T.MeshStandardMaterial({ color, roughness: .72 }))
      const mesh = new T.Mesh(geo, materials.get(color))
      mesh.position.set(x,y,z)
      mesh.scale.set(w,h,d)
      parent.add(mesh)
      return mesh
    }
    for (const runner of course.runners) {
      const shadow = new T.Mesh(new T.CircleGeometry(1,24),
        new T.MeshBasicMaterial({color:0x172337,transparent:true,opacity:.33,depthWrite:false}))
      shadow.rotation.x = -Math.PI/2
      this.scene.add(shadow)
      this.animate.push(() => {
        const pad = course.pads.find(p => Math.abs(p.x-runner.x) < p.width/2 && !hidden(p) && p.y <= runner.y+.04)
        shadow.visible = !!pad
        if (!pad) return
        shadow.position.set(runner.x,pad.y+.022,0)
        shadow.scale.setScalar(Math.min(.56, pad.width/2-Math.abs(runner.x-pad.x)))
      })
    }
    const length = course.pads[course.pads.length-1].x
    for (let x = -40; x < length+55; x+=7) {
      const level = course.pads.find(p => p.x >= x)?.base ?? course.pads[course.pads.length-1].base
      const peak = level + 4 + 5*Math.sin(x)
      shape(this.scene, ball, hills, x, peak-17,-33+Math.cos(x)*8, 9,17,9)
      shape(this.scene, ball, rock, x, level-15,-15, 5,13+Math.sin(x)*3,5)
      if (Math.cos(x) > 0) {
        for (let i=-1;i<=1;i++) shape(this.scene,ball,0xfff3df,x+i*2,peak+6,-21,3,2-Math.abs(i),2)
      }
    }
    // Tall swaying wildflowers behind the play lane.
    for (let x=-6;x<length+15;x+=9) {
      const flower = new T.Group()
      flower.position.set(x, -9 + (course.pads.find(p=>p.x>=x)?.base ?? 0), -7)
      this.scene.add(flower)
      const h = 10 + Math.sin(x)*3
      shape(flower,drum,hills,0,h/2,0,.13,h,.13)
      for (let i=0;i<8;i++) {
        const a = i*Math.PI/4
        shape(flower,ball,grass,Math.sin(a),h+Math.cos(a),0,.48,1,.25).rotation.z = -a
      }
      shape(flower,ball,0xf59b3c,0,h,.3,.66)
      this.animate.push(t => flower.rotation.z = .19*Math.sin(x)+.04*Math.sin(t+x))
    }
    course.pads.forEach((p,i) => {
      const group = new T.Group()
      group.position.set(p.x,p.y,0)
      this.scene.add(group)
      const radius = p.width/2
      const top = p.kind === 'F' ? 0xff6740 : p.kind === 'M' ? 0x48d5ff : p.kind === 'S' ? 0xf65cad : grass
      shape(group,drum,rock,0,-.76,0,radius*.95,1.1,1.42)
      shape(group,drum,top,0,-.16,0,radius,.32,1.55)
      shape(group,drum,hills,0,-1.41,0,radius*.71,.35,1.08)
      for (const side of [-1,1]) {
        shape(group,ball,top,side*radius*.72,-.54,1,.12)
        if ('SMF'.includes(p.kind)) shape(group,ball,0xfff5d2,side*.24,-.75,1.41,.37,.095,.1).rotation.z = side*(p.kind === 'F' ? .6 : -.6)
      }
      if (p.kind === 'P' || p.kind === 'G') {
        const pod = new T.Group()
        group.add(pod)
        const goal = p.kind === 'G'
        shape(pod,halo,0xffaa20,0,0,0,goal ? 2 : .84)
        if (!goal) {
          shape(pod,ball,0xffac00,0,0,0,.39,.65,.39).rotation.z = -.38
          shape(pod,ball,0xfffac7,-.15,.2,.31,.095,.2,.08)
        }
        this.animate.push(t => {
          pod.position.y = goal ? 2 : 1.65 + .14*Math.sin(3*t)
          pod.visible = i > course.checkpoint
        })
      }
      if (p.beetle) {
        const bug = new T.Group()
        group.add(bug)
        shape(bug,ball,0x351c37,0,.3,0,.67,.32,.6)
        shape(bug,ball,0xe32328,0,.59,0,.7,.55,.64)
        for (const s of [-1,1]) {
          shape(bug,ball,0xfff9ec,s*.22,.5,.59,.15,.21,.1)
          shape(bug,ball,0x201c33,s*.22,.48,.68,.07,.13,.04)
          shape(bug,ball,0x351c37,s*.34,.95,.26,.12)
        }
        this.animate.push(t => {
          bug.visible = p.beetle
          bug.position.x = p.bugX-p.x
          bug.rotation.z = Math.sin(t*14)*.09
        })
      }
      this.animate.push(t => {
        group.visible = !hidden(p)
        group.position.y = p.y
        group.rotation.z = p.fold ? .045*Math.sin(t*40) : 0
      })
    })
  }

  render(renderer: T.WebGLRenderer, aspect: number, dt: number) {
    const { runners, time } = this.course
    this.animate.forEach(update => update(time))
    this.ducks.forEach((duck,i) => {
      const r = runners[i]
      duck.poseOnPlatform(dt,time,r.x,r.y,i*.54,r.vx,r.vy,r.pad >= 0)
    })
    const [a,b=a] = runners
    const distance = Math.max(16, (19+Math.abs(a.x-b.x))/(.78*aspect))
    // Keep the landing in view instead of following every jump to its apex.
    const midX = (a.x+b.x)/2
    const ledge = this.course.pads.find(p => p.x >= midX) ?? this.course.pads[this.course.pads.length-1]
    const target = new T.Vector3(midX+3.6, ledge.base*.65 + (a.y+b.y)*.175+2,0)
    this.focus.lerp(target, 1-Math.exp(-dt*6))
    const fog = this.scene.fog as T.Fog
    fog.near = distance + 5
    fog.far = distance + 58
    this.camera.aspect = aspect
    this.camera.position.copy(this.focus).add(new T.Vector3(0,distance*.19,distance))
    this.camera.lookAt(this.focus)
    this.camera.updateProjectionMatrix()
    renderer.render(this.scene,this.camera)
  }

  dispose() {
    const resources = new Set<T.Material | T.BufferGeometry>()
    this.scene.traverse(obj => {
      if (obj instanceof T.Mesh) {
        resources.add(obj.geometry)
        for (const m of [obj.material].flat()) resources.add(m)
      }
    })
    resources.forEach(r => r.dispose())
  }
}
