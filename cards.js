const fs = require('fs');
const path = require('path');
const { createCanvas, loadImage, GlobalFonts } = require('@napi-rs/canvas');

const ASSETS_DIR = path.join(__dirname, 'assets');
const FONTS_DIR = path.join(ASSETS_DIR, 'fonts');
const ITEMS_DIR = path.join(ASSETS_DIR, 'items');
const FLAGS_DIR = path.join(ASSETS_DIR, 'flags');

// Subtle dark obsidian / Minecraft book & enchantment-table palette
const PALETTE = {
  bg: '#111016',
  card: '#17161f',
  slot: '#1d1b27',
  slotEmpty: '#14131b',
  border: '#2d2a3d',
  borderStrong: '#3d3952',
  gold: '#c9a25e',
  goldDim: '#6f5a34',
  teal: '#55b8a8',
  emerald: '#7bc48a',
  silver: '#bfc5cc',
  bronze: '#c48a5c',
  text: '#f2eee5',
  textMuted: '#9e98ab',
  textDim: '#5c566d',
  glyph: 'rgba(201, 162, 94, 0.08)',
  barTrack: '#252233',
};

const TIER_COLORS = {
  leather_wood: '#a36e44',
  copper: '#c97b52',
  iron: '#c7ccd1',
  gold: '#e0b956',
  diamond: '#5fd4cc',
  netherite: '#9b8ea0',
  special: '#b98cff',
  flag: '#7bc48a',
};

const SLOT_PLACEHOLDERS = {
  helmet: 'HLM',
  chestplate: 'CHP',
  leggings: 'LEG',
  boots: 'BTS',
  sword: 'SWD',
  axe: 'AXE',
  pickaxe: 'PCK',
  shield: 'SHD',
  book: 'BK',
  flag: 'FLG',
};

const PROFILE_SLOTS_LEFT = [
  { slot: 'helmet', label: 'HELMET' },
  { slot: 'chestplate', label: 'CHESTPLATE' },
  { slot: 'leggings', label: 'LEGGINGS' },
  { slot: 'boots', label: 'BOOTS' },
  { slot: 'book', label: 'BOOK' },
];

const PROFILE_SLOTS_RIGHT = [
  { slot: 'sword', label: 'SWORD' },
  { slot: 'axe', label: 'AXE' },
  { slot: 'pickaxe', label: 'PICKAXE' },
  { slot: 'shield', label: 'SHIELD' },
  { slot: 'flag', label: 'COUNTRY FLAG' },
];

// ── Font Registration ────────────────────────────────────────────────────────

const FONTS = {
  bold: 'sans-serif',
  medium: 'sans-serif',
  regular: 'sans-serif',
  thin: 'sans-serif',
};

function registerLocalFonts() {
  const loaded = [];
  if (!fs.existsSync(FONTS_DIR)) {
    console.log('[Cards] ./assets/fonts/ not found — using system sans-serif fallback.');
    return loaded;
  }

  let files = [];
  try {
    files = fs
      .readdirSync(FONTS_DIR)
      .filter((f) => /\.(ttf|otf|woff2?)$/i.test(f));
  } catch (error) {
    console.warn('[Cards] Could not read ./assets/fonts/:', error.message);
    return loaded;
  }

  const slots = [
    { key: 'bold', alias: 'StudyMontserratBold', match: /montserrat.*(bold|700|800)|^bold\./i },
    { key: 'medium', alias: 'StudyMontserratMedium', match: /montserrat.*(medium|500|600)|^medium\./i },
    { key: 'regular', alias: 'StudyMontserratRegular', match: /montserrat.*(regular|normal|400)|^regular\./i },
    { key: 'thin', alias: 'StudyMontserratThin', match: /montserrat.*(thin|light|100|200|300)|^thin\./i },
  ];

  for (const slot of slots) {
    const file = files.find((f) => slot.match.test(f));
    if (!file) continue;
    const fullPath = path.join(FONTS_DIR, file);
    try {
      GlobalFonts.registerFromPath(fullPath, slot.alias);
      FONTS[slot.key] = `"${slot.alias}", sans-serif`;
      loaded.push(`${slot.key}: ${file}`);
    } catch (error) {
      console.warn(`[Cards] Failed to load font ${file}:`, error.message);
    }
  }

  // Cascade fallbacks if only a subset of Montserrat weights were supplied
  if (FONTS.medium === 'sans-serif' && FONTS.regular !== 'sans-serif') FONTS.medium = FONTS.regular;
  if (FONTS.regular === 'sans-serif' && FONTS.medium !== 'sans-serif') FONTS.regular = FONTS.medium;
  if (FONTS.thin === 'sans-serif' && FONTS.regular !== 'sans-serif') FONTS.thin = FONTS.regular;
  if (FONTS.bold === 'sans-serif' && FONTS.medium !== 'sans-serif') FONTS.bold = FONTS.medium;

  if (loaded.length > 0) {
    console.log(`[Cards] Loaded Montserrat font(s): ${loaded.join(', ')}`);
  } else {
    console.log('[Cards] No Montserrat fonts in ./assets/fonts/ — using system sans-serif fallback.');
  }
  return loaded;
}

