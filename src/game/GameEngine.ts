import * as THREE from 'three';
import {
  ColorwayId,
  InteractionPrompt,
  POLICY_DT,
  POLAROID_PROMPTS,
  SaveData,
  TelemetryFrame,
} from '../types';
import { TerrainSystem } from '../world/TerrainSystem';
import { SkySystem } from '../world/SkySystem';
import { WaterSystem } from '../world/WaterSystem';
import { FoliageSystem } from '../world/FoliageSystem';
import { LandmarksBuilder } from '../world/LandmarksBuilder';
import { WildlifeSystem } from '../world/WildlifeSystem';
import { PhysicsObjects, PhysicsProp } from '../world/PhysicsObjects';
import { MicroDuckModel } from '../robot/MicroDuckModel';
import { CompanionDuckAI, MicroDuckController } from '../robot/MicroDuckController';
import { MicroDuckSensors } from '../robot/MicroDuckSensors';
import { MicroDuckCamera } from '../robot/MicroDuckCamera';
import { LidarPulseVFX } from '../gameplay/LidarPulseVFX';
import { WorldDirector } from '../gameplay/WorldDirector';
import { PolaroidSystem } from '../gameplay/PolaroidSystem';
import { AudioEngine } from './AudioEngine';
import { InputManager } from './InputManager';
import { loadSaveData, persistSaveData } from './SaveSystem';
import { TitleOverlay } from '../ui/TitleOverlay';
import { HUD } from '../ui/HUD';
import { TelemetryPanel } from '../ui/TelemetryPanel';
import { PolaroidAlbum } from '../ui/PolaroidAlbum';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

export class GameEngine {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly terrain: TerrainSystem;
  private readonly sky: SkySystem;
  private readonly water: WaterSystem;
  private readonly foliage: FoliageSystem;
  private readonly landmarks: LandmarksBuilder;
  private readonly wildlife: WildlifeSystem;
  private readonly props: PhysicsObjects;
  private readonly playerModel: MicroDuckModel;
  private readonly controller: MicroDuckController;
  private readonly companions: CompanionDuckAI[] = [];
  private readonly sensors: MicroDuckSensors;
  private readonly camRig: MicroDuckCamera;
  private readonly lidarVfx: LidarPulseVFX;
  private readonly director: WorldDirector;
  private readonly polaroid: PolaroidSystem;
  private readonly audio: AudioEngine;
  private readonly input: InputManager;
  private readonly titleUI: TitleOverlay;
  private readonly hud: HUD;
  private readonly telemetryUI: TelemetryPanel;
  private readonly albumUI: PolaroidAlbum;
  private readonly rayTargets: THREE.Object3D[] = [];
  private readonly laserRay = new THREE.Raycaster();

  private save: SaveData;
  private isTitleScreen = true;
  private heldProp: PhysicsProp | null = null;
  private accumulator = 0;
  private lastTime = 0;
  private elapsed = 0;
  private rafId = 0;
  private uiTick = 0;

  constructor(canvas: HTMLCanvasElement, uiRoot: HTMLElement) {
    this.save = loadSaveData();

    // Renderer configured for crisp sunlit color + soft shadows
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      preserveDrawingBuffer: true, // ensures clean Polaroid snapshots
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;

    this.scene = new THREE.Scene();

    // Realistic IBL environment reflections so brushed-metal servo horns, camera glass & water gleam!
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    (this.scene as THREE.Scene & { environmentIntensity?: number }).environmentIntensity = 0.42;
    pmrem.dispose();

    const aniso = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());

    // Build Pollen Valley World
    this.terrain = new TerrainSystem(aniso);
    this.scene.add(this.terrain.mesh);
    this.rayTargets.push(this.terrain.mesh);

    this.sky = new SkySystem(this.scene);
    this.water = new WaterSystem(this.scene);
    this.foliage = new FoliageSystem(this.scene, this.terrain, aniso);
    this.landmarks = new LandmarksBuilder(this.scene, this.terrain, aniso);
    this.wildlife = new WildlifeSystem(this.scene);
    this.props = new PhysicsObjects(this.scene, this.terrain);
    this.lidarVfx = new LidarPulseVFX(this.scene);

    // Build 15-DoF Player MicroDuck!
    this.audio = new AudioEngine();
    this.playerModel = new MicroDuckModel(this.save.colorway, false);
    this.scene.add(this.playerModel.root);

