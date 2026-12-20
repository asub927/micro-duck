// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { SolidWorld } from '../pollen/Solids';
import { gardenSolids } from './gardenSolids';
import { sites } from '../pollen/map';

const box = new T.BoxGeometry(1, 1, 1);

describe('SolidWorld', () => {
  it('sweeps through a high-speed move and slides along the contact plane', () => {
    const solids = new SolidWorld();
    solids.addConvex(box, new T.Matrix4().makeScale(1, 10, 20));
    const position = new T.Vector3(20, 1, 6);
    const velocity = new T.Vector3(40, 0, 6);
    solids.resolve(position, velocity, -20, 1, 0);
    expect(position.x).toBeCloseTo(-.911);
    expect(position.z).toBeCloseTo(6);
    expect(velocity.toArray()).toEqual([0, 0, 6]);
  });

  it('clips the camera against a rotated wall and keeps a camera moving out of a solid', () => {
    const solids = new SolidWorld();
    solids.addConvex(box, new T.Matrix4().makeRotationY(Math.PI / 4));
    const gaze = new T.Vector3(0, 0, -4);
    const eye = new T.Vector3(0, 0, 4);
    solids.clipCamera(gaze, eye);
    expect(eye.z).toBeLessThan(-.7);
    expect(eye.z).toBeGreaterThan(-1.1);
    eye.set(0, 0, 4);
    solids.clipCamera(new T.Vector3(), eye);
    expect(eye.z).toBe(4);
  });

  it('uses placed world geometry while leaving room beside the flower and under the archive arch', () => {
    const solids = gardenSolids();
    const position = new T.Vector3(0, .06, 0);
    const velocity = new T.Vector3(0, 0, -7);
    solids.resolve(position, velocity, 0, .06, 7);
    expect(position.z).toBeGreaterThan(1.5);
    expect(position.z).toBeLessThan(3);
    position.set(2.45, .06, 0);
    solids.resolve(position, velocity.set(0, -20, 0), 2.45, 15, 0);
    expect(position.y).toBeCloseTo(.06);

    const archive = sites[3];
    position.set(archive.x - 2.15, archive.y + .06, archive.z - 6);
    solids.resolve(position, velocity.set(0, 0, -12), archive.x - 2.15, archive.y + .06, archive.z + 4);
    expect(position.z).toBeCloseTo(archive.z - 6);
  });
});
