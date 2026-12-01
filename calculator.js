
'use strict';

const {
  SlashCommandBuilder,
  EmbedBuilder,
  MessageFlags
} = require('discord.js');

const EMOJI = '<:zymochaok:1577310726236803182>';
const WHITE = 0xffffff;
const BRAND = '.gg/chuppys';

const command = new SlashCommandBuilder()
  .setName('calculator')
  .setDescription('Calculate a math expression')
  .addStringOption(o => o
    .setName('expression')
    .setDescription('Example: 25 + 10 or 15% of 200')
    .setRequired(true)
    .setMaxLength(200));

function calculate(input) {
  const s = input
    .toLowerCase()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
    .replace(/\s+/g, '')
    .replace(/%of/g, '/100*');

  const tokens = s.match(
    /(?:\d+(?:\.\d*)?|\.\d+)|[()+*/%^\-]/g
  ) || [];

  if (!tokens.length || tokens.join('') !== s) {
    throw new Error(
      'Use numbers and supported math operators only.'
    );
  }

  let p = 0;

  const peek = () => tokens[p];
  const take = () => tokens[p++];

  function atom() {
    if (peek() === '(') {
      take();

      const v = expr();

      if (take() !== ')') {
        throw new Error('Missing closing parenthesis.');
      }

      return v;
    }

    const t = take();

    if (!t || !/^(?:\d|\.\d)/.test(t)) {
      throw new Error('Expected a number.');
    }

    return Number(t);
  }

  function power() {
    let v = atom();

    while (peek() === '%') {
      take();
      v /= 100;
    }

    if (peek() === '^') {
      take();
      v = v ** unary();
    }

    return v;
  }

  function unary() {
    if (peek() === '+') {
      take();
      return unary();
    }

    if (peek() === '-') {
      take();
      return -unary();
    }

    return power();
  }

  function term() {
    let v = unary();

    while (['*', '/'].includes(peek())) {
      const op = take();
      const b = unary();

      if (op === '/' && b === 0) {
        throw new Error('Cannot divide by zero.');
      }

      v = op === '*' ? v * b : v / b;
    }

    return v;
  }

  function expr() {
    let v = term();

    while (['+', '-'].includes(peek())) {
      const op = take();
      const b = term();

      v = op === '+' ? v + b : v - b;
    }

    return v;
  }

  const result = expr();

  if (p !== tokens.length) {
    throw new Error('Invalid expression.');
  }

  if (!Number.isFinite(result)) {
    throw new Error(
      'Result is outside the supported range.'
    );
  }

  return Number(result.toPrecision(12));
}

async function handle(i, {
  canUse = () => true
} = {}) {

  if (!i.isChatInputCommand()) return false;
  if (i.commandName !== 'calculator') return false;

  if (!await canUse(i)) {
    await i.reply({
      content: 'You cannot use this command.',
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const expression = i.options.getString(
    'expression', true
  );

  let result;

  try {
    result = calculate(expression);

  } catch (error) {
    await i.reply({
      content: `${EMOJI} ${error.message}`,
      flags: MessageFlags.Ephemeral
    });

    return true;
  }

  const embed = new EmbedBuilder()
    .setColor(WHITE)
    .setDescription(
      `${EMOJI} **Calculator**\n\n` +
      `**Expression:** ${expression}\n` +
      `**Answer:** ${result}`
    )
    .setFooter({ text: BRAND });

  await i.reply({
    embeds: [embed],
    allowedMentions: { parse: [] }
  });

  return true;
}

module.exports = {
  command,
  handle,
  calculate
};
