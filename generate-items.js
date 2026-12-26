const fs = require('fs');
const path = require('path');
const { createCanvas } = require('@napi-rs/canvas');
const { TIERS, ARMOR_SLOTS, TOOL_SLOTS, getItemById } = require('./catalog');

const OUT_DIR = path.join(__dirname, 'assets', 'items');
const SCALE = 4; // 16x16 pixel art -> 64x64 crisp nearest-neighbor PNG

// Authentic Minecraft-inspired material palettes
const ARMOR_PALETTES = {
  leather_wood: {
    O: '#2d190c', D: '#5a3419', B: '#8c552d', L: '#b37141', H: '#d1915c',
    A: '#c9a977', // leather stitching accent
  },
  copper: {
    O: '#2d150c', D: '#7c3c24', B: '#c26b42', L: '#e08d5f', H: '#f4ba92',
    A: '#5ea892', // subtle oxidized patina accent
  },
  iron: {
    O: '#212121', D: '#6d6d6d', B: '#a8a8a8', L: '#d6d6d6', H: '#f5f5f5',
    A: '#8b9298',
  },
  gold: {
    O: '#402c05', D: '#9e720a', B: '#dfb118', L: '#f7de48', H: '#fff8ad',
    A: '#c48d10',
  },
  diamond: {
    O: '#0f3036', D: '#1b8582', B: '#2ed4c5', L: '#75efe5', H: '#cffef9',
    A: '#1aa6a1',
  },
  netherite: {
    O: '#141013', D: '#2c252a', B: '#4a4047', L: '#685b64', H: '#8c7d88',
    A: '#3b2e36',
  },
};

const TOOL_PALETTES = {
  ...ARMOR_PALETTES,
  // Wood weapons/tools use classic Minecraft oak wood colors
  leather_wood: {
    O: '#2e200d', D: '#573c18', B: '#876531', L: '#ad894b', H: '#c9a768',
    A: '#6e5124',
  },
};

// Shared Minecraft stick/wood/book detail colors
const SHARED = {
  '.': null,
  s: '#2b1c0c', // stick outline
  w: '#5a3e1c', // stick dark wood
  W: '#896632', // stick mid wood
  t: '#ad884b', // stick light wood
  // Shield inner plank tones (classic MC oak face)
  u: '#4a3317',
  U: '#7a582b',
  v: '#9e7840',
  // Book colors (authentic MC book.png palette)
  k: '#2c180c', // cover outline
  d: '#593014', // cover dark
  b: '#874c23', // cover base
  l: '#aa6432', // cover light
  h: '#ca834e', // cover highlight
  p: '#b2a891', // page edge shadow
  P: '#e0d8be', // page mid cream
  q: '#f7f3e3', // page bright top
  r: '#7d1e1e', // red bookmark ribbon dark
  R: '#bd3333', // red bookmark ribbon bright
  y: '#e0b443', // gold clasp / binding
};

