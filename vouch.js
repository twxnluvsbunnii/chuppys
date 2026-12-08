"use strict";
// CHUPPYS VOUCH SYSTEM — Discord.js v14 / Render
const { SlashCommandBuilder, EmbedBuilder, MessageFlags, PermissionsBitField, Events, AttachmentBuilder } = require("discord.js");
const fs = require("node:fs");
const path = require("node:path");

const ledger = require("./vouch-ledger");
const ticketAPI = () => require("./tickets");

const BRAND = ".gg/chuppys";
const WHITE = 0xF8E8D8;
const VOUCH_BEIGE = 0xF8E8D8; // matched from the uploaded Chuppys art
const EPHEMERAL = MessageFlags.Ephemeral;
const CLIENT_ROLE_ID = "1550373434301878282";

// Put the image file in the same folder as vouch.js with this exact name,
// or set VOUCH_BRANDING_IMAGE_URL in Render if you want to use a CDN/hosted link.
const VOUCH_BRANDING_FILENAME = "chuppys-footer.png";
const VOUCH_BRANDING_LOCAL_PATH = path.join(__dirname, VOUCH_BRANDING_FILENAME);
const VOUCH_BRANDING_IMAGE_URL = String(process.env.VOUCH_BRANDING_IMAGE_URL || "").trim();

const CHANNELS = Object.freeze({personal:"1562227276051910676",market:"1530811494168657980",giveaway:"1572974320781885450",invite:"1572972324930724041",converter:"1573189115162402857",middleman:"1579294838396813363"});
const SELLERS = [
 ["1530733554869473320","minitwxn",true],
 ["1490962480963260466","twxn",true],
 ["1079241163455873074","felony",false],
 ["1473335012769267807","kitako",false],
 ["1398772218359451668","jay",false],
 ["607007033891225601","dman",false],
 ["1457452077918847199","vynx",false]
].map(([id,name,personal])=>({id,name:`ᆞ› ${name} ꒰ ꒱`,personal,plainName:name}));
const SPECIAL_HOSTS=SELLERS.filter(s=>s.personal);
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
 if(type!==VOUCH_TYPES.GIVEAWAY&&!isSpecialHost(sellerId))throw new Error("Only minitwxn and twxn can receive this category of vouch.");
 return CHANNELS[type];
}

function person(sub,name,description,sellers){return sub.addStringOption(o=>o.setName(name).setDescription(description).setRequired(true).addChoices(...sellerChoices(sellers)));}
function textOption(sub,name,description,max=500,required=true){return sub.addStringOption(o=>o.setName(name).setDescription(description).setRequired(required).setMinLength(1).setMaxLength(max));}
function ratingProof(sub,ratingDescription,proofDescription){return sub.addIntegerOption(o=>o.setName("rating").setDescription(ratingDescription).setRequired(true).setMinValue(1).setMaxValue(5)).addAttachmentOption(o=>o.setName("proof").setDescription(proofDescription).setRequired(true));}

const vouchCommand=new SlashCommandBuilder().setName("vouch").setDescription("Submit a Chuppys Market, Giveaway, Invite, Converter, or Middleman vouch.")
 .addSubcommand(sub=>{
  sub.setName("market").setDescription(`Market Purchase or Cash Out vouch.`);
  person(sub,"seller","Choose the seller you purchased from or cashed out with.",SELLERS);
  sub.addStringOption(o=>o.setName("transaction").setDescription("Choose Purchase or Cash Out.").setRequired(true).addChoices({name:"Purchase",value:"purchase"},{name:"Cash Out",value:"cashout"}));
  textOption(sub,"items","Type what you purchased or cashed out.");
  return ratingProof(sub,"Rate your experience from 1 to 5.","Upload a screenshot of your purchase or cash out.").addStringOption(o=>o.setName("bill").setDescription("Optional: select a completed bill if this ticket has multiple orders.").setAutocomplete(true));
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
  person(sub,"converter","Choose minitwxn or twxn as your converter.",SPECIAL_HOSTS);
  textOption(sub,"conversion","What money or payment method did you convert?");
  textOption(sub,"fee","How much was the converter fee? Example: $2",100);
  return ratingProof(sub,"Rate your conversion experience from 1 to 5.","Upload a screenshot proving the conversion.");
 })
 .addSubcommand(sub=>{
  sub.setName("middleman").setDescription(`Vouch for a completed Middleman trade.`);
  person(sub,"middleman","Choose minitwxn or twxn as your middleman.",SPECIAL_HOSTS);
  textOption(sub,"trade","What was traded?");
  ratingProof(sub,"Rate your middleman experience from 1 to 5.","Upload a screenshot of your completed trade.");
  return textOption(sub,"feedback","Optional feedback about your experience.",500,false);
 });

