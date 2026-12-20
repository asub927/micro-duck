import * as T from 'three';
import { floor, sites } from './map';

const TAU = Math.PI * 2;
const palette = [
  { top: '#8e9d57', edge: '#535633', stone: '#343e3e', leaf: '#789751', petal: '#ffca56', glow: '#ffd56f' },
  { top: '#7ea779', edge: '#415d58', stone: '#34434e', leaf: '#8ac797', petal: '#f5a1be', glow: '#d2ffc5' },
  { top: '#518b82', edge: '#3a636a', stone: '#2e4f62', leaf: '#5dcebb', petal: '#ffa9ab', glow: '#82f7e8' },
  { top: '#666371', edge: '#47485f', stone: '#32364c', leaf: '#7779a7', petal: '#b89ae8', glow: '#bcb3ff' },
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
        vec3 top=vec3(.094,.30,.30), horizon=vec3(.72,.77,.60);
        vec3 color=mix(horizon,top,smoothstep(-.035,.66,d.y));
        color=mix(color,vec3(.81,.57,.34),pow(l,8.)*.66);
        color+=vec3(.55,.26,.08)*pow(l,34.);
        float disk=smoothstep(.9978,.99835,l);
        color=mix(color,vec3(1.,.87,.61)*1.25,disk);
        vec2 uv=d.xz/(max(h,.018)+.13)*vec2(.74,1.55)+vec2(time*.003,.5);
        float n=fbm(uv+vec2(fbm(uv*.54)*1.1,0.));
        float cl=smoothstep(.49,.73,n)*smoothstep(-.03,.12,d.y)*(1.-smoothstep(.64,.98,d.y));
        vec3 cloud=mix(vec3(.43,.52,.49),vec3(1.,.76,.52),pow(l,5.));
        color=mix(color,cloud*mix(.84,1.23,smoothstep(.49,.68,n)),cl*.83);
        color=mix(color,vec3(.035,.18,.22)*mix(.54,1.65,smoothstep(-.32,.8,d.y)),immersion);
        gl_FragColor=vec4(color,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.SphereGeometry(320, 24, 16), material);
  mesh.renderOrder = -20;
  return mesh;
}

