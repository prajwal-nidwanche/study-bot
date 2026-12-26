const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  PermissionFlagsBits,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
  UserSelectMenuBuilder,
} = require('discord.js');
const {
  TIERS,
  EQUIP_SLOTS,
  COUNTRIES,
  getItemById,
  getItemsByCategory,
  searchFlags,
  formatMoney,
  formatMoneyExact,
} = require('./catalog');
const {
  HOURLY_REWARD_CENTS,
  saveData,
  getAccount,
  adjustBalance,
  purchaseItem,
  toggleEquipItem,
  unequipAllItems,
} = require('./storage');

const FLAGS_PER_PAGE = 15;
const VAULT_PER_PAGE = 15;
const MAX_STATE_ENTRIES = 500;

const shopStates = new Map();
const vaultStates = new Map();

function setBoundedState(map, key, value) {
  if (!map.has(key) && map.size >= MAX_STATE_ENTRIES) {
    const oldestKey = map.keys().next().value;
    map.delete(oldestKey);
  }
  map.set(key, value);
}

function getShopState(messageId) {
  return shopStates.get(messageId) || { category: 'armor', page: 0, query: '' };
}

function getVaultState(messageId) {
  return vaultStates.get(messageId) || { category: 'all', page: 0 };
}

function parsePositiveDollars(raw) {
  const cleaned = String(raw || '').trim().replace(/[$,\s]/g, '');
  const num = Number(cleaned);
  if (!Number.isFinite(num) || num <= 0 || num > 100000000) {
    return null;
  }
  return Math.round(num * 100) / 100;
}

// ── /account ─────────────────────────────────────────────────────────────────

async function handleAccountCommand(interaction, data) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/account` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const targetUser = interaction.options.getUser('member') || interaction.user;
  const acct = getAccount(data, interaction.guild.id, targetUser.id);
  const activeSession = data.activeVcSessions[interaction.guild.id]?.[targetUser.id];

  let pendingCents = 0;
  if (activeSession?.joinedAt) {
    const elapsedSec = Math.max(0, Math.floor((Date.now() - activeSession.joinedAt) / 1000));
    pendingCents = Math.floor(
      ((acct.rewardRemainder || 0) + elapsedSec * HOURLY_REWARD_CENTS) / 3600
    );
  }

  const equippedCount = Object.values(acct.equipped).filter(Boolean).length;
  const fields = [
    { name: 'Balance', value: `**${formatMoneyExact(acct.balanceCents)}**`, inline: true },
    { name: 'Total Earned', value: formatMoneyExact(acct.totalEarnedCents), inline: true },
    { name: 'Total Spent', value: formatMoneyExact(acct.totalSpentCents), inline: true },
    { name: 'Items Owned', value: `${acct.inventory.length}`, inline: true },
    { name: 'Equipped Slots', value: `${equippedCount}/${EQUIP_SLOTS.length}`, inline: true },
    { name: 'Study Rate', value: '$100 / hour (pro-rated)', inline: true },
  ];

  if (pendingCents > 0 || activeSession?.joinedAt) {
    fields.push({
      name: 'Live VC Session (unbanked)',
      value: `~${formatMoneyExact(pendingCents)} — banked automatically when you leave VC`,
      inline: false,
    });
  }

  const embed = new EmbedBuilder()
    .setColor(0x57f287)
    .setTitle(`${targetUser.username}'s Account`)
    .setThumbnail(targetUser.displayAvatarURL())
    .addFields(fields);

  await interaction.reply({ embeds: [embed] });
}

// ── /economy_admin ───────────────────────────────────────────────────────────