// Strictly 16x16 Minecraft silhouettes
const TEMPLATES = {
  helmet: [
    '................',
    '................',
    '.....OOOOOO.....',
    '...OOBLLLLBOO...',
    '..OBLHHHHHLBDO..',
    '..OBHLBBBBLBDO..',
    '..OBLBBBBBBBDO..',
    '..OBBDDOODDBDO..',
    '..OBDDO..ODDBO..',
    '..OBDO....ODBO..',
    '..OBDO....ODBO..',
    '..OBDO....ODBO..',
    '...OO......OO...',
    '................',
    '................',
    '................',
  ],

  chestplate: [
    '................',
    '.OOOO......OOOO.',
    'OBLLBO....OBLLBO',
    'OBHLBOOOOOOBLHBO',
    'OBBLBLLLLLLBBLBO',
    'OBBBHBBBBBBBBBDO',
    'ODDDHBBBBBBDDDDO',
    '.OOOBLLLLLLBBOO.',
    '....OBBBBBBBDO..',
    '....OBBBBBBBDO..',
    '....OBBBBBBBDO..',
    '....ODBBBBDBDO..',
    '....ODBBDDDDDO..',
    '....ODDDDDDDDO..',
    '.....OOOOOOOO...',
    '................',
  ],

  leggings: [
    '................',
    '...OOOOOOOOOO...',
    '..OBLHHHHHLLBO..',
    '..OBBBBBBBBBDO..',
    '..ODDDDDDDDDDO..',
    '..OBLBBOBBBLBO..',
    '..OBBBO..OBBDO..',
    '..OBBBO..OBBDO..',
    '..OBBDO..ODDBO..',
    '..OBBDO..ODDBO..',
    '..OBLDO..ODLBO..',
    '..OBBDO..ODBBO..',
    '..ODBDO..ODBDO..',
    '..ODDDO..ODDDO..',
    '...OOO....OOO...',
    '................',
  ],

  boots: [
    '................',
    '................',
    '................',
    '................',
    '................',
    '..OOOO....OOOO..',
    '..OBLBO..OBLBO..',
    '..OBBDO..OBBDO..',
    '..OBBDO..OBBDO..',
    '..OBBDO..OBBDO..',
    '.OBLBDO..OBLBDO.',
    'OBHLBDO..OBLBBDO',
    'ODDDDDO..ODDDDDO',
    '.OOOOO....OOOOO.',
    '................',
    '................',
  ],

  sword: [
    '.............OOO',
    '............OHHO',
    '...........OBHHO',
    '..........OBHLDO',
    '.........OBHLDO.',
    '........OBHLDO..',
    '..OO...OBHLDO...',
    '.OBLO.OBHLDO....',
    '..OBBOOBHDO.....',
    '...OOLBDDO......',
    '...sWBOOBO......',
    '..sWtWOBLOO.....',
    '.swWs.OBBLO.....',
    'OOBsO..OBBO.....',
    'OBDO....OO......',
    'OOO.............',
  ],

  axe: [
    '................',
    '.......OOOOOO...',
    '......OBLLLLOO..',
    '.....OBHHHHHBBO.',
    '....OBHBBBBBBBDO',
    '....OBHBBBBssBDO',
    '....OBHBBBsWtBDO',
    '.....OBBBsWtWO..',
    '......OOsWtWs...',
    '.......sWtWs....',
    '......sWtWs.....',
    '.....sWtWs......',
    '....sWtWs.......',
    '...swWws........',
    '..swws..........',
    '...ss...........',
  ],

  pickaxe: [
    '................',
    '......OOOOOO....',
    '....OOBLLLLBOO..',
    '...OBLHHHHHLBDO.',
    '...OODDBBBBLBDO.',
    '....OO.OOssBHDO.',
    '........sWtOBBDO',
    '.......sWtW.OBDO',
    '......sWtWs.OBDO',
    '.....sWtWs..OBDO',
    '....sWtWs...OBDO',
    '...sWtWs.....OO.',
    '..swWws.........',
    '.swWws..........',
    '.swws...........',
    '..ss............',
  ],

  shield: [
    '................',
    '..OOOOOOOOOOOO..',
    '..OBLLLLLLLLBO..',
    '..OBHvvvvvvBDO..',
    '..OBvUUUUUUvDO..',
    '..OBvUvvvvUvDO..',
    '..OBvUUUUUUvDO..',
    '..OBvUuuuuUvDO..',
    '..OBHBBBBBBBDO..',
    '..OBvUUUUUUvDO..',
    '..OBvUUuuUUvDO..',
    '..OOBUUUUUUBOO..',
    '...OBBvvvvBBO...',
    '....OBBBBBDO....',
    '.....ODDDDO.....',
    '......OOOO......',
  ],

  // Classic crisp Minecraft isometric leather-bound Book (angled cover, stepped cream pages, gold trim & red ribbon)
  book: [
    '................',
    '......kkkkkk....',
    '.....kllhhhbk...',
    '....klllhhbbbk..',
    '...klllhhbbbbbk.',
    '..klllhhbbbbbbdk',
    '.kdllhhbbbbbbddk',
    '.kbbhhbbbbyybbdk',
    '.kdbbRbbbbyybbdk',
    '..kdRRRbbbbddpqk',
    '..kddRRbbbddpPpk',
    '...kddRbbddpqPpk',
    '....kdbbddpPPpk.',
    '.....kdddqqPpk..',
    '......kkkpqpk...',
    '........kkkk....',
  ],
};

// Validate all templates strictly 16x16
for (const [name, rows] of Object.entries(TEMPLATES)) {
  if (rows.length !== 16) {
    throw new Error(`Template "${name}" has ${rows.length} rows instead of 16`);
  }
  rows.forEach((row, r) => {
    if (row.length !== 16) {
      throw new Error(`Template "${name}" row ${r} has length ${row.length} instead of 16: "${row}"`);
    }
  });
}

function renderSprite(templateName, palette) {
  const rows = TEMPLATES[templateName];
  const size = 16 * SCALE;
  const canvas = createCanvas(size, size);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  for (let y = 0; y < 16; y++) {
    const row = rows[y];
    for (let x = 0; x < 16; x++) {
      const ch = row[x];
      if (ch === '.') continue;
      const color = palette[ch] || SHARED[ch];
      if (!color) {
        throw new Error(`Unknown pixel code "${ch}" in template "${templateName}" at (${x}, ${y})`);
      }
      ctx.fillStyle = color;
      ctx.fillRect(x * SCALE, y * SCALE, SCALE, SCALE);
    }
  }

  return canvas;
}

