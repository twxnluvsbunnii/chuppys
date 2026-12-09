"use strict";
const bunny = require("./chuppy-emojis");

const fs = require('node:fs');
const path = require('node:path');
const { timingSafeEqual } = require('node:crypto');
const { EmbedBuilder } = require('discord.js');
const DIR = process.env.SPENDING_DATA_DIR || __dirname;
const FILE = path.join(DIR,'spending.json');
const OLD = path.join(__dirname,'spending.json');
fs.mkdirSync(DIR,{recursive:true});
if (!fs.existsSync(FILE) && FILE !== OLD && fs.existsSync(OLD)) fs.copyFileSync(OLD,FILE);
if (!fs.existsSync(FILE)) {
  if (process.env.ALLOW_EMPTY_SPENDING !== 'true') throw new Error('Missing spending.json: restore existing data before startup.');
  fs.writeFileSync(FILE,'{}',{flag:'wx'});
}
const data = JSON.parse(fs.readFileSync(FILE,'utf8'));
if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Invalid spending.json');
if (!fs.existsSync(FILE+'.pre-ledger-backup')) fs.copyFileSync(FILE,FILE+'.pre-ledger-backup');
const allowed = ['1550322075208646766','1563003884656398406'];
const tiers = [[5,'1550373612144304219'],[10,'1550373695204360252'],[25,'1550373843170889728'],[50,'1550373983336144936'],[75,'1550374079385575454'],[150,'1550374377130827856'],[250,'1550374524640436235'],[400,'1561439464327483583'],[550,'1550374678449754163'],[750,'1562961485091573902'],[1000,'1550374791217680485']];
const none = {parse:[],repliedUser:false};
const money = n => '$'+(n/100).toFixed(2);
const cents = n => Math.round(Number(n)*100);
const label = t => t==='purchase'?'Purchase':'Cash-out';
const idOK = id => typeof id==='string' && /^\d{17,20}$/.test(id);
function save(){ const fd=fs.openSync(FILE+'.tmp','w'); try {fs.writeFileSync(fd,JSON.stringify(data,null,2));fs.fsyncSync(fd);} finally{fs.closeSync(fd);} fs.renameSync(FILE+'.tmp',FILE); }
function account(id){ const a=data[id] || {total:0,transactions:[],awardedRoleIds:[]}; if(!Array.isArray(a.transactions)) throw new Error('Invalid transaction history for '+id); if(!Array.isArray(a.awardedRoleIds)) a.awardedRoleIds=[]; return a; }
function totals(a){ const t={purchase:0,cashout:0}; for(const x of a.transactions){const n=cents(x.amount);if(!Number.isSafeInteger(n)||n<=0||!Object.hasOwn(t,x.type))throw new Error('Invalid historical transaction'); t[x.type]+=x.reversalOf?-n:n;}return t; }
function embed(user,a){const t=totals(a);const rows=[...a.transactions].reverse().slice(0,10).map(x=>`**${x.reversalOf?'Reversal · ':''}${label(x.type)} — ${x.reversalOf?'−':x.type==='purchase'?'−':'+'}${money(cents(x.amount))}**\n<t:${Math.floor(x.timestamp/1000)}:${x.dateOnly?'D':'f'}> • Staff: <@${x.staffId}>\nRef: ${x.id}`);return new EmbedBuilder().setColor(0xF8E8D8).setTitle('Client Transactions History').setThumbnail(bunny.url("history")).setDescription(`**Client:** <@${user.id}>\n\n**Purchases:** ${money(t.purchase)}\n**Cash-outs:** ${money(t.cashout)}\n**Cumulative Rewards Total:** ${money(t.purchase+t.cashout)}\n\n━━━━━━━━━━━━━━━━━━━━\n${rows.join('\n\n')||'No transactions recorded yet.'}\n\nShowing latest ${rows.length} of ${a.transactions.length} entries.\nThank you for shopping with .gg/chuppys 🤍`).setFooter({text:'.gg/chuppys'}).setTimestamp();}
const queues=new Map();
function serial(id,fn){const p=(queues.get(id)||Promise.resolve()).catch(()=>{}).then(fn);queues.set(id,p);p.finally(()=>{if(queues.get(id)===p)queues.delete(id);}).catch(()=>{});return p;}
async function rewards(member,a){ const ids=new Set(a.awardedRoleIds);let added=false,failed=false; for(const [threshold,id] of tiers){if(member.roles.cache.has(id)){ids.add(id);continue;}if(cents(a.total)<threshold*100&&!ids.has(id))continue;try{await member.roles.add(id,'Chuppys lifetime reward');ids.add(id);added=true;}catch(e){failed=true;console.error('[REWARDS]',id,e.message);}}a.awardedRoleIds=[...ids];save();if(added)await member.send({content:`${bunny.tag("boost")} You've unlocked new .gg/chuppys roles! Please check your server profile.`}).catch(()=>{});return !failed;}
function commit(id,a,entry){const prev=data[id];const next={...a,transactions:[...a.transactions,entry],awardedRoleIds:[...a.awardedRoleIds]};const t=totals(next);next.total=(t.purchase+t.cashout)/100;data[id]=next;try{save();}catch(e){if(prev)data[id]=prev;else delete data[id];throw e;}return next;}
async function credit(member,entry){return serial(member.id,async()=>{let a=account(member.id);const existing=a.transactions.find(x=>x.id===entry.id);if(existing){if(existing.type!==entry.type||cents(existing.amount)!==cents(entry.amount))throw new Error('Conflicting transaction reference');}else a=commit(member.id,a,entry);const rolesOK=await rewards(member,a);return {a,rolesOK,duplicate:!!existing};});}
function parseAmount(s){if(!/^\$?\d+(?:\.\d{1,2})?$/.test(s||''))return null;const n=cents(String(s).replace('$',''));return Number.isSafeInteger(n)&&n>0&&n<=100000000?n:null;}
function parseDate(s){if(!s)return {timestamp:Date.now(),dateOnly:false};let m=s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/),y,mo,d;if(m){[,y,mo,d]=m;}else{m=s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);if(!m)throw new Error('Use YYYY-MM-DD or MM/DD/YYYY');[,mo,d,y]=m;}const timestamp=Date.UTC(+y,+mo-1,+d,12);const v=new Date(timestamp);if(v.getUTCFullYear()!==+y||v.getUTCMonth()!==+mo-1||v.getUTCDate()!==+d)throw new Error('Invalid date');return {timestamp,dateOnly:true};}
function authorized(m){return allowed.some(id=>m?.roles?.cache?.has(id));}
module.exports=function(client){
  client.on('messageCreate',async m=>{if(m.author.bot||!m.guild||m.guild.id!==process.env.DISCORD_GUILD_ID)return;const [cmd,...args]=m.content.trim().split(/\s+/);const c=cmd.toLowerCase();if(![',add',',history',',removep',',removec',',addp',',addc'].includes(c))return;const reply=content=>m.reply({content,allowedMentions:none});try{if(!authorized(m.member))return reply('You do not have permission.');if([',addp',',addc'].includes(c))return reply('Use `,add @user amount` instead.');const match=args[0]?.match(/^<@!?(\d{17,20})>$/);if(!match)return reply('Mention a client.');const member=await m.guild.members.fetch(match[1]);if(member.user.bot)return reply('Choose a real client.');if(c===',history')return m.channel.send({embeds:[embed(member.user,account(member.id))],allowedMentions:none});const amount=parseAmount(args[1]);if(!amount)return reply('Use `,add @user amount`.');let result;if(c===',add'){let type;let rest=args.slice(2);if(/^(purchase|cashout|cash-out)$/i.test(rest[0]||'')){type=rest.shift().toLowerCase().replace('-','');}else if(/cash[ _-]?out/i.test(m.channel.name||''))type='cashout';else if(/purchase/i.test(m.channel.name||''))type='purchase';else return reply('Use `,add @user amount purchase` or `,add @user amount cashout` outside a purchase/cash-out ticket.');if(rest.length>1)return reply('Invalid extra arguments.');result=await credit(member,{id:'manual:'+m.id,type,amount:amount/100,staffId:m.author.id,...parseDate(rest[0])});}else{result=await serial(member.id,async()=>{const a=account(member.id);const type=c===',removep'?'purchase':'cashout';if(a.transactions.some(x=>x.id==='reverse:'+m.id))return {a,rolesOK:true};const reversed=new Set(a.transactions.map(x=>x.reversalOf));const old=[...a.transactions].reverse().find(x=>!x.reversalOf&&!reversed.has(x.id)&&x.type===type&&cents(x.amount)===amount&&!String(x.id).startsWith('bill:'));if(!old)throw new Error('No matching unreversed manual transaction. Bill refunds require a separate workflow.');const next=commit(member.id,a,{id:'reverse:'+m.id,reversalOf:old.id,type,amount:amount/100,staffId:m.author.id,timestamp:Date.now()});return {a:next,rolesOK:true};});}await m.channel.send({embeds:[embed(member.user,result.a)],allowedMentions:none});if(!result.rolesOK)await reply('Transaction saved; some reward roles could not be granted.');}catch(e){console.error('[TRANSACTIONS]',e);await reply('Transaction request failed or display failed; check history before retrying. '+String(e.message).slice(0,300)).catch(()=>{});}});
  // Both manual ,add and automatic bills use the exact same persistent credit function.
  client.recordBillCredit=async function(b){
    if(!b||!idOK(b.billId)||!idOK(b.customerId)||!idOK(b.approvedBy)||b.guildId!==process.env.DISCORD_GUILD_ID||!['purchase','cashout'].includes(b.transaction)||!Number.isSafeInteger(b.amountCents)||b.amountCents<1||b.amountCents>100000000||!Number.isFinite(b.createdAt)||b.createdAt<=0)throw Error('Invalid bill credit');
    if(!client.isReady())throw Error('Main bot not ready');
    const guild=await client.guilds.fetch(b.guildId);const member=await guild.members.fetch(b.customerId);if(member.user.bot)throw Error('Choose a real client');
    const result=await credit(member,{id:'bill:'+b.billId,type:b.transaction,amount:b.amountCents/100,staffId:b.approvedBy,timestamp:b.createdAt,dateOnly:false});
    return {ok:true,billId:b.billId,rolesOK:result.rolesOK,duplicate:result.duplicate,history:embed(member.user,result.a).toJSON()};
  };
  // Optional authenticated endpoint retained for existing integrations.
  client.handleBillCredit=async function(req,res){const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};try{const secret=process.env.BILL_BRIDGE_SECRET||'';const supplied=String(req.headers.authorization||'');const expected='Bearer '+secret;if(req.method!=='POST'||secret.length<32||Buffer.byteLength(supplied)!==Buffer.byteLength(expected)||!timingSafeEqual(Buffer.from(supplied),Buffer.from(expected)))return send(401,{ok:false});let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>16384)return send(413,{ok:false});}const result=await client.recordBillCredit(JSON.parse(raw));return send(200,{ok:true,billId:result.billId,rolesOK:result.rolesOK});}catch(e){console.error('[BILL BRIDGE]',e);if(!res.headersSent)send(500,{ok:false});}};
};