function renderEconomyAdminPanel(data, guild, targetUserId = null, notice = null) {
  const userRow = new ActionRowBuilder().addComponents(
    new UserSelectMenuBuilder()
      .setCustomId('econadmin:select_user')
      .setPlaceholder('Select a server member...')
      .setMinValues(1)
      .setMaxValues(1)
  );

  const components = [userRow];

  if (!targetUserId) {
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle('Economy Admin Panel')
      .setDescription(
        notice || 'Pick a server member below to add or remove money from their account.'
      );
    return { embeds: [embed], components };
  }

  const acct = getAccount(data, guild.id, targetUserId);
  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle('Economy Admin Panel')
    .setDescription(`${notice ? `${notice}\n\n` : ''}Managing balance for <@${targetUserId}>`)
    .addFields(
      { name: 'Balance', value: `**${formatMoneyExact(acct.balanceCents)}**`, inline: true },
      { name: 'Total Earned', value: formatMoneyExact(acct.totalEarnedCents), inline: true },
      { name: 'Total Spent', value: formatMoneyExact(acct.totalSpentCents), inline: true },
      { name: 'Items Owned', value: `${acct.inventory.length}`, inline: true }
    );

  const buttonRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`econadmin:add:${targetUserId}`)
      .setLabel('Add Money')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`econadmin:remove:${targetUserId}`)
      .setLabel('Remove Money')
      .setStyle(ButtonStyle.Danger)
  );

  components.push(buttonRow);
  return { embeds: [embed], components };
}

