'use strict';
const fs=require('node:fs'), path=require('node:path');
const {randomInt}=require('node:crypto');
const {SlashCommandBuilder,EmbedBuilder,ActionRowBuilder,ButtonBuilder,ButtonStyle,MessageFlags,Events,ChannelType}=require('discord.js');
const prefix='chuppys_giveaway:';
const LOYAL_ROYAL='1567054817149325464';
const command=new SlashCommandBuilder().setName('giveaway').setDescription('Manage giveaways');
command.addSubcommand(s=>s.setName('start').setDescription('Start a giveaway').addStringOption(o=>o.setName('prize').setDescription('Prize').setRequired(true).setMaxLength(200)).addStringOption(o=>o.setName('duration').setDescription('30m, 2h, 3d').setRequired(true)).addIntegerOption(o=>o.setName('winners').setDescription('Number of winners').setMinValue(1).setMaxValue(20).setRequired(true)).addChannelOption(o=>o.setName('channel').setDescription('Giveaway channel').addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement)).addRoleOption(o=>o.setName('required_role').setDescription('Optional entry role')).addBooleanOption(o=>o.setName('loyal_royal_extra').setDescription('Allow Loyal Royal members one extra entry (default no)')).addBooleanOption(o=>o.setName('ping').setDescription('Ping giveaway role (default yes)')));
for(const name of ['end','cancel'])command.addSubcommand(s=>s.setName(name).setDescription(`${name} a giveaway`).addStringOption(o=>o.setName('message_id').setDescription('Giveaway message ID').setRequired(true)));
command.addSubcommand(s=>s.setName('reroll').setDescription('Replace one winner, or reroll all if no winner is selected')
 .addStringOption(o=>o.setName('message_id').setDescription('Giveaway message ID').setRequired(true))
 .addUserOption(o=>o.setName('winner').setDescription('Only replace this unclaimed winner'))
 .addStringOption(o=>o.setName('winner_id').setDescription('ID of unclaimed winner who left the server; optional').setMaxLength(22)));
