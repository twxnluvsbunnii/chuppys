"use strict";


// CHUPPYS VOUCH SYSTEM — Discord.js v14 / Render
const { SlashCommandBuilder, EmbedBuilder, MessageFlags, PermissionsBitField, Events } = require("discord.js");

const BRAND = ".gg/chuppys";
const WHITE = 0x2B2D31;
const VOUCH_BEIGE = 0x2B2D31; // matched from the uploaded Chuppys art
const EPHEMERAL = MessageFlags.Ephemeral;
const CLIENT_ROLE_ID = "1550373434301878282";

// The server now has only two public vouch destinations.
// personal = chuppy-vouches; market = market-vouches.
const CHANNELS = Object.freeze({personal:"1562227276051910676",market:"1530811494168657980",giveaway:"1562227276051910676",invite:"1562227276051910676",converter:"1562227276051910676",middleman:"1562227276051910676"});
const SELLERS = [
 ["1530733554869473320","minitwxn",true],
 ["1490962480963260466","twxn",true],
 ["1079241163455873074","felony",false],
 ["1473335012769267807","kitako",false],
 ["1398772218359451668","jay",false],
 ["607007033891225601","dman",false],
 ["1457452077918847199","vynx",false],
 ["1484688432470036628","lv",false],
 ["780184708059234335", "lgm", false],
 ["1318095981031719015", "grief", false],
 ["979242820093227089", "vow", false],
 ["1528156802884305018", "waffleana", false]
].map(([id,name,personal])=>({id,name:`${name}`,personal,plainName:name}));
const SPECIAL_HOSTS=SELLERS.filter(s=>s.personal);
const CONVERTER_HOSTS=SELLERS.filter(s=>s.personal||s.plainName==="jay");
const MIDDLEMAN_HOSTS=CONVERTER_HOSTS;
const VOUCH_TYPES=Object.freeze({MARKET:"market",GIVEAWAY:"giveaway",INVITE:"invite",CONVERTER:"converter",MIDDLEMAN:"middleman"});
const MARKET_TRANSACTIONS=Object.freeze({PURCHASE:"purchase",CASHOUT:"cashout"});
const getSeller=id=>SELLERS.find(s=>s.id===id)||null;
const isSpecialHost=id=>SPECIAL_HOSTS.some(s=>s.id===id);
const sellerChoices=sellers=>sellers.map(s=>({name:s.name,value:s.id}));
const safeText=(value,max=500)=>String(value??"").replace(/@/g,"＠").replace(/</g,"‹").replace(/>/g,"›").trim().slice(0,max);

async function replyPrivate(interaction,payload){
 const data=typeof payload==="string"?{content:payload}:{...payload};
 data.allowedMentions={parse:[]};
 if(interaction.deferred){try{return await interaction.editReply(data);}catch(e){if(Number(e.code)!==10008)throw e;return interaction.followUp({...data,flags:EPHEMERAL});}}
 if(interaction.replied)return interaction.followUp({...data,flags:EPHEMERAL});
 return interaction.reply({...data,flags:EPHEMERAL});
}

function isValidProof(proof){
 if(!proof?.url)return false;
 const contentType=String(proof.contentType||"").toLowerCase(), filename=String(proof.name||"");
 const validExtension=/\.(png|jpg|jpeg|gif|webp)$/i.test(filename);
 return contentType?["image/png","image/jpeg","image/gif","image/webp"].includes(contentType)&&(!filename.includes(".")||validExtension):validExtension;
}

function getVouchChannelId(sellerId,type){
 const seller=getSeller(sellerId);
 if(!seller)throw new Error("That seller is not in the seller list.");
 if(type===VOUCH_TYPES.MARKET)return seller.personal?CHANNELS.personal:CHANNELS.market;
 if(!Object.values(VOUCH_TYPES).includes(type))throw new Error("Invalid vouch category.");
 if(type===VOUCH_TYPES.CONVERTER){
  if(!CONVERTER_HOSTS.some(s=>s.id===sellerId))throw new Error("Only minitwxn, twxn and jay can receive converter vouches.");
  return CHANNELS[type];
 }
 if(type===VOUCH_TYPES.MIDDLEMAN){
  if(!MIDDLEMAN_HOSTS.some(s=>s.id===sellerId))throw new Error("Only minitwxn, twxn and jay can receive middleman vouches.");
  return CHANNELS[type];
 }
 if(type!==VOUCH_TYPES.GIVEAWAY&&!isSpecialHost(sellerId))throw new Error("Only minitwxn and twxn can receive this category of vouch.");
 return CHANNELS[type];
}

function person(sub,name,description,sellers){return sub.addStringOption(o=>o.setName(name).setDescription(description).setRequired(true).addChoices(...sellerChoices(sellers)));}
function textOption(sub,name,description,max=500,required=true){return sub.addStringOption(o=>o.setName(name).setDescription(description).setRequired(required).setMinLength(1).setMaxLength(max));}
function ratingProof(sub,ratingDescription,proofDescription){return sub.addIntegerOption(o=>o.setName("rating").setDescription(ratingDescription).setRequired(true).setMinValue(1).setMaxValue(5)).addAttachmentOption(o=>o.setName("proof").setDescription(proofDescription).setRequired(true));}

const vouchCommand=new SlashCommandBuilder().setName("vouch").setDescription("Submit a Chuppys vouch.")
 .addStringOption(o=>o.setName("type").setDescription("Choose your vouch type").setRequired(true).addChoices(...[["Purchase","purchase"],["Cash Out","cashout"],["Giveaway","giveaway"],["Invite Challenge","invite"],["Converter","converter"],["Middleman","middleman"]].map(([name,value])=>({name,value}))))
 .addStringOption(o=>o.setName("seller").setDescription("Choose your seller, host, converter or middleman").setRequired(true).addChoices(...sellerChoices(SELLERS)))
 .addIntegerOption(o=>o.setName("rating").setDescription("Rate your experience from 1 to 5").setRequired(true).setMinValue(1).setMaxValue(5))
 .addAttachmentOption(o=>o.setName("proof").setDescription("Upload screenshot proof").setRequired(true))
 .addStringOption(o=>o.setName("details").setDescription("What you purchased, cashed out, won, received, converted or traded").setRequired(true).setMinLength(1).setMaxLength(500))
 .addStringOption(o=>o.setName("fee").setDescription("Required for converter vouches: fee paid").setMaxLength(100))
 .addStringOption(o=>o.setName("feedback").setDescription("Optional middleman feedback").setMaxLength(500));

