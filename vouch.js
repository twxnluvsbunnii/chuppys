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
 ["979242820093227089", "vow", false]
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
 if(interaction.deferred)return interaction.editReply(data);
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

const vouchCommand=new SlashCommandBuilder().setName("vouch").setDescription("Submit a Chuppys Market, Giveaway, Invite, Converter, or Middleman vouch.")
 .addSubcommand(sub=>{
  sub.setName("market").setDescription("Market Purchase or Cash Out vouch.");
  person(sub,"seller","Choose the seller you purchased from or cashed out with.",SELLERS);
  sub.addStringOption(o=>o.setName("transaction").setDescription("Choose Purchase or Cash Out.").setRequired(true).addChoices({name:"Purchase",value:"purchase"},{name:"Cash Out",value:"cashout"}));
  textOption(sub,"items","Type what you purchased or cashed out.");
  return ratingProof(sub,"Rate your experience from 1 to 5.","Upload a screenshot of your purchase or cash out.");
 })
 .addSubcommand(sub=>{
  sub.setName("giveaway").setDescription(`Vouch for a Giveaway reward.`);
  person(sub,"host","Choose your giveaway host.",SELLERS);
  return ratingProof(sub,"Rate your giveaway experience from 1 to 5.","Upload proof that you received your giveaway.");
 })
 .addSubcommand(sub=>{
  sub.setName("invite").setDescription(`Vouch for an Invite Challenge reward.`);
  person(sub,"host","Choose minitwxn or twxn.",SPECIAL_HOSTS);
  return ratingProof(sub,"Rate your Invite Challenge experience from 1 to 5.","Upload proof of your Invite Challenge reward.");
 })
 .addSubcommand(sub=>{
  sub.setName("converter").setDescription(`Vouch for Converter Fees.`);
  person(sub,"converter","Choose minitwxn, twxn or jay as your converter.",CONVERTER_HOSTS);
  textOption(sub,"conversion","What money or payment method did you convert?");
  textOption(sub,"fee","How much was the converter fee? Example: $2",100);
  return ratingProof(sub,"Rate your conversion experience from 1 to 5.","Upload a screenshot proving the conversion.");
 })
 .addSubcommand(sub=>{
  sub.setName("middleman").setDescription(`Vouch for a completed Middleman trade.`);
  person(sub,"middleman","Choose minitwxn, twxn or jay as your middleman.",MIDDLEMAN_HOSTS);
  textOption(sub,"trade","What was traded?");
  ratingProof(sub,"Rate your middleman experience from 1 to 5.","Upload a screenshot of your completed trade.");
  return textOption(sub,"feedback","Optional feedback about your experience.",500,false);
 });

