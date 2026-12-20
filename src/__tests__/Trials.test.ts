import { Scene, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { Trials } from '../pollen/Trials';
import { floor, worldRadius } from '../pollen/map';

function setup(index: number) {
  const trials = new Trials(new Scene());
  const player = { position: new Vector3(), grounded: false, velocity: new Vector3() };
  const tick = (dt = 0.05) => trials.update(dt, [index], [player]);
  const goal = () => trials.goal(index)!;
  const approach = (grounded = false) => {
    const { x, y, z } = goal();
    expect(y).toBeGreaterThanOrEqual(floor(x, z));
    expect(Math.hypot(x, z)).toBeLessThan(worldRadius);
    player.position.set(x, y, z);
    player.grounded = grounded;
  };
  const pulse = () => trials.pulse(index, player);
  tick(0);
  return { trials, player, tick, goal, approach, pulse };
}

describe('garden trials', () => {
  it('requires every Copper Spires hoop in one flight', () => {
    const t = setup(4);
    t.approach(true);
    t.tick();
    expect(t.goal().action).toContain('1 of 4');
    t.approach();
    t.tick();
    t.player.grounded = true;
    t.tick();
    expect(t.goal().action).toContain('1 of 4');
    for (let i = 0; i < 4; i++) {
      t.approach();
      t.tick();
    }
    expect(t.trials.solved.has(4)).toBe(true);
  });

  it.each([[5, 3], [7, 4]])('requires all pulses at site %i', (index, count) => {
    const t = setup(index);
    const firstAction = t.goal().action;
    expect(t.pulse()).toContain('Move closer');
    t.approach();
    t.tick();
    expect(t.goal().action).toBe(firstAction);
    for (let i = 0; i < count; i++) {
      t.approach();
      t.pulse();
      expect(t.trials.solved.has(index)).toBe(i === count - 1);
    }
  });

  it('keeps the firefly within walking pace and waits for a grounded companion', () => {
    const t = setup(6);
    const start = t.goal();
    t.approach();
    t.tick();
    expect(t.goal()).toEqual(start);
    for (let i = 0; i <= 320 && !t.trials.solved.has(6); i++) {
      t.approach(true);
      const before = t.goal();
      t.tick();
      const after = t.trials.goal(6);
      if (after) expect(Math.hypot(after.x - before.x, after.z - before.z)).toBeLessThanOrEqual(3.6 * 0.05);
    }
    expect(t.trials.solved.has(6)).toBe(true);
  });

  it('restarts Aurora Crown after the timer expires', () => {
    const t = setup(8);
    t.approach();
    t.tick();
    expect(t.goal().action).toContain('23s');
    t.tick(24);
    expect(t.goal().action).toContain('start ring');
    for (let i = 0; i < 4; i++) {
      t.approach();
      t.tick();
    }
    expect(t.trials.solved.has(8)).toBe(true);
  });

  it('requires standing still and walking between the Leviathan patches', () => {
    const t = setup(9);
    t.approach(true);
    t.player.velocity.set(2, 0, 0);
    t.tick(2);
    expect(t.goal().action).toContain('first patch');
    t.player.velocity.set(0, 0, 0);
    t.tick(1.25);
    expect(t.goal().action).toContain('second patch');
    t.player.grounded = false;
    t.tick();
    expect(t.goal().action).toContain('first patch');
    for (let i = 0; i < 4; i++) {
      t.approach(true);
      t.tick(1.25);
    }
    expect(t.trials.solved.has(9)).toBe(true);
  });

  it('requires another switch pulse after the Ember Caldera gate closes', () => {
    const t = setup(10);
    t.approach();
    t.tick();
    expect(t.goal().action).toContain('switch');
    t.pulse();
    t.approach();
    t.tick(10);
    expect(t.trials.solved.has(10)).toBe(false);
    expect(t.goal().action).toContain('switch');
    t.approach();
    t.pulse();
    t.approach();
    t.tick();
    expect(t.trials.solved.has(10)).toBe(true);
  });

  it('drops the Palace core on takeoff and lets the carrier retry', () => {
    const t = setup(11);
    t.approach();
    t.pulse();
    t.approach(true);
    t.tick();
    t.approach();
    t.tick();
    expect(t.goal().action).toContain('pick it up');
    t.approach();
    t.pulse();
    for (let i = 0; i < 3; i++) {
      t.approach(true);
      t.tick();
    }
    t.approach();
    t.tick();
    expect(t.trials.solved.has(11)).toBe(false);
    t.pulse();
    expect(t.trials.solved.has(11)).toBe(true);
  });
});
