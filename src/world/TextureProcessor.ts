import * as THREE from 'three';

export interface MaterialTextures {
  map: THREE.Texture;
  bumpMap: THREE.Texture;
}

const texLoader = new THREE.TextureLoader();

function makeFallbackCanvas(color: string, size = 128): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, size, size);
  }
  return c;
}

/**
 * Generates a subtle procedural bump/roughness height texture derived from an image.
 */
function buildBumpFromImage(image: HTMLImageElement | HTMLCanvasElement): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (ctx) {
    ctx.drawImage(image, 0, 0, size, size);
    const data = ctx.getImageData(0, 0, size, size);
    const px = data.data;
    for (let i = 0; i < px.length; i += 4) {
      const lum = 0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2];
      // Boost gentle contrast for crisp PBR relief
      const boosted = Math.max(0, Math.min(255, (lum - 128) * 1.4 + 128));
      px[i] = boosted;
      px[i + 1] = boosted;
      px[i + 2] = boosted;
      px[i + 3] = 255;
    }
    ctx.putImageData(data, 0, 0);
  }
  const bump = new THREE.CanvasTexture(c);
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  return bump;
}

export function loadTiledTexture(
  url: string,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
  fallbackHex: string
): MaterialTextures {
  const fallback = new THREE.CanvasTexture(makeFallbackCanvas(fallbackHex));
  fallback.wrapS = THREE.RepeatWrapping;
  fallback.wrapT = THREE.RepeatWrapping;
  fallback.repeat.set(repeatX, repeatY);
  fallback.colorSpace = THREE.SRGBColorSpace;

  const bump = new THREE.CanvasTexture(makeFallbackCanvas('#808080'));
  bump.wrapS = THREE.RepeatWrapping;
  bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(repeatX, repeatY);

  const pair: MaterialTextures = { map: fallback, bumpMap: bump };

  texLoader.load(
    url,
    (loaded) => {
      loaded.wrapS = THREE.RepeatWrapping;
      loaded.wrapT = THREE.RepeatWrapping;
      loaded.repeat.set(repeatX, repeatY);
      loaded.colorSpace = THREE.SRGBColorSpace;
      loaded.anisotropy = anisotropy;
      loaded.needsUpdate = true;
      pair.map.image = loaded.image;
      pair.map.needsUpdate = true;
      pair.map.anisotropy = anisotropy;

      const derived = buildBumpFromImage(loaded.image as HTMLImageElement);
      pair.bumpMap.image = derived.image;
      pair.bumpMap.needsUpdate = true;
      pair.bumpMap.anisotropy = Math.min(4, anisotropy);
    },
    undefined,
    () => {
      // Keep clean fallback silently
    }
  );

  return pair;
}

export function loadArtTexture(url: string, anisotropy = 4): THREE.Texture {
  const tex = texLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function loadSkyTexture(url: string): THREE.Texture {
  const tex = texLoader.load(url);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  return tex;
}