const checkCommand=new SlashCommandBuilder().setName("vouchcheck").setDescription("Check saved market vouches for a ticket (staff only).")
 .addStringOption(o=>o.setName("ticket_id").setDescription("Optional original ticket channel ID, including deleted tickets."));
const STAFF_ROLES=["1530988662970650865","1531800870444994641","1531800784700706887","1563003884656398406"];
function correctGuild(i){const id=process.env.DISCORD_GUILD_ID||process.env.GUILD_ID;return !!id&&i.guildId===id;}
async function marketTicket(i){
 const ticket=await ticketAPI().getVouchTicket(i.channel);
 if(!ticket||!['purchase','cashout'].includes(ticket.type)||ticket.status!=='open')throw Error("Submit your market vouch inside the original open purchase or cash-out ticket.");
 if(ticket.ownerId!==i.user.id)throw Error("Only the owner of this ticket can submit its market vouch.");
 return ticket;
}
async function autocompleteBill(i){
 try{
  if(!correctGuild(i))return i.respond([]);
  const t=await marketTicket(i), o=i.options;
  const transaction=o.getString('transaction');
  if(transaction&&transaction!==t.type)return i.respond([]);
  const list=ledger.eligible(i.guildId,t.channelId,t.ownerId,o.getString('seller'),transaction||t.type);
  const query=String(o.getFocused()||'').toLowerCase();
  return i.respond(list.map(b=>({name:`${b.items} • $${b.total} • ${b.id.slice(-6)}`.slice(0,100),value:b.id})).filter(b=>(b.name+' '+b.value).toLowerCase().includes(query)).slice(0,25));
 }catch(e){return i.respond([]).catch(()=>{});}
}
async function checkVouches(i){
 try{
  if(!correctGuild(i))return replyPrivate(i,"Not available here.");
  await i.deferReply({flags:EPHEMERAL});
  const m=await i.guild.members.fetch({user:i.user.id,force:true});
  if(m.id!==i.guild.ownerId&&!m.permissions.has(PermissionsBitField.Flags.Administrator)&&!STAFF_ROLES.some(r=>m.roles.cache.has(r)))return replyPrivate(i,"Only staff can check ticket vouches.");
  const id=i.options.getString('ticket_id')||i.channelId;
  if(!/^\d{17,20}$/.test(id))return replyPrivate(i,"Enter a valid ticket channel ID.");
  const status=ledger.ticketStatus(i.guildId,id);
  const channel=await i.guild.channels.fetch(id).catch(()=>null);
  const ticket=channel?await ticketAPI().getVouchTicket(channel):null;
  if(!ticket&&!status.records.length)return replyPrivate(i,"No verified ticket or saved vouch record found.");
  if(channel&&ticket)void ticketAPI().refreshVouchTicketName(channel).catch(e=>console.warn('[VOUCH RENAME]',e.message));
  const lines=status.bills.map(b=>{
   const r=status.records.find(r=>r.billId===b.id);
   return `Bill \`${b.id}\` • ${safeText(b.items,100)} • ${r?.status==='posted'?`[Vouched](${r.messageUrl})`:r?'Submission pending staff review':status.manual?'Not individually linked to ticket vouch':'Awaiting vouch'}`;
  });
  for(const r of status.records.filter(r=>!status.bills.some(b=>b.id===r.billId))){
   const label=r.source==='ticket'||String(r.billId).startsWith('ticket:')?'Ticket vouch (not bill-verified)':`Archived bill \`${r.billId}\``;
   lines.push(`${label} • <@${r.sellerId}> • ${r.status==='posted'?`[Vouched](${r.messageUrl})`:'Pending review'}`);
  }
  const summary=status.manual?(status.manual.status==='posted'?'Vouched directly in ticket; checkout not verified by this vouch.':'Ticket vouch pending staff review.'):`${status.bills.filter(b=>status.posted.some(r=>r.billId===b.id)).length}/${status.bills.length} saved completed bills vouched.`;
  return replyPrivate(i,`**Ticket vouch status** • \`${id}\`\n${summary}\n${lines.join('\n').slice(0,1600)||'No saved vouches or completed bills found.'}`);
 }catch(e){return replyPrivate(i,`Unable to check: ${safeText(e.message,300)}`).catch(console.error);}
}
async function registerVouch(client){
 try{
  const guildId=process.env.DISCORD_GUILD_ID||process.env.GUILD_ID;
  if(!guildId){console.error("[VOUCH] DISCORD_GUILD_ID or GUILD_ID is missing.");return;}
  const guild=await client.guilds.fetch(guildId), commands=await guild.commands.fetch();
  const existing=commands.find(c=>c.name==="vouch");
  if(existing)await guild.commands.edit(existing.id,vouchCommand.toJSON());
  else await guild.commands.create(vouchCommand.toJSON());
  const existingCheck=commands.find(c=>c.name==="vouchcheck");
  if(existingCheck)await guild.commands.edit(existingCheck.id,checkCommand.toJSON());
  else await guild.commands.create(checkCommand.toJSON());
  console.log("[VOUCH] All five categories and vouchcheck registered.");
 }catch(error){console.error("[VOUCH] Registration failed:",error);}
}

