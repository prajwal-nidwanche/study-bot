const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ChannelSelectMenuBuilder,
  ChannelType,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  RoleSelectMenuBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const {
  isValidTime,
  isValidTimezone,
  saveData,
  getGuildConfig,
  getActiveSessions,
  getTodaySeconds,
  adjustUserSeconds,
  resetGuildVcData,
  deleteMemberVcData,
} = require('./storage');
const {
  syncMemberRankRoles,
  syncAllEligibleMembersForGuild,
} = require('./ranks');

function formatHoursMinutes(totalSeconds) {
  const secs = Math.max(0, Math.floor(totalSeconds || 0));
  const hours = Math.floor(secs / 3600);
  const mins = Math.floor((secs % 3600) / 60);
  if (hours === 0) return `${mins}m`;
  if (mins === 0) return `${hours}h`;
  return `${hours}h ${mins}m`;
}

function buildSectionMenu(activeSection = null) {
  const options = [
    new StringSelectMenuOptionBuilder()
      .setLabel('1. Setup')
      .setDescription('Add or remove tracked study voice channels')
      .setValue('setup')
      .setDefault(activeSection === 'setup'),
    new StringSelectMenuOptionBuilder()
      .setLabel('2. Ranks')
      .setDescription('Configure automatic study-hour role levels')
      .setValue('ranks')
      .setDefault(activeSection === 'ranks'),
    new StringSelectMenuOptionBuilder()
      .setLabel('3. Leaderboard')
      .setDescription('Enable or disable /leaderboard for this server')
      .setValue('leaderboard')
      .setDefault(activeSection === 'leaderboard'),
    new StringSelectMenuOptionBuilder()
      .setLabel('4. Settings')
      .setDescription('Daily reset time, timezone, and wipe server data')
      .setValue('settings')
      .setDefault(activeSection === 'settings'),
    new StringSelectMenuOptionBuilder()
      .setLabel('5. Edit Profiles')
      .setDescription("Add, remove, or delete a member's study hours")
      .setValue('profiles')
      .setDefault(activeSection === 'profiles'),
  ];

  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('setup:menu')
      .setPlaceholder('Choose a configuration section...')
      .addOptions(options)
  );
}

function getGuildSummary(data, guildId, cfg) {
  const guildStats = data.vcStats[guildId] || {};
  const members = Object.keys(guildStats).length;
  const totalSeconds = Object.values(guildStats).reduce(
    (sum, s) => sum + (s?.totalSeconds || 0),
    0
  );
  return { members, totalSeconds };
}

function renderOverview(data, guild) {
  const cfg = getGuildConfig(data, guild.id);
  const { members, totalSeconds } = getGuildSummary(data, guild.id, cfg);

  const vcText =
    cfg.studyVoiceChannelIds.length > 0
      ? cfg.studyVoiceChannelIds.map((id) => `<#${id}>`).join(', ')
      : 'None';

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('The Study Bot — Admin Setup')
    .setDescription('Use the dropdown menu below to configure this server.')
    .addFields(
      { name: 'Tracked Study VCs', value: vcText, inline: false },
      { name: 'Rank Levels', value: `${cfg.levels.length} configured`, inline: true },
      {
        name: 'Leaderboard',
        value: cfg.leaderboardEnabled ? '🟢 Enabled' : '🔴 Disabled',
        inline: true,
      },
      {
        name: 'Daily Reset',
        value: `\`${cfg.resetTime}\` (${cfg.timezone})`,
        inline: true,
      },
      {
        name: 'Tracked Data',
        value: `${members} member(s) • ${formatHoursMinutes(totalSeconds)} total`,
        inline: false,
      }
    );

  return { embeds: [embed], components: [buildSectionMenu(null)] };
}