async function handleEconomyAdminCommand(interaction, data) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/economy_admin` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  if (!interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
    await interaction.reply({
      content: 'You need the **Manage Server** permission to use `/economy_admin`.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  await interaction.reply(renderEconomyAdminPanel(data, interaction.guild));
}

async function updateAfterModal(interaction, payload) {
  if (interaction.isFromMessage()) {
    await interaction.update(payload);
  } else {
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
}

async function handleEconomyAdminInteraction(interaction, data) {
  if (!interaction.customId?.startsWith('econadmin:')) return false;

  if (!interaction.guild) {
    await interaction.reply({
      content: 'This panel only works inside a server.',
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

  const cid = interaction.customId;
  const guild = interaction.guild;

  if (interaction.isUserSelectMenu() && cid === 'econadmin:select_user') {
    const targetUserId = interaction.values[0];
    await interaction.update(renderEconomyAdminPanel(data, guild, targetUserId));
    return true;
  }

  if (interaction.isButton() && cid.startsWith('econadmin:add:')) {
    const targetUserId = cid.slice('econadmin:add:'.length);
    const modal = new ModalBuilder()
      .setCustomId(`econadmin:add_modal:${targetUserId}`)
      .setTitle('Add Money')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('amount')
            .setLabel('Amount in dollars ($)')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g. 500 or 125.50')
            .setRequired(true)
            .setMaxLength(15)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isButton() && cid.startsWith('econadmin:remove:')) {
    const targetUserId = cid.slice('econadmin:remove:'.length);
    const modal = new ModalBuilder()
      .setCustomId(`econadmin:remove_modal:${targetUserId}`)
      .setTitle('Remove Money')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('amount')
            .setLabel('Amount in dollars ($)')
            .setStyle(TextInputStyle.Short)
            .setPlaceholder('e.g. 200 or 50.25')
            .setRequired(true)
            .setMaxLength(15)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && cid.startsWith('econadmin:add_modal:')) {
    const targetUserId = cid.slice('econadmin:add_modal:'.length);
    const amount = parsePositiveDollars(interaction.fields.getTextInputValue('amount'));
    if (amount === null) {
      await interaction.reply({
        content: 'Please enter a valid positive dollar amount (e.g. `250` or `12.50`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const res = adjustBalance(data, guild.id, targetUserId, amount);
    saveData(data);
    await updateAfterModal(
      interaction,
      renderEconomyAdminPanel(
        data,
        guild,
        targetUserId,
        `✅ Added **${formatMoney(amount)}** to <@${targetUserId}>. New balance: **${formatMoney(res.balance)}**.`
      )
    );
    return true;
  }

  if (interaction.isModalSubmit() && cid.startsWith('econadmin:remove_modal:')) {
    const targetUserId = cid.slice('econadmin:remove_modal:'.length);
    const amount = parsePositiveDollars(interaction.fields.getTextInputValue('amount'));
    if (amount === null) {
      await interaction.reply({
        content: 'Please enter a valid positive dollar amount (e.g. `100` or `25.50`).',
        flags: MessageFlags.Ephemeral,
      });
      return true;
    }

    const res = adjustBalance(data, guild.id, targetUserId, -amount);
    saveData(data);
    await updateAfterModal(
      interaction,
      renderEconomyAdminPanel(
        data,
        guild,
        targetUserId,
        `➖ Removed **${formatMoney(Math.abs(res.actualDelta))}** from <@${targetUserId}>. New balance: **${formatMoney(res.balance)}**.`
      )
    );
    return true;
  }

  return false;
}

// ── /shop ────────────────────────────────────────────────────────────────────

function buildShopCategoryRow(ownerId, activeCategory) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`shop:cat:${ownerId}`)
      .setPlaceholder('Choose a shop category...')
      .addOptions(
        new StringSelectMenuOptionBuilder()
          .setLabel('Armor')
          .setDescription('Helmets, Chestplates, Leggings & Boots (6 tiers)')
          .setValue('armor')
          .setEmoji('🪖')
          .setDefault(activeCategory === 'armor'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Weapons & Tools')
          .setDescription('Swords, Axes, Pickaxes & Shields (6 tiers)')
          .setValue('tools')
          .setEmoji('⚔️')
          .setDefault(activeCategory === 'tools'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Book')
          .setDescription('Special Book — $19,000')
          .setValue('book')
          .setEmoji('📖')
          .setDefault(activeCategory === 'book'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Country Flags')
          .setDescription(`All ${COUNTRIES.length} countries — $100 each`)
          .setValue('flags')
          .setEmoji('🌍')
          .setDefault(activeCategory === 'flags')
      )
  );
}

function renderShop(data, guildId, ownerId, state, notice = null) {
  const acct = getAccount(data, guildId, ownerId);
  const ownedSet = new Set(acct.inventory);
  const balanceText = formatMoneyExact(acct.balanceCents);
  const components = [buildShopCategoryRow(ownerId, state.category)];

  if (state.category === 'armor' || state.category === 'tools') {
    const totalPages = TIERS.length;
    const page = Math.max(0, Math.min(state.page || 0, totalPages - 1));
    state.page = page;
    const tier = TIERS[page];
    const tierLabel = state.category === 'armor' ? tier.armorName : tier.toolName;
    const pageItems = getItemsByCategory(state.category).filter((item) => item.tier === tier.id);

    const lines = pageItems.map((item) => {
      const status = ownedSet.has(item.id)
        ? '✅ **Owned**'
        : `**${formatMoney(item.price)}**`;
      return `${item.emoji} **${item.name}** — ${status}`;
    });

    const catTitle = state.category === 'armor' ? 'Armor' : 'Weapons & Tools';
    const embed = new EmbedBuilder()
      .setColor(0x5865f2)
      .setTitle(`Study Shop — ${catTitle} (${tierLabel} Tier)`)
      .setDescription(
        `${notice ? `${notice}\n\n` : ''}${lines.join('\n')}`
      )
      .setFooter({
        text: `Balance: ${balanceText} • Tier ${page + 1}/${totalPages} (${tierLabel}) • Bought per piece`,
      });

    const buyOptions = pageItems.map((item) =>
      new StringSelectMenuOptionBuilder()
        .setLabel(`${item.name} — ${ownedSet.has(item.id) ? 'Owned' : formatMoney(item.price)}`)
        .setDescription(
          ownedSet.has(item.id)
            ? 'Already in your /vault'
            : `Buy ${item.name} for ${formatMoney(item.price)}`
        )
        .setValue(item.id)
        .setEmoji(item.emoji)
    );

    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`shop:buy:${ownerId}`)
          .setPlaceholder(`Buy a ${tierLabel} piece...`)
          .addOptions(buyOptions)
      )
    );

    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`shop:prev:${ownerId}`)
          .setLabel('Prev Tier')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page === 0),
        new ButtonBuilder()
          .setCustomId(`shop:page:${ownerId}`)
          .setLabel(`${tierLabel} (${page + 1}/${totalPages})`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`shop:next:${ownerId}`)
          .setLabel('Next Tier')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(page >= totalPages - 1)
      )
    );

    return { embeds: [embed], components };
  }

  if (state.category === 'book') {
    const book = getItemById('book');
    const isOwned = ownedSet.has('book');

    const embed = new EmbedBuilder()
      .setColor(0xfee75c)
      .setTitle('Study Shop — Special')
      .setDescription(
        `${notice ? `${notice}\n\n` : ''}${book.emoji} **${book.name}** — ${isOwned ? '✅ **Owned**' : `**${formatMoney(book.price)}**`}\n\nThe ultimate Study Bot prestige item. Equip it in \`/vault\` to display on your profile.`
      )
      .setFooter({ text: `Balance: ${balanceText}` });

    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`shop:buy_book:${ownerId}`)
          .setLabel(isOwned ? 'Book Owned' : `Buy Book (${formatMoney(book.price)})`)
          .setStyle(isOwned ? ButtonStyle.Secondary : ButtonStyle.Success)
          .setDisabled(isOwned)
      )
    );

    return { embeds: [embed], components };
  }

  // Flags category
  const matches = searchFlags(state.query);
  const totalPages = Math.max(1, Math.ceil(matches.length / FLAGS_PER_PAGE));
  const page = Math.max(0, Math.min(state.page || 0, totalPages - 1));
  state.page = page;
  const pageItems = matches.slice(page * FLAGS_PER_PAGE, (page + 1) * FLAGS_PER_PAGE);

  const searchBanner = state.query
    ? `Filter: \`${state.query}\` (${matches.length} match${matches.length === 1 ? '' : 'es'})\n\n`
    : '';

  const lines =
    pageItems.length > 0
      ? pageItems.map((item) => {
          const status = ownedSet.has(item.id) ? '✅ Owned' : formatMoney(item.price);
          return `${item.emoji} **${item.countryName}** (\`${item.countryCode}\`) — ${status}`;
        })
      : ['*No countries matched your search. Click **Clear Search** or try another query.*'];

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`Study Shop — Country Flags (${COUNTRIES.length} Total)`)
    .setDescription(
      `${notice ? `${notice}\n\n` : ''}${searchBanner}${lines.join('\n')}`.slice(0, 4096)
    )
    .setFooter({
      text: `Balance: ${balanceText} • Page ${page + 1}/${totalPages} • $100 each`,
    });

  if (pageItems.length > 0) {
    const buyOptions = pageItems.map((item) =>
      new StringSelectMenuOptionBuilder()
        .setLabel(`${item.countryName} — ${ownedSet.has(item.id) ? 'Owned' : '$100'}`.slice(0, 100))
        .setDescription(
          ownedSet.has(item.id)
            ? 'Already in your /vault'
            : `Code: ${item.countryCode} • Buy for $100`
        )
        .setValue(item.id)
        .setEmoji(item.emoji)
    );

    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`shop:buy:${ownerId}`)
          .setPlaceholder('Select a country flag to buy...')
          .addOptions(buyOptions)
      )
    );
  }

  const navButtons = [
    new ButtonBuilder()
      .setCustomId(`shop:prev:${ownerId}`)
      .setLabel('Prev')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page === 0),
    new ButtonBuilder()
      .setCustomId(`shop:page:${ownerId}`)
      .setLabel(`${page + 1}/${totalPages}`)
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(true),
    new ButtonBuilder()
      .setCustomId(`shop:next:${ownerId}`)
      .setLabel('Next')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(page >= totalPages - 1),
    new ButtonBuilder()
      .setCustomId(`shop:search:${ownerId}`)
      .setLabel('Search Flag')
      .setStyle(ButtonStyle.Primary),
  ];

  if (state.query) {
    navButtons.push(
      new ButtonBuilder()
        .setCustomId(`shop:clear_search:${ownerId}`)
        .setLabel('Clear')
        .setStyle(ButtonStyle.Danger)
    );
  }

  components.push(new ActionRowBuilder().addComponents(navButtons));
  return { embeds: [embed], components };
}

