import { Scene } from 'three'
import { vi } from 'vitest'
import { World } from '../pollen/World'

// World only uses the canvas to paint a radial shadow. Keep the actual geometry.
export function gardenSolids() {
  const stub = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    createRadialGradient: () => ({ addColorStop() {} }), fillRect() {},
  } as unknown as CanvasRenderingContext2D)
  try {
    return new World(new Scene()).solids
  } finally {
    stub.mockRestore()
  }
}