function renderSetupSection(data, guild, notice = null) {
  const cfg = getGuildConfig(data, guild.id);
  const vcLines =
    cfg.studyVoiceChannelIds.length > 0
      ? cfg.studyVoiceChannelIds.map((id, i) => `${i + 1}. <#${id}>`).join('\n')
      : '*No study voice channels tracked yet. Click **Add VC** to start.*';

  const description = notice ? `${notice}\n\n${vcLines}` : vcLines;

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('1. Setup — Tracked Study VCs')
    .setDescription(description.slice(0, 4096))
    .setFooter({ text: `${cfg.studyVoiceChannelIds.length} voice channel(s) tracked` });

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:vc:add')
      .setLabel('Add VC')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('setup:vc:remove')
      .setLabel('Remove VC')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(cfg.studyVoiceChannelIds.length === 0)
  );

  return { embeds: [embed], components: [buildSectionMenu('setup'), buttonRow] };
}

function renderRanksSection(data, guild, notice = null) {
  const cfg = getGuildConfig(data, guild.id);
  const levelLines =
    cfg.levels.length > 0
      ? cfg.levels
          .map((lvl, i) => `${i + 1}. **${lvl.hours}h** → <@&${lvl.roleId}>`)
          .join('\n')
      : '*No rank levels configured yet. Click **Add Level** to create one.*';

  const description =
    (notice ? `${notice}\n\n` : '') +
    `When a member's total VC study hours reach a level's requirement, the role is assigned automatically.\n\n${levelLines}`;

  const embed = new EmbedBuilder()
    .setColor(0xfee75c)
    .setTitle('2. Ranks — Study-Hour Roles')
    .setDescription(description.slice(0, 4096))
    .setFooter({ text: `${cfg.levels.length} level(s) configured` });

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:ranks:add')
      .setLabel('Add Level')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('setup:ranks:delete')
      .setLabel('Delete Level')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(cfg.levels.length === 0)
  );

  return { embeds: [embed], components: [buildSectionMenu('ranks'), buttonRow] };
}

function renderLeaderboardSection(data, guild, notice = null) {
  const cfg = getGuildConfig(data, guild.id);
  const statusText = cfg.leaderboardEnabled
    ? '🟢 **Enabled** — Members can run `/leaderboard`.'
    : '🔴 **Disabled** — `/leaderboard` is turned off for this server.';

  const embed = new EmbedBuilder()
    .setColor(cfg.leaderboardEnabled ? 0x57f287 : 0xed4245)
    .setTitle('3. Leaderboard')
    .setDescription(notice ? `${notice}\n\n${statusText}` : statusText);

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:lb:enable')
      .setLabel('Enable')
      .setStyle(ButtonStyle.Success)
      .setDisabled(cfg.leaderboardEnabled),
    new ButtonBuilder()
      .setCustomId('setup:lb:disable')
      .setLabel('Disable')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(!cfg.leaderboardEnabled)
  );

  return {
    embeds: [embed],
    components: [buildSectionMenu('leaderboard'), buttonRow],
  };
}

function renderSettingsSection(data, guild, notice = null) {
  const cfg = getGuildConfig(data, guild.id);
  const { members, totalSeconds } = getGuildSummary(data, guild.id, cfg);

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('4. Settings')
    .setDescription(
      notice || 'Configure when daily study stats and to-do lists reset, or wipe all server study hours.'
    )
    .addFields(
      { name: 'Daily Reset Time', value: `\`${cfg.resetTime}\` (24-hour)`, inline: true },
      { name: 'Timezone', value: `\`${cfg.timezone}\``, inline: true },
      {
        name: 'Server Study Data',
        value: `${members} member(s) • ${formatHoursMinutes(totalSeconds)} total`,
        inline: false,
      }
    );

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('setup:settings:reset_modal_btn')
      .setLabel('Set Reset Time & Timezone')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId('setup:settings:delete_prompt')
      .setLabel('Delete Data')
      .setStyle(ButtonStyle.Danger)
  );

  return {
    embeds: [embed],
    components: [buildSectionMenu('settings'), buttonRow],
  };
}

