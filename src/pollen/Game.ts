import { SkyWhale } from './SkyWhale';
import * as THREE from 'three';
import { AudioEngine } from '../game/AudioEngine';
import { Flyer, waterLevel } from './Flight';
import { floor, sites, type Frame } from './map';
import { UI } from './UI';
import { World } from './World';

const sceneNames = ['nursery', 'orchard', 'reef', 'archive'];
const storageKey = 'microduck.pollen.progress.v1';
const flightCodes = new Set([
  'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space', 'ShiftLeft', 'ControlLeft', 'KeyE',
  'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight', 'Slash', 'Period', 'Comma', 'KeyR',
]);
const readProgress = () => {
  try {
    const data = JSON.parse(localStorage.getItem(storageKey) ?? '{}');
    const restored = new Set<number>(Array.isArray(data.restored)
      ? data.restored.filter((site: unknown) => Number.isInteger(site) && Number(site) >= 0 && Number(site) < sites.length)
      : []);
    return { restored, complete: data.complete === true && restored.size === sites.length };
  } catch {
    return { restored: new Set<number>(), complete: false };
  }
};

class Pulse {
  private readonly group = new THREE.Group();
  private readonly material = new THREE.MeshBasicMaterial({
    color: 0xffe8ae, depthWrite: false, transparent: true, side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  private age = Infinity;
  private range = 14;

  constructor(scene: THREE.Scene) {
    const ring = new THREE.RingGeometry(0.966, 1, 72);
    const horizontal = new THREE.Mesh(ring, this.material);
    horizontal.rotation.x = -Math.PI / 2;
    this.group.add(horizontal, new THREE.Mesh(ring, this.material));
    this.group.visible = false;
    scene.add(this.group);
  }

  emit(origin: THREE.Vector3, color: number, range: number) {
    this.group.position.copy(origin);
    this.group.position.y += 0.7;
    this.material.color.setHex(color);
    this.age = 0;
    this.range = range;
  }

  update(dt: number) {
    this.age += dt;
    this.group.visible = this.age < 1.08;
    if (!this.group.visible) return;
    const progress = this.age / 1.08;
    this.group.scale.setScalar(0.5 + this.range * progress);
    this.material.opacity = (1 - progress) ** 1.5 * 0.9;
  }
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(49, 1, 0.15, 380);
  private readonly world = new World(this.scene);
  private readonly whale = new SkyWhale(this.scene);
  private readonly players = [new Flyer(this.scene, 0), new Flyer(this.scene, 1)];
  private readonly pulses = [new Pulse(this.scene), new Pulse(this.scene)];
  private readonly audio = new AudioEngine();
  private readonly ui: UI;
  private readonly keys = new Set<string>();
  private readonly progress = readProgress();
  private readonly center = new THREE.Vector3();
  private readonly eye = new THREE.Vector3();
  private readonly gaze = new THREE.Vector3();
  private readonly cameraProbe = new THREE.Vector3();
  private readonly frame: Frame = {
    x: 0, y: 0, z: 7, target: 0, distance: 7, bearing: 0, restored: this.progress.restored,
    complete: this.progress.complete, coop: false, ultra: false, message: '', inRange: false,
  };
  private title = true;
  private dragging = false;
  private yaw = 0;
  private pitch = 0.31;
  private zoom = 8.2;
  private elapsed = 0;
  private last = 0;
  private notice = 0;
  private step = 0;
  private ambient = 0;
  private qualityClock = 0;
  private averageFrame = 16.7;
  private scale = 1;
  private gustCooldown = 0;
  private cameraReady = false;

  constructor(private readonly canvas: HTMLCanvasElement, root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.players[0].place(2.4, floor(2.4, 8) + 0.06, 8);
    this.players[1].duck.root.visible = false;
    this.ui = new UI(root, (coop, ultra, fresh) => this.start(coop, ultra, fresh));
    this.bindControls();
    this.resize();
    const query = new URLSearchParams(location.search);
    const inspect = {
      scene: (name: string) => this.goToScene(name),
      state: () => ({
        ...this.frame, restored: [...this.progress.restored], title: this.title,
        fps: Math.round(1000 / this.averageFrame),
        triangles: this.renderer.info.render.triangles,
        drawCalls: this.renderer.info.render.calls,
        players: this.players.slice(0, this.frame.coop ? 2 : 1).map(({ position }) => position.toArray()),
      }),
    };
    Object.assign(window, { __pollen: inspect });
    if (query.has('scene')) this.goToScene(query.get('scene') ?? '');
    requestAnimationFrame(this.tick);
  }

  private start(coop: boolean, ultra: boolean, fresh = false) {
    this.audio.unlock();
    if (fresh) {
      this.progress.restored.clear();
      this.progress.complete = false;
      this.frame.complete = false;
      try {
        localStorage.removeItem(storageKey);
      } catch {
        // The cleared in-memory progress still starts a new expedition.
      }
    }
    this.frame.coop = coop;
    this.frame.ultra = ultra;
    this.players[1].duck.root.visible = coop;
    if (this.title) {
      this.players[0].place(0, 0.06, 7);
      this.players[0].heading = Math.PI;
      this.players[1].place(1.6, 0.06, 7.3);
      this.cameraReady = false;
      this.announce(this.progress.restored.has(0)
        ? 'Follow the signal to the next garden.'
        : 'Pulse near the flower to wake the nursery.', 6);
    }
    this.title = false;
    this.resize();
  }

  private goToScene(name: string) {
    const index = sceneNames.indexOf(name.toLowerCase());
    if (index < 0) return false;
    if (this.title) {
      this.ui.enter();
      this.start(false, false);
    }
    const site = sites[index];
    this.players[0].place(site.x, site.y + 0.06, site.z + 7);
    this.players[1].place(site.x + 1.6, site.y + 0.06, site.z + 7);
    this.players.forEach(player => { player.heading = Math.PI; });
    this.yaw = 0;
    this.pitch = 0.31;
    this.cameraReady = false;
    return true;
  }

  private bindControls() {
    const activeButton = () => document.activeElement instanceof HTMLButtonElement;
    window.addEventListener('keydown', event => {
      if (this.title || !flightCodes.has(event.code) || (event.code === 'Space' && activeButton())) return;
      event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === 'KeyR' && this.frame.coop) {
        const { x, y, z } = this.players[0].position;
        const side = x > 110 ? -1.6 : 1.6;
        const offset = floor(x + side, z) <= y ? side : 0;
        this.players[1].place(x + offset, y + (offset ? 0 : 1.6), z);
        this.cameraReady = false;
        this.announce('Flying together again.', 2);
      }
      if (event.code === 'KeyE') this.pulse(0);
      if (event.code === 'Comma' && this.frame.coop) this.pulse(1);
      this.audio.unlock();
    });
    window.addEventListener('keyup', event => this.keys.delete(event.code));
    window.addEventListener('blur', () => this.keys.clear());
    window.addEventListener('resize', () => this.resize());
    this.canvas.addEventListener('pointerdown', event => {
      if (this.title) return;
      this.dragging = true;
      this.canvas.setPointerCapture(event.pointerId);
    });
    this.canvas.addEventListener('lostpointercapture', () => { this.dragging = false; });
    this.canvas.addEventListener('pointermove', event => {
      if (!this.dragging || this.title) return;
      this.yaw -= event.movementX * 0.005;
      this.pitch = THREE.MathUtils.clamp(this.pitch + event.movementY * 0.005, -0.26, 1.05);
    });
    this.canvas.addEventListener('wheel', event => {
      if (this.title) return;
      event.preventDefault();
      this.zoom = THREE.MathUtils.clamp(this.zoom + event.deltaY * 0.008, 4, 17);
    }, { passive: false });
  }

  private resize() {
    const width = Math.max(1, this.canvas.clientWidth);
    const height = Math.max(1, this.canvas.clientHeight);
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.frame.ultra ? 2 : 1.45) * this.scale);
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
  }

  private announce(message: string, time = 3.4) {
    this.frame.message = message;
    this.notice = time;
  }

  private siteDistance(index: number, player: Flyer) {
    const site = sites[index];
    return Math.hypot(player.position.x - site.x, player.position.y - site.y, player.position.z - site.z);
  }

  private validTargets() {
    const { restored, complete } = this.progress;
    if (complete || !restored.has(0) || restored.size === sites.length) return [0];
    return [1, 2, 3].filter(index => !restored.has(index));
  }

  private nearestTarget(player: Flyer) {
    return this.validTargets().reduce((best, candidate) =>
      this.siteDistance(candidate, player) < this.siteDistance(best, player) ? candidate : best);
  }

  private pulse(playerIndex: number) {
    const player = this.players[playerIndex];
    const index = this.nearestTarget(player);
    const { restored, complete } = this.progress;
    this.audio.playLidarPing();
    if (complete || this.siteDistance(index, player) > 8.5) {
      this.pulses[playerIndex].emit(player.position, 0x95ebec, 12);
      if (!complete) this.announce(`Signal points toward ${sites[index].name}.`, 2.3);
      return;
    }
    this.pulses[playerIndex].emit(player.position, 0xffd072, 23);
    if (restored.size === sites.length) {
      this.progress.complete = true;
      this.frame.complete = true;
      this.audio.playGoalFanfare();
      this.announce('The gardens are singing together again.', 12);
    } else {
      restored.add(index);
      this.audio.playNFCScan();
      if (index === 0) this.announce('Nursery awake. Three gardens are calling.');
      else if (restored.size === sites.length) this.announce('All pollen gathered. Return to the Golden Nursery.', 7);
      else this.announce(`${sites[index].name} restored. ${sites.length - restored.size} to go.`, 4.5);
    }
    try {
      localStorage.setItem(storageKey, JSON.stringify({ restored: [...restored], complete: this.progress.complete }));
    } catch {
      // Flight and progression remain available when storage is disabled.
    }
  }

  private updateCamera(dt: number) {
    const first = this.players[0].position;
    if (this.title) {
      this.players[0].heading = 0.35;
      this.players[0].pose(dt, this.elapsed, true);
      const sway = Math.sin(this.elapsed * 0.27) * 0.22;
      const narrow = this.camera.aspect < 0.9;
      this.eye.set(first.x + 0.75 + sway, first.y + 1.25, first.z + (narrow ? 4.5 : 3.45));
      this.gaze.set(first.x - (narrow ? 0.35 : 1.32), first.y + (narrow ? 1.9 : 1.19), first.z - 1);
      this.camera.fov = 48;
    } else {
      this.center.copy(first);
      const split = this.frame.coop ? first.distanceTo(this.players[1].position) : 0;
      if (this.frame.coop) this.center.lerp(this.players[1].position, 0.5);
      const distance = this.zoom + Math.min(26, split * 0.75);
      const horizontal = Math.cos(this.pitch) * distance;
      this.gaze.copy(this.center).add(new THREE.Vector3(0, 0.75, 0));
      this.eye.set(Math.sin(this.yaw) * horizontal, 0.9 + Math.sin(this.pitch) * distance, Math.cos(this.yaw) * horizontal);
      this.eye.add(this.gaze);
      for (let fraction = 0.15; fraction <= 1; fraction += 0.05) {
        this.cameraProbe.copy(this.gaze).lerp(this.eye, fraction);
        if (this.cameraProbe.y < floor(this.cameraProbe.x, this.cameraProbe.z) + 0.38) {
          this.eye.lerp(this.gaze, 1 - Math.max(0.14, fraction - 0.07));
          break;
        }
      }
      if (this.center.y < waterLevel - 0.5) this.eye.y = Math.min(this.eye.y, waterLevel - 0.22);
      this.camera.fov = 49 + Math.min(10, this.players[0].velocity.length() * 0.38);
    }
    if (!this.cameraReady) {
      this.camera.position.copy(this.eye);
      this.cameraReady = true;
    } else {
      this.camera.position.lerp(this.eye, 1 - Math.exp(-dt * 8.5));
      if (!this.title && this.camera.position.y < floor(this.camera.position.x, this.camera.position.z) + 0.18) {
        this.camera.position.copy(this.eye);
      }
    }
    this.camera.lookAt(this.gaze);
    this.camera.updateProjectionMatrix();
  }

  private tick = (now: number) => {
    requestAnimationFrame(this.tick);
    const realDelta = this.last ? now - this.last : 16.7;
    const dt = Math.min(0.055, realDelta / 1000);
    this.last = now;
    this.elapsed += dt;
    this.averageFrame += (Math.min(realDelta, 100) - this.averageFrame) * 0.04;
    this.qualityClock += dt;
    if (this.qualityClock >= 2.5) {
      this.qualityClock = 0;
      const next = THREE.MathUtils.clamp(this.scale + (this.averageFrame > 23 ? -0.12 : this.averageFrame < 17.2 ? 0.04 : 0), 0.6, 1);
      if (next !== this.scale) { this.scale = next; this.resize(); }
    }

    const player = this.players[0];
    if (!this.title) {
      const underwater = player.position.y < waterLevel;
      player.update(dt, this.keys, this.yaw, this.elapsed);
      if (this.frame.coop) this.players[1].update(dt, this.keys, this.yaw, this.elapsed);
      if (underwater !== (player.position.y < waterLevel)) this.audio.playFootstep('water', 1.7);
      this.gustCooldown -= dt;
      const orchard = sites[1];
      const orchardRadius = Math.hypot(player.position.x - orchard.x, player.position.z - orchard.z);
      if (orchardRadius > 14 && orchardRadius < 24 && player.position.y > orchard.y + 0.6 &&
          player.position.y < orchard.y + 13 && !player.grounded && this.gustCooldown <= 0) {
        player.velocity.x += 11;
        player.velocity.y += 4.5;
        this.gustCooldown = 5;
        this.pulses[0].emit(player.position, 0xffb3d2, 6);
        this.audio.playChime(293.66);
        this.announce('Orchard gust', 2.4);
      }
      this.step -= dt;
      if (this.step <= 0 && player.grounded && player.velocity.lengthSq() > 3) {
        this.audio.playFootstep(underwater ? 'water' : 'grass', 0.55);
        this.step = 0.25;
      }
      this.ambient -= dt;
      if (this.ambient <= 0) {
        const frequencies = underwater ? [146.83, 196, 220] : [293.66, 440, 587.33];
        this.audio.playChime(frequencies[Math.floor(this.elapsed / 4) % frequencies.length]);
        this.ambient = 6 + Math.sin(this.elapsed) * 2;
      }
      if (this.notice <= 0 && this.keys.has('ShiftLeft') && player.grounded) {
        this.announce('Fly past the edge of the garden to dive.', 2);
      }
      this.notice -= dt;
      if (this.notice <= 0) this.frame.message = '';
    }
    for (const pulse of this.pulses) pulse.update(dt);
    this.updateCamera(dt);
    this.whale.update(this.elapsed);
    this.world.update(this.elapsed, player.position, this.progress.restored, this.frame.ultra);
    const target = this.nearestTarget(player);
    const site = sites[target];
    this.frame.target = target;
    this.frame.x = player.position.x;
    this.frame.y = player.position.y;
    this.frame.z = player.position.z;
    this.frame.distance = this.siteDistance(target, player);
    this.frame.inRange = this.frame.distance <= 8.5;
    const heading = Math.atan2(site.x - player.position.x, player.position.z - site.z) + this.yaw;
    this.frame.bearing = Math.atan2(Math.sin(heading), Math.cos(heading));
    this.ui.update(this.frame);
    this.renderer.render(this.scene, this.camera);
  };
}
