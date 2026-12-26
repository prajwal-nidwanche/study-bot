const { PermissionFlagsBits } = require('discord.js');

/**
 * Assigns any study-hour rank roles the member has reached but does not yet hold.
 * Safe against missing permissions or role-hierarchy errors.
 */
async function syncMemberRankRoles(guild, memberOrId, totalSeconds, guildConfig) {
  const result = { assigned: [], skipped: [], errors: [] };
  if (!guild || !guildConfig || !Array.isArray(guildConfig.levels) || guildConfig.levels.length === 0) {
    return result;
  }

  const eligibleLevels = guildConfig.levels.filter(
    (lvl) => totalSeconds >= lvl.hours * 3600
  );
  if (eligibleLevels.length === 0) return result;

  const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
  if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    result.errors.push('Bot is missing the **Manage Roles** permission.');
    return result;
  }

  let member = memberOrId;
  if (typeof memberOrId === 'string') {
    member =
      guild.members.cache.get(memberOrId) ||
      (await guild.members.fetch(memberOrId).catch(() => null));
  }
  if (!member || member.user?.bot) return result;

  for (const level of eligibleLevels) {
    if (member.roles.cache.has(level.roleId)) continue;

    const role = guild.roles.cache.get(level.roleId);
    if (!role) {
      result.skipped.push(`Role \`${level.roleId}\` no longer exists`);
      continue;
    }
    if (role.managed || role.id === guild.id) {
      result.skipped.push(`Role **${role.name}** cannot be assigned`);
      continue;
    }
    if (me.roles.highest.comparePositionTo(role) <= 0) {
      result.errors.push(`Bot role must be higher than **${role.name}** to assign it`);
      continue;
    }

    try {
      await member.roles.add(role, `Study Bot: reached ${level.hours}h study time`);
      result.assigned.push(role.id);
    } catch (error) {
      console.error(`[Ranks] Failed to assign role ${role.id} to ${member.id}:`, error);
      result.errors.push(`Failed to assign **${role.name}**`);
    }
  }

  return result;
}

async function syncAllEligibleMembersForGuild(guild, data, guildConfig) {
  const guildStats = data.vcStats[guild.id];
  if (!guildStats || !guildConfig.levels.length) {
    return { assignedCount: 0, warning: null };
  }

  const me = guild.members.me || (await guild.members.fetchMe().catch(() => null));
  if (!me || !me.permissions.has(PermissionFlagsBits.ManageRoles)) {
    return {
      assignedCount: 0,
      warning: 'Bot is missing the **Manage Roles** permission, so roles were not assigned yet.',
    };
  }

  const minHours = Math.min(...guildConfig.levels.map((l) => l.hours));
  let assignedCount = 0;
  const warnings = new Set();

  for (const [userId, stats] of Object.entries(guildStats)) {
    const totalSeconds = stats?.totalSeconds || 0;
    if (totalSeconds < minHours * 3600) continue;

    const res = await syncMemberRankRoles(guild, userId, totalSeconds, guildConfig);
    assignedCount += res.assigned.length;
    for (const err of res.errors) warnings.add(err);
  }

  return {
    assignedCount,
    warning: warnings.size > 0 ? Array.from(warnings).join(' ') : null,
  };
}

module.exports = {
  syncMemberRankRoles,
  syncAllEligibleMembersForGuild,
};
