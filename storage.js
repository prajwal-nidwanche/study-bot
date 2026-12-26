const fs = require('fs');
const path = require('path');

const DATA_FILE = path.join(__dirname, 'data.json');
const TEMP_FILE = path.join(__dirname, 'data.json.tmp');

const DEFAULT_RESET_TIME = '00:00';
const DEFAULT_TIMEZONE = 'UTC';
const HOURLY_REWARD_CENTS = 10000; // $100.00 per hour studied

const EMPTY_EQUIPPED = () => ({
  helmet: null,
  chestplate: null,
  leggings: null,
  boots: null,
  sword: null,
  axe: null,
  pickaxe: null,
  shield: null,
  book: null,
  flag: null,
});

function isValidTime(timeStr) {
  return typeof timeStr === 'string' && /^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr.trim());
}

function isValidTimezone(tz) {
  if (typeof tz !== 'string' || !tz.trim()) return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz.trim() });
    return true;
  } catch {
    return false;
  }
}

function getDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

/**
 * Returns the YYYY-MM-DD "study day" key for a guild given its daily reset time (HH:MM)
 * and IANA timezone. Times before resetTime belong to the previous calendar day.
 */
function getStudyDayKey(
  date = new Date(),
  resetTime = DEFAULT_RESET_TIME,
  timezone = DEFAULT_TIMEZONE
) {
  const safeTime = isValidTime(resetTime) ? resetTime.trim() : DEFAULT_RESET_TIME;
  const safeTz = isValidTimezone(timezone) ? timezone.trim() : DEFAULT_TIMEZONE;

  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone: safeTz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  });

  const parts = {};
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') parts[part.type] = part.value;
  }

  const year = Number(parts.year);
  const month = Number(parts.month);
  const day = Number(parts.day);
  const hour = Number(parts.hour === '24' ? '0' : parts.hour);
  const minute = Number(parts.minute);

  const [resetHour, resetMinute] = safeTime.split(':').map(Number);
  const currentTotalMinutes = hour * 60 + minute;
  const resetTotalMinutes = resetHour * 60 + resetMinute;

  if (currentTotalMinutes < resetTotalMinutes) {
    const prev = new Date(Date.UTC(year, month - 1, day - 1));
    return prev.toISOString().slice(0, 10);
  }

  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

/**
 * Returns the YYYY-MM-DD of the Monday that starts the study week for `date`.
 */
function getStudyWeekKey(
  date = new Date(),
  resetTime = DEFAULT_RESET_TIME,
  timezone = DEFAULT_TIMEZONE
) {
  const dayKey = getStudyDayKey(date, resetTime, timezone);
  const [y, m, d] = dayKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const diffToMonday = (utc.getUTCDay() + 6) % 7; // Mon=0 ... Sun=6
  utc.setUTCDate(utc.getUTCDate() - diffToMonday);
  return utc.toISOString().slice(0, 10);
}

/**
 * Returns the YYYY-MM study month key for `date`.
 */
function getStudyMonthKey(
  date = new Date(),
  resetTime = DEFAULT_RESET_TIME,
  timezone = DEFAULT_TIMEZONE
) {
  return getStudyDayKey(date, resetTime, timezone).slice(0, 7);
}

function getWeekKeyFromDayKey(dayKey) {
  if (!dayKey || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return null;
  const [y, m, d] = dayKey.split('-').map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d));
  const diffToMonday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - diffToMonday);
  return utc.toISOString().slice(0, 10);
}

function normalizeGuildConfig(raw) {
  const cfg = raw && typeof raw === 'object' ? raw : {};

  const vcSet = new Set();
  if (Array.isArray(cfg.studyVoiceChannelIds)) {
    for (const id of cfg.studyVoiceChannelIds) {
      if (typeof id === 'string' && id) vcSet.add(id);
    }
  }
  if (typeof cfg.studyVoiceChannelId === 'string' && cfg.studyVoiceChannelId) {
    vcSet.add(cfg.studyVoiceChannelId);
  }

  const levels = [];
  if (Array.isArray(cfg.levels)) {
    for (const lvl of cfg.levels) {
      if (
        lvl &&
        typeof lvl.roleId === 'string' &&
        lvl.roleId &&
        typeof lvl.hours === 'number' &&
        Number.isFinite(lvl.hours) &&
        lvl.hours > 0
      ) {
        levels.push({ roleId: lvl.roleId, hours: lvl.hours });
      }
    }
    levels.sort((a, b) => a.hours - b.hours);
  }

  return {
    studyVoiceChannelIds: Array.from(vcSet),
    levels,
    leaderboardEnabled:
      typeof cfg.leaderboardEnabled === 'boolean' ? cfg.leaderboardEnabled : true,
    resetTime: isValidTime(cfg.resetTime) ? cfg.resetTime.trim() : DEFAULT_RESET_TIME,
    timezone: isValidTimezone(cfg.timezone) ? cfg.timezone.trim() : DEFAULT_TIMEZONE,
  };
}