function makeClientRequiredEmbed(){
 return new EmbedBuilder().setColor(WHITE).setDescription("You need the **client** role to submit a vouch!\n\nThank you for shopping at **.gg/chuppys**.\n\nPlease visit the client verification message and click the **client** button to receive your role.\n\nOnce you have the role, you can use `/vouch` successfully.").setFooter({text:BRAND});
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

function makeVouchEmbed({sellerId,userId,rating,proof,vouchType,transaction,items,conversion,fee,trade,feedback}, brandedImage){
 const typeName=getVouchTypeName(vouchType,transaction);
 let description="";
 if(vouchType==="market")description=`**seller:** <@${sellerId}>
**buyer:** <@${userId}>
**vouch type:** ${typeName}
**items ${transaction==="purchase"?"purchased":"cashed out"}:** ${safeText(items)}
`;
 if(vouchType==="giveaway"||vouchType==="invite")description=`**host:** <@${sellerId}>
**vouched by:** <@${userId}>
**vouch type:** ${typeName}
`;
 if(vouchType==="converter")description=`**converter:** <@${sellerId}>
**customer:** <@${userId}>
**vouch type:** Converter Fees
**converted:** ${safeText(conversion)}
**converter fee:** ${safeText(fee,100)}
`;
 if(vouchType==="middleman")description=`**middleman:** <@${sellerId}>
**customer:** <@${userId}>
**vouch type:** Middleman
**trade:** ${safeText(trade)}
`+(feedback?.trim()?`**feedback:** ${safeText(feedback)}
`:"");
 description+=`**rating:** ${rating}/5
**proof:** 📎 ${safeText(proof.name||"Vouch proof",200)}

*thank you for vouching! shop again ♡*`;
 const embed=new EmbedBuilder().setColor(VOUCH_BEIGE).setTitle("NEW VOUCH").setDescription(description).setTimestamp();
 return embed.setImage(brandedImage ? "attachment://vouch-branded.webp" : proof.url);
}

// One image for the classic Discord embed: proof on top, full-width divider below.
async function downloadImage(url){
 const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
 if(!response.ok||!response.body)throw new Error(`Image download failed (${response.status})`);
 const max=20*1024*1024;
 if(Number(response.headers.get("content-length"))>max)throw new Error("Image too large");
 const reader=response.body.getReader(),chunks=[];
 let size=0;
 try{
  while(true){
   const {done,value}=await reader.read();
   if(done)break;
   size+=value.byteLength;
   if(size>max)throw new Error("Image too large");
   chunks.push(Buffer.from(value));
  }
 }finally{await reader.cancel().catch(()=>{});}
 return Buffer.concat(chunks);
}
async function composeVouchImage(proofBuffer,brandBuffer){
 const sharp = require("sharp");
 const width=1200,gap=14;
 const proof=await sharp(proofBuffer,{limitInputPixels:40000000}).rotate()
  .resize({width,height:1500,fit:"inside",withoutEnlargement:true})
  .ensureAlpha().png().toBuffer({resolveWithObject:true});
 const brand=await sharp(brandBuffer,{limitInputPixels:40000000})
  .trim().resize({width,height:450,fit:"inside"}).ensureAlpha().png().toBuffer({resolveWithObject:true});
 return sharp({create:{width,height:proof.info.height+gap+brand.info.height,channels:4,background:{r:0,g:0,b:0,alpha:0}}})
  .composite([
   {input:proof.data,left:Math.floor((width-proof.info.width)/2),top:0},
   {input:brand.data,left:Math.floor((width-brand.info.width)/2),top:proof.info.height+gap}
  ]).webp({quality:94,alphaQuality:100}).toBuffer();
}
async function buildBrandedImage(proof){
 try{
  const brand=fs.existsSync(VOUCH_BRANDING_LOCAL_PATH)?await fs.promises.readFile(VOUCH_BRANDING_LOCAL_PATH):
   VOUCH_BRANDING_IMAGE_URL?await downloadImage(VOUCH_BRANDING_IMAGE_URL):null;
  if(!brand)throw new Error("Missing chuppys-footer.png or VOUCH_BRANDING_IMAGE_URL");
  return await composeVouchImage(await downloadImage(proof.url),brand);
 }catch(error){
  console.warn("[VOUCH IMAGE] Using original proof without divider:",error.message);
  return null;
 }
}
function buildVouchMessagePayload(data,sellerId,brandedImage){
 return {
  content:`<@${sellerId}>`,
  embeds:[makeVouchEmbed(data,brandedImage)],
  files:brandedImage?[new AttachmentBuilder(brandedImage,{name:"vouch-branded.webp"})]:[],
  allowedMentions:{parse:[],users:[sellerId]}
 };
}
function buildSellerDmPayload(data,messageUrl,brandedImage){
 return {
  content:`You received a new vouch in **${BRAND}**! ♡\n\n[View original vouch](${messageUrl})`,
  embeds:[makeVouchEmbed(data,brandedImage)],
  files:brandedImage?[new AttachmentBuilder(brandedImage,{name:"vouch-branded.webp"})]:[],
  allowedMentions:{parse:[]}
 };
}

async function sendTicketReceipt(interaction,seller,data,messageUrl,record){
 const channel=interaction.channel;
 if(!channel||!record||channel.id!==record.ticketId)return null;
 try{
  const note=await channel.send({content:`-# <@${record.buyerId}> vouched for <@${record.sellerId}> for this transaction. • ${record.source==='ticket'?'Ticket vouch':`Bill ${record.billId}`} • [view vouch](${messageUrl})`,allowedMentions:{parse:[]}});
  return note.id;
 }catch(error){console.warn("[VOUCH TICKET NOTE] Failed:",error?.message||error);return null;}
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
 let record=null, posted=null;
 try{
  if(!interaction.inGuild()||!correctGuild(interaction))return replyPrivate(interaction,"You can only submit vouches inside the configured main server.");
  await interaction.deferReply({flags:EPHEMERAL});
  const member=await interaction.guild.members.fetch({user:interaction.user.id,force:true});
  if(!member)throw new Error("I couldn't verify your server membership.");
  if(!member.roles.cache.has(CLIENT_ROLE_ID))return replyPrivate(interaction,{embeds:[makeClientRequiredEmbed()]});
  const o=interaction.options,vouchType=o.getSubcommand(true);
  if(!Object.values(VOUCH_TYPES).includes(vouchType))throw new Error("Invalid vouch category.");
  const sellerId=o.getString(({market:"seller",converter:"converter",middleman:"middleman"})[vouchType]||"host",true);
  const data={sellerId,userId:interaction.user.id,vouchType,rating:o.getInteger("rating",true),proof:o.getAttachment("proof",true)};
  if(vouchType==="market"){data.transaction=o.getString("transaction",true);data.items=o.getString("items",true).trim();}
  if(vouchType==="converter"){data.conversion=o.getString("conversion",true).trim();data.fee=o.getString("fee",true).trim();}
  if(vouchType==="middleman"){data.trade=o.getString("trade",true).trim();data.feedback=o.getString("feedback")?.trim()||null;}
  const seller=validateVouch(data),channel=await getDestinationChannel(interaction,sellerId,vouchType);

  let ticket=null,bill=null;
  if(vouchType==='market'){
   ticket=await marketTicket(interaction);
   if(ticket.type!==data.transaction)throw Error("The selected transaction type does not match this ticket. Choose Purchase for a purchase ticket or Cash Out for a cash-out ticket.");
   bill=ledger.select(interaction.guildId,ticket.channelId,ticket.ownerId,sellerId,data.transaction,o.getString('bill'),data.items);
   if(bill.source==='bill')data.items=String(bill.items || data.items);
  }
  const brandedImage=await buildBrandedImage(data.proof);
  if(ticket){
   ticket=await marketTicket(interaction);
   record=ledger.reserve(interaction.guildId,ticket,bill,interaction.id,channel.id,data.rating);
  }
  const message=await channel.send({...buildVouchMessagePayload(data,sellerId,brandedImage),nonce:interaction.id,enforceNonce:true});
  posted=message;
  if(record)record=ledger.update(record,{status:'posted',messageId:message.id,messageUrl:message.url,postedAt:new Date().toISOString()});
  const typeName=getVouchTypeName(vouchType,data.transaction);
  console.log(`[VOUCH] ${typeName} posted: ${message.id} | Channel: ${channel.id} | Submitted by: ${interaction.user.id} | Recipient: ${sellerId}`);

  if(record){
   const receiptId=await sendTicketReceipt(interaction,seller,data,message.url,record);
   if(receiptId)try{record=ledger.update(record,{receiptId});}catch(e){console.warn('[VOUCH RECEIPT SAVE]',e.message);}
   // Do not block DM delivery on Discord channel rename rate limits.
   void ticketAPI().refreshVouchTicketName(interaction.channel).catch(e=>console.warn('[VOUCH RENAME]',e.message));
  }else if(vouchType==='giveaway'){
   // Keep giveaway receipts separate; never mark a market bill as vouched.
   try{const rewardTicket=await ticketAPI().getVouchTicket(interaction.channel);
    if(rewardTicket?.type==='giveaway'&&rewardTicket.status==='open'&&rewardTicket.ownerId===interaction.user.id)await interaction.channel.send({content:`-# <@${interaction.user.id}> vouched for <@${sellerId}> for this giveaway. • [view vouch](${message.url})`,allowedMentions:{parse:[]}});
   }catch(e){console.warn('[GIVEAWAY VOUCH NOTE]',e.message);}
  }

  await replyPrivate(interaction,`Your **${typeName}** vouch for ${seller.name} was submitted successfully! ♡\n\n**Sent to:** <#${channel.id}>`).catch(error=>console.warn("[VOUCH] Confirmation failed:",error));

  try{
   const recipient=await interaction.client.users.fetch(sellerId);
   await recipient.send(buildSellerDmPayload(data,message.url,brandedImage));
   console.log(`[VOUCH DM] Delivered | Recipient: ${sellerId} | Vouch: ${message.id}`);
  }catch(error){
   console.warn(`[VOUCH DM] Delivery failed | Recipient: ${sellerId} | Vouch: ${message.id} | Code: ${error?.code??"unknown"}`,error?.message);
  }
  return;
 }catch(error){
  console.error("[VOUCH] Submission failed:",error);
  if(posted||record)return replyPrivate(interaction,posted?`Your vouch was posted (${posted.url}), but follow-up processing failed. Do not submit again; contact staff.`:"Submission reserved but delivery could not be confirmed. Do not submit again; contact staff.").catch(console.error);
  return replyPrivate(interaction,`Your vouch could not be submitted.\n\n${safeText(error instanceof Error?error.message:"An unknown error occurred.",700)}`).catch(console.error);
 }
}

function setupVouch(client){
 if(client.__chuppysVouchLoaded)return;
 client.__chuppysVouchLoaded=true;
 if(client.isReady())void registerVouch(client);else client.once(Events.ClientReady,()=>registerVouch(client));
 client.on(Events.InteractionCreate,async interaction=>{
  if(interaction.isAutocomplete()&&interaction.commandName==='vouch')return autocompleteBill(interaction);
  if(!interaction.isChatInputCommand())return;
  if(interaction.commandName==='vouch')return submitVouch(interaction);
  if(interaction.commandName==='vouchcheck')return checkVouches(interaction);
 });
 console.log("[VOUCH] Chuppys Vouch System loaded. Market, Giveaway, Invite, Converter and Middleman enabled. Counters handled by index.js.");
}

module.exports=setupVouch;
Object.assign(module.exports,{VOUCH_CHANNEL_IDS:CHANNELS,SELLERS,SPECIAL_HOSTS,VOUCH_TYPES,MARKET_TRANSACTIONS,getSeller,getVouchChannelId});
