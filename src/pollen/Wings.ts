import * as THREE from 'three';

const { lerp } = THREE.MathUtils;

function featherGeometry() {
  const outline = new THREE.Shape();
  outline.moveTo(0, 0.025);
  outline.bezierCurveTo(0.25, 0.13, 0.83, 0.13, 1, 0.028);
  outline.bezierCurveTo(0.94, -0.07, 0.53, -0.125, 0, -0.035);
  outline.closePath();
  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: 0.018, steps: 1, curveSegments: 8,
    bevelThickness: 0.009, bevelSize: 0.012, bevelSegments: 1,
  });
  geometry.rotateX(Math.PI / 2);
  geometry.translate(0, 0.009, 0);
  return geometry;
}

function material(color: number, metalness = 0.48) {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.38, metalness });
}

function hinge(parent: THREE.Group, x: number, alloy: THREE.Material, lamp: THREE.Material) {
  const joint = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.071, 12), alloy);
  joint.position.x = x;
  parent.add(joint);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.027, 0.027, 0.079, 12), lamp);
  cap.position.x = x;
  parent.add(cap);
}

function feather(
  parent: THREE.Group, geometry: THREE.BufferGeometry, finish: THREE.Material,
  x: number, y: number, z: number, length: number, sweep: number,
) {
  const panel = new THREE.Mesh(geometry, finish);
  panel.position.set(x, y, z);
  panel.rotation.y = sweep;
  panel.scale.x = length;
  parent.add(panel);
  return panel;
}

export class Wings {
  readonly root = new THREE.Group();
  private readonly sides: ReturnType<Wings['makeSide']>[];
  private deployment = 0;
  private phase = 0;
  private stroke = 0;

  constructor(parent: THREE.Group, companion: boolean) {
    this.root.name = 'flight-wings';
    parent.add(this.root);
    const shell = material(companion ? 0xd2c4f2 : 0xf8e9cb, 0.27);
    const edges = material(companion ? 0x8775bb : 0xc37f47);
    const alloy = material(0x444650, 0.72);
    const lamp = new THREE.MeshStandardMaterial({
      color: companion ? 0x97ffe1 : 0xffcb6e,
      emissive: companion ? 0x368c7f : 0xcb6925, emissiveIntensity: 0.5,
    });
    const geometry = featherGeometry();
    this.sides = [-1, 1].map(sign => this.makeSide(sign, geometry, shell, edges, alloy, lamp));
    this.reset();
  }

  private makeSide(
    sign: number, geometry: THREE.BufferGeometry, shell: THREE.Material,
    edges: THREE.Material, alloy: THREE.Material, lamp: THREE.Material,
  ) {
    const mount = new THREE.Group();
    mount.position.set(sign * 0.148, 0.093, -0.073);
    mount.scale.x = sign;
    this.root.add(mount);
    hinge(mount, 0, alloy, lamp);

    const shoulder = new THREE.Group();
    shoulder.rotation.order = 'ZYX';
    mount.add(shoulder);
    feather(shoulder, geometry, alloy, 0.015, 0, 0.008, 0.43, 0.08);
    for (let index = 0; index < 3; index++) {
      feather(shoulder, geometry, index === 2 ? edges : shell,
        0.09 + index * 0.104, -0.019 + index * 0.008, -0.041, 0.25, 0.76);
    }

    const wrist = new THREE.Group();
    wrist.position.set(0.39, 0, -0.018);
    wrist.rotation.order = 'ZYX';
    shoulder.add(wrist);
    feather(wrist, geometry, alloy, 0, 0.01, 0, 0.51, 0.13);
    hinge(wrist, 0, alloy, lamp);
    const primaries = Array.from({ length: 5 }, (_, index) =>
      feather(wrist, geometry, index % 3 === 1 ? edges : shell,
        0.035 + index * 0.09, -0.024 + index * 0.01, -0.035,
        0.36 + index * 0.062, 0.88 - index * 0.17));
    return { sign, shoulder, wrist, primaries };
  }

  reset() {
    this.deployment = 0;
    this.phase = 0;
    this.stroke = 0;
    this.update(0, true, 0, 0, 0, 0, 0);
  }

  update(dt: number, grounded: boolean, immersion: number, speed: number, lift: number, dive: number, bank: number) {
    const cruise = Math.min(1, speed / 15);
    const target = grounded ? 0 : lerp(1 - 0.65 * dive, 0.32 - 0.17 * dive, immersion);
    this.deployment = lerp(this.deployment, target, 1 - Math.exp(-9 * dt));
    const effort = grounded ? 0 : lerp((1 - dive) * Math.max(lift * 0.82, lerp(.68, .54, cruise)),
      Math.min(0.55, 0.055 * speed + lift * 0.3) * (1 - dive * 0.56), immersion);
    this.stroke = lerp(this.stroke, effort, 1 - Math.exp(-8 * dt));
    this.phase = (this.phase + dt * lerp(16 + 3.5 * lift - 2 * cruise, 11, immersion)) % (2 * Math.PI);
    const spread = this.deployment;
    this.root.visible = spread > .025;
    const beat = Math.sin(this.phase);
    const recovery = Math.cos(this.phase);
    for (const { sign, shoulder, wrist, primaries } of this.sides) {
      shoulder.rotation.y = lerp(1.49, 0.12, spread) + recovery * this.stroke * (0.08 + 0.55 * immersion);
      shoulder.rotation.z = lerp(-0.65, 0.16, spread) + beat * this.stroke - sign * bank * spread * 0.58;
      // Sweep each wrist behind its own shoulder without crossing the spine.
      const sweep = lerp(1.39, .19, spread) + recovery * this.stroke * .18;
      wrist.rotation.y = sweep - shoulder.rotation.y;
      wrist.scale.setScalar(lerp(0.24, 1, spread));
      wrist.rotation.z = lerp(-0.51, 0.11, spread) + Math.sin(this.phase - 0.85) * this.stroke * 0.43;
      primaries.forEach((panel, index) => {
        panel.rotation.y = lerp(0.23, 0.88 - index * 0.17, spread);
        panel.rotation.x = (index - 2) * (0.035 + this.stroke * recovery * 0.07) * spread;
      });
    }
  }
}