async function handleShopCommand(interaction, data) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/shop` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const search = interaction.options.getString('search')?.trim() || '';
  const state = search
    ? { category: 'flags', page: 0, query: search }
    : { category: 'armor', page: 0, query: '' };

  const response = await interaction.reply({
    ...renderShop(data, interaction.guild.id, interaction.user.id, state),
    withResponse: true,
  });
  const msgId = response?.resource?.message?.id;
  if (msgId) {
    setBoundedState(shopStates, msgId, state);
  }
}

async function handleShopInteraction(interaction, data) {
  if (!interaction.customId?.startsWith('shop:')) return false;

  const parts = interaction.customId.split(':');
  const action = parts[1];
  const ownerId = parts[2];

  if (interaction.user.id !== ownerId) {
    await interaction.reply({
      content: 'This shop menu belongs to someone else. Run `/shop` to open your own!',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const msgId = interaction.message?.id;
  const state = { ...getShopState(msgId) };
  const guildId = interaction.guildId;

  if (interaction.isStringSelectMenu() && action === 'cat') {
    state.category = interaction.values[0];
    state.page = 0;
    if (msgId) setBoundedState(shopStates, msgId, state);
    await interaction.update(renderShop(data, guildId, ownerId, state));
    return true;
  }

  if (interaction.isButton() && action === 'prev') {
    state.page = Math.max(0, state.page - 1);
    if (msgId) setBoundedState(shopStates, msgId, state);
    await interaction.update(renderShop(data, guildId, ownerId, state));
    return true;
  }

  if (interaction.isButton() && action === 'next') {
    state.page += 1;
    if (msgId) setBoundedState(shopStates, msgId, state);
    await interaction.update(renderShop(data, guildId, ownerId, state));
    return true;
  }

  if (interaction.isButton() && action === 'search') {
    const modal = new ModalBuilder()
      .setCustomId(`shop:search_modal:${ownerId}`)
      .setTitle('Search Country Flags')
      .addComponents(
        new ActionRowBuilder().addComponents(
          new TextInputBuilder()
            .setCustomId('query')
            .setLabel('Country name or 2-letter code')
            .setStyle(TextInputStyle.Short)
            .setValue(state.query || '')
            .setPlaceholder('e.g. India, IN, Japan, Brazil')
            .setRequired(true)
            .setMaxLength(50)
        )
      );
    await interaction.showModal(modal);
    return true;
  }

  if (interaction.isModalSubmit() && action === 'search_modal') {
    const query = interaction.fields.getTextInputValue('query').trim();
    state.category = 'flags';
    state.page = 0;
    state.query = query;
    if (msgId) setBoundedState(shopStates, msgId, state);
    await updateAfterModal(interaction, renderShop(data, guildId, ownerId, state));
    return true;
  }

  if (interaction.isButton() && action === 'clear_search') {
    state.query = '';
    state.page = 0;
    if (msgId) setBoundedState(shopStates, msgId, state);
    await interaction.update(renderShop(data, guildId, ownerId, state));
    return true;
  }

  if (
    (interaction.isStringSelectMenu() && action === 'buy') ||
    (interaction.isButton() && action === 'buy_book')
  ) {
    const itemId = action === 'buy_book' ? 'book' : interaction.values[0];
    const item = getItemById(itemId);
    const res = purchaseItem(data, guildId, ownerId, item);

    let notice;
    if (res.ok) {
      saveData(data);
      notice = `✅ Bought ${item.emoji} **${item.name}** for **${formatMoney(item.price)}**! Equip it in \`/vault\`.`;
    } else if (res.reason === 'already_owned') {
      notice = `ℹ️ You already own ${item.emoji} **${item.name}**. Equip it in \`/vault\`.`;
    } else if (res.reason === 'insufficient_funds') {
      notice = `❌ Not enough money for ${item.emoji} **${item.name}** (**${formatMoney(item.price)}**). You need **${formatMoneyExact(res.neededCents)}** more.`;
    } else {
      notice = '❌ Item could not be purchased.';
    }

    if (msgId) setBoundedState(shopStates, msgId, state);
    await interaction.update(renderShop(data, guildId, ownerId, state, notice));
    return true;
  }

  return false;
}

