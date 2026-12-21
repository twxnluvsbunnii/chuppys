'use strict';
const bunny = require("./chuppy-emojis");

const fs = require('node:fs');
const path = require('node:path');
const { SlashCommandBuilder, EmbedBuilder, MessageFlags } = require('discord.js');

const units = { minutes: 60000, hours: 3600000, days: 86400000, weeks: 604800000 };
const command = new SlashCommandBuilder().setName('timer').setDescription('Manage your reminders')
  .addSubcommand(s => s.setName('create').setDescription('Create a timer').addIntegerOption(o => o.setName('duration').setDescription('How long').setRequired(true).setMinValue(1).setMaxValue(36500)).addStringOption(o => o.setName('unit').setDescription('Time unit').setRequired(true).addChoices(...Object.keys(units).map(u => ({name:u,value:u})))).addStringOption(o => o.setName('reason').setDescription('Reminder reason').setMaxLength(500)))
  .addSubcommand(s => s.setName('list').setDescription('List your active timers'))
  .addSubcommand(s => s.setName('cancel').setDescription('Cancel your timer').addStringOption(o => o.setName('id').setDescription('Timer ID from /timer list').setRequired(true)));
function init(client, {dataDir = process.env.TIMER_DATA_DIR || process.env.SPENDING_DATA_DIR || __dirname, canUse = () => true} = {}) {
  fs.mkdirSync(dataDir,{recursive:true});
  const file = path.join(dataDir,'timers.json');
  const timers = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {};
  const {randomUUID} = require('node:crypto');
  const sending = new Set(); let busy = false;
  function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(timers,null,2));fs.renameSync(file+'.tmp',file);}
  function embed(title,t){return new EmbedBuilder().setColor(0x2B2D31).setDescription(`**${title}**\n\n**Created by:** <@${t.user}>\n**Duration:** ${t.duration} ${t.unit}\n**Reason:** ${t.reason}${title==='Timer Created'?`\n**Ends:** <t:${Math.ceil(t.due/1000)}:R>\n**Timer ID:** \`${t.id}\``:''}`).setFooter({text:'.gg/chuppys'});}
  async function tick(){if(busy || !client.isReady())return;busy=true;try{for(const t of Object.values(timers)){if(t.failedAt || t.due>Date.now() || (t.nextAttemptAt||0)>Date.now() || sending.has(t.id))continue; sending.add(t.id);try{const channel=await client.channels.fetch(t.channel).catch(()=>null);const payload={content:`<@${t.user}>`,embeds:[embed('Timer Completed',t)],allowedMentions:{parse:[],users:[t.user]}};try{if(!channel?.isSendable())throw new Error('Channel unavailable');await channel.send(payload);}catch{const user=await client.users.fetch(t.user);await user.send(payload);}delete timers[t.id];save();}catch(e){const code=Number(e.code ?? e.rawError?.code); if([50007,50278,10013].includes(code)||/no mutual guilds|cannot send messages to this user/i.test(e.message||'')){t.failedAt=Date.now();t.failureReason=String(e.message);console.warn('Timer delivery permanently failed:',t.id,t.failureReason);}else{t.attempts=(t.attempts||0)+1;t.nextAttemptAt=Date.now()+Math.min(3600000,30000*2**Math.min(t.attempts-1,7));console.warn('Timer delivery delayed:',t.id,e.message);}save();}finally{sending.delete(t.id);}}}finally{busy=false;}}
  const interval=setInterval(()=>void tick().catch(console.error),5000);interval.unref();
  async function handle(i){if(!i.isChatInputCommand() || i.commandName!=='timer')return false;
    if(!await canUse(i)){await i.reply({content:'You cannot use this command.',flags:MessageFlags.Ephemeral});return true;}
    const sub=i.options.getSubcommand(); const own=Object.values(timers).filter(t=>t.user===i.user.id && t.guild===i.guildId);
    if(sub==='create'){const duration=i.options.getInteger('duration',true),unit=i.options.getString('unit',true);if(duration*units[unit]>365*units.days){await i.reply({content:'Maximum timer duration is 365 days.',flags:MessageFlags.Ephemeral});return true;}if(own.length>=20){await i.reply({content:'You can have up to 20 active timers.',flags:MessageFlags.Ephemeral});return true;}
      const id=randomUUID().slice(0,8);const t={id,user:i.user.id,guild:i.guildId,channel:i.channelId,duration,unit,reason:i.options.getString('reason')||'No reason provided',due:Date.now()+duration*units[unit]};timers[id]=t;try{save();}catch(e){delete timers[id];throw e;}await i.reply({embeds:[embed('Timer Created',t)],allowedMentions:{parse:[]}});
    }else if(sub==='list'){const lines=own.sort((a,b)=>a.due-b.due).map(t=>`\`${t.id}\` • ${t.duration} ${t.unit} — ${t.failedAt?'Delivery failed':`<t:${Math.ceil(t.due/1000)}:R>`}`);await i.reply({embeds:[new EmbedBuilder().setColor(0x2B2D31).setDescription(`**Your Timers**\n\n${lines.join('\n')||'No active timers.'}`).setFooter({text:'.gg/chuppys'})],flags:MessageFlags.Ephemeral});
    }else if(sub==='cancel'){const id=i.options.getString('id',true),t=own.find(x=>x.id===id);if(!t||sending.has(id)){await i.reply({content:'Timer not found or already completing.',flags:MessageFlags.Ephemeral});return true;}delete timers[id];try{save();}catch(e){timers[id]=t;throw e;}await i.reply({content:`Timer cancelled.`,flags:MessageFlags.Ephemeral});}return true;
  }
  return {handle,stop:()=>clearInterval(interval)};
}
module.exports={command,init};
