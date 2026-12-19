import { BiomeId, POLAROID_PROMPTS, PolaroidPhoto, WorldProgressSnapshot } from '../types';

const BADGE_DEFS: { biome: BiomeId; label: string; bgPos: string }[] = [
  { biome: 'pavilion', label: 'Pavilion', bgPos: '0% 0%' },
  { biome: 'meadow', label: 'Meadow', bgPos: '50% 0%' },
  { biome: 'skatepark', label: 'Skate Park', bgPos: '100% 0%' },
  { biome: 'pond', label: 'Koi Pond', bgPos: '0% 100%' },
  { biome: 'greenhouse', label: 'Greenhouse', bgPos: '50% 100%' },
  { biome: 'observatory', label: 'Wind-Chimes', bgPos: '100% 100%' },
];

export class PolaroidAlbum {
  public readonly el: HTMLElement;
  public visible = false;
  private readonly bodyEl: HTMLElement;

  constructor(root: HTMLElement) {
    this.el = document.createElement('div');
    this.el.className = 'modal-backdrop hidden';
    const card = document.createElement('div');
    card.className = 'album-card';
    card.onclick = (e) => e.stopPropagation();

    const header = document.createElement('div');
    header.className = 'album-header';
    header.innerHTML = `
      <div>
        <div class="album-title">Field Guide &amp; Polaroid Album</div>
        <div class="album-sub">Pollen Valley &middot; Press P for Duck-Eye Camera, Enter to snap</div>
      </div>
    `;
    const closeBtn = document.createElement('button');
    closeBtn.className = 'album-close';
    closeBtn.textContent = 'Close (J)';
    closeBtn.onclick = () => this.hide();
    header.appendChild(closeBtn);

    this.bodyEl = document.createElement('div');
    this.bodyEl.style.display = 'flex';
    this.bodyEl.style.flexDirection = 'column';
    this.bodyEl.style.gap = '18px';

    card.append(header, this.bodyEl);
    this.el.appendChild(card);
    this.el.onclick = () => this.hide();
    root.appendChild(this.el);
  }

  public toggle(photos: PolaroidPhoto[], progress: WorldProgressSnapshot): boolean {
    if (this.visible) {
      this.hide();
    } else {
      this.render(photos, progress);
      this.visible = true;
      this.el.classList.remove('hidden');
    }
    return this.visible;
  }

  public hide(): void {
    this.visible = false;
    this.el.classList.add('hidden');
  }

  public render(photos: PolaroidPhoto[], progress: WorldProgressSnapshot): void {
    const visited = new Set(progress.visitedBiomes);
    const badgesHtml = BADGE_DEFS.map((b) => {
      const unlocked = visited.has(b.biome);
      return `
        <div class="badge-item ${unlocked ? '' : 'locked'}">
          <div class="badge-sprite" style="background-position:${b.bgPos}"></div>
          <div class="badge-label">${b.label}</div>
        </div>
      `;
    }).join('');

    const bestStr = progress.bestSkateTimeSec !== null ? `${progress.bestSkateTimeSec.toFixed(1)}s` : '—';
    const statsHtml = `
      <div class="progress-strip">
        <div class="stat-box">
          <div class="stat-box-num">${progress.shrinesScanned}/${progress.shrinesTotal}</div>
          <div class="stat-box-label">NFC Shrines</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-num">${progress.plantersPlanted}/${progress.plantersTotal}</div>
          <div class="stat-box-label">Golden Sprouts</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-num">${progress.chimesRung}/${progress.chimesTotal}</div>
          <div class="stat-box-label">Wind-Chimes</div>
        </div>
        <div class="stat-box">
          <div class="stat-box-num">${progress.soccerGoals} / ${bestStr}</div>
          <div class="stat-box-label">Goals / Skate PB</div>
        </div>
      </div>
    `;

    const photosHtml =
      photos.length === 0
        ? `<div class="album-empty">No Polaroids snapped yet! Press <b>P</b> to enter MicroDuck's wide-angle Duck-Eye Camera, aim at a landmark or companion duck, and press <b>Enter</b> to print a Polaroid (${progress.polaroidPromptsDone}/${POLAROID_PROMPTS.length} prompts complete).</div>`
        : `<div class="polaroid-grid">${photos
            .map((p, i) => {
              const tilt = ((i % 5) - 2) * 1.1;
              return `
                <div class="polaroid-frame" style="--tilt:${tilt}deg">
                  <img src="${p.dataUrl}" alt="${p.title}" />
                  <div class="polaroid-caption">
                    <span>${p.title}</span>
                    <a class="polaroid-dl" download="${p.id}.jpg" href="${p.dataUrl}">SAVE</a>
                  </div>
                </div>
              `;
            })
            .join('')}</div>`;

    this.bodyEl.innerHTML = `
      <div class="badges-row">${badgesHtml}</div>
      ${statsHtml}
      ${photosHtml}
    `;
  }
}
