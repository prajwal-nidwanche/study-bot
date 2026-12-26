require('dotenv').config();
const {
  ActionRowBuilder,
  AttachmentBuilder,
  ButtonBuilder,
  ButtonStyle,
  Client,
  ChannelType,
  EmbedBuilder,
  Events,
  GatewayIntentBits,
  InteractionContextType,
  MessageFlags,
  PermissionFlagsBits,
  REST,
  Routes,
  SlashCommandBuilder,
} = require('discord.js');
const {
  loadData,
  saveData,
  getGuildConfig,
  getActiveSessions,
  getAccount,
  getPeriodSeconds,
  getStudyWeekKey,
  getStudyMonthKey,
  recordVcSession,
} = require('./storage');
const { getItemById, formatMoneyExact } = require('./catalog');
const { syncMemberRankRoles } = require('./ranks');
const {
  handleSetupCommand,
  handleSetupInteraction,
  formatHoursMinutes,
} = require('./setup');
const {
  handleAccountCommand,
  handleEconomyAdminCommand,
  handleEconomyAdminInteraction,
  handleShopCommand,
  handleShopInteraction,
  handleVaultCommand,
  handleVaultInteraction,
} = require('./economy');
const {
  handleTodoCommand,
  handleTodoInteraction,
} = require('./todo');
const {
  renderProfileCard,
  renderLeaderboardCard,
} = require('./cards');

const token = process.env.DISCORD_TOKEN;
if (!token) {
  console.error('Missing DISCORD_TOKEN in .env file.');
  process.exit(1);
}

const data = loadData();
const activePomodoros = new Map();

const POMODORO_PRESETS = {
  '25_5_4': { label: '25/5', studyMinutes: 25, breakMinutes: 5, cycles: 4 },
  '50_10_2': { label: '50/10', studyMinutes: 50, breakMinutes: 10, cycles: 2 },
  '50_10_3': { label: '50/10', studyMinutes: 50, breakMinutes: 10, cycles: 3 },
  '45_15_2': { label: '45/15', studyMinutes: 45, breakMinutes: 15, cycles: 2 },
  '15_5_4': { label: '15/5', studyMinutes: 15, breakMinutes: 5, cycles: 4 },
};

const client = new Client({
  intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildVoiceStates],
});

