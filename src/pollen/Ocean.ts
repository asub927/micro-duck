import * as T from 'three';
import { waterLevel } from './Flight';
import { sites } from './map';

const oceanTime = { value: 0 };

const waveField = /* glsl */ `
  vec3 surface(vec2 p, float t) {
    vec3 wave = vec3(0.);
    vec2 a = vec2(.7, .45), b = vec2(-.34, 1.21), c = vec2(2.2, -.82);
    float u = dot(p,a) - t*1.04;
    float v = dot(p,b) - t*1.52;
    float w = dot(p,c) - t*1.87;
    wave += vec3(sin(u), a*cos(u)) * .24;
    wave += vec3(sin(v), b*cos(v)) * .105;
    wave += vec3(sin(w), c*cos(w)) * .044;
    return wave;
  }
`;

export function waterSurface(islandDepths: readonly number[]) {
  const shores = sites
    .map((site, index) => ({ site, depth: islandDepths[index] }))
    .filter(({ site, depth }) => site.y > waterLevel && site.y - depth < waterLevel)
    .map(({ site, depth }) => {
      // The island profile tapers below its uppermost rock shelf.
      const t = (site.y - waterLevel) / depth;
      const radius = site.r * (t < .12 ? 1 - t * .25 : .97 - (t - .12) * .85);
      return new T.Vector3(site.x, site.z, radius);
    });
  const geometry = new T.PlaneGeometry(1560, 1560, 200, 200);
  geometry.rotateX(-Math.PI / 2);
  const material = new T.ShaderMaterial({
    side: T.DoubleSide,
    uniforms: { time: oceanTime, shores: { value: shores } },
    vertexShader: /* glsl */ `
      uniform float time;
      varying vec3 vWorld;
      ${waveField}
      void main() {
        vec3 p = (modelMatrix * vec4(position, 1.)).xyz;
        p.y += surface(p.xz, time).x * .40 * (1. - smoothstep(20., 180., length(p.xz-cameraPosition.xz)));
        vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 shores[${shores.length}];
      varying vec3 vWorld;
      ${waveField}
      void main() {
        vec2 p = vWorld.xz;
        vec3 delta = cameraPosition - vWorld;
        float range = length(delta);
        vec3 ray = delta / max(range,.001);
        vec3 waves = surface(p,time);
        float sharp = 1. - smoothstep(24.,130.,range);
        vec2 fine = vec2(.066*cos(dot(p,vec2(6.4,2.4))-time*3.),
                        .052*cos(dot(p,vec2(-3.8,7.7))-time*2.2));
        vec3 n = normalize(vec3(-waves.y-fine.x*sharp, 1., -waves.z-fine.y*sharp));
        vec3 sun = normalize(vec3(-.37,.24,-1.));
        float fresnel = pow(1. - clamp(abs(dot(ray,n)),0.,1.), 4.);
        float sunward = max(dot(reflect(-ray,n),sun),0.);
        float waterline = smoothstep(-.21,.12,cameraPosition.y-vWorld.y);
        float edge = 1000.;
        for (int i = 0; i < ${shores.length}; i++) {
          vec2 local = p - shores[i].xy;
          if (dot(local,local) < pow(shores[i].z+6.,2.)) {
            edge = min(edge, length(local)-shores[i].z);
          }
        }
        float shallows = 1. - smoothstep(.1,5.,edge);
        vec3 body = mix(vec3(.012,.085,.118),vec3(.018,.27,.25),shallows*.79);
        body += waves.x * vec3(.034,.096,.087);
        vec2 horizontalLook = -ray.xz / max(length(ray.xz),.001);
        float warmSky = pow(max(dot(horizontalLook,normalize(sun.xz)),0.),6.);
        vec3 reflected = mix(vec3(.16,.37,.43),vec3(.47,.42,.28),warmSky);
        vec3 top = mix(body, reflected, fresnel*.75);
        top += vec3(1.,.68,.37) * (pow(sunward,96.)*1.17 + pow(sunward,18.)*.105);
        float crests = smoothstep(.245,.37,waves.x+.024*sin(p.x*4.+p.y*2.)) * sharp;
        float foamWidth = edge + .42*sin(p.x*.92+p.y*.81) + waves.x;
        float foam = (1. - smoothstep(.21,.83,abs(foamWidth))) * smoothstep(-.55,.79,sin(p.x*2.3-p.y*1.8+time*.54));
        float wash = (1. - smoothstep(.09,.39,abs(foamWidth-1.2+.5*sin(time*.9+p.y*.27))))*.35;
        top = mix(top,vec3(.62,.82,.74),clamp((foam+wash)*.76 + crests*.15,0.,1.));
        top = mix(top,vec3(.44,.57,.55),smoothstep(100.,580.,range)*.91);

        float ceilingLight = pow(max(dot(-ray,sun),0.),4.);
        float glass = pow(clamp(-ray.y,0.,1.),1.45);
        vec3 bottom = mix(vec3(.012,.078,.125),vec3(.14,.43,.49),glass);
        bottom += vec3(.08,.23,.26)*ceilingLight;
        float ribbons = pow(.5+.5*sin(waves.x*14.+sin(p.x*.53-p.y*.31)),6.);
        bottom += vec3(.11,.30,.31)*ribbons*(.26+glass*.74)*sharp;
        bottom = mix(bottom,vec3(.013,.079,.12),smoothstep(16.,95.,range)*.88);

        vec3 waterColor = mix(bottom,top,waterline);
        float dither = fract(dot(mod(gl_FragCoord.xy,vec2(7.)),vec2(.7548777,.5698403)));
        gl_FragColor = vec4(waterColor + (dither-.5)*.0015,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const mesh = new T.Mesh(geometry, material);
  mesh.position.y = waterLevel;
  return mesh;
}

// Project the moving surface refraction onto rock, structures and the sea floor.
export function addCaustics(shader: T.WebGLProgramParametersWithUniforms) {
  shader.uniforms.oceanTime = oceanTime;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 oceanPosition;')
    .replace('#include <worldpos_vertex>', `
      #include <worldpos_vertex>
      vec4 oceanLocal = vec4(transformed, 1.);
      #ifdef USE_INSTANCING
        oceanLocal = instanceMatrix * oceanLocal;
      #endif
      oceanPosition = (modelMatrix * oceanLocal).xyz;
    `);
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `
      #include <common>
      uniform float oceanTime;
      varying vec3 oceanPosition;
    `)
    .replace('#include <opaque_fragment>', `
      float waterDepth = ${waterLevel.toFixed(1)} - oceanPosition.y;
      if (waterDepth > 0.) {
        vec2 p = oceanPosition.xz + waterDepth*vec2(-.32,-.43);
        float u = sin(p.x*1.74 + sin(p.y*1.43-oceanTime*.64)*1.23 + oceanTime*.87);
        float v = sin(p.y*1.37 - sin(p.x*1.01+oceanTime*.57)*1.33 - oceanTime*.9);
        float field = u + v*.66;
        float lattice = 1.-smoothstep(.045,.245,abs(field-.52));
        float shaft = pow(.5+.5*sin(p.x*.34+p.y*.21+sin(p.y*.28+oceanTime*.36)),5.);
        float attenuation = smoothstep(0.,.65,waterDepth)*exp(-waterDepth*.069);
        outgoingLight *= vec3(.80,.97,1.10);
        outgoingLight += vec3(.062,.21,.25)*(lattice*.59 + shaft*.41)*attenuation;
      }
      #include <opaque_fragment>
    `);
}

export function underwaterShafts() {
  const positions = [[-21,-8],[-11,-24],[15,-22],[28,1],[-30,12], [4,24], [20,17]];
  for (const site of sites.filter(site => site.y < waterLevel)) {
    for (let i = 0; i < 7; i++) {
      const angle = i * 2.39996;
      const radius = site.r * (.47 + .13 * (i % 4));
      positions.push([site.x + Math.cos(angle)*radius, site.z + Math.sin(angle)*radius]);
    }
  }
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: T.FrontSide,
    blending: T.AdditiveBlending,
    uniforms: { time: oceanTime, immersion: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vLength;
      void main(){
        vec4 local = instanceMatrix * vec4(position,1.);
        vWorld = local.xyz;
        vNormal = normalize(mat3(instanceMatrix) * vec3(normal.x,0.,normal.z));
        vLength = uv.y;
        gl_Position = projectionMatrix * viewMatrix * local;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform float immersion;
      varying vec3 vWorld;
      varying vec3 vNormal;
      varying float vLength;
      void main() {
        vec3 ray = cameraPosition-vWorld;
        float range = length(ray);
        float chord = max(dot(normalize(vNormal),ray/max(range,.001)),0.);
        float taper = smoothstep(0.,.81,vLength) * (1.-smoothstep(.96,1.,vLength));
        float drift = .7 + .3*sin(time*.91 + vWorld.x*.38 + vWorld.z*.15);
        float visibility = smoothstep(2.,6.,range) * (1.-smoothstep(30.,75.,range));
        gl_FragColor = vec4(.12,.45,.52,chord*chord*taper*drift*visibility*immersion*.12);
        #include <colorspace_fragment>
      }
    `,
  });
  const geometry = new T.CylinderGeometry(.53, 1.9, 1, 16, 1, true);
  const transform = new T.Object3D();
  const shafts = new T.InstancedMesh(geometry, material, positions.length);
  positions.forEach(([x,z], index) => {
    const height = 11 + (index % 6) * 5.7;
    const width = .95 + .27 * (index % 4);
    transform.scale.set(width,height,width);
    transform.rotation.set(-.17,0,.28);
    transform.position.set(x+height*.13,waterLevel-height*.48,z+height*.08);
    transform.updateMatrix();
    shafts.setMatrixAt(index,transform.matrix);
  });
  shafts.renderOrder = 2;
  shafts.visible = false;
  return shafts;
}