function createEmptyData() {
  return {
    guilds: {},
    vcStats: {},
    activeVcSessions: {},
    todos: {},
    economy: {},
  };
}

function normalizeData(raw) {
  const base = createEmptyData();
  if (!raw || typeof raw !== 'object') return base;

  const guilds = {};
  if (raw.guilds && typeof raw.guilds === 'object') {
    for (const [guildId, cfg] of Object.entries(raw.guilds)) {
      guilds[guildId] = normalizeGuildConfig(cfg);
    }
  }

  return {
    guilds,
    vcStats: raw.vcStats && typeof raw.vcStats === 'object' ? raw.vcStats : {},
    activeVcSessions:
      raw.activeVcSessions && typeof raw.activeVcSessions === 'object'
        ? raw.activeVcSessions
        : {},
    todos: raw.todos && typeof raw.todos === 'object' ? raw.todos : {},
    economy: raw.economy && typeof raw.economy === 'object' ? raw.economy : {},
  };
}

function loadData() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      const initial = createEmptyData();
      saveData(initial);
      return initial;
    }
    const content = fs.readFileSync(DATA_FILE, 'utf8').trim();
    if (!content) {
      return createEmptyData();
    }
    return normalizeData(JSON.parse(content));
  } catch (error) {
    console.error('Failed to read data.json, starting with fresh state:', error);
    return createEmptyData();
  }
}

function saveData(data) {
  fs.writeFileSync(TEMP_FILE, JSON.stringify(data, null, 2) + '\n', 'utf8');
  fs.renameSync(TEMP_FILE, DATA_FILE);
}

function getGuildConfig(data, guildId) {
  if (!data.guilds[guildId]) {
    data.guilds[guildId] = normalizeGuildConfig({});
  } else {
    data.guilds[guildId] = normalizeGuildConfig(data.guilds[guildId]);
  }
  return data.guilds[guildId];
}

function getActiveSessions(data, guildId) {
  if (!data.activeVcSessions[guildId]) {
    data.activeVcSessions[guildId] = {};
  }
  return data.activeVcSessions[guildId];
}

function getOrCreateUserStats(data, guildId, userId, now = Date.now(), guildConfig = null) {
  if (!data.vcStats[guildId]) {
    data.vcStats[guildId] = {};
  }
  const cfg = guildConfig || getGuildConfig(data, guildId);
  const date = new Date(now);
  const today = getStudyDayKey(date, cfg.resetTime, cfg.timezone);
  const weekKey = getStudyWeekKey(date, cfg.resetTime, cfg.timezone);
  const monthKey = getStudyMonthKey(date, cfg.resetTime, cfg.timezone);

  let existing = data.vcStats[guildId][userId];
  if (!existing) {
    existing = {
      totalSeconds: 0,
      totalMinutes: 0,
      todayDate: today,
      todaySeconds: 0,
      todayMinutes: 0,
      weekKey,
      weekSeconds: 0,
      weekMinutes: 0,
      monthKey,
      monthSeconds: 0,
      monthMinutes: 0,
      sessions: 0,
      lastSession: null,
    };
    data.vcStats[guildId][userId] = existing;
    return existing;
  }

  // Migrate Part 1/2 records without week/month keys seamlessly
  if (!existing.weekKey) {
    const legacyWeek = getWeekKeyFromDayKey(existing.todayDate);
    existing.weekKey = weekKey;
    existing.weekSeconds = legacyWeek === weekKey ? existing.todaySeconds || 0 : 0;
    existing.weekMinutes = Math.floor(existing.weekSeconds / 60);
  } else if (existing.weekKey !== weekKey) {
    existing.weekKey = weekKey;
    existing.weekSeconds = 0;
    existing.weekMinutes = 0;
  }

  if (!existing.monthKey) {
    const legacyMonth = existing.todayDate ? existing.todayDate.slice(0, 7) : null;
    existing.monthKey = monthKey;
    existing.monthSeconds = legacyMonth === monthKey ? existing.todaySeconds || 0 : 0;
    existing.monthMinutes = Math.floor(existing.monthSeconds / 60);
  } else if (existing.monthKey !== monthKey) {
    existing.monthKey = monthKey;
    existing.monthSeconds = 0;
    existing.monthMinutes = 0;
  }

  if (existing.todayDate !== today) {
    existing.todayDate = today;
    existing.todaySeconds = 0;
    existing.todayMinutes = 0;
  }

  return existing;
}