command.addSubcommand(s=>s.setName('restore').setDescription('Restore a deleted giveaway without losing entries').addStringOption(o=>o.setName('message_id').setDescription('Original giveaway message ID').setRequired(true)));
command.addSubcommand(s=>s.setName('list').setDescription('List active giveaways'));
command.addSubcommand(s=>s.setName('refresh').setDescription('Refresh giveaway styling without changing entries or winners').addStringOption(o=>o.setName('message_id').setDescription('One giveaway ID; leave blank to refresh all saved giveaways')));
module.exports={command,init({client,isVerificationStaff,roleId,emojiId,thumbnail,brand,guildId}){
const dir=process.env.GIVEAWAY_DATA_DIR||process.env.SPENDING_DATA_DIR||process.env.BILL_DATA_DIR||__dirname;fs.mkdirSync(dir,{recursive:true});
const file=path.join(dir,'giveaways.json'), data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
const busy=new Set(), none={parse:[],repliedUser:false};
function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));fs.renameSync(file+'.tmp',file);}
const clean=s=>String(s).replace(/<a?:\w+:\d+>/g,'').replace(/\p{Extended_Pictographic}|\uFE0F|\u200D/gu,'').replace(/@/g,'＠');
function payload(g,existing=null){
 const active=g.status==='active', extra=g.extraEntries||[];
 const row=new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(prefix+'entry').setLabel('Join').setStyle(ButtonStyle.Secondary).setDisabled(!active));
 if(g.allowExtra) row.addComponents(new ButtonBuilder().setCustomId(prefix+'extra').setLabel('Extra Entry').setStyle(ButtonStyle.Secondary).setDisabled(!active));
 const time=Math.floor((g.endedAt||g.end)/1000);
 const status=active?'This giveaway is active':g.status==='cancelled'?'This giveaway was cancelled':'This giveaway has ended';
 const winners=(g.winners||[]).map(id=>`> <@${id}>`).join('\n')||'None';
 const text = value => ({type:10,content:value});
 const components=[text(`**${clean(g.prize)}**\n\n${status}`),{type:14,divider:true,spacing:1},text(`**${active?'Ends':'Ended'}:** <t:${time}:R> (<t:${time}:F>)\n**Entries:** ${g.entries.length+extra.length}\n**Hosted by:** <@${g.host}>${g.role?`\n**Required role:** <@&${g.role}>`:''}${g.allowExtra?`\n**Extra entry:** <@&${LOYAL_ROYAL}>`:''}\n\n**Winners**\n${active?g.count:winners}`)];
 if(active) components.push(row.toJSON());
 components.push({type:14,divider:true,spacing:1},text('-# chuppy’s market'));
 const result={flags:32768,components:[{type:17,components}],allowedMentions:none};
 const bannerPath=path.join(__dirname,'chuppys-banners','giveaway.png');
 const priorBanner=existing && [...existing.attachments.values()].find(a=>a.name==='chuppys-banner-giveaway.png');
 const base=String(process.env.CHUPPYS_BANNER_BASE_URL||'').trim().replace(/\/+$/,'');
 const url=priorBanner?.url || (fs.existsSync(bannerPath)?'attachment://chuppys-banner-giveaway.png': /^https:\/\//i.test(base)?base+'/giveaway.png':null);
 if(url)components.unshift({type:12,items:[{media:{url}}]});
 if(url?.startsWith('attachment://'))result.files=[{attachment:bannerPath,name:'chuppys-banner-giveaway.png'}];
 if(existing){const prior=existing.components?.[0];const mention=prior?.type===10?prior.content:existing.content;if(/^<@&\d+>$/.test(mention||''))result.components.unshift(text(mention));result.content=null;result.embeds=[];result.attachments=[...existing.attachments.values()].map(a=>({id:a.id}));}

 return result;
}
async function publish(g){
 const ch=await client.channels.fetch(g.channel);const m=await ch.messages.fetch(g.id);await m.edit(payload(g,m));
 if(g.pending){
  const replacement=g.pendingReplacement;
  const ids=replacement?[replacement.to]:(g.winners||[]);
  const content=replacement?`A winner did not claim in time. Congratulations <@${replacement.to}>! You won **${clean(g.prize)}**!`:g.status==='cancelled'?'Giveaway cancelled.':ids.length?`Congratulations ${ids.map(id=>`<@${id}>`).join(', ')}! You won **${clean(g.prize)}**!`:'Giveaway ended with no eligible entries.';
  await m.reply({content,allowedMentions:{parse:[],users:ids,repliedUser:false}});
  const prior=g.pendingReplacement;g.pending=false;delete g.pendingReplacement;
  try{save();}catch(e){g.pending=true;if(prior)g.pendingReplacement=prior;throw e;}
 }
}
async function eligiblePool(g,exclude=new Set()){
 const guild=await client.guilds.fetch(g.guild),pool=[];
 for(const id of new Set(g.entries)){
  if(exclude.has(id))continue;
  try{const m=await guild.members.fetch({user:id,force:true});if(!m.user.bot&&(!g.role||m.roles.cache.has(g.role))){pool.push(id);if(g.allowExtra&&(g.extraEntries||[]).includes(id)&&m.roles.cache.has(LOYAL_ROYAL))pool.push(id);}}
  catch(e){if(Number(e.code)!==10007)throw e;}
 }
 return pool;
}
async function draw(g,reroll=false){
 const history=[...new Set([...(g.previous||[]),...(g.winners||[])])];
 const pool=await eligiblePool(g,new Set(reroll?history:[]));
 if(reroll&&!pool.length)return false;
 const winners=[];while(pool.length&&winners.length<g.count){const id=pool[randomInt(pool.length)];winners.push(id);for(let j=pool.length-1;j>=0;j--)if(pool[j]===id)pool.splice(j,1);}
 g.winners=winners;g.previous=[...new Set([...history,...winners])];g.status='ended';if(!reroll)g.endedAt=Date.now();g.pending=true;save();await publish(g);return true;
}
async function replaceWinner(g,target){
 const current=g.winners||[];
 if(!current.includes(target))return {error:'That member is not a current winner of this giveaway.'};
 const history=[...new Set([...(g.previous||[]),...current])];
 const pool=await eligiblePool(g,new Set(history));
 if(!pool.length)return {error:'No new eligible entrants remain. Existing winners were not changed.'};
 const replacement=pool[randomInt(pool.length)];
 const snapshot={...g};
 g.winners=current.map(id=>id===target?replacement:id);
 g.previous=[...history,replacement];g.pending=true;g.pendingReplacement={from:target,to:replacement};
 try{save();}catch(e){Object.assign(g,snapshot);if(!Object.hasOwn(snapshot,'pendingReplacement'))delete g.pendingReplacement;throw e;}
 try{await publish(g);}catch(e){console.error('[GIVEAWAY REROLL DELIVERY]',e.message);return {replacement,pending:true};}
 return {replacement,pending:false};
}
async function tick(){for(const g of Object.values(data)){if(busy.has(g.id)||!(g.pending||(g.status==='active'&&g.end<=Date.now())))continue;busy.add(g.id);try{if(g.pending)await publish(g);else await draw(g);}catch(e){console.error('[GIVEAWAY]',e.message);}finally{busy.delete(g.id);}}}
// Styling-only edits: do not call publish/draw/save or ping entrants.
async function refreshOne(g){
 if(busy.has(g.id)||g.pending||(g.status==='active'&&g.end<=Date.now()))return 'skipped';
 busy.add(g.id);
 try{
  const ch=await client.channels.fetch(g.channel);
  if(!ch||ch.guildId!==g.guild||!ch.messages)throw Error('Original giveaway channel unavailable');
  const m=await ch.messages.fetch({message:g.id,force:true,cache:false});
  if(m.author?.id!==client.user.id)throw Error('Not a message owned by this bot');
  await m.edit(payload(g,m));
  return 'updated';
 }catch(e){console.warn('[GIVEAWAY REFRESH]',g.id,e.message);return 'failed';}
 finally{busy.delete(g.id);}
}
async function refreshMany(guild,requested){
 const list=Object.values(data).filter(g=>g.guild===guild&&(requested?(g.id===requested||(g.restoredFrom||[]).includes(requested)):true));
 const result={updated:0,skipped:0,failed:0,total:list.length};
 for(const g of list)result[await refreshOne(g)]++;
 return result;
}
client.once(Events.ClientReady,()=>{
 void (async()=>{await tick();if(guildId)await refreshMany(guildId);})().catch(e=>console.error('[GIVEAWAY STARTUP]',e.message));
 setInterval(tick,5000).unref();
});
async function handle(i){if(!i.inGuild()||(guildId&&i.guildId!==guildId))return i.reply({content:'Not available here.',flags:MessageFlags.Ephemeral});
if(i.isButton()){await i.deferReply({flags:MessageFlags.Ephemeral});const g=data[i.message.id];if(!g||g.guild!==i.guildId||g.status!=='active'||g.end<=Date.now())return i.editReply('This giveaway is closed.');if(busy.has(g.id))return i.editReply('Please try again in a moment.');busy.add(g.id);try{const extra=i.customId===prefix+'extra';
if(!extra&&i.customId!==prefix+'entry')return i.editReply('Unknown giveaway button.');
if(extra&&!g.allowExtra)return i.editReply('Extra entries are not enabled.');
const m=await i.guild.members.fetch({user:i.user.id,force:true});
if(i.user.bot||(g.role&&!m.roles.cache.has(g.role)))return i.editReply('You do not meet the entry requirements.');
if(extra){if(!m.roles.cache.has(LOYAL_ROYAL))return i.editReply('Only Loyal Royal members can claim an extra entry.');if(!g.entries.includes(i.user.id))return i.editReply('Click Join first.');g.extraEntries ||= [];if(g.extraEntries.includes(i.user.id))return i.editReply('You already claimed your extra entry.');g.extraEntries.push(i.user.id);}else{if(g.entries.includes(i.user.id))return i.editReply('You already joined this giveaway.');g.entries.push(i.user.id);}
save();await i.message.edit(payload(g,i.message)).catch(e=>console.error('[GIVEAWAY EDIT]',e.message));return i.editReply(extra?'Extra entry claimed! You now have two entries.':'You joined the giveaway!');}finally{busy.delete(g.id);}}
if(!isVerificationStaff(i.member))return i.reply({content:'Only staff can manage giveaways.',flags:MessageFlags.Ephemeral});await i.deferReply({flags:MessageFlags.Ephemeral});const sub=i.options.getSubcommand();
if(sub==='start'){const match=/^(\d+)\s*([mhd])$/i.exec(i.options.getString('duration',true).trim());const ms=match?Number(match[1])*({m:60000,h:3600000,d:86400000}[match[2].toLowerCase()]):0;if(!ms||ms>90*86400000)return i.editReply('Use 30m, 2h or 3d (maximum 90 days).');const ch=i.options.getChannel('channel')||i.channel;const g={guild:i.guildId,channel:ch.id,host:i.user.id,prize:i.options.getString('prize',true),count:i.options.getInteger('winners',true),role:i.options.getRole('required_role')?.id||null,end:Date.now()+ms,entries:[],extraEntries:[],allowExtra:i.options.getBoolean('loyal_royal_extra')===true,status:'active'};const ping=i.options.getBoolean('ping')!==false;const request=payload(g);if(ping&&roleId)request.components.unshift({type:10,content:`<@&${roleId}>`});request.allowedMentions={parse:[],roles:ping&&roleId?[roleId]:[]};const m=await ch.send(request);g.id=m.id;data[g.id]=g;save();return i.editReply(`Giveaway created: ${m.url}\nMessage ID: \`${m.id}\``);}
if(sub==='list'){const list=Object.values(data).filter(g=>g.guild===i.guildId&&g.status==='active');return i.editReply({content:list.length?list.map(g=>`${clean(g.prize)} — <t:${Math.floor(g.end/1000)}:R> — \`${g.id}\``).join('\n').slice(0,1900):'No active giveaways.',allowedMentions:none});}
if(sub==='refresh'){
 const requested=i.options.getString('message_id')?.trim()||null;
 const result=await refreshMany(i.guildId,requested);
 return i.editReply(result.total?`Giveaway styling refreshed. Updated: ${result.updated} | Skipped (busy or finishing): ${result.skipped} | Failed: ${result.failed}. Entries, winners and end times unchanged.`:'No matching saved giveaway found.');
}
const requested=i.options.getString('message_id',true).trim();
const g=data[requested] || Object.values(data).find(x=>x.guild===i.guildId&&(x.restoredFrom||[]).includes(requested));
if(sub==='restore'){
 if(!g||g.guild!==i.guildId)return i.editReply('No saved giveaway found for that ID.');
 if(busy.has(g.id))return i.editReply('Giveaway is processing. Try again shortly.');
 const oldId=g.id; busy.add(oldId);
 try{
  const ch=await client.channels.fetch(g.channel);
  if(!ch||ch.guildId!==i.guildId||!ch.messages||!ch.send)return i.editReply('The original giveaway channel is unavailable.');
  let existing;
  try{existing=await ch.messages.fetch({message:oldId,force:true,cache:false});}catch(e){if(Number(e.code)!==10008)throw e;}
  if(existing)return i.editReply(`Giveaway message already exists: ${existing.url}`);
  const restored={...g,restoredFrom:[...new Set([...(g.restoredFrom||[]),oldId])]};
  const m=await ch.send({...payload(restored),allowedMentions:none});
  restored.id=m.id; busy.add(m.id);
  delete data[oldId];data[m.id]=restored;
  try{save();}catch(e){delete data[m.id];data[oldId]=g;await m.delete().catch(()=>{});throw e;}
  try{
   if(restored.pending)await publish(restored);
   else if(restored.status==='active'&&restored.end<=Date.now())await draw(restored);
  }catch(e){console.error('[GIVEAWAY RESTORE PUBLISH]',e.message);}
  finally{busy.delete(m.id);}
  return i.editReply(`Giveaway restored: ${m.url}\nNew message ID: \`${m.id}\`\nSaved entries: ${restored.entries.length+(restored.extraEntries||[]).length}\nStatus: ${restored.status}`);
 }catch(e){console.error('[GIVEAWAY RESTORE]',e);return i.editReply('Restore failed. Check the original channel and bot permissions. Saved data was not intentionally removed.');}
 finally{busy.delete(oldId);}
}
if(!g||g.guild!==i.guildId)return i.editReply('Giveaway not found.');if(busy.has(g.id)||g.pending)return i.editReply('Giveaway is processing. Try again shortly.');busy.add(g.id);try{if(sub==='reroll'){
 if(g.status!=='ended')return i.editReply('Only ended giveaways can be rerolled.');
 const selected=i.options.getUser('winner');const raw=i.options.getString('winner_id')?.trim();
 if(selected&&raw)return i.editReply('Choose either winner or winner_id, not both.');
 if(raw&&!/^\d{17,20}$/.test(raw))return i.editReply('Enter a valid Discord user ID.');
 const target=selected?.id||raw;
 if(target){const result=await replaceWinner(g,target);if(result.error)return i.editReply(result.error);return i.editReply({content:`Replaced <@${target}> with <@${result.replacement}>. All other winners are unchanged.${result.pending?' Saved; announcement will retry automatically.':''}`,allowedMentions:none});}
 if(!await draw(g,true))return i.editReply('No new eligible entrants remain.');
}else{if(g.status!=='active')return i.editReply('This giveaway is already closed.');if(sub==='cancel'){g.status='cancelled';g.endedAt=Date.now();g.pending=true;save();await publish(g);}else await draw(g);}return i.editReply('Giveaway updated.');}finally{busy.delete(g.id);}}
return {handle,refreshStyling:async guild=>{
 if(guildId&&guild!==guildId)throw Error('Wrong guild');
 return refreshMany(guild);
}};}};
