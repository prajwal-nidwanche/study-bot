const {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  EmbedBuilder,
  MessageFlags,
  ModalBuilder,
  StringSelectMenuBuilder,
  StringSelectMenuOptionBuilder,
  TextInputBuilder,
  TextInputStyle,
} = require('discord.js');
const { getUserTodos, saveData } = require('./storage');

const TASKS_PER_PAGE = 20;

function renderTodoPanel(data, interaction, page = 0, notice = null) {
  const scopeId = interaction.guildId || 'dm';
  const user = interaction.user;
  const userId = user.id;
  const entry = getUserTodos(data, scopeId, userId);
  const items = entry.items;

  const total = items.length;
  const completedCount = items.filter((item) => item.done).length;
  const totalPages = Math.max(1, Math.ceil(total / TASKS_PER_PAGE));
  const safePage = Math.max(0, Math.min(page, totalPages - 1));
  const pageItems = items.slice(safePage * TASKS_PER_PAGE, (safePage + 1) * TASKS_PER_PAGE);

  const lines = pageItems.map((item) =>
    item.done
      ? `✅  **${item.id}.** ~~${item.text}~~`
      : `⬜  **${item.id}.** ${item.text}`
  );

  let body;
  if (total === 0) {
    body = '*No tasks yet today. Click **Add Task** to add one.*';
  } else {
    body = lines.join('\n').slice(0, 4000);
  }

  const description = notice ? `${notice}\n\n${body}` : body;
  const footerParts = [`${completedCount}/${total} completed`];
  if (totalPages > 1) footerParts.push(`Page ${safePage + 1}/${totalPages}`);

  const embed = new EmbedBuilder()
    .setColor(0x2b2d31)
    .setTitle(`To-Do — ${entry.date}`)
    .setDescription(description.slice(0, 4096))
    .setFooter({ text: footerParts.join('  •  ') });

  const components = [];

  if (pageItems.length > 0) {
    const toggleOptions = pageItems.map((item) =>
      new StringSelectMenuOptionBuilder()
        .setLabel(`${item.id}. ${item.text}`.slice(0, 100))
        .setDescription(item.done ? 'Click to undo (mark pending)' : 'Click to mark done')
        .setValue(String(item.id))
        .setEmoji(item.done ? '✅' : '⬜')
    );

    components.push(
      new ActionRowBuilder().addComponents(
        new StringSelectMenuBuilder()
          .setCustomId(`todo:toggle:${userId}:${safePage}`)
          .setPlaceholder('Mark Done / Undo a task...')
          .addOptions(toggleOptions)
      )
    );
  }

  const actionRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`todo:add:${userId}:${safePage}`)
      .setLabel('Add Task')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`todo:remove_menu:${userId}:${safePage}`)
      .setLabel('Remove Task')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(total === 0),
    new ButtonBuilder()
      .setCustomId(`todo:clear_done_prompt:${userId}:${safePage}`)
      .setLabel('Clear Completed')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(completedCount === 0),
    new ButtonBuilder()
      .setCustomId(`todo:clear_all_prompt:${userId}:${safePage}`)
      .setLabel('Clear All')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(total === 0)
  );
  components.push(actionRow);

  if (totalPages > 1) {
    components.push(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`todo:page:${userId}:${safePage - 1}`)
          .setLabel('Previous')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage <= 0),
        new ButtonBuilder()
          .setCustomId(`todo:noop:${userId}`)
          .setLabel(`Page ${safePage + 1} / ${totalPages}`)
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(true),
        new ButtonBuilder()
          .setCustomId(`todo:page:${userId}:${safePage + 1}`)
          .setLabel('Next')
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(safePage >= totalPages - 1)
      )
    );
  }

  return { embeds: [embed], components };
}

