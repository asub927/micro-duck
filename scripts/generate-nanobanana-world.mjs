#!/usr/bin/env node
/**
 * Official Nano Banana 3 (`gemini-nano-banana-3`) photorealistic open-world
 * asset pipeline for MicroDuck: Pollen Valley.
 *
 * Generates:
 *   - 7× 2K seamless photographic PBR ground/bark/stone/wood textures
 *   - 3× 2K transparent RGBA botanical foliage cutouts (leaf cluster, fern frond, 3-leaf clover)
 *
 * Usage:
 *   export GEMINI_API_KEY="your-paid-tier-key"  # or save in .env.local
 *   npm run generate:world
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const TEX_DIR = resolve(ROOT, 'public/assets/textures');

// Support .env.local / .env alongside exported GEMINI_API_KEY
if (!process.env.GEMINI_API_KEY) {
  for (const name of ['.env.local', '.env']) {
    const file = resolve(ROOT, name);
    if (!existsSync(file)) continue;
    for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
      const line = rawLine.trim();
      if (!line || line.startsWith('#')) continue;
      const eq = line.indexOf('=');
      if (eq === -1) continue;
      const key = line.slice(0, eq).trim();
      let val = line.slice(eq + 1).trim();
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }
      if (key && !process.env[key]) process.env[key] = val;
    }
    if (process.env.GEMINI_API_KEY) break;
  }
}

if (!process.env.GEMINI_API_KEY) {
  console.error('\n[Nano Banana 3] Missing GEMINI_API_KEY environment variable.');
  console.error('Export a paid-tier Gemini API key first:\n');
  console.error('  export GEMINI_API_KEY="AIza..."');
  console.error('  npm run generate:world\n');
  process.exit(1);
}

mkdirSync(TEX_DIR, { recursive: true });

// Opt in to v1beta for background="transparent" and mime_type="image/png"
const ai = new GoogleGenAI({
  httpOptions: { apiVersion: 'v1beta', timeout: 300_000 },
});

const PBR_TEXTURES = [
  {
    file: 'tex_meadow_grass.png',
    prompt:
      'Seamless tileable top-down macro photograph of a lush sunlit botanical meadow lawn with fine grass blades, scattered natural three-leaf clovers, tiny damp soil gaps, and realistic botanical variation. Perfectly flat overhead orthographic capture, even overcast-diffuse daylight, zero directional cast shadows, zero borders, zero text.',
  },
  {
    file: 'tex_limestone_cobble.png',
    prompt:
      'Seamless tileable top-down photograph of weathered cream and warm ochre limestone garden flagstones with plush dark-green moss growing naturally between stone crevices. Perfectly flat overhead orthographic lighting, even diffuse daylight, photorealistic mineral grain, zero shadows, zero text.',
  },
  {
    file: 'tex_cedar_planks.png',
    prompt:
      'Seamless tileable top-down photograph of weathered outdoor cedar boardwalk timber planks running horizontally with realistic woodgrain, faint lichen flecks, tiny dark fastener heads, and tight plank seams. Flat diffuse daylight, photorealistic PBR albedo texture, zero borders, zero text.',
  },
  {
    file: 'tex_coastal_sand.png',
    prompt:
      'Seamless tileable top-down photograph of damp golden cove sand with soft natural water ripples and sparse tiny smooth river pebbles. Even diffuse daylight, crisp realistic mineral grain, zero shadows, zero text.',
  },
  {
    file: 'tex_conservatory_stone.png',
    prompt:
      'Seamless tileable top-down photograph of aged terracotta and pale plaster botanical greenhouse stonework with subtle lime patina and moss flecks in mortar joints. Even diffuse daylight, zero shadows, zero text.',
  },
  {
    file: 'tex_bark_realistic.png',
    prompt:
      'Seamless tileable flat photograph of mature cedar and oak tree bark with deep vertical furrows, weathered reddish-brown grain, and realistic patches of sage green lichen and velvet moss. Even diffuse lighting, zero text.',
  },
  {
    file: 'tex_rock_mossy.png',
    prompt:
      'Seamless tileable flat photograph of weathered river granite and limestone boulder surface with natural mineral speckles, micro-cracks, and lush dark green moss patches. Even diffuse daylight, zero shadows, zero text.',
  },
];

const ALPHA_CUTOUTS = [
  {
    file: 'tex_leaf_cluster.png',
    prompt:
      'Isolated photographic botanical branch cluster of lush sunlit serrated green garden tree leaves radiating from slender dark woody twigs. Crisp natural edges, translucent sunlit leaf veins, subtle warm-to-deep green variation, centered with generous transparent margin around all sides, no drop shadow, no background.',
  },
  {
    file: 'tex_fern_frond.png',
    prompt:
      'Isolated photographic botanical woodland fern frond pointing upward with delicate symmetrical green leaflets and slender central stem. Crisp natural edges, realistic botanical leaf veins and subtle dew sheen, centered with generous transparent margin, no background, no shadow.',
  },
  {
    file: 'tex_clover_card.png',
    prompt:
      'Isolated top-down macro photograph of a small cluster of realistic green three-leaf white clover leaves showing subtle pale chevron leaf markings. Crisp natural edges, centered with transparent margin, no soil background, no drop shadow.',
  },
];

const MODELS = [
  'gemini-nano-banana-3',
  'gemini-nano-banana-2.1',
  'gemini-3.1-flash-lite-image',
];
let activeModelIndex = 0;

function isQuotaError(err) {
  const status = err?.status ?? err?.statusCode ?? err?.cause?.statusCode;
  const msg = String(err?.message ?? '');
  return status === 429 || msg.includes('429') || msg.includes('Rate limit') || msg.includes('limit: 0');
}

async function generateImage(outPath, prompt, { transparent = false, aspectRatio = '1:1', mimeType = 'image/png', imageSize = '2K' } = {}) {
  while (activeModelIndex < MODELS.length) {
    const model = MODELS[activeModelIndex];
    const isNB3 = model === 'gemini-nano-banana-3';
    if (transparent && !isNB3) {
      console.log(`↷ Skipping transparent cutout ${outPath} on ${model} (keeping existing RGBA cutout)`);
      return false;
    }
    console.log(`→ Generating ${outPath} via ${model}...`);
    try {
      const responseFormat = isNB3
        ? {
            type: 'image',
            aspect_ratio: aspectRatio,
            image_size: imageSize,
            mime_type: mimeType,
            ...(transparent ? { background: 'transparent' } : {}),
          }
        : {
            type: 'image',
            aspect_ratio: aspectRatio,
            image_size: '1K',
          };
      const params = {
        model,
        input: prompt,
        response_modalities: ['image'],
        response_format: responseFormat,
        ...(isNB3 ? { generation_config: { thinking_level: 'medium' } } : {}),
      };
      const resp = await ai.interactions.create(params);
      const data = resp.output_image?.data;
      if (!data) {
        throw new Error(`No image returned for ${outPath}`);
      }
      writeFileSync(outPath, Buffer.from(data, 'base64'));
      console.log(`✓ Saved ${outPath} (${model})`);
      return true;
    } catch (err) {
      if (isQuotaError(err) && activeModelIndex < MODELS.length - 1) {
        console.warn(`⚠ ${model} returned HTTP 429 (quota/tier limit) — falling back to ${MODELS[activeModelIndex + 1]}...`);
        activeModelIndex++;
        continue;
      }
      if (isQuotaError(err)) {
        console.error('\n[Nano Banana] All image models returned HTTP 429 (0 quota on Free Tier).');
        console.error('Upgrade billing at https://aistudio.google.com/rate-limit to enable Paid-tier Nano Banana 3.');
        process.exit(2);
      }
      throw err;
    }
  }
  return false;
}

async function main() {
  for (const item of PBR_TEXTURES) {
    await generateImage(resolve(TEX_DIR, item.file), item.prompt, {
      aspectRatio: '1:1',
      mimeType: 'image/png',
      imageSize: '2K',
    });
  }
  for (const item of ALPHA_CUTOUTS) {
    await generateImage(resolve(TEX_DIR, item.file), item.prompt, {
      transparent: true,
      aspectRatio: '1:1',
      mimeType: 'image/png',
      imageSize: '2K',
    });
  }
  console.log('\n🎉 All Nano Banana 3 photorealistic world assets generated!');
}

main().catch((err) => {
  console.error('\n[Nano Banana 3] Generation failed:', err);
  process.exit(1);
});