    this.controller = new MicroDuckController(this.playerModel, this.terrain, {
      onFootstep: (surf, intensity) => this.audio.playFootstep(surf, intensity),
      onJump: () => this.audio.playJump(),
      onKick: (origin, dir) => this.handleKick(origin, dir),
      onSkateToggle: (on) => {
        this.audio.playSkateToggle(on);
        if (!this.isTitleScreen) {
          this.hud.showToast(on ? 'SKATES ON' : 'SKATES OFF', on ? 'Carve ramps & boardwalks!' : 'Walking mode ready', on ? 'gold' : 'orange');
        }
      },
      onQuack: () => this.handleQuack(),
      onStumble: () => {
        this.audio.playStumble();
        this.camRig.addShake(0.18, 0.25);
        this.hud.showToast('IMU TILT', 'Press Space or wait for RL get-up!', 'orange');
      },
      onRecovered: () => {
        this.audio.playQuack(1.25);
        this.hud.showToast('RECOVERED', 'MicroDuck balanced upright!', 'green');
      },
      onSplash: (x, z, strength) => this.water.triggerRipple(x, z, strength),
    });

    // Place MicroDuck on the sunlit Robotics Pavilion overlook facing 3/4 toward camera!
    this.controller.position.set(0.85, 4.66, 0.85);
    this.controller.heading = 0.28;
    this.controller.syncModelTransform();

    // Showcase the FULL official 4-duck Pollen Robotics squad!
    const compLavender = new CompanionDuckAI(new MicroDuckModel('lavender', true), this.terrain, -0.75, 0.35, true);
    compLavender.controller.heading = 0.48;
    compLavender.controller.syncModelTransform();
    const compGraphite = new CompanionDuckAI(new MicroDuckModel('graphite', true), this.terrain, 2.05, -0.25);
    compGraphite.controller.heading = -0.22;
    compGraphite.controller.syncModelTransform();
    const compSky = new CompanionDuckAI(new MicroDuckModel('sky', true), this.terrain, 2.2, 31.0);
    this.scene.add(
      compLavender.controller.model.root,
      compGraphite.controller.model.root,
      compSky.controller.model.root
    );
    this.companions.push(compLavender, compGraphite, compSky);

    this.sensors = new MicroDuckSensors();
    this.camRig = new MicroDuckCamera(window.innerWidth / Math.max(1, window.innerHeight));
    this.input = new InputManager(canvas);
    this.polaroid = new PolaroidSystem(this.save.polaroids, this.save.completedPrompts);

    this.director = new WorldDirector(this.scene, this.landmarks, this.props, this.save, {
      onToast: (tag, msg, tone) => this.hud.showToast(tag, msg, tone),
      onShrineScanned: () => {
        this.audio.playNFCScan();
        this.controller.nfcPulse = 1.0;
        this.persist();
      },
      onGoalScored: () => {
        this.audio.playGoalFanfare();
        this.persist();
      },
      onChimeRung: (freq) => {
        this.audio.playChime(freq);
        this.persist();
      },
      onPlanterBloomed: () => {
        this.audio.playNFCScan();
        this.persist();
      },
      onSkateGate: (idx, _total, finished) => {
        this.audio.playChime(finished ? 784 : 330 + idx * 52);
        if (finished) this.persist();
      },
    });

    // Include key landmark meshes for real 8x8 ToF LiDAR raycasting
    this.landmarks.group.traverse((obj) => {
      if ((obj as THREE.Mesh).isMesh) this.rayTargets.push(obj);
    });

    // UI overlays
    this.hud = new HUD(uiRoot, {
      onToggleTelemetry: () => {
        const open = this.telemetryUI.toggle();
        this.hud.setTelemetryActive(open);
      },
      onToggleAlbum: () => this.toggleAlbum(),
      onToggleCamera: () => this.toggleDuckEyeCamera(),
      onShutter: () => this.snapPolaroid(),
      onExitCamera: () => this.setDuckEyeCamera(false),
      onTriggerLidar: () => this.triggerLidar(),
    });
    this.telemetryUI = new TelemetryPanel(uiRoot);
    this.albumUI = new PolaroidAlbum(uiRoot);

    this.titleUI = new TitleOverlay(uiRoot, this.save.colorway, {
      onStart: () => this.enterGame(false),
      onQuickSkate: () => this.enterGame(true),
      onSelectColorway: (id) => this.setColorway(id),
    });

    // Resize listener
    window.addEventListener('resize', () => {
      const w = window.innerWidth;
      const h = Math.max(1, window.innerHeight);
      this.renderer.setSize(w, h);
      this.camRig.camera.aspect = w / h;
      this.camRig.camera.updateProjectionMatrix();
    });

