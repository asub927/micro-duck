import * as THREE from 'three';
import { ColorwayId, COLORWAYS, JointAngles } from '../types';

function makeRoundedBox(w: number, h: number, d: number, r = 0.035, segs = 3): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, segs * 2, segs * 2, segs * 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const hw = Math.max(0.001, w / 2 - r);
  const hh = Math.max(0.001, h / 2 - r);
  const hd = Math.max(0.001, d / 2 - r);
  const v = new THREE.Vector3();
  const c = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    c.set(
      Math.max(-hw, Math.min(hw, v.x)),
      Math.max(-hh, Math.min(hh, v.y)),
      Math.max(-hd, Math.min(hd, v.z))
    );
    v.sub(c);
    if (v.lengthSq() > 1e-8) {
      v.normalize().multiplyScalar(r);
      v.add(c);
      pos.setXYZ(i, v.x, v.y, v.z);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

/** Smooth arch-top D-shape (front profile of MicroDuck's iconic BD-1 duckling head!) */
function makeHeadArchShape(w: number, h: number, rBottom = 0.025): THREE.Shape {
  const hw = w * 0.5;
  const archR = hw;
  const flatTopY = h - archR;
  const s = new THREE.Shape();
  s.moveTo(-hw + rBottom, 0);
  s.lineTo(hw - rBottom, 0);
  s.quadraticCurveTo(hw, 0, hw, rBottom);
  s.lineTo(hw, Math.max(rBottom, flatTopY));
  s.absarc(0, Math.max(rBottom, flatTopY), archR, 0, Math.PI, false);
  s.lineTo(-hw, rBottom);
  s.quadraticCurveTo(-hw, 0, -hw + rBottom, 0);
  return s;
}

/** Rounded paddle shape for the signature outer thigh armor & rounded sneaker soles! */
function makeCapsuleShape(w: number, h: number, topScale = 0.78): THREE.Shape {
  const hwB = w * 0.5;
  const hwT = hwB * topScale;
  const s = new THREE.Shape();
  s.moveTo(-hwB + 0.02, 0);
  s.quadraticCurveTo(-hwB, 0, -hwB, 0.03);
  s.lineTo(-hwT, h - hwT);
  s.absarc(0, h - hwT, hwT, Math.PI, 0, true);
  s.lineTo(hwB, 0.03);
  s.quadraticCurveTo(hwB, 0, hwB - 0.02, 0);
  s.lineTo(-hwB + 0.02, 0);
  return s;
}

/** Rounded front-to-back duck bill / jaw tray profile (viewed from top XZ) */
function makeBillTrayShape(w: number, d: number): THREE.Shape {
  const hw = w * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, -d * 0.32);
  s.quadraticCurveTo(-hw, -d * 0.5, -hw + 0.05, -d * 0.5);
  s.lineTo(hw - 0.05, -d * 0.5);
  s.quadraticCurveTo(hw, -d * 0.5, hw, -d * 0.32);
  s.lineTo(hw, d * 0.36);
  s.quadraticCurveTo(hw, d * 0.5, 0, d * 0.52);
  s.quadraticCurveTo(-hw, d * 0.5, -hw, d * 0.36);
  s.closePath();
  return s;
}

function addScrewDots(parent: THREE.Object3D, coords: [number, number, number][], r: number, mat: THREE.Material, axis: 'x' | 'z' = 'x'): void {
  const geo = new THREE.CylinderGeometry(r, r, 0.012, 8);
  if (axis === 'x') geo.rotateZ(Math.PI / 2);
  else geo.rotateX(Math.PI / 2);
  for (const [x, y, z] of coords) {
    const d = new THREE.Mesh(geo, mat);
    d.position.set(x, y, z);
    parent.add(d);
  }
}

interface LegJoints {
  hipYaw: THREE.Group;
  hipRoll: THREE.Group;
  hipPitch: THREE.Group;
  kneePitch: THREE.Group;
  anklePitch: THREE.Group;
  skateGroup: THREE.Group;
  wheels: THREE.Mesh[];
}

/**
 * Faithful 15-DoF Three.js sculpt of Pollen Robotics' MicroDuck, modeled directly after:
 * - https://github.com/pollen-robotics/microduck (kinematics/assets/alpha/robot_walk.xml)
 * - https://github.com/pollen-robotics/microduck_rl (HOME_FRAME & XL330 servo proportions)
 * - Official Pollen Robotics squad photography (squad.webp, closeup.webp)
 *
 * Coordinate convention: +Z forward, +Y up, +X robot's left. Standing height ~1.0 unit (25 cm).
 * Digitigrade leg math: in neutral IDLE stance,
 *   hipPitch = +0.52 (thigh leans back), kneePitch = -1.08 (shin leans forward), anklePitch = +0.56 (sole flat!)
 */