// ── /vault ───────────────────────────────────────────────────────────────────

function buildVaultCategoryRow(ownerId, activeCategory) {
  return new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId(`vault:cat:${ownerId}`)
      .setPlaceholder('Filter your owned items...')
      .addOptions(
        new StringSelectMenuOptionBuilder()
          .setLabel('All Owned Items')
          .setValue('all')
          .setEmoji('🎒')
          .setDefault(activeCategory === 'all'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Armor')
          .setValue('armor')
          .setEmoji('🪖')
          .setDefault(activeCategory === 'armor'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Weapons & Tools')
          .setValue('tools')
          .setEmoji('⚔️')
          .setDefault(activeCategory === 'tools'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Book')
          .setValue('book')
          .setEmoji('📖')
          .setDefault(activeCategory === 'book'),
        new StringSelectMenuOptionBuilder()
          .setLabel('Country Flags')
          .setValue('flags')
          .setEmoji('🌍')
          .setDefault(activeCategory === 'flags')
      )
  );
}

function renderVault(data, guildId, user, state, notice = null) {
  const ownerId = user.id;
  const acct = getAccount(data, guildId, ownerId);

  const equippedLines = EQUIP_SLOTS.map(({ slot, label, emoji }) => {
    const id = acct.equipped[slot];
    const item = id ? getItemById(id) : null;
    return item ? `${item.emoji} **${label}:** ${item.name}` : `${emoji} **${label}:** *Empty*`;
  });

  const ownedItems = acct.inventory
    .map((id) => getItemById(id))
    .filter(Boolean);

  const filteredItems =
    state.category === 'all'
      ? ownedItems
      : ownedItems.filter((item) => item.category === state.category);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / VAULT_PER_PAGE));
  const page = Math.max(0, Math.min(state.page || 0, totalPages - 1));
  state.page = page;
  const pageItems = filteredItems.slice(page * VAULT_PER_PAGE, (page + 1) * VAULT_PER_PAGE);

  const equippedSet = new Set(Object.values(acct.equipped).filter(Boolean));
  const ownedLines =
    pageItems.length > 0
      ? pageItems.map((item) =>
          equippedSet.has(item.id)
            ? `${item.emoji} **${item.name}** *(Equipped)*`
            : `${item.emoji} ${item.name}`
        )
      : [
          ownedItems.length === 0
            ? '*Your vault is empty! Visit `/shop` to buy armor, tools, the book, or flags.*'
            : '*No owned items in this category.*',
        ];

  const embed = new EmbedBuilder()
    .setColor(0x5865f2)
    .setTitle(`${user.username}'s Vault`)
    .setDescription(notice || 'Select an owned item below to **Equip** or **Unequip** it.')
    .addFields(
      {
        name: 'Currently Equipped',
        value: equippedLines.join('\n'),
        inline: false,
      },
      {
        name: `Owned Items (${filteredItems.length}${state.category !== 'all' ? ` in ${state.category}` : ''})`,
        value: ownedLines.join('\n').slice(0, 1024),
        inline: false,
      }
    )
    .setFooter({
      text: `Total Owned: ${ownedItems.length} • Balance: ${formatMoneyExact(acct.balanceCents)} • Page ${page + 1}/${totalPages}`,
    });

  const components = [buildVaultCategoryRow(ownerId, state.category)];

  if (pageItems.length > 0) {
    const equipOptions = pageItems.map((item) => {
      const isEq = equippedSet.has(item.id);
      return new StringSelectMenuOptionBuilder()
        .setLabel(`${item.name}${isEq ? ' (Equipped)' : ''}`.slice(0, 100))
        .setDescription(isEq ? `Unequip ${item.slot}` : `Equip in ${item.slot} slot`)
        .setValue(item.id)
        .setEmoji(item.emoji);
    });

    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`vault:equip:${ownerId}`)
          .setPlaceholder('Equip or unequip an item...')
          .addOptions(equipOptions)
      )
    );
  }

  const equippedCount = equippedSet.size;
  const controlButtons = [];
  if (totalPages > 1) {
    controlButtons.push(
      new ButtonBuilder()
        .setCustomId(`vault:prev:${ownerId}`)
        .setLabel('Prev')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page === 0),
      new ButtonBuilder()
        .setCustomId(`vault:page:${ownerId}`)
        .setLabel(`${page + 1}/${totalPages}`)
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(true),
      new ButtonBuilder()
        .setCustomId(`vault:next:${ownerId}`)
        .setLabel('Next')
        .setStyle(ButtonStyle.Secondary)
        .setDisabled(page >= totalPages - 1)
    );
  }

  controlButtons.push(
    new ButtonBuilder()
      .setCustomId(`vault:unequip_all:${ownerId}`)
      .setLabel('Unequip All')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(equippedCount === 0)
  );

  components.push(new ActionRowBuilder().addComponents(controlButtons));
  return { embeds: [embed], components };
}