async function handleTodoCommand(interaction, data) {
  try {
    await interaction.reply(renderTodoPanel(data, interaction, 0));
  } catch (error) {
    console.error('[/todo] Failed to open panel:', error);
    const reply = {
      content: 'Could not load your to-do list right now. Please try again.',
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
  }
}

async function updateAfterModal(interaction, payload) {
  if (interaction.isFromMessage()) {
    await interaction.update(payload);
  } else {
    await interaction.reply({ ...payload, flags: MessageFlags.Ephemeral });
  }
}

async function handleTodoInteraction(interaction, data) {
  if (!interaction.customId?.startsWith('todo:')) return false;

  const parts = interaction.customId.split(':');
  const action = parts[1];
  const ownerId = parts[2];
  const page = Number(parts[3] || 0);

  if (interaction.user.id !== ownerId) {
    await interaction.reply({
      content: 'This to-do list belongs to someone else. Run `/todo` to open your own!',
      flags: MessageFlags.Ephemeral,
    });
    return true;
  }

  const scopeId = interaction.guildId || 'dm';
  const entry = getUserTodos(data, scopeId, ownerId);

  try {
    if (interaction.isButton() && action === 'page') {
      await interaction.update(renderTodoPanel(data, interaction, page));
      return true;
    }

    if (interaction.isButton() && action === 'back') {
      await interaction.update(renderTodoPanel(data, interaction, page));
      return true;
    }

    // Add Task -> Modal
    if (interaction.isButton() && action === 'add') {
      const modal = new ModalBuilder()
        .setCustomId(`todo:add_modal:${ownerId}:${page}`)
        .setTitle('Add Daily Task')
        .addComponents(
          new ActionRowBuilder().addComponents(
            new TextInputBuilder()
              .setCustomId('task')
              .setLabel('Task description')
              .setStyle(TextInputStyle.Short)
              .setPlaceholder('e.g. Finish Chapter 4 practice problems')
              .setRequired(true)
              .setMaxLength(200)
          )
        );
      await interaction.showModal(modal);
      return true;
    }

    if (interaction.isModalSubmit() && action === 'add_modal') {
      const text = interaction.fields.getTextInputValue('task').trim();
      if (!text) {
        await interaction.reply({
          content: 'Task description cannot be empty.',
          flags: MessageFlags.Ephemeral,
        });
        return true;
      }

      const nextId =
        entry.items.length > 0
          ? Math.max(...entry.items.map((item) => item.id)) + 1
          : 1;

      entry.items.push({
        id: nextId,
        text,
        done: false,
        createdAt: new Date().toISOString(),
      });
      saveData(data);

      const lastPage = Math.max(0, Math.ceil(entry.items.length / TASKS_PER_PAGE) - 1);
      await updateAfterModal(
        interaction,
        renderTodoPanel(data, interaction, lastPage, `✅ Added **${nextId}.** ${text}`)
      );
      return true;
    }

    // Mark Done / Undo dropdown
    if (interaction.isStringSelectMenu() && action === 'toggle') {
      const taskId = Number(interaction.values[0]);
      const item = entry.items.find((t) => t.id === taskId);

      if (!item) {
        await interaction.update(
          renderTodoPanel(data, interaction, page, 'ℹ️ That task no longer exists.')
        );
        return true;
      }

      item.done = !item.done;
      if (item.done) {
        item.completedAt = new Date().toISOString();
      } else {
        delete item.completedAt;
      }
      saveData(data);

      const notice = item.done
        ? `✅ Completed **${item.id}.** ~~${item.text}~~`
        : `⬜ Reopened **${item.id}.** ${item.text}`;
      await interaction.update(renderTodoPanel(data, interaction, page, notice));
      return true;
    }

    // Remove single task dropdown
    if (interaction.isButton() && action === 'remove_menu') {
      if (entry.items.length === 0) {
        await interaction.update(renderTodoPanel(data, interaction, 0));
        return true;
      }

      const totalPages = Math.max(1, Math.ceil(entry.items.length / TASKS_PER_PAGE));
      const safePage = Math.max(0, Math.min(page, totalPages - 1));
      const pageItems = entry.items.slice(
        safePage * TASKS_PER_PAGE,
        (safePage + 1) * TASKS_PER_PAGE
      );

      const options = pageItems.map((item) =>
        new StringSelectMenuOptionBuilder()
          .setLabel(`${item.id}. ${item.text}`.slice(0, 100))
          .setDescription('Click to remove this task')
          .setValue(String(item.id))
          .setEmoji('🗑️')
      );

      const embed = new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle(`Remove Task — ${entry.date}`)
        .setDescription('Select a task from the dropdown below to delete it permanently.');

      const components = [
        new ActionRowBuilder().addComponents(
          new StringSelectMenuBuilder()
            .setCustomId(`todo:remove_select:${ownerId}:${safePage}`)
            .setPlaceholder('Select a task to remove...')
            .addOptions(options)
        ),
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(`todo:back:${ownerId}:${safePage}`)
            .setLabel('Cancel')
            .setStyle(ButtonStyle.Secondary)
        ),
      ];

      await interaction.update({ embeds: [embed], components });
      return true;
    }

    if (interaction.isStringSelectMenu() && action === 'remove_select') {
      const taskId = Number(interaction.values[0]);
      const idx = entry.items.findIndex((t) => t.id === taskId);
      if (idx === -1) {
        await interaction.update(
          renderTodoPanel(data, interaction, page, 'ℹ️ That task was already removed.')
        );
        return true;
      }

      const [removed] = entry.items.splice(idx, 1);
      saveData(data);
      await interaction.update(
        renderTodoPanel(data, interaction, page, `🗑️ Removed **${removed.id}.** ${removed.text}`)
      );
      return true;
    }

    // Clear Completed confirmation
    if (interaction.isButton() && action === 'clear_done_prompt') {
      const doneCount = entry.items.filter((t) => t.done).length;
      if (doneCount === 0) {
        await interaction.update(
          renderTodoPanel(data, interaction, page, 'ℹ️ No completed tasks to clear.')
        );
        return true;
      }

      const embed = new EmbedBuilder()
        .setColor(0xfee75c)
        .setTitle('Confirm Clear Completed')
        .setDescription(`Remove **${doneCount}** completed task(s) from today's list?`);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`todo:clear_done_confirm:${ownerId}:${page}`)
          .setLabel(`Clear ${doneCount} Completed`)
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`todo:back:${ownerId}:${page}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.update({ embeds: [embed], components: [row] });
      return true;
    }

    if (interaction.isButton() && action === 'clear_done_confirm') {
      const before = entry.items.length;
      entry.items = entry.items.filter((t) => !t.done);
      const removed = before - entry.items.length;
      saveData(data);
      await interaction.update(
        renderTodoPanel(
          data,
          interaction,
          0,
          `🗑️ Cleared **${removed}** completed task(s).`
        )
      );
      return true;
    }

    // Clear All confirmation
    if (interaction.isButton() && action === 'clear_all_prompt') {
      const count = entry.items.length;
      if (count === 0) {
        await interaction.update(renderTodoPanel(data, interaction, 0));
        return true;
      }

      const embed = new EmbedBuilder()
        .setColor(0xed4245)
        .setTitle('Confirm Clear All Tasks')
        .setDescription(`Delete all **${count}** task(s) from today's list? This cannot be undone.`);

      const row = new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`todo:clear_all_confirm:${ownerId}:0`)
          .setLabel(`Delete All (${count})`)
          .setStyle(ButtonStyle.Danger),
        new ButtonBuilder()
          .setCustomId(`todo:back:${ownerId}:${page}`)
          .setLabel('Cancel')
          .setStyle(ButtonStyle.Secondary)
      );

      await interaction.update({ embeds: [embed], components: [row] });
      return true;
    }

    if (interaction.isButton() && action === 'clear_all_confirm') {
      const count = entry.items.length;
      entry.items = [];
      saveData(data);
      await interaction.update(
        renderTodoPanel(
          data,
          interaction,
          0,
          `🗑️ Cleared all **${count}** task(s).`
        )
      );
      return true;
    }
  } catch (error) {
    console.error(`[todo:${action}] Error:`, error);
    const reply = {
      content: 'Something went wrong while updating your to-do list.',
      flags: MessageFlags.Ephemeral,
    };
    if (interaction.replied || interaction.deferred) {
      await interaction.followUp(reply).catch(() => {});
    } else {
      await interaction.reply(reply).catch(() => {});
    }
    return true;
  }

  return false;
}

module.exports = {
  handleTodoCommand,
  handleTodoInteraction,
};
