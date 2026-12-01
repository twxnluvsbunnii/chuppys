
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');

const EMOJI = '<:zymochaok:1577310726236803182>';
const WHITE = 0xffffff;
const BRAND = '.gg/chuppys';

const units = {
  minutes: 60000,
  hours: 3600000,
  days: 86400000,
  weeks: 604800000
};

const command = new SlashCommandBuilder()
  .setName('timer')
  .setDescription('Manage your timers')
  .addSubcommand(s => s
    .setName('create')
    .setDescription('Create a timer')
    .addIntegerOption(o => o
      .setName('duration')
      .setDescription('Timer duration')
      .setRequired(true)
      .setMinValue(1)
      .setMaxValue(36500))
    .addStringOption(o => o
      .setName('unit')
      .setDescription('Time unit')
      .setRequired(true)
      .addChoices(
        { name: 'Minutes', value: 'minutes' },
        { name: 'Hours', value: 'hours' },
        { name: 'Days', value: 'days' },
        { name: 'Weeks', value: 'weeks' }
      ))
    .addStringOption(o => o
      .setName('reason')
      .setDescription('Reason for the timer')
      .setMaxLength(500)))
  .addSubcommand(s => s
    .setName('list')
    .setDescription('View your active timers'))
  .addSubcommand(s => s
    .setName('cancel')
    .setDescription('Cancel a timer')
    .addStringOption(o => o
      .setName('id')
      .setDescription('Timer ID')
      .setRequired(true)));

function init(client, {
  dataDir = process.env.TIMER_DATA_DIR ||
    process.env.SPENDING_DATA_DIR ||
    __dirname,
  canUse = () => true
} = {}) {

  fs.mkdirSync(dataDir, { recursive: true });

  const file = path.join(dataDir, 'timers.json');

  const timers = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : {};

  const sending = new Set();
  let busy = false;

  function save() {
    fs.writeFileSync(
      file + '.tmp',
      JSON.stringify(timers, null, 2)
    );

    fs.renameSync(file + '.tmp', file);
  }

  function embed(title, t) {
    const created = title === 'Timer Created';

    return new EmbedBuilder()
      .setColor(WHITE)
      .setDescription(
        `${EMOJI} **${title}**\n\n` +
        (!created
          ? 'Your timer has officially ended!\n\n'
          : '') +
        `**Created by:** <@${t.user}>\n` +
        `**Duration:** ${t.duration} ${t.unit}\n` +
        `**Reason:** ${t.reason}` +
        (created
          ? `\n**Time remaining:** <t:${Math.ceil(t.due / 1000)}:R>` +
            `\n**Timer ID:** \`${t.id}\``
          : '')
      )
      .setFooter({ text: BRAND });
  }

  async function tick() {
    if (busy || !client.isReady()) return;

    busy = true;

    try {
      for (const t of Object.values(timers)) {
        if (t.due > Date.now()) continue;
        if (sending.has(t.id)) continue;

        sending.add(t.id);

        try {
          const channel = await client.channels
            .fetch(t.channel)
            .catch(() => null);

          const payload = {
            content: `<@${t.user}>`,
            embeds: [embed('Timer Completed', t)],
            allowedMentions: {
              parse: [],
              users: [t.user]
            }
          };

          try {
            if (!channel?.isSendable()) {
              throw new Error('Channel unavailable');
            }

            await channel.send(payload);

          } catch {
            const user = await client.users.fetch(t.user);
            await user.send(payload);
          }

          delete timers[t.id];
          save();

        } catch (error) {
          console.error(
            'Timer delivery failed:',
            t.id,
            error.message
          );

        } finally {
          sending.delete(t.id);
        }
      }

    } finally {
      busy = false;
    }
  }

  const interval = setInterval(() => {
    tick().catch(console.error);
  }, 5000);

  interval.unref();

  async function handle(i) {
    if (!i.isChatInputCommand()) return false;
    if (i.commandName !== 'timer') return false;

    if (!await canUse(i)) {
      await i.reply({
        content: 'You cannot use this command.',
        flags: MessageFlags.Ephemeral
      });

      return true;
    }

    const sub = i.options.getSubcommand();

    const own = Object.values(timers).filter(t =>
      t.user === i.user.id &&
      t.guild === i.guildId
    );

    if (sub === 'create') {
      const duration = i.options.getInteger(
        'duration', true
      );

      const unit = i.options.getString(
        'unit', true
      );

      if (duration * units[unit] > 365 * units.days) {
        await i.reply({
          content: 'Maximum timer duration is 365 days.',
          flags: MessageFlags.Ephemeral
        });

        return true;
      }

      if (own.length >= 20) {
        await i.reply({
          content: 'You can have up to 20 active timers.',
          flags: MessageFlags.Ephemeral
        });

        return true;
      }

      const id = randomUUID().slice(0, 8);

      const t = {
        id,
        user: i.user.id,
        guild: i.guildId,
        channel: i.channelId,
        duration,
        unit,
        reason: i.options.getString('reason') ||
          'No reason provided',
        due: Date.now() + duration * units[unit]
      };

      timers[id] = t;

      try {
        save();
      } catch (error) {
        delete timers[id];
        throw error;
      }

      await i.reply({
        embeds: [embed('Timer Created', t)],
        allowedMentions: { parse: [] }
      });

    } else if (sub === 'list') {

      const lines = own
        .sort((a, b) => a.due - b.due)
        .map(t =>
          `\`${t.id}\` • ${t.duration} ${t.unit}` +
          ` • <t:${Math.ceil(t.due / 1000)}:R>`
        );

      await i.reply({
        embeds: [
          new EmbedBuilder()
            .setColor(WHITE)
            .setDescription(
              `${EMOJI} **Your Timers**\n\n` +
              (lines.join('\n') || 'No active timers.')
            )
            .setFooter({ text: BRAND })
        ],
        flags: MessageFlags.Ephemeral
      });

    } else if (sub === 'cancel') {

      const id = i.options.getString('id', true);
      const t = own.find(x => x.id === id);

      if (!t || sending.has(id)) {
        await i.reply({
          content: 'Timer not found or already completing.',
          flags: MessageFlags.Ephemeral
        });

        return true;
      }

      delete timers[id];

      try {
        save();
      } catch (error) {
        timers[id] = t;
        throw error;
      }

      await i.reply({
        content: `${EMOJI} Timer cancelled.`,
        flags: MessageFlags.Ephemeral
      });
    }

    return true;
  }

  return {
    handle,
    stop: () => clearInterval(interval)
  };
}

module.exports = { command, init };
