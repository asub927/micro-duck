import { describe, it, expect } from 'vitest';
import { MicroDuckModel } from '../robot/MicroDuckModel';
import { MicroDuckController, ControlInput } from '../robot/MicroDuckController';
import { TerrainSystem } from '../world/TerrainSystem';
import { POLICY_DT } from '../types';

function neutralInput(overrides: Partial<ControlInput> = {}): ControlInput {
  return {
    moveX: 0,
    moveZ: 0,
    sprint: false,
    crouch: false,
    sit: false,
    jumpPressed: false,
    kickPressed: false,
    skateTogglePressed: false,
    quackPressed: false,
    cameraYaw: 0,
    headLookYaw: 0,
    headLookPitch: 0,
    duckEyeMode: false,
    ...overrides,
  };
}

describe('MicroDuckController (50 Hz policy loop)', () => {
  it('transitions smoothly between IDLE, WALK, CROUCH, and SIT', () => {
    const terrain = new TerrainSystem(1);
    const model = new MicroDuckModel('cream');
    const ctrl = new MicroDuckController(model, terrain);

    expect(ctrl.state).toBe('IDLE');
    ctrl.step(POLICY_DT, neutralInput({ moveZ: 1 }));
    expect(ctrl.state).toBe('WALK');

    ctrl.step(POLICY_DT, neutralInput({ crouch: true }));
    expect(ctrl.state).toBe('CROUCH');
    expect(ctrl.getDuckHeight()).toBeLessThan(0.7);

    ctrl.step(POLICY_DT, neutralInput({ sit: true }));
    expect(ctrl.state).toBe('SIT');
  });

  it('toggles snap-on yellow roller skates and builds carving speed', () => {
    const terrain = new TerrainSystem(1);
    const model = new MicroDuckModel('graphite');
    const ctrl = new MicroDuckController(model, terrain);

    ctrl.step(POLICY_DT, neutralInput({ skateTogglePressed: true }));
    expect(ctrl.skatesOn).toBe(true);
    expect(model.leftLeg.skateGroup.visible).toBe(true);

    for (let i = 0; i < 40; i++) {
      ctrl.step(POLICY_DT, neutralInput({ moveZ: 1 }));
    }
    expect(ctrl.state).toBe('SKATE');
    expect(Math.hypot(ctrl.velocity.x, ctrl.velocity.z)).toBeGreaterThan(2.5);
  });

  it('executes autonomous dual-IMU fall recovery from STUMBLE -> RECOVERING -> IDLE', () => {
    const terrain = new TerrainSystem(1);
    const model = new MicroDuckModel('sky');
    const ctrl = new MicroDuckController(model, terrain);

    ctrl.triggerStumble();
    expect(ctrl.state).toBe('STUMBLE');

    // Pressing Space triggers immediate recovery phase
    ctrl.step(POLICY_DT, neutralInput({ jumpPressed: true }));
    expect(ctrl.state).toBe('RECOVERING');

    for (let i = 0; i < 75; i++) {
      ctrl.step(POLICY_DT, neutralInput());
    }
    expect(ctrl.state).toBe('IDLE');
  });
});