function renderProfilesSection(data, guild, targetUserId = null, notice = null) {
  const cfg = getGuildConfig(data, guild.id);
  const userSelectRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId('setup:profiles:select_user')
      .setPlaceholder('Select a server member...')
      .setMinValues(1)
      .setMaxValues(1)
  );

  const components = [buildSectionMenu('profiles'), userSelectRow];

  if (!targetUserId) {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('5. Edit Profiles')
      .setDescription(
        notice || 'Pick a server member from the dropdown below to add hours, remove hours, or delete their study data.'
      );
    return { embeds: [embed], components };
  }

  const stats = data.vcStats[guild.id]?.[targetUserId] || null;
  const totalSeconds = stats?.totalSeconds || 0;
  const todaySeconds = getTodaySeconds(stats, cfg);
  const sessions = stats?.sessions || 0;

  const unlockedRoles = cfg.levels
    .filter((lvl) => totalSeconds >= lvl.hours * 3600)
    .map((lvl) => `<@&${lvl.roleId}>`);

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('5. Edit Profiles')
    .setDescription(
      `${notice ? `${notice}\n\n` : ''}Editing profile for <@${targetUserId}>`
    )
    .addFields(
      { name: 'Total Study Time', value: formatHoursMinutes(totalSeconds), inline: true },
      { name: 'Today', value: formatHoursMinutes(todaySeconds), inline: true },
      { name: 'Sessions', value: `${sessions}`, inline: true },
      {
        name: 'Eligible Rank Roles',
        value: unlockedRoles.length > 0 ? unlockedRoles.join(', ') : 'None yet',
        inline: false,
      }
    );

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`setup:profiles:add:${targetUserId}`)
      .setLabel('Add Hours')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`setup:profiles:remove:${targetUserId}`)
      .setLabel('Remove Hours')
      .setStyle(ButtonStyle.Primary),
    new ButtonBuilder()
      .setCustomId(`setup:profiles:delete_prompt:${targetUserId}`)
      .setLabel('Delete Member Data')
      .setStyle(ButtonStyle.Danger)
  );

  components.push(actionRow);
  return { embeds: [embed], components };
}

function renderSection(section, data, guild, notice = null) {
  switch (section) {
    case 'setup':
      return renderSetupSection(data, guild, notice);
    case 'ranks':
      return renderRanksSection(data, guild, notice);
    case 'leaderboard':
      return renderLeaderboardSection(data, guild, notice);
    case 'settings':
      return renderSettingsSection(data, guild, notice);
    case 'profiles':
      return renderProfilesSection(data, guild, null, notice);
    default:
      return renderOverview(data, guild);
  }
}