function getTodaySeconds(stats, guildConfig, now = Date.now()) {
  return getPeriodSeconds(stats, 'today', guildConfig, now);
}

function getPeriodSeconds(stats, period, guildConfig, now = Date.now()) {
  if (!stats) return 0;
  const date = new Date(now);
  const normalized = period === 'total' ? 'overall' : period;

  if (normalized === 'overall') {
    return stats.totalSeconds || 0;
  }

  if (normalized === 'today') {
    const today = getStudyDayKey(date, guildConfig.resetTime, guildConfig.timezone);
    return stats.todayDate === today ? stats.todaySeconds || 0 : 0;
  }

  if (normalized === 'week') {
    const weekKey = getStudyWeekKey(date, guildConfig.resetTime, guildConfig.timezone);
    if (stats.weekKey) {
      return stats.weekKey === weekKey ? stats.weekSeconds || 0 : 0;
    }
    // Legacy fallback before first Part 3 write
    return getWeekKeyFromDayKey(stats.todayDate) === weekKey ? stats.todaySeconds || 0 : 0;
  }

  if (normalized === 'month') {
    const monthKey = getStudyMonthKey(date, guildConfig.resetTime, guildConfig.timezone);
    if (stats.monthKey) {
      return stats.monthKey === monthKey ? stats.monthSeconds || 0 : 0;
    }
    // Legacy fallback before first Part 3 write
    return stats.todayDate && stats.todayDate.slice(0, 7) === monthKey
      ? stats.todaySeconds || 0
      : 0;
  }

  return stats.totalSeconds || 0;
}

function recordVcSession(data, guildId, userId, joinedAt, leftAt) {
  const elapsedSeconds = Math.max(0, Math.floor((leftAt - joinedAt) / 1000));
  const cfg = getGuildConfig(data, guildId);
  const existing = getOrCreateUserStats(data, guildId, userId, leftAt, cfg);

  if (elapsedSeconds <= 0) {
    return {
      elapsedSeconds: 0,
      totalSeconds: existing.totalSeconds || 0,
      totalMinutes: existing.totalMinutes || 0,
      todayMinutes: existing.todayMinutes || 0,
      earnedCents: 0,
      earnedDollars: 0,
    };
  }

  existing.totalSeconds = (existing.totalSeconds || 0) + elapsedSeconds;
  existing.todaySeconds = (existing.todaySeconds || 0) + elapsedSeconds;
  existing.weekSeconds = (existing.weekSeconds || 0) + elapsedSeconds;
  existing.monthSeconds = (existing.monthSeconds || 0) + elapsedSeconds;

  existing.totalMinutes = Math.floor(existing.totalSeconds / 60);
  existing.todayMinutes = Math.floor(existing.todaySeconds / 60);
  existing.weekMinutes = Math.floor(existing.weekSeconds / 60);
  existing.monthMinutes = Math.floor(existing.monthSeconds / 60);

  existing.sessions = (existing.sessions || 0) + 1;
  existing.lastSession = {
    joinedAt: new Date(joinedAt).toISOString(),
    leftAt: new Date(leftAt).toISOString(),
    durationSeconds: elapsedSeconds,
  };

  // Automatically reward $100 per hour studied (pro-rated accurately with remainder)
  const reward = awardVcMoney(data, guildId, userId, elapsedSeconds);

  return {
    elapsedSeconds,
    totalSeconds: existing.totalSeconds,
    totalMinutes: existing.totalMinutes,
    todayMinutes: existing.todayMinutes,
    weekMinutes: existing.weekMinutes,
    monthMinutes: existing.monthMinutes,
    earnedCents: reward.earnedCents,
    earnedDollars: reward.earnedDollars,
    balance: reward.balance,
  };
}

