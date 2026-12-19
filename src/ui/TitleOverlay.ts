import { ColorwayId, COLORWAYS } from '../types';

export interface TitleOverlayCallbacks {
  onStart: () => void;
  onSelectColorway: (id: ColorwayId) => void;
  onQuickSkate: () => void;
}

export class TitleOverlay {
  public readonly el: HTMLElement;
  private swatchBtns: Map<ColorwayId, HTMLButtonElement> = new Map();

  constructor(root: HTMLElement, initialColorway: ColorwayId, callbacks: TitleOverlayCallbacks) {
    this.el = document.createElement('div');
    this.el.className = 'title-overlay';

    const bg = document.createElement('div');
    bg.className = 'title-hero-bg';
    const scrim = document.createElement('div');
    scrim.className = 'title-hero-scrim';
    this.el.append(bg, scrim);

    const topRow = document.createElement('div');
    topRow.className = 'title-top-row';
    topRow.innerHTML = `
      <div class="brand-pill">
        <span class="brand-pill-dot"></span>
        POLLEN ROBOTICS &middot; 15-DoF INTERACTIVE DEMO
      </div>
      <div class="brand-pill">THREE.JS + NANO BANANA</div>
    `;

    const center = document.createElement('div');
    center.className = 'title-center-block';
    center.innerHTML = `
      <div class="title-kicker">25 CM BIPEDAL EXPLORER</div>
      <h1 class="title-main">
        MicroDuck
        <span>Pollen Valley</span>
      </h1>
      <p class="title-sub">
        Explore a sunlit botanical robotics sanctuary with all 15 articulated joints,
        snap-on yellow roller skates, 8&times;8 ToF LiDAR scanning, dual-IMU fall recovery,
        an expressive beak gripper, and a live Duck-Eye Polaroid camera.
      </p>
    `;

    const actions = document.createElement('div');
    actions.className = 'title-actions';

    const playBtn = document.createElement('button');
    playBtn.className = 'btn-primary';
    playBtn.id = 'btn-explore';
    playBtn.innerHTML = `Explore Pollen Valley &rarr;`;
    playBtn.onclick = () => callbacks.onStart();

    const skateBtn = document.createElement('button');
    skateBtn.className = 'btn-ghost';
    skateBtn.id = 'btn-start-skate';
    skateBtn.textContent = 'Start on Roller Skates';
    skateBtn.onclick = () => callbacks.onQuickSkate();

    actions.append(playBtn, skateBtn);
    center.appendChild(actions);

    const swatchStrip = document.createElement('div');
    swatchStrip.className = 'colorway-strip';
    const label = document.createElement('span');
    label.className = 'colorway-strip-label';
    label.textContent = 'Colorway';
    swatchStrip.appendChild(label);

    (['cream', 'graphite', 'lavender', 'sky'] as ColorwayId[]).forEach((cid) => {
      const spec = COLORWAYS[cid];
      const b = document.createElement('button');
      b.className = 'swatch-btn' + (cid === initialColorway ? ' active' : '');
      b.innerHTML = `<span class="swatch-dot" style="background:${spec.shellHex};border-color:${spec.trimHex}"></span>${spec.label}`;
      b.onclick = () => {
        this.setActiveColorway(cid);
        callbacks.onSelectColorway(cid);
      };
      swatchStrip.appendChild(b);
      this.swatchBtns.set(cid, b);
    });
    center.appendChild(swatchStrip);

    const bottom = document.createElement('div');
    bottom.className = 'title-bottom-row';
    bottom.innerHTML = `
      <div class="title-hint-bar">
        <span><b>WASD</b> Waddle</span>
        <span><b>R</b> Roller Skates</span>
        <span><b>Q</b> LiDAR 8&times;8</span>
        <span><b>P</b> Duck-Eye Camera</span>
        <span><b>E</b> Beak Grab</span>
        <span><b>F</b> Kick</span>
        <span><b>V</b> Quack</span>
        <span><b>T</b> 15-DoF Telemetry</span>
      </div>
    `;

    this.el.append(topRow, center, bottom);
    root.appendChild(this.el);
  }

  public setActiveColorway(id: ColorwayId): void {
    this.swatchBtns.forEach((btn, key) => {
      btn.classList.toggle('active', key === id);
    });
  }

  public hide(): void {
    this.el.classList.add('hidden');
  }

  public show(): void {
    this.el.classList.remove('hidden');
  }
}
