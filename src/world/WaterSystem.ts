import * as THREE from 'three';
import { WATER_LEVEL } from '../types';

const MAX_RIPPLES = 8;

export class WaterSystem {
  public readonly mesh: THREE.Mesh;
  private readonly uniforms: {
    uTime: { value: number };
    uSunDir: { value: THREE.Vector3 };
    uRipples: { value: THREE.Vector4[] };
  };
  private rippleCursor = 0;
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    const ripples: THREE.Vector4[] = [];
    for (let i = 0; i < MAX_RIPPLES; i++) {
      ripples.push(new THREE.Vector4(0, 0, -100, 0));
    }

    this.uniforms = {
      uTime: { value: 0 },
      uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.3).normalize() },
      uRipples: { value: ripples },
    };

    const geo = new THREE.PlaneGeometry(240, 240, 96, 96);
    geo.rotateX(-Math.PI / 2);

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        uniform float uTime;
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          float w = sin(wp.x * 0.48 + uTime * 1.2) * 0.032 + cos(wp.z * 0.54 - uTime * 0.95) * 0.028;
          wp.y += w;
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform vec3 uSunDir;
        uniform vec4 uRipples[${MAX_RIPPLES}];
        varying vec3 vWorldPos;

        float wavePattern(vec2 p) {
          float w1 = sin(p.x * 1.45 + uTime * 1.05 + sin(p.y * 0.85 + uTime * 0.45));
          float w2 = cos(p.y * 1.72 - uTime * 0.88 + cos(p.x * 0.95 - uTime * 0.58));
          float w3 = sin((p.x - p.y) * 2.75 + uTime * 1.65) * 0.38;
          float w4 = cos((p.x + p.y) * 4.2 - uTime * 1.9) * 0.16;
          return (w1 + w2 + w3 + w4) * 0.28;
        }

        // Crisp shimmering sunlight caustics pattern
        float caustics(vec2 p) {
          vec2 p1 = p * 0.9 + vec2(uTime * 0.14, -uTime * 0.11);
          vec2 p2 = p * 1.35 + vec2(-uTime * 0.12, uTime * 0.16);
          float a = abs(sin(p1.x + sin(p1.y * 1.4)) * cos(p1.y + cos(p1.x * 1.2)));
          float b = abs(sin(p2.x + cos(p2.y * 1.3)) * cos(p2.y + sin(p2.x * 1.5)));
          return pow(1.0 - min(a, b), 6.0);
        }

        void main() {
          vec2 p = vWorldPos.xz;
          float h = wavePattern(p);
          float hx = wavePattern(p + vec2(0.14, 0.0));
          float hz = wavePattern(p + vec2(0.0, 0.14));
          vec3 N = normalize(vec3((h - hx) * 1.45, 1.0, (h - hz) * 1.45));

          // Expanding splash ripple rings
          float ringGlow = 0.0;
          for (int i = 0; i < ${MAX_RIPPLES}; i++) {
            vec4 r = uRipples[i];
            float age = uTime - r.z;
            if (age > 0.0 && age < 2.6) {
              float d = length(p - r.xy);
              float radius = age * 4.0;
              float band = smoothstep(0.42, 0.0, abs(d - radius));
              ringGlow += band * (1.0 - age / 2.6) * r.w;
            }
          }

          vec3 V = normalize(cameraPosition - vWorldPos);
          // Physically-inspired Schlick Fresnel reflection curve
          float fresnel = 0.03 + 0.97 * pow(1.0 - max(dot(N, V), 0.0), 4.0);

          // Rich Beer-Lambert natural pond/lagoon absorption colors
          vec3 shallowCol = vec3(0.22, 0.56, 0.52);
          vec3 deepCol = vec3(0.06, 0.25, 0.32);
          vec3 skyRefl = vec3(0.76, 0.88, 0.95);
          vec3 col = mix(shallowCol, deepCol, clamp(0.42 + 0.35 * h, 0.0, 1.0));

          // Subtle shimmering sunlit underwater caustics
          float c = caustics(p);
          col += vec3(0.55, 0.88, 0.78) * c * 0.28;

          // Sky reflection weighted by Fresnel
          col = mix(col, skyRefl, fresnel * 0.72);

          // Dual crisp solar glints (tight sun disk + broader atmospheric sheen)
          vec3 H = normalize(uSunDir + V);
          float specTight = pow(max(dot(N, H), 0.0), 180.0);
          float specBroad = pow(max(dot(N, H), 0.0), 28.0);
          col += vec3(1.0, 0.97, 0.88) * (specTight * 2.2 + specBroad * 0.22);

          // Shoreline/wave foam sparkles
          float crest = smoothstep(0.58, 0.92, h);
          col = mix(col, vec3(0.95, 0.99, 1.0), clamp(crest * 0.16 + ringGlow * 0.62, 0.0, 0.82));

          float alpha = clamp(0.68 + fresnel * 0.28 + ringGlow * 0.14, 0.0, 0.94);
          gl_FragColor = vec4(col, alpha);
        }
      `,
    });

    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = WATER_LEVEL;
    this.mesh.name = 'PollenValleyWater';
    scene.add(this.mesh);
  }

  public triggerRipple(x: number, z: number, strength = 1.0): void {
    const r = this.uniforms.uRipples.value[this.rippleCursor];
    r.set(x, z, this.elapsed, strength);
    this.rippleCursor = (this.rippleCursor + 1) % MAX_RIPPLES;
  }

  public update(dt: number, sunPos: THREE.Vector3): void {
    this.elapsed += dt;
    this.uniforms.uTime.value = this.elapsed;
    this.uniforms.uSunDir.value.copy(sunPos).normalize();
  }
}