function waterSurface() {
  const material = new T.ShaderMaterial({
    transparent: true, side: T.DoubleSide, depthWrite: false,
    uniforms: { time: { value: 0 } },
    vertexShader: `
      varying vec3 vWorld;
      void main(){
        vWorld=(modelMatrix*vec4(position,1.)).xyz;
        gl_Position=projectionMatrix*viewMatrix*vec4(vWorld,1.);
      }`,
    fragmentShader: `
      varying vec3 vWorld;
      uniform float time;
      void main(){
        vec2 p=vWorld.xz;
        vec3 ray=normalize(cameraPosition-vWorld);
        float w=sin(.47*p.x+.73*p.y+time*.78+.77*sin(.32*p.y-time*.3));
        w+=sin(-.78*p.x+.35*p.y-time*1.05+.58*sin(p.y*.89))*.55;
        float ridge=pow(max(w*.64,0.),7.);
        float fresnel=pow(1.-abs(ray.y),3.);
        float path=exp(-pow((p.x+12.)*.027,2.))*smoothstep(2.,83.,-p.y);
        vec3 color=mix(vec3(.087,.31,.30),vec3(.34,.53,.50),fresnel);
        color+=vec3(.26,.32,.22)*ridge*(.55+path);
        color+=vec3(.26,.15,.039)*path*fresnel;
        float distanceFade=smoothstep(75.,165.,distance(vWorld,cameraPosition));
        color=mix(color,vec3(.46,.60,.51),distanceFade*.74);
        gl_FragColor=vec4(color,mix(.18,.91,max(fresnel*.92,distanceFade))+.08*ridge);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new T.Mesh(new T.PlaneGeometry(540, 540), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.position.y = -6;
  return mesh;
}

function terrain(radius: number, depth: number, top: T.ColorRepresentation, edge: T.ColorRepresentation, stone: T.ColorRepresentation, seed: number) {
  const rng = random(seed);
  const sides = 64;
  const pos: number[] = [];
  const col: number[] = [];
  const vertices: T.Vector3[][] = [];
  const offsets = Array.from({ length: sides }, () => .98 + rng() * .04);
  const shades = [new T.Color(top),new T.Color(top),new T.Color(top),new T.Color(top),new T.Color(edge),new T.Color(stone),new T.Color(stone),new T.Color(stone)];
  const levels = [[0,0],[.27,0],[.57,0],[.84,0],[1,0],[.97,-.12],[.68,-.46],[.21,-1]];
  levels.forEach(([r,h], i) => {
    vertices.push(offsets.map((offset, j) => {
      const a = TAU * j / sides;
      const irregularity = i === 0 ? 0 : i === 4 ? offset : offset * (.95 + rng() * .10);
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
  };
  return new T.Mesh(geometry,material);
}

const matte = new T.MeshStandardMaterial({ roughness:.88, flatShading:true });
const bright = new T.MeshStandardMaterial({ roughness:.52, flatShading:true, emissive:0x5c4824, emissiveIntensity:.22 });
const rockGeo = new T.IcosahedronGeometry(1, 0);
const leafGeo = new T.IcosahedronGeometry(1, 1);
const stemGeo = new T.CylinderGeometry(.55, 1, 1, 5);
const slabGeo = new T.BoxGeometry(1, 1, 1);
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
  const rocks = new Stamps(), leaves = new Stamps(), stems = new Stamps(), petals = new Stamps(), ruins = new Stamps();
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

  for(let i=0;i<460;i++) {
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
      stems.add(x,h*.41,z,.24,h*.88,.23,index===0?'#4b4539':'#3f5e56',0,a,-.14);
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
    ruins.add(x,h*.5,z,.55,h,.6,scheme.stone,0,-a,.12);
    ruins.add(x,h*.81,z,.64,.10,.64,scheme.glow,0,-a,.12);
    if(index===3) ruins.add(x,h*1.02,z,.71,.23,.71,scheme.edge,0,-a,.12);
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
  const shells=new Stamps(), lamps=new Stamps(), rocks=new Stamps();
  const light=new T.MeshStandardMaterial({emissive:index===3?0xd2823d:0x45cbbd,emissiveIntensity:1.2,roughness:.65});
  if(index===2){
    for(let i=0;i<5;i++){
      const a=i*TAU/5, x=Math.cos(a)*10.4,z=Math.sin(a)*10.4;
      shells.add(x,2.8,z,1,5.5,.87,'#3d6664',.08,a,.06);
      shells.add(x,5.53,z,1.35,.25,1.34,'#6c9290',.08,a,.06);
      const lathe=new T.Mesh(new T.LatheGeometry([new T.Vector2(.19,.61),new T.Vector2(.37,.57),new T.Vector2(.44,.40),new T.Vector2(.57,.05),new T.Vector2(.86,-.38),new T.Vector2(.92,-.55),new T.Vector2(.75,-.51),new T.Vector2(.58,-.35),new T.Vector2(.31,.20)],14),matte.clone());
      lathe.material.color.set('#7b9d87');
      lathe.position.set(x+Math.cos(a)*.81,4.6,z+Math.sin(a)*.81);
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
        gl_PointSize=clamp((30.+phase*27.)/max(-mv.z,.1),1.25,13.0);
      }`,
    fragmentShader:`
      uniform float under;
      varying float opacity;
      void main(){
        float d=length(gl_PointCoord-.5)*2.;
        float a=exp(-d*d*4.)*(1.-smoothstep(.69,1.,d));
        vec3 col=mix(vec3(1.,.68,.21),vec3(.38,1.,.88),under);
        gl_FragColor=vec4(col,a*opacity);
        #include <colorspace_fragment>
      }`,
  });
  return new T.Points(geometry,material);
}

export class World {
  private sky=skyDome();
  private water=waterSurface();
  private stream=waterfall();
  private dust=pollen();
  private fog=new T.FogExp2('#9dbab0',.0088);
  private ambient=new T.HemisphereLight('#e4f0d1','#435454',2.12);
  private sun=new T.DirectionalLight('#fff0be',2.45);
  private flowers: ReturnType<typeof restorationFlower>[] = [];
  private routes: T.Points<T.BufferGeometry,T.PointsMaterial>[] = [];
  private halo: T.Group;
  private detail: ReturnType<typeof decorate>[] = [];
  private vanes: T.Group[] = [];
  private distant=new T.Group();
  private nearFog=new T.Color('#9dbab0');
  private deepFog=new T.Color('#286265');
  private mist=new T.Group();

