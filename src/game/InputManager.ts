export interface InputFrame {
  moveX: number;
  moveZ: number;
  sprint: boolean;
  crouch: boolean;
  sit: boolean;
  jumpPressed: boolean;
  kickPressed: boolean;
  grabPressed: boolean;
  skateTogglePressed: boolean;
  lidarPressed: boolean;
  cameraTogglePressed: boolean;
  shutterPressed: boolean;
  quackPressed: boolean;
  flashlightTogglePressed: boolean;
  telemetryTogglePressed: boolean;
  albumTogglePressed: boolean;
  timeScrub: number; // -1, 0, +1
  colorwaySelect: number | null; // 0..3
  orbitDx: number;
  orbitDy: number;
  wheelDelta: number;
  gamepadActive: boolean;
}

export class InputManager {
  private readonly held = new Set<string>();
  private readonly justPressed = new Set<string>();
  private dragging = false;
  private lastMouseX = 0;
  private lastMouseY = 0;
  private orbitDx = 0;
  private orbitDy = 0;
  private wheelDelta = 0;
  private prevPadButtons: boolean[] = [];

  constructor(canvas: HTMLCanvasElement) {
    window.addEventListener('keydown', (e) => {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
        e.preventDefault();
      }
      if (!this.held.has(e.code)) {
        this.justPressed.add(e.code);
      }
      this.held.add(e.code);
    });

    window.addEventListener('keyup', (e) => {
      this.held.delete(e.code);
    });

    window.addEventListener('blur', () => {
      this.held.clear();
      this.dragging = false;
    });

    canvas.addEventListener('pointerdown', (e) => {
      this.dragging = true;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.dragging) return;
      this.orbitDx += e.clientX - this.lastMouseX;
      this.orbitDy += e.clientY - this.lastMouseY;
      this.lastMouseX = e.clientX;
      this.lastMouseY = e.clientY;
    });

    window.addEventListener('pointerup', () => {
      this.dragging = false;
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        this.wheelDelta += e.deltaY;
      },
      { passive: true }
    );
  }

  public sample(): InputFrame {
    let moveX = 0;
    let moveZ = 0;
    if (this.held.has('KeyD')) moveX += 1;
    if (this.held.has('KeyA')) moveX -= 1;
    if (this.held.has('KeyW')) moveZ += 1;
    if (this.held.has('KeyS')) moveZ -= 1;

    // Arrow keys smoothly orbit camera (convenient on trackpads!)
    let orbitDx = this.orbitDx;
    let orbitDy = this.orbitDy;
    if (this.held.has('ArrowLeft')) orbitDx -= 12;
    if (this.held.has('ArrowRight')) orbitDx += 12;
    if (this.held.has('ArrowUp')) orbitDy -= 8;
    if (this.held.has('ArrowDown')) orbitDy += 8;

    let sprint = this.held.has('ShiftLeft') || this.held.has('ShiftRight');
    let crouch = this.held.has('KeyC');
    let sit = this.held.has('KeyX');

    let jumpPressed = this.consume('Space');
    let kickPressed = this.consume('KeyF');
    let grabPressed = this.consume('KeyE');
    let skateTogglePressed = this.consume('KeyR');
    let lidarPressed = this.consume('KeyQ');
    let cameraTogglePressed = this.consume('KeyP');
    let shutterPressed = this.consume('Enter');
    let quackPressed = this.consume('KeyV');
    let flashlightTogglePressed = this.consume('KeyL');
    let telemetryTogglePressed = this.consume('KeyT');
    let albumTogglePressed = this.consume('KeyJ') || this.consume('Tab');

    let colorwaySelect: number | null = null;
    if (this.consume('Digit1')) colorwaySelect = 0;
    if (this.consume('Digit2')) colorwaySelect = 1;
    if (this.consume('Digit3')) colorwaySelect = 2;
    if (this.consume('Digit4')) colorwaySelect = 3;

    let timeScrub = 0;
    if (this.held.has('BracketLeft')) timeScrub -= 1;
    if (this.held.has('BracketRight')) timeScrub += 1;

    // HTML5 Gamepad API support (MicroDuck ships with a game controller out of the box!)
    let gamepadActive = false;
    const pads = navigator.getGamepads ? navigator.getGamepads() : [];
    const pad = pads.find((p) => p !== null);
    if (pad) {
      gamepadActive = true;
      const dead = (v: number) => (Math.abs(v) < 0.16 ? 0 : v);
      const lx = dead(pad.axes[0] ?? 0);
      const ly = dead(pad.axes[1] ?? 0);
      if (Math.hypot(lx, ly) > 0.01) {
        moveX = lx;
        moveZ = -ly;
      }
      orbitDx += dead(pad.axes[2] ?? 0) * 18;
      orbitDy += dead(pad.axes[3] ?? 0) * 12;

      const pressed = (idx: number) => {
        const cur = !!pad.buttons[idx]?.pressed;
        const prev = !!this.prevPadButtons[idx];
        return cur && !prev;
      };
      if (pressed(0)) jumpPressed = true;         // A
      if (pad.buttons[1]?.pressed) crouch = true; // B
      if (pressed(2)) grabPressed = true;         // X
      if (pressed(3)) skateTogglePressed = true;  // Y
      if (pressed(4)) lidarPressed = true;        // LB
      if (pressed(5)) kickPressed = true;         // RB
      if (pad.buttons[7]?.pressed) sprint = true; // RT
      if (pressed(12)) quackPressed = true;       // D-pad Up
      if (pressed(13)) cameraTogglePressed = true;// D-pad Down
      if (pressed(14)) telemetryTogglePressed = true; // D-pad Left
      if (pressed(15)) albumTogglePressed = true; // D-pad Right
      this.prevPadButtons = pad.buttons.map((b) => b.pressed);
    }

    const wheelDelta = this.wheelDelta;
    this.orbitDx = 0;
    this.orbitDy = 0;
    this.wheelDelta = 0;

    return {
      moveX,
      moveZ,
      sprint,
      crouch,
      sit,
      jumpPressed,
      kickPressed,
      grabPressed,
      skateTogglePressed,
      lidarPressed,
      cameraTogglePressed,
      shutterPressed,
      quackPressed,
      flashlightTogglePressed,
      telemetryTogglePressed,
      albumTogglePressed,
      timeScrub,
      colorwaySelect,
      orbitDx,
      orbitDy,
      wheelDelta,
      gamepadActive,
    };
  }

  private consume(code: string): boolean {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }
}
