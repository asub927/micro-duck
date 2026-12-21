import { worldRadius, sites, type Frame } from './map'
import './ui.css'
import type { Course } from './Course'

const ring = `<svg viewBox="0 0 40 40" fill="none" aria-hidden="true"><path d="M14 6a15 15 0 1 0 19 7M24 5l4 5 6-1M18 14c6 3 8 9 2 14-5-3-7-9-2-14Z" stroke="currentColor" stroke-width="1.5"/></svg>`
const soloKeys = '<kbd>W A S D</kbd> Move <kbd>Space</kbd> Rise <kbd>Shift</kbd> Dive <kbd>E</kbd> Pulse <span>Drag to look · Scroll to zoom</span>'
const pairKeys = '<kbd>Arrows</kbd> Move <kbd>/</kbd> Rise <kbd>.</kbd> Dive <kbd>,</kbd> Pulse <kbd>R</kbd> Regroup'

export class UI {
  private readonly title: HTMLElement
  private readonly hud: HTMLElement
  private readonly journal: HTMLElement
  private readonly ending: HTMLElement
  private readonly launch: HTMLButtonElement
  private readonly journalToggle: HTMLButtonElement
  private readonly status: HTMLElement
  private readonly target: HTMLElement
  private readonly distance: HTMLElement
  private readonly elevation: HTMLElement
  private readonly arrow: HTMLElement
  private readonly prompt: HTMLElement
  private readonly secondKeys: HTMLElement
  private readonly entries: HTMLElement[]
  private readonly dots: HTMLElement[]
  private readonly chart: HTMLElement
  private readonly locator: HTMLElement
  private readonly chapter: HTMLElement
  private readonly courseHud: HTMLElement
  private started = false
  private completed = false

