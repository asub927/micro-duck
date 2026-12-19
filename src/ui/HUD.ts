import {
  BIOME_LABELS,
  COLORWAYS,
  ColorwayId,
  InteractionPrompt,
  TelemetryFrame,
  WorldProgressSnapshot,
} from '../types';

export interface HUDCallbacks {
  onToggleTelemetry: () => void;
  onToggleAlbum: () => void;
  onToggleCamera: () => void;
  onShutter: () => void;
  onExitCamera: () => void;
  onTriggerLidar: () => void;
}

export class HUD {
  public readonly el: HTMLElement;
  private readonly biomeEl: HTMLElement;
  private readonly periodEl: HTMLElement;
  private readonly shrineEl: HTMLElement;
  private readonly colorDotEl: HTMLElement;
  private readonly batterySegs: HTMLElement[] = [];
  private readonly batteryTextEl: HTMLElement;
  private readonly badgesEl: HTMLElement;
  private readonly lidarCard: HTMLElement;
  private readonly lidarCells: HTMLElement[] = [];
  private readonly lidarMinEl: HTMLElement;
  private readonly lidarAvgEl: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly toastStack: HTMLElement;
  private readonly viewfinder: HTMLElement;
  private readonly vfSubject: HTMLElement;
  private readonly flashEl: HTMLElement;
  private readonly teleBtn: HTMLButtonElement;
  private readonly camBtn: HTMLButtonElement;

