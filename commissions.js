'use strict';
const fs = require('node:fs');
const { timingSafeEqual, createHash } = require('node:crypto');
const path = require('node:path');
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ChannelType } = require('discord.js');
const PORTFOLIO_CHANNEL = '1578532861865099357';
const QUEUE_CHANNEL = '1578530841741762681';
const CLOCK = '1578529554845147262';
const READ = '1578530164206215359';
const PREFIX = 'chuppys_commission:';
const ITEMS = [
 ['basic-welcome','Basic welcome',150,'Sends a welcome message when someone joins.'],
 ['leave','Leave',150,'Sends a goodbye message when someone leaves.'],
 ['advanced-welcome','Advanced welcome',250,'Customized welcome embeds with member details and images.'],
 ['verification','Verification system',250,'Lets members verify and receive a configured role.'],
 ['tickets','Tickets',550,'Creates private support or order tickets.'],
 ['ticket-reminder','Ticket reminder',200,'Reminds members or staff about pending tickets.'],
 ['reaction-roles','Reaction roles',200,'Lets members select roles using reactions.'],
 ['giveaway','Giveaway',400,'Runs timed giveaways with random winners.'],
 ['billing','Billing',350,'Creates customer bills with order and payment details.'],
 ['basic-pay','Basic pay',300,'Displays payment methods and instructions.'],
 ['basic-queue','Basic queue',250,'Tracks orders and their current status.'],
 ['basic-vouch','Basic vouch',250,'Lets customers submit feedback or vouches.'],
 ['advanced-pay','Advanced pay',400,'Interactive payment selection with customized instructions.'],
 ['advanced-queue','Advanced queue',350,'Interactive order tracking with staff status controls.'],
 ['advanced-vouch','Advanced vouch',550,'Customized vouches with tracking and counters.']
];
const choices = ITEMS.map(([value,name])=>({name,value}));
const money = cents => `$${(cents/100).toFixed(2)}`;
const fast = {'none':0,'1h':75,'12h':50,'24h':25};
const labels = {'none':'Standard','1h':'Within the hour','12h':'Within 12 hours','24h':'Within 24 hours'};
const statuses = ['Noted','Processing','Completed'];
const panel = (name,description)=>new SlashCommandBuilder().setName(name).setDescription(description);
const commands = [panel('schedule','Post commission schedule'),panel('fastpass','Post commission fast pass prices'),panel('prices','Post commission prices')];
commands.push(panel('portfolio','Create or update commission forum posts').addStringOption(o=>o.setName('feature').setDescription('Select one feature to showcase, or leave blank for all').addChoices(...choices)).addAttachmentOption(o=>o.setName('picture').setDescription('Optional example image (select a feature first)')));
const queue = panel('queue','Manage the commission queue');
queue.addSubcommand(s=>s.setName('add').setDescription('Add a purchased commission to the queue').addUserOption(o=>o.setName('customer').setDescription('Customer').setRequired(true)).addStringOption(o=>o.setName('order').setDescription('Purchased features or custom order').setRequired(true).setMaxLength(700)).addNumberOption(o=>o.setName('total').setDescription('Base price in USD, before fast pass').setRequired(true).setMinValue(0.01).setMaxValue(100000)).addStringOption(o=>o.setName('fastpass').setDescription('Optional fast pass surcharge').addChoices({name:'Standard',value:'none'},{name:'Within the hour (+75%)',value:'1h'},{name:'Within 12 hours (+50%)',value:'12h'},{name:'Within 24 hours (+25%)',value:'24h'})));
queue.addSubcommand(s=>s.setName('list').setDescription('Show active commissions in the queue channel'));
queue.addSubcommand(s=>s.setName('panel').setDescription('Post the commission queue status guide in the queue channel'));
commands.push(queue);
const names = new Set(commands.map(c=>c.name));
const none = {parse:[],repliedUser:false};
const clean = s=>String(s).replace(/@/g,'＠');
const thumb = id=>`https://cdn.discordapp.com/emojis/${id}.png?size=128&quality=lossless`;
function init({client,isVerificationStaff,brand,guildId}) {
 const dir=process.env.COMMISSION_DATA_DIR||process.env.SPENDING_DATA_DIR||process.env.BILL_DATA_DIR||process.env.DATA_DIR||__dirname;
 fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'commissions.json');
 const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
 const busy=new Set();
 const portfolioBusy=new Set();
 function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));fs.renameSync(file+'.tmp',file);}
 const embed=(title,desc,id=CLOCK)=>new EmbedBuilder().setColor(0xffffff).setTitle(title).setDescription(desc).setThumbnail(thumb(id)).setFooter({text:brand});
 const priceText = rows=>rows.map(([,name,cents,desc])=>`**${name} — ${money(cents)}**\n-# ${desc}`).join('\n\n');
 function orderPayload(g){
  const fee=Math.round(g.total*fast[g.pass]/100);
  return {embeds:[embed('queue',`**Customer:** <@${g.customer}>\n**Commission:** ${clean(g.order)}\n**Status:** ${g.status}\n\n**Base total:** ${money(g.total)}\n**Fast pass:** ${labels[g.pass]}${fee?` (+${money(fee)})`:''}\n**Total:** ${money(g.total+fee)}\n**Added:** <t:${Math.floor(g.created/1000)}:f>\n${g.updated?`**Updated:** <t:${Math.floor(g.updated/1000)}:R> by <@${g.staff}>\n`:''}-# Staff will update your order as it progresses.`)],components:[new ActionRowBuilder().addComponents(...statuses.map(s=>new ButtonBuilder().setCustomId(PREFIX+s.toLowerCase()).setLabel(s).setStyle(s===g.status?ButtonStyle.Success:ButtonStyle.Secondary).setDisabled(s===g.status||g.status==='Completed')))],allowedMentions:none};
 }
 async function queueChannel(i){const ch=await i.guild.channels.fetch(QUEUE_CHANNEL);if(!ch?.isTextBased()||!ch.send)throw Error('Commission queue channel is unavailable.');return ch;}
 async function handle(i){
  if(!i.inGuild()||(guildId&&i.guildId!==guildId)||!isVerificationStaff(i.member))return i.reply({content:'Only staff can manage commissions.',flags:MessageFlags.Ephemeral});
  await i.deferReply({flags:MessageFlags.Ephemeral});
  if(i.isButton()){
   const g=data[i.message.id];const next=statuses.find(s=>PREFIX+s.toLowerCase()===i.customId);
   if(!g||g.guild!==i.guildId||i.channelId!==QUEUE_CHANNEL||!next)return i.editReply('Order not found.');
   if(busy.has(g.id))return i.editReply('This order is being updated. Try again.');
   if(g.status==='Completed')return i.editReply('This commission is already completed.');
   if(next===g.status)return i.editReply('Already set to that status.');
   busy.add(g.id);
   try{const previous={...g};Object.assign(g,{status:next,updated:Date.now(),staff:i.user.id});try{save();}catch(e){Object.assign(g,previous);throw e;}await i.message.edit(orderPayload(g));return i.editReply(`Order updated to ${next}.`);}finally{busy.delete(g.id);}
  }
  const name=i.commandName;
  if(name==='queue'){
   const sub=i.options.getSubcommand();const ch=await queueChannel(i);
   if(sub==='panel'){await ch.send({embeds:[embed('queue','**Noted**\n-# Your order has been received.\n\n**Processing**\n-# Your commission is being worked on.\n\n**Completed**\n-# Your commission has been finished.\n\nStaff will update your order below.')],allowedMentions:none});return i.editReply(`Queue guide posted in <#${ch.id}>.`);}
   if(sub==='list'){const active=Object.values(data).filter(g=>g.guild===i.guildId&&g.status!=='Completed').sort((a,b)=>a.created-b.created);const lines=active.map((g,n)=>`**${n+1}.** <@${g.customer}> — ${g.status} — ${labels[g.pass]}\n-# [View order](https://discord.com/channels/${g.guild}/${QUEUE_CHANNEL}/${g.id})`);const pages=[];let chunk='';for(const line of lines){if(chunk.length+line.length>3500){pages.push(chunk);chunk='';}chunk+=line+'\n\n';}if(chunk)pages.push(chunk);for(const page of pages.length?pages:['No active commissions.'])await ch.send({embeds:[embed('queue',page)],allowedMentions:none});return i.editReply(`Active queue posted in <#${ch.id}>.`);}
   const base=i.options.getNumber('total',true);const customer=i.options.getUser('customer',true);if(customer.bot)return i.editReply('Choose a human customer.');
   const g={guild:i.guildId,customer:customer.id,order:i.options.getString('order',true),total:Math.round(base*100),pass:i.options.getString('fastpass')||'none',status:'Noted',created:Date.now()};
   const m=await ch.send(orderPayload(g));g.id=m.id;data[g.id]=g;try{save();}catch(e){delete data[g.id];await m.delete().catch(()=>{});throw e;}return i.editReply(`Commission added: ${m.url}`);
  }
  let payload;
  if(name==='schedule')payload={embeds:[embed('schedule','**Monday - Friday**\n6pm - 11pm\n\n**Saturday**\n11am - 11pm\n\n**Sunday**\n11am - 11pm\n\n-# Eastern Time (ET)')]};
  if(name==='fastpass')payload={embeds:[embed('fast pass','**Done within the hour**\n75% of your total\n\n**Done in 12 hours**\n50% of your total\n\n**Done in 24 hours**\n25% of your total\n\n-# Fast pass fees are added to the base commission total. Subject to availability.')]};
  if(name==='prices')payload={embeds:[embed('prices',priceText(ITEMS),READ)]};
  if(name==='portfolio'){
   const feature=i.options.getString('feature'), picture=i.options.getAttachment('picture');
   if(picture&&!feature)return i.editReply('Select a feature to attach its portfolio picture.');
   if(picture&&!(picture.contentType||'').startsWith('image/'))return i.editReply('Please attach an image.');
   const rows=feature?ITEMS.filter(r=>r[0]===feature):ITEMS;
   if(!rows.length)return i.editReply('Unknown portfolio feature.');
   if(portfolioBusy.has(i.guildId))return i.editReply('A portfolio update is already running. Try again shortly.');
   portfolioBusy.add(i.guildId);
   const results=[];
   try {
    const forum=await i.guild.channels.fetch(PORTFOLIO_CHANNEL);
    if(!forum||forum.type!==ChannelType.GuildForum)return i.editReply('The configured portfolio channel must be a Forum channel.');
    // Discover both active and archived posts, including after a restart.
    const found=new Map();
    const active=await forum.threads.fetchActive();
    for(const t of active.threads.values())if(t.parentId===forum.id)found.set(t.id,t);
    let before;
    while(true){
     const page=await forum.threads.fetchArchived({type:'public',limit:100,...(before?{before}:{})});
     for(const t of page.threads.values())if(t.parentId===forum.id)found.set(t.id,t);
     if(!page.hasMore)break;
     const oldest=Math.min(...Array.from(page.threads.values(),t=>t.archiveTimestamp||Infinity));
     if(!Number.isFinite(oldest)||(before&&oldest>=before.getTime()))throw Error('Could not finish scanning archived portfolio posts.');
     before=new Date(oldest);
    }
    for(const row of rows){
     const [,label,cents]=row;
     const title=`${label} — ${money(cents)}`;
     const matches=[...found.values()].filter(t=>t.ownerId===client.user.id&&(t.name===label||t.name.startsWith(label+' — '))).sort((a,b)=>a.createdTimestamp-b.createdTimestamp);
     let thread=matches[0];
     const e=embed('portfolio',priceText([row]),READ);
     const message={embeds:[e],allowedMentions:none};
     if(picture){
      const ext=(picture.name.split('.').pop()||'png').replace(/[^a-zA-Z0-9]/g,'')||'png';
      const filename='portfolio-image.'+ext;
      e.setImage('attachment://'+filename);
      message.files=[{attachment:picture.url,name:filename}];
     }
     if(thread){
      if(thread.locked)await thread.setLocked(false,'Update commission portfolio');
      if(thread.archived)await thread.setArchived(false,'Update commission portfolio');
      const starter=await thread.fetchStarterMessage();
      if(!starter||starter.author.id!==client.user.id)throw Error('Cannot edit the original portfolio message: '+label);
      if(picture)message.attachments=[];
      else if(starter.embeds[0]?.image?.url)e.setImage(starter.embeds[0].image.url);
      await starter.edit(message);
      if(thread.name!==title)await thread.setName(title);
      results.push('Updated: '+thread.url);
     }else{
      thread=await forum.threads.create({name:title,message,reason:'Commission portfolio'});
      found.set(thread.id,thread);
      results.push('Created: '+thread.url);
     }
    }
    return i.editReply(results.join('\n'));
   }catch(error){
    console.error('[PORTFOLIO]',error);
    return i.editReply((results.length?results.join('\n')+'\n\n':'')+'Portfolio update stopped. Check bot permissions and any required forum tags, then retry.');
   }finally{portfolioBusy.delete(i.guildId);}
  }
  if(!payload)return i.editReply('Unknown commission command.');
  await i.channel.send({...payload,allowedMentions:none});return i.editReply('Panel posted.');
 }
 // Main queue is authoritative. Only the configured dev service may access it.
 const digest = x => createHash('sha256').update(x).digest();
 async function bridge(req,res){
  const reply=(code,body)=>{res.writeHead(code,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  const secret=process.env.COMMISSION_SYNC_SECRET||'';
  if(secret.length<32||!guildId)return reply(503,{error:'Bridge not configured'});
  if(!timingSafeEqual(digest(req.headers.authorization||''),digest('Bearer '+secret)))return reply(401,{error:'Unauthorized'});
  if(!client.isReady())return reply(503,{error:'Bot not ready'});
  const view=g=>({id:g.id,guild:g.guild,customer:g.customer,order:g.order,total:g.total,pass:g.pass,status:g.status,created:g.created,updated:g.updated||g.created});
  try {
   if(req.method==='GET')return reply(200,{orders:Object.values(data).filter(g=>g.guild===guildId).map(view)});
   if(req.method!=='POST')return reply(405,{error:'Method not allowed'});
   let raw='';for await(const chunk of req){raw+=chunk;if(raw.length>4096)return reply(413,{error:'Too large'});}
   const {id,status,expected}=JSON.parse(raw);const g=data[id];
   if(!g||g.guild!==guildId||!statuses.includes(status))return reply(404,{error:'Unknown order or status'});
   if(busy.has(id))return reply(409,{error:'Order busy; retry'});
   if(g.status!==status&&(g.status==='Completed'||(g.updated||g.created)!==expected))return reply(409,{error:'Order changed; refresh first'});
   busy.add(id);
   try{
    if(g.status!==status){const before={...g};Object.assign(g,{status,updated:Date.now(),staff:client.user.id});try{save();}catch(e){Object.assign(g,before);throw e;}}
    const guild=await client.guilds.fetch(guildId);const ch=await guild.channels.fetch(QUEUE_CHANNEL);await ch.messages.edit(id,orderPayload(g));
    return reply(200,{order:view(g)});
   }finally{busy.delete(id);}
  }catch(e){console.error('[COMMISSION BRIDGE]',e);return reply(500,{error:'Queue update failed; check main logs and retry'});}
 }
 return {handle,bridge};
}
module.exports={commands,names,PREFIX,init};
