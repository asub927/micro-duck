import * as THREE from 'three';
import { loadSkyTexture } from './TextureProcessor';

export class SkySystem {
  public readonly dome: THREE.Mesh;
  public readonly sunLight: THREE.DirectionalLight;
  public readonly hemiLight: THREE.HemisphereLight;
  public readonly fireflies: THREE.Points;
  public timeOfDay = 0.36; // Default crisp sunlit Miyazaki morning sky

  private readonly uniforms: {
    uDayTex: { value: THREE.Texture };
    uSunsetTex: { value: THREE.Texture };
    uTwilightTex: { value: THREE.Texture };
    uDayW: { value: number };
    uSunsetW: { value: number };
    uTwilightW: { value: number };
  };
  private readonly fog: THREE.FogExp2;
  private readonly sunColorDay = new THREE.Color(0xfff4db);
  private readonly sunColorSunset = new THREE.Color(0xff9c5a);
  private readonly sunColorNight = new THREE.Color(0x8fa8ff);
  private readonly fogDay = new THREE.Color(0xcfe8e0);
  private readonly fogSunset = new THREE.Color(0xf2b594);
  private readonly fogNight = new THREE.Color(0x1f2544);
  private readonly tempSun = new THREE.Color();
  private readonly tempFog = new THREE.Color();
  private readonly fireflyMat: THREE.PointsMaterial;
  private readonly fireflyBase: Float32Array;
  private readonly fireflyPhases: Float32Array;