// Staff-only migration. Edits existing bot posts instead of reposting them.
const refreshCommand=new SlashCommandBuilder().setName('refreshvouches')
 .setDescription('Refresh vouch appearance only in both vouch channels')
 .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageGuild)
 .addChannelOption(o=>o.setName('channel').setDescription('Optional: refresh just one vouch channel'))
 .addStringOption(o=>o.setName('before').setDescription('Optional: resume before a message ID (requires channel)'));
let refreshing=false;
const legacyFooterNames=new Set(['chuppys-footer.png','chuppys-vouch-brand.png','chuppys-vouch-brand-trimmed.png','portfolio-footer.png']);
const imageName=url=>{try{return decodeURIComponent(new URL(url).pathname.split('/').pop());}catch{return String(url||'').replace('attachment://','');}};
async function fetchOldImage(url){
 const u=new URL(url);
 if(u.protocol!=='https:'||!['cdn.discordapp.com','media.discordapp.net'].includes(u.hostname))throw Error('Unexpected proof URL');
 const r=await fetch(u,{signal:AbortSignal.timeout(15000)});
 if(!r.ok||!r.body)throw Error('Proof download failed');
 let size=0;const chunks=[];const reader=r.body.getReader();
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>20*1024*1024)throw Error('Image exceeds size limit');chunks.push(Buffer.from(value));}}
 finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks);
}
async function cropOldProof(buffer,footerPath){
 const sharp=require('sharp');
 const {data:brand,info:b}=await sharp(footerPath,{limitInputPixels:40000000}).trim().resize({width:1200}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const {data:raw,info:r}=await sharp(buffer,{limitInputPixels:40000000}).ensureAlpha().raw().toBuffer({resolveWithObject:true});
 const top=r.height-b.height-14;
 if(r.width!==1200||b.width!==1200||top<1||top>1500||r.channels!==4||b.channels!==4)throw Error('Unexpected combined proof dimensions');
 // The old composer inserted a 14px fully transparent gap before the bunny image.
 for(let y=top+2;y<top+12;y++)for(let x=0;x<1200;x++)if(raw[(y*1200+x)*4+3]>8)throw Error('No matching divider gap');
 // Verify the actual graphic against the shared file, allowing WebP compression.
 let diff=0,n=0,alphaDiff=0;
 for(let y=0;y<b.height;y+=3)for(let x=0;x<1200;x+=3){
  const i=(y*1200+x)*4,j=((top+14+y)*1200+x)*4;
  alphaDiff+=Math.abs(brand[i+3]-raw[j+3]);n++;
  if(brand[i+3]>220&&raw[j+3]>220)diff+=Math.abs(brand[i]-raw[j])+Math.abs(brand[i+1]-raw[j+1])+Math.abs(brand[i+2]-raw[j+2]);
 }
 if(!n||alphaDiff/n>9||diff/n>24)throw Error('Banner does not match the supplied graphic');
 // Remove only the confirmed bottom banner and gap. Preserve proof area exactly.
 return sharp(buffer).extract({left:0,top:0,width:1200,height:top}).png().toBuffer();
}
// Read the recipient from the labelled seller/host/converter/middleman field,
// never from the buyer, proof, feedback, or a random mention in the message.
function findVouchRecipient(embed){
 const ids=new Set();
 const labels=/^(?:seller|host|converter|middle\s*man|giveaway host|vouched for|sold by)$/i;
 for(const line of String(embed.description||'').split(/\r?\n/)){
  const plain=line.replace(/<a?:[A-Za-z0-9_]+:\d+>/g,'').replace(/\*\*/g,'').replace(/^\s*[-•]\s*/,'').trim();
  const match=plain.match(/^([^:]+):\s*<@!?(\d{17,20})>\s*$/);
  if(match&&labels.test(match[1].trim()))ids.add(match[2]);
 }
 for(const field of embed.fields||[]){
  const match=String(field.value||'').trim().match(/^<@!?(\d{17,20})>$/);
  if(match&&labels.test(String(field.name||'').replace(/<a?:[A-Za-z0-9_]+:\d+>/g,'').replace(/\*/g,'').replace(/:\s*$/,'').trim()))ids.add(match[1]);
 }
 return ids.size===1?[...ids][0]:null;
}
const OLD_VOUCH_REACTION_IDS = new Set(["1561094713153429746","1561197586554036318","1565501941675462719","1579970442259730473","1579949406843838495","1579995614047903795"]);
function cleanVouchEmojiText(value){return typeof value==='string'?value.replace(/<a?:[A-Za-z0-9_]+:\d+>/g,'').replace(/[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D♡]/gu,'').trim():value;}
async function refreshVouchReaction(message){let removed=0;for(const r of message.reactions.cache.values())if(r.me){await r.users.remove(message.client.user.id);removed++;}return {added:0,removed};}
function isVouchTitle(title){
 return /^(?:new vouch|(?:market|purchase|cash[ -]?out|giveaway|invite(?: challenge)?|converter|middle\s*man) vouch)$/i.test(String(title||'').replace(/<a?:[A-Za-z0-9_]+:\d+>/g,'').trim());
}
const recoveryRows = new Map(`1585301222473338973 1530733554869473320 1398772218359451668
1585341174527295499 1494112860341670020 1398772218359451668
1585410097142567126 1225580455600853136 1530733554869473320
1585441767509987461 1168321343205421148 979242820093227089
1585448760417329183 1532529127977123841 1490962480963260466
1585470301947297813 1381473377696350238 1398772218359451668
1585470425125884117 1381473377696350238 1398772218359451668
1585534815455805491 1404297532087205932 1490962480963260466
1585634743934779433 1460971360565330014 1490962480963260466
1585660765044609206 727673410737668107 1398772218359451668
1585669498495565865 894359435063996516 1457452077918847199
1585677676667080705 1543727068339249212 1490962480963260466
1585679891766976513 1513304122508578998 1490962480963260466
1585733075822968923 1508619700156760265 780184708059234335
1585767691459887376 593853174222422055 1490962480963260466
1585770076597133456 1370818021484134400 1490962480963260466
1585776922531602564 1528156802884305018 1490962480963260466
1585779388195147849 1528156802884305018 1490962480963260466
1585792400247488684 937027469528137768 1490962480963260466
1585794105382805516 937027469528137768 1490962480963260466
1585799963563135140 1551094275595313252 1490962480963260466
1585825830624297021 1304898371764621372 1490962480963260466
1585839091918831757 1347668359696744590 780184708059234335
1585839785841528897 1575216326941606020 780184708059234335
1585839907174228054 467877176545378304 979242820093227089
1585858246449565797 1375538403864608828 1490962480963260466
1585859092369637377 1065453091006189670 1530733554869473320
1585904156286263317 842154018809708574 1473335012769267807
1585904384456261668 842154018809708574 1473335012769267807
1585913629369180235 1575216326941606020 780184708059234335
1585916441255874755 1575216326941606020 780184708059234335
1585919275472912485 1575216326941606020 780184708059234335
1585930074564206624 754123906301952071 780184708059234335
1586025950506913823 1559268968391246037 1490962480963260466
1586077382056349818 1363314719452041398 1398772218359451668
1586086703620165674 1254804005880594486 780184708059234335
1586094485375553547 1018319891922681937 1490962480963260466
1586128080823656590 1403573117498032220 1490962480963260466
1586159334436638772 1312229433599459451 1530733554869473320
1586171045663088693 1124114869382299768 1490962480963260466
1586177479607980094 1575216326941606020 1490962480963260466
1586183775187108021 1575216326941606020 1490962480963260466
1586183950764740680 1075486452948934758 1530733554869473320
1586185363674894398 503701656152834070 1457452077918847199
1586188906213285899 1160173108561461288 1490962480963260466
1586192084203737203 989306308979208212 1530733554869473320
1586333197652721755 1429823655814238248 780184708059234335
1586421666760888421 1003699224099168277 1530733554869473320
1586421847132471458 1003699224099168277 1398772218359451668
1586424693165002934 1003699224099168277 1530733554869473320`.split('\n').map(line=>{const [id,client,seller]=line.split(' ');return [id,{client,seller}];}));
function recoverVouchText(text,record){
 if(typeof text!=='string'||!record)return text;
 return text.replace(/^(\s*(?:\*\*)?(seller|host|converter|middle\s*man|client|buyer|customer|vouched by|submitted by)(?:\*\*)?\s*:(?:\*\*)?\s*)(?:<@!?\d{17,20}>|@?unknown[- ]user)(?=\s*$)/gim,(_,prefix,label)=>prefix+'<@'+(/^(client|buyer|customer|vouched by|submitted by)$/i.test(label)?record.client:record.seller)+'>');
}
function recoverVouchComponents(parts,record){
 for(const x of parts){if(x.type===10)x.content=recoverVouchText(x.content,record);if(x.components)recoverVouchComponents(x.components,record);}
 if(record)for(const x of parts)if(x.type===10&&/^(?:<@!?\d{17,20}>|@?unknown[- ]user)$/i.test(x.content.trim()))x.content='<@'+record.seller+'>';
}

async function refreshOneVouch(message){
 if(message.author?.id!==message.client.user.id)return {changed:false,issues:[]};
 const candidate=message.embeds.some(e=>isVouchTitle(e.title)) || (message.nativeThemeRawComponents||message.components||[]).some(c=>{const j=c.toJSON?.()||c;return j.type===17&&(j.components||[]).some(x=>x.type===10&&isVouchTitle(String(x.content||'').replace(/^[*#\s]+|[*\s]+$/g,'')));});
 if(!candidate&&!recoveryRows.has(message.id))return {changed:false,issues:[]};
 const route=`/channels/${message.channelId}/messages/${message.id}`;
 const live=await message.client.rest.get(route);
 const raw=JSON.parse(JSON.stringify(live.components||[]));
 const cat='https://cdn.discordapp.com/emojis/1586180412114341918.png';
 const divider=url=>/^(?:chuppys-banner-)?(?:dividerclear|dividerskinnyclear|dividerskinny|divider)\.png$/i.test(imageName(url));
 const footer='-# chuppy’s market';
 // Restore mention resolution from the original raw text, even when Discord's mention cache is empty.
 const originalRaw=JSON.stringify(raw);
 const record=recoveryRows.get(message.id);
 if(record)recoverVouchComponents(raw,record);
 const mentionSource=JSON.stringify([raw,message.content,message.embeds.map(e=>e.toJSON()),record?`<@${record.client}> <@${record.seller}>`:'']);
 const users=[...new Set([...mentionSource.matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]).concat((live.mentions||[]).map(u=>u.id)))];
 const roles=[...new Set([...mentionSource.matchAll(/<@&(\d{17,20})>/g)].map(m=>m[1]).concat(live.mention_roles||[]))];
 if(users.length>100||roles.length>100)return {changed:false,issues:['Mention limit exceeded; left intact']};
 const noMentions={parse:[],users,roles,replied_user:false};
 if(message.flags?.has(32768)){
  const containers=raw.filter(c=>c.type===17 && (c.components||[]).some(x=>x.type===10 && isVouchTitle(String(x.content||'').replace(/^[*#\s]+|[*\s]+$/g,''))));
  if(containers.length!==1)return {changed:false,issues:[]};
  const before=originalRaw, c=containers[0];
  delete c.accent_color;
  c.components=c.components.flatMap(x=>{
   if(x.type!==12)return [x];
   const items=(x.items||[]).filter(i=>!divider(i.media?.url));
   return items.length?[{...x,items}]:[];
  });
  const parts=c.components;
  if(!parts.some(x=>x.type===9&&x.accessory?.type===11)){
   const i=parts.findIndex((x,j)=>j>0&&x.type===10&&/\*\*(?:seller|host|converter|middleman|client):/i.test(x.content||''));
   if(i>=0)parts.splice(i,1,{type:9,components:[parts[i]],accessory:{type:11,media:{url:cat}}});
  }
  if(parts.at(-1)?.type===10&&parts.at(-1).content===footer&&parts.at(-2)?.type!==14)parts.splice(parts.length-1,0,{type:14,divider:true,spacing:1});
  if(JSON.stringify(raw)===before&&users.every(id=>(live.mentions||[]).some(u=>u.id===id))&&roles.every(id=>(live.mention_roles||[]).includes(id)))return {changed:false,issues:[]};
  await message.client.rest.patch(route,{body:{components:raw,allowed_mentions:noMentions}});
  return {changed:true,issues:[]};
 }
 const original=message.embeds.find(e=>isVouchTitle(e.title));
 if(!original)return {changed:false,issues:[]};
 const embeds=message.embeds.map(e=>e.toJSON());
 const before=JSON.stringify(embeds);
 const e=embeds[message.embeds.indexOf(original)];
 delete e.color;e.thumbnail={url:cat};
 if(record){e.description=recoverVouchText(e.description,record);for(const f of e.fields||[]){const label=f.name.replace(/\*/g,'').replace(/:$/,'').trim();if(/^(seller|host|converter|middle\s*man|client|buyer|customer|vouched by|submitted by)$/i.test(label)&&/^(?:<@!?\d{17,20}>|@?unknown[- ]user)$/i.test(f.value.trim()))f.value='<@'+(/^(client|buyer|customer|vouched by|submitted by)$/i.test(label)?record.client:record.seller)+'>';}}
 const filtered=embeds.filter(x=>x===e||x.title||x.description||x.fields?.length||!divider(x.image?.url));
 if(JSON.stringify(filtered)===before&&!users.length&&!roles.length)return {changed:false,issues:[]};
 await message.client.rest.patch(route,{body:{embeds:filtered,...(record&&/^(?:<@!?\d{17,20}>|@?unknown[- ]user)$/i.test((message.content||'').trim())?{content:`<@${record.seller}>`}:{}),allowed_mentions:noMentions}});
 return {changed:true,issues:[]};
}
async function refreshVouches(i){
 if(!i.inGuild()||!i.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild))return replyPrivate(i,'Only staff with Manage Server can refresh vouches.');
 const chosen=i.options.getChannel('channel'),resume=i.options.getString('before');
 if(chosen&&!Object.values(CHANNELS).includes(chosen.id))return replyPrivate(i,'Select one of the configured vouch channels.');
 if(resume&&(!chosen||!/^\d{17,20}$/.test(resume)))return replyPrivate(i,'To resume, select a vouch channel and enter a valid message ID.');
 await i.deferReply({flags:EPHEMERAL});
 try {const result=await refreshGuildVouches(i.guild,chosen?.id,resume);return i.editReply({content:result.text,allowedMentions:{parse:[]}});}
 catch(e){return replyPrivate(i,'Vouch refresh stopped: '+safeText(e.message,250));}
}
async function refreshGuildVouches(guild,chosenId,resume){
 if(refreshing)throw Error('A vouch refresh is already running.');
 if(chosenId&&!Object.values(CHANNELS).includes(chosenId))throw Error('Invalid vouch channel');
 const fs=require('node:fs'),path=require('node:path');
 const footerPath=['chuppys-footer.png','chuppys-vouch-brand.png','portfolio-footer.png'].map(n=>path.join(__dirname,n)).find(p=>fs.existsSync(p));
 refreshing=true;
 console.log("[VOUCH REFRESH] Started",guild.id,chosenId||"both channels");
 let updated=0,skipped=0,failed=0,review=0,added=0,removed=0;const errors=[];
 const deadline=Date.now()+9*60*1000;
 const result=(extra='')=>({updated,failed,text:`Vouches: ${updated} updated, ${skipped} unchanged, ${review} need review, ${failed} failed.${extra}${errors.length?'\n'+errors.join('\n'):''}`});
 try{
  for(const id of chosenId?[chosenId]:[...new Set(Object.values(CHANNELS))]){
   let before=resume||undefined;
   try{
    const channel=await guild.channels.fetch(id);
    if(!channel?.messages)throw Error('Channel unavailable');
    while(true){
     const page=await channel.messages.fetch({limit:100,cache:false,...(before?{before}:{})});
     if(!page.size)break;
     const ordered=[...page.entries()].map(([id,m])=>({id:String(m?.id || id),message:m}));
     if(ordered.some(x=>!x.message || !/^\d{17,20}$/.test(x.id)))throw Error('Invalid message ID returned by Discord; pagination stopped safely');
     ordered.sort((a,b)=>b.id.length-a.id.length || b.id.localeCompare(a.id));
     if(before && (ordered[0].id.length>before.length || (ordered[0].id.length===before.length && ordered[0].id>=before)))throw Error('Vouch pagination did not advance');
     for(const {id:messageId,message} of ordered){
      if(Date.now()>deadline)return result(` Time limit in <#${id}>; resume /refreshvouches channel:<#${id}> before:${before||'(omit)'}. Other channels may remain.`);
      try{
       const r=await refreshOneVouch(message,footerPath);
       if(r.changed)updated++;else skipped++;
       added+=r.added||0;removed+=r.removed||0;
       if(r.issues.length){review++;console.warn('[VOUCH REFRESH REVIEW]',message.id,r.issues.join('; '));if(errors.length<3)errors.push(`${message.url} — ${safeText(r.issues.join('; '),150)}`);}
      }catch(e){failed++;console.warn('[VOUCH REFRESH]',message.id,e.stack||e.message);if(errors.length<3)errors.push(`${message.url} — ${safeText(e.message,120)}`);}
      before=messageId;
     }
     if(page.size<100)break;
    }
   }catch(e){failed++;console.warn('[VOUCH REFRESH CHANNEL]',id,e.stack||e.message);if(errors.length<3)errors.push(`<#${id}> — ${safeText(e.message,120)}`);}
  }
  return result();
 }finally{refreshing=false;console.log("[VOUCH REFRESH] Finished",{updated,skipped,failed,review});}
}


const assistFs=require('node:fs'),assistPath=require('node:path');
const assistDir=assistPath.join(process.env.SPENDING_DATA_DIR||process.env.DATA_DIR||__dirname,'assisted-vouches');
const assistLocks=new Set();
const assistFile=id=>assistPath.join(assistDir,id+'.json');
function saveAssist(a){assistFs.mkdirSync(assistDir,{recursive:true});const f=assistFile(a.id);assistFs.writeFileSync(f+'.tmp',JSON.stringify(a),{mode:0o600});assistFs.renameSync(f+'.tmp',f);}
const assistCommand=new SlashCommandBuilder().setName('assistvouch').setDescription('Prepare a vouch for a client')
 .addUserOption(o=>o.setName('client').setDescription('Client who will submit the vouch').setRequired(true))
 .addStringOption(o=>o.setName('seller').setDescription('Seller or host').setRequired(true).addChoices(...sellerChoices(SPECIAL_HOSTS)))
 .addStringOption(o=>o.setName('type').setDescription('Vouch type').setRequired(true).addChoices(...[['Purchase','purchase'],['Cash Out','cashout'],['Giveaway','giveaway'],['Invite Challenge','invite'],['Converter','converter'],['Middleman','middleman']].map(([name,value])=>({name,value}))))
 .addStringOption(o=>o.setName('details').setDescription('Items or transaction details').setRequired(true).setMinLength(1).setMaxLength(500))
 .addStringOption(o=>o.setName('fee').setDescription('Converter fee, if applicable').setMaxLength(100));
const completeCommand=new SlashCommandBuilder().setName('completevouch').setDescription('Complete a prepared vouch with your own rating and proof')
 .addStringOption(o=>o.setName('request').setDescription('Request ID shown in your ticket').setRequired(true))
 .addIntegerOption(o=>o.setName('rating').setDescription('Your own rating').setRequired(true).setMinValue(1).setMaxValue(5))
 .addAttachmentOption(o=>o.setName('proof').setDescription('Your proof screenshot').setRequired(true));
const recoverCommand=new SlashCommandBuilder().setName('recovervouch').setDescription('Recover a stuck assisted vouch in its ticket')
 .setDefaultMemberPermissions(PermissionsBitField.Flags.ManageGuild)
 .addStringOption(o=>o.setName('request').setDescription('Request ID (optional if only one stuck request in ticket)'))
 .addBooleanOption(o=>o.setName('checked').setDescription('Confirm you checked the public vouch channel and no vouch exists'));
async function recoverAssist(i){
 if(!i.inGuild()||!i.memberPermissions?.has(PermissionsBitField.Flags.ManageGuild))return replyPrivate(i,'Manage Server permission required.');
 await i.deferReply({flags:EPHEMERAL});
 let id=i.options.getString('request')?.trim();
 try{
  if(!i.options.getBoolean('checked'))return replyPrivate(i,'Check the public vouch channel first, then set checked to True.');
  if(!id){const matches=assistFs.readdirSync(assistDir).filter(n=>/^\d{17,20}\.json$/.test(n)).map(n=>JSON.parse(assistFs.readFileSync(assistPath.join(assistDir,n),'utf8'))).filter(a=>a.guildId===i.guildId&&a.channelId===i.channelId&&a.status!=='pending');if(matches.length!==1)return replyPrivate(i,'Specify request ID. Matching requests: '+matches.map(a=>a.id).join(', '));id=matches[0].id;}
  if(!/^\d{17,20}$/.test(id))return replyPrivate(i,'Invalid request ID.');
  if(assistLocks.has(id))return replyPrivate(i,'Request is processing.');
  assistLocks.add(id);
  try{
   const a=JSON.parse(assistFs.readFileSync(assistFile(id),'utf8'));
   if(a.guildId!==i.guildId||a.channelId!==i.channelId)return replyPrivate(i,'Use this in the original ticket.');
   if(a.status==='pending')return replyPrivate(i,'This request is already ready to retry.');
   if(a.messageId){try{await i.client.rest.get(`/channels/${a.destinationId||getVouchChannelId(a.data.sellerId,a.data.vouchType)}/messages/${a.messageId}`);return replyPrivate(i,'The original message still exists. Recovery blocked to prevent duplicates.');}catch(e){if(Number(e.code)!==10008)throw e;}}
   a.status='pending';a.attempt=(Number(a.attempt)||0)+1;delete a.messageId;saveAssist(a);
   return replyPrivate(i,'Request recovered. The client can use the original rating and Upload File buttons again.');
  }finally{assistLocks.delete(id);}
 }catch(e){return replyPrivate(i,'Recovery failed: '+safeText(e.message,300));}
}
async function sendAssistPanel(channel,a){
 const client={id:a.clientId},data=a.data,sellerId=data.sellerId,details=data.items||data.conversion||data.trade;
 await channel.send({flags:32768,components:[{type:10,content:`<@${client.id}>`},{type:17,components:[{type:10,content:'**complete your vouch**'},{type:14,divider:true,spacing:1},{type:10,content:`**seller:** <@${sellerId}>\n**client:** <@${client.id}>\n**vouch type:** ${getVouchTypeName(data.vouchType,data.transaction)}\n**details:** ${safeText(details,1000)}${data.fee?'\n**fee:** '+safeText(data.fee,100):''}\n\nPlease review these details. If correct, select your rating below, then press Upload File to submit your proof. If incorrect, ask staff to correct it.`},{type:1,components:[1,2,3,4,5].map(n=>({type:2,style:2,label:String(n),custom_id:'chuppys_assist_rate:'+a.id+':'+n}))},{type:1,components:[{type:2,style:2,label:'Upload File',custom_id:'chuppys_assist_open:'+a.id+':upload'}]},{type:14,divider:true,spacing:1},{type:10,content:'-# chuppy’s market'}]}],nonce:"p"+a.id,enforceNonce:true,allowedMentions:{parse:[],users:[client.id,sellerId]}});
}
async function prepareBillVouch(channel,b){
 if(!getSeller(b.sellerId)||b.customerId===b.sellerId)throw Error('Invalid bill seller or customer');
 if(!['purchase','cashout'].includes(b.transaction)||!b.items?.trim()||b.items.length>1000)throw Error('Invalid bill items');
 if(channel.permissionsFor(channel.guild.roles.everyone)?.has('ViewChannel'))throw Error('Private ticket required');
 const member=await channel.guild.members.fetch(b.customerId);
 if(!channel.permissionsFor(member)?.has('ViewChannel'))throw Error('Customer cannot view ticket');
 if(assistLocks.has(b.id))throw Error('Vouch request busy');
 assistLocks.add(b.id);
 try{
 let a;
 if(assistFs.existsSync(assistFile(b.id)))a=JSON.parse(assistFs.readFileSync(assistFile(b.id),'utf8'));
 else {a={id:b.id,guildId:channel.guild.id,channelId:channel.id,clientId:b.customerId,preparedBy:b.sellerId,data:{sellerId:b.sellerId,vouchType:'market',transaction:b.transaction,items:b.items},status:'pending',createdAt:Date.now()};saveAssist(a);}
 if(a.panelSent||a.status!=='pending')return;
 await sendAssistPanel(channel,a);a.panelSent=true;saveAssist(a);
 }finally{assistLocks.delete(b.id);}
}
async function prepareAssist(i){
 if(!i.inGuild()||!isSpecialHost(i.user.id))return replyPrivate(i,'Only minitwxn and twxn can prepare vouches.');
 await i.deferReply({flags:EPHEMERAL});
 try{const o=i.options,client=o.getUser('client',true),sellerId=o.getString('seller',true),type=o.getString('type',true),details=o.getString('details',true).trim();
 if(client.bot||isSpecialHost(client.id)||!details||!isSpecialHost(sellerId))throw Error('Select a valid client and seller.');
 if(Object.values(CHANNELS).includes(i.channelId))throw Error('Use this in the client ticket.');
 const member=await i.guild.members.fetch(client.id);if(!i.channel.permissionsFor(member)?.has(PermissionsBitField.Flags.ViewChannel))throw Error('The client cannot view this channel.');
 const data={sellerId,vouchType:['purchase','cashout'].includes(type)?'market':type};
 if(data.vouchType==='market'){data.transaction=type;data.items=details;}else if(type==='converter'){data.conversion=details;data.fee=o.getString('fee')?.trim();if(!data.fee)throw Error('Converter fee is required.');}else if(type==='middleman')data.trade=details;else data.items=details;
 getVouchChannelId(sellerId,data.vouchType);
 const a={id:i.id,guildId:i.guildId,channelId:i.channelId,clientId:client.id,preparedBy:i.user.id,data,status:'pending',createdAt:Date.now()};saveAssist(a);
 await sendAssistPanel(i.channel,a);
 return replyPrivate(i,'Prepared vouch sent. Only the selected client can complete it.');
 }catch(e){return replyPrivate(i,safeText(e.message,500));}}
async function completeAssist(i){
 const id=i.options.getString('request',true).trim();if(!/^\d{17,20}$/.test(id)||!i.inGuild())return replyPrivate(i,'Invalid request ID.');
 if(assistLocks.has(id))return replyPrivate(i,'This request is already processing.');assistLocks.add(id);
 try{let a;try{a=JSON.parse(assistFs.readFileSync(assistFile(id),'utf8'));}catch{return replyPrivate(i,'Request not found.');}
 if(a.clientId!==i.user.id||a.guildId!==i.guildId||a.channelId!==i.channelId)return replyPrivate(i,'Only the selected client can complete this request in their ticket.');
 if(a.status!=='pending')return replyPrivate(i,'This request is already submitted or needs staff review. Do not retry.');
 return await submitVouch(i,a);
 }finally{assistLocks.delete(id);}}

async function assistForm(i){
 const id=i.customId.split(':')[1];
 if(!/^\d{17,20}$/.test(id)||!i.inGuild())return replyPrivate(i,'Invalid request.');
 let a;try{a=JSON.parse(assistFs.readFileSync(assistFile(id),'utf8'));}catch{return replyPrivate(i,'Request not found.');}
 if(a.clientId!==i.user.id||a.guildId!==i.guildId||a.channelId!==i.channelId)return replyPrivate(i,'Only the selected client can complete this vouch.');
 if(a.status!=='pending')return replyPrivate(i,'This request is already submitted or needs staff review.');
 const [action,,value]=i.customId.split(':');
 let chosen=Number(value);
 if(i.isButton()){
  if(action==='chuppys_assist_rate'){
   if(!Number.isInteger(chosen)||chosen<1||chosen>5)return replyPrivate(i,'Invalid rating.');
   if(assistLocks.has(id))return replyPrivate(i,'This request is already processing.');
   a.rating=chosen;saveAssist(a);
   const components=i.message.components.map(c=>c.toJSON());
   for(const c of components)for(const row of c.components||[])if(row.type===1)for(const b of row.components||[])if(b.custom_id?.startsWith('chuppys_assist_rate:'+id+':'))b.style=b.custom_id.endsWith(':'+chosen)?1:2;
   return i.update({components,allowedMentions:{parse:[]}});
  }
  if(value==='upload')chosen=Number(a.rating);
  if(!Number.isInteger(chosen)||chosen<1||chosen>5)return replyPrivate(i,'Please select a rating from 1 to 5 first.');
  return i.showModal({custom_id:'chuppys_assist_submit:'+id+':'+chosen,title:'Complete Vouch — '+chosen+'/5',components:[{type:18,label:'Proof screenshot',component:{type:19,custom_id:'proof',min_values:1,max_values:1,required:true}}]});
 }
 if(a.rating && Number(a.rating)!==chosen)return replyPrivate(i,'Your rating changed. Please reopen Upload File.');
 if(assistLocks.has(id))return replyPrivate(i,'This request is already processing.');
 assistLocks.add(id);
 try{
  const rating=chosen;
  const uploaded=i.fields.getUploadedFiles('proof').first();
  const proof=uploaded&&{url:uploaded.url,name:uploaded.name||uploaded.filename||'',contentType:uploaded.contentType||uploaded.content_type||''};
  if(!Number.isInteger(rating)||rating<1||rating>5)return replyPrivate(i,'Please select a rating on the new vouch panel.');
  if(!isValidProof(proof))return replyPrivate(i,'Please upload a PNG, JPG, JPEG, GIF or WEBP screenshot.');
  await submitVouch(i,a,{rating,proof});
 }finally{assistLocks.delete(id);}
}

async function registerVouch(client){
 try{
  const guildId=process.env.DISCORD_GUILD_ID||process.env.GUILD_ID;
  if(!guildId){console.error("[VOUCH] DISCORD_GUILD_ID or GUILD_ID is missing.");return;}
  const guild=await client.guilds.fetch(guildId), commands=await guild.commands.fetch();
  for(const definition of [vouchCommand,refreshCommand,assistCommand,completeCommand,recoverCommand]){
   try{
    const existing=commands.find(c=>c.name===definition.name&&c.type===1);
    if(existing)await guild.commands.edit(existing.id,definition.toJSON());
    else await guild.commands.create(definition.toJSON());
    console.log(`[VOUCH] Registered /${definition.name}`);
   }catch(error){console.error(`[VOUCH] Failed to register /${definition.name}:`,error);}
  }
 }catch(error){console.error("[VOUCH] Registration failed:",error);}
}

function makeClientRequiredEmbed(){
 return new EmbedBuilder().setDescription("You need the **client** role to submit a vouch!\n\nThank you for shopping at **.gg/chuppys**.\n\nPlease visit the client verification message and click the **client** button to receive your role.\n\nOnce you have the role, you can use `/vouch` successfully.");
}

function validateVouch({sellerId,userId,rating,proof,vouchType,transaction,items,conversion,fee,trade,feedback}){
 const seller=getSeller(sellerId);
 if(!seller)throw new Error("That seller or host is not in the seller list.");
 if(sellerId===userId)throw new Error("You cannot submit a vouch for yourself.");
 if(!Number.isInteger(rating)||rating<1||rating>5)throw new Error("Rating must be between 1 and 5.");
 if(!isValidProof(proof))throw new Error("Please attach a PNG, JPG, JPEG, GIF, or WEBP image as proof.");
 if(!Object.values(VOUCH_TYPES).includes(vouchType))throw new Error("Invalid vouch category.");
 const valid=(v,max)=>typeof v==="string"&&v.trim()&&v.length<=max;
 if(vouchType==="market"){
  if(!Object.values(MARKET_TRANSACTIONS).includes(transaction))throw new Error("You must select Purchase or Cash Out.");
  if(!valid(items,1000))throw new Error("Please enter what you purchased or cashed out.");
 }else if(vouchType===VOUCH_TYPES.CONVERTER){
  if(!CONVERTER_HOSTS.some(s=>s.id===sellerId))throw new Error("Only minitwxn, twxn and jay can receive converter vouches.");
 }else if(vouchType===VOUCH_TYPES.MIDDLEMAN){
  if(!MIDDLEMAN_HOSTS.some(s=>s.id===sellerId))throw new Error("Only minitwxn, twxn and jay can receive middleman vouches.");
 }else if(vouchType!==VOUCH_TYPES.GIVEAWAY&&!isSpecialHost(sellerId))throw new Error("Only minitwxn and twxn can receive this category of vouch.");
 if(vouchType==="converter"){
  if(!valid(conversion,500))throw new Error("Please describe what you converted.");
  if(!valid(fee,100))throw new Error("Please enter the converter fee you paid.");
 }
 if(vouchType==="middleman"){
  if(!valid(trade,500))throw new Error("Please describe what was traded.");
  if(feedback!=null&&feedback.length>500)throw new Error("Feedback cannot exceed 500 characters.");
 }
 return seller;
}

function getVouchTypeName(type,transaction){
 return ({giveaway:"Giveaway",invite:"Invite Challenge",converter:"Converter Fees",middleman:"Middleman"})[type]||(transaction==="cashout"?"Market Cash Out":"Market Purchase");
}

function makeVouchEmbed({sellerId,userId,buyerName,rating,proof,vouchType,transaction,items,conversion,fee,trade,feedback}){
 const typeName=getVouchTypeName(vouchType,transaction);
 let description="";
 if(vouchType==="market")description=`**seller:** <@${sellerId}>
**client:** <@${userId}>
**vouch type:** ${typeName}
**items ${transaction==="purchase"?"purchased":"cashed out"}:** ${safeText(items,1000)}
`;
 if(vouchType==="giveaway"||vouchType==="invite")description=`**host:** <@${sellerId}>
**client:** <@${userId}>
**vouch type:** ${typeName}
**details:** ${safeText(items,1000)}
`;
 if(vouchType==="converter")description=`**converter:** <@${sellerId}>
**client:** <@${userId}>
**vouch type:** Converter Fees
**converted:** ${safeText(conversion)}
**converter fee:** ${safeText(fee,100)}
`;
 if(vouchType==="middleman")description=`**middleman:** <@${sellerId}>
**client:** <@${userId}>
**vouch type:** Middleman
**trade:** ${safeText(trade)}
`+(feedback?.trim()?`**feedback:** ${safeText(feedback)}
`:"");
 description+=`**rating:** ${rating}/5
**proof:** ${safeText(proof.name||"Vouch proof",200)}

*thank you for vouching! shop again*`;
 const embed=new EmbedBuilder().setTitle("NEW VOUCH").setDescription(description).setTimestamp();
 return embed.setImage(proof.url);
}

function buildVouchMessagePayload(data,sellerId){
 return {
  content:`<@${sellerId}>`,
  embeds:[makeVouchEmbed(data)],
  allowedMentions:{parse:[],users:[...new Set([sellerId,data.userId])]}
 };
}
function buildSellerDmPayload(data,messageUrl){
 return {
  content:`You received a new vouch in **${BRAND}**!\n\n[View original vouch](${messageUrl})`,
  embeds:[makeVouchEmbed(data)],
  allowedMentions:{parse:[],users:[...new Set([data.sellerId,data.userId])]}
 };
}

function buildTicketReceipt(interaction,seller,data,messageUrl){
 const typeName=getVouchTypeName(data.vouchType,data.transaction);
 const where=interaction.channel?.isThread?.() ? `thread ${interaction.channel.name}` : `ticket ${interaction.channel?.name||"unknown"}`;
 return `-# ${interaction.user.username} vouched ${seller.plainName} for ${where} | ${typeName} | [view vouch](${messageUrl})`;
}

async function sendTicketReceipt(interaction,seller,data,messageUrl){
 const channel=interaction.channel;
 if(!channel||!channel.isTextBased?.()||typeof channel.send!=="function"||Object.values(CHANNELS).includes(channel.id))return;
 try{
  await channel.send({content:buildTicketReceipt(interaction,seller,data,messageUrl),allowedMentions:{parse:[]}});
 }catch(error){
  console.warn("[VOUCH TICKET NOTE] Failed:",error?.message||error);
 }
}

async function getDestinationChannel(interaction,sellerId,type){
 const channel=await interaction.guild.channels.fetch(getVouchChannelId(sellerId,type));
 if(!channel||!channel.isTextBased()||typeof channel.send!=="function")throw new Error("I couldn't access the correct vouch channel.");
 const botMember=await interaction.guild.members.fetchMe();
 const f=PermissionsBitField.Flags;
 if(!channel.permissionsFor(botMember)?.has([f.ViewChannel,f.SendMessages,f.EmbedLinks,f.AttachFiles]))throw new Error("The bot needs View Channel, Send Messages, Embed Links, and Attach Files permissions in the destination vouch channel.");
 return channel;
}

async function submitVouch(interaction, assisted=null, form=null){
 try{
  if(!interaction.inGuild())return replyPrivate(interaction,"You can only submit vouches inside the server.");
  console.log("[VOUCH] Submission started",interaction.id,interaction.user.id);
  await interaction.deferReply({flags:EPHEMERAL});
  const member=await interaction.guild.members.fetch({user:interaction.user.id,force:true});
  if(!member)throw new Error("I couldn't verify your server membership.");
  if(!member.roles.cache.has(CLIENT_ROLE_ID))return replyPrivate(interaction,{embeds:[makeClientRequiredEmbed()]});
   let data;
   if(assisted){data={...assisted.data,userId:interaction.user.id,buyerName:interaction.user.username,rating:form?form.rating:interaction.options.getInteger("rating",true),proof:form?form.proof:interaction.options.getAttachment("proof",true)};}else{
   const o=interaction.options, type=o.getString("type",true);
   const vouchType=["purchase","cashout"].includes(type)?"market":type;
   const sellerId=o.getString("seller",true);
   data={sellerId,userId:interaction.user.id,buyerName:interaction.user.username,vouchType,rating:o.getInteger("rating",true),proof:o.getAttachment("proof",true)};
   const details=o.getString("details",true).trim();
    if(!details)throw new Error("Please enter your vouch details.");
   if(vouchType==="market"){data.transaction=type;data.items=details;}
    if(vouchType==="giveaway"||vouchType==="invite")data.items=details;
   if(vouchType==="converter"){data.conversion=details;data.fee=o.getString("fee")?.trim();}
   if(vouchType==="middleman"){data.trade=details;data.feedback=o.getString("feedback")?.trim()||null;}
  }
  const {sellerId,vouchType}=data;
  const seller=validateVouch(data),channel=await getDestinationChannel(interaction,sellerId,vouchType);
  if(assisted){assisted.status="sending";assisted.destinationId=channel.id;saveAssist(assisted);}

  const e=makeVouchEmbed(data).toJSON();
  const message=await channel.send({flags:32768,nonce:assisted?"v"+assisted.id+":"+((assisted.attempt||0)%1000):interaction.id,enforceNonce:true,components:[{type:10,content:`<@${sellerId}>`},{type:17,components:[{type:10,content:'**NEW VOUCH**'},{type:14,divider:true,spacing:1},{type:9,components:[{type:10,content:e.description}],accessory:{type:11,media:{url:'https://cdn.discordapp.com/emojis/1586180412114341918.png'}}},{type:12,items:[{media:{url:data.proof.url}}]},{type:10,content:`<t:${Math.floor(Date.now()/1000)}:F>`},{type:14,divider:true,spacing:1},{type:10,content:'-# chuppy’s market'}]}],allowedMentions:{parse:[],users:[sellerId,data.userId]}});
  if(assisted){assisted.status="submitted";assisted.messageId=message.id;saveAssist(assisted);}
  // Confirm the actual persisted Discord message before reporting success.
  const route=`/channels/${channel.id}/messages/${message.id}`;
  let live;
  try{live=await interaction.client.rest.get(route);}catch(e){
   console.warn('[VOUCH VERIFY FAILED]',message.id,e.code,e.message);
   await replyPrivate(interaction,`Discord accepted your vouch, but I could not verify it in <#${channel.id}>. Please ask staff to check message ${message.id} before submitting again.`).catch(console.error);
   return;
  }
  if(live.author?.id!==interaction.client.user.id || !JSON.stringify(live.components||[]).includes('NEW VOUCH'))throw Error('Discord did not return the expected vouch. Staff should check message '+message.id+' before retrying.');
  console.log('[VOUCH VERIFIED]',message.id,message.url);
  const timer=setTimeout(async()=>{try{const current=await interaction.client.rest.get(route);console.log('[VOUCH FOLLOWUP]',message.id,JSON.stringify(current.components||[]).includes('NEW VOUCH')?'present':'content changed');}catch(e){console.warn('[VOUCH FOLLOWUP MISSING]',message.id,e.code,e.message);}},15000);timer.unref?.();
  const typeName=getVouchTypeName(vouchType,data.transaction);
  console.log(`[VOUCH] ${typeName} posted: ${message.id} | Channel: ${channel.id} | Submitted by: ${interaction.user.id} | Recipient: ${sellerId}`);

  

  await replyPrivate(interaction,`Your **${typeName}** vouch for ${seller.name} was submitted successfully!\n\n**Sent to:** <#${channel.id}>\n[View your vouch](${message.url})`).catch(error=>console.warn("[VOUCH] Confirmation failed:",error));

   const recipientIds=getSeller(sellerId)?.personal?SPECIAL_HOSTS.map(s=>s.id):[sellerId];
   await Promise.all([...new Set(recipientIds)].map(async id=>{
    try{
     const recipient=await interaction.client.users.fetch(id,{force:true});
     await recipient.send(buildSellerDmPayload(data,message.url));
     console.log(`[VOUCH DM] Delivered | Recipient: ${id} | Vouch: ${message.id}`);
    }catch(error){
     console.warn(`[VOUCH DM] Delivery failed | Recipient: ${id} | Vouch: ${message.id} | Code: ${error?.code??"unknown"}`,error?.message);
    }
   }));
  await sendTicketReceipt(interaction,seller,data,message.url);
  return;
 }catch(error){
  console.error("[VOUCH] Submission failed:",error);
  if(assisted?.status==='sending'){
   // Only definitive request rejection is safe to retry automatically.
   const status=Number(error.status);
   if([400,401,403,404].includes(status)){assisted.status='pending';saveAssist(assisted);}
   else {assisted.status='review';saveAssist(assisted);}
  }
  return replyPrivate(interaction,`Your vouch could not be submitted.\n\n${safeText(error instanceof Error?error.message:"An unknown error occurred.",700)}`).catch(console.error);
 }
}

function setupVouch(client){
 if(client.__chuppysVouchLoaded)return;
 client.__chuppysVouchLoaded=true;
 if(client.isReady())void registerVouch(client);else client.once(Events.ClientReady,()=>registerVouch(client));
 client.on(Events.InteractionCreate,async interaction=>{if((interaction.isButton()||interaction.isModalSubmit())&&/^chuppys_assist_(rate|open|submit):/.test(interaction.customId)){try{await assistForm(interaction);}catch(e){console.error('[ASSIST FORM]',e);await replyPrivate(interaction,'Could not open or submit the form. Please contact staff.').catch(()=>{});}return;}if(!interaction.isChatInputCommand())return; if(interaction.commandName==="assistvouch")await prepareAssist(interaction);else if(interaction.commandName==="recovervouch")await recoverAssist(interaction);else if(interaction.commandName==="completevouch")await completeAssist(interaction);else if(interaction.commandName==="refreshvouches")await refreshVouches(interaction); else if(interaction.commandName==="vouch")await submitVouch(interaction);});
 console.log("[VOUCH] Chuppys Vouch System loaded. Market, Giveaway, Invite, Converter and Middleman enabled. Counters handled by index.js.");
}

module.exports=setupVouch;
Object.assign(module.exports,{VOUCH_CHANNEL_IDS:CHANNELS,SELLERS,SPECIAL_HOSTS,VOUCH_TYPES,MARKET_TRANSACTIONS,getSeller,getVouchChannelId,refreshGuildVouches,prepareBillVouch});