registerLocalFonts();

function fontStr(weightKey, sizePx, cssWeight = '') {
  const family = FONTS[weightKey] || 'sans-serif';
  if (family === 'sans-serif') {
    const map = { bold: '700', medium: '500', regular: '400', thin: '300' };
    return `${cssWeight || map[weightKey] || '400'} ${sizePx}px sans-serif`;
  }
  return `${sizePx}px ${family}`;
}

// ── Image Loading Helpers ────────────────────────────────────────────────────

const localImageCache = new Map();

async function loadLocalPng(filePath) {
  try {
    if (!fs.existsSync(filePath)) {
      localImageCache.delete(filePath);
      return null;
    }
    const stat = fs.statSync(filePath);
    const cached = localImageCache.get(filePath);
    if (cached && cached.mtimeMs === stat.mtimeMs) {
      return cached.img;
    }
    const buf = fs.readFileSync(filePath);
    const img = await loadImage(buf);
    localImageCache.set(filePath, { mtimeMs: stat.mtimeMs, img });
    return img;
  } catch {
    return null;
  }
}

async function loadItemSprite(item) {
  if (!item) return { img: null, isPixelArt: true };

  if (item.category === 'flags' && item.countryCode) {
    const lower = item.countryCode.toLowerCase();
    const upper = item.countryCode.toUpperCase();
    const flagCandidates = [
      path.join(FLAGS_DIR, `${lower}.png`),
      path.join(FLAGS_DIR, `${upper}.png`),
      path.join(ITEMS_DIR, `${item.id}.png`),
    ];
    for (const p of flagCandidates) {
      const img = await loadLocalPng(p);
      if (img) return { img, isPixelArt: false };
    }
    return { img: null, isPixelArt: false };
  }

  const itemPath = path.join(ITEMS_DIR, `${item.id}.png`);
  const img = await loadLocalPng(itemPath);
  return { img, isPixelArt: true };
}

async function loadAvatarSafe(url, timeoutMs = 3000) {
  if (!url) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const arrayBuf = await res.arrayBuffer();
    return await loadImage(Buffer.from(arrayBuf));
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// ── Drawing Primitives (Sharp-edged minimalist + subtle book theme) ──────────

function truncateText(ctx, text, maxWidth) {
  const str = String(text || '');
  if (ctx.measureText(str).width <= maxWidth) return str;
  let out = str;
  while (out.length > 1 && ctx.measureText(out + '...').width > maxWidth) {
    out = out.slice(0, -1);
  }
  return out + '...';
}

function drawCornerBrackets(ctx, x, y, w, h, len, color, lineWidth = 2) {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = lineWidth;
  ctx.beginPath();
  // Top-left
  ctx.moveTo(x, y + len);
  ctx.lineTo(x, y);
  ctx.lineTo(x + len, y);
  // Top-right
  ctx.moveTo(x + w - len, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(x + w, y + len);
  // Bottom-left
  ctx.moveTo(x, y + h - len);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + len, y + h);
  // Bottom-right
  ctx.moveTo(x + w - len, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y + h - len);
  ctx.stroke();
  ctx.restore();
}

function drawEnchantmentGridDots(ctx, x, y, w, h) {
  // Subtle geometric dot matrix reminiscent of an enchantment table page
  ctx.save();
  ctx.fillStyle = PALETTE.glyph;
  const step = 28;
  for (let gx = x + step; gx < x + w - 12; gx += step) {
    for (let gy = y + step; gy < y + h - 12; gy += step) {
      ctx.fillRect(gx, gy, 2, 2);
    }
  }
  ctx.restore();
}

function drawBookFrame(ctx, W, H) {
  // Background
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 16;
  const cw = W - pad * 2;
  const ch = H - pad * 2;

  // Main sharp card surface
  ctx.fillStyle = PALETTE.card;
  ctx.fillRect(pad, pad, cw, ch);

  // Subtle dot grid texture
  drawEnchantmentGridDots(ctx, pad, pad, cw, ch);

  // Outer crisp border
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, pad + 0.5, cw - 1, ch - 1);

  // Gilded book spine accent on left edge
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(pad, pad, 3, ch);

  // Minimal corner brackets (Minecraft spellbook accent)
  drawCornerBrackets(ctx, pad + 8, pad + 8, cw - 16, ch - 16, 14, PALETTE.goldDim, 1.5);

  return { pad, cw, ch };
}