const commands = [
  new SlashCommandBuilder()
    .setName('ping')
    .setDescription('Replies with Pong!'),

  new SlashCommandBuilder()
    .setName('setvc')
    .setDescription('Add a study voice channel for automatic minute tracking')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageChannels)
    .setContexts(InteractionContextType.Guild)
    .addChannelOption((option) =>
      option
        .setName('channel')
        .setDescription('Voice channel to track for study sessions')
        .addChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
        .setRequired(true)
    ),

  new SlashCommandBuilder()
    .setName('setup')
    .setDescription('Open the interactive Study Bot admin configuration panel')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),

  new SlashCommandBuilder()
    .setName('leaderboard')
    .setDescription('View the top study times in this server')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((option) =>
      option
        .setName('scope')
        .setDescription('Ranking timeframe (defaults to overall)')
        .setRequired(false)
        .addChoices(
          { name: 'Today', value: 'today' },
          { name: 'Week (Monday reset)', value: 'week' },
          { name: 'Month', value: 'month' },
          { name: 'Overall (All time)', value: 'overall' }
        )
    )
    .addIntegerOption((option) =>
      option
        .setName('page')
        .setDescription('Optional page number (10 members per page)')
        .setMinValue(1)
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('profile')
    .setDescription('Generate a crisp study profile card with stats and equipped gear')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((option) =>
      option
        .setName('member')
        .setDescription('Optional member to inspect')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('account')
    .setDescription('View your study economy balance and earnings')
    .setContexts(InteractionContextType.Guild)
    .addUserOption((option) =>
      option
        .setName('member')
        .setDescription('Optional member to inspect')
        .setRequired(false)
    ),

  new SlashCommandBuilder()
    .setName('economy_admin')
    .setDescription('Add or remove money from a member account')
    .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild)
    .setContexts(InteractionContextType.Guild),

  new SlashCommandBuilder()
    .setName('shop')
    .setDescription('Browse and buy armor, weapons/tools, the Book, and country flags')
    .setContexts(InteractionContextType.Guild)
    .addStringOption((option) =>
      option
        .setName('search')
        .setDescription('Optional search query to jump straight to country flags')
        .setRequired(false)
        .setMaxLength(50)
    ),

  new SlashCommandBuilder()
    .setName('vault')
    .setDescription('View your owned items and equip or unequip gear')
    .setContexts(InteractionContextType.Guild),

  new SlashCommandBuilder()
    .setName('pomodoro')
    .setDescription('Start or manage a Pomodoro study timer')
    .addSubcommand((sub) =>
      sub
        .setName('preset')
        .setDescription('Start a Pomodoro timer using a preset cycle')
        .addStringOption((option) =>
          option
            .setName('mode')
            .setDescription('Choose a study/break preset')
            .setRequired(true)
            .addChoices(
              { name: '25/5 (4 cycles)', value: '25_5_4' },
              { name: '50/10 (2 cycles)', value: '50_10_2' },
              { name: '50/10 (3 cycles)', value: '50_10_3' },
              { name: '45/15 (2 cycles)', value: '45_15_2' },
              { name: '15/5 (4 cycles)', value: '15_5_4' }
            )
        )
        .addIntegerOption((option) =>
          option
            .setName('cycles')
            .setDescription('Optional override for the number of cycles (1-12)')
            .setMinValue(1)
            .setMaxValue(12)
            .setRequired(false)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('custom')
        .setDescription('Start a Pomodoro timer with custom durations and cycles')
        .addIntegerOption((option) =>
          option
            .setName('study_minutes')
            .setDescription('Study duration per cycle in minutes (1-180)')
            .setMinValue(1)
            .setMaxValue(180)
            .setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName('break_minutes')
            .setDescription('Break duration per cycle in minutes (1-60)')
            .setMinValue(1)
            .setMaxValue(60)
            .setRequired(true)
        )
        .addIntegerOption((option) =>
          option
            .setName('cycles')
            .setDescription('Number of study/break cycles (1-12)')
            .setMinValue(1)
            .setMaxValue(12)
            .setRequired(true)
        )
    )
    .addSubcommand((sub) =>
      sub
        .setName('status')
        .setDescription('Check your active Pomodoro timer')
    )
    .addSubcommand((sub) =>
      sub
        .setName('stop')
        .setDescription('Stop your active Pomodoro timer')
    ),

  new SlashCommandBuilder()
    .setName('todo')
    .setDescription('Open your interactive daily study to-do list'),
].map((command) => command.toJSON());

function formatDuration(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  if (mins === 0) return `${secs}s`;
  if (secs === 0) return `${mins}m`;
  return `${mins}m ${secs}s`;
}

function flushGuildActiveSessions(guildId, now = Date.now(), onlyChannelId = null) {
  const active = getActiveSessions(data, guildId);
  const userIds = Object.keys(active);
  if (userIds.length === 0) return 0;

  let flushed = 0;
  for (const userId of userIds) {
    const session = active[userId];
    if (!session || !session.joinedAt) {
      delete active[userId];
      continue;
    }
    if (onlyChannelId && session.channelId !== onlyChannelId) {
      continue;
    }

    const result = recordVcSession(data, guildId, userId, session.joinedAt, now);
    console.log(
      `[VC] Flushed session for ${userId} in guild ${guildId}: ${formatDuration(result.elapsedSeconds)} (total: ${result.totalMinutes}m, +${formatMoneyExact(result.earnedCents)})`
    );
    delete active[userId];
    flushed++;
  }
  return flushed;
}

function reconcileVoiceSessions(readyClient) {
  const now = Date.now();
  let changed = false;

  for (const guildId of Object.keys(data.guilds)) {
    const guildConfig = getGuildConfig(data, guildId);
    const trackedVcIds = guildConfig.studyVoiceChannelIds;
    const guild = readyClient.guilds.cache.get(guildId);
    const active = getActiveSessions(data, guildId);

    if (!guild || trackedVcIds.length === 0) {
      if (Object.keys(active).length > 0) {
        data.activeVcSessions[guildId] = {};
        changed = true;
      }
      continue;
    }

    const presentMap = new Map();
    for (const vcId of trackedVcIds) {
      const channel = guild.channels.cache.get(vcId);
      if (!channel || !channel.isVoiceBased()) continue;

      for (const [memberId, member] of channel.members) {
        if (member.user.bot) continue;
        presentMap.set(memberId, {
          channelId: vcId,
          tag: member.user.tag,
          channelName: channel.name,
        });
      }
    }

    for (const [memberId, info] of presentMap.entries()) {
      if (!active[memberId] || !trackedVcIds.includes(active[memberId].channelId)) {
        active[memberId] = { joinedAt: now, channelId: info.channelId };
        changed = true;
        console.log(`[VC] Started tracking already-present member ${info.tag} in #${info.channelName}`);
      } else if (active[memberId].channelId !== info.channelId) {
        active[memberId].channelId = info.channelId;
        changed = true;
      }
    }

    for (const userId of Object.keys(active)) {
      if (!presentMap.has(userId)) {
        delete active[userId];
        changed = true;
      }
    }
  }

  if (changed) {
    saveData(data);
  }
}

async function sendPomodoroMessage(session, content, embed) {
  try {
    const channel =
      client.channels.cache.get(session.channelId) ||
      (await client.channels.fetch(session.channelId));
    if (!channel || !channel.isTextBased()) {
      console.warn(`[Pomodoro] Channel ${session.channelId} is unavailable for user ${session.userId}`);
      return false;
    }

    await channel.send({
      content,
      embeds: embed ? [embed] : undefined,
      allowedMentions: { users: [session.userId] },
    });
    return true;
  } catch (error) {
    console.error(`[Pomodoro] Failed to send message for user ${session.userId}:`, error);
    return false;
  }
}

function scheduleNextPomodoroPhase(session) {
  const durationMinutes =
    session.phase === 'study' ? session.studyMinutes : session.breakMinutes;
  const delayMs = durationMinutes * 60 * 1000;
  session.phaseEndsAt = Date.now() + delayMs;

  session.timeout = setTimeout(async () => {
    const current = activePomodoros.get(session.userId);
    if (current !== session) return;

    if (session.phase === 'study') {
      session.phase = 'break';
      const breakEndUnix = Math.floor((Date.now() + session.breakMinutes * 60 * 1000) / 1000);
      const embed = new EmbedBuilder()
        .setColor(0x57f287)
        .setTitle(`Break Time — Cycle ${session.currentCycle}/${session.totalCycles}`)
        .setDescription(
          `Study session **#${session.currentCycle}** complete!\nTake a **${session.breakMinutes}-minute** break. Ends <t:${breakEndUnix}:R>.`
        );

      const sent = await sendPomodoroMessage(
        session,
        `<@${session.userId}> Study session **#${session.currentCycle}** finished! Time for a **${session.breakMinutes}m** break.`,
        embed
      );
      if (!sent) {
        activePomodoros.delete(session.userId);
        return;
      }

      if (activePomodoros.get(session.userId) === session) {
        scheduleNextPomodoroPhase(session);
      }
      return;
    }

    if (session.currentCycle >= session.totalCycles) {
      activePomodoros.delete(session.userId);
      const totalStudy = session.studyMinutes * session.totalCycles;
      const totalBreak = session.breakMinutes * session.totalCycles;
      const embed = new EmbedBuilder()
        .setColor(0x5865f2)
        .setTitle('Pomodoro Complete!')
        .setDescription(
          `You finished all **${session.totalCycles}** cycle(s) (**${totalStudy}m** study, **${totalBreak}m** break). Great work!`
        );

      await sendPomodoroMessage(
        session,
        `<@${session.userId}> Break finished — all **${session.totalCycles}** Pomodoro cycle(s) are complete!`,
        embed
      );
      return;
    }

    session.currentCycle += 1;
    session.phase = 'study';
    const studyEndUnix = Math.floor((Date.now() + session.studyMinutes * 60 * 1000) / 1000);
    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle(`Study Time — Cycle ${session.currentCycle}/${session.totalCycles}`)
      .setDescription(
        `Break is over! Focus for **${session.studyMinutes} minute(s)**. Ends <t:${studyEndUnix}:R>.`
      );

    const sent = await sendPomodoroMessage(
      session,
      `<@${session.userId}> Break is over! Starting study cycle **${session.currentCycle}/${session.totalCycles}** (**${session.studyMinutes}m**).`,
      embed
    );
    if (!sent) {
      activePomodoros.delete(session.userId);
      return;
    }

    if (activePomodoros.get(session.userId) === session) {
      scheduleNextPomodoroPhase(session);
    }
  }, delayMs);
}

async function handleSetVc(interaction) {
  if (!interaction.guild) {
    await interaction.reply({
      content: 'This command can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const channel = interaction.options.getChannel('channel', true);
  const guildId = interaction.guild.id;
  const guildConfig = getGuildConfig(data, guildId);
  const now = Date.now();

  const alreadyTracked = guildConfig.studyVoiceChannelIds.includes(channel.id);
  if (!alreadyTracked) {
    guildConfig.studyVoiceChannelIds.push(channel.id);
  }

  const active = getActiveSessions(data, guildId);
  let startedTracking = 0;
  if (channel.members) {
    for (const [memberId, member] of channel.members) {
      if (member.user.bot) continue;
      if (!active[memberId]) {
        active[memberId] = { joinedAt: now, channelId: channel.id };
        startedTracking++;
      }
    }
  }

  saveData(data);

  const lines = [
    alreadyTracked
      ? `<#${channel.id}> is already tracked as a study voice channel.`
      : `Added <#${channel.id}> to tracked study voice channels.`,
    `Currently tracking **${guildConfig.studyVoiceChannelIds.length}** channel(s): ${guildConfig.studyVoiceChannelIds.map((id) => `<#${id}>`).join(', ')}`,
    'Manage tracked VCs anytime with `/setup`.',
  ];
  if (startedTracking > 0) {
    lines.push(`Started tracking **${startedTracking}** member(s) already in <#${channel.id}>.`);
  }

  await interaction.reply({ content: lines.join('\n') });
}

async function handleProfileCommand(interaction) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/profile` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.deferReply();

  try {
    const guild = interaction.guild;
    const guildId = guild.id;
    const cfg = getGuildConfig(data, guildId);
    const targetUser = interaction.options.getUser('member') || interaction.user;
    const member =
      guild.members.cache.get(targetUser.id) ||
      (await guild.members.fetch(targetUser.id).catch(() => null));

    const stats = data.vcStats[guildId]?.[targetUser.id] || null;
    const activeSession = data.activeVcSessions[guildId]?.[targetUser.id] || null;
    const now = Date.now();
    const liveSecs = activeSession?.joinedAt
      ? Math.max(0, Math.floor((now - activeSession.joinedAt) / 1000))
      : 0;

    const periods = {
      today: getPeriodSeconds(stats, 'today', cfg, now) + liveSecs,
      week: getPeriodSeconds(stats, 'week', cfg, now) + liveSecs,
      month: getPeriodSeconds(stats, 'month', cfg, now) + liveSecs,
      overall: getPeriodSeconds(stats, 'overall', cfg, now) + liveSecs,
    };

    const acct = getAccount(data, guildId, targetUser.id);

    // Include live unbanked cents? Keep displayed balance exact as banked balance for consistency
    const sortedLevels = [...(cfg.levels || [])].sort((a, b) => a.hours - b.hours);
    const overallHours = periods.overall / 3600;
    let currentLevel = null;
    let nextLevel = null;

    for (const lvl of sortedLevels) {
      if (overallHours >= lvl.hours) {
        currentLevel = lvl;
      } else if (!nextLevel) {
        nextLevel = lvl;
      }
    }

    const resolveRoleName = (roleId) => {
      const role = guild.roles.cache.get(roleId);
      return role ? role.name : `${roleId}`;
    };

    const rankLabel = currentLevel
      ? `${resolveRoleName(currentLevel.roleId)}`
      : 'Unranked';

    let nextRankLabel;
    let nextRankProgress;
    if (sortedLevels.length === 0) {
      nextRankLabel = 'No rank levels configured yet';
      nextRankProgress = 0;
    } else if (nextLevel) {
      const prevHours = currentLevel ? currentLevel.hours : 0;
      const span = Math.max(0.01, nextLevel.hours - prevHours);
      nextRankProgress = Math.max(0, Math.min(1, (overallHours - prevHours) / span));
      nextRankLabel = `Next: ${resolveRoleName(nextLevel.roleId)}  (${overallHours.toFixed(1)}h / ${nextLevel.hours}h)`;
    } else {
      nextRankLabel = `Max rank reached (${currentLevel.hours}h+)`;
      nextRankProgress = 1;
    }

    const equippedItems = {};
    for (const [slot, itemId] of Object.entries(acct.equipped || {})) {
      equippedItems[slot] = itemId ? getItemById(itemId) : null;
    }

    const png = await renderProfileCard({
      username: member?.displayName || targetUser.globalName || targetUser.username,
      avatarUrl: (member || targetUser).displayAvatarURL({ extension: 'png', size: 256 }),
      balanceCents: acct.balanceCents,
      rankLabel,
      nextRankLabel,
      nextRankProgress,
      periods,
      equippedItems,
      serverName: guild.name,
      resetInfo: `RESET ${cfg.resetTime} ${cfg.timezone}`,
      isLive: Boolean(activeSession?.joinedAt),
    });

    const attachment = new AttachmentBuilder(png, { name: 'profile.png' });
    await interaction.editReply({ files: [attachment] });
  } catch (error) {
    console.error('[/profile] Failed to render profile card:', error);
    await interaction.editReply({
      content: 'Could not generate your profile card right now. Please try again.',
    }).catch(() => {});
  }
}

async function resolveMemberDisplay(guild, userId) {
  const cachedMember = guild.members.cache.get(userId);
  if (cachedMember) {
    return {
      name: cachedMember.displayName || cachedMember.user.username,
      avatarUrl: cachedMember.displayAvatarURL({ extension: 'png', size: 128 }),
    };
  }
  const fetchedMember = await guild.members.fetch(userId).catch(() => null);
  if (fetchedMember) {
    return {
      name: fetchedMember.displayName || fetchedMember.user.username,
      avatarUrl: fetchedMember.displayAvatarURL({ extension: 'png', size: 128 }),
    };
  }
  const user =
    client.users.cache.get(userId) ||
    (await client.users.fetch(userId).catch(() => null));
  if (user) {
    return {
      name: user.globalName || user.username,
      avatarUrl: user.displayAvatarURL({ extension: 'png', size: 128 }),
    };
  }
  return { name: `User ${userId.slice(-4)}`, avatarUrl: null };
}

const LEADERBOARD_PAGE_SIZE = 10;

async function buildLeaderboardPayload(guild, scope = 'overall', requestedPage = 1) {
  const guildId = guild.id;
  const cfg = getGuildConfig(data, guildId);
  const now = Date.now();
  const date = new Date(now);
  const guildStats = data.vcStats[guildId] || {};
  const active = data.activeVcSessions[guildId] || {};

  const totals = new Map();
  for (const [userId, stats] of Object.entries(guildStats)) {
    const secs = getPeriodSeconds(stats, scope, cfg, now);
    if (secs > 0) totals.set(userId, secs);
  }

  // Include live active VC sessions so rankings stay accurate in real time
  for (const [userId, session] of Object.entries(active)) {
    if (!session?.joinedAt) continue;
    const liveSecs = Math.max(0, Math.floor((now - session.joinedAt) / 1000));
    if (liveSecs > 0) {
      totals.set(userId, (totals.get(userId) || 0) + liveSecs);
    }
  }

  const allSorted = Array.from(totals.entries()).sort((a, b) => b[1] - a[1]);
  const totalMembers = allSorted.length;
  const totalPages = Math.max(1, Math.ceil(totalMembers / LEADERBOARD_PAGE_SIZE));
  const safePage = Math.max(1, Math.min(Number(requestedPage) || 1, totalPages));
  const startIndex = (safePage - 1) * LEADERBOARD_PAGE_SIZE;
  const pageSlice = allSorted.slice(startIndex, startIndex + LEADERBOARD_PAGE_SIZE);
  const topSeconds = allSorted.length > 0 ? allSorted[0][1] : 1;

  const entries = await Promise.all(
    pageSlice.map(async ([userId, secs]) => {
      const info = await resolveMemberDisplay(guild, userId);
      return {
        userId,
        name: info.name,
        avatarUrl: info.avatarUrl,
        seconds: secs,
        isLive: Boolean(active[userId]?.joinedAt),
      };
    })
  );

  let subtitle;
  if (scope === 'today') {
    subtitle = `Daily reset at ${cfg.resetTime} ${cfg.timezone}`;
  } else if (scope === 'week') {
    subtitle = `Since Mon ${getStudyWeekKey(date, cfg.resetTime, cfg.timezone)}`;
  } else if (scope === 'month') {
    subtitle = `Month of ${getStudyMonthKey(date, cfg.resetTime, cfg.timezone)}`;
  } else {
    subtitle = 'All-Time Rankings';
  }

  const png = await renderLeaderboardCard({
    scope,
    subtitle,
    serverName: guild.name,
    resetInfo: `Reset: ${cfg.resetTime} (${cfg.timezone})`,
    entries,
    page: safePage,
    totalPages,
    totalMembers,
    startRank: startIndex + 1,
    topSeconds,
  });

  const attachment = new AttachmentBuilder(png, {
    name: `leaderboard-${scope}-p${safePage}.png`,
  });

  const tabRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('lb:scope:today:1')
      .setLabel('Today')
      .setStyle(scope === 'today' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('lb:scope:week:1')
      .setLabel('Week')
      .setStyle(scope === 'week' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('lb:scope:month:1')
      .setLabel('Month')
      .setStyle(scope === 'month' ? ButtonStyle.Primary : ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId('lb:scope:overall:1')
      .setLabel('Overall')
      .setStyle(scope === 'overall' ? ButtonStyle.Primary : ButtonStyle.Secondary)
  );

  const pageRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`lb:page:${scope}:${safePage - 1}`)
      .setLabel('Previous')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage <= 1),
    new ButtonBuilder()
      .setCustomId('lb:noop')
      .setLabel(`Page ${safePage} / ${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`lb:page:${scope}:${safePage + 1}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(safePage >= totalPages)
  );

  return {
    files: [attachment],
    embeds: [],
    attachments: [],
    components: [tabRow, pageRow],
  };
}

async function handleLeaderboard(interaction) {
  if (!interaction.guild) {
    await interaction.reply({
      content: 'This command can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const cfg = getGuildConfig(data, interaction.guild.id);
  if (!cfg.leaderboardEnabled) {
    await interaction.reply({
      content: 'The leaderboard is currently **disabled** on this server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const scope = interaction.options.getString('scope') || 'overall';
  const page = interaction.options.getInteger('page') || 1;
  await interaction.deferReply();

  try {
    const payload = await buildLeaderboardPayload(interaction.guild, scope, page);
    await interaction.editReply(payload);
  } catch (error) {
    console.error('[/leaderboard] Failed to render leaderboard card:', error);
    await interaction.editReply({
      content: 'Could not generate the leaderboard image right now. Please try again.',
    }).catch(() => {});
  }
}

async function handleLeaderboardInteraction(interaction) {
  if (!interaction.isButton() || !interaction.customId?.startsWith('lb:')) return false;

  if (!interaction.guild) {
    await interaction.reply({
      content: 'This leaderboard only works inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const cfg = getGuildConfig(data, interaction.guild.id);
  if (!cfg.leaderboardEnabled) {
    await interaction.reply({
      content: 'The leaderboard is currently **disabled** on this server.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const parts = interaction.customId.split(':');
  let scope = 'overall';
  let page = 1;

  if (parts.length >= 4 && (parts[1] === 'scope' || parts[1] === 'page')) {
    scope = parts[2];
    page = Number(parts[3]) || 1;
  } else {
    // Backward compatibility for older leaderboard messages (lb:today, lb:week, etc.)
    scope = parts[1] || 'overall';
    page = 1;
  }

  await interaction.deferUpdate();

  try {
    const payload = await buildLeaderboardPayload(interaction.guild, scope, page);
    await interaction.editReply(payload);
  } catch (error) {
    console.error('[lb] Failed to render leaderboard tab/page:', error);
    await interaction.followUp({
      content: 'Could not refresh the leaderboard image right now.',
      flags: MessageFlags.Ephemeral,
    }).catch(() => {});
  }
  return true;
}

async function handlePomodoro(interaction) {
  const sub = interaction.options.getSubcommand();
  const userId = interaction.user.id;

  if (sub === 'stop') {
    const existing = activePomodoros.get(userId);
    if (!existing) {
      await interaction.reply({
        content: 'You do not have an active Pomodoro timer.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    clearTimeout(existing.timeout);
    activePomodoros.delete(userId);
    await interaction.reply({
      content: `Stopped your Pomodoro timer (Cycle ${existing.currentCycle}/${existing.totalCycles}, ${existing.phase} phase).`,
    });
    return;
  }

  if (sub === 'status') {
    const existing = activePomodoros.get(userId);
    if (!existing) {
      await interaction.reply({
        content: 'You do not have an active Pomodoro timer. Start one with `/pomodoro preset` or `/pomodoro custom`.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const endUnix = Math.floor(existing.phaseEndsAt / 1000);
    const phaseLabel = existing.phase === 'study' ? 'Study' : 'Break';
    const embed = new EmbedBuilder()
      .setColor(existing.phase === 'study' ? 0xfee75c : 0x57f287)
      .setTitle('Active Pomodoro Timer')
      .addFields(
        { name: 'Phase', value: phaseLabel, inline: true },
        { name: 'Cycle', value: `${existing.currentCycle}/${existing.totalCycles}`, inline: true },
        { name: 'Schedule', value: `${existing.studyMinutes}m study / ${existing.breakMinutes}m break`, inline: true },
        { name: 'Ends', value: `<t:${endUnix}:R> (<t:${endUnix}:T>)`, inline: false }
      );

    await interaction.reply({ embeds: [embed] });
    return;
  }

  if (activePomodoros.has(userId)) {
    await interaction.reply({
      content: 'You already have a Pomodoro timer running! Use `/pomodoro status` to view it or `/pomodoro stop` to cancel it first.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  let studyMinutes;
  let breakMinutes;
  let totalCycles;

  if (sub === 'preset') {
    const mode = interaction.options.getString('mode', true);
    const preset = POMODORO_PRESETS[mode];
    if (!preset) {
      await interaction.reply({
        content: 'Invalid Pomodoro preset selected.',
        flags: MessageFlags.Ephemeral,
      });
      return;
    }
    studyMinutes = preset.studyMinutes;
    breakMinutes = preset.breakMinutes;
    totalCycles = interaction.options.getInteger('cycles') ?? preset.cycles;
  } else {
    studyMinutes = interaction.options.getInteger('study_minutes', true);
    breakMinutes = interaction.options.getInteger('break_minutes', true);
    totalCycles = interaction.options.getInteger('cycles', true);
  }

  const session = {
    userId,
    guildId: interaction.guildId || null,
    channelId: interaction.channelId,
    studyMinutes,
    breakMinutes,
    currentCycle: 1,
    totalCycles,
    phase: 'study',
    phaseEndsAt: 0,
    timeout: null,
  };

  activePomodoros.set(userId, session);
  scheduleNextPomodoroPhase(session);

  const endUnix = Math.floor(session.phaseEndsAt / 1000);
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Pomodoro Started')
    .setDescription(`Focus for **${studyMinutes} minute(s)**! I'll ping you here at the end of every study and break phase.`)
    .addFields(
      { name: 'Schedule', value: `${studyMinutes}m study / ${breakMinutes}m break`, inline: true },
      { name: 'Cycles', value: `${totalCycles}`, inline: true },
      { name: 'Cycle 1 Ends', value: `<t:${endUnix}:R>`, inline: true }
    );

  await interaction.reply({ embeds: [embed] });
}

client.once(Events.ClientReady, async (readyClient) => {
  console.log(`Logged in as ${readyClient.user.tag}`);

  reconcileVoiceSessions(readyClient);

  try {
    const rest = new REST().setToken(token);
    await rest.put(Routes.applicationCommands(readyClient.user.id), {
      body: commands,
    });
    console.log(
      'Registered slash commands: /ping, /setvc, /setup, /leaderboard, /profile, /account, /economy_admin, /shop, /vault, /pomodoro, /todo'
    );
  } catch (error) {
    console.error('Failed to register slash commands:', error);
  }
});

client.on(Events.VoiceStateUpdate, async (oldState, newState) => {
  const member = newState.member || oldState.member;
  if (!member || member.user?.bot) return;

  const guild = newState.guild || oldState.guild;
  if (!guild) return;

  const guildId = guild.id;
  const guildConfig = data.guilds[guildId];
  const trackedIds = guildConfig?.studyVoiceChannelIds || [];
  if (trackedIds.length === 0) return;

  const wasInStudy = trackedIds.includes(oldState.channelId);
  const isInStudy = trackedIds.includes(newState.channelId);
  const active = getActiveSessions(data, guildId);
  const now = Date.now();

  if (wasInStudy && isInStudy) {
    if (oldState.channelId !== newState.channelId && active[member.id]) {
      active[member.id].channelId = newState.channelId;
      saveData(data);
    }
    return;
  }

  if (!wasInStudy && isInStudy) {
    active[member.id] = { joinedAt: now, channelId: newState.channelId };
    saveData(data);
    console.log(`[VC] ${member.user.tag} joined study VC in ${guild.name}`);
    return;
  }

  if (wasInStudy && !isInStudy) {
    const session = active[member.id];
    if (!session) return;

    const result = recordVcSession(data, guildId, member.id, session.joinedAt, now);
    delete active[member.id];
    saveData(data);
    console.log(
      `[VC] ${member.user.tag} left study VC in ${guild.name}: +${formatDuration(result.elapsedSeconds)} (today: ${result.todayMinutes}m, total: ${result.totalMinutes}m, +${formatMoneyExact(result.earnedCents)})`
    );

    try {
      const roleRes = await syncMemberRankRoles(
        guild,
        member,
        result.totalSeconds,
        getGuildConfig(data, guildId)
      );
      if (roleRes.assigned.length > 0) {
        console.log(
          `[Ranks] Assigned ${roleRes.assigned.length} role(s) to ${member.user.tag} in ${guild.name}`
        );
      }
      if (roleRes.errors.length > 0) {
        console.warn(
          `[Ranks] Warnings for ${member.user.tag} in ${guild.name}: ${roleRes.errors.join(' | ')}`
        );
      }
    } catch (error) {
      console.error(`[Ranks] Unexpected error syncing roles for ${member.user.tag}:`, error);
    }
  }
});

client.on(Events.InteractionCreate, async (interaction) => {
  try {
    if (interaction.isMessageComponent() || interaction.isModalSubmit()) {
      const handled =
        (await handleSetupInteraction(interaction, data, (guildId, channelId) =>
          flushGuildActiveSessions(guildId, Date.now(), channelId)
        )) ||
        (await handleEconomyAdminInteraction(interaction, data)) ||
        (await handleShopInteraction(interaction, data)) ||
        (await handleVaultInteraction(interaction, data)) ||
        (await handleTodoInteraction(interaction, data)) ||
        (await handleLeaderboardInteraction(interaction));
      if (handled) return;
      return;
    }

    if (!interaction.isChatInputCommand()) return;

    switch (interaction.commandName) {
      case 'ping':
        await interaction.reply('Pong!');
        break;
      case 'setvc':
        await handleSetVc(interaction);
        break;
      case 'setup':
        await handleSetupCommand(interaction, data);
        break;
      case 'leaderboard':
        await handleLeaderboard(interaction);
        break;
      case 'profile':
        await handleProfileCommand(interaction);
        break;
      case 'account':
        await handleAccountCommand(interaction, data);
        break;
      case 'economy_admin':
        await handleEconomyAdminCommand(interaction, data);
        break;
      case 'shop':
        await handleShopCommand(interaction, data);
        break;
      case 'vault':
        await handleVaultCommand(interaction, data);
        break;
      case 'pomodoro':
        await handlePomodoro(interaction);
        break;
      case 'todo':
        await handleTodoCommand(interaction, data);
        break;
      default:
        break;
    }
  } catch (error) {
    console.error(`Error handling interaction ${interaction.commandName || interaction.customId}:`, error);
    const reply = {
      content: 'Something went wrong while running that action.',
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
  }
});

client.on(Events.Error, (error) => {
  console.error('Discord client error:', error);
});

let shuttingDown = false;
function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`Received ${signal}, saving active VC sessions and shutting down...`);

  const now = Date.now();
  for (const guildId of Object.keys(data.activeVcSessions)) {
    flushGuildActiveSessions(guildId, now);
  }
  saveData(data);

  for (const session of activePomodoros.values()) {
    clearTimeout(session.timeout);
  }
  activePomodoros.clear();

  client.destroy();
  process.exit(0);
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

client.login(token);