export class MicroDuckModel {
  public readonly root = new THREE.Group();
  public readonly bodyTiltPivot = new THREE.Group();
  public readonly torso = new THREE.Group();
  public readonly leftLeg: LegJoints;
  public readonly rightLeg: LegJoints;

  // Neck & Head (4 DoF)
  public readonly neckPitch = new THREE.Group();
  public readonly neckYaw = new THREE.Group();
  public readonly headRoll = new THREE.Group();
  public readonly headPitch = new THREE.Group();
  public readonly headGroup = new THREE.Group();

  // Articulated full-width lower duck bill jaw (1 DoF)
  public readonly beakJaw = new THREE.Group();
  public readonly beakHoldAnchor = new THREE.Object3D();

  // Sensor & Camera anchors
  public readonly cameraAnchor = new THREE.Object3D();
  public readonly tofAnchor = new THREE.Object3D();
  public readonly flashlight: THREE.SpotLight;
  public readonly flashlightTarget = new THREE.Object3D();

  // Authentic 3-tone live materials + LEDs
  private readonly shellMat: THREE.MeshStandardMaterial;
  private readonly trimMat: THREE.MeshStandardMaterial;
  private readonly eyeRingMat: THREE.MeshStandardMaterial;
  private readonly facePlateMat: THREE.MeshStandardMaterial;
  private readonly darkMat: THREE.MeshStandardMaterial;
  private readonly metalMat: THREE.MeshStandardMaterial;
  private readonly recLedMat: THREE.MeshStandardMaterial;
  private readonly faceRgbMat: THREE.MeshStandardMaterial;
  private readonly nfcLedMat: THREE.MeshStandardMaterial;
  private readonly batteryLedMats: THREE.MeshStandardMaterial[] = [];

  public colorway: ColorwayId;
  private currentAngles: JointAngles = {
    lHipYaw: 0, lHipRoll: 0, lHipPitch: 0.52, lKneePitch: -1.08, lAnklePitch: 0.56,
    rHipYaw: 0, rHipRoll: 0, rHipPitch: 0.52, rKneePitch: -1.08, rAnklePitch: 0.56,
    neckPitch: 0.14, neckYaw: 0, headRoll: 0, headPitch: -0.1,
    beakJaw: 0,
  };