  constructor(root: HTMLElement, callbacks: HUDCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'hud hidden';

    // Top-left status pill
    const topLeft = document.createElement('div');
    topLeft.className = 'hud-top-left';
    topLeft.innerHTML = `
      <div class="status-pill">
        <span class="status-color-dot" id="hud-color-dot"></span>
        <div class="status-main">
          <div class="status-biome" id="hud-biome">Robotics Pavilion</div>
          <div class="status-meta">
            <span id="hud-period">Morning</span>
            <span>&bull;</span>
            <span id="hud-shrines">NFC 0/12</span>
            <span>&bull;</span>
            <span class="battery-bar" id="hud-bat-bar">
              <span class="battery-seg on"></span>
              <span class="battery-seg on"></span>
              <span class="battery-seg on"></span>
              <span class="battery-seg on"></span>
            </span>
            <span id="hud-bat-pct">94%</span>
          </div>
        </div>
      </div>
      <div class="quick-badges" id="hud-badges"></div>
    `;
    this.el.appendChild(topLeft);

    // Top-right actions + 8x8 ToF LiDAR Heatmap
    const topRight = document.createElement('div');
    topRight.className = 'hud-top-right';
    const iconRow = document.createElement('div');
    iconRow.className = 'hud-icon-row';

    const scanBtn = document.createElement('button');
    scanBtn.className = 'hud-btn';
    scanBtn.innerHTML = `LiDAR <kbd>Q</kbd>`;
    scanBtn.onclick = () => callbacks.onTriggerLidar();

    this.camBtn = document.createElement('button');
    this.camBtn.className = 'hud-btn';
    this.camBtn.innerHTML = `Cam <kbd>P</kbd>`;
    this.camBtn.onclick = () => callbacks.onToggleCamera();

    const albumBtn = document.createElement('button');
    albumBtn.className = 'hud-btn';
    albumBtn.innerHTML = `Album <kbd>J</kbd>`;
    albumBtn.onclick = () => callbacks.onToggleAlbum();

    this.teleBtn = document.createElement('button');
    this.teleBtn.className = 'hud-btn';
    this.teleBtn.innerHTML = `15-DoF <kbd>T</kbd>`;
    this.teleBtn.onclick = () => callbacks.onToggleTelemetry();

    iconRow.append(scanBtn, this.camBtn, albumBtn, this.teleBtn);
    topRight.appendChild(iconRow);

    this.lidarCard = document.createElement('div');
    this.lidarCard.className = 'lidar-card dim';
    this.lidarCard.innerHTML = `
      <div class="lidar-card-head">
        <span>VL53L8CX 8&times;8</span>
        <span>TOF</span>
      </div>
      <div class="lidar-grid" id="hud-lidar-grid"></div>
      <div class="lidar-foot">
        <span id="hud-lidar-min">MIN 12.0m</span>
        <span id="hud-lidar-avg">AVG 12.0m</span>
      </div>
    `;
    topRight.appendChild(this.lidarCard);
    this.el.appendChild(topRight);

    // Bottom center prompt & compact keycap strip
    const bottomCenter = document.createElement('div');
    bottomCenter.className = 'hud-bottom-center';
    this.promptEl = document.createElement('div');
    this.promptEl.className = 'context-prompt hidden';
    const keycapBar = document.createElement('div');
    keycapBar.className = 'keycap-bar';
    keycapBar.innerHTML = `
      <span><kbd>WASD</kbd> Move</span>
      <span><kbd>Shift</kbd> Sprint</span>
      <span><kbd>Space</kbd> Jump/Recover</span>
      <span><kbd>C</kbd> Crouch</span>
      <span><kbd>X</kbd> Sit</span>
      <span><kbd>R</kbd> Skates</span>
      <span><kbd>E</kbd> Beak</span>
      <span><kbd>F</kbd> Kick</span>
      <span><kbd>Q</kbd> LiDAR</span>
      <span><kbd>L</kbd> Light</span>
      <span><kbd>V</kbd> Quack</span>
      <span><kbd>1-4</kbd> Color</span>
      <span><kbd>[/]</kbd> Time</span>
    `;
    bottomCenter.append(this.promptEl, keycapBar);
    this.el.appendChild(bottomCenter);

    // Toast stack
    this.toastStack = document.createElement('div');
    this.toastStack.className = 'toast-stack';
    this.el.appendChild(this.toastStack);

    // Duck-Eye Polaroid Viewfinder overlay
    this.viewfinder = document.createElement('div');
    this.viewfinder.className = 'viewfinder';
    this.viewfinder.innerHTML = `
      <div class="viewfinder-frame">
        <div class="vf-corner vf-tl"></div>
        <div class="vf-corner vf-tr"></div>
        <div class="vf-corner vf-bl"></div>
        <div class="vf-corner vf-br"></div>
        <div class="vf-rec"><span class="vf-rec-dot"></span>REC &middot; DUCK-EYE 80&deg;</div>
        <div class="vf-subject" id="vf-subject">Framing...</div>
        <div class="vf-crosshair"></div>
      </div>
    `;
    const shutterBar = document.createElement('div');
    shutterBar.className = 'vf-shutter-bar';
    const snapBtn = document.createElement('button');
    snapBtn.className = 'shutter-btn';
    snapBtn.innerHTML = `&#9679; Snap Polaroid (Enter)`;
    snapBtn.onclick = () => callbacks.onShutter();
    const exitBtn = document.createElement('button');
    exitBtn.className = 'btn-ghost';
    exitBtn.textContent = 'Exit Camera (P)';
    exitBtn.onclick = () => callbacks.onExitCamera();
    shutterBar.append(snapBtn, exitBtn);
    this.viewfinder.appendChild(shutterBar);
    root.appendChild(this.viewfinder);

    this.flashEl = document.createElement('div');
    this.flashEl.className = 'camera-flash';
    root.appendChild(this.flashEl);

    root.appendChild(this.el);

    // Bind element refs
    this.biomeEl = this.el.querySelector('#hud-biome')!;
    this.periodEl = this.el.querySelector('#hud-period')!;
    this.shrineEl = this.el.querySelector('#hud-shrines')!;
    this.colorDotEl = this.el.querySelector('#hud-color-dot')!;
    this.batteryTextEl = this.el.querySelector('#hud-bat-pct')!;
    this.badgesEl = this.el.querySelector('#hud-badges')!;
    this.lidarMinEl = this.el.querySelector('#hud-lidar-min')!;
    this.lidarAvgEl = this.el.querySelector('#hud-lidar-avg')!;
    this.vfSubject = this.viewfinder.querySelector('#vf-subject')!;

    this.el.querySelectorAll('#hud-bat-bar .battery-seg').forEach((s) => {
      this.batterySegs.push(s as HTMLElement);
    });

    const gridEl = this.el.querySelector('#hud-lidar-grid')!;
    for (let i = 0; i < 64; i++) {
      const cell = document.createElement('div');
      cell.className = 'lidar-cell';
      gridEl.appendChild(cell);
      this.lidarCells.push(cell);
    }
  }

  public show(): void {
    this.el.classList.remove('hidden');
  }

  public hide(): void {
    this.el.classList.add('hidden');
  }

  public setTelemetryActive(on: boolean): void {
    this.teleBtn.classList.toggle('active', on);
  }

