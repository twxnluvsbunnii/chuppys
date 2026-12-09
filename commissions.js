'use strict';
const bunny = require("./chuppy-emojis");

const fs = require('node:fs');
const { timingSafeEqual, createHash } = require('node:crypto');
const path = require('node:path');
const { SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, MessageFlags, ChannelType, ModalBuilder, TextInputBuilder, TextInputStyle, PermissionFlagsBits } = require('discord.js');
const PORTFOLIO_CHANNEL = '1578532861865099357';
const PORTFOLIO_COLOR = 0xF8E8D8;
const PORTFOLIO_FOOTER_NAME = 'chuppys-footer.png';
const PORTFOLIO_LEGACY_FOOTER_NAME = 'portfolio-footer.png';
const PORTFOLIO_FOOTER_PATH = path.join(__dirname, PORTFOLIO_FOOTER_NAME);
const PORTFOLIO_FOOTER_URL = 'attachment://' + PORTFOLIO_FOOTER_NAME;
const isPortfolioFooter = url => typeof url === 'string' && [PORTFOLIO_FOOTER_NAME, PORTFOLIO_LEGACY_FOOTER_NAME].some(name => url === 'attachment://' + name || url.split('?')[0].endsWith('/' + name));
const PORTFOLIO_COMPOSITE_NAME = 'portfolio-branded.webp';
const imageNameMatches = (url,name) => typeof url === 'string' && (url === 'attachment://'+name || url.split('?')[0].endsWith('/'+name));
// Only fetch attachments or media delivered by Discord. No arbitrary URL requests.
async function downloadPortfolioImage(url){
 const source=new URL(url);
 if(source.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(source.hostname)||source.port||source.username||source.password)throw Error('Existing image is not on Discord CDN. Reattach the original picture.');
 const response=await fetch(source,{redirect:'error',signal:AbortSignal.timeout(20000)});
 if(!response.ok||!response.body)throw Error('Could not download the portfolio image. Reattach the original picture.');
 const max=20*1024*1024;
 if(Number(response.headers.get('content-length'))>max)throw Error('Portfolio image is too large (20 MB maximum).');
 const reader=response.body.getReader(),chunks=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw Error('Portfolio image is too large (20 MB maximum).');chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks);
}
async function composePortfolioImage(picture,footer){
 const sharp=require('sharp'); // Same dependency used by the branded vouch system.
 const width=1200,gap=14;
 const example=await sharp(picture,{limitInputPixels:40000000}).rotate().resize({width,height:1500,fit:'inside',withoutEnlargement:true}).ensureAlpha().png().toBuffer({resolveWithObject:true});
 const divider=await sharp(footer,{limitInputPixels:40000000}).resize({width}).ensureAlpha().png().toBuffer({resolveWithObject:true});
 return sharp({create:{width,height:example.info.height+gap+divider.info.height,channels:4,background:{r:0,g:0,b:0,alpha:0}}}).composite([{input:example.data,left:Math.floor((width-example.info.width)/2),top:0},{input:divider.data,left:0,top:example.info.height+gap}]).webp({quality:94,alphaQuality:100}).toBuffer();
}
// Prefer a single combined image. If processing fails, preserve the example
// and show the divider in a second image-only embed in the same message.
async function buildPortfolioMedia(starter,picture,footer){
 const previous=starter?.embeds.map(old=>old.image).find(img=>img?.url&&!isPortfolioFooter(img.url));
 const attachments=starter?[...starter.attachments.values()]:[];
 const isFooterAttachment=a=>[PORTFOLIO_FOOTER_NAME,PORTFOLIO_LEGACY_FOOTER_NAME].includes(a.name);
 const attachmentPath=url=>{try{const u=new URL(url);return ['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname)&&u.pathname.startsWith('/attachments/')?u.pathname:null;}catch{return null;}};
 const existing=previous&&attachments.find(a=>a.url.split('?')[0]===previous.url.split('?')[0]||previous.url==='attachment://'+a.name||(attachmentPath(a.url)&&attachmentPath(a.url)===attachmentPath(previous.url)));
 const fallback=attachments.find(a=>!isFooterAttachment(a)&&(a.contentType?.startsWith('image/')||/\.(png|jpe?g|webp|gif)$/i.test(a.name||'')));
 const original=existing||(!previous?fallback:null);
 const branded=!picture&&(original?.name===PORTFOLIO_COMPOSITE_NAME||imageNameMatches(previous?.url,PORTFOLIO_COMPOSITE_NAME));
 if(branded&&original?.name===PORTFOLIO_COMPOSITE_NAME)return {image:'attachment://'+original.name,files:[],attachments:[{id:original.id}]};
 const source=picture?.url||original?.url||previous?.url||previous?.proxyURL;
 const divider={attachment:footer,name:PORTFOLIO_FOOTER_NAME};
 if(!source)return {image:PORTFOLIO_FOOTER_URL,files:[divider],attachments:[]};
 let bytes;
 try{
  // Prefer the original attachment; retry the Discord media proxy if needed.
  try{bytes=await downloadPortfolioImage(source);}
  catch(error){if(picture||!previous?.proxyURL||previous.proxyURL===source)throw error;bytes=await downloadPortfolioImage(previous.proxyURL);}
  const combined=branded?bytes:await composePortfolioImage(bytes,footer);
  return {image:'attachment://'+PORTFOLIO_COMPOSITE_NAME,files:[{attachment:combined,name:PORTFOLIO_COMPOSITE_NAME}],attachments:[]};
 }catch(error){
  console.warn('[PORTFOLIO MEDIA FALLBACK]',error.message);
  if(branded)return {image:source,files:[],attachments:[],warning:'Existing combined image retained by URL.'};
  if(!picture&&original)return {image:'attachment://'+original.name,files:[divider],attachments:[{id:original.id}],separate:true,warning:'Used separate divider to retain the existing image.'};
  if(picture){
   if(!bytes)throw Error('Could not read the new picture. Reattach it and retry.');
   const ext=(picture.name?.match(/\.([a-z0-9]{1,8})$/i)?.[1]||'png').toLowerCase();
   const filename='portfolio-image.'+ext;
   return {image:'attachment://'+filename,files:[{attachment:bytes,name:filename},divider],attachments:[],separate:true,warning:'Used separate divider because image processing failed.'};
  }
  // A remote existing embed may not be downloadable but can still be referenced.
  return {image:source,files:[divider],attachments:[],separate:true,warning:'Kept the old image URL; reattach the original if it no longer displays.'};
 }
}

function safePortfolioError(error){
 const code=String(error?.code||'');
 const known={'50001':'Missing Access','50013':'Missing Permissions','50035':'Invalid Form Body (check forum tags or image)','10008':'Unknown Message','10003':'Unknown Channel','40058':'Forum tags are required','50083':'Thread is archived','40005':'Attachment too large'};
 if(known[code])return known[code]+' ('+code+')';
 const msg=String(error?.message||'');
 if(/Cannot find module ['"]sharp['"]/.test(msg))return 'Sharp is not installed';
 if(/Could not read the new picture|Could not finish scanning archived portfolio posts|Cannot edit the original portfolio message|Matching forum post is not owned|Forum requires a tag/.test(msg))return msg.slice(0,150);
 return 'Unexpected error'+(/^[A-Z0-9_]{1,40}$/.test(code)?' ('+code+')':'')+'; check Render logs';
}

const QUEUE_CHANNEL = '1578530841741762681';
const CLOCK = 'queue';
const READ = 'tutorial';
const PREFIX = 'chuppys_commission:';
const ITEMS = [
 ['basic-welcome','Basic welcome',150,'Sends a welcome message when someone joins.'],
 ['basic-leave','Basic leave',150,'Sends a goodbye message when someone leaves.'],
 ['advanced-leave','Advanced leave',250,'Customized goodbye embeds with member details and images.'],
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
commands.push(panel('portfolio','Create or update commission forum posts')
 .addStringOption(o=>o.setName('feature').setDescription('Select a preset feature, or leave blank for all presets').addChoices(...choices))
 .addAttachmentOption(o=>o.setName('picture').setDescription('Optional example image for a preset or custom feature'))
 .addStringOption(o=>o.setName('custom_name').setDescription('Name of a custom portfolio feature').setMinLength(1).setMaxLength(80))
 .addNumberOption(o=>o.setName('custom_price').setDescription('Price of custom feature in USD').setMinValue(0).setMaxValue(100000))
 .addStringOption(o=>o.setName('custom_description').setDescription('Description of custom feature').setMinLength(1).setMaxLength(1000)));
const queue = panel('queue','Manage the commission queue');
queue.addSubcommand(s=>s.setName('add').setDescription('Add a purchased commission to the queue').addUserOption(o=>o.setName('customer').setDescription('Customer').setRequired(true)).addStringOption(o=>o.setName('order').setDescription('Purchased features or custom order').setRequired(true).setMaxLength(700)).addNumberOption(o=>o.setName('total').setDescription('Base price in USD, before fast pass').setRequired(true).setMinValue(0.01).setMaxValue(100000)).addStringOption(o=>o.setName('fastpass').setDescription('Optional fast pass surcharge').addChoices({name:'Standard',value:'none'},{name:'Within the hour (+75%)',value:'1h'},{name:'Within 12 hours (+50%)',value:'12h'},{name:'Within 24 hours (+25%)',value:'24h'})));
queue.addSubcommand(s=>s.setName('list').setDescription('Show active commissions in the queue channel'));
queue.addSubcommand(s=>s.setName('panel').setDescription('Post the commission queue status guide in the queue channel'));
commands.push(queue);
commands.push(panel('commissionform','Send a private customer requirements form')
 .addUserOption(o=>o.setName('customer').setDescription('Customer who may submit the form').setRequired(true))
 .addStringOption(o=>o.setName('order_id').setDescription('Existing queue message ID, if already added').setMaxLength(20)));
const names = new Set(commands.map(c=>c.name));
const none = {parse:[],repliedUser:false};
const clean = s=>String(s).replace(/@/g,'＠');
const thumb = key=>bunny.url(key);
function init({client,isVerificationStaff,brand,guildId}) {
 const dir=process.env.COMMISSION_DATA_DIR||process.env.SPENDING_DATA_DIR||process.env.BILL_DATA_DIR||process.env.DATA_DIR||__dirname;
 fs.mkdirSync(dir,{recursive:true});
 const file=path.join(dir,'commissions.json');
 const data=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):{};
 const intakeFile=path.join(dir,'commission-intake.json');
 const intake=fs.existsSync(intakeFile)?JSON.parse(fs.readFileSync(intakeFile,'utf8')):{};
 function saveIntake(){fs.writeFileSync(intakeFile+'.tmp',JSON.stringify(intake,null,2),{mode:0o600});fs.renameSync(intakeFile+'.tmp',intakeFile);}
 const questions=[
  ['identity','Bot name and profile picture',220,'Name; image link or attach image in ticket'],
  ['server','Customer server ID, channel and role IDs',420,'Server ID; channel/role names and IDs (or TBD)'],
  ['features','Features, fast pass and hosting',280,'Purchased features; standard or fast pass; hosting'],
  ['design','Colors, emojis and wording',420,'Hex color; custom emojis; text and design requests'],
  ['notes','Other requirements and example images',320,'Special behavior, screenshots, questions; or None']
 ];
 function privateTicket(i){return i.channel?.type===ChannelType.GuildText && i.channel.permissionsFor(i.guild.roles.everyone)?.has(PermissionFlagsBits.ViewChannel)===false;}
 const busy=new Set();
 const portfolioBusy=new Set();
 function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(data,null,2));fs.renameSync(file+'.tmp',file);}
 const embed=(title,desc,id=CLOCK)=>new EmbedBuilder().setColor(PORTFOLIO_COLOR).setTitle(title).setDescription(desc).setThumbnail(thumb(title==='schedule'?'schedule':id)).setFooter({text:brand});
 const priceText = rows=>rows.map(([,name,cents,desc])=>`**${name} — ${money(cents)}**\n-# ${desc}`).join('\n\n');
 function orderPayload(g){
  const fee=Math.round(g.total*fast[g.pass]/100);
  return {embeds:[embed('queue',`**Customer:** <@${g.customer}>\n**Commission:** ${clean(g.order)}\n**Status:** ${g.status}\n\n**Base total:** ${money(g.total)}\n**Fast pass:** ${labels[g.pass]}${fee?` (+${money(fee)})`:''}\n**Total:** ${money(g.total+fee)}\n**Added:** <t:${Math.floor(g.created/1000)}:f>\n${g.updated?`**Updated:** <t:${Math.floor(g.updated/1000)}:R> by <@${g.staff}>\n`:''}-# Staff will update your order as it progresses.`)],components:[new ActionRowBuilder().addComponents(...statuses.map(s=>new ButtonBuilder().setCustomId(PREFIX+s.toLowerCase()).setLabel(s).setStyle(s===g.status?ButtonStyle.Success:ButtonStyle.Secondary).setDisabled(s===g.status||g.status==='Completed')))],allowedMentions:none};
 }
 async function queueChannel(i){const ch=await i.guild.channels.fetch(QUEUE_CHANNEL);if(!ch?.isTextBased()||!ch.send)throw Error('Commission queue channel is unavailable.');return ch;}
 async function handle(i){
  if((i.isButton()||i.isModalSubmit())&&i.customId.startsWith(PREFIX+'intake:')){
   const id=i.customId.slice((PREFIX+'intake:').length), r=intake[id];
   if(!r||!i.inGuild()||i.guildId!==guildId||r.guild!==i.guildId||r.channel!==i.channelId||r.customer!==i.user.id||!privateTicket(i))return i.reply({content:'This form is only for the selected customer in their private ticket.',flags:MessageFlags.Ephemeral});
   if(i.isButton()){
    const modal=new ModalBuilder().setCustomId(PREFIX+'intake:'+id).setTitle('Custom bot requirements');
    for(const [key,label,max,placeholder] of questions){const field=new TextInputBuilder().setCustomId(key).setLabel(label).setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(max).setPlaceholder(placeholder);if(r.answers?.[key])field.setValue(r.answers[key]);modal.addComponents(new ActionRowBuilder().addComponents(field));}
    return i.showModal(modal);
   }
   await i.deferReply({flags:MessageFlags.Ephemeral});
   const answers=Object.fromEntries(questions.map(([key,,max])=>[key,i.fields.getTextInputValue(key).trim().slice(0,max)]));
   if(Object.values(answers).some(v=>!v))return i.editReply('Please answer every question; use TBD or None if needed.');
   let g=r.orderId?data[r.orderId]:null;
   if(!g){const matches=Object.values(data).filter(g=>g.guild===r.guild&&g.customer===r.customer&&g.ticketChannel===r.channel&&g.status!=='Completed');if(matches.length===1)g=matches[0];}
   if(g&&(g.guild!==r.guild||g.customer!==r.customer||g.status==='Completed'))return i.editReply('This order is no longer available. Ask staff to send a new form.');
   const old={...r};r.answers=answers;r.submitted=Date.now();if(g)r.orderId=g.id;
   try{saveIntake();}catch(e){Object.assign(r,old);throw e;}
   if(g){const before={...g};g.requirements=answers;try{save();}catch(e){Object.assign(g,before);throw e;}}
   await i.channel.send({embeds:[embed('commission requirements',`**Customer:** <@${r.customer}>\n\n`+questions.map(([key,label])=>`**${label}**\n${clean(answers[key])}`).join('\n\n'),READ)],allowedMentions:none});
   return i.editReply(g?'Requirements saved and linked to your commission.':'Requirements saved. Staff can add your commission to the queue from this ticket.');
  }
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
  if(name==='commissionform'){
   if(!privateTicket(i))return i.editReply('Run this in a private customer ticket, not a public channel.');
   const customer=i.options.getUser('customer',true),orderId=i.options.getString('order_id');
   if(customer.bot)return i.editReply('Choose a human customer.');
   const member=await i.guild.members.fetch(customer.id).catch(()=>null);
   if(!member||!i.channel.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel))return i.editReply('The customer must have access to this ticket.');
   if(orderId&&(!data[orderId]||data[orderId].guild!==i.guildId||data[orderId].customer!==customer.id||data[orderId].status==='Completed'))return i.editReply('Choose an active order belonging to this customer.');
   const id=i.id;intake[id]={guild:i.guildId,channel:i.channelId,customer:customer.id,orderId:orderId||null};saveIntake();
   await i.channel.send({content:`<@${customer.id}>`,embeds:[embed('custom bot requirements','Please click below to tell us everything we need to build your bot.\n\n**Bot identity** — name and profile picture\n**Server setup** — server, channel and role IDs\n**Features** — requested systems, fast pass and hosting\n**Design** — colors, emojis and custom wording\n**Extras** — special requests and examples\n\n-# Attach screenshots or your bot profile picture in this ticket. Never send bot tokens, passwords or payment credentials.',READ)],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(PREFIX+'intake:'+id).setLabel('Fill Out Form').setStyle(ButtonStyle.Secondary).setEmoji(bunny.id(READ)))],allowedMentions:{parse:[],users:[customer.id]}});
   return i.editReply('Customer requirements form sent.');
  }
  if(name==='queue'){
   const sub=i.options.getSubcommand();const ch=await queueChannel(i);
   if(sub==='panel'){await ch.send({embeds:[embed('queue','**Noted**\n-# Your order has been received.\n\n**Processing**\n-# Your commission is being worked on.\n\n**Completed**\n-# Your commission has been finished.\n\nStaff will update your order below.')],allowedMentions:none});return i.editReply(`Queue guide posted in <#${ch.id}>.`);}
   if(sub==='list'){const active=Object.values(data).filter(g=>g.guild===i.guildId&&g.status!=='Completed').sort((a,b)=>a.created-b.created);const lines=active.map((g,n)=>`**${n+1}.** <@${g.customer}> — ${g.status} — ${labels[g.pass]}\n-# [View order](https://discord.com/channels/${g.guild}/${QUEUE_CHANNEL}/${g.id})`);const pages=[];let chunk='';for(const line of lines){if(chunk.length+line.length>3500){pages.push(chunk);chunk='';}chunk+=line+'\n\n';}if(chunk)pages.push(chunk);for(const page of pages.length?pages:['No active commissions.'])await ch.send({embeds:[embed('queue',page)],allowedMentions:none});return i.editReply(`Active queue posted in <#${ch.id}>.`);}
   const base=i.options.getNumber('total',true);const customer=i.options.getUser('customer',true);if(customer.bot)return i.editReply('Choose a human customer.');
   const g={guild:i.guildId,customer:customer.id,order:i.options.getString('order',true),total:Math.round(base*100),pass:i.options.getString('fastpass')||'none',status:'Noted',created:Date.now()};
   g.ticketChannel=i.channelId;
   const form=Object.values(intake).filter(r=>r.guild===i.guildId&&r.channel===i.channelId&&r.customer===customer.id&&!r.orderId&&r.answers).sort((a,b)=>b.submitted-a.submitted)[0];
   if(form)g.requirements=form.answers;
   const m=await ch.send(orderPayload(g));g.id=m.id;data[g.id]=g;try{save();}catch(e){delete data[g.id];await m.delete().catch(()=>{});throw e;}if(form){form.orderId=g.id;saveIntake();}return i.editReply(`Commission added: ${m.url}`);
  }
  let payload;
  if(name==='schedule')payload={embeds:[embed('schedule','**Monday - Friday**\n6pm - 11pm\n\n**Saturday**\n11am - 11pm\n\n**Sunday**\n11am - 11pm\n\n-# Eastern Time (ET)')]};
  if(name==='fastpass')payload={embeds:[embed('fast pass','**Done within the hour**\n75% of your total\n\n**Done in 12 hours**\n50% of your total\n\n**Done in 24 hours**\n25% of your total\n\n-# Fast pass fees are added to the base commission total. Subject to availability.')]};
  if(name==='prices')payload={embeds:[embed('prices',priceText(ITEMS),READ)]};
  if(name==='portfolio'){
   const feature=i.options.getString('feature'), picture=i.options.getAttachment('picture');
   const customName=i.options.getString('custom_name')?.trim(), customPrice=i.options.getNumber('custom_price'), customDesc=i.options.getString('custom_description')?.trim();
   const customRequested=i.options.getString('custom_name')!==null||customPrice!==null||i.options.getString('custom_description')!==null;
   if(customRequested&&feature)return i.editReply('Choose a preset feature OR fill in the custom options, not both.');
   if(customRequested&&(!customName||customPrice===null||!customDesc))return i.editReply('Custom posts require custom_name, custom_price and custom_description.');
   if(customRequested&&[...ITEMS.map(r=>r[1]),'Leave'].some(label=>label.toLowerCase()===customName.toLowerCase()))return i.editReply('That feature already exists. Select it from the preset feature menu instead.');
   if(customRequested&&/[\r\n]/.test(customName))return i.editReply('Use a single-line feature name.');
   if(picture&&!feature&&!customRequested)return i.editReply('Select a feature or enter a custom feature to attach its portfolio picture.');
   if(picture&&!(picture.contentType||'').startsWith('image/'))return i.editReply('Please attach an image.');
   const rows=customRequested?[['custom',clean(customName),Math.round(customPrice*100),clean(customDesc)]]:feature?ITEMS.filter(r=>r[0]===feature):ITEMS;
   if(!rows.length)return i.editReply('Unknown portfolio feature.');
   const footerPath=[PORTFOLIO_FOOTER_PATH,path.join(__dirname,PORTFOLIO_LEGACY_FOOTER_NAME)].find(p=>fs.existsSync(p));
   if(!footerPath)return i.editReply('Missing chuppys-footer.png (or portfolio-footer.png). Upload it beside commissions.js and redeploy.');
   if(portfolioBusy.has(i.guildId))return i.editReply('A portfolio update is already running. Try again shortly.');
   portfolioBusy.add(i.guildId);
   const results=[],failures=[];
   let stage='loading portfolio forum';
   try {
    const footer=await fs.promises.readFile(footerPath);
    const forum=await i.guild.channels.fetch(PORTFOLIO_CHANNEL);
    if(!forum||forum.type!==ChannelType.GuildForum)return i.editReply('The configured portfolio channel must be a Forum channel.');
    // Discover both active and archived posts, including after a restart.
    const found=new Map();
    stage='scanning active posts';
    const active=await forum.threads.fetchActive();
    for(const t of active.threads.values())if(t.parentId===forum.id)found.set(t.id,t);
    stage='scanning archived posts';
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
     const [key,label,cents]=row;
     const title=`${label} — ${money(cents)}`;
     stage=label;
     try{
     // Rename the existing Leave post to Basic leave instead of creating a duplicate.
     const normalize=value=>String(value).trim().toLowerCase().replace(/\s+/g,' ');
     const aliases={
      'basic-welcome':['Basic welc'], 'advanced-welcome':['Adv welcome','Adv welc','Advanced welc'],
      'basic-leave':['Leave','Basic leave'], 'advanced-leave':['Adv leave']
     };
     const matchesLabel=(t,value)=>{const n=normalize(t.name),v=normalize(value);return n===v||n.startsWith(v+' — ')||n.startsWith(v+' - $')||n.startsWith(v+' – ');};
     const matching=[...found.values()].filter(t=>[label,...(aliases[key]||[])].some(value=>matchesLabel(t,value)));
     const matches=matching.filter(t=>t.ownerId===client.user.id).sort((a,b)=>Number(matchesLabel(b,label))-Number(matchesLabel(a,label))||a.createdTimestamp-b.createdTimestamp);
     // Never silently create a duplicate when the matching post belongs to someone else.
     if(!matches.length&&matching.length)throw Error('Matching forum post is not owned by this bot; Discord cannot edit another author’s starter message.');
     let thread=matches.find(t=>t.id===i.channelId)||matches[0];
     const e=new EmbedBuilder().setColor(PORTFOLIO_COLOR).setTitle('portfolio').setDescription(priceText([row])).setThumbnail(thumb('portfolio'));
     let starter=null;
     if(thread){
      if(thread.locked)await thread.setLocked(false,'Update commission portfolio');
      if(thread.archived)await thread.setArchived(false,'Update commission portfolio');
      starter=await thread.fetchStarterMessage();
      if(!starter||starter.author.id!==client.user.id)throw Error('Cannot edit the original portfolio message: '+label);
     }
     // One embed image: the example followed by the full-width Chuppys divider.
     const media=await buildPortfolioMedia(starter,picture,footer);
     e.setImage(media.image);
     const message={embeds:[e],allowedMentions:none,files:media.files};
     if(media.separate)message.embeds.push(new EmbedBuilder().setColor(PORTFOLIO_COLOR).setImage(PORTFOLIO_FOOTER_URL));
     if(starter)message.attachments=media.attachments;
     if(thread){
      await starter.edit(message);
      if(thread.name!==title)await thread.setName(title);
      results.push('Updated: '+thread.url);
     }else{
      const tags=forum.availableTags||[];
      const required=forum.flags?.has?.(16)===true; // Discord RequireTag channel flag
      const eligible=tags.filter(t=>!t.moderated);
      if(required&&eligible.length!==1)throw Error('Forum requires a tag. Configure a single unmoderated tag or disable the required-tag setting.');
      thread=await forum.threads.create({name:title,message,reason:'Commission portfolio',...(required?{appliedTags:[eligible[0].id]}:{})});
      found.set(thread.id,thread);
      results.push('Created: '+thread.url);
     }
     if(media.warning)results[results.length-1]+=' — '+media.warning;
     }catch(error){
      console.error('[PORTFOLIO POST]',label,error);
      failures.push(label+': '+safePortfolioError(error));
     }
    }
    const summary=[...results,...failures.map(f=>'Failed: '+f)].join('\n');
    return i.editReply(summary.length<=1900?summary:`Updated or created: ${results.length}. Failed: ${failures.length}.\n`+failures.join('\n').slice(0,1700));
   }catch(error){
    console.error('[PORTFOLIO]',error);
    return i.editReply('Portfolio failed while '+stage+': '+safePortfolioError(error)+'. Check Render logs for [PORTFOLIO].');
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
  const view=g=>({id:g.id,guild:g.guild,customer:g.customer,order:g.order,total:g.total,pass:g.pass,status:g.status,created:g.created,updated:g.updated||g.created,requirements:g.requirements||null});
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