  constructor(colorway: ColorwayId = 'cream', isCompanion = false) {
    this.colorway = colorway;
    const spec = COLORWAYS[colorway];

    // Satin-matte soft-touch ABS feel matching real MicroDuck shells
    this.shellMat = new THREE.MeshStandardMaterial({
      color: spec.shell,
      roughness: 0.44,
      metalness: 0.03,
    });
    this.trimMat = new THREE.MeshStandardMaterial({
      color: spec.trim,
      roughness: 0.40,
      metalness: 0.04,
    });
    this.eyeRingMat = new THREE.MeshStandardMaterial({
      color: spec.eyeRing,
      roughness: 0.36,
      metalness: 0.05,
    });
    this.facePlateMat = new THREE.MeshStandardMaterial({
      color: spec.facePlate,
      roughness: 0.52,
      metalness: 0.08,
    });
    this.darkMat = new THREE.MeshStandardMaterial({
      color: spec.dark,
      roughness: 0.38,
      metalness: 0.22,
    });
    this.metalMat = new THREE.MeshStandardMaterial({
      color: spec.metal,
      roughness: 0.32,
      metalness: 0.62,
    });
    this.recLedMat = new THREE.MeshStandardMaterial({
      color: 0x3a1010,
      emissive: 0xff2b2b,
      emissiveIntensity: 0.05,
      roughness: 0.2,
    });
    this.faceRgbMat = new THREE.MeshStandardMaterial({
      color: 0xdffcff,
      emissive: 0x24d0d9,
      emissiveIntensity: 0.5,
      roughness: 0.2,
    });
    this.nfcLedMat = new THREE.MeshStandardMaterial({
      color: 0x454f57,
      emissive: 0x24d0d9,
      emissiveIntensity: 0.22,
      roughness: 0.25,
    });

    this.root.name = isCompanion ? `CompanionMicroDuck_${colorway}` : 'PlayerMicroDuck';
    // Calibrated so neutral digitigrade feet soles rest flush at y = 0.0!
    this.bodyTiltPivot.position.y = 0.42;
    this.root.add(this.bodyTiltPivot);

    // ===== COMPACT PLUMP "BACKPACK" TORSO + EXPOSED PELVIS =====
    this.bodyTiltPivot.add(this.torso);

    // Rounded plump upper backpack shell sitting slightly rearward (just like squad.webp!)
    const upperShell = new THREE.Mesh(makeRoundedBox(0.28, 0.175, 0.27, 0.058), this.shellMat);
    upperShell.position.set(0, 0.055, -0.045);
    upperShell.castShadow = true;
    upperShell.receiveShadow = true;
    this.torso.add(upperShell);

    // Cute side screw dots on upper torso shell
    for (const sx of [-1, 1]) {
      addScrewDots(
        this.torso,
        [
          [sx * 0.141, 0.09, -0.02],
          [sx * 0.141, 0.04, 0.02],
          [sx * 0.141, 0.09, -0.07],
        ],
        0.008,
        this.darkMat,
        'x'
      );
    }

    // Exposed dark charcoal XL330 mechanical pelvis block directly underneath!
    const pelvisBlock = new THREE.Mesh(makeRoundedBox(0.29, 0.135, 0.17, 0.018, 2), this.darkMat);
    pelvisBlock.position.set(0, -0.068, -0.01);
    pelvisBlock.castShadow = true;
    pelvisBlock.receiveShadow = true;
    this.torso.add(pelvisBlock);

    // Iconic twin brushed-metal circular hip servo horns facing forward on front of pelvis!
    const hornGeo = new THREE.CylinderGeometry(0.052, 0.052, 0.022, 20);
    hornGeo.rotateX(Math.PI / 2);
    const hornCapGeo = new THREE.CylinderGeometry(0.02, 0.02, 0.028, 12);
    hornCapGeo.rotateX(Math.PI / 2);
    for (const sx of [-0.078, 0.078]) {
      const horn = new THREE.Mesh(hornGeo, this.metalMat);
      horn.position.set(sx, -0.065, 0.072);
      const center = new THREE.Mesh(hornCapGeo, this.darkMat);
      center.position.set(sx, -0.065, 0.074);
      this.torso.add(horn, center);
      addScrewDots(
        this.torso,
        [
          [sx - 0.032, -0.065, 0.084],
          [sx + 0.032, -0.065, 0.084],
          [sx, -0.065 + 0.032, 0.084],
          [sx, -0.065 - 0.032, 0.084],
        ],
        0.006,
        this.darkMat,
        'z'
      );
    }

    // Removable NP-F550 battery pack nestled cleanly on rear of torso
    const batteryPack = new THREE.Mesh(makeRoundedBox(0.20, 0.14, 0.09, 0.02, 2), this.darkMat);
    batteryPack.position.set(0, 0.03, -0.195);
    batteryPack.castShadow = true;
    this.torso.add(batteryPack);

    // 4-segment Battery Gauge LED bar on back of NP-F550 pack
    for (let i = 0; i < 4; i++) {
      const m = new THREE.MeshStandardMaterial({
        color: 0x1a2820,
        emissive: 0x52f29b,
        emissiveIntensity: 1.0,
      });
      this.batteryLedMats.push(m);
      const led = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.018, 0.012), m);
      led.position.set(-0.054 + i * 0.036, 0.06, -0.242);
      this.torso.add(led);
    }

    // ===== 5-DoF DIGITIGRADE REVERSE-KNEE LEGS =====
    this.leftLeg = this.buildLeg(1);
    this.rightLeg = this.buildLeg(-1);

    // ===== SLENDER ARTICULATED 4-DoF MECHANICAL NECK (mounted front-top of torso!) =====
    this.neckPitch.position.set(0, 0.135, 0.035);
    this.torso.add(this.neckPitch);

    // Lower neck servo housing (stacked Dynamixel XL330!)
    const lowerNeck = new THREE.Mesh(makeRoundedBox(0.086, 0.115, 0.092, 0.012, 2), this.darkMat);
    lowerNeck.position.set(0, 0.052, 0);
    lowerNeck.castShadow = true;
    this.neckPitch.add(lowerNeck);

    const neckBracketL = new THREE.Mesh(new THREE.BoxGeometry(0.014, 0.11, 0.055), this.metalMat);
    neckBracketL.position.set(0.048, 0.075, 0);
    const neckBracketR = neckBracketL.clone();
    neckBracketR.position.x = -0.048;
    this.neckPitch.add(neckBracketL, neckBracketR);

    // Cute curved black servo ribbon/wire loop arcing behind the neck (signature detail in squad.webp!)
    const wireCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.038, 0.015, -0.035),
      new THREE.Vector3(0.068, 0.095, -0.085),
      new THREE.Vector3(0.058, 0.185, -0.075),
      new THREE.Vector3(0.028, 0.245, -0.025),
    ]);
    const wireMesh = new THREE.Mesh(new THREE.TubeGeometry(wireCurve, 14, 0.009, 6, false), this.darkMat);
    this.neckPitch.add(wireMesh);

    const wireCurve2 = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.036, 0.015, -0.035),
      new THREE.Vector3(-0.062, 0.085, -0.078),
      new THREE.Vector3(-0.048, 0.175, -0.068),
      new THREE.Vector3(-0.022, 0.235, -0.02),
    ]);
    const wireMesh2 = new THREE.Mesh(new THREE.TubeGeometry(wireCurve2, 14, 0.007, 6, false), this.darkMat);
    this.neckPitch.add(wireMesh2);

    this.neckYaw.position.y = 0.125;
    this.neckPitch.add(this.neckYaw);

    // Upper neck servo housing + metallic yaw bearing collar
    const upperNeck = new THREE.Mesh(makeRoundedBox(0.082, 0.105, 0.088, 0.012, 2), this.darkMat);
    upperNeck.position.set(0, 0.048, 0);
    upperNeck.castShadow = true;
    this.neckYaw.add(upperNeck);

    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.054, 0.058, 0.022, 18), this.metalMat);
    collar.position.set(0, 0.105, 0);
    this.neckYaw.add(collar);

    // Side metallic bolt caps on neck servos
    for (const sx of [-1, 1]) {
      const nb = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.016, 12), this.metalMat);
      nb.rotation.z = Math.PI / 2;
      nb.position.set(sx * 0.046, 0.05, 0.0);
      this.neckYaw.add(nb);
    }

    this.headRoll.position.y = 0.115;
    this.neckYaw.add(this.headRoll);
    this.headPitch.position.y = 0.015;
    this.headRoll.add(this.headPitch);

    // ===== ICONIC ARCHED-DOME BD-1 / DUCKLING HEAD =====
    this.headGroup.position.set(0, 0.068, 0.045);
    this.headPitch.add(this.headGroup);

    const headW = 0.34;
    const headH = 0.215;
    const headD = 0.38;

    // 1. Arched outer shell hood (slightly deeper along Z so it overhangs the matte-grey face plate adorably!)
    const hoodShape = makeHeadArchShape(headW, headH, 0.02);
    const hoodGeo = new THREE.ExtrudeGeometry(hoodShape, {
      depth: headD,
      bevelEnabled: true,
      bevelThickness: 0.024,
      bevelSize: 0.02,
      bevelSegments: 4,
      curveSegments: 20,
    });
    hoodGeo.translate(0, -0.055, -headD * 0.5 + 0.01);
    const hoodMesh = new THREE.Mesh(hoodGeo, this.shellMat);
    hoodMesh.castShadow = true;
    hoodMesh.receiveShadow = true;
    this.headGroup.add(hoodMesh);

    // 2. Clean recessed flat grey face plate sitting inside the arched hood!
    const faceShape = makeHeadArchShape(headW - 0.022, headH - 0.014, 0.016);
    const faceGeo = new THREE.ExtrudeGeometry(faceShape, {
      depth: 0.028,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
      curveSegments: 20,
    });
    faceGeo.translate(0, -0.05, headD * 0.5 - 0.012);
    const facePlate = new THREE.Mesh(faceGeo, this.facePlateMat);
    this.headGroup.add(facePlate);

    // 3. Cute thin contrasting UPPER LIP rim right along the bottom edge of the head hood
    const upperLipShape = makeBillTrayShape(headW + 0.025, headD + 0.022);
    const upperLipGeo = new THREE.ExtrudeGeometry(upperLipShape, {
      depth: 0.022,
      bevelEnabled: true,
      bevelThickness: 0.008,
      bevelSize: 0.006,
      bevelSegments: 2,
    });
    upperLipGeo.rotateX(Math.PI / 2);
    upperLipGeo.translate(0, -0.044, 0.022);
    const upperLip = new THREE.Mesh(upperLipGeo, this.trimMat);
    upperLip.castShadow = true;
    this.headGroup.add(upperLip);

    // 4. BIG ADORABLE PROTRUDING CAMERA EYE RING (centered slightly left, just like squad.webp!)
    const eyeX = 0.022;
    const eyeY = 0.045;
    const eyeZ = headD * 0.5 + 0.032;

    const eyeOuter = new THREE.Mesh(new THREE.CylinderGeometry(0.074, 0.079, 0.038, 28), this.eyeRingMat);
    eyeOuter.rotation.x = Math.PI / 2;
    eyeOuter.position.set(eyeX, eyeY, eyeZ);
    eyeOuter.castShadow = true;
    this.headGroup.add(eyeOuter);

    const eyeRingInner = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.016, 12, 28), this.eyeRingMat);
    eyeRingInner.position.set(eyeX, eyeY, eyeZ + 0.014);
    this.headGroup.add(eyeRingInner);

    // Deep glossy optical lens
    const eyeWell = new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.048, 0.02, 24), this.darkMat);
    eyeWell.rotation.x = Math.PI / 2;
    eyeWell.position.set(eyeX, eyeY, eyeZ + 0.012);
    this.headGroup.add(eyeWell);

    const eyeGlass = new THREE.Mesh(
      new THREE.SphereGeometry(0.034, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0x0b1117, roughness: 0.04, metalness: 0.9 })
    );
    eyeGlass.scale.z = 0.45;
    eyeGlass.position.set(eyeX, eyeY, eyeZ + 0.022);
    this.headGroup.add(eyeGlass);

    // Tiny white sparkle catch-light dot makes the eye feel SO alive & cute!
    const catchLight = new THREE.Mesh(
      new THREE.SphereGeometry(0.009, 10, 10),
      new THREE.MeshBasicMaterial({ color: 0xffffff })
    );
    catchLight.position.set(eyeX + 0.014, eyeY + 0.014, eyeZ + 0.035);
    this.headGroup.add(catchLight);

    // 5. Cute horizontal pill-shaped ToF 8x8 sensor slot on the right of the eye!
    const tofSlot = new THREE.Mesh(makeRoundedBox(0.044, 0.019, 0.018, 0.008, 2), this.darkMat);
    tofSlot.position.set(-0.095, 0.042, eyeZ - 0.005);
    this.headGroup.add(tofSlot);

    // Classic tiny Red REC privacy indicator LED tucked above the ToF slot
    const recLed = new THREE.Mesh(new THREE.SphereGeometry(0.012, 10, 10), this.recLedMat);
    recLed.position.set(-0.095, 0.088, eyeZ - 0.004);
    this.headGroup.add(recLed);

    // Subtle RGB Face Flashlight Matrix bar right beneath the ToF slot
    const rgbBar = new THREE.Mesh(makeRoundedBox(0.048, 0.014, 0.012, 0.005, 1), this.faceRgbMat);
    rgbBar.position.set(-0.095, 0.012, eyeZ - 0.005);
    this.headGroup.add(rgbBar);

    // Top-of-head subtle NFC antenna ring emblem
    const nfcPad = new THREE.Mesh(new THREE.TorusGeometry(0.056, 0.008, 8, 24), this.nfcLedMat);
    nfcPad.rotation.x = Math.PI / 2;
    nfcPad.position.set(0, headH - 0.035, -0.01);
    this.headGroup.add(nfcPad);

    // Sensor / Camera anchors
    this.cameraAnchor.position.set(eyeX, eyeY, eyeZ + 0.06);
    this.headGroup.add(this.cameraAnchor);
    this.tofAnchor.position.set(-0.095, 0.042, eyeZ + 0.04);
    this.headGroup.add(this.tofAnchor);

    // Real dynamic SpotLight for RGB Face Matrix Flashlight (`L`)
    this.flashlight = new THREE.SpotLight(0xfff4d6, 0, 26, Math.PI * 0.28, 0.55, 1.3);
    this.flashlight.position.set(-0.06, 0.02, eyeZ + 0.04);
    this.flashlightTarget.position.set(0, -0.8, 10);
    this.headGroup.add(this.flashlight, this.flashlightTarget);
    this.flashlight.target = this.flashlightTarget;

    // 6. FULL-WIDTH ARTICULATED LOWER DUCK-BILL JAW (`beakJaw`)!
    // Hinged near the lower-rear cheek so the entire wide duck bill opens adorably like Lavender in squad.webp!
    this.beakJaw.position.set(0, -0.072, -0.06);
    this.headGroup.add(this.beakJaw);

    const jawShape = makeBillTrayShape(headW + 0.012, headD + 0.01);
    const jawGeo = new THREE.ExtrudeGeometry(jawShape, {
      depth: 0.044,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.008,
      bevelSegments: 3,
    });
    jawGeo.rotateX(Math.PI / 2);
    jawGeo.translate(0, 0.014, 0.082);
    const jawMesh = new THREE.Mesh(jawGeo, this.trimMat);
    jawMesh.castShadow = true;
    jawMesh.receiveShadow = true;
    this.beakJaw.add(jawMesh);

    // Dark interior mouth cavity recess visible when the beak opens wide to quack!
    const mouthInside = new THREE.Mesh(makeRoundedBox(headW - 0.06, 0.022, 0.24, 0.008, 1), this.darkMat);
    mouthInside.position.set(0, 0.014, 0.14);
    this.beakJaw.add(mouthInside);

    // Signature cheek-side trim hinge ears with 4 tiny screw dots (matches squad.webp!)
    for (const sx of [-1, 1]) {
      const earTab = new THREE.Mesh(makeRoundedBox(0.022, 0.09, 0.09, 0.01, 2), this.trimMat);
      earTab.position.set(sx * (headW * 0.5 + 0.02), 0.026, -0.01);
      earTab.castShadow = true;
      this.beakJaw.add(earTab);
      addScrewDots(
        this.beakJaw,
        [
          [sx * (headW * 0.5 + 0.032), 0.045, -0.03],
          [sx * (headW * 0.5 + 0.032), 0.045, 0.01],
          [sx * (headW * 0.5 + 0.032), 0.008, -0.03],
          [sx * (headW * 0.5 + 0.032), 0.008, 0.01],
        ],
        0.007,
        this.darkMat,
        'x'
      );
    }

    // Hold anchor positioned snug inside the wide duck bill opening!
    this.beakHoldAnchor.position.set(0, -0.052, 0.28);
    this.headGroup.add(this.beakHoldAnchor);
  }

  private buildLeg(side: 1 | -1): LegJoints {
    const hipYaw = new THREE.Group();
    hipYaw.position.set(side * 0.145, -0.075, -0.005);
    this.torso.add(hipYaw);

    const hipRoll = new THREE.Group();
    hipYaw.add(hipRoll);

    const hipPitch = new THREE.Group();
    hipRoll.add(hipPitch);

    // Dark hip XL330 servo joint
    const hipServo = new THREE.Mesh(makeRoundedBox(0.068, 0.088, 0.082, 0.012, 2), this.darkMat);
    hipServo.position.set(side * 0.012, -0.012, 0);
    hipServo.castShadow = true;
    hipPitch.add(hipServo);

    // OVERSIZED ADORABLE PASTEL TEARDROP THIGH GUARD PADDLE (iconic silhouette from squad.webp!)
    const paddleShape = makeCapsuleShape(0.115, 0.215, 0.72);
    const paddleGeo = new THREE.ExtrudeGeometry(paddleShape, {
      depth: 0.034,
      bevelEnabled: true,
      bevelThickness: 0.012,
      bevelSize: 0.01,
      bevelSegments: 3,
      curveSegments: 16,
    });
    paddleGeo.rotateY(Math.PI / 2);
    paddleGeo.translate(-0.017, -0.185, 0);
    const paddle = new THREE.Mesh(paddleGeo, this.shellMat);
    paddle.position.set(side * 0.055, 0.0, 0);
    paddle.castShadow = true;
    paddle.receiveShadow = true;
    hipPitch.add(paddle);

    addScrewDots(
      hipPitch,
      [
        [side * 0.084, -0.025, 0],
        [side * 0.084, -0.14, 0],
      ],
      0.008,
      this.darkMat,
      'x'
    );

    // Inner metallic upper thigh strut
    const thighStrut = new THREE.Mesh(new THREE.BoxGeometry(0.024, 0.16, 0.052), this.metalMat);
    thighStrut.position.set(side * 0.02, -0.09, 0);
    hipPitch.add(thighStrut);

    // ===== KNEE (digitigrade reverse-bend!) =====
    const kneePitch = new THREE.Group();
    kneePitch.position.set(side * 0.015, -0.17, 0);
    hipPitch.add(kneePitch);

    // Exposed black XL330 knee servo box
    const kneeServo = new THREE.Mesh(makeRoundedBox(0.064, 0.09, 0.076, 0.01, 2), this.darkMat);
    kneeServo.position.set(0, -0.035, 0);
    kneeServo.castShadow = true;
    kneePitch.add(kneeServo);

    // Metallic shin frame down to ankle
    const shinBar = new THREE.Mesh(new THREE.BoxGeometry(0.028, 0.15, 0.052), this.metalMat);
    shinBar.position.set(0, -0.105, 0);
    shinBar.castShadow = true;
    kneePitch.add(shinBar);

    const shinBolt = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, 0.072, 12), this.metalMat);
    shinBolt.rotation.z = Math.PI / 2;
    shinBolt.position.set(0, -0.02, 0);
    kneePitch.add(shinBolt);

    // ===== ANKLE & CHUNKY TWO-TONE DUCK SNEAKER FOOT =====
    const anklePitch = new THREE.Group();
    anklePitch.position.set(0, -0.175, 0);
    kneePitch.add(anklePitch);

    // Thick rounded contrasting rubber sole (`eyeRingMat` — pops adorably when sitting or walking!)
    const sole = new THREE.Mesh(makeRoundedBox(0.165, 0.044, 0.245, 0.02, 3), this.eyeRingMat);
    sole.position.set(0, -0.036, 0.048);
    sole.castShadow = true;
    sole.receiveShadow = true;
    anklePitch.add(sole);

    // Bright upper sneaker shoe (`trimMat`)
    const upperFoot = new THREE.Mesh(makeRoundedBox(0.145, 0.055, 0.215, 0.022, 3), this.trimMat);
    upperFoot.position.set(0, 0.002, 0.042);
    upperFoot.castShadow = true;
    upperFoot.receiveShadow = true;
    anklePitch.add(upperFoot);

    // Sloped ankle bracket collar with 3 cute dark screw dots (matches closeup.webp!)
    const ankleCollar = new THREE.Mesh(makeRoundedBox(0.115, 0.07, 0.105, 0.016, 2), this.trimMat);
    ankleCollar.position.set(0, 0.035, 0.005);
    ankleCollar.castShadow = true;
    anklePitch.add(ankleCollar);

    for (const sx of [-1, 1]) {
      addScrewDots(
        anklePitch,
        [
          [sx * 0.062, 0.042, 0.005],
          [sx * 0.075, 0.006, -0.02],
          [sx * 0.075, 0.006, 0.045],
        ],
        0.007,
        this.darkMat,
        'x'
      );
    }

    // ===== SNAP-ON YELLOW QUAD ROLLER SKATE =====
    const skateGroup = new THREE.Group();
    skateGroup.visible = false;
    skateGroup.position.set(0, -0.076, 0.048);

    const yellowMat = new THREE.MeshStandardMaterial({ color: 0xf7cf2c, roughness: 0.34, metalness: 0.1 });
    const strapMat = new THREE.MeshStandardMaterial({ color: 0x26292e, roughness: 0.55 });
    const wheelMat = new THREE.MeshStandardMaterial({ color: 0xff6b2b, roughness: 0.42 });
    const hubMat = new THREE.MeshStandardMaterial({ color: 0xf7f3e8, roughness: 0.35 });

    const deck = new THREE.Mesh(makeRoundedBox(0.185, 0.034, 0.295, 0.014, 2), yellowMat);
    deck.castShadow = true;
    const strap = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.065, 0.06), strapMat);
    strap.position.set(0, 0.038, 0);
    skateGroup.add(deck, strap);

    const wheels: THREE.Mesh[] = [];
    const wheelGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.032, 14);
    wheelGeo.rotateZ(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.018, 0.018, 0.036, 10);
    hubGeo.rotateZ(Math.PI / 2);

    for (const wx of [-0.098, 0.098]) {
      for (const wz of [-0.085, 0.085]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, -0.032, wz);
        const hub = new THREE.Mesh(hubGeo, hubMat);
        w.add(hub);
        w.castShadow = true;
        skateGroup.add(w);
        wheels.push(w);
      }
    }

    anklePitch.add(skateGroup);

    return { hipYaw, hipRoll, hipPitch, kneePitch, anklePitch, skateGroup, wheels };
  }

  public setColorway(id: ColorwayId): void {
    this.colorway = id;
    const spec = COLORWAYS[id];
    this.shellMat.color.setHex(spec.shell);
    this.trimMat.color.setHex(spec.trim);
    this.eyeRingMat.color.setHex(spec.eyeRing);
    this.facePlateMat.color.setHex(spec.facePlate);
    this.darkMat.color.setHex(spec.dark);
    this.metalMat.color.setHex(spec.metal);
  }

  public setSkatesVisible(on: boolean): void {
    this.leftLeg.skateGroup.visible = on;
    this.rightLeg.skateGroup.visible = on;
  }

  public spinSkateWheels(deltaRad: number): void {
    if (!this.leftLeg.skateGroup.visible) return;
    for (const w of this.leftLeg.wheels) w.rotation.x += deltaRad;
    for (const w of this.rightLeg.wheels) w.rotation.x += deltaRad;
  }

  public applyJoints(j: JointAngles): void {
    this.currentAngles = { ...j };
    // Left leg
    this.leftLeg.hipYaw.rotation.y = j.lHipYaw;
    this.leftLeg.hipRoll.rotation.z = j.lHipRoll;
    this.leftLeg.hipPitch.rotation.x = j.lHipPitch;
    this.leftLeg.kneePitch.rotation.x = j.lKneePitch;
    this.leftLeg.anklePitch.rotation.x = j.lAnklePitch;
    // Right leg
    this.rightLeg.hipYaw.rotation.y = j.rHipYaw;
    this.rightLeg.hipRoll.rotation.z = j.rHipRoll;
    this.rightLeg.hipPitch.rotation.x = j.rHipPitch;
    this.rightLeg.kneePitch.rotation.x = j.rKneePitch;
    this.rightLeg.anklePitch.rotation.x = j.rAnklePitch;
    // Neck & Head
    this.neckPitch.rotation.x = j.neckPitch;
    this.neckYaw.rotation.y = j.neckYaw;
    this.headRoll.rotation.z = j.headRoll;
    this.headPitch.rotation.x = j.headPitch;
    // Full-width duck bill jaw
    this.beakJaw.rotation.x = j.beakJaw;
  }

  public getJointAngles(): JointAngles {
    return { ...this.currentAngles };
  }

  public updateIndicators(opts: {
    batteryPct: number;
    isCharging: boolean;
    recActive: boolean;
    flashlightOn: boolean;
    nfcPulse: number;
    quackPulse: number;
    elapsed: number;
  }): void {
    // 4-segment NP-F550 battery LEDs
    for (let i = 0; i < 4; i++) {
      const thresh = (i + 1) * 20;
      const on = opts.batteryPct >= thresh - 10;
      const m = this.batteryLedMats[i];
      if (opts.isCharging) {
        m.emissive.setHex(0xf7cf2c);
        m.emissiveIntensity = 0.6 + 0.6 * Math.sin(opts.elapsed * 6 - i * 0.8);
      } else if (on) {
        m.emissive.setHex(opts.batteryPct < 25 ? 0xff6b2b : 0x52f29b);
        m.emissiveIntensity = 1.05;
      } else {
        m.emissiveIntensity = 0.04;
      }
    }

    // Red REC privacy/activity indicator light
    this.recLedMat.emissiveIntensity = opts.recActive
      ? 1.9 + Math.sin(opts.elapsed * 9) * 0.5
      : 0.04;

    // RGB Face Matrix & Flashlight
    this.flashlight.intensity = opts.flashlightOn ? 9.5 : 0;
    if (opts.quackPulse > 0.05) {
      this.faceRgbMat.emissive.setHex(0xffb347);
      this.faceRgbMat.emissiveIntensity = 1.5 + opts.quackPulse;
    } else if (opts.nfcPulse > 0.05) {
      this.faceRgbMat.emissive.setHex(0x62f5a8);
      this.faceRgbMat.emissiveIntensity = 1.6;
    } else if (opts.flashlightOn) {
      this.faceRgbMat.emissive.setHex(0xfff3c4);
      this.faceRgbMat.emissiveIntensity = 2.0;
    } else {
      this.faceRgbMat.emissive.setHex(0x24d0d9);
      this.faceRgbMat.emissiveIntensity = 0.45 + Math.sin(opts.elapsed * 2.4) * 0.15;
    }

    // Top-of-head NFC ring glow
    this.nfcLedMat.emissive.setHex(opts.nfcPulse > 0.05 ? 0x62f5a8 : 0x24d0d9);
    this.nfcLedMat.emissiveIntensity = opts.nfcPulse > 0.05 ? 2.2 : 0.25;
  }
}