    // Clean debug/verification hook for inspecting modes without affecting gameplay
    (window as unknown as Record<string, unknown>).__microduck = {
      start: (skates = false) => this.enterGame(skates),
      setColorway: (id: ColorwayId) => this.setColorway(id),
      setSkates: (on: boolean) => {
        if (this.controller.skatesOn !== on) this.controller.toggleSkates();
      },
      triggerLidar: () => this.triggerLidar(),
      toggleTelemetry: () => {
        const open = this.telemetryUI.toggle();
        this.hud.setTelemetryActive(open);
      },
      setCameraMode: (on: boolean) => this.setDuckEyeCamera(on),
      snapPolaroid: () => this.snapPolaroid(),
      toggleAlbum: () => this.toggleAlbum(),
      setTimeOfDay: (t: number) => this.sky.setTime(t),
      setFlashlight: (on: boolean) => {
        this.sensors.flashlightOn = on;
      },
      triggerStumble: () => this.controller.triggerStumble(),
      teleport: (x: number, z: number) => {
        const g = this.terrain.getGroundInfo(x, z, 30);
        this.controller.position.set(x, g.height, z);
        this.controller.velocity.set(0, 0, 0);
        this.controller.syncModelTransform();
      },
      getState: () => ({
        isTitleScreen: this.isTitleScreen,
        state: this.controller.state,
        colorway: this.playerModel.colorway,
        skatesOn: this.controller.skatesOn,
        position: { ...this.controller.position },
        shrinesScanned: this.director.scannedShrines.size,
        polaroidsCount: this.polaroid.photos.length,
        timeOfDay: this.sky.timeOfDay,
        batteryPct: this.sensors.batteryPct,
      }),
    };

    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((now) => this.loop(now));
  }

  private enterGame(withSkates: boolean): void {
    this.audio.unlock();
    this.isTitleScreen = false;
    this.titleUI.hide();
    this.hud.show();
    if (withSkates && !this.controller.skatesOn) {
      this.controller.toggleSkates();
    }
    this.audio.playQuack(1.05);
    this.hud.showToast('WELCOME', 'Explore Pollen Valley! Press Q for LiDAR or R for Skates', 'orange');
  }

  private setColorway(id: ColorwayId): void {
    this.playerModel.setColorway(id);
    this.titleUI.setActiveColorway(id);
    this.save.colorway = id;
    this.persist();
  }

  private triggerLidar(): void {
    this.audio.unlock();
    this.sensors.triggerLidarScan();
    this.audio.playLidarPing();
    const origin = new THREE.Vector3();
    this.playerModel.tofAnchor.getWorldPosition(origin);
    this.lidarVfx.trigger(origin);

    // Also attempt NFC Shrine scan if standing next to one!
    const scanned = this.director.tryScanShrine(
      this.controller.position,
      this.heldProp?.kind === 'relic'
    );
    if (!scanned) {
      this.sensors.runLidarRaycast(this.controller, this.terrain);
    }
  }

  private handleQuack(): void {
    this.audio.unlock();
    this.audio.playQuack(1.0 + (Math.random() - 0.5) * 0.14);
    this.wildlife.onQuack(this.controller.position);
    this.director.ringChimesNear(this.controller.position, 12.0, 1.4);

    // Companions playfully chirp back!
    for (let i = 0; i < this.companions.length; i++) {
      const c = this.companions[i];
      if (c.controller.position.distanceTo(this.controller.position) < 20) {
        c.excite();
        setTimeout(() => this.audio.playQuack(i === 0 ? 1.32 : 0.84), 220 + i * 170);
      }
    }
  }

  private handleKick(origin: THREE.Vector3, dir: THREE.Vector3): void {
    this.audio.playKick();
    this.camRig.addShake(0.11, 0.14);
    let hitProp = false;
    for (const p of this.props.props) {
      if (p.held || p.consumed) continue;
      if (p.mesh.position.distanceTo(origin) < 1.85) {
        const power = p.kind === 'ball' ? 14.5 : 8.2;
        p.velocity.set(dir.x * power, p.kind === 'ball' ? 5.2 : 3.4, dir.z * power);
        hitProp = true;
      }
    }
    if (hitProp) {
      this.hud.showToast('KICK!', 'Nice servo strike!', 'orange');
    }
    this.director.ringChimesNear(origin, 2.8, 3.2);
  }

  private handleBeakGrab(): void {
    this.audio.unlock();
    // If carrying a Golden Seed near an empty Greenhouse planter -> plant it!
    if (this.heldProp && this.heldProp.kind === 'seed') {
      const planter = this.director.findNearbyPlanter(this.controller.position, 3.2);
      if (planter) {
        this.director.plantSeed(planter);
        this.playerModel.beakHoldAnchor.remove(this.heldProp.mesh);
        this.heldProp.held = false;
        this.heldProp.consumed = true;
        this.heldProp.mesh.visible = false;
        this.heldProp = null;
        this.sensors.heldItemId = null;
        this.sensors.heldItemKind = null;
        this.sensors.laserActive = false;
        this.persist();
        return;
      }
    }

    // If already holding something -> toss it gently forward!
    if (this.heldProp) {
      const worldPos = new THREE.Vector3();
      this.heldProp.mesh.getWorldPosition(worldPos);
      this.playerModel.beakHoldAnchor.remove(this.heldProp.mesh);
      this.props.group.add(this.heldProp.mesh);
      this.heldProp.mesh.position.copy(worldPos);
      const fwd = this.controller.getForwardVector();
      this.heldProp.velocity.set(fwd.x * 5.8, 3.6, fwd.z * 5.8);
      this.heldProp.held = false;
      this.heldProp = null;
      this.sensors.heldItemId = null;
      this.sensors.heldItemKind = null;
      this.sensors.laserActive = false;
      this.audio.playJump();
      return;
    }

    // Pick up nearest carryable prop!
    const nearest = this.props.getNearestProp(this.controller.position, 2.6, true);
    if (!nearest) return;

    // Spare NP-F550 battery pack immediately recharges MicroDuck!
    if (nearest.kind === 'battery') {
      this.sensors.rechargeFull();
      nearest.consumed = true;
      nearest.mesh.visible = false;
      this.audio.playNFCScan();
      this.hud.showToast('NP-F550', 'Fresh battery pack swapped! 100%', 'green');
      return;
    }

    this.heldProp = nearest;
    nearest.held = true;
    nearest.velocity.set(0, 0, 0);
    this.props.group.remove(nearest.mesh);
    this.playerModel.beakHoldAnchor.add(nearest.mesh);
    nearest.mesh.position.set(0, 0, 0);
    nearest.mesh.rotation.set(0, 0, 0);
    this.sensors.heldItemId = nearest.id;
    this.sensors.heldItemKind = nearest.kind;
    this.sensors.laserActive = nearest.kind === 'laser';
    this.audio.playQuack(1.18);
    this.hud.showToast('BEAK GRIP', `Picked up ${nearest.label}`, 'orange');
  }

  private setDuckEyeCamera(on: boolean): void {
    this.camRig.setDuckEyeMode(on);
    this.sensors.recActive = on;
    this.hud.setCameraMode(on);
  }

  private toggleDuckEyeCamera(): void {
    this.setDuckEyeCamera(!this.camRig.duckEyeMode);
  }

  private snapPolaroid(): void {
    if (!this.camRig.duckEyeMode) return;
    this.audio.unlock();
    this.audio.playShutter();
    this.hud.triggerFlash();
    const { photo, newPromptLabel } = this.polaroid.capture(
      this.renderer,
      this.scene,
      this.camRig.camera,
      this.landmarks,
      this.companions,
      this.controller.currentGround.biome
    );
    this.persist();
    if (newPromptLabel) {
      this.hud.showToast('PROMPT!', `Captured ${newPromptLabel}!`, 'gold');
    } else {
      this.hud.showToast('POLAROID', `Saved "${photo.title}" to Album (J)`, 'cyan');
    }
  }

  private toggleAlbum(): void {
    const progress = this.director.getProgress(this.polaroid.completedPrompts.size, POLAROID_PROMPTS.length);
    this.albumUI.toggle(this.polaroid.photos, progress);
  }

  private computePrompt(): InteractionPrompt | null {
    if (this.controller.state === 'STUMBLE') {
      return { key: 'Space', label: 'Autonomous Get-Up Recovery!', accent: 'orange' };
    }
    const shrine = this.director.findNearbyShrine(this.controller.position, 3.6);
    if (shrine && !shrine.scanned) {
      return { key: 'Q', label: `Scan ${shrine.label}`, accent: 'cyan' };
    }
    if (this.heldProp?.kind === 'seed') {
      const planter = this.director.findNearbyPlanter(this.controller.position, 3.2);
      if (planter) return { key: 'E', label: 'Plant Golden Seed', accent: 'green' };
    }
    const prop = this.props.getNearestProp(this.controller.position, 2.5, true);
    if (prop) {
      if (prop.kind === 'ball') return { key: 'F / E', label: `Kick or Grab ${prop.label}`, accent: 'orange' };
      if (prop.kind === 'battery') return { key: 'E', label: 'Swap NP-F550 Battery (100%)', accent: 'green' };
      return { key: 'E', label: `Grab ${prop.label}`, accent: 'gold' };
    }
    if (this.heldProp) {
      return { key: 'E', label: `Toss ${this.heldProp.label}`, accent: 'orange' };
    }
    return null;
  }

  private persist(): void {
    this.save.colorway = this.playerModel.colorway;
    this.save.scannedShrines = Array.from(this.director.scannedShrines);
    this.save.plantedPlanters = Array.from(this.director.plantedPlanters);
    this.save.rungChimes = Array.from(this.director.rungChimes);
    this.save.soccerGoals = this.director.soccerGoals;
    this.save.bestSkateTimeSec = this.director.bestSkateTimeSec;
    this.save.polaroids = this.polaroid.photos;
    this.save.completedPrompts = Array.from(this.polaroid.completedPrompts);
    this.save.visitedBiomes = Array.from(this.director.visitedBiomes);
    this.save.harmonyUnlocked = this.director.harmonyUnlocked;
    persistSaveData(this.save);
  }

  private stepSimulation(dt: number): void {
    const inp = this.input.sample();

    if (this.isTitleScreen) {
      // Gentle idle animation on the live sunlit Pavilion hero screen
      this.controller.step(dt, {
        moveX: 0, moveZ: 0, sprint: false, crouch: false, sit: false,
        jumpPressed: false, kickPressed: false, skateTogglePressed: false, quackPressed: false,
        cameraYaw: 0, headLookYaw: 0, headLookPitch: 0, duckEyeMode: false,
      });
    } else {
      // Global hotkeys
      if (inp.orbitDx !== 0 || inp.orbitDy !== 0) this.camRig.orbit(inp.orbitDx, inp.orbitDy);
      if (inp.wheelDelta !== 0) this.camRig.zoom(inp.wheelDelta);
      if (inp.timeScrub !== 0) this.sky.scrubTime(inp.timeScrub * dt * 0.25);
      if (inp.colorwaySelect !== null) {
        const list: ColorwayId[] = ['cream', 'graphite', 'lavender', 'sky'];
        this.setColorway(list[inp.colorwaySelect]);
        this.hud.showToast('COLORWAY', `Switched to ${list[inp.colorwaySelect].toUpperCase()}`, 'orange');
      }
      if (inp.flashlightTogglePressed) {
        this.sensors.flashlightOn = !this.sensors.flashlightOn;
      }
      if (inp.telemetryTogglePressed) {
        const open = this.telemetryUI.toggle();
        this.hud.setTelemetryActive(open);
      }
      if (inp.albumTogglePressed) {
        this.toggleAlbum();
      }
      if (inp.cameraTogglePressed) {
        this.toggleDuckEyeCamera();
      }
      if (inp.shutterPressed && this.camRig.duckEyeMode) {
        this.snapPolaroid();
      }
      if (inp.lidarPressed) {
        this.triggerLidar();
      }
      if (inp.grabPressed) {
        this.handleBeakGrab();
      }

      // 50 Hz fixed robotics policy tick!
      this.controller.step(dt, {
        moveX: inp.moveX,
        moveZ: inp.moveZ,
        sprint: inp.sprint,
        crouch: inp.crouch,
        sit: inp.sit,
        jumpPressed: inp.jumpPressed && !this.camRig.duckEyeMode,
        kickPressed: inp.kickPressed,
        skateTogglePressed: inp.skateTogglePressed,
        quackPressed: inp.quackPressed,
        cameraYaw: this.camRig.yaw,
        headLookYaw: this.camRig.headLookYaw,
        headLookPitch: this.camRig.headLookPitch,
        duckEyeMode: this.camRig.duckEyeMode,
      });
    }

    // Companion ducks
    const mainBall = this.props.props.find((p) => p.kind === 'ball')?.mesh.position ?? null;
    for (const c of this.companions) {
      c.step(dt, this.elapsed, this.controller.position, mainBall);
    }

    // World physics, director & sensors
    this.props.update(dt, this.elapsed);
    const onSolarPad = this.controller.position.distanceTo(this.landmarks.anchors.solarPad) < 1.9;
    this.sensors.nfcHeadActive = !!this.director.findNearbyShrine(this.controller.position, 3.6);
    this.sensors.nfcBeakActive = this.heldProp?.kind === 'relic';
    this.sensors.update(dt, this.controller, this.terrain, this.sky.getSunFactor(), onSolarPad);

    // Update raycasted red Laser Pointer beam when held in beak!
    if (this.heldProp?.kind === 'laser') {
      const origin = new THREE.Vector3();
      const quat = new THREE.Quaternion();
      this.playerModel.beakHoldAnchor.getWorldPosition(origin);
      this.playerModel.headGroup.getWorldQuaternion(quat);
      const dir = new THREE.Vector3(0, -0.15, 1).applyQuaternion(quat).normalize();
      this.laserRay.set(origin, dir);
      this.laserRay.far = 26;
      const hits = this.laserRay.intersectObjects(this.rayTargets, false);
      const end = hits.length > 0 ? hits[0].point : origin.clone().addScaledVector(dir, 14);
      this.props.updateLaserBeam(true, origin, end);
      this.wildlife.setLaserDot(true, end);
    } else {
      this.props.updateLaserBeam(false, new THREE.Vector3(), new THREE.Vector3());
      this.wildlife.setLaserDot(false, new THREE.Vector3());
    }

    this.director.update(dt, this.controller.position, this.controller.skatesOn, this.controller.currentGround.biome);

    const hSpeed = Math.hypot(this.controller.velocity.x, this.controller.velocity.z);
    this.audio.updateSkateHum(
      this.controller.skatesOn,
      this.controller.grounded,
      hSpeed,
      this.controller.currentGround.surfaceType
    );
  }

  private loop(now: number): void {
    this.rafId = requestAnimationFrame((t) => this.loop(t));
    const dt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    // Fixed 50 Hz robotics policy accumulator
    this.accumulator += dt;
    while (this.accumulator >= POLICY_DT) {
      this.stepSimulation(POLICY_DT);
      this.accumulator -= POLICY_DT;
    }

    // Visual world updates at display refresh rate
    this.playerModel.updateIndicators({
      batteryPct: this.sensors.batteryPct,
      isCharging: this.sensors.isCharging,
      recActive: this.sensors.recActive,
      flashlightOn: this.sensors.flashlightOn,
      nfcPulse: this.controller.nfcPulse,
      quackPulse: this.controller.quackPulse,
      elapsed: this.elapsed,
    });
    this.sky.update(dt, this.controller.position, this.elapsed, this.director.harmonyUnlocked);
    this.water.update(dt, this.sky.sunLight.position);
    this.foliage.update(this.elapsed, this.controller.position);
    const nightFactor = Math.max(0, Math.min(1, 1.0 - (this.sky.getSunFactor() - 0.18) / 0.52));
    this.landmarks.update(dt, this.elapsed, nightFactor);
    this.wildlife.update(dt, this.elapsed);
    this.lidarVfx.update(dt);
    this.camRig.update(dt, this.controller, this.terrain, this.isTitleScreen);

    this.renderer.render(this.scene, this.camRig.camera);

    // Update DOM HUD neatly (~15 Hz)
    this.uiTick += dt;
    if (!this.isTitleScreen && this.uiTick >= 0.065) {
      this.uiTick = 0;
      const frame: TelemetryFrame = {
        state: this.controller.state,
        skatesOn: this.controller.skatesOn,
        speedMs: Math.hypot(this.controller.velocity.x, this.controller.velocity.z),
        loopHz: 50.0,
        joints: this.playerModel.getJointAngles(),
        sensors: this.sensors.snapshot(this.controller),
        biome: this.controller.currentGround.biome,
        surface: this.controller.currentGround.surfaceType,
        timeOfDay: this.sky.timeOfDay,
        position: {
          x: this.controller.position.x,
          y: this.controller.position.y,
          z: this.controller.position.z,
        },
      };
      const progress = this.director.getProgress(
        this.polaroid.completedPrompts.size,
        POLAROID_PROMPTS.length
      );
      this.hud.update(frame, progress, this.playerModel.colorway, this.sky.getPeriodLabel(), this.computePrompt());
      this.telemetryUI.update(frame);
      if (this.camRig.duckEyeMode) {
        const sub = this.polaroid.detectSubject(
          this.camRig.camera,
          this.landmarks,
          this.companions,
          frame.biome
        );
        this.hud.setCameraMode(true, sub.label);
      }
    }
  }

  public dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.renderer.dispose();
  }
}
