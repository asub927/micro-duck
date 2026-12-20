import * as THREE from 'three'

export class SkyWhale {
  private readonly body = new THREE.Group()
  private readonly tail = new THREE.Group()
  private readonly fins = [new THREE.Group(), new THREE.Group()]

  constructor(scene: THREE.Scene) {
    const enamel = new THREE.MeshStandardMaterial({ color: 0xdac4a1, roughness: 0.44, metalness: 0.28 })
    const keel = new THREE.MeshStandardMaterial({ color: 0x284c49, roughness: 0.55, metalness: 0.31 })
    const light = new THREE.MeshBasicMaterial({ color: 0xffd18a })
    const hull = [
      [0, -8.3], [0.45, -7.8], [0.62, -6.6], [0.97, -5.1], [1.52, -3.6], [2.1, -1.8],
      [2.45, 0], [2.57, 1.8], [2.52, 3.3], [2.27, 4.65], [1.75, 5.6], [0.95, 6.19], [0, 6.42],
    ].map(([r, y]) => new THREE.Vector2(r, y))
    const upper = new THREE.Mesh(new THREE.LatheGeometry(hull, 32, Math.PI, Math.PI), enamel)
    const lower = new THREE.Mesh(new THREE.LatheGeometry(hull, 20, 0, Math.PI), keel)
    for (const part of [upper, lower]) {
      part.rotation.z = -Math.PI / 2
      part.scale.z = 1.24
      this.body.add(part)
    }
    const ports = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 10, 6), light, 14)
    const port = new THREE.Object3D()
    for (let side = 0; side < 2; side++) {
      for (let i = 0; i < 7; i++) {
        const x = -2.1 + i * 1.08
        const width = [2.37, 2.75, 2.99, 3.09, 3.16, 3.04, 2.73][i]
        port.position.set(x, -0.54, width * (side ? 1 : -1))
        port.scale.set(0.19, 0.15, 0.115)
        port.updateMatrix()
        ports.setMatrixAt(side * 7 + i, port.matrix)
      }
    }
    this.body.add(ports)

    const finShape = new THREE.Shape()
    finShape.moveTo(1.3, 0)
    finShape.quadraticCurveTo(0.8, 2.8, -2.75, 5.4)
    finShape.quadraticCurveTo(-3.3, 4.1, -1.85, 0)
    finShape.closePath()
    const finGeometry = new THREE.ExtrudeGeometry(finShape, {
      depth: 0.12, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.14, bevelSegments: 2, curveSegments: 10,
    })
    finGeometry.rotateX(Math.PI / 2)
    for (let i = 0; i < this.fins.length; i++) {
      const sign = i ? 1 : -1
      const fin = new THREE.Mesh(finGeometry, enamel)
      fin.scale.z = sign
      this.fins[i].position.set(0.3, -0.75, sign * 2.1)
      this.fins[i].add(fin)
      this.body.add(this.fins[i])
    }

    for (const sign of [-1, 1]) {
      const fluke = new THREE.Mesh(finGeometry, enamel)
      fluke.scale.set(1.06, 0.78, sign * 0.82)
      this.tail.add(fluke)
    }
    this.tail.position.set(-7.75, 0, 0)
    this.body.add(this.tail)
    this.body.scale.setScalar(1.26)
    scene.add(this.body)
    this.update(0)
  }

  update(t: number) {
    const angle = t * 0.082 + 0.58
    this.body.position.set(38 * Math.sin(angle), 26 + 3.5 * Math.sin(angle * 2), -31 - 22 * Math.cos(angle))
    this.body.rotation.y = -Math.atan2(22 * Math.sin(angle), 38 * Math.cos(angle))
    this.body.rotation.z = 0.055 * Math.cos(t * 1.4)
    this.tail.rotation.z = 0.27 * Math.sin(t * 1.7)
    this.fins[0].rotation.x = -0.26 + 0.18 * Math.sin(t * 1.7 + 0.6)
    this.fins[1].rotation.x = -this.fins[0].rotation.x
  }
}
