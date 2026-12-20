import * as THREE from 'three';
import { sites } from './map';

interface Player {
  position: THREE.Vector3;
  grounded: boolean;
  velocity?: THREE.Vector3;
}

type Move = 'fly' | 'walk' | 'wait' | 'pulse';

interface Step {
  position: THREE.Vector3;
  move: Move;
  action: string;
  marker: THREE.Group;
}

interface Trial {
  steps: Step[];
  current: number;
  time: number;
  hold: number;
  escort: number;
  runner?: Player;
}

const colors = [0xffbd72, 0x79ffe2, 0xf3ff8f, 0xecaaff, 0xa3f7ff, 0x9cddff, 0xff8653, 0xffe4a2];
export const trialPulseRange = 5;
const escortLength = 16;
const markerRing = new THREE.TorusGeometry(1, 0.045, 8, 48);
const markerGem = new THREE.OctahedronGeometry(0.48);

export class Trials {
  readonly solved = new Set<number>();
  private readonly trials = new Map<number, Trial>();
  private readonly available = new Set<number>();
  private elapsed = 0;

  constructor(scene: THREE.Scene) {
    const add = (index: number, points: Array<[number, number, number, Move, string]>) => {
      const site = sites[index];
      const material = new THREE.MeshBasicMaterial({ color: colors[index - 4], toneMapped: false });
      const steps = points.map(([x, y, z, move, action], i) => {
        const position = new THREE.Vector3(site.x + x, site.y + y, site.z + z);
        const marker = new THREE.Group();
        marker.position.copy(position);
        marker.visible = false;
        const ring = new THREE.Mesh(markerRing, material);
        ring.scale.setScalar(move === 'fly' ? 4 : move === 'pulse' ? 2.7 : 2.1);
        if (move === 'walk' || move === 'wait') {
          ring.rotation.x = -Math.PI / 2;
          ring.position.y = 0.14;
        } else if (move === 'fly') {
          const neighbor = points[i - 1] ?? points[i + 1];
          if (neighbor) {
            const [neighborX, neighborY, neighborZ] = neighbor;
            ring.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1),
              new THREE.Vector3(x - neighborX, y - neighborY, z - neighborZ).normalize());
          }
        }
        marker.add(ring);
        const gem = new THREE.Mesh(markerGem, material);
        gem.position.y = move === 'fly' ? 4.5 : 1.2;
        marker.add(gem);
        scene.add(marker);
        return { position, move, action, marker };
      });
      this.trials.set(index, { steps, current: 0, time: 0, hold: 0, escort: 0 });
    };

    add(4, [
      [-16, 7, 14, 'fly', 'Fly through hoop 1 of 4. Stay airborne.'],
      [10, 18, 16, 'fly', 'Fly through hoop 2 of 4. Stay airborne.'],
      [18, 29, -8, 'fly', 'Fly through hoop 3 of 4. Stay airborne.'],
      [-5, 39, -15, 'fly', 'Fly through hoop 4 of 4.'],
    ]);
    add(5, [
      [-19, 9, 14, 'pulse', 'Dive to the low bell and pulse.'],
      [16, 19, 7, 'pulse', 'Swim up to the middle bell and pulse.'],
      [2, 27, -19, 'pulse', 'Swim up to the high bell and pulse.'],
    ]);
    add(6, [[-17, 0, 14, 'walk', 'Land near the firefly and walk alongside it.']]);
    add(7, [
      [-23, 9, 11, 'pulse', 'Pulse the western lens.'],
      [3, 17, -20, 'pulse', 'Pulse the northern lens.'],
      [23, 10, 12, 'pulse', 'Pulse the eastern lens.'],
      [0, 26, 4, 'pulse', 'Pulse the overhead lens.'],
    ]);
    add(8, [
      [0, 14, 22, 'fly', 'Fly through the start ring to begin the descent.'],
      [40, 1, 18, 'fly', 'Fly east off the island before diving.'],
      [53, -32, 5, 'fly', 'Dive through the ring beyond the cliff.'],
      [52, -77, -11, 'fly', 'Dive through the submerged finish ring.'],
    ]);
    add(9, [
      [-23, 0, 12, 'wait', 'Land and stand still on the first patch.'],
      [-5, 0, 17, 'wait', 'Walk to the second patch and stand still.'],
      [13, 0, 3, 'wait', 'Walk to the third patch and stand still.'],
      [27, 0, -14, 'wait', 'Walk to the last patch and stand still.'],
    ]);
    add(10, [
      [-16, 2, 15, 'pulse', 'Pulse the switch to open the timed gate.'],
      [17, 40, -7, 'fly', 'Fly through the high gate before it closes.'],
    ]);
    add(11, [
      [-17, 7, 14, 'pulse', 'Dive to the submerged core and pulse to pick it up.'],
      [-17, 0, 14, 'walk', 'Land with the core before carrying it.'],
      [2, 0, 10, 'walk', 'Walk the core through the courtyard.'],
      [19, 0, -6, 'walk', 'Walk the core to the pedestal.'],
      [19, 38, -6, 'pulse', 'Fly above the pedestal and pulse the crown.'],
    ]);
  }

  goal(index: number) {
    const trial = this.trials.get(index);
    if (!trial || this.solved.has(index)) return null;
    const step = trial.steps[trial.current];
    const { x, y, z } = step.position;
    const action = trial.time > 0 ? `${step.action} ${Math.ceil(trial.time)}s` : step.action;
    return { x, y, z, action, acceptsPulse: step.move === 'pulse' };
  }

  update(dt: number, available: number[], players: Player[]) {
    this.elapsed += dt;
    this.available.clear();
    for (const index of available) this.available.add(index);
    for (const [index, trial] of this.trials) {
      const active = this.available.has(index) && !this.solved.has(index);
      if (active) this.checkMovement(index, trial, dt, players);
      trial.steps.forEach((step, i) => {
        step.marker.visible = active && !this.solved.has(index) && trial.current === i;
        if (!step.marker.visible) return;
        step.marker.position.copy(step.position);
        const gem = step.marker.children[1];
        gem.rotation.y = this.elapsed * 1.6;
        gem.scale.setScalar(1 + Math.sin(this.elapsed * 4) * 0.2);
      });
    }
  }

  pulse(index: number, player: Player) {
    const trial = this.trials.get(index);
    if (!trial || this.solved.has(index) || !this.available.has(index)) return '';
    const step = trial.steps[trial.current];
    if (step.move !== 'pulse') return step.action;
    const distance = step.position.distanceTo(player.position);
    if (distance > trialPulseRange) return `Move closer. Ring is ${Math.ceil(distance)} m away. Pulse within ${trialPulseRange} m.`;
    if (index === 10) trial.time = 9;
    if (index === 11 && trial.current === 0) trial.runner = player;
    this.advance(index, trial);
    return this.goal(index)?.action ?? 'Trial complete.';
  }

  private checkMovement(index: number, trial: Trial, dt: number, players: Player[]) {
    if (trial.time > 0) {
      trial.time -= dt;
      if (trial.time <= 0) {
        this.reset(trial);
        return;
      }
    }
    const walkingBetweenPoints = index === 9 || index === 11 && trial.current >= 2 && trial.current <= 3;
    if (trial.runner && (!players.includes(trial.runner) ||
      index === 4 && trial.runner.grounded || walkingBetweenPoints && !trial.runner.grounded)) {
      this.reset(trial);
    }
    const step = trial.steps[trial.current];
    if (index === 6) {
      this.escort(trial, step, dt, players);
      return;
    }
    if (step.move === 'pulse') return;
    const candidates = trial.runner ? [trial.runner] : players;
    const player = candidates.find((candidate) => {
      const needsAir = step.move === 'fly';
      const stopped = step.move !== 'wait' || (candidate.velocity?.lengthSq() ?? 0) < 0.16;
      return stopped && candidate.grounded !== needsAir &&
        step.position.distanceTo(candidate.position) <= (needsAir ? 4 : 2);
    });
    if (!player) {
      trial.hold = 0;
      return;
    }
    if (step.move === 'wait') {
      trial.hold += dt;
      if (trial.hold < 1.25) return;
      trial.runner = player;
    }
    if (index === 4) trial.runner = player;
    if (index === 8 && trial.current === 0) {
      trial.runner = player;
      trial.time = 23;
    }
    this.advance(index, trial);
  }

  private escort(trial: Trial, step: Step, dt: number, players: Player[]) {
    const site = sites[6];
    if (players.some(({ position, grounded }) => grounded && position.distanceTo(step.position) <= 5)) {
      trial.escort = Math.min(escortLength, trial.escort + dt);
    }
    const progress = trial.escort / escortLength;
    step.position.x = site.x - 17 + progress * 37;
    step.position.z = site.z + 14 - progress * 21 + Math.sin(progress * Math.PI) * 3;
    if (trial.escort >= escortLength) this.advance(6, trial);
  }

  private advance(index: number, trial: Trial) {
    trial.hold = 0;
    if (trial.current + 1 === trial.steps.length) {
      this.solved.add(index);
    } else {
      trial.current++;
    }
  }

  private reset(trial: Trial) {
    trial.current = 0;
    trial.time = 0;
    trial.hold = 0;
    trial.runner = undefined;
  }
}
