"use strict";

let client;

const confirmed = Object.freeze({
  chuppy: ["chuppy", "1579949406843838495"],
  seller: ["chuppyseller", "1579973833233010809"],
  question: ["chuppyconfused", "1579970532353253406"],
  welcome: ["chuppyhi", "1579969481789407332"],
  leave: ["chuppyangry", "1579970106262560779"],
  giveaway: ["chuppyshocked", "1579969883146424542"],
  schedule: ["chuppyschedule", "1579949545637286018"],
  portfolio: ["chuppykiss", "1579970442259730473"],
  stock: ["chuppypeek", "1579970337821434066"],
  boost: ["chuppyboost", "1579994185048531044"],
  ticket: ["chuppyticket", "1579993865316868197"],
  ticketreminder: ["chuppyticketreminder", "1579994464930234458"],
  vouchreminder: ["chuppyvouchremind", "1579994332956590080"],
  calculator: ["chuppycalculator", "1579993486273548379"],
  vouch: ["chuppyvouch", "1579994066534277211"],
  vouchreaction: ["chuppyvouchreact", "1579995614047903795"],
  timer: ["chuppytimer", "1579993582373445784"],
  live: ["chuppytiktok", "1579993439146352660"],
  history: ["chuppyhistory", "1580019217733001256"],
  help: ["chuppyhelp", "1580018545226420355"],
  queue: ["chuppyqueue", "1580018417258201230"],
  verify: ["chuppyverification", "1580001811073597493"]
});

const pending = Object.freeze({
  tutorial: ["chuppytut", "chuppytutorial"],
  bill: ["chuppybill"],
  afk: ["chuppyafk"]
});

function bind(c) {
  client = c;
}

function resolve(key) {
  if (confirmed[key]) return confirmed[key];

  const aliases = pending[key];

  if (!aliases) {
    throw Error("Unknown Chuppys emoji key " + key);
  }

  const guild = client?.guilds?.cache?.get(
    process.env.DISCORD_GUILD_ID ||
    process.env.GUILD_ID
  );

  const override = String(
    process.env["CHUPPY_" + key.toUpperCase() + "_EMOJI_ID"] || ""
  ).trim();

  if (/^\d{17,20}$/.test(override)) {
    const emoji =
      guild?.emojis?.cache?.get(override) ||
      client?.emojis?.cache?.get(override);

    return [emoji?.name || aliases[0], override];
  }

  for (const name of aliases) {
    const emoji = guild?.emojis?.cache?.find(
      e => e.name?.toLowerCase() === name &&
      e.available !== false
    );

    if (emoji) return [emoji.name, emoji.id];
  }

  return confirmed.chuppy;
}

const id = key => resolve(key)[1];

const url = key =>
  `https://cdn.discordapp.com/emojis/${id(key)}.png?size=128&quality=lossless`;

function tag(key) {
  const [name, value] = resolve(key);
  const emoji = client?.emojis?.cache?.get(value);

  return emoji?.toString() || `<:${name}:${value}>`;
}

module.exports = { bind, id, url, tag };
