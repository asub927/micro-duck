import * as T from 'three';

const skin = .001;
const duckRadius = .41;
const duckHeight = 1.8;
const duckFootDepth = .04;
const cameraRadius = .16;
const duckPadding = new T.Vector3(duckRadius, duckHeight, duckRadius);
const cameraPadding = new T.Vector3().setScalar(cameraRadius);

type Collider = { bounds: T.Box3; planes: T.Plane[] };
type Hit = { time: number; normal: T.Vector3; depth: number };

export class SolidWorld {
  private readonly colliders: Collider[] = [];
  private readonly start = new T.Vector3();
  private readonly delta = new T.Vector3();
  private readonly cameraDelta = new T.Vector3();
  private readonly end = new T.Vector3();
  private readonly sweep = new T.Box3();
  private readonly hit: Hit = { time: 0, normal: new T.Vector3(), depth: 0 };

  addConvex(geometry: T.BufferGeometry, transform: T.Matrix4) {
    const points = geometry.getAttribute('position');
    const indices = geometry.index;
    const bounds = new T.Box3();
    const vertices = Array.from({ length: points.count }, (_, index) => {
      const point = new T.Vector3().fromBufferAttribute(points, index).applyMatrix4(transform);
      bounds.expandByPoint(point);
      return point;
    });
    const center = vertices.reduce((sum, vertex) => sum.add(vertex), new T.Vector3()).divideScalar(vertices.length);
    const planes: T.Plane[] = [];
    const count = indices?.count ?? vertices.length;
    for (let index = 0; index < count; index += 3) {
      const a = vertices[indices?.getX(index) ?? index];
      const b = vertices[indices?.getX(index + 1) ?? index + 1];
      const c = vertices[indices?.getX(index + 2) ?? index + 2];
      const plane = new T.Plane().setFromCoplanarPoints(a, b, c);
      if (plane.normal.lengthSq() < .5) continue;
      if (plane.distanceToPoint(center) > 0) plane.negate();
      if (!planes.some(existing => existing.normal.dot(plane.normal) > .99999 &&
          Math.abs(existing.constant - plane.constant) < .00001)) planes.push(plane);
    }
    this.colliders.push({ bounds, planes });
  }

  resolve(position: T.Vector3, velocity: T.Vector3, previousX: number, previousY: number, previousZ: number, walking = false) {
    const start = this.start.set(previousX, previousY, previousZ);
    const delta = this.delta.copy(position).sub(start);
    // Resolve one surface at a time so a glancing impact leaves the tangential motion intact.
    for (let contact = 0; contact < 8; contact++) {
      if (!this.trace(start, delta, false, walking)) {
        start.add(delta);
        break;
      }
      const { time, normal, depth } = this.hit;
      start.addScaledVector(delta, time).addScaledVector(normal, depth + skin);
      delta.multiplyScalar(1 - time);
      delta.addScaledVector(normal, -Math.min(0, delta.dot(normal)));
      velocity.addScaledVector(normal, -Math.min(0, velocity.dot(normal)));
    }
    position.copy(start);
  }

  clipCamera(gaze: T.Vector3, eye: T.Vector3) {
    const delta = this.cameraDelta.copy(eye).sub(gaze);
    if (delta.lengthSq() > 0 && this.trace(gaze, delta, true)) eye.copy(gaze).addScaledVector(delta, Math.max(0, this.hit.time - skin / delta.length()));
  }

  private trace(start: T.Vector3, delta: T.Vector3, camera: boolean, walking = false) {
    const radius = camera ? cameraRadius : duckRadius;
    this.sweep.set(start, start).expandByPoint(this.end.copy(start).add(delta))
      .expandByVector(camera ? cameraPadding : duckPadding);
    let bestTime = Infinity;
    let bestDepth = Infinity;
    for (const { bounds, planes } of this.colliders) {
      if (!bounds.intersectsBox(this.sweep)) continue;
      let enter = -Infinity;
      let exit = Infinity;
      let enterNormal: T.Vector3 | undefined;
      let nearestNormal: T.Vector3 | undefined;
      let nearest = -Infinity;
      let misses = false;
      for (const plane of planes) {
        const { normal } = plane;
        const padding = camera ? radius : radius * Math.hypot(normal.x, normal.z) +
          (normal.y > 0 ? normal.y * duckFootDepth : -normal.y * duckHeight);
        const distance = plane.distanceToPoint(start) - padding;
        const rate = normal.dot(delta);
        // Slice the expanded collider at foot height. A walker can only
        // separate along a horizontal normal, even on a sloping rock.
        const horizontal = walking ? Math.hypot(normal.x, normal.z) : 1;
        const separation = distance / horizontal;
        if (horizontal > 1e-6 && separation > nearest) {
          nearest = separation;
          nearestNormal = normal;
        }
        if (rate < -1e-9) {
          const time = -distance / rate;
          if (time > enter) {
            enter = time;
            enterNormal = normal;
          }
        } else if (rate > 1e-9) {
          exit = Math.min(exit, -distance / rate);
        } else if (distance >= 0) {
          misses = true;
          break;
        }
      }
      if (misses || enter >= exit || exit <= 0 || enter > 1) continue;
      const inside = nearest < 0;
      if (inside && camera) continue;
      const time = inside ? 0 : Math.max(0, enter);
      const depth = inside ? -nearest : 0;
      const normal = inside ? nearestNormal : enterNormal;
      if (!normal || time > bestTime || (time === bestTime && depth >= bestDepth)) continue;
      bestTime = time;
      bestDepth = depth;
      this.hit.time = time;
      this.hit.depth = depth;
      this.hit.normal.copy(normal);
      if (walking) {
        this.hit.normal.y = 0;
        this.hit.normal.normalize();
      }
    }
    return Number.isFinite(bestTime);
  }
}
