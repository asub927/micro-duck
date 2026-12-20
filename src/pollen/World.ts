import { GardenMotion, pollenCurrent, rootLight } from './GardenMotion';
import * as T from 'three';
import { addCaustics, underwaterShafts, waterSurface } from './Ocean';
import { waterLevel } from './Flight';
import { SolidWorld } from './Solids';
import { floor, maxAltitude, minAltitude, sites, worldRadius } from './map';

const TAU = Math.PI * 2;
const islandDepths = [14, 28, 16, 17, 24, 35, 21, 19, 31, 21, 24, 36];
const palette = [
  { top: '#8e9d57', edge: '#535633', stone: '#343e3e', leaf: '#789751', petal: '#ffca56', glow: '#ffd56f' },
  { top: '#7ea779', edge: '#415d58', stone: '#34434e', leaf: '#8ac797', petal: '#f5a1be', glow: '#d2ffc5' },
  { top: '#518b82', edge: '#3a636a', stone: '#2e4f62', leaf: '#5dcebb', petal: '#ffa9ab', glow: '#82f7e8' },
  { top: '#666371', edge: '#47485f', stone: '#32364c', leaf: '#7779a7', petal: '#b89ae8', glow: '#bcb3ff' },
  { top: '#a47d57', edge: '#784945', stone: '#48352e', leaf: '#c79460', petal: '#ffd383', glow: '#ffe8ae' },
  { top: '#637e88', edge: '#465c78', stone: '#354362', leaf: '#95b3c9', petal: '#e6caff', glow: '#c2f5ff' },
  { top: '#799c64', edge: '#46694b', stone: '#2c5040', leaf: '#9dde75', petal: '#e7ed77', glow: '#daff9f' },
  { top: '#65769b', edge: '#434e80', stone: '#303151', leaf: '#827fc2', petal: '#b9dfff', glow: '#a6fbff' },
  { top: '#789094', edge: '#576479', stone: '#39485f', leaf: '#a696bd', petal: '#bcebe4', glow: '#aef9e3' },
  { top: '#608e85', edge: '#3d6262', stone: '#2b484f', leaf: '#81b2a5', petal: '#88f4bb', glow: '#96ffe0' },
  { top: '#9b644e', edge: '#754540', stone: '#483039', leaf: '#b68f56', petal: '#ff8c4d', glow: '#ffc269' },
  { top: '#7c8d77', edge: '#435c64', stone: '#34495b', leaf: '#9bb29b', petal: '#f2e0af', glow: '#fff3c4' },
];

function random(seed: number) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const instanceDummy = new T.Object3D();

class Stamps {
  private matrices: T.Matrix4[] = [];
  private colors: T.Color[] = [];

  constructor(private readonly solid = false) {}

  add(x: number, y: number, z: number, sx: number, sy: number, sz: number, color: T.ColorRepresentation, rx = 0, ry = 0, rz = 0) {
    instanceDummy.position.set(x, y, z);
    instanceDummy.scale.set(sx, sy, sz);
    instanceDummy.rotation.set(rx, ry, rz);
    instanceDummy.updateMatrix();
    this.matrices.push(instanceDummy.matrix.clone());
    this.colors.push(new T.Color(color));
  }

  flush(parent: T.Object3D, geometry: T.BufferGeometry, material: T.Material) {
    if (!this.matrices.length) return;
    const mesh = new T.InstancedMesh(geometry, material, this.matrices.length);
    this.matrices.forEach((matrix, i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, this.colors[i]);
    });
    mesh.userData.solid = this.solid;
    parent.add(mesh);
    return mesh;
  }
}