  constructor(scene: THREE.Scene) {
    const dayTex = loadSkyTexture('./assets/textures/sky_day.png');
    const sunsetTex = loadSkyTexture('./assets/textures/sky_sunset.png');
    const twilightTex = loadSkyTexture('./assets/textures/sky_twilight.png');

    this.uniforms = {
      uDayTex: { value: dayTex },
      uSunsetTex: { value: sunsetTex },
      uTwilightTex: { value: twilightTex },
      uDayW: { value: 1.0 },
      uSunsetW: { value: 0.0 },
      uTwilightW: { value: 0.0 },
    };

    const skyMat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: /* glsl */ `
        uniform sampler2D uDayTex;
        uniform sampler2D uSunsetTex;
        uniform sampler2D uTwilightTex;
        uniform float uDayW;
        uniform float uSunsetW;
        uniform float uTwilightW;
        varying vec2 vUv;
        void main() {
          vec3 cDay = texture2D(uDayTex, vUv).rgb;
          vec3 cSun = texture2D(uSunsetTex, vUv).rgb;
          vec3 cTwi = texture2D(uTwilightTex, vUv).rgb;
          vec3 col = cDay * uDayW + cSun * uSunsetW + cTwi * uTwilightW;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const domeGeo = new THREE.SphereGeometry(240, 48, 28);
    this.dome = new THREE.Mesh(domeGeo, skyMat);
    this.dome.name = 'SkyDome';
    scene.add(this.dome);

    this.sunLight = new THREE.DirectionalLight(0xfff4db, 2.3);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.camera.near = 5;
    this.sunLight.shadow.camera.far = 160;
    const frustum = 48;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.sunLight.shadow.bias = -0.0005;
    this.sunLight.shadow.normalBias = 0.04;
    scene.add(this.sunLight);
    scene.add(this.sunLight.target);

    this.hemiLight = new THREE.HemisphereLight(0xbbe4ff, 0x6b8750, 0.95);
    scene.add(this.hemiLight);

    this.fog = new THREE.FogExp2(0xcfe8e0, 0.0044);
    scene.fog = this.fog;

    // Instanced glowing twilight fireflies across the valley
    const count = 160;
    const positions = new Float32Array(count * 3);
    this.fireflyBase = new Float32Array(count * 3);
    this.fireflyPhases = new Float32Array(count);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 6 + Math.random() * 78;
      const fx = Math.cos(a) * r;
      const fz = Math.sin(a) * r;
      const fy = 2.0 + Math.random() * 6.5;
      positions[i * 3] = fx;
      positions[i * 3 + 1] = fy;
      positions[i * 3 + 2] = fz;
      this.fireflyBase[i * 3] = fx;
      this.fireflyBase[i * 3 + 1] = fy;
      this.fireflyBase[i * 3 + 2] = fz;
      this.fireflyPhases[i] = Math.random() * Math.PI * 2;
    }

    const ffGeo = new THREE.BufferGeometry();
    ffGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    this.fireflyMat = new THREE.PointsMaterial({
      color: 0xffe875,
      size: 0.42,
      transparent: true,
      opacity: 0.0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.fireflies = new THREE.Points(ffGeo, this.fireflyMat);
    scene.add(this.fireflies);

    this.applyTime(this.timeOfDay, new THREE.Vector3(0, 4, 0), 0);
  }

  public scrubTime(delta: number): void {
    this.timeOfDay = (this.timeOfDay + delta + 1.0) % 1.0;
  }

  public setTime(t: number): void {
    this.timeOfDay = ((t % 1) + 1) % 1;
  }

  public getPeriodLabel(): string {
    const t = this.timeOfDay;
    if (t < 0.16 || t >= 0.86) return 'Twilight';
    if (t < 0.34) return 'Morning';
    if (t < 0.58) return 'Midday';
    return 'Golden Hr';
  }

  public getSunFactor(): number {
    // 1.0 during sunny day, 0.22 at twilight (used by solar charging)
    const sunElev = Math.sin(this.timeOfDay * Math.PI * 2 - Math.PI * 0.15);
    return Math.max(0.18, Math.min(1.0, sunElev * 0.85 + 0.52));
  }

  public update(dt: number, focus: THREE.Vector3, elapsed: number, harmonyBonus = false): void {
    // Gentle real-world day drift (~12 minutes per full cycle)
    this.timeOfDay = (this.timeOfDay + dt * 0.0014) % 1.0;
    this.applyTime(this.timeOfDay, focus, elapsed, harmonyBonus);
  }

  private applyTime(t: number, focus: THREE.Vector3, elapsed: number, harmonyBonus = false): void {
    // Sky weights:
    // 0.20..0.52 -> Day, 0.58..0.80 -> Sunset, 0.86..0.14 -> Twilight
    let dayW = 0;
    let sunW = 0;
    let twiW = 0;
    if (t >= 0.18 && t < 0.55) {
      dayW = 1;
      if (t < 0.26) {
        const k = (t - 0.18) / 0.08;
        dayW = k;
        sunW = 1 - k;
      } else if (t > 0.46) {
        const k = (t - 0.46) / 0.09;
        dayW = 1 - k;
        sunW = k;
      }
    } else if (t >= 0.55 && t < 0.82) {
      sunW = 1;
      if (t > 0.7) {
        const k = (t - 0.7) / 0.12;
        sunW = 1 - k;
        twiW = k;
      }
    } else {
      twiW = 1;
      if (t >= 0.1 && t < 0.18) {
        const k = (t - 0.1) / 0.08;
        twiW = 1 - k;
        sunW = k;
      }
    }
    const sum = dayW + sunW + twiW || 1;
    this.uniforms.uDayW.value = dayW / sum;
    this.uniforms.uSunsetW.value = sunW / sum;
    this.uniforms.uTwilightW.value = twiW / sum;

    // Orbiting sun/moon light snapped to texel grid to prevent shadow shimmering
    const angle = (t - 0.12) * Math.PI * 2;
    const elev = Math.max(0.28, Math.sin(angle) * 0.75 + 0.42);
    const sx = Math.cos(angle) * 58;
    const sz = Math.sin(angle * 0.7 + 0.4) * 42;
    const sy = elev * 64;

    const snap = 0.5;
    const fx = Math.round(focus.x / snap) * snap;
    const fz = Math.round(focus.z / snap) * snap;
    this.sunLight.target.position.set(fx, focus.y, fz);
    this.sunLight.position.set(fx + sx, focus.y + sy, fz + sz);

    const dw = this.uniforms.uDayW.value;
    const sw = this.uniforms.uSunsetW.value;
    const tw = this.uniforms.uTwilightW.value;
    this.tempSun.setRGB(
      this.sunColorDay.r * dw + this.sunColorSunset.r * sw + this.sunColorNight.r * tw,
      this.sunColorDay.g * dw + this.sunColorSunset.g * sw + this.sunColorNight.g * tw,
      this.sunColorDay.b * dw + this.sunColorSunset.b * sw + this.sunColorNight.b * tw
    );
    this.sunLight.color.copy(this.tempSun);
    this.sunLight.intensity = 0.85 + dw * 1.55 + sw * 1.1;

    this.hemiLight.intensity = 0.55 + dw * 0.5 + sw * 0.28;
    this.hemiLight.color.setHex(twiW > 0.5 ? 0x5c72ad : sunW > 0.5 ? 0xffd0a8 : 0xc0e8ff);
    this.hemiLight.groundColor.setHex(twiW > 0.5 ? 0x262a3d : 0x6e8550);

    this.tempFog.setRGB(
      this.fogDay.r * dw + this.fogSunset.r * sw + this.fogNight.r * tw,
      this.fogDay.g * dw + this.fogSunset.g * sw + this.fogNight.g * tw,
      this.fogDay.b * dw + this.fogSunset.b * sw + this.fogNight.b * tw
    );
    this.fog.color.copy(this.tempFog);
    this.fog.density = 0.0038 + this.uniforms.uTwilightW.value * 0.0022;

    // Fireflies glow bright at twilight (and softly shimmer when Wind-Chime harmony is unlocked!)
    const ffOpacity = Math.max(
      this.uniforms.uTwilightW.value * 0.92 + this.uniforms.uSunsetW.value * 0.35,
      harmonyBonus ? 0.55 : 0.0
    );
    this.fireflyMat.opacity = ffOpacity;
    if (ffOpacity > 0.02) {
      const pos = this.fireflies.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < this.fireflyPhases.length; i++) {
        const p = this.fireflyPhases[i];
        pos.setXYZ(
          i,
          this.fireflyBase[i * 3] + Math.sin(elapsed * 0.7 + p) * 1.8,
          this.fireflyBase[i * 3 + 1] + Math.sin(elapsed * 1.4 + p * 2.1) * 0.85,
          this.fireflyBase[i * 3 + 2] + Math.cos(elapsed * 0.6 + p * 1.3) * 1.8
        );
      }
      pos.needsUpdate = true;
    }

    this.dome.position.copy(focus);
  }
}