  constructor(root: HTMLElement, start: (coop: boolean, ultra: boolean, fresh: boolean) => void) {
    root.classList.add('pollen-ui')
    document.title = 'MicroDuck · The Last Pollinator'
    root.innerHTML = `
      <section class="pollen-title" aria-labelledby="pollen-name">
        <header class="pollen-brand">${ring}<span>MICRODUCK<span class="pollen-brand-sub">A FIELD EXPEDITION</span></span></header>
        <main class="pollen-intro">
          <h1 id="pollen-name">The Last <em>Pollinator</em></h1>
          <p>Fly between twelve gardens. Jump for pollen to wake each flower.</p>
          <div class="pollen-launch-row">
            <button class="pollen-launch" type="button">Begin expedition <span aria-hidden="true">→</span></button>
            <span class="pollen-enter"><kbd>Enter</kbd></span>
          </div>
          <div class="pollen-options">
            <label><input type="checkbox" name="coop"> Local co-op</label>
            <label><input type="checkbox" name="ultra"> Ultra detail</label>
            <label><input type="checkbox" name="fresh"> Start fresh</label>
          </div>
        </main>
        <footer class="pollen-footer"><div class="pollen-keys">${soloKeys}<div class="pollen-title-pair" hidden><b>P2</b> ${pairKeys}</div></div><a href="?classic">Play Pollen Valley Classic ↗</a></footer>
      </section>
      <section class="pollen-hud" aria-label="Expedition status" hidden>
        <div class="pollen-objective">
          <div class="pollen-direction"><span class="pollen-arrow" aria-hidden="true">↑</span></div>
          <div><div class="pollen-distance"></div><div class="pollen-target"></div><div class="pollen-elevation"></div></div>
        </div>
        <div class="pollen-tracker">
          <div class="pollen-chapter"></div><div class="pollen-count"></div>
          <div class="pollen-dots" aria-hidden="true">${sites.map(() => ring).join('')}</div>
          <button class="pollen-journal-toggle" type="button" aria-expanded="false" aria-controls="pollen-journal">Field journal <kbd>J</kbd></button>
        </div>
        <div class="pollen-prompt" aria-live="polite"></div>
        <aside class="pollen-journal" id="pollen-journal" hidden>
          <div class="pollen-journal-head"><h2>Field journal</h2><button class="pollen-close" type="button" aria-label="Close field journal">×</button></div>
          <div class="pollen-chart" aria-label="Map of the gardens">
            ${sites.map((s,i) => `<span title="${s.name}" style="left:${50+s.x/worldRadius*50}%;top:${50+s.z/worldRadius*50}%">${i+1}</span>`).join('')}
            <i title="You are here"></i>
          </div>
          <ol>${sites.map(site => `<li><h3>${site.name}</h3><p data-entry></p></li>`).join('')}</ol>
        </aside>
        <div class="pollen-field-keys pollen-keys">${soloKeys}<div class="pollen-second-keys" hidden><b>P2</b> ${pairKeys}</div></div>
      </section>
      <section class="course-hud" hidden>
        <div class="pollen-objective"><div><div class="pollen-distance"></div><div class="pollen-target"></div></div></div>
        <div class="pollen-prompt" aria-live="polite"></div>
        <div class="pollen-field-keys pollen-keys"><kbd>A D</kbd> Run <kbd>Space</kbd> Jump <span class="course-pair">P2 · ← → Run · / Jump</span><kbd>Esc</kbd> Leave course</div>
      </section>
      <section class="pollen-ending" aria-labelledby="pollen-end" hidden>
        <div>${ring}<h2 id="pollen-end">Back to the sun</h2><p>All twelve gardens bloom again.</p>
        <button class="pollen-launch pollen-continue" type="button">Keep exploring <span aria-hidden="true">↗</span></button></div>
      </section>`

    const select = <T extends HTMLElement>(selector: string) => root.querySelector<T>(selector)!
    this.courseHud = select('.course-hud')
    this.title = select('.pollen-title')
    this.hud = select('.pollen-hud')
    this.journal = select('.pollen-journal')
    this.ending = select('.pollen-ending')
    this.launch = select('.pollen-launch')
    this.journalToggle = select('.pollen-journal-toggle')
    this.chart = select('.pollen-chart')
    this.locator = select('.pollen-chart i')
    this.chapter = select('.pollen-chapter')
    this.status = select('.pollen-count')
    this.target = select('.pollen-target')
    this.distance = select('.pollen-distance')
    this.elevation = select('.pollen-elevation')
    this.arrow = select('.pollen-arrow')
    this.prompt = select('.pollen-prompt')
    this.secondKeys = select('.pollen-second-keys')
    this.entries = Array.from(root.querySelectorAll('[data-entry]'))
    this.dots = Array.from(root.querySelectorAll('.pollen-dots svg'))
    const coop = select<HTMLInputElement>('[name="coop"]')
    const pairPreview = select('.pollen-title-pair')
    coop.addEventListener('change', () => { pairPreview.hidden = !coop.checked })
    const fresh = select<HTMLInputElement>('[name="fresh"]')
    const ultra = select<HTMLInputElement>('[name="ultra"]')
    const closeJournal = select<HTMLButtonElement>('.pollen-close')
    const continueButton = select<HTMLButtonElement>('.pollen-continue')
    const dismissEnding = () => {
      this.ending.hidden = true
      continueButton.blur()
    }
    const begin = () => {
      if (this.started) return
      this.enter(coop.checked)
      start(coop.checked, ultra.checked, fresh.checked)
    }
    this.launch.addEventListener('click', begin)
    this.journalToggle.addEventListener('click', () => {
      this.toggleJournal()
      if (!this.journal.hidden) closeJournal.focus()
    })
    closeJournal.addEventListener('click', () => {
      this.toggleJournal()
      this.journalToggle.focus()
    })
    continueButton.addEventListener('click', dismissEnding)
    window.addEventListener('keydown', event => {
      if (!this.courseHud.hidden || event.repeat || event.altKey || event.ctrlKey || event.metaKey) return
      if (!this.started && event.key === 'Enter' && !root.contains(document.activeElement)) {
        event.preventDefault()
        begin()
      } else if (this.started && !this.ending.hidden && event.key === 'Escape') {
        dismissEnding()
      } else if (this.started && this.ending.hidden && (event.code === 'KeyJ' || (event.key === 'Escape' && !this.journal.hidden))) {
        event.preventDefault()
        this.toggleJournal()
      }
    })
  }