function adjustUserSeconds(data, guildId, userId, deltaSeconds, now = Date.now()) {
  const cfg = getGuildConfig(data, guildId);
  const existing = getOrCreateUserStats(data, guildId, userId, now, cfg);

  existing.totalSeconds = Math.max(0, (existing.totalSeconds || 0) + deltaSeconds);
  existing.totalMinutes = Math.floor(existing.totalSeconds / 60);

  if (deltaSeconds < 0) {
    existing.todaySeconds = Math.min(
      existing.totalSeconds,
      Math.max(0, (existing.todaySeconds || 0) + deltaSeconds)
    );
    existing.weekSeconds = Math.min(
      existing.totalSeconds,
      Math.max(0, (existing.weekSeconds || 0) + deltaSeconds)
    );
    existing.monthSeconds = Math.min(
      existing.totalSeconds,
      Math.max(0, (existing.monthSeconds || 0) + deltaSeconds)
    );
    existing.todayMinutes = Math.floor(existing.todaySeconds / 60);
    existing.weekMinutes = Math.floor(existing.weekSeconds / 60);
    existing.monthMinutes = Math.floor(existing.monthSeconds / 60);
  }

  return {
    totalSeconds: existing.totalSeconds,
    totalMinutes: existing.totalMinutes,
    todaySeconds: existing.todaySeconds || 0,
    todayMinutes: existing.todayMinutes || 0,
  };
}

function resetGuildVcData(data, guildId, now = Date.now()) {
  const previousCount = data.vcStats[guildId] ? Object.keys(data.vcStats[guildId]).length : 0;
  data.vcStats[guildId] = {};

  const active = getActiveSessions(data, guildId);
  for (const userId of Object.keys(active)) {
    if (active[userId]) {
      active[userId].joinedAt = now;
    }
  }

  return previousCount;
}

function deleteMemberVcData(data, guildId, userId, now = Date.now()) {
  let existed = false;
  if (data.vcStats[guildId] && Object.prototype.hasOwnProperty.call(data.vcStats[guildId], userId)) {
    delete data.vcStats[guildId][userId];
    existed = true;
  }

  const active = data.activeVcSessions[guildId];
  if (active && active[userId]) {
    active[userId].joinedAt = now;
  }

  return existed;
}

// ── Economy helpers ──────────────────────────────────────────────────────────

function getAccount(data, guildId, userId) {
  if (!data.economy) data.economy = {};
  if (!data.economy[guildId]) data.economy[guildId] = {};

  let acct = data.economy[guildId][userId];
  if (!acct || typeof acct !== 'object') {
    acct = {
      balanceCents: 0,
      balance: 0,
      totalEarnedCents: 0,
      totalEarned: 0,
      totalSpentCents: 0,
      totalSpent: 0,
      rewardRemainder: 0,
      inventory: [],
      equipped: EMPTY_EQUIPPED(),
    };
    data.economy[guildId][userId] = acct;
    return acct;
  }

  if (typeof acct.balanceCents !== 'number') {
    acct.balanceCents = Math.max(0, Math.round((Number(acct.balance) || 0) * 100));
  }
  acct.balance = Number((acct.balanceCents / 100).toFixed(2));

  if (typeof acct.totalEarnedCents !== 'number') {
    acct.totalEarnedCents = Math.max(0, Math.round((Number(acct.totalEarned) || 0) * 100));
  }
  acct.totalEarned = Number((acct.totalEarnedCents / 100).toFixed(2));

  if (typeof acct.totalSpentCents !== 'number') {
    acct.totalSpentCents = Math.max(0, Math.round((Number(acct.totalSpent) || 0) * 100));
  }
  acct.totalSpent = Number((acct.totalSpentCents / 100).toFixed(2));

  if (typeof acct.rewardRemainder !== 'number' || !Number.isFinite(acct.rewardRemainder)) {
    acct.rewardRemainder = 0;
  }

  if (!Array.isArray(acct.inventory)) {
    acct.inventory = [];
  }

  const baseEq = EMPTY_EQUIPPED();
  if (acct.equipped && typeof acct.equipped === 'object') {
    for (const key of Object.keys(baseEq)) {
      baseEq[key] = typeof acct.equipped[key] === 'string' ? acct.equipped[key] : null;
    }
  }
  acct.equipped = baseEq;

  return acct;
}

function awardVcMoney(data, guildId, userId, elapsedSeconds) {
  const acct = getAccount(data, guildId, userId);
  if (elapsedSeconds <= 0) {
    return { earnedCents: 0, earnedDollars: 0, balance: acct.balance };
  }

  const totalUnits = acct.rewardRemainder + elapsedSeconds * HOURLY_REWARD_CENTS;
  const earnedCents = Math.floor(totalUnits / 3600);
  acct.rewardRemainder = totalUnits % 3600;

  acct.balanceCents += earnedCents;
  acct.totalEarnedCents += earnedCents;
  acct.balance = Number((acct.balanceCents / 100).toFixed(2));
  acct.totalEarned = Number((acct.totalEarnedCents / 100).toFixed(2));

  return {
    earnedCents,
    earnedDollars: Number((earnedCents / 100).toFixed(2)),
    balance: acct.balance,
  };
}

