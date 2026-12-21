// Each phrase ends in a pollen checkpoint. U/D change elevation, M lifts,
// B carries a beetle, S springs upward, F folds away, and N is a narrow ledge.
const routes = [
  'U-D -U-D U-BD',
  'U-MD MU-D -MBM',
  'DMBU DMMU UBDM',
  'UFD- F-BF DUFF',
  'US-DM UMBD- FS-DM',
  'DMMUB MBMDU MFMBM',
  'BN-UBD NFUBD BMBNF',
  'UNMDN NS-NF BNFNM',
  'DSMDNF MNDUBM FSNDNM',
  'DBMFNU BNFBMD NMBFUN',
  'UFNFSB FMBNFD SFFNMB',
  'UNBMFSD MFBNFNU SBNMFNB',
]

export type Pad = {
  kind: string
  x: number
  base: number
  y: number
  width: number
  beetle: boolean
  bugX: number
  fold: number
}

function layout(index: number) {
  const pads: Pad[] = []
  let x = 0, y = 0
  for (const kind of ('A' + routes[index].replaceAll(' ', 'P') + 'PG')) {
    const prev = pads[pads.length - 1]
    const width = 'APG'.includes(kind) ? 6 : kind === 'N' ? 2.5 : kind === 'B' ? 5 : 4
    if (prev) {
      x += (prev.width + width) / 2 + (prev.kind === 'S' ? 4.5 : 2 + index * .12)
      y += prev.kind === 'S' ? 3.4 : kind === 'U' ? 1.35 : kind === 'D' ? -1.35 : 0
    }
    pads.push({ kind, x, y, base: y, width, beetle: kind === 'B', bugX: x, fold: 0 })
  }
  return pads
}

function runner() {
  return { x: 0, y: 0, vx: 0, vy: 0, pad: 0, grace: .1, buffer: 0, held: false }
}

export class Course {
  readonly pads: Pad[]
  readonly runners = [runner()]
  time = 0
  checkpoint = 0
  pollen = 0
  won = false
  message = 'Jump across the gaps and gather three pollen pods.'
  notice = 4

  constructor(readonly index: number, coop: boolean, private sound: (hz: number) => void) {
    this.pads = layout(index)
    if (coop) this.runners.push({ ...runner(), x: -1.4 })
  }

  private announce(text: string, hz: number) {
    this.message = text
    this.notice = 1.6
    this.sound(hz)
  }

  private regroup(r: ReturnType<typeof runner>) {
    const pad = this.pads[this.checkpoint]
    Object.assign(r, runner(), { pad: this.checkpoint, x: pad.x, y: pad.y, held: r.held })
  }

  update(dt: number, keys: ReadonlySet<string>) {
    // Substep so a low frame rate cannot tunnel through a shell or ledge.
    const steps = Math.ceil(dt * 100)
    for (let i = 0; i < steps && !this.won; i++) this.step(dt / steps, keys)
  }

  private step(dt: number, keys: ReadonlySet<string>) {
    this.time += dt
    this.notice -= dt
    for (const pad of this.pads) {
      if (pad.kind === 'M') pad.y = pad.base + Math.sin(this.time * 2 + pad.x) * 1.15
      if (pad.beetle) pad.bugX = pad.x + Math.sin(this.time * 2.6 + pad.x) * 1.55
      if (pad.fold > 0) pad.fold = Math.max(0, pad.fold - dt)
    }
    this.runners.forEach((r, i) => {
      const right = keys.has(i ? 'ArrowRight' : 'KeyD')
      const left = keys.has(i ? 'ArrowLeft' : 'KeyA')
      const jump = keys.has(i ? 'Slash' : 'Space')
      if (jump && !r.held) r.buffer = .14
      r.held = jump
      r.vx += ((Number(right) - Number(left)) * (6.7+this.index*.13) - r.vx) * (1 - Math.exp(-dt * 19))
      r.x = Math.max(-2.8, r.x + r.vx * dt)
      const under = this.pads[r.pad]
      if (under && Math.abs(r.x - under.x) <= under.width / 2 + .16 && !hidden(under)) {
        r.y = under.y
        r.grace = .1
      } else r.pad = -1
      if (r.buffer > 0 && r.grace > 0) {
        r.vy = 13
        r.pad = -1
        r.buffer = r.grace = 0
        this.sound(440)
      }
      r.buffer -= dt
      r.grace -= dt
      const oldY = r.y
      if (r.pad < 0) {
        r.vy -= dt * 26
        r.y += r.vy * dt
      }
      for (const [j, pad] of this.pads.entries()) {
        if (Math.abs(r.x - pad.x) > pad.width / 2 + .16 || hidden(pad)) continue
        if (pad.beetle && Math.abs(r.x - pad.bugX) < .84 && r.y < pad.y + 1 && r.y >= pad.y - .4) {
          if (r.vy < 0 && oldY >= pad.y + .67) {
            pad.beetle = false
            r.vy = 9
            this.announce('Shell stomp!', 880)
          } else {
            this.regroup(r)
            this.announce('Jump on the red shell or clear it.', 165)
          }
          return
        }
        if (r.pad >= 0 || r.vy > 0 || oldY < pad.y - .03 || r.y > pad.y) continue
        r.y = pad.y
        r.vy = 0
        r.pad = j
        if (pad.kind === 'S') {
          r.vy = 18
          r.pad = -1
          this.sound(740)
        }
        if (pad.kind === 'F') pad.fold = 3
        if (pad.kind === 'P' && j > this.checkpoint) {
          this.checkpoint = j
          this.pollen++
          this.announce('Pollen gathered · Checkpoint reached', 988)
        }
        break
      }
      const nearest = this.pads.reduce((a,b) => Math.abs(a.x-r.x) < Math.abs(b.x-r.x) ? a : b)
      if (r.y < nearest.base - 6 || r.x < this.pads[this.checkpoint].x - 9) {
        this.regroup(r)
        this.announce('Try again from here', 196)
      }
      if (r.pad === this.pads.length - 1 && this.pollen === 3) this.won = true
    })
    if (this.runners.length === 2) {
      const [a,b] = this.runners
      if (Math.abs(a.x-b.x) > 14) {
        const [behind, ahead] = a.x < b.x ? [a,b] : [b,a]
        Object.assign(behind, ahead, { held: behind.held })
      }
    }
  }
}

export const hidden = (pad: Pad) => pad.fold > 0 && pad.fold < 1.85