function formatCompactHours(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function formatMoneyCard(cents) {
  const num = (cents || 0) / 100;
  const hasCents = !Number.isInteger(num);
  return (
    '$' +
    num.toLocaleString('en-US', {
      minimumFractionDigits: hasCents ? 2 : 0,
      maximumFractionDigits: 2,
    })
  );
}

// ── /profile Card Renderer ───────────────────────────────────────────────────

async function renderProfileCard({
  username,
  avatarUrl,
  balanceCents,
  rankLabel,
  nextRankLabel,
  nextRankProgress,
  periods,
  equippedItems,
  serverName,
  resetInfo,
  isLive,
}) {
  const W = 960;
  const H = 540;
  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';

  // Clean unadorned background & sharp-edged card frame
  ctx.fillStyle = PALETTE.bg;
  ctx.fillRect(0, 0, W, H);

  const pad = 16;
  const cw = W - pad * 2; // 928
  const ch = H - pad * 2; // 508

  ctx.fillStyle = PALETTE.card;
  ctx.fillRect(pad, pad, cw, ch);

  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.strokeRect(pad + 0.5, pad + 0.5, cw - 1, ch - 1);

  // Subtle sharp left accent edge
  ctx.fillStyle = PALETTE.gold;
  ctx.fillRect(pad, pad, 3, ch);

  // Exact 60% / 40% vertical split
  const splitX = pad + Math.round(cw * 0.6); // 16 + 557 = 573
  const leftPadX = 34;
  const leftX = pad + leftPadX;
  const leftW = splitX - leftX - 30;
  const rightPadX = 28;
  const rightX = splitX + rightPadX;
  const rightW = pad + cw - rightX - rightPadX;

  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(splitX + 0.5, pad);
  ctx.lineTo(splitX + 0.5, pad + ch);
  ctx.stroke();

  // ── LEFT SIDE (60%): Avatar, Username, Rank, Balance, Study Hour Rows ──────
  const topY = pad + 34;
  const avatarSize = 94;
  const avatarImg = await loadAvatarSafe(avatarUrl);

  ctx.fillStyle = PALETTE.slot;
  ctx.fillRect(leftX, topY, avatarSize, avatarSize);

  if (avatarImg) {
    ctx.drawImage(avatarImg, leftX, topY, avatarSize, avatarSize);
  } else {
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = fontStr('bold', 36);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      (username || '?').slice(0, 1).toUpperCase(),
      leftX + avatarSize / 2,
      topY + avatarSize / 2 + 1
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  ctx.strokeStyle = isLive ? PALETTE.teal : PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.strokeRect(leftX, topY, avatarSize, avatarSize);

  const infoX = leftX + avatarSize + 22;
  const infoW = leftW - avatarSize - 22;

  if (isLive) {
    ctx.fillStyle = PALETTE.teal;
    ctx.font = fontStr('medium', 10);
    ctx.fillText('●  STUDYING IN VC', infoX, topY + 2);
  }

  const nameY = isLive ? topY + 19 : topY + 10;
  ctx.fillStyle = PALETTE.text;
  ctx.font = fontStr('bold', 28);
  ctx.fillText(truncateText(ctx, username || 'Scholar', infoW), infoX, nameY);

  // Rank/role badge + current $ balance directly below username
  const badgeY = nameY + 42;
  const rankText = String(rankLabel || 'UNRANKED').toUpperCase();
  ctx.font = fontStr('medium', 11);
  const maxRankW = Math.floor(infoW * 0.58);
  const rankW = Math.min(maxRankW, ctx.measureText(rankText).width + 22);

  ctx.fillStyle = PALETTE.slot;
  ctx.fillRect(infoX, badgeY, rankW, 28);
  ctx.strokeStyle = PALETTE.goldDim;
  ctx.lineWidth = 1;
  ctx.strokeRect(infoX + 0.5, badgeY + 0.5, rankW - 1, 27);
  ctx.fillStyle = PALETTE.gold;
  ctx.textBaseline = 'middle';
  ctx.fillText(truncateText(ctx, rankText, rankW - 16), infoX + 11, badgeY + 14);

  const balX = infoX + rankW + 10;
  const balText = formatMoneyCard(balanceCents);
  ctx.font = fontStr('bold', 13);
  const balW = Math.max(82, Math.min(infoW - rankW - 10, ctx.measureText(balText).width + 22));
  ctx.fillStyle = PALETTE.slot;
  ctx.fillRect(balX, badgeY, balW, 28);
  ctx.strokeStyle = PALETTE.borderStrong;
  ctx.strokeRect(balX + 0.5, badgeY + 0.5, balW - 1, 27);
  ctx.fillStyle = PALETTE.emerald;
  ctx.fillText(truncateText(ctx, balText, balW - 16), balX + 11, badgeY + 14);
  ctx.textBaseline = 'top';

  // Header divider
  const headerDivY = topY + avatarSize + 30;
  ctx.strokeStyle = PALETTE.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(leftX, headerDivY + 0.5);
  ctx.lineTo(leftX + leftW, headerDivY + 0.5);
  ctx.stroke();

  // Clean study hours rows: Today, Week, Month, All Time (Overall)
  const rowsLabelY = headerDivY + 22;
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = fontStr('medium', 11);
  ctx.fillText('STUDY HOURS', leftX, rowsLabelY);

  const rowsStartY = rowsLabelY + 26;
  const rowH = 50;
  const rowGap = 8;

  const studyRows = [
    { label: 'Today', value: formatCompactHours(periods.today), highlight: false },
    { label: 'Week', value: formatCompactHours(periods.week), highlight: false },
    { label: 'Month', value: formatCompactHours(periods.month), highlight: false },
    { label: 'All Time', value: formatCompactHours(periods.overall), highlight: true },
  ];

  studyRows.forEach((row, idx) => {
    const ry = rowsStartY + idx * (rowH + rowGap);

    ctx.fillStyle = PALETTE.slot;
    ctx.fillRect(leftX, ry, leftW, rowH);
    ctx.strokeStyle = row.highlight ? PALETTE.goldDim : PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(leftX + 0.5, ry + 0.5, leftW - 1, rowH - 1);

    if (row.highlight) {
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(leftX, ry, 3, rowH);
    }

    ctx.textBaseline = 'middle';
    ctx.fillStyle = row.highlight ? PALETTE.gold : PALETTE.textMuted;
    ctx.font = fontStr(row.highlight ? 'bold' : 'medium', 13);
    ctx.fillText(row.label.toUpperCase(), leftX + 20, ry + rowH / 2 + 1);

    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.text;
    ctx.font = fontStr('bold', 22);
    ctx.fillText(row.value, leftX + leftW - 20, ry + rowH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  });

  // Compact next-rank progress + footer
  const progY = rowsStartY + studyRows.length * (rowH + rowGap) + 12;
  if (nextRankLabel) {
    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = fontStr('regular', 11);
    ctx.fillText(truncateText(ctx, nextRankLabel, leftW), leftX, progY);

    const barY = progY + 16;
    ctx.fillStyle = PALETTE.barTrack;
    ctx.fillRect(leftX, barY, leftW, 4);
    const clamped = Math.max(0, Math.min(1, Number(nextRankProgress) || 0));
    if (clamped > 0) {
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(leftX, barY, Math.max(4, Math.floor(leftW * clamped)), 4);
    }
  }

  ctx.fillStyle = PALETTE.textDim;
  ctx.font = fontStr('thin', 10);
  ctx.fillText(
    truncateText(ctx, `${serverName}  •  ${resetInfo}`, leftW),
    leftX,
    pad + ch - 26
  );

  // ── RIGHT SIDE (40%): Armor vertical, Weapons beside, Book below, Flag top-right ──
  const rTopY = pad + 28;
  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = fontStr('medium', 11);
  ctx.fillText('EQUIPPED GEAR', rightX, rTopY + 8);

  // Small, crisp country flag in the top-right corner
  const flagItem = equippedItems?.flag || null;
  const flagW = 42;
  const flagH = 28;
  const flagX = pad + cw - rightPadX - flagW;
  const flagY = rTopY;

  if (flagItem) {
    const { img } = await loadItemSprite(flagItem);
    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(flagX, flagY, flagW, flagH);
    if (img) {
      ctx.save();
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(img, flagX, flagY, flagW, flagH);
      ctx.restore();
    } else {
      const code = (flagItem.countryCode || 'FLG').toUpperCase();
      ctx.fillStyle = PALETTE.emerald;
      ctx.font = fontStr('bold', 12);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(code, flagX + flagW / 2, flagY + flagH / 2 + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }
    ctx.strokeStyle = PALETTE.goldDim;
    ctx.lineWidth = 1;
    ctx.strokeRect(flagX + 0.5, flagY + 0.5, flagW - 1, flagH - 1);
  } else {
    ctx.fillStyle = PALETTE.slotEmpty;
    ctx.fillRect(flagX, flagY, flagW, flagH);
    ctx.strokeStyle = PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(flagX + 0.5, flagY + 0.5, flagW - 1, flagH - 1);
    ctx.fillStyle = PALETTE.textDim;
    ctx.font = fontStr('thin', 9);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('FLAG', flagX + flagW / 2, flagY + flagH / 2 + 1);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  }

  // Column labels
  const colGap = 16;
  const colW = Math.floor((rightW - colGap) / 2); // ~149px
  const armorColX = rightX;
  const weaponColX = rightX + colW + colGap;

  const colHeaderY = flagY + flagH + 18;
  ctx.fillStyle = PALETTE.textDim;
  ctx.font = fontStr('medium', 9);
  ctx.fillText('ARMOR', armorColX, colHeaderY);
  ctx.fillText('WEAPONS & TOOLS', weaponColX, colHeaderY);

  const drawGearTile = async (def, x, y, w, h, iconBoxSize = 44) => {
    const item = equippedItems?.[def.slot] || null;
    const isEquipped = Boolean(item);
    const tierColor = item ? TIER_COLORS[item.tier] || PALETTE.gold : PALETTE.textDim;

    ctx.fillStyle = isEquipped ? PALETTE.slot : PALETTE.slotEmpty;
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = isEquipped ? PALETTE.goldDim : PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w - 1, h - 1);

    if (isEquipped) {
      ctx.fillStyle = tierColor;
      ctx.fillRect(x + w - 6, y + 5, 3, 3);
    }

    const ix = x + 10;
    const iy = y + Math.floor((h - iconBoxSize) / 2);

    ctx.fillStyle = PALETTE.bg;
    ctx.fillRect(ix, iy, iconBoxSize, iconBoxSize);
    ctx.strokeStyle = isEquipped ? PALETTE.borderStrong : PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(ix + 0.5, iy + 0.5, iconBoxSize - 1, iconBoxSize - 1);

    if (item) {
      const { img, isPixelArt } = await loadItemSprite(item);
      if (img) {
        ctx.save();
        ctx.imageSmoothingEnabled = !isPixelArt;
        const innerPad = 5;
        const avail = iconBoxSize - innerPad * 2;
        const ratio = Math.min(avail / img.width, avail / img.height);
        const dw = Math.round(img.width * ratio);
        const dh = Math.round(img.height * ratio);
        ctx.drawImage(
          img,
          ix + Math.floor((iconBoxSize - dw) / 2),
          iy + Math.floor((iconBoxSize - dh) / 2),
          dw,
          dh
        );
        ctx.restore();
      } else {
        const code = SLOT_PLACEHOLDERS[def.slot] || '?';
        ctx.fillStyle = tierColor;
        ctx.font = fontStr('bold', code.length <= 2 ? 15 : 11);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(code, ix + iconBoxSize / 2, iy + iconBoxSize / 2 + 1);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'top';
      }
    } else {
      ctx.fillStyle = PALETTE.textDim;
      ctx.font = fontStr('thin', 9);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        SLOT_PLACEHOLDERS[def.slot] || '—',
        ix + iconBoxSize / 2,
        iy + iconBoxSize / 2 + 1
      );
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    }

    const tx = ix + iconBoxSize + 10;
    const tw = w - (tx - x) - 8;
    const labelY = y + Math.floor(h / 2) - 13;

    ctx.fillStyle = isEquipped ? PALETTE.textMuted : PALETTE.textDim;
    ctx.font = fontStr('medium', 9);
    ctx.fillText(truncateText(ctx, def.label, tw), tx, labelY);

    ctx.fillStyle = isEquipped ? PALETTE.text : PALETTE.textDim;
    ctx.font = fontStr(isEquipped ? 'medium' : 'thin', 11);
    const shortName = item
      ? def.slot === 'book'
        ? item.name
        : item.name.replace(/\s+(Helmet|Chestplate|Leggings|Boots|Sword|Axe|Pickaxe|Shield)$/i, '')
      : 'Empty';
    ctx.fillText(truncateText(ctx, shortName, tw), tx, labelY + 14);
  };

  const armorStack = [
    { slot: 'helmet', label: 'HELMET' },
    { slot: 'chestplate', label: 'CHESTPLATE' },
    { slot: 'leggings', label: 'LEGGINGS' },
    { slot: 'boots', label: 'BOOTS' },
  ];
  const weaponStack = [
    { slot: 'sword', label: 'SWORD' },
    { slot: 'axe', label: 'AXE' },
    { slot: 'pickaxe', label: 'PICKAXE' },
    { slot: 'shield', label: 'SHIELD' },
  ];

  const tileStartY = colHeaderY + 18;
  const tileH = 64;
  const tileGap = 10;

  for (let i = 0; i < armorStack.length; i++) {
    await drawGearTile(
      armorStack[i],
      armorColX,
      tileStartY + i * (tileH + tileGap),
      colW,
      tileH,
      44
    );
  }
  for (let i = 0; i < weaponStack.length; i++) {
    await drawGearTile(
      weaponStack[i],
      weaponColX,
      tileStartY + i * (tileH + tileGap),
      colW,
      tileH,
      44
    );
  }

  // Book slot neatly spanning right below Armor & Weapons
  const bookY = tileStartY + armorStack.length * (tileH + tileGap) + 6;
  await drawGearTile(
    { slot: 'book', label: 'BOOK' },
    rightX,
    bookY,
    rightW,
    58,
    40
  );

  // Subtle bottom hint
  ctx.fillStyle = PALETTE.textDim;
  ctx.font = fontStr('thin', 10);
  ctx.fillText('/vault to equip  •  /shop to buy', rightX, pad + ch - 26);

  return canvas.toBuffer('image/png');
}

// ── /leaderboard Card Renderer ───────────────────────────────────────────────

async function renderLeaderboardCard({
  scope,
  subtitle,
  serverName,
  resetInfo,
  entries,
  page = 1,
  totalPages = 1,
  totalMembers = null,
  startRank = 1,
  topSeconds = null,
}) {
  const rowH = 44;
  const rowGap = 6;
  const displayEntries = entries.slice(0, 10);
  const usePodium = page === 1 && startRank === 1 && displayEntries.length > 0;
  const podiumEntries = usePodium ? displayEntries.slice(0, 3) : [];
  const listEntries = usePodium ? displayEntries.slice(3) : displayEntries;
  const listStartRank = usePodium ? 4 : startRank;

  const podiumAreaH = usePodium ? 188 : 0;
  const podiumGapBelow = usePodium && listEntries.length > 0 ? 16 : 0;
  const compactCount =
    displayEntries.length === 0 ? 3 : listEntries.length;
  const compactAreaH =
    compactCount > 0
      ? compactCount * rowH + Math.max(0, compactCount - 1) * rowGap
      : 0;

  const headerAreaH = usePodium ? 138 : 128;
  const footerAreaH = 52;
  const pad = 16;
  const W = 920;
  const H =
    pad * 2 +
    headerAreaH +
    podiumAreaH +
    podiumGapBelow +
    compactAreaH +
    footerAreaH;

  const canvas = createCanvas(W, H);
  const ctx = canvas.getContext('2d');
  ctx.textBaseline = 'top';

  const { cw, ch } = drawBookFrame(ctx, W, H);
  const x = pad + 34;
  const innerW = cw - 68;
  const headerY = pad + 26;

  const titles = {
    today: 'TODAY',
    week: 'THIS WEEK',
    month: 'THIS MONTH',
    overall: 'OVERALL',
  };

  // Eyebrow
  ctx.fillStyle = PALETTE.gold;
  ctx.font = fontStr('medium', 11);
  ctx.fillText('STUDY LEADERBOARD', x, headerY);

  // Title
  ctx.fillStyle = PALETTE.text;
  ctx.font = fontStr('bold', 30);
  ctx.fillText(titles[scope] || 'OVERALL', x, headerY + 18);

  // Right-aligned subtitle + Page X / Y
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.gold;
  ctx.font = fontStr('bold', 11);
  ctx.fillText(`PAGE ${page} / ${totalPages}`, x + innerW, headerY + 12);

  ctx.fillStyle = PALETTE.textMuted;
  ctx.font = fontStr('regular', 12);
  ctx.fillText(truncateText(ctx, subtitle || serverName, 360), x + innerW, headerY + 32);
  ctx.textAlign = 'left';

  // Crisp 4-tab indicator bar
  const tabY = headerY + 66;
  const tabs = [
    { id: 'today', label: 'TODAY' },
    { id: 'week', label: 'WEEK' },
    { id: 'month', label: 'MONTH' },
    { id: 'overall', label: 'OVERALL' },
  ];
  const tabW = Math.floor(innerW / 4);
  tabs.forEach((tab, idx) => {
    const tx = x + idx * tabW;
    const isLast = idx === tabs.length - 1;
    const tw = isLast ? x + innerW - tx : tabW - 2;
    const isActive = tab.id === scope;
    ctx.fillStyle = isActive ? PALETTE.slot : PALETTE.slotEmpty;
    ctx.fillRect(tx, tabY, tw, 30);
    ctx.strokeStyle = isActive ? PALETTE.goldDim : PALETTE.border;
    ctx.lineWidth = 1;
    ctx.strokeRect(tx + 0.5, tabY + 0.5, tw - 1, 29);

    if (isActive) {
      ctx.fillStyle = PALETTE.gold;
      ctx.fillRect(tx, tabY + 27, tw, 3);
    }

    ctx.fillStyle = isActive ? PALETTE.text : PALETTE.textDim;
    ctx.font = fontStr(isActive ? 'bold' : 'medium', 11);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(tab.label, tx + tw / 2, tabY + 15);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  });

  // Body
  const bodyY = pad + headerAreaH;
  if (displayEntries.length === 0) {
    ctx.fillStyle = PALETTE.slot;
    ctx.fillRect(x, bodyY, innerW, compactAreaH);
    ctx.strokeStyle = PALETTE.border;
    ctx.strokeRect(x + 0.5, bodyY + 0.5, innerW - 1, compactAreaH - 1);

    ctx.fillStyle = PALETTE.textMuted;
    ctx.font = fontStr('regular', 15);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(
      'No study time recorded for this timeframe yet. Join a tracked study VC to claim #1!',
      x + innerW / 2,
      bodyY + compactAreaH / 2
    );
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
  } else {
    const maxSeconds = Math.max(1, topSeconds || displayEntries[0].seconds);
    const allAvatars = await Promise.all(
      displayEntries.map((entry) => loadAvatarSafe(entry.avatarUrl, 2500))
    );

    const drawPodiumCard = (entry, rank, avImg, cx, cy, cwCard, chCard) => {
      const isFirst = rank === 1;
      const accent =
        rank === 1 ? PALETTE.gold : rank === 2 ? PALETTE.silver : PALETTE.bronze;
      const borderCol =
        rank === 1 ? PALETTE.goldDim : rank === 2 ? '#595f68' : '#735036';
      const bgCol =
        rank === 1 ? '#211d28' : '#1b1a23';

      ctx.fillStyle = bgCol;
      ctx.fillRect(cx, cy, cwCard, chCard);
      ctx.strokeStyle = borderCol;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 0.5, cy + 0.5, cwCard - 1, chCard - 1);

      // Bold rank-colored top accent bar
      ctx.fillStyle = accent;
      ctx.fillRect(cx, cy, cwCard, isFirst ? 4 : 3);

      // Top-left rank badge
      const badgeW = isFirst ? 34 : 30;
      const badgeH = isFirst ? 22 : 20;
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(cx + 10, cy + 12, badgeW, badgeH);
      ctx.strokeStyle = accent;
      ctx.lineWidth = 1;
      ctx.strokeRect(cx + 10.5, cy + 12.5, badgeW - 1, badgeH - 1);
      ctx.fillStyle = accent;
      ctx.font = fontStr('bold', isFirst ? 12 : 11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${rank}`, cx + 10 + badgeW / 2, cy + 12 + badgeH / 2 + 1);

      // Top-right LIVE pill
      if (entry.isLive) {
        ctx.textAlign = 'right';
        ctx.fillStyle = PALETTE.teal;
        ctx.font = fontStr('bold', 9);
        ctx.fillText('● LIVE', cx + cwCard - 12, cy + 12 + badgeH / 2 + 1);
      }

      // Large sharp avatar
      const avSize = isFirst ? 72 : 58;
      const ax = cx + Math.floor((cwCard - avSize) / 2);
      const ay = cy + (isFirst ? 24 : 20);
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(ax, ay, avSize, avSize);
      if (avImg) {
        ctx.drawImage(avImg, ax, ay, avSize, avSize);
      } else {
        ctx.fillStyle = PALETTE.textMuted;
        ctx.font = fontStr('bold', isFirst ? 28 : 22);
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(
          (entry.name || '?').slice(0, 1).toUpperCase(),
          ax + avSize / 2,
          ay + avSize / 2 + 1
        );
      }
      ctx.strokeStyle = accent;
      ctx.lineWidth = 2;
      ctx.strokeRect(ax, ay, avSize, avSize);

      // Name (centered, larger & bolder)
      const nameY = ay + avSize + (isFirst ? 14 : 11);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'top';
      ctx.fillStyle = PALETTE.text;
      ctx.font = fontStr('bold', isFirst ? 18 : 15);
      ctx.fillText(
        truncateText(ctx, entry.name || 'Member', cwCard - 28),
        cx + cwCard / 2,
        nameY
      );

      // Study hours (centered, bold & prominent)
      const timeY = nameY + (isFirst ? 26 : 22);
      ctx.fillStyle = accent;
      ctx.font = fontStr('bold', isFirst ? 24 : 19);
      ctx.fillText(formatCompactHours(entry.seconds), cx + cwCard / 2, timeY);

      // Crisp proportional bar flush at the bottom of the podium card
      const barH = 3;
      ctx.fillStyle = PALETTE.barTrack;
      ctx.fillRect(cx + 1, cy + chCard - barH - 1, cwCard - 2, barH);
      const pct = Math.max(0.05, Math.min(1, entry.seconds / maxSeconds));
      ctx.fillStyle = accent;
      ctx.fillRect(
        cx + 1,
        cy + chCard - barH - 1,
        Math.round((cwCard - 2) * pct),
        barH
      );

      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    };

    if (usePodium) {
      const gap = 14;
      if (podiumEntries.length === 3) {
        const sideW = 256;
        const centerW = innerW - sideW * 2 - gap * 2; // 280
        const sideH = 164;
        const centerH = podiumAreaH; // 188
        const sideY = bodyY + (centerH - sideH);

        // #2 Left (Silver)
        drawPodiumCard(podiumEntries[1], 2, allAvatars[1], x, sideY, sideW, sideH);
        // #1 Center (Gold, taller & bigger)
        drawPodiumCard(
          podiumEntries[0],
          1,
          allAvatars[0],
          x + sideW + gap,
          bodyY,
          centerW,
          centerH
        );
        // #3 Right (Bronze)
        drawPodiumCard(
          podiumEntries[2],
          3,
          allAvatars[2],
          x + sideW + gap + centerW + gap,
          sideY,
          sideW,
          sideH
        );
      } else if (podiumEntries.length === 2) {
        const w1 = 414;
        const w2 = innerW - w1 - gap;
        const h1 = podiumAreaH;
        const h2 = 168;
        drawPodiumCard(podiumEntries[0], 1, allAvatars[0], x, bodyY, w1, h1);
        drawPodiumCard(
          podiumEntries[1],
          2,
          allAvatars[1],
          x + w1 + gap,
          bodyY + (h1 - h2),
          w2,
          h2
        );
      } else {
        const w1 = 460;
        const cx = x + Math.floor((innerW - w1) / 2);
        drawPodiumCard(podiumEntries[0], 1, allAvatars[0], cx, bodyY, w1, podiumAreaH);
      }
    }

    // Compact rows (#4–#10 on Page 1, or all 10 entries on Page 2+)
    const listY = bodyY + podiumAreaH + podiumGapBelow;
    listEntries.forEach((entry, idx) => {
      const rank = listStartRank + idx;
      const avatarIndex = usePodium ? 3 + idx : idx;
      const ry = listY + idx * (rowH + rowGap);
      const isTop3 = rank <= 3;

      ctx.fillStyle = PALETTE.slot;
      ctx.fillRect(x, ry, innerW, rowH);
      ctx.strokeStyle = PALETTE.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(x + 0.5, ry + 0.5, innerW - 1, rowH - 1);

      if (isTop3) {
        ctx.fillStyle = rank === 1 ? PALETTE.gold : rank === 2 ? PALETTE.silver : PALETTE.bronze;
        ctx.fillRect(x, ry, 3, rowH);
      }

      // Rank #
      const rankColor =
        rank === 1 ? PALETTE.gold : rank === 2 ? PALETTE.silver : rank === 3 ? PALETTE.bronze : PALETTE.textDim;
      ctx.fillStyle = rankColor;
      ctx.font = fontStr('bold', rank >= 100 ? 11 : 14);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${rank}`, x + 28, ry + rowH / 2 + 1);
      ctx.textAlign = 'left';

      // Mini sharp avatar
      const avSize = 28;
      const ax = x + 54;
      const ay = ry + Math.floor((rowH - avSize) / 2);
      const avImg = allAvatars[avatarIndex];
      ctx.fillStyle = PALETTE.bg;
      ctx.fillRect(ax, ay, avSize, avSize);
      if (avImg) {
        ctx.drawImage(avImg, ax, ay, avSize, avSize);
      } else {
        ctx.fillStyle = PALETTE.textMuted;
        ctx.font = fontStr('bold', 12);
        ctx.textAlign = 'center';
        ctx.fillText(
          (entry.name || '?').slice(0, 1).toUpperCase(),
          ax + avSize / 2,
          ay + avSize / 2 + 1
        );
        ctx.textAlign = 'left';
      }
      ctx.strokeStyle = isTop3 ? rankColor : PALETTE.borderStrong;
      ctx.lineWidth = 1;
      ctx.strokeRect(ax + 0.5, ay + 0.5, avSize - 1, avSize - 1);

      // Name + optional live pill
      const nameX = ax + avSize + 14;
      ctx.fillStyle = PALETTE.text;
      ctx.font = fontStr('medium', 14);
      const maxNameW = innerW - 390;
      const safeName = truncateText(ctx, entry.name || 'Member', maxNameW);
      ctx.fillText(safeName, nameX, ry + rowH / 2 + 1);

      if (entry.isLive) {
        const afterNameX = nameX + ctx.measureText(safeName).width + 10;
        ctx.fillStyle = PALETTE.teal;
        ctx.font = fontStr('bold', 9);
        ctx.fillText('● LIVE', afterNameX, ry + rowH / 2 + 1);
      }

      // Proportional progress bar (scaled against #1 overall)
      const barW = 150;
      const barX = x + innerW - 110 - barW;
      const barY = ry + Math.floor((rowH - 4) / 2);
      ctx.fillStyle = PALETTE.barTrack;
      ctx.fillRect(barX, barY, barW, 4);
      const pct = Math.max(0.03, Math.min(1, entry.seconds / maxSeconds));
      ctx.fillStyle = PALETTE.borderStrong;
      ctx.fillRect(barX, barY, Math.round(barW * pct), 4);

      // Duration text (right aligned)
      ctx.textAlign = 'right';
      ctx.fillStyle = PALETTE.text;
      ctx.font = fontStr('bold', 14);
      ctx.fillText(formatCompactHours(entry.seconds), x + innerW - 18, ry + rowH / 2 + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'top';
    });
  }

  // Footer
  const totalCount = totalMembers !== null ? totalMembers : displayEntries.length;
  ctx.fillStyle = PALETTE.textDim;
  ctx.font = fontStr('thin', 11);
  ctx.fillText(
    truncateText(
      ctx,
      `${serverName}  •  ${totalCount} member${totalCount === 1 ? '' : 's'}  •  Page ${page} / ${totalPages}  •  ${resetInfo}`,
      innerW
    ),
    x,
    pad + ch - 28
  );

  return canvas.toBuffer('image/png');
}

module.exports = {
  ASSETS_DIR,
  FONTS_DIR,
  ITEMS_DIR,
  FLAGS_DIR,
  FONTS,
  renderProfileCard,
  renderLeaderboardCard,
};