function adjustBalance(data, guildId, userId, deltaDollars) {
  const acct = getAccount(data, guildId, userId);
  const deltaCents = Math.round(deltaDollars * 100);
  const previousCents = acct.balanceCents;

  acct.balanceCents = Math.max(0, acct.balanceCents + deltaCents);
  acct.balance = Number((acct.balanceCents / 100).toFixed(2));

  const actualDeltaCents = acct.balanceCents - previousCents;
  if (actualDeltaCents > 0) {
    acct.totalEarnedCents += actualDeltaCents;
    acct.totalEarned = Number((acct.totalEarnedCents / 100).toFixed(2));
  }

  return {
    previousBalance: Number((previousCents / 100).toFixed(2)),
    balance: acct.balance,
    actualDelta: Number((actualDeltaCents / 100).toFixed(2)),
  };
}

function purchaseItem(data, guildId, userId, item) {
  const acct = getAccount(data, guildId, userId);
  if (!item) return { ok: false, reason: 'Item not found.' };

  if (acct.inventory.includes(item.id)) {
    return { ok: false, reason: 'already_owned', balance: acct.balance };
  }

  const priceCents = Math.round(item.price * 100);
  if (acct.balanceCents < priceCents) {
    return {
      ok: false,
      reason: 'insufficient_funds',
      neededCents: priceCents - acct.balanceCents,
      balance: acct.balance,
    };
  }

  acct.balanceCents -= priceCents;
  acct.totalSpentCents += priceCents;
  acct.balance = Number((acct.balanceCents / 100).toFixed(2));
  acct.totalSpent = Number((acct.totalSpentCents / 100).toFixed(2));
  acct.inventory.push(item.id);

  return { ok: true, balance: acct.balance };
}

function toggleEquipItem(data, guildId, userId, item) {
  const acct = getAccount(data, guildId, userId);
  if (!item || !acct.inventory.includes(item.id)) {
    return { ok: false, reason: 'not_owned' };
  }

  const slot = item.slot;
  const previousItemId = acct.equipped[slot] || null;
  if (previousItemId === item.id) {
    acct.equipped[slot] = null;
    return { ok: true, equipped: false, previousItemId };
  }

  acct.equipped[slot] = item.id;
  return { ok: true, equipped: true, previousItemId };
}

function unequipAllItems(data, guildId, userId) {
  const acct = getAccount(data, guildId, userId);
  let count = 0;
  for (const slot of Object.keys(acct.equipped)) {
    if (acct.equipped[slot]) {
      acct.equipped[slot] = null;
      count++;
    }
  }
  return count;
}

function getUserTodos(data, scopeId, userId) {
  if (!data.todos[scopeId]) {
    data.todos[scopeId] = {};
  }

  let today;
  if (scopeId !== 'dm' && data.guilds[scopeId]) {
    const cfg = getGuildConfig(data, scopeId);
    today = getStudyDayKey(new Date(), cfg.resetTime, cfg.timezone);
  } else {
    today = getDateKey();
  }

  const entry = data.todos[scopeId][userId];
  if (!entry || entry.date !== today) {
    data.todos[scopeId][userId] = {
      date: today,
      items: [],
    };
  }

  return data.todos[scopeId][userId];
}

module.exports = {
  DATA_FILE,
  DEFAULT_RESET_TIME,
  DEFAULT_TIMEZONE,
  HOURLY_REWARD_CENTS,
  EMPTY_EQUIPPED,
  isValidTime,
  isValidTimezone,
  getDateKey,
  getStudyDayKey,
  getStudyWeekKey,
  getStudyMonthKey,
  loadData,
  saveData,
  getGuildConfig,
  getActiveSessions,
  getOrCreateUserStats,
  getTodaySeconds,
  getPeriodSeconds,
  recordVcSession,
  adjustUserSeconds,
  resetGuildVcData,
  deleteMemberVcData,
  getAccount,
  awardVcMoney,
  adjustBalance,
  purchaseItem,
  toggleEquipItem,
  unequipAllItems,
  getUserTodos,
};
