/// <reference types="vite/client" />
import { Fireflies } from './Fireflies';
import { Wake } from './Wake';
import { SkyWhale } from './SkyWhale';
import * as THREE from 'three';
import { AudioEngine } from '../game/AudioEngine';
import { Flyer, waterLevel } from './Flight';
import { floor, sites, sceneNames, availableSites, worldRadius, maxAltitude, minAltitude, type Frame } from './map';
import { UI } from './UI';
import { World } from './World';

import { Course } from './Course';
import { CourseView } from './CourseView';
import { Trials, trialPulseRange } from './Trials';
const flowerRange = 8.5;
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
    return { restored, solved: Array.isArray(data.solved) ? data.solved.filter((i: number) => Number.isInteger(i) && i >= 4 && i < sites.length) : [], complete: data.complete === true && restored.size === sites.length };
  } catch {
    return { restored: new Set<number>(), solved: [], complete: false };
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
    const ring = new THREE.RingGeometry(0.986, 1, 96, 1, .16, Math.PI * 1.88);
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
    this.material.opacity = (1 - progress) ** 1.5 * 0.68;
  }
}

export class Game {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly flock = new Fireflies(this.scene);
  private readonly camera = new THREE.PerspectiveCamera(49, 1, 0.15, 820);
  private readonly world = new World(this.scene);
  private readonly trials = new Trials(this.scene);
  private readonly whale = new SkyWhale(this.scene);
  private readonly players = [new Flyer(this.scene, 0, this.world.solids), new Flyer(this.scene, 1, this.world.solids)];
  private readonly wakes = [new Wake(this.scene), new Wake(this.scene)];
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
    x: 0, y: 0, z: 7, target: 0, action: '', goalY: 0, distance: 7, bearing: 0, restored: this.progress.restored,
    complete: this.progress.complete, coop: false, ultra: false, message: '', inRange: false,
  };
  private courseView?: CourseView;
  private title = true;
  private dragging = false;
  private yaw = 0;
  private pitch = 0.31;
  private zoom = 8.2;
  private elapsed = 0;
  private last = 0;
  private notice = 0;
  private ambient = 0;
  private qualityClock = 0;
  private averageFrame = 16.7;
  private scale = 1;
  private gustCooldown = 0;
  private divePitch = 0;
  private cameraReady = false;

  constructor(private readonly canvas: HTMLCanvasElement, root: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;
    this.players[0].place(2.4, floor(2.4, 8) + 0.06, 8);
    this.players[1].duck.root.visible = false;
    this.ui = new UI(root, (coop, ultra, fresh) => this.start(coop, ultra, fresh));
    for (const index of this.progress.solved) this.trials.solved.add(index);
    this.bindControls();
    this.resize();
    const query = new URLSearchParams(location.search);
    const inspect = {
      scene: (name: string) => this.goToScene(name),
      state: () => ({
        ...this.frame, course: this.courseView?.course, goal: this.trials.goal(this.frame.target), solved: [...this.trials.solved], restored: [...this.progress.restored], title: this.title,
        cameraY: this.camera.position.y,
        wings: this.players[0].duck.root.getObjectByName('flight-wings')?.visible,
        grounded: this.players[0].grounded,
        fps: Math.round(1000 / this.averageFrame),
        triangles: this.renderer.info.render.triangles,
        drawCalls: this.renderer.info.render.calls,
        players: this.players.slice(0, this.frame.coop ? 2 : 1).map(({ position }) => position.toArray()),
      }),
    };
    if (import.meta.env.DEV) Object.assign(window, { __pollen: inspect });
    if (import.meta.env.DEV && query.has('scene')) this.goToScene(query.get('scene') ?? '');
    requestAnimationFrame(this.tick);
  }

  private start(coop: boolean, ultra: boolean, fresh = false) {
    this.audio.unlock();
    if (fresh) {
      this.progress.restored.clear();
      this.trials.solved.clear();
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
      this.announce(this.progress.complete ? 'All twelve gardens are awake.' : this.progress.restored.has(0)
        ? 'Follow the signal to the next garden.'
        : 'Press E to enter the nursery jump course.', 6);
    }
    this.title = false;
    this.resize();
  }

  private goToScene(name: string) {
    const index = sceneNames.indexOf(name.toLowerCase());
    if (index < 0 && name !== 'coast') return false;
    if (this.title) {
      this.ui.enter();
      this.start(false, false);
    }
    const site = name === 'coast' ? {x:-28, y:5, z:17} : sites[index];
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
      if (this.courseView && event.code === 'Escape' && !event.defaultPrevented) {
        this.exitCourse();
        return;
      }
      if (this.title || !flightCodes.has(event.code) || (event.code === 'Space' && activeButton())) return;
      event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      if (this.courseView) {
        // Keep taps shorter than a render frame, including on slow devices.
        const runner = this.courseView.course.runners[event.code === 'Space' ? 0 : 1];
        if (runner && (event.code === 'Space' || event.code === 'Slash')) runner.buffer = .14;
        return;
      }
      if (event.code === 'KeyR' && this.frame.coop) {
        const { x, y, z } = this.players[0].position;
        const side = x > 0 ? -1.6 : 1.6;
        const offset = floor(x + side, z) <= y && Math.hypot(x + side, z) <= worldRadius ? side : 0;
        this.players[1].place(x + offset, Math.min(maxAltitude, y + (offset ? 0 : 1.6)), z);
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

  private nearestTarget(player: Flyer) {
    return availableSites(this.progress.restored).reduce((best, candidate) =>
      this.siteDistance(candidate, player) < this.siteDistance(best, player) ? candidate : best);
  }

  private save() {
    try {
      localStorage.setItem(storageKey, JSON.stringify({
        restored: [...this.progress.restored], complete: this.progress.complete, solved: [...this.trials.solved],
      }));
    } catch {
      // Flight and progression remain available when storage is disabled.
    }
  }

  private finishTrial() {
    this.audio.playGoalFanfare();
    this.announce('Trial complete. Enter the course at the flower.', 3);
    this.save();
  }

  private pulse(playerIndex: number) {
    const player = this.players[playerIndex];
    const index = this.nearestTarget(player);
    const { restored, complete } = this.progress;
    this.audio.playLidarPing();
    const nearby = sites.findIndex((_, i) => this.siteDistance(i, player) <= flowerRange);
    if (nearby >= 0 && restored.has(nearby) && (complete || nearby !== index)) {
      this.enterCourse(nearby);
      return;
    }
    const goal = this.trials.goal(index);
    if (goal) {
      this.pulses[playerIndex].emit(player.position, 0x95ebec, 8);
      const response = this.trials.pulse(index, player);
      if (this.trials.solved.has(index)) this.finishTrial();
      else if (goal.acceptsPulse && this.trials.goal(index)?.action !== goal.action) {
        this.audio.playChime(660);
        this.announce(response, 1.5);
      } else this.announce(response || goal.action, 2);
      return;
    }
    if (complete || this.siteDistance(index, player) > flowerRange) {
      this.pulses[playerIndex].emit(player.position, 0x95ebec, 12);
      if (!complete) this.announce(`${sites[index].name} · Pulse within ${flowerRange} m of the flower.`, 2.3);
      return;
    }
    if (restored.size < sites.length) this.enterCourse(index);
    else this.restore(index);
  }

  private enterCourse(index: number) {
    this.keys.clear();
    this.audio.travel(0, false, true);
    this.courseView = new CourseView(new Course(index, this.frame.coop, hz => this.audio.playChime(hz)));
  }

  private exitCourse() {
    this.courseView?.dispose();
    this.courseView = undefined;
    this.keys.clear();
    this.ui.leaveCourse();
    this.announce('', 0);
  }

  private restore(index: number) {
    const { restored } = this.progress;
    this.pulses[0].emit(new THREE.Vector3(sites[index].x, sites[index].y, sites[index].z), 0xffd072, 23);
    this.world.bloom(index, this.elapsed);
    this.flock.bloom(index, this.elapsed);
    if (restored.size === sites.length) {
      this.progress.complete = true;
      this.frame.complete = true;
      this.audio.playGoalFanfare();
      this.announce('The gardens are singing together again.', 12);
    } else {
      restored.add(index);
      this.audio.playNFCScan();
      if (restored.size === sites.length) this.announce('All pollen gathered. Return to the Golden Nursery.', 7);
      else this.announce(`${sites[index].name} restored. ${sites.length - restored.size} to go.`, 4.5);
    }
    this.save();
  }

  private updateCamera(dt: number) {
    const first = this.players[0].position;
    if (this.title) {
      this.players[0].heading = 0.35;
      this.players[0].pose(dt, this.elapsed, true);
      const sway = Math.sin(this.elapsed * 0.27) * 0.22;
      const narrow = this.camera.aspect < 0.9;
      this.eye.set(first.x + 0.75 + sway, first.y + .94, first.z + (narrow ? 6.4 : 4.15));
      this.gaze.set(first.x - (narrow ? 0 : this.camera.aspect * .93), first.y + (narrow ? 2.16 : 1.08), first.z - 1);
      this.camera.fov = 48;
    } else {
      this.center.copy(first);
      const split = this.frame.coop ? first.distanceTo(this.players[1].position) : 0;
      if (this.frame.coop) this.center.lerp(this.players[1].position, 0.5);
      const distance = this.zoom + Math.min(42, split * 0.85);
      const v = this.players[0].velocity;
      this.divePitch = THREE.MathUtils.damp(this.divePitch, THREE.MathUtils.clamp(-v.y * .031, -.25, .31), 5, dt);
      const angle = THREE.MathUtils.clamp(this.pitch + this.divePitch, -.44, 1.2);
      const horizontal = Math.cos(angle) * distance;
      this.gaze.copy(this.center).add(new THREE.Vector3(0, 0.75, 0));
      this.eye.set(Math.sin(this.yaw) * horizontal, 0.9 + Math.sin(angle) * distance, Math.cos(this.yaw) * horizontal);
      this.eye.add(this.gaze);
      for (let fraction = 0.15; fraction <= 1; fraction += 0.05) {
        this.cameraProbe.copy(this.gaze).lerp(this.eye, fraction);
        if (this.cameraProbe.y < floor(this.cameraProbe.x, this.cameraProbe.z) + 0.38) {
          this.eye.lerp(this.gaze, 1 - Math.max(0.14, fraction - 0.07));
          break;
        }
      }
      // Follow the head across the surface without snapping to a fixed depth.
      const immersion = THREE.MathUtils.smoothstep(waterLevel - this.center.y, .55, 2.4);
      this.eye.y = THREE.MathUtils.lerp(this.eye.y, Math.min(this.eye.y, this.center.y + 1.55), immersion);
      this.world.solids.clipCamera(this.gaze, this.eye);
      this.camera.fov = THREE.MathUtils.damp(this.camera.fov, 49 + Math.min(11, v.length() * .52), 5, dt);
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
    if (!this.title) this.world.solids.clipCamera(this.gaze, this.camera.position);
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

    if (this.courseView) {
      const { course } = this.courseView;
      course.update(dt, this.keys);
      if (!course.won) {
        this.ui.showCourse(course);
        this.courseView.render(this.renderer, this.camera.aspect, dt);
        return;
      }
      this.exitCourse();
      this.audio.playGoalFanfare();
      if (!this.progress.restored.has(course.index)) this.restore(course.index);
      else this.announce(`${sites[course.index].name} course cleared!`);
    }
    const player = this.players[0];
    if (!this.title) {
      const underwater = player.position.y < waterLevel;
      player.update(dt, this.keys, this.yaw, this.elapsed);
      if (this.frame.coop) this.players[1].update(dt, this.keys, this.yaw, this.elapsed);
      for (let i=0; i<(this.frame.coop ? 2 : 1); i++) {
        const duck = this.players[i];
        if (this.wakes[i].update(dt, duck)) this.audio.splash(Math.abs(duck.velocity.y));
      }
      this.audio.travel(player.velocity.length(), player.position.y < waterLevel - .75, player.grounded);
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
      if (player.stepLanded) {
        this.audio.playFootstep(underwater ? 'water' : 'grass', 0.55);
      }
      this.ambient -= dt;
      if (this.ambient <= 0) {
        const frequencies = underwater ? [146.83, 196, 220] : [293.66, 440, 587.33];
        this.audio.playChime(frequencies[Math.floor(this.elapsed / 4) % frequencies.length]);
        this.ambient = 6 + Math.sin(this.elapsed) * 2;
      }
      const before = this.trials.solved.size;
      this.trials.update(dt, availableSites(this.progress.restored), this.frame.coop ? this.players : [player]);
      if (this.trials.solved.size > before) this.finishTrial();
      this.notice -= dt;
      if (this.notice <= 0) this.frame.message = '';
    }
    for (const pulse of this.pulses) pulse.update(dt);
    this.updateCamera(dt);
    this.flock.update(this.elapsed, player.position, this.title);
    this.whale.update(this.elapsed);
    this.world.update(this.elapsed, player.position, this.progress.restored, this.frame.ultra, this.title, this.camera.position);
    const target = this.nearestTarget(player);
    const goal = this.trials.goal(target);
    const site = goal ?? sites[target];
    this.frame.goalY = site.y;
    this.frame.distance = Math.hypot(site.x - player.position.x, site.y - player.position.y, site.z - player.position.z);
    this.frame.inRange = goal ? goal.acceptsPulse && this.frame.distance <= trialPulseRange : this.frame.distance <= flowerRange;
    this.frame.action = goal?.action ?? '';
    const nearby = sites.findIndex((_, i) => this.siteDistance(i, player) <= flowerRange);
    if (nearby >= 0 && (this.progress.restored.has(nearby) || !goal)) {
      const finale = nearby === 0 && this.progress.restored.size === sites.length && !this.progress.complete;
      if (!finale) this.frame.action = this.progress.restored.has(nearby)
        ? 'E · Replay ' + sites[nearby].name : 'E · Enter jump course';
    }
    this.frame.target = target;
    this.frame.x = player.position.x;
    this.frame.y = player.position.y;
    this.frame.z = player.position.z;
    const { x, y, z } = player.position;
    if (Math.hypot(x,z) > worldRadius - 3 || y > maxAltitude - 1 || y < minAltitude + 1) {
      this.frame.action = 'World boundary · Turn back toward the gardens';
    } else if (player.grounded && (this.keys.has('ShiftLeft') ||
      sites.some(s => Math.abs(y - s.y) < .2 && Math.abs(Math.hypot(x-s.x,z-s.z) - s.r) < 1.5))) {
      this.frame.action = 'Hold Space to lift off before crossing the edge';
    }

    const heading = Math.atan2(site.x - player.position.x, player.position.z - site.z) + this.yaw;
    this.frame.bearing = Math.atan2(Math.sin(heading), Math.cos(heading));
    this.ui.update(this.frame);
    this.renderer.render(this.scene, this.camera);
  };
}