  enter(coop = false) {
    this.started = true
    this.title.hidden = true
    this.hud.hidden = false
    this.secondKeys.hidden = !coop
  }

  private toggleJournal() {
    this.journal.hidden = !this.journal.hidden
    this.journalToggle.setAttribute('aria-expanded', String(!this.journal.hidden))
  }

  showCourse(course: Course) {
    const hud = this.courseHud
    if (hud.hidden) {
      if (!this.journal.hidden) this.toggleJournal()
      this.hud.hidden = true
      hud.hidden = false
      hud.querySelector('.pollen-target')!.textContent = sites[course.index].name
      hud.querySelector<HTMLElement>('.course-pair')!.hidden = course.runners.length < 2
    }
    const status = hud.querySelector('.pollen-distance')!
    const label = `Course ${course.index+1} · Pollen ${course.pollen} / 3`
    if (status.textContent !== label) status.textContent = label
    const prompt = hud.querySelector<HTMLElement>('.pollen-prompt')!
    const next = course.pads.find(p => p.x > course.runners[0].x && p.x < course.runners[0].x+9)
    const hint = next?.beetle ? 'Land on the red shell to bounce.' : next?.kind === 'F' ? 'Orange ledges fold away. Keep moving!' :
      next?.kind === 'S' ? 'Pink petals spring you upward.' : course.pollen === 3 ? 'Reach the golden ring.' : ''
    const text = course.notice > 0 ? course.message : hint
    if (prompt.textContent !== text) prompt.textContent = text
    prompt.hidden = !text
  }

  leaveCourse() {
    this.courseHud.hidden = true
    this.hud.hidden = false
  }

  update(frame: Frame) {
    if (!this.started) return
    const chapter = frame.target < 4 ? 'I · The Valley' : frame.target < 8 ? 'II · The Tide Atlas' : 'III · The Sky Engine'
    if (this.chapter.textContent !== chapter) this.chapter.textContent = chapter
    if (!this.journal.hidden) {
      this.locator.style.left = (50 + frame.x / worldRadius * 50) + '%'
      this.locator.style.top = (50 + frame.z / worldRadius * 50) + '%'
      for (let i=0; i<sites.length; i++) {
        this.chart.children[i].classList.toggle('is-restored', frame.restored.has(i))
        this.chart.children[i].classList.toggle('is-target', i === frame.target)
      }
    }
    const returning = frame.restored.size === sites.length
    const site = sites[frame.target]
    const atGoal = frame.complete || !site
    this.target.textContent = atGoal ? 'Expedition complete' : site.name
    this.distance.textContent = atGoal ? 'Gardens restored' : `${returning ? 'Return' : 'Restore'} · ${Math.round(frame.distance)} m`
    const height = atGoal ? 0 : Math.round(frame.goalY - frame.y)
    this.elevation.hidden = !height
    this.elevation.textContent = height > 0 ? `↑ ${height} m higher` : `↓ ${-height} m below`
    this.arrow.style.transform = `rotate(${frame.bearing}rad)`
    this.status.textContent = `${frame.restored.size} / ${sites.length} restored`
    const pulse = frame.coop ? 'Pulse with E or ,' : 'Press E to pulse'
    const prompt = frame.message || (frame.action.startsWith('E ·') ? frame.action : frame.inRange && !atGoal ? pulse : frame.action)
    if (this.prompt.textContent !== prompt) this.prompt.textContent = prompt
    this.prompt.hidden = !prompt
    this.entries.forEach((entry, index) => {
      const restored = frame.restored.has(index)
      const copy = restored ? sites[index].lore : 'Signal active'
      if (entry.textContent !== copy) entry.textContent = copy
      this.dots[index].classList.toggle('is-restored', restored)
    })
    if (frame.complete && !this.completed) {
      this.completed = true
      this.ending.hidden = false
      this.ending.querySelector('button')?.focus()
    }
  }
}