async function handleSetupCommand(interaction, data) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/setup` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: 'You need the **Manage Server** permission to use `/setup`.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.reply(renderOverview(data, interaction.guild));
}

async function updateAfterModal(interaction, payload) {
  if (interaction.deferred) {
    await interaction.editReply(payload);
  } else if (interaction.isFromMessage()) {
    await interaction.update(payload);
  } else {
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
}

function parsePositiveHours(rawValue) {
  const num = Number(String(rawValue).trim());
  if (!Number.isFinite(num) || num <= 0 || num > 100000) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

async function handleSetupInteraction(interaction, data, flushChannelSessions) {
  if (!interaction.customId?.startsWith('setup:')) return false;

  if (!interaction.guild) {
    await interaction.reply({
      content: 'This setup panel only works inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: 'You need the **Manage Server** permission to use this panel.',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const guild = interaction.guild;
  const guildId = guild.id;
  const cfg = getGuildConfig(data, guildId);
  const cid = interaction.customId;

  // Main dropdown menu
  if (interaction.isStringSelectMenu() && cid === 'setup:menu') {
    const selected = interaction.values[0];
    await interaction.update(renderSection(selected, data, guild));
    return true;
  }

  // ── 1. SETUP (Tracked VCs) ─────────────────────────────────────────────────
  if (interaction.isButton() && cid === 'setup:vc:add') {
    const selectRow = new ActionRowBuilder().addComponents(
      new ChannelSelectMenuBuilder()
        .setCustomId('setup:vc:add_select')
        .setPlaceholder('Select a voice channel to track...')
        .setChannelTypes(ChannelType.GuildVoice, ChannelType.GuildStageVoice)
        .setMinValues(1)
        .setMaxValues(1)
    );
    const backRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:vc:back')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
    );
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Add Study Voice Channel')
      .setDescription('Choose a voice channel below to add it to the tracked study VCs list.');
    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('setup'), selectRow, backRow],
    });
    return true;
  }

  if (interaction.isButton() && cid === 'setup:vc:back') {
    await interaction.update(renderSetupSection(data, guild));
    return true;
  }

  if (interaction.isChannelSelectMenu() && cid === 'setup:vc:add_select') {
    const channelId = interaction.values[0];
    if (cfg.studyVoiceChannelIds.includes(channelId)) {
      await interaction.update(
        renderSetupSection(data, guild, `ℹ️ <#${channelId}> is already being tracked.`)
      );
      return true;
    }

    cfg.studyVoiceChannelIds.push(channelId);
    const channel = guild.channels.cache.get(channelId);
    const active = getActiveSessions(data, guildId);
    const now = Date.now();
    let startedCount = 0;

    if (channel && channel.isVoiceBased()) {
      for (const [memberId, member] of channel.members) {
        if (member.user.bot) continue;
        if (!active[memberId]) {
          active[memberId] = { joinedAt: now, channelId };
          startedCount++;
        }
      }
    }

    saveData(data);
    const extra =
      startedCount > 0 ? ` Started tracking **${startedCount}** member(s) already inside.` : '';
    await interaction.update(
      renderSetupSection(data, guild, `✅ Added <#${channelId}> to tracked study VCs.${extra}`)
    );
    return true;
  }

  if (interaction.isButton() && cid === 'setup:vc:remove') {
    if (cfg.studyVoiceChannelIds.length === 0) {
      await interaction.update(renderSetupSection(data, guild, 'ℹ️ No study VCs to remove.'));
      return true;
    }

    const options = cfg.studyVoiceChannelIds.slice(0, 25).map((id) => {
      const ch = guild.channels.cache.get(id);
      return new StringSelectMenuOptionBuilder()
        .setLabel((ch ? `#${ch.name}` : `Deleted channel (${id})`).slice(0, 100))
        .setDescription(`ID: ${id}`)
        .setValue(id);
    });

    const selectRow = new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('setup:vc:remove_select')
        .setPlaceholder('Select a voice channel to remove...')
        .addOptions(options)
    );
    const backRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:vc:back')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
    );

    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle('Remove Study Voice Channel')
      .setDescription('Select a tracked voice channel below to stop tracking it. Active sessions in that channel will be saved first.');
    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('setup'), selectRow, backRow],
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && cid === 'setup:vc:remove_select') {
    const channelId = interaction.values[0];
    const flushed = flushChannelSessions(guildId, channelId);
    cfg.studyVoiceChannelIds = cfg.studyVoiceChannelIds.filter((id) => id !== channelId);
    saveData(data);

    const extra = flushed > 0 ? ` Saved **${flushed}** active session(s).` : '';
    await interaction.update(
      renderSetupSection(data, guild, `🗑️ Removed <#${channelId}> from tracked study VCs.${extra}`)
    );
    return true;
  }

  // ── 2. RANKS (Study-Hour Roles) ────────────────────────────────────────────
  if (interaction.isButton() && cid === 'setup:ranks:back') {
    await interaction.update(renderRanksSection(data, guild));
    return true;
  }

  if (interaction.isButton() && cid === 'setup:ranks:add') {
    const roleRow = new ActionRowBuilder().addComponents(
      new RoleSelectMenuBuilder()
        .setCustomId('setup:ranks:add_role')
        .setPlaceholder('Select a role for this rank level...')
        .setMinValues(1)
        .setMaxValues(1)
    );
    const backRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:ranks:back')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
    );

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle('Add Rank Level')
      .setDescription('Pick the role to award. Next, a popup will ask for the required study hours.');
    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('ranks'), roleRow, backRow],
    });
    return true;
  }

  if (interaction.isRoleSelectMenu() && cid === 'setup:ranks:add_role') {
    const roleId = interaction.values[0];
    const role = guild.roles.cache.get(roleId);

    if (roleId === guild.id) {
      await interaction.reply({
        content: 'You cannot use `@everyone` as a rank role.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (role?.managed) {
      await interaction.reply({
        content: 'That role is managed by an integration/bot and cannot be assigned manually.',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const modal = new ModalBuilder()
      .setCustomId(`setup:ranks:add_modal:${roleId}`)
      .setTitle('Set Required Study Hours')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('hours')
            .setLabel(`Hours required for @${(role?.name || 'Role').slice(0, 20)}`)
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g. 10 or 2.5')
            .setRequired(true)
            .setMaxLength(10)
        )
      );

    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && cid.startsWith('setup:ranks:add_modal:')) {
    const roleId = cid.slice('setup:ranks:add_modal:'.length);
    const hours = parsePositiveHours(interaction.fields.getTextInputValue('hours'));

    if (hours === null) {
      await interaction.reply({
        content: 'Please enter a valid positive number of hours (e.g. `5` or `12.5`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (interaction.isFromMessage()) {
      await interaction.deferUpdate();
    }

    const existing = cfg.levels.find((lvl) => lvl.roleId === roleId);
    const actionLabel = existing ? 'Updated' : 'Added';
    if (existing) {
      existing.hours = hours;
    } else {
      cfg.levels.push({ roleId, hours });
    }
    cfg.levels.sort((a, b) => a.hours - b.hours);
    saveData(data);

    const syncResult = await syncAllEligibleMembersForGuild(guild, data, cfg);
    const parts = [`✅ ${actionLabel} level: **${hours}h** → <@&${roleId}>.`];
    if (syncResult.assignedCount > 0) {
      parts.push(`Assigned to **${syncResult.assignedCount}** eligible member(s).`);
    }
    if (syncResult.warning) {
      parts.push(`⚠️ ${syncResult.warning}`);
    }

    await updateAfterModal(interaction, renderRanksSection(data, guild, parts.join(' ')));
    return true;
  }

  if (interaction.isButton() && cid === 'setup:ranks:delete') {
    if (cfg.levels.length === 0) {
      await interaction.update(renderRanksSection(data, guild, 'ℹ️ No rank levels to delete.'));
      return true;
    }

    const options = cfg.levels.slice(0, 25).map((lvl) => {
      const role = guild.roles.cache.get(lvl.roleId);
      return new StringSelectMenuOptionBuilder()
        .setLabel(`${lvl.hours}h — @${role ? role.name : lvl.roleId}`.slice(0, 100))
        .setDescription(`Role ID: ${lvl.roleId}`)
        .setValue(lvl.roleId);
    });

    const selectRow = new ActionRowBuilder().addComponents(
      new StringSelectMenuBuilder()
        .setCustomId('setup:ranks:delete_select')
        .setPlaceholder('Select a rank level to delete...')
        .addOptions(options)
    );
    const backRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:ranks:back')
        .setLabel('Back')
        .setStyle(ButtonStyle.Secondary)
    );

    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle('Delete Rank Level')
      .setDescription('Select a level below to remove it from the study-hour rank system.');
    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('ranks'), selectRow, backRow],
    });
    return true;
  }

  if (interaction.isStringSelectMenu() && cid === 'setup:ranks:delete_select') {
    const roleId = interaction.values[0];
    cfg.levels = cfg.levels.filter((lvl) => lvl.roleId !== roleId);
    saveData(data);
    await interaction.update(
      renderRanksSection(data, guild, `🗑️ Deleted rank level for <@&${roleId}>.`)
    );
    return true;
  }

  // ── 3. LEADERBOARD TOGGLE ──────────────────────────────────────────────────
  if (interaction.isButton() && cid === 'setup:lb:enable') {
    cfg.leaderboardEnabled = true;
    saveData(data);
    await interaction.update(
      renderLeaderboardSection(data, guild, '✅ `/leaderboard` has been **enabled**.')
    );
    return true;
  }

  if (interaction.isButton() && cid === 'setup:lb:disable') {
    cfg.leaderboardEnabled = false;
    saveData(data);
    await interaction.update(
      renderLeaderboardSection(data, guild, '🚫 `/leaderboard` has been **disabled**.')
    );
    return true;
  }

  // ── 4. SETTINGS ────────────────────────────────────────────────────────────
  if (interaction.isButton() && cid === 'setup:settings:reset_modal_btn') {
    const modal = new ModalBuilder()
      .setCustomId('setup:settings:reset_modal')
      .setTitle('Daily Reset Time & Timezone')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('reset_time')
            .setLabel('Daily Reset Time (24h HH:MM)')
            .setStyle(TextInputStyle.Short)
            .setValue(cfg.resetTime)
            .setPlaceholder('e.g. 00:00 or 04:00')
            .setRequired(true)
            .setMaxLength(5)
        ),
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('timezone')
            .setLabel('IANA Timezone')
            .setStyle(TextInputStyle.Short)
            .setValue(cfg.timezone)
            .setPlaceholder('e.g. Asia/Kolkata, UTC, America/New_York')
            .setRequired(true)
            .setMaxLength(64)
        )
      );

    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && cid === 'setup:settings:reset_modal') {
    const resetTime = interaction.fields.getTextInputValue('reset_time').trim();
    const timezone = interaction.fields.getTextInputValue('timezone').trim();

    if (!isValidTime(resetTime)) {
      await interaction.reply({
        content: 'Invalid reset time. Please use 24-hour `HH:MM` format (e.g. `00:00` or `05:30`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }
    if (!isValidTimezone(timezone)) {
      await interaction.reply({
        content: `Invalid timezone \`${timezone}\`. Use a valid IANA timezone such as \`Asia/Kolkata\`, \`UTC\`, or \`America/New_York\`.`,
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    cfg.resetTime = resetTime;
    cfg.timezone = timezone;
    saveData(data);

    await updateAfterModal(
      interaction,
      renderSettingsSection(
        data,
        guild,
        `✅ Daily reset updated to **\`${resetTime}\`** (\`${timezone}\`).`
      )
    );
    return true;
  }

  if (interaction.isButton() && cid === 'setup:settings:delete_prompt') {
    const { members, totalSeconds } = getGuildSummary(data, guildId, cfg);
    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId('setup:settings:delete_confirm')
        .setLabel('Confirm Delete All')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId('setup:settings:delete_cancel')
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Secondary)
    );

    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle('⚠️ Confirm Delete Server Study Data')
      .setDescription(
        `This will wipe all study hours to **0** for **${members}** member(s) (**${formatHoursMinutes(totalSeconds)}** total) in this server.\n\nThis action cannot be undone.`
      );

    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('settings'), confirmRow],
    });
    return true;
  }

  if (interaction.isButton() && cid === 'setup:settings:delete_confirm') {
    const clearedCount = resetGuildVcData(data, guildId);
    saveData(data);
    await interaction.update(
      renderSettingsSection(
        data,
        guild,
        `🗑️ Wiped study hours for **${clearedCount}** member(s). All server totals are now **0**.`
      )
    );
    return true;
  }

  if (interaction.isButton() && cid === 'setup:settings:delete_cancel') {
    await interaction.update(
      renderSettingsSection(data, guild, '❎ Deletion cancelled. Server study data is unchanged.')
    );
    return true;
  }

  // ── 5. EDIT PROFILES ───────────────────────────────────────────────────────
  if (interaction.isUserSelectMenu() && cid === 'setup:profiles:select_user') {
    const targetUserId = interaction.values[0];
    await interaction.update(renderProfilesSection(data, guild, targetUserId));
    return true;
  }

  if (interaction.isButton() && cid.startsWith('setup:profiles:add:')) {
    const targetUserId = cid.slice('setup:profiles:add:'.length);
    const modal = new ModalBuilder()
      .setCustomId(`setup:profiles:add_modal:${targetUserId}`)
      .setTitle('Add Study Hours')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('hours')
            .setLabel('Hours to add')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g. 2 or 1.5')
            .setRequired(true)
            .setMaxLength(10)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && cid.startsWith('setup:profiles:add_modal:')) {
    const targetUserId = cid.slice('setup:profiles:add_modal:'.length);
    const hours = parsePositiveHours(interaction.fields.getTextInputValue('hours'));
    if (hours === null) {
      await interaction.reply({
        content: 'Please enter a valid positive number of hours (e.g. `1` or `2.5`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    if (interaction.isFromMessage()) {
      await interaction.deferUpdate();
    }

    const deltaSeconds = Math.round(hours * 3600);
    const updated = adjustUserSeconds(data, guildId, targetUserId, deltaSeconds);
    saveData(data);

    const roleRes = await syncMemberRankRoles(guild, targetUserId, updated.totalSeconds, cfg);
    const parts = [`✅ Added **${hours}h** to <@${targetUserId}>.`];
    if (roleRes.assigned.length > 0) {
      parts.push(`Assigned rank role(s): ${roleRes.assigned.map((id) => `<@&${id}>`).join(', ')}.`);
    }
    if (roleRes.errors.length > 0) {
      parts.push(`⚠️ ${roleRes.errors.join(' ')}`);
    }

    await updateAfterModal(
      interaction,
      renderProfilesSection(data, guild, targetUserId, parts.join(' '))
    );
    return true;
  }

  if (interaction.isButton() && cid.startsWith('setup:profiles:remove:')) {
    const targetUserId = cid.slice('setup:profiles:remove:'.length);
    const modal = new ModalBuilder()
      .setCustomId(`setup:profiles:remove_modal:${targetUserId}`)
      .setTitle('Remove Study Hours')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('hours')
            .setLabel('Hours to remove')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g. 1 or 0.5')
            .setRequired(true)
            .setMaxLength(10)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && cid.startsWith('setup:profiles:remove_modal:')) {
    const targetUserId = cid.slice('setup:profiles:remove_modal:'.length);
    const hours = parsePositiveHours(interaction.fields.getTextInputValue('hours'));
    if (hours === null) {
      await interaction.reply({
        content: 'Please enter a valid positive number of hours (e.g. `1` or `0.5`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const deltaSeconds = -Math.round(hours * 3600);
    adjustUserSeconds(data, guildId, targetUserId, deltaSeconds);
    saveData(data);

    await updateAfterModal(
      interaction,
      renderProfilesSection(
        data,
        guild,
        targetUserId,
        `➖ Removed up to **${hours}h** from <@${targetUserId}>.`
      )
    );
    return true;
  }

  if (interaction.isButton() && cid.startsWith('setup:profiles:delete_prompt:')) {
    const targetUserId = cid.slice('setup:profiles:delete_prompt:'.length);
    const stats = data.vcStats[guildId]?.[targetUserId];
    const totalSeconds = stats?.totalSeconds || 0;

    const confirmRow = new ActionRowBuilder().addComponents(
      new ButtonBuilder()
        .setCustomId(`setup:profiles:delete_confirm:${targetUserId}`)
        .setLabel('Confirm Delete')
        .setStyle(ButtonStyle.Danger),
      new ButtonBuilder()
        .setCustomId(`setup:profiles:delete_cancel:${targetUserId}`)
        .setLabel('Cancel')
        .setStyle(ButtonStyle.Secondary)
    );

    const embed = new EmbedBuilder()
      .setColor(0xed4245)
      .setTitle('⚠️ Confirm Delete Member Data')
      .setDescription(
        `This will delete all study data (**${formatHoursMinutes(totalSeconds)}**) for <@${targetUserId}> in this server.\n\nThis action cannot be undone.`
      );

    await interaction.update({
      embeds: [embed],
      components: [buildSectionMenu('profiles'), confirmRow],
    });
    return true;
  }

  if (interaction.isButton() && cid.startsWith('setup:profiles:delete_confirm:')) {
    const targetUserId = cid.slice('setup:profiles:delete_confirm:'.length);
    deleteMemberVcData(data, guildId, targetUserId);
    saveData(data);

    await interaction.update(
      renderProfilesSection(
        data,
        guild,
        targetUserId,
        `🗑️ Deleted study data for <@${targetUserId}>.`
      )
    );
    return true;
  }

  if (interaction.isButton() && cid.startsWith('setup:profiles:delete_cancel:')) {
    const targetUserId = cid.slice('setup:profiles:delete_cancel:'.length);
    await interaction.update(
      renderProfilesSection(
        data,
        guild,
        targetUserId,
        `❎ Deletion cancelled for <@${targetUserId}>.`
      )
    );
    return true;
  }

  return false;
}

module.exports = {
  handleSetupCommand,
  handleSetupInteraction,
  formatHoursMinutes,
};