async function handleVaultCommand(interaction, data) {
  if (!interaction.guild) {
    await interaction.reply({
      content: '`/vault` can only be used inside a server.',
      flags: MessageFlags.Ephemeral,
    });
    return;
  }

  const state = { category: 'all', page: 0 };
  const response = await interaction.reply({
    ...renderVault(data, interaction.guild.id, interaction.user, state),
    withResponse: true,
  });
  const msgId = response?.resource?.message?.id;
  if (msgId) {
    setBoundedState(vaultStates, msgId, state);
  }
}

async function handleVaultInteraction(interaction, data) {
  if (!interaction.customId?.startsWith('vault:')) return false;

  const parts = interaction.customId.split(':');
  const action = parts[1];
  const ownerId = parts[2];

  if (interaction.user.id !== ownerId) {
    await interaction.reply({
      content: 'This vault belongs to someone else. Run `/vault` to manage your own!',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const msgId = interaction.message?.id;
  const state = { ...getVaultState(msgId) };
  const guildId = interaction.guildId;

  if (interaction.isStringSelectMenu() && action === 'cat') {
    state.category = interaction.values[0];
    state.page = 0;
    if (msgId) setBoundedState(vaultStates, msgId, state);
    await interaction.update(renderVault(data, guildId, interaction.user, state));
    return true;
  }

  if (interaction.isButton() && action === 'prev') {
    state.page = Math.max(0, state.page - 1);
    if (msgId) setBoundedState(vaultStates, msgId, state);
    await interaction.update(renderVault(data, guildId, interaction.user, state));
    return true;
  }

  if (interaction.isButton() && action === 'next') {
    state.page += 1;
    if (msgId) setBoundedState(vaultStates, msgId, state);
    await interaction.update(renderVault(data, guildId, interaction.user, state));
    return true;
  }

  if (interaction.isStringSelectMenu() && action === 'equip') {
    const itemId = interaction.values[0];
    const item = getItemById(itemId);
    const res = toggleEquipItem(data, guildId, ownerId, item);

    let notice;
    if (!res.ok) {
      notice = '❌ You do not own that item.';
    } else if (res.equipped) {
      saveData(data);
      notice = `✅ Equipped ${item.emoji} **${item.name}** in your **${item.slot}** slot.`;
    } else {
      saveData(data);
      notice = `❎ Unequipped ${item.emoji} **${item.name}**.`;
    }

    if (msgId) setBoundedState(vaultStates, msgId, state);
    await interaction.update(renderVault(data, guildId, interaction.user, state, notice));
    return true;
  }

  if (interaction.isButton() && action === 'unequip_all') {
    const count = unequipAllItems(data, guildId, ownerId);
    saveData(data);
    await interaction.update(
      renderVault(
        data,
        guildId,
        interaction.user,
        state,
        `❎ Unequipped **${count}** item(s).`
      )
    );
    return true;
  }

  return false;
}

module.exports = {
  handleAccountCommand,
  handleEconomyAdminCommand,
  handleEconomyAdminInteraction,
  handleShopCommand,
  handleShopInteraction,
  handleVaultCommand,
  handleVaultInteraction,
};