  constructor(scene: T.Scene) {
    scene.fog=this.fog;
    this.sun.position.set(-32,39,-48);
    const fill=new T.DirectionalLight('#9cd4ec',.55);
    fill.position.set(15,10,27);
    scene.add(this.sky,this.sun,fill,this.ambient,this.water,this.dust,this.distant,this.mist);
    this.water.renderOrder=1;
    this.dust.renderOrder=2;

    const rng=random(1991);
    const farRocks=new Stamps();
    for(let i=0;i<35;i++){
      const a=(i/35)*TAU, r=87+rng()*109;
      const h=5+rng()*37;
      farRocks.add(Math.cos(a)*r,h*.14-7,Math.sin(a)*r,6+rng()*19,h,5+rng()*20,'#56827b',.2,a,.18);
    }
    farRocks.flush(this.distant,rockGeo,matte);
    const seabed=new T.Mesh(new T.PlaneGeometry(345,345,21,21),new T.MeshStandardMaterial({color:'#335b60',roughness:1,flatShading:true}));
    const seabedVertices=seabed.geometry.attributes.position;
    for(let i=0;i<seabedVertices.count;i++){
      const x=seabedVertices.getX(i),z=-seabedVertices.getY(i);
      const y=Math.min(-55,floor(x,z))-.12-rng()*1.45;
      seabedVertices.setZ(i,y+55);
    }
    seabed.geometry.computeVertexNormals();
    seabed.rotation.x=-Math.PI/2;
    seabed.position.y=-55;
    scene.add(seabed);

    sites.forEach((s,i) => {
      const group=new T.Group();
      group.position.set(s.x,s.y,s.z);
      scene.add(group);
      const scheme=palette[i];
      group.add(terrain(s.r,[14,28,16,17][i],scheme.top,scheme.edge,scheme.stone,53+i));
      this.detail.push(decorate(group,i,s.r));
      architecture(group,i);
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
        for(let j=0;j<75;j++){
          const u=(j+.4)/75;
          const p=start.clone().lerp(end,u);
          p.y+=Math.sin(u*Math.PI)*3;
          p.x+=Math.sin(u*Math.PI*2)*1.13;
          lampPositions.push(p.x,p.y,p.z);
        }
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(lampPositions,3));
        const route=new T.Points(geo,new T.PointsMaterial({color:scheme.glow,size:.16,transparent:true,blending:T.AdditiveBlending,depthWrite:false,opacity:.65}));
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

  update(t: number, player: T.Vector3, restored: ReadonlySet<number>, ultra: boolean) {
    this.detail.forEach((setDetail, i) => {
      const site = sites[i];
      setDetail(ultra && Math.hypot(player.x - site.x, player.y - site.y, player.z - site.z) < 38);
    });
    const below=T.MathUtils.smoothstep(-6-player.y,0,6);
    this.fog.color.copy(this.nearFog).lerp(this.deepFog,below);
    this.fog.density=T.MathUtils.lerp(.0088,.020,below);
    this.ambient.intensity=T.MathUtils.lerp(2.12,1.72,below);
    this.sun.intensity=T.MathUtils.lerp(2.45,.91,below);
    this.sky.position.copy(player);
    this.sky.material.uniforms.time.value=t;
    this.sky.material.uniforms.immersion.value=below;
    this.water.material.uniforms.time.value=t;
    this.stream.material.uniforms.time.value=t;
    this.dust.material.uniforms.time.value=t;
    this.dust.material.uniforms.under.value=below;
    this.dust.geometry.setDrawRange(0,ultra?Infinity:760);
    this.halo.rotation.z=-.14+Math.sin(t*.19)*.027;
    this.vanes.forEach((vane,i) => { vane.rotation.z=t*(.73+i*.13)+i; });
    this.mist.children.forEach((obj,i) => {
      const ring=obj as T.Mesh<T.TorusGeometry,T.MeshBasicMaterial>;
      const p=(t*.43+i*.25)%1;
      ring.scale.setScalar(.67+p*4.2);
      ring.material.opacity=.28*Math.sin(p*Math.PI);
    });
    this.flowers.forEach(({rotor,lightMat,petalMat},i) => {
      const awake=i===0||restored.has(i);
      rotor.rotation.y=t*(awake?.34:.17)+i*.56;
      rotor.position.y=1.32+Math.sin(t*1.8+i)*.12;
      rotor.scale.x=rotor.scale.z=T.MathUtils.lerp(rotor.scale.x,awake?1:.52,.09);
      rotor.scale.y=T.MathUtils.lerp(rotor.scale.y,awake?1:1.26,.09);
      lightMat.emissiveIntensity=(awake?.95:.24)+Math.sin(t*2.2+i)*.12;
      petalMat.emissiveIntensity=awake?.35:.08;
    });
    this.routes.forEach((route,i) => {
      route.visible=restored.has(i+1);
      route.material.opacity=.59+Math.sin(t*2.2+i*.7)*.18;
    });
  }
}