function skyDome() {
  const material = new T.ShaderMaterial({
    side: T.BackSide, depthWrite: false, fog: false,
    uniforms: { time: { value: 0 }, immersion: { value: 0 } },
    vertexShader: `
      varying vec3 vDir;
      void main() {
        vDir = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec3 vDir;
      uniform float time;
      uniform float immersion;
      float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
      float noise(vec2 p){
        vec2 i=floor(p), f=fract(p);
        f=f*f*(3.-2.*f);
        return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);
      }
      float fbm(vec2 p){
        float v=0., w=.5;
        for(int i=0;i<5;i++){v+=noise(p)*w;p=mat2(.82,.57,-.57,.82)*p*2.03;w*=.5;}
        return v;
      }
      void main(){
        vec3 d=normalize(vDir);
        vec3 sun=normalize(vec3(-.37,.24,-1.));
        float l=max(dot(d,sun),0.);
        float h=max(d.y,0.);
        vec3 top=vec3(.006,.025,.092), horizon=vec3(.34,.29,.24);
        vec3 color=mix(horizon,top,smoothstep(-.035,.39,d.y));
        color=mix(color,vec3(.47,.135,.055),pow(l,12.)*.54);
        color+=vec3(.87,.31,.065)*pow(l,120.);
        float disk=smoothstep(.9978,.99835,l);
        color=mix(color,vec3(1.,.87,.61)*1.25,disk);
        vec2 uv=d.xz/(max(h,.018)+.13)*vec2(.74,1.55)+vec2(time*.003,.5);
        float n=fbm(uv+vec2(fbm(uv*.54)*1.1,0.));
        float cl=smoothstep(.49,.73,n)*smoothstep(-.03,.12,d.y)*(1.-smoothstep(.64,.98,d.y));
        vec3 cloud=mix(vec3(.07,.14,.19),vec3(.8,.3,.13),pow(l,5.));
        color=mix(color,cloud*mix(.84,1.23,smoothstep(.49,.68,n)),cl*.83);
        vec2 sky=d.xz/(1.+h)*152.;
        float seed=hash(floor(sky));
        float star=1.-smoothstep(.01,.14,length(fract(sky)-.5));
        color+=vec3(1.,.88,.58)*star*step(.93,seed)*smoothstep(.09,.32,h)*(.7+.3*sin(time+seed*673.));
        vec3 submerged=mix(vec3(.005,.026,.069),vec3(.013,.086,.14),smoothstep(-.64,.27,d.y));
        float rays=pow(.5+.5*sin(d.x*19.+d.z*9.+fbm(d.xz*4.+time*.04)*3.),5.);
        submerged+=vec3(.026,.083,.095)*rays*smoothstep(-.35,.65,d.y);
        color=mix(color,submerged,immersion);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(740, 24, 16), material);
  mesh.renderOrder = -20;
  return mesh;
}

function terrain(radius: number, depth: number, top: T.ColorRepresentation, edge: T.ColorRepresentation, stone: T.ColorRepresentation, seed: number) {
  const rng = random(seed);
  const sides = 64;
  const pos: number[] = [];
  const col: number[] = [];
  const vertices: T.Vector3[][] = [];
  const offsets = Array.from({ length: sides }, (_, j) => {
    const a = j * TAU / sides;
    return .98 + rng() * .04 + (seed >= 57 ? .031 * Math.sin(a * (3 + seed % 3)) + .018 * Math.cos(a * 7) : 0);
  });
  const shades = [new T.Color(top),new T.Color(top),new T.Color(top),new T.Color(top),new T.Color(edge),new T.Color(stone),new T.Color(stone),new T.Color(stone)];
  const levels = [[0,0],[.27,0],[.57,0],[.84,0],[1,0],[.97,-.12],[.68,-.46],[.21,-1]];
  levels.forEach(([r,h], i) => {
    vertices.push(offsets.map((offset, j) => {
      const a = TAU * j / sides;
      // Circumscribe the circular contact edge with the terrain polygon.
      const irregularity = i === 0 ? 0 : i === 4 ? 1 / Math.cos(Math.PI / sides) : offset * (.95 + rng() * .10);
      const y = i < 5 ? 0 : (h + (rng()-.5)*.15) * depth;
      return new T.Vector3(Math.cos(a)*r*radius*irregularity,y,Math.sin(a)*r*radius*irregularity);
    }));
  });
  const tri = (a: T.Vector3,b: T.Vector3,c: T.Vector3, level: number) => {
    const shade = shades[level].clone().multiplyScalar(level < 4 ? .92 + rng() * .15 : .80 + rng() * .31);
    [a,b,c].forEach(vertex => {
      pos.push(vertex.x,vertex.y,vertex.z);
      col.push(shade.r,shade.g,shade.b);
    });
  };
  for (let i=0;i<levels.length-1;i++) {
    for (let j=0;j<sides;j++) {
      const k=(j+1)%sides, a=vertices[i], b=vertices[i+1];
      tri(a[j],a[k],b[j],i);
      tri(a[k],b[k],b[j],i);
    }
  }
  const bottom = new T.Vector3(0,-depth*1.06,0);
  const last = vertices.at(-1)!;
  last.forEach((v,i) => tri(v,last[(i+1)%sides],bottom,7));
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(col,3));
  geometry.computeVertexNormals();
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.99,side:T.DoubleSide,flatShading:true});
  material.onBeforeCompile=(shader) => {
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 groundPosition;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\ngroundPosition = position;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 groundPosition;
        float grainHash(vec2 p){ return fract(sin(dot(p,vec2(93.13,38.74)))*43758.5453); }
        float brushNoise(vec2 p){
          vec2 i=floor(p), f=fract(p);
          f=f*f*(3.-2.*f);
          return mix(mix(grainHash(i),grainHash(i+vec2(1,0)),f.x),mix(grainHash(i+vec2(0,1)),grainHash(i+1.),f.x),f.y);
        }`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec2 p=groundPosition.xz;
        p=mat2(.86,.51,-.51,.86)*p;
        float grass=smoothstep(.42,.78,brushNoise(p*vec2(7.8,14.))*0.68+brushNoise(p*1.45)*.32);
        float upper=smoothstep(-.48,.1,groundPosition.y);
        float grain=brushNoise(vec2(p.x*.81+p.y*.93,groundPosition.y*4.1+p.y*.25));
        diffuseColor.rgb *= mix(.80+.33*grain,.86+.21*brushNoise(p*.63)+.23*grass,upper);`);
    addCaustics(shader);
  };
  return new T.Mesh(geometry,material);
}

const matte = new T.MeshStandardMaterial({ roughness:.88, flatShading:true });
matte.onBeforeCompile = addCaustics;
const bright = new T.MeshStandardMaterial({ roughness:.52, flatShading:true, emissive:0x5c4824, emissiveIntensity:.22 });
const rockGeo = new T.IcosahedronGeometry(1, 0);
const leafGeo = new T.IcosahedronGeometry(1, 1);
const stemGeo = new T.CylinderGeometry(.55, 1, 1, 5);
const slabGeo = new T.BoxGeometry(1, 1, 1);
const flowerBaseSolid = new T.CylinderGeometry(1.52,1.52,.38,12);
const bellSolid = new T.CylinderGeometry(.38,.86,1.16,14);
const shadeGeo = new T.PlaneGeometry(2,2);
shadeGeo.rotateX(-Math.PI/2);

function shadeMaterial() {
  const canvas=document.createElement('canvas');
  canvas.width=64;
  canvas.height=64;
  const ctx=canvas.getContext('2d')!;
  const falloff=ctx.createRadialGradient(32,32,1,32,32,31);
  falloff.addColorStop(0,'rgba(18,29,23,0.43)');
  falloff.addColorStop(.46,'rgba(22,32,26,0.26)');
  falloff.addColorStop(.8,'rgba(26,38,28,0.075)');
  falloff.addColorStop(1,'rgba(32,43,31,0)');
  ctx.fillStyle=falloff;
  ctx.fillRect(0,0,64,64);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return new T.MeshBasicMaterial({map,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1});
}

function decorate(parent: T.Object3D, index: number, radius: number) {
  const rng = random(2301 + 63 * index);
  const scheme = palette[index];
  const shadows=new Stamps();
  const rocks = new Stamps(true), leaves = new Stamps(), stems = new Stamps(), petals = new Stamps();
  const ruins = new Stamps(), trunks = new Stamps(true), pillars = new Stamps(true);
  const flower = (x: number,z: number,s: number, phase: number, y = 0) => {
    stems.add(x,y+s*.64,z,s*.065,s*1.28,s*.065,scheme.leaf,0,0,-.07);
    const core = index === 0 ? '#e79733' : scheme.glow;
    petals.add(x,y+s*1.33,z,s*.31,s*.2,s*.31,core);
    for(let k=0;k<5;k++) {
      const a=phase+k*TAU/5;
      petals.add(x+Math.cos(a)*s*.31,y+s*1.36,z+Math.sin(a)*s*.31,s*.32,s*.11,s*.18,scheme.petal,0,-a,-.26);
    }
    const a=phase+1.2;
    leaves.add(x+Math.cos(a)*s*.19,y+s*.48,z+Math.sin(a)*s*.19,s*.25,s*.056,s*.11,scheme.leaf,0,-a,-.18);
  };

  for(let i=0;i<(index < 4 ? 460 : 208);i++) {
    const a=rng()*TAU, r=Math.sqrt(rng())*radius*.985;
    const x=Math.cos(a)*r, z=Math.sin(a)*r;
    if(r<3.15 || (index===0 && ((Math.abs(x)<1.53 && z>0) || (Math.abs(x-2.55)<1.33 && z>7.4)))) continue;
    const density=Math.sin(x*.92+z*.18)+Math.cos(z*.67-x*.44);
    const s=.1+rng()*.48;
    if(density>-.25) flower(x,z,s*(index===2?1.8:1),a);
    if(i%2===0) shadows.add(x+.13,.017,z+.15,.29+s*.46,1,.34+s*.58,'#ffffff',0,.51);
    for(let blade=0;blade<3;blade++) {
      const h=(.13+rng()*.5)*(index===2?1.8:1);
      const shade=new T.Color(scheme.leaf).multiplyScalar(.72+rng()*.62);
      leaves.add(x+(rng()-.5)*.45,h*.15,z+(rng()-.5)*.45,.028,h*.71,.062,shade,.17,a,(rng()-.5)*.83);
    }
  }

  for(let i=0;i<88;i++) {
    const a=rng()*TAU;
    const r=(.71+rng()*.27)*radius, s=.28+rng()*.93;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    rocks.add(x,-.23,z,s*1.5,s*.9,s,scheme.edge,.12,a,.12);
    if(i%3===0) rocks.add(x*.99,-.55-rng()*2,z*.99,s*1.8,s*2,s*1.35,scheme.stone,.27,a,.42);
  }

  for(let i=0;i<19;i++) {
    const a=i*2.39996, r=(.49+rng()*.43)*radius;
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    if(index===0 && z>2 && Math.abs(x)<5.6) continue;
    const h = (1.7+rng()*3.4)*(index===1?1.33:1);
    shadows.add(x+.2,.022,z+.31,1.04,1,1.32,'#ffffff',0,.58);
    if (index < 2) {
      shadows.add(x+h*.22,.024,z+h*.31,h*.41,1,h*.56,'#ffffff',0,.58);
      trunks.add(x,h*.41,z,.24,h*.88,.23,index===0?'#4b4539':'#3f5e56',0,a,-.14);
      for(let j=0;j<5;j++) {
        const b=j*TAU/5+a, ox=Math.cos(b)*h*.29, oz=Math.sin(b)*h*.29;
        stems.add(x+ox*.51,h*.70,z+oz*.51,.11,h*.42,.11,'#514e39',0,-b,-.82);
        for(let k=0;k<5;k++){
          const size=.49+rng()*.58, y=h*(.73+rng()*.24);
          const color=new T.Color(index===0 ? (k===0?'#dfb953':'#91a85d') : (k<2?'#d1a2b0':'#79ad84')).multiplyScalar(.81+rng()*.41);
          leaves.add(x+ox+(rng()-.5)*1.25,y,z+oz+(rng()-.5)*1.25,size*1.62,size*.54,size,color,.14,b,.21);
        }
      }
    } else {
      for(let j=0;j<6;j++){
        const b=j*TAU/6+a;
        const s=h*(.22+rng()*.61);
        const color=new T.Color(j%3===0?scheme.petal:scheme.leaf).multiplyScalar(.53+rng()*.44);
        const dx=Math.cos(b)*s*.31,dz=Math.sin(b)*s*.31;
        leaves.add(x+dx,s*.36,z+dz,.17,s*.49,.25,color,Math.sin(b)*.47,0,-Math.cos(b)*.47);
        flower(x+dx*1.8,z+dz*1.8,s*.31,b,s*.51);
      }
    }
  }

  for(let i=0;i<48;i++){
    const a=i*TAU/48;
    const r=2.82 + (i%2)*.12;
    const c=i%4===0?'#bd9660':scheme.stone;
    ruins.add(Math.cos(a)*r,.045,Math.sin(a)*r,.65,.13,.34,c,0,-a,0);
    if(i%4===0) ruins.add(Math.cos(a)*r,.134,Math.sin(a)*r,.28,.027,.075,scheme.glow,0,-a,0);
  }

  for(let i=0;i<7;i++){
    const a=i*TAU/7+.3;
    const r=radius*(index===3?.78:.87);
    const h=(index===3?2.7:.9)*(1+rng()*.7);
    const x=Math.cos(a)*r,z=Math.sin(a)*r;
    pillars.add(x,h*.5,z,.55,h,.6,scheme.stone,0,-a,.12);
    pillars.add(x,h*.81,z,.64,.10,.64,scheme.glow,0,-a,.12);
    if(index===3) pillars.add(x,h*1.02,z,.71,.23,.71,scheme.edge,0,-a,.12);
  }

  for(let i=0;i<22;i++){
    const a=i*TAU/22;
    flower(Math.cos(a)*(3.45+rng()*.7),Math.sin(a)*(3.45+rng()*.7),.31+rng()*.83,a);
  }

  if(index===0){
    for(let i=0;i<13;i++){
      const z=3.26+i*.66;
      const x=.51*Math.sin(i*.4);
      ruins.add(x,.015,z,1.22+rng()*.41,.07,.57,'#8d8567',0,(rng()-.5)*.3,0);
    }
  }

  shadows.add(.14,.027,.31,1.49,1,1.63,'#ffffff');
  shadows.flush(parent,shadeGeo,shadeMaterial());
  rocks.flush(parent,rockGeo,matte);
  const foliage = leaves.flush(parent,leafGeo,matte);
  stems.flush(parent,stemGeo,matte);
  trunks.flush(parent,stemGeo,matte);
  pillars.flush(parent,slabGeo,matte);
  const blooms = petals.flush(parent,leafGeo,bright);
  ruins.flush(parent,slabGeo,matte);
  return (detailed: boolean) => {
    const geometry = detailed ? leafGeo : rockGeo;
    if (foliage) foliage.geometry = geometry;
    if (blooms) blooms.geometry = geometry;
  };
}

function restorationFlower(parent: T.Object3D, index: number) {
  const scheme=palette[index];
  const stemMat = new T.MeshStandardMaterial({color:scheme.stone,metalness:.48,roughness:.43});
  const lightMat = new T.MeshStandardMaterial({color:scheme.glow,emissive:scheme.glow,emissiveIntensity:.72,roughness:.43});
  const petalMat = new T.MeshStandardMaterial({color:scheme.petal,emissive:scheme.petal,emissiveIntensity:.21,roughness:.36,flatShading:true});
  const base = new T.Mesh(new T.CylinderGeometry(1.08,1.66,.38,12),stemMat);
  base.position.y=.19;
  base.userData.solid = flowerBaseSolid;
  parent.add(base);
  const dish=new T.Mesh(new T.TorusGeometry(.95,.06,7,32),lightMat);
  dish.rotation.x=Math.PI/2;
  dish.position.y=.39;
  parent.add(dish);
  const rotor=new T.Group();
  rotor.position.y=1.37;
  parent.add(rotor);
  const core=new T.Mesh(new T.IcosahedronGeometry(.42,1),lightMat);
  core.position.y=.21;
  core.userData.solid = true;
  rotor.add(core);
  const petals=new Stamps(), reeds=new Stamps();
  for(let i=0;i<9;i++){
    const a=i*TAU/9;
    petals.add(Math.cos(a)*.73,.09,Math.sin(a)*.73,.79,.12,.29,scheme.petal,0,-a,.35);
    petals.add(Math.cos(a)*.56,-.23,Math.sin(a)*.56,.63,.092,.14,scheme.petal,0,-a,-.34);
    reeds.add(Math.cos(a)*.17,.73,Math.sin(a)*.17,.065,.8,.065,scheme.glow,0,-a,.10);
  }
  petals.flush(rotor,leafGeo,petalMat);
  reeds.flush(parent,stemGeo,stemMat);
  const glint = new T.Mesh(new T.TorusGeometry(1.29,.021,5,40),lightMat);
  glint.rotation.set(1.35,.2,.28);
  rotor.add(glint);
  return { rotor, lightMat, petalMat };
}

function splitHalo(radius: number, color: number) {
  const group=new T.Group();
  const stone=new T.MeshStandardMaterial({color:0x4f605d,metalness:.38,roughness:.69});
  const enamel=new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.64,metalness:.25,roughness:.33});
  for(const [start,arc] of [[.27,3.47],[4.09,1.56]]){
    const outer=new T.Mesh(new T.TorusGeometry(radius,radius*.046,7,45,arc),stone);
    outer.rotation.z=start;
    outer.userData.solid = true;
    group.add(outer);
    const inner=new T.Mesh(new T.TorusGeometry(radius*.953,radius*.013,5,46,arc),enamel);
    inner.rotation.z=start;
    inner.position.z=radius*.039;
    group.add(inner);
  }
  const blocks=new Stamps();
  for(let i=0;i<29;i++){
    const a=.31+i*.113;
    blocks.add(radius*Math.cos(a),radius*Math.sin(a),radius*.039,radius*.083,radius*.047,radius*.097,i%4===0?'#bda568':'#768780',0,0,a);
  }
  blocks.flush(group,slabGeo,matte);
  return group;
}

function waterfall() {
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,fog:true,
    uniforms:T.UniformsUtils.merge([T.UniformsLib.fog,{time:{value:0}}]),
    vertexShader:`
      varying vec2 vUv;
      uniform float time;
      #include <fog_pars_vertex>
      void main(){
        vUv=uv;
        vec3 pos=position;
        pos.x*=1.+pow(1.-uv.y,3.)*.48;
        pos.z+=sin(time*1.5+uv.y*7.+uv.x*5.)*.17;
        vec4 mvPosition=modelViewMatrix*vec4(pos,1.);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      varying vec2 vUv;
      uniform float time;
      #include <fog_pars_fragment>
      void main(){
        float p=vUv.x, y=vUv.y;
        float ribbon=sin(p*60.+sin(p*54.+y*17.+time*1.4));
        float churn=sin(y*76.+time*10.+p*14.)*.35+sin(y*123.+time*14.-p*30.)*.2;
        float stripes=smoothstep(-.58,1.,ribbon*.52+churn);
        float edge=smoothstep(0.,.23,min(p,1.-p));
        vec3 color=mix(vec3(.26,.63,.62),vec3(.89,1.,.83),stripes);
        gl_FragColor=vec4(color,edge*(.25+stripes*.58)*smoothstep(0.,.12,y));
        #include <fog_fragment>
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  return new T.Mesh(new T.PlaneGeometry(3.9,23.4,9,17),material);
}

function architecture(parent: T.Object3D,index: number) {
  const shells=new Stamps(true), lamps=new Stamps(), rocks=new Stamps(true);
  const light=new T.MeshStandardMaterial({emissive:index===3?0xd2823d:0x45cbbd,emissiveIntensity:1.2,roughness:.65});
  if(index===2){
    for(let i=0;i<5;i++){
      const a=i*TAU/5, x=Math.cos(a)*10.4,z=Math.sin(a)*10.4;
      shells.add(x,2.8,z,1,5.5,.87,'#3d6664',.08,a,.06);
      shells.add(x,5.53,z,1.35,.25,1.34,'#6c9290',.08,a,.06);
      const lathe=new T.Mesh(new T.LatheGeometry([new T.Vector2(.19,.61),new T.Vector2(.37,.57),new T.Vector2(.44,.40),new T.Vector2(.57,.05),new T.Vector2(.86,-.38),new T.Vector2(.92,-.55),new T.Vector2(.75,-.51),new T.Vector2(.58,-.35),new T.Vector2(.31,.20)],14),matte.clone());
      lathe.material.color.set('#7b9d87');
      lathe.position.set(x+Math.cos(a)*.81,4.6,z+Math.sin(a)*.81);
      lathe.userData.solid = bellSolid;
      parent.add(lathe);
      lamps.add(lathe.position.x,3.95,lathe.position.z,.27,.43,.27,'#82f5ec');
    }
  }
  if(index===3){
    for(let k=0;k<11;k++){
      const z=1.5-k*1.28;
      const a=(k*.62), upper=5.8+Math.sin(a)*.47;
      rocks.add(-5.2,2.6,z,2.35,4.2,2.3,'#42435b',a,.16,.19);
      rocks.add(5.3,2.3,z,2.3,3.7,2.05,'#45485c',a,.28,-.19);
      rocks.add(-2.65,upper,z,4.5,1.68,2.5,'#46506a',a,.40,.41);
      rocks.add(2.75,upper+.39,z,4.2,1.63,2.69,'#374659',a,.18,-.37);
      const side=k%2===0?1:-1;
      shells.add(3.13*side,.69,z,.89,1.36,1,'#626377',0,.11,0);
      shells.add(3.13*side,1.78,z,.69,.79,.65,'#96978e',.11,.19,0);
      lamps.add(2.73*side,.93,z,.07,.28,.61,'#ffbf6b');
      lamps.add(3.13*side,1.79,z+.32,.36,.10,.04,'#ffd590');
    }
    for(let i=0;i<5;i++){
      const x=-4+2*i;
      shells.add(x,2.55,-11.6,1.55,5.04,.53,'#51556d');
      lamps.add(x,2.95,-11.24,.22,2.4,.045,'#ffc476');
    }
  }
  shells.flush(parent,slabGeo,matte);
  lamps.flush(parent,slabGeo,light);
  rocks.flush(parent,rockGeo,matte);
}

function orchardDetails(parent: T.Object3D) {
  const rng=random(3387);
  const ropeMaterial=new T.MeshStandardMaterial({color:'#48664e',roughness:.94,flatShading:true});
  const oreMaterial=new T.MeshStandardMaterial({color:'#7c8f83',metalness:.54,roughness:.43});
  const finMaterial=new T.MeshStandardMaterial({color:'#d2c08d',metalness:.25,roughness:.48});
  const leaves=new Stamps();
  const vanes:T.Group[]=[];
  for(let i=0;i<16;i++){
    const a=i*TAU/16+.17;
    const radius=16.1+rng()*2.2;
    const x=Math.cos(a)*radius,z=Math.sin(a)*radius;
    const depth=3.3+rng()*9.1;
    const drift=(rng()-.5)*3.8;
    const line=new T.CatmullRomCurve3([
      new T.Vector3(x,-.2,z),
      new T.Vector3(x*1.04,-depth*.25,z*1.025),
      new T.Vector3(x*.93+drift*.6,-depth*.66,z*.96),
      new T.Vector3(x*.86+drift,-depth,z*.86),
    ]);
    parent.add(new T.Mesh(new T.TubeGeometry(line,9,.065+rng()*.105,4),ropeMaterial));
    for(let j=0;j<9;j++){
      const u=(j+.4)/10;
      const p=line.getPoint(u);
      leaves.add(p.x+(rng()-.5)*.63,p.y,p.z+(rng()-.5)*.63,.18,.59*(1.12-u),.17,j%3===0?'#aaba75':'#68986b',.18,a,j%2===0?.62:-.72);
    }
  }
  leaves.flush(parent,leafGeo,matte);
  for(let i=0;i<4;i++){
    const a=TAU*i/4+.76;
    const x=Math.cos(a)*11.8,z=Math.sin(a)*11.8;
    const base=new T.Mesh(new T.CylinderGeometry(.075,.26,4.1,6),oreMaterial);
    base.position.set(x,2,z);
    base.userData.solid = true;
    parent.add(base);
    const rotor=new T.Group();
    rotor.position.set(x,4.05,z);
    rotor.rotation.y=a*.37;
    parent.add(rotor);
    const pivot=new T.Group();
    rotor.add(pivot);
    vanes.push(pivot);
    for(let j=0;j<3;j++){
      const blade=new T.Mesh(new T.BoxGeometry(.29,1.24,.059),finMaterial);
      const phi=j*TAU/3;
      blade.position.set(-Math.sin(phi)*.81,Math.cos(phi)*.81,.05);
      blade.rotation.set(.24,.16,phi);
      pivot.add(blade);
    }
  }
  return vanes;
}

function boundary() {
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, side: T.DoubleSide,
    blending: T.AdditiveBlending,
    uniforms: { time: {value: 0} },
    vertexShader: `
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        vUv = uv;
        vWorld = (modelMatrix * vec4(position, 1.)).xyz;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.);
      }`,
    fragmentShader: `
      uniform float time;
      varying vec3 vWorld;
      varying vec2 vUv;
      void main() {
        float distanceFade = 1. - smoothstep(20., 200., distance(cameraPosition, vWorld));
        float strands = pow(.5 + .5 * sin(vUv.x * 1005.31 + sin(vWorld.y * .14 - time) * .38), 26.);
        float bands = pow(.5 + .5 * sin((vWorld.y + 6.) * .16 - time * .48), 26.);
        float ring = exp(-abs(vWorld.y + 6.) * 1.62);
        float veil = smoothstep(0., .08, vUv.y) * (1. - smoothstep(.90, 1., vUv.y));
        float opacity = max(distanceFade * veil * (.06 + strands * .31 + bands * .11), ring * .52 * distanceFade);
        gl_FragColor = vec4(mix(vec3(.42, .82, .72), vec3(.86, 1., .75), ring), opacity);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.CylinderGeometry(worldRadius,worldRadius,maxAltitude-minAltitude,160,1,true),material);
  mesh.position.y = (maxAltitude + minAltitude) / 2;
  mesh.renderOrder = 3;
  return mesh;
}

function regionalLandmark(parent: T.Object3D, index: number, radius: number) {
  const scheme = palette[index];
  const rng = random(910 + index * 172);
  const rock = new Stamps(true), wall = new Stamps(true), shaft = new Stamps(true), light = new Stamps();
  const lit = new T.MeshStandardMaterial({ color: scheme.glow, emissive: scheme.glow, emissiveIntensity: .42, roughness: .65 });
  const frame = new T.MeshStandardMaterial({color: scheme.edge, metalness: .32, roughness: .55 });
  const arc = (x: number, y: number, z: number, size: number, thickness: number, angle: number, span: number, glowing = false) => {
    const piece = new T.Mesh(new T.TorusGeometry(size,thickness,6,32,span),glowing ? lit : frame);
    piece.position.set(x,y,z);
    piece.rotation.z = angle;
    piece.userData.solid = !glowing;
    parent.add(piece);
    return piece;
  };

  if (index === 4) {
    // Wind pipes bound in copper straps.
    for (let i=0;i<19;i++) {
      const a = i*2.39996, r = radius*(.44 + rng()*.43);
      const x=Math.cos(a)*r, z=Math.sin(a)*r, h=6+rng()*20, w=1.4+rng()*2.2;
      rock.add(x,1.1,z,w*1.64,2.6,w*1.51,scheme.stone,0,a);
      shaft.add(x,h*.48,z,w,h,w,scheme.edge,0,a,.11*Math.sin(a));
      shaft.add(x,h*.83,z,w*.9,.7,w*.9,scheme.petal,0,a);
      shaft.add(x,h*.96,z,w*1.06,1.5,w*1.06,scheme.top,0,a);
      light.add(x,h*.99,z,w*.39,.47,w*.39,scheme.glow);
    }
  } else if (index === 5) {
    // Flooded nave with open pointed vaulting.
    for (let i=0;i<7;i++) {
      const z=(i-3)*6.8;
      for (const side of [-1, 1]) {
        wall.add(side*11,5.3,z,2.35,10.6,2.3,scheme.edge);
        wall.add(side*11,1,z,3.2,2,3.2,scheme.stone);
        light.add(side*10.6,5,z+1.18,.22,6.25,.11,scheme.glow);
        arc(side*4.45,8.9,z,7.3,.54,side===1?.44:.90,1.80);
      }
    }
    arc(0,12,-21.4,4.5,.32,0,TAU,true);
  } else if (index === 6) {
    // Bioluminescent marsh lanterns on forked stems.
    for (let i=0;i<34;i++) {
      const a=i*2.39996, r=radius*(.24+rng()*.7), h=2+rng()*5.8;
      const x=Math.cos(a)*r,z=Math.sin(a)*r;
      shaft.add(x,h*.42,z,.16,h,.18,scheme.stone,.16,a,.25);
      for (let j=0;j<3;j++) {
        const b=a+j*TAU/3, off=.7+rng()*.6, dy=(j-1)*.62;
        rock.add(x+Math.cos(b)*off,h*.79+dy,z+Math.sin(b)*off,.65,1.25,.65,scheme.leaf,.26,b,.32);
        light.add(x+Math.cos(b)*off,h*.67+dy,z+Math.sin(b)*off,.46,1.0,.46,scheme.glow,.26,b,.32);
      }
    }
  } else if (index === 7) {
    // An elevated open telescope, leaving the restoration platform clear.
    for (const x of [-9,9]) {
      wall.add(x,6.4,-11,1.6,12.8,2.4,scheme.edge,0,0,-x*.021);
      light.add(x,6.0,-9.77,.12,10.8,.13,scheme.glow,0,0,-x*.021);
    }
    const glass = new T.MeshStandardMaterial({color:scheme.petal,metalness:.58,roughness:.16,transparent:true,opacity:.55,depthWrite:false});
    const rim = arc(0,14,-11,8.1,.63,0,TAU);
    const lens = new T.Mesh(new T.SphereGeometry(1,24,12),glass);
    lens.scale.set(7.6,7.6,.67);
    lens.position.copy(rim.position);
    lens.rotation.x = rim.rotation.x = -.51;
    lens.userData.solid = leafGeo;
    parent.add(lens);
    arc(0,14,-10.55,7.43,.12,0,TAU,true).rotation.x = -.51;
    arc(0,14,-11.4,8.6,.28,0,TAU).rotation.y = Math.PI/2;
  } else if (index === 8) {
    // Crown of inclined mirrors.
    for (let i=0;i<19;i++) {
      const a=TAU*i/19,r=radius*.76,h=8+13*Math.pow(.5+.5*Math.cos(a+.4),2);
      const x=Math.cos(a)*r,z=Math.sin(a)*r;
      wall.add(x,h*.25,z,3.4,h*.52,2.4,scheme.stone,0,-a);
      rock.add(x,h*.68,z,3.4,h*.51,.94,scheme.edge,.34,-a,-.25);
      light.add(x-.45*Math.sin(a),h*.73,z+.45*Math.cos(a),2.6,h*.31,.29,i%2===0?'#a2f7f4':'#bed4fa',.34,-a,-.25);
    }
  } else if (index === 9) {
    // Vertebrae and broken ribs of a seed ferry.
    for (let i=0;i<16;i++) {
      const z=31-i*4.0,x=6.5*Math.sin(i*.16)+8,r=4+i*.29;
      for (const side of [-1,1]) {
        arc(x+side*1.8,r*.6,z,r,.60,side===1?-.41:1.9,i%4===0?1.22:1.65);
        wall.add(x+side*3,.29,z,2.4,.53,2.7,scheme.edge,0,.15*side);
        light.add(x+side*3,.6,z,.93,.08,1.26,scheme.glow);
      }
      rock.add(x+r*.8,r*1.65,z,1.8,.88,2.6,scheme.top);
    }
  } else if (index === 10) {
    // A split crater rim with mineral veins. The approach from the west stays open.
    for (let i=0;i<31;i++) {
      const a=TAU*i/31;
      if (a>2.62 && a<3.8) continue;
      const r=radius*(.71+rng()*.2), h=3.6+rng()*8.4;
      const x=Math.cos(a)*r,z=Math.sin(a)*r,w=2+rng()*4;
      rock.add(x,h*.28,z,w,h,w*.9,scheme.stone,.23,a,.38);
      rock.add(x*.91,h*.13,z*.91,.77,h*.84,1.24,scheme.petal,.25,a,-.38);
      light.add(x*.88,h*.12,z*.88,.27,h*.54,.38,scheme.glow,.25,a,-.38);
    }
  } else if (index === 11) {
    // Staggered ruined colonnade and shell canopy.
    for (let i=0;i<9;i++) {
      const z=22-i*5.8;
      for (const side of [-1,1]) {
        const x=side*(12.8+i*.3), h=i===2 && side===-1 ? 4 : 11.4+i*.32;
        wall.add(x,.42,z,3.7,.8,3.7,scheme.stone);
        shaft.add(x,h*.49,z,1.42,h,1.42,scheme.top,0,Math.PI/6,.08*side);
        wall.add(x,h,z,3.0,.55,3.0,scheme.edge);
        light.add(x,h*.86,z,1.56,.20,1.56,scheme.glow);
      }
    }
    for (let i=0;i<7;i++) {
      const a=(i-3)*.24;
      const rib=arc(0,4,-26,10.1,.46,.19,Math.PI-.38);
      rib.rotation.y=a;
    }
  }

  rock.flush(parent,rockGeo,matte);
  wall.flush(parent,slabGeo,matte);
  shaft.flush(parent,stemGeo,matte);
  light.flush(parent,leafGeo,lit);
}

function pollen() {
  const rng=random(714), positions:number[]=[], phases:number[]=[];
  for(const s of sites){
    for(let i=0;i<230;i++){
      const a=rng()*TAU,r=Math.sqrt(rng())*s.r*1.17;
      positions.push(s.x+Math.cos(a)*r,s.y+.21+Math.pow(rng(),1.75)*10,s.z+Math.sin(a)*r);
      phases.push(rng());
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('phase',new T.Float32BufferAttribute(phases,1));
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    uniforms:{time:{value:0},under:{value:0}},
    vertexShader:`
      uniform float time;
      attribute float phase;
      varying float opacity;
      void main(){
        vec3 p=position;
        p.x+=sin(time*.53+phase*43.)*(.35+phase*1.7);
        p.z+=cos(time*.45+phase*29.)*.82;
        p.y+=sin(time*.59+phase*13.)*.32;
        vec4 mv=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mv;
        opacity=(.27+.63*pow(.5+.5*sin(time*1.9+phase*87.),2.))*clamp(1.+mv.z/125.,0.,1.);
        gl_PointSize=clamp((56.+phase*65.)/max(-mv.z,.1),1.8,24.0);
      }`,
    fragmentShader:`
      uniform float under;
      varying float opacity;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float a=(.55*exp(-d*d*4.)+exp(-d*d*42.))*(1.-smoothstep(.69,1.,d));
        vec3 col=mix(vec3(1.,.68,.21),vec3(.38,1.,.88),under);
        gl_FragColor=vec4(col,a*opacity);
        #include <colorspace_fragment>
      }`,
  });
  return new T.Points(geometry,material);
}

export class World {
  readonly solids = new SolidWorld();
  private readonly motion: GardenMotion;
  private readonly roots = sites.map((s,i) => rootLight(s.r, palette[i].glow));
  private readonly bloomTimes = new Map<number, number>();

  bloom(index: number, time: number) {
    this.bloomTimes.set(index, time);
  }

  private coverShadow = new T.Mesh(shadeGeo, shadeMaterial());
  private sky=skyDome();
  private water=waterSurface(islandDepths);
  private shafts=underwaterShafts();
  private stream=waterfall();
  private dust=pollen();
  private fog=new T.FogExp2('#638593',.0049);
  private ambient=new T.HemisphereLight('#97c6ea','#435454',2.12);
  private sun=new T.DirectionalLight('#ffd48c',2.45);
  private flowers: ReturnType<typeof restorationFlower>[] = [];
  private routes: T.Points<T.BufferGeometry,T.ShaderMaterial>[] = [];
  private halo: T.Group;

  private detail: { group: T.Group; plants: T.Group; landmark: T.Group; setDetail: ReturnType<typeof decorate> }[] = [];
  private boundary = boundary();

  private vanes: T.Group[] = [];
  private distant=new T.Group();
  private nearFog=new T.Color('#638593');
  private deepFog=new T.Color('#16485e');
  private upperLight=new T.Color('#97c6ea');
  private lowerLight=new T.Color('#82c4df');
  private daylight=new T.Color('#ffd48c');
  private refractedLight=new T.Color('#96e2e9');
  private mist=new T.Group();

  constructor(scene: T.Scene) {
    this.motion = new GardenMotion(scene);
    this.coverShadow.scale.set(1.05, 1, .87);
    scene.add(this.coverShadow);
    scene.fog=this.fog;
    this.sun.position.set(-32,39,-48);
    const fill=new T.DirectionalLight('#9cd4ec',.55);
    fill.position.set(15,10,27);
    scene.add(this.sky,this.sun,fill,this.ambient,this.water,this.shafts,this.dust,this.distant,this.mist,this.boundary);
    this.water.renderOrder=1;
    this.dust.renderOrder=2;

    const rng=random(1991);
    const farRocks=new Stamps(true);
    for(let i=0;i<35;i++){
      const a=(i/35)*TAU, r=87+rng()*109;
      const h=5+rng()*37;
      const x=Math.cos(a)*r, z=Math.sin(a)*r, width=6+rng()*19, depth=5+rng()*20;
      if (sites.slice(4).some(s=>Math.hypot(s.x-x,s.z-z)<s.r+Math.max(width,depth)+3)) continue;
      farRocks.add(x,h*.14-7,z,width,h,depth,'#56827b',.2,a,.18);
    }
    for (let i=0;i<58;i++) {
      const a=(i+rng()*.58)*TAU/58, r=worldRadius+35+rng()*130;
      const h=12+rng()*50;
      farRocks.add(Math.cos(a)*r,-21+h*.39,Math.sin(a)*r,12+rng()*33,h,10+rng()*34,'#688a80',.23,a,.16);
    }
    farRocks.flush(this.distant,rockGeo,matte);
    const seabed=new T.Mesh(new T.PlaneGeometry(1500,1500,64,64),new T.MeshStandardMaterial({color:'#335b60',roughness:1,flatShading:true}));
    seabed.material.onBeforeCompile=addCaustics;
    const seabedVertices=seabed.geometry.attributes.position;
    for(let i=0;i<seabedVertices.count;i++){
      const x=seabedVertices.getX(i),z=-seabedVertices.getY(i);
      const y=Math.min(minAltitude,floor(x,z))-.12-rng()*1.45;
      seabedVertices.setZ(i,y-minAltitude);
    }
    seabed.geometry.computeVertexNormals();
    seabed.rotation.x=-Math.PI/2;
    seabed.position.y=minAltitude;
    scene.add(seabed);

    sites.forEach((s,i) => {
      const group=new T.Group();
      group.position.set(s.x,s.y,s.z);
      scene.add(group);
      const scheme=palette[i];
      const plants = new T.Group();
      const landmark = new T.Group();
      group.add(this.roots[i]);
      group.add(terrain(s.r,islandDepths[i],scheme.top,scheme.edge,scheme.stone,53+i),plants,landmark);
      this.detail.push({ group, plants, landmark, setDetail: decorate(plants,i,s.r) });
      if (i < 4) architecture(landmark,i);
      else regionalLandmark(landmark,i,s.r);

      this.flowers.push(restorationFlower(group,i));
      if(i===1){
        this.stream.position.set(.2,-10.93,Math.sqrt(s.r*s.r-.2*.2)+.08);
        group.add(this.stream);
        this.vanes=orchardDetails(group);
      }
      if(i){
        const lampPositions:number[]=[];
        const start=new T.Vector3(s.x,s.y+1.7,s.z);
        const end=new T.Vector3(sites[0].x,sites[0].y+1.2,sites[0].z);
        const samples = Math.ceil(start.distanceTo(end) * 2);
        for(let j=0;j<samples;j++){
          const u=(j+.4)/samples;
          const p=start.clone().lerp(end,u);
          p.y+=Math.sin(u*Math.PI)*3;
          p.x+=Math.sin(u*Math.PI*2)*1.13;
          lampPositions.push(p.x,p.y,p.z);
        }
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(lampPositions,3));
        const route=new T.Points(geo,pollenCurrent(scheme.glow));
        scene.add(route);
        route.visible=false;
        this.routes.push(route);
      }
    });

    const orchard=sites[1];
    this.halo=splitHalo(7.7,0xd4e7b4);
    this.halo.position.set(orchard.x+.4,orchard.y+7.6,orchard.z+12.1);
    this.halo.rotation.set(-.11,.03,-.14);
    scene.add(this.halo);

    const nurseryHalo=splitHalo(1.15,0xefc76d);
    nurseryHalo.position.set(0,1.43,-.92);
    nurseryHalo.rotation.set(.08,-.04,-.31);
    scene.add(nurseryHalo);

    scene.updateMatrixWorld(true);
    scene.traverse(object => {
      if (!(object instanceof T.Mesh) || !object.userData.solid) return;
      const geometry: T.BufferGeometry = object.userData.solid === true ? object.geometry : object.userData.solid;
      if (object instanceof T.InstancedMesh) {
        const matrix = new T.Matrix4();
        for (let index = 0; index < object.count; index++) {
          object.getMatrixAt(index, matrix);
          this.solids.addConvex(geometry, matrix.premultiply(object.matrixWorld));
        }
      } else if (geometry instanceof T.TorusGeometry) {
        const { radius, tube, arc } = geometry.parameters;
        const segments = Math.ceil(arc / .13);
        const halfStep = arc / (2 * segments);
        const matrix = new T.Matrix4();
        for (let index = 0; index < segments; index++) {
          const angle = (2 * index + 1) * halfStep;
          instanceDummy.position.set(radius * Math.cos(angle), radius * Math.sin(angle), 0);
          instanceDummy.rotation.set(0, 0, angle);
          instanceDummy.scale.set(2 * tube, 2 * (radius + tube) * Math.sin(halfStep), 2 * tube);
          instanceDummy.updateMatrix();
          this.solids.addConvex(slabGeo, matrix.multiplyMatrices(object.matrixWorld, instanceDummy.matrix));
        }
      } else {
        this.solids.addConvex(geometry, object.matrixWorld);
      }
    });

    const ringMat=new T.MeshBasicMaterial({color:'#b8efdb',transparent:true,opacity:.32,depthWrite:false});
    const ringGeo=new T.TorusGeometry(1,.024,4,58);
    for(let i=0;i<4;i++){
      const ring=new T.Mesh(ringGeo,ringMat.clone());
      ring.rotation.x=-Math.PI/2;
      ring.position.set(orchard.x,-5.96+i*.008,orchard.z+orchard.r+.2);
      ring.renderOrder=2;
      this.mist.add(ring);
    }
  }

  update(t: number, player: T.Vector3, restored: ReadonlySet<number>, ultra: boolean, title = false, camera: T.Vector3 = player) {
    this.motion.seek(t, camera, restored, title);
    this.detail.forEach(({ group, plants, landmark, setDetail }, index) => {
      const distance = player.distanceTo(group.position);
      group.visible = distance < 425 && (!title || index < 4);
      const root = this.roots[index];
      root.visible = !title && distance < sites[index].r + 52;
      root.material.uniforms.time.value = t;
      root.material.uniforms.age.value = restored.has(index) ? t - (this.bloomTimes.get(index) ?? -10) : -1;
      landmark.visible = distance < 320;
      plants.visible = distance < (ultra ? 122 : 86);
      setDetail(ultra && distance < 38);
    });
    this.coverShadow.visible = title;
    if (title) this.coverShadow.position.set(player.x, player.y - .025, player.z);
    const depth = title ? 0 : Math.max(0, waterLevel - camera.y);
    const below = T.MathUtils.smoothstep(depth, 0, 1.8);
    const abyss = T.MathUtils.smoothstep(depth, 7, 54);
    this.fog.color.copy(this.nearFog).lerp(this.deepFog,below);
    this.fog.density=T.MathUtils.lerp(title ? .0088 : .0049,.023 + abyss*.011,below);
    this.ambient.intensity=T.MathUtils.lerp(1.68,1.44 - abyss*.25,below);
    this.ambient.color.copy(this.upperLight).lerp(this.lowerLight,below);
    this.sun.intensity=T.MathUtils.lerp(2.95,1.23 - abyss*.77,below);
    this.sun.color.copy(this.daylight).lerp(this.refractedLight,below);
    this.sky.position.copy(camera);
    this.sky.material.uniforms.time.value=t;
    this.sky.material.uniforms.immersion.value=below;
    this.water.material.uniforms.time.value=t;
    this.shafts.visible=below>.001;
    this.shafts.material.uniforms.immersion.value=below;
    this.stream.material.uniforms.time.value=t;
    this.dust.material.uniforms.time.value=t;
    this.dust.material.uniforms.under.value=below;
    this.dust.geometry.setDrawRange(0,title ? (ultra ? 920 : 760) : Infinity);
    this.boundary.material.uniforms.time.value=t;
    this.halo.rotation.z=-.14+Math.sin(t*.19)*.027;
    this.vanes.forEach((vane,i) => { vane.rotation.z=t*(.73+i*.13)+i; });
    this.mist.children.forEach((obj,i) => {
      const ring=obj as T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
      const p=(t*.43+i*.25)%1;
      ring.scale.setScalar(.67+p*4.2);
      ring.material.opacity=.28*Math.sin(p*Math.PI);
    });
    this.flowers.forEach(({rotor,lightMat,petalMat},i) => {
      const awake=restored.has(i);
      rotor.rotation.y=t*(awake?.34:.17)+i*.56;
      rotor.position.y=1.32+Math.sin(t*1.8+i)*.12;
      const open = awake ? 1 - Math.pow(1 - T.MathUtils.clamp(this.roots[i].material.uniforms.age.value, 0, 1), 3) : 0;
      rotor.scale.x=rotor.scale.z=.52 + .48*open;
      rotor.scale.y=1.26 - .26*open;
      lightMat.emissiveIntensity=(awake?1.32:.42)+Math.sin(t*2.2+i)*.12;
      petalMat.emissiveIntensity=awake?.35:.08;
    });
    this.routes.forEach((route,i) => {
      route.visible=restored.has(i+1);
      route.material.uniforms.time.value=t;
    });
  }
}