function addCopperPatina(canvas) {
  // Subtle single-pixel oxidized patina rivets on copper shield? Optional — keep clean hammered copper!
  return canvas;
}

function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const generated = [];

  for (const tier of TIERS) {
    for (const armor of ARMOR_SLOTS) {
      const id = `${tier.id}_${armor.slot}`;
      const item = getItemById(id);
      if (!item) throw new Error(`Missing catalog item: ${id}`);
      const sprite = renderSprite(armor.slot, ARMOR_PALETTES[tier.id]);
      const outPath = path.join(OUT_DIR, `${id}.png`);
      fs.writeFileSync(outPath, sprite.toBuffer('image/png'));
      generated.push({ id, name: item.name, canvas: sprite });
    }
  }

  for (const tier of TIERS) {
    for (const tool of TOOL_SLOTS) {
      const id = `${tier.id}_${tool.slot}`;
      const item = getItemById(id);
      if (!item) throw new Error(`Missing catalog item: ${id}`);
      const sprite = renderSprite(tool.slot, TOOL_PALETTES[tier.id]);
      if (tier.id === 'copper') addCopperPatina(sprite);
      const outPath = path.join(OUT_DIR, `${id}.png`);
      fs.writeFileSync(outPath, sprite.toBuffer('image/png'));
      generated.push({ id, name: item.name, canvas: sprite });
    }
  }

  // Book
  const bookCanvas = renderSprite('book', {});
  fs.writeFileSync(path.join(OUT_DIR, 'book.png'), bookCanvas.toBuffer('image/png'));
  generated.push({ id: 'book', name: 'Book', canvas: bookCanvas });

  console.log(`Generated ${generated.length} Minecraft-style pixel-art sprites in ${OUT_DIR}`);

  // Also save a visual contact sheet to scratch dir for inspection
  const scratchDir =
    '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/bbee7fb1-15dd-4e99-8099-eb679afdd629/scratch';
  fs.mkdirSync(scratchDir, { recursive: true });

  const cols = 8; // 4 armor + 4 tools per row, 6 tier rows + 1 book row
  const cell = 84;
  const pad = 20;
  const rows = 7;
  const sheet = createCanvas(cols * cell + pad * 2, rows * cell + pad * 2 + 28);
  const sctx = sheet.getContext('2d');
  sctx.imageSmoothingEnabled = false;
  sctx.fillStyle = '#14131b';
  sctx.fillRect(0, 0, sheet.width, sheet.height);

  sctx.fillStyle = '#c9a25e';
  sctx.font = 'bold 14px sans-serif';
  sctx.fillText('Study Bot — Generated Minecraft Item Sprites (49 total)', pad, 20);

  const byId = new Map(generated.map((g) => [g.id, g]));
  TIERS.forEach((tier, r) => {
    const order = [
      `${tier.id}_helmet`,
      `${tier.id}_chestplate`,
      `${tier.id}_leggings`,
      `${tier.id}_boots`,
      `${tier.id}_sword`,
      `${tier.id}_axe`,
      `${tier.id}_pickaxe`,
      `${tier.id}_shield`,
    ];
    order.forEach((id, c) => {
      const x = pad + c * cell;
      const y = pad + 28 + r * cell;
      sctx.fillStyle = '#1e1c28';
      sctx.fillRect(x + 4, y + 4, cell - 8, cell - 8);
      sctx.strokeStyle = '#332f45';
      sctx.strokeRect(x + 4.5, y + 4.5, cell - 9, cell - 9);
      const entry = byId.get(id);
      if (entry) {
        sctx.drawImage(entry.canvas, x + 10, y + 10, cell - 20, cell - 20);
      }
    });
  });

  // Draw book in row 6
  const bx = pad;
  const by = pad + 28 + 6 * cell;
  sctx.fillStyle = '#1e1c28';
  sctx.fillRect(bx + 4, by + 4, cell - 8, cell - 8);
  sctx.strokeStyle = '#c9a25e';
  sctx.strokeRect(bx + 4.5, by + 4.5, cell - 9, cell - 9);
  sctx.drawImage(bookCanvas, bx + 10, by + 10, cell - 20, cell - 20);

  sctx.fillStyle = '#f2eee5';
  sctx.font = 'bold 13px sans-serif';
  sctx.fillText('book.png ($19,000)', bx + cell + 10, by + 46);

  fs.writeFileSync(path.join(scratchDir, 'items_contact_sheet.png'), sheet.toBuffer('image/png'));
  console.log('Saved contact sheet preview.');
}

main();