// Staff-only migration. Edits existing bot posts instead of reposting them.
const refreshCommand=new SlashCommandBuilder().setName('refreshvouches')
 .setDescription('Refresh vouch colors, seller mentions, remove old emojis and banners')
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
async function refreshOneVouch(message,footerPath){
 if(message.author?.id!==message.client.user.id)return {changed:false,issues:[]};
 const original=message.embeds.find(e=>isVouchTitle(e.title));
 if(!original)return {changed:false,issues:[]};
 const issues=[];
 const sellerId=findVouchRecipient(original);
 const mention=sellerId?`<@${sellerId}>`:null;
 const content=message.content||'';
 // Preserve existing text. Never replace an ambiguous or conflicting mention.
 let newContent=cleanVouchEmojiText(content);
 if(!mention)issues.push('Seller could not be identified safely');
 else if(!new RegExp(`<@!?${sellerId}>`).test(content)){
  if(/<@!?\d{17,20}>/.test(content))issues.push('Existing mention conflicts with labelled seller; left unchanged');
  else if((mention+(newContent?'\n'+newContent:'')).length<=2000)newContent=mention+(newContent?'\n'+newContent:'');
  else issues.push('Message text too long to add mention');
 }
 const name=imageName(original.image?.url);
 const keep=[...message.attachments.values()];
 const combined=keep.find(a=>a.name==='vouch-branded.webp'&&name===a.name);
 const oldDivider=message.embeds.filter(e=>e!==original&&!e.title&&!e.description&&!e.fields?.length&&legacyFooterNames.has(imageName(e.image?.url)));
 const remove=new Set(),files=[];
 let replaceImage=null;
 if(combined||name==='vouch-branded.webp'){
  // Keep original proof bytes; do not crop during a theme refresh.
  issues.push('Combined legacy proof retained to avoid losing evidence');
 }else if(legacyFooterNames.has(name)){
  const candidates=keep.filter(a=>!legacyFooterNames.has(a.name)&&(/^image\//i.test(a.contentType||'')||/\.(png|jpe?g|gif|webp)$/i.test(a.name||'')));
  if(candidates.length===1)replaceImage='attachment://'+candidates[0].name;
  else issues.push('Footer image retained: original proof could not be identified');
 }
 const remaining=message.embeds.filter(e=>!oldDivider.includes(e));
 // Only discard known branding files if no remaining embed still needs them.
 for(const a of keep){
  if(!legacyFooterNames.has(a.name))continue;
  const inUse=remaining.some(e=>[e===original&&replaceImage?replaceImage:e.image?.url,e.thumbnail?.url,e.footer?.iconURL,e.author?.iconURL].some(url=>imageName(url)===a.name));
  if(!inUse)remove.add(a.id);
 }
 let changed=!message.flags?.has(32768)||newContent!==content||oldDivider.length>0||remove.size>0||!!replaceImage||original.color!=null||!!original.thumbnail;
 const embeds=remaining.map(e=>{
  const json=e.toJSON();
  if(e===original){
   delete json.color;
    delete json.thumbnail;
    for(const part of [json.author,json.footer])if(part?.icon_url&&/\/emojis\//i.test(part.icon_url)){delete part.icon_url;changed=true;}
    for(const key of ["title","description"]){const cleaned=cleanVouchEmojiText(json[key])?.replace(/^(\s*(?:\*\*)?)(?:buyer|customer|vouched by|submitted by)(?=(?:\*\*)?\s*:)/gim,"$1client");if(cleaned!==json[key]){json[key]=cleaned;changed=true;}}
    for(const f of json.fields||[])for(const key of ["name","value"]){const cleaned=cleanVouchEmojiText(f[key])?.replace(/^(?:buyer|customer|vouched by|submitted by)(\s*:?)$/i,"client$1");if(cleaned!==f[key]){f[key]=cleaned;changed=true;}}
   if(replaceImage)json.image={url:replaceImage};
   // Remove the plain brand footer, but keep routing/deduplication markers.
   if(json.footer&&String(json.footer.text||'').trim()===BRAND){delete json.footer;changed=true;}
  }
  return new EmbedBuilder(json);
 });
 if(changed){
  const payload={embeds,allowedMentions:{parse:[],repliedUser:false}};
  payload.content=newContent;
  if(remove.size||files.length){payload.attachments=keep.filter(a=>!remove.has(a.id)).map(a=>({id:a.id}));payload.files=files;}
  await message.edit(payload);
 }
 let reaction={added:0,removed:0};
 try{reaction=await refreshVouchReaction(message);}catch(e){issues.push('Bunny reaction: '+e.message);}
 return {changed,issues,...reaction};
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
 let updated=0,skipped=0,failed=0,review=0,added=0,removed=0;const errors=[];
 const deadline=Date.now()+9*60*1000;
 const result=(extra='')=>({updated,failed,text:`Vouches: ${updated} updated, ${skipped} unchanged, ${review} need review, ${failed} failed. Old bot reactions removed: ${removed}.${extra}${errors.length?'\n'+errors.join('\n'):''}`});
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
 }finally{refreshing=false;}
}

async function registerVouch(client){
 try{
  const guildId=process.env.DISCORD_GUILD_ID||process.env.GUILD_ID;
  if(!guildId){console.error("[VOUCH] DISCORD_GUILD_ID or GUILD_ID is missing.");return;}
  const guild=await client.guilds.fetch(guildId), commands=await guild.commands.fetch();
  const existing=commands.find(c=>c.name==="vouch");
  if(existing)await guild.commands.edit(existing.id,vouchCommand.toJSON());
  else await guild.commands.create(vouchCommand.toJSON());
  const refresh=commands.find(c=>c.name==="refreshvouches");
  if(refresh)await guild.commands.edit(refresh.id,refreshCommand.toJSON());
  else await guild.commands.create(refreshCommand.toJSON());
  console.log("[VOUCH] All five categories and refresh command registered.");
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
  if(!valid(items,500))throw new Error("Please enter what you purchased or cashed out.");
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
**items ${transaction==="purchase"?"purchased":"cashed out"}:** ${safeText(items)}
`;
 if(vouchType==="giveaway"||vouchType==="invite")description=`**host:** <@${sellerId}>
**client:** <@${userId}>
**vouch type:** ${typeName}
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

async function submitVouch(interaction){
 try{
  if(!interaction.inGuild())return replyPrivate(interaction,"You can only submit vouches inside the server.");
  await interaction.deferReply({flags:EPHEMERAL});
  const member=await interaction.guild.members.fetch({user:interaction.user.id,force:true});
  if(!member)throw new Error("I couldn't verify your server membership.");
  if(!member.roles.cache.has(CLIENT_ROLE_ID))return replyPrivate(interaction,{embeds:[makeClientRequiredEmbed()]});
  const o=interaction.options,vouchType=o.getSubcommand(true);
  if(!Object.values(VOUCH_TYPES).includes(vouchType))throw new Error("Invalid vouch category.");
  const sellerId=o.getString(({market:"seller",converter:"converter",middleman:"middleman"})[vouchType]||"host",true);
  const data={sellerId,userId:interaction.user.id,buyerName:interaction.user.username,vouchType,rating:o.getInteger("rating",true),proof:o.getAttachment("proof",true)};
  if(vouchType==="market"){data.transaction=o.getString("transaction",true);data.items=o.getString("items",true).trim();}
  if(vouchType==="converter"){data.conversion=o.getString("conversion",true).trim();data.fee=o.getString("fee",true).trim();}
  if(vouchType==="middleman"){data.trade=o.getString("trade",true).trim();data.feedback=o.getString("feedback")?.trim()||null;}
  const seller=validateVouch(data),channel=await getDestinationChannel(interaction,sellerId,vouchType);

  const message=await channel.send(buildVouchMessagePayload(data,sellerId));
  const typeName=getVouchTypeName(vouchType,data.transaction);
  console.log(`[VOUCH] ${typeName} posted: ${message.id} | Channel: ${channel.id} | Submitted by: ${interaction.user.id} | Recipient: ${sellerId}`);

  

  await replyPrivate(interaction,`Your **${typeName}** vouch for ${seller.name} was submitted successfully!\n\n**Sent to:** <#${channel.id}>`).catch(error=>console.warn("[VOUCH] Confirmation failed:",error));

  try{
   const recipient=await interaction.client.users.fetch(sellerId);
   await recipient.send(buildSellerDmPayload(data,message.url));
   console.log(`[VOUCH DM] Delivered | Recipient: ${sellerId} | Vouch: ${message.id}`);
  }catch(error){
   console.warn(`[VOUCH DM] Delivery failed | Recipient: ${sellerId} | Vouch: ${message.id} | Code: ${error?.code??"unknown"}`,error?.message);
  }
  await sendTicketReceipt(interaction,seller,data,message.url);
  return;
 }catch(error){
  console.error("[VOUCH] Submission failed:",error);
  return replyPrivate(interaction,`Your vouch could not be submitted.\n\n${safeText(error instanceof Error?error.message:"An unknown error occurred.",700)}`).catch(console.error);
 }
}

function setupVouch(client){
 if(client.__chuppysVouchLoaded)return;
 client.__chuppysVouchLoaded=true;
 if(client.isReady())void registerVouch(client);else client.once(Events.ClientReady,()=>registerVouch(client));
 client.on(Events.InteractionCreate,async interaction=>{if(!interaction.isChatInputCommand())return; if(interaction.commandName==="refreshvouches")await refreshVouches(interaction); else if(interaction.commandName==="vouch")await submitVouch(interaction);});
 console.log("[VOUCH] Chuppys Vouch System loaded. Market, Giveaway, Invite, Converter and Middleman enabled. Counters handled by index.js.");
}

module.exports=setupVouch;
Object.assign(module.exports,{VOUCH_CHANNEL_IDS:CHANNELS,SELLERS,SPECIAL_HOSTS,VOUCH_TYPES,MARKET_TRANSACTIONS,getSeller,getVouchChannelId,refreshGuildVouches});
