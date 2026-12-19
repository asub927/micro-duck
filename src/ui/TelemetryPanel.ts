import { JointAngles, TelemetryFrame } from '../types';

const JOINT_META: { key: keyof JointAngles; label: string; group: 'leg' | 'head' | 'beak' }[] = [
  { key: 'lHipYaw', label: 'L Hip Yaw', group: 'leg' },
  { key: 'lHipRoll', label: 'L Hip Roll', group: 'leg' },
  { key: 'lHipPitch', label: 'L Hip Pitch', group: 'leg' },
  { key: 'lKneePitch', label: 'L Knee', group: 'leg' },
  { key: 'lAnklePitch', label: 'L Ankle', group: 'leg' },
  { key: 'rHipYaw', label: 'R Hip Yaw', group: 'leg' },
  { key: 'rHipRoll', label: 'R Hip Roll', group: 'leg' },
  { key: 'rHipPitch', label: 'R Hip Pitch', group: 'leg' },
  { key: 'rKneePitch', label: 'R Knee', group: 'leg' },
  { key: 'rAnklePitch', label: 'R Ankle', group: 'leg' },
  { key: 'neckPitch', label: 'Neck Pitch', group: 'head' },
  { key: 'neckYaw', label: 'Neck Yaw', group: 'head' },
  { key: 'headRoll', label: 'Head Roll', group: 'head' },
  { key: 'headPitch', label: 'Head Pitch', group: 'head' },
  { key: 'beakJaw', label: 'Beak Jaw', group: 'beak' },
];

export class TelemetryPanel {
  public readonly el: HTMLElement;
  public visible = false;

  private readonly stateEl: HTMLElement;
  private readonly horizonInner: HTMLElement;
  private readonly imuBodyEl: HTMLElement;
  private readonly imuHeadEl: HTMLElement;
  private readonly imuGEl: HTMLElement;
  private readonly surfEl: HTMLElement;
  private readonly jointFills = new Map<keyof JointAngles, HTMLElement>();
  private readonly jointVals = new Map<keyof JointAngles, HTMLElement>();

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'telemetry-panel hidden';
    this.el.innerHTML = `
      <div class="tele-header">
        <span class="tele-title">MICRODUCK TELEMETRY</span>
        <span class="tele-hz">50.0 Hz</span>
      </div>
      <div class="tele-imu-row">
        <div class="imu-horizon">
          <div class="imu-horizon-inner" id="tele-horizon"></div>
        </div>
        <div class="tele-imu-stats">
          <span>STATE: <b id="tele-state">IDLE</b></span>
          <span>SURF: <b id="tele-surf">grass</b></span>
          <span id="tele-imu-b">B 0&deg;/0&deg;</span>
          <span id="tele-imu-h">H 0&deg;/0&deg;</span>
          <span id="tele-g">ACC 1.00g</span>
          <span>BUS XL330</span>
        </div>
      </div>
      <div class="tele-section-label">15-DoF Smart Servos (rad / deg)</div>
      <div id="tele-joints"></div>
    `;

    const jointsContainer = this.el.querySelector('#tele-joints')!;
    for (const meta of JOINT_META) {
      const row = document.createElement('div');
      row.className = 'joint-row';
      row.innerHTML = `
        <span>${meta.label}</span>
        <div class="joint-track"><div class="joint-fill ${meta.group}"></div></div>
        <span class="joint-val">0&deg;</span>
      `;
      jointsContainer.appendChild(row);
      this.jointFills.set(meta.key, row.querySelector('.joint-fill')!);
      this.jointVals.set(meta.key, row.querySelector('.joint-val')!);
    }

    this.stateEl = this.el.querySelector('#tele-state')!;
    this.horizonInner = this.el.querySelector('#tele-horizon')!;
    this.imuBodyEl = this.el.querySelector('#tele-imu-b')!;
    this.imuHeadEl = this.el.querySelector('#tele-imu-h')!;
    this.imuGEl = this.el.querySelector('#tele-g')!;
    this.surfEl = this.el.querySelector('#tele-surf')!;

    root.appendChild(this.el);
  }

  public toggle(): boolean {
    this.visible = !this.visible;
    this.el.classList.toggle('hidden', !this.visible);
    return this.visible;
  }

  public update(frame: TelemetryFrame): void {
    if (!this.visible) return;

    this.stateEl.textContent = frame.state;
    this.surfEl.textContent = frame.surface;

    const toDeg = 180 / Math.PI;
    const bp = frame.sensors.imu.bodyPitch * toDeg;
    const br = frame.sensors.imu.bodyRoll * toDeg;
    const hp = frame.sensors.imu.headPitch * toDeg;
    const hr = frame.sensors.imu.headRoll * toDeg;

    this.horizonInner.style.transform = `translateY(${Math.max(-18, Math.min(18, bp * 0.6)).toFixed(1)}px) rotate(${(-br).toFixed(1)}deg)`;
    this.imuBodyEl.textContent = `B ${bp.toFixed(0)}°/${br.toFixed(0)}°`;
    this.imuHeadEl.textContent = `H ${hp.toFixed(0)}°/${hr.toFixed(0)}°`;
    this.imuGEl.textContent = `ACC ${frame.sensors.imu.accelG.toFixed(2)}g`;

    for (const meta of JOINT_META) {
      const rad = frame.joints[meta.key];
      const deg = rad * toDeg;
      const pct = Math.max(4, Math.min(96, 50 + (rad / 1.55) * 46));
      this.jointFills.get(meta.key)!.style.left = `${pct.toFixed(1)}%`;
      this.jointVals.get(meta.key)!.textContent = `${deg.toFixed(0)}°`;
    }
  }
}