  public setCameraMode(on: boolean, subjectLabel = ''): void {
    this.viewfinder.classList.toggle('active', on);
    this.camBtn.classList.toggle('active', on);
    if (subjectLabel) this.vfSubject.textContent = subjectLabel;
  }

  public triggerFlash(): void {
    this.flashEl.classList.add('flash');
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        this.flashEl.classList.remove('flash');
      });
    });
  }

  public showToast(tag: string, message: string, tone: 'orange' | 'cyan' | 'gold' | 'green' = 'orange'): void {
    const t = document.createElement('div');
    t.className = `toast ${tone}`;
    t.innerHTML = `<span class="toast-tag">${tag}</span><span>${message}</span>`;
    this.toastStack.appendChild(t);
    setTimeout(() => {
      t.style.opacity = '0';
      t.style.transform = 'translateY(-8px)';
      t.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
      setTimeout(() => t.remove(), 260);
    }, 3000);
  }

  public update(
    frame: TelemetryFrame,
    progress: WorldProgressSnapshot,
    colorway: ColorwayId,
    periodLabel: string,
    prompt: InteractionPrompt | null
  ): void {
    const spec = COLORWAYS[colorway];
    this.colorDotEl.style.background = spec.shellHex;
    this.colorDotEl.style.borderColor = spec.trimHex;
    this.biomeEl.textContent = BIOME_LABELS[frame.biome];
    this.periodEl.textContent = periodLabel;
    this.shrineEl.textContent = `NFC ${progress.shrinesScanned}/${progress.shrinesTotal}`;

    // Battery segments
    const pct = Math.round(frame.sensors.batteryPct);
    this.batteryTextEl.textContent = `${pct}%`;
    for (let i = 0; i < 4; i++) {
      const seg = this.batterySegs[i];
      seg.className = 'battery-seg';
      if (frame.sensors.isCharging) {
        seg.classList.add('chg');
      } else if (pct >= (i + 1) * 20 - 10) {
        seg.classList.add(pct < 25 ? 'low' : 'on');
      }
    }

    // Active mode pills
    const pills: string[] = [];
    if (frame.skatesOn) pills.push(`<span class="mini-pill active-skate">SKATES &bull; ${(frame.speedMs * 3.6).toFixed(0)} km/h</span>`);
    if (frame.state === 'STUMBLE' || frame.state === 'RECOVERING') {
      pills.push(`<span class="mini-pill active-rec">IMU ${frame.state}</span>`);
    }
    if (frame.sensors.flashlightOn) pills.push(`<span class="mini-pill active-light">RGB LIGHT</span>`);
    if (frame.sensors.recActive) pills.push(`<span class="mini-pill active-rec">REC</span>`);
    if (frame.sensors.heldItemKind) pills.push(`<span class="mini-pill">BEAK: ${frame.sensors.heldItemKind.toUpperCase()}</span>`);
    if (progress.skateTrialActive) {
      pills.push(
        `<span class="mini-pill active-trial">GATE ${progress.skateGateIndex + 1}/${progress.skateGatesTotal} &bull; ${progress.skateTrialTimeSec.toFixed(1)}s</span>`
      );
    }
    this.badgesEl.innerHTML = pills.join('');

    // Real 8x8 ToF LiDAR heatmap coloring
    this.lidarCard.classList.toggle('dim', !frame.sensors.lidarActive);
    const grid = frame.sensors.lidarGrid;
    for (let i = 0; i < 64; i++) {
      const d = grid[i];
      const norm = Math.max(0, Math.min(1, 1 - d / 12.0));
      if (norm < 0.05) {
        this.lidarCells[i].style.backgroundColor = '#0c1f24';
      } else {
        // Cyan far -> amber mid -> warm coral close
        const hue = 188 - norm * 168;
        const light = 22 + norm * 48;
        this.lidarCells[i].style.backgroundColor = `hsl(${hue.toFixed(0)}, 88%, ${light.toFixed(0)}%)`;
      }
    }
    this.lidarMinEl.textContent = `MIN ${frame.sensors.lidarMinM.toFixed(1)}m`;
    this.lidarAvgEl.textContent = `AVG ${frame.sensors.lidarAvgM.toFixed(1)}m`;

    // Context prompt
    if (prompt) {
      this.promptEl.className = `context-prompt ${prompt.accent ?? ''}`;
      this.promptEl.innerHTML = `<kbd>${prompt.key}</kbd><span>${prompt.label}</span>`;
    } else {
      this.promptEl.className = 'context-prompt hidden';
    }
  }
}
