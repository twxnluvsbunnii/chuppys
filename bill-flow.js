"use strict";
const bunny = require("./chuppy-emojis");

const fs = require('node:fs');
const path = require('node:path');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, Events } = require('discord.js');
module.exports = ({client, isVerificationStaff, ephemeral, whiteEmbed, NONE, GUILD_ID, sendPaymentEmbed, sendBillClientEmbed}) => {
  const dir = process.env.BILL_DATA_DIR || process.env.SPENDING_DATA_DIR || __dirname;
  fs.mkdirSync(dir,{recursive:true});
  const file = path.join(dir,'bill-workflow.json');
  const bills = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {};
  const locks = new Set();
  let busy = false;
  function save(){fs.writeFileSync(file+'.tmp',JSON.stringify(bills,null,2));fs.renameSync(file+'.tmp',file);}
  function row(id,stage){return new ActionRowBuilder().addComponents(...['yes','no'].map(a=>new ButtonBuilder().setCustomId(`chuppys_checkout:${id}:${stage}:${a}`).setLabel(a==='yes'?'Yes':'No').setStyle(a==='yes'?ButtonStyle.Success:ButtonStyle.Danger)));}
  function embed(title,description,b){return whiteEmbed(title,description).addFields({name:'Customer',value:`<@${b.customerId}>`},{name:'Items',value:b.items.replace(/@/g,'＠').slice(0,1000)},{name:'Total',value:`$${b.total.toFixed(2)}`}).setTimestamp();}
  async function register(message,b){bills[message.id]={...b,channelId:message.channel.id,state:'customer',id:message.id};save();}
  async function accept(message){const b=bills[message.id];if(!b) throw Error('Reissue this bill using the updated command.');if(b.state==='customer'){b.state=b.transaction==='purchase'?'pay_send':'payment_wait';b.due=Date.now()+(b.transaction==='purchase'?0:60000);save();}}
  async function tick(){if(busy)return;busy=true;try{for(const b of Object.values(bills)){if(!['payment_wait','trade_wait','history_wait','payment_processing','pay_send','client_send','vouch_send'].includes(b.state)||b.due>Date.now()||locks.has(b.id))continue;locks.add(b.id);try{if(b.state==='pay_send'){
    const ch=await client.channels.fetch(b.channelId);
    if(ch.permissionsFor(ch.guild.roles.everyone)?.has('ViewChannel')) throw Error('Use a private ticket for payment details');
    await sendPaymentEmbed(ch, 'p'+b.id);
    b.state='payment_wait';b.due=Date.now()+60000;save();continue;
  }if(b.state==='client_send'){
    const ch=await client.channels.fetch(b.channelId);
    await sendBillClientEmbed(ch,'c'+b.id);
    b.state='vouch_send';save();continue;
   }if(b.state==='vouch_send'){
     const ch=await client.channels.fetch(b.channelId);
     await require('./vouch').prepareBillVouch(ch,b);
     b.state='complete';save();continue;
  }if(b.state==='payment_processing'){
    const a=adapter();
    const ch=await client.channels.fetch(b.channelId);
    const link=process.env.CHUPPY_PRIVATE_SERVER_URL;
    if(!link||!/^https:\/\//i.test(link)||ch.permissionsFor(ch.guild.roles.everyone)?.has('ViewChannel'))throw Error('Configure private ticket and server link');
    if(b.transaction==='purchase'&&!b.stockDone){const j=a.queueStock(b);if(j.status==='failed'){await ch.send({content:`<@${b.sellerId}>`,embeds:[embed('Stock processing paused',String(j.error||'Stock unavailable').slice(0,300)+'\nCorrect the live stock and confirm payment again.',b)],allowedMentions:{parse:[],users:[b.sellerId]}});b.state='payment_wait';b.due=Date.now()+60000;save();continue;}if(j.status!=='done')continue;}
    b.stockDone=true;save();
    if(!b.linkSent){await ch.send({flags:32768,components:[{type:17,components:[{type:10,content:'**chuppy’s private server**'},{type:14,divider:true,spacing:1},{type:10,content:'Join our private server using the link below.'},{type:1,components:[{type:2,style:5,label:'Join private server',url:link}]}]}],allowedMentions:NONE,nonce:'s'+b.id,enforceNonce:true});b.linkSent=true;save();}
    b.state='trade_wait';b.due=Date.now()+30000;save();continue;
  }if(b.state==='history_wait'){const ch=await client.channels.fetch(b.channelId);await ch.send({embeds:[embed('transaction completed', (b.transaction==='purchase'?'Payment verified. Live stock updated. Customer spending recorded. ':'Payout verified. ')+'Trade completed. Transaction history recorded.'+(b.rolesOK?'':' Some reward roles could not be granted.'),b),b.history],allowedMentions:NONE,nonce:'h'+b.id,enforceNonce:true});b.state='client_send';delete b.history;save();continue;}const stage=b.state==='payment_wait'?'payment':'trade';const ch=await client.channels.fetch(b.channelId);const msg=await ch.send({content:`<@${b.sellerId}>`,embeds:[embed(stage==='payment'?'payment confirmation':'trade confirmation',stage==='payment'?(b.transaction==='cashout'?'Have you verified proof of payout?':'Have you received and verified proof of payment?'):'Is this trade done?',b)],components:[row(b.id,stage)],allowedMentions:{parse:[],users:[b.sellerId]}});b.promptId=msg.id;b.state=stage;save();}catch(e){console.error('[BILL TIMER]',e);}finally{locks.delete(b.id);}}}finally{busy=false;}}
  client.once(Events.ClientReady,()=>{const timer=setInterval(()=>tick().catch(console.error),1000);timer.unref();});
  // Integration contract: stock and transaction adapters must be idempotent by bill.id.
  function adapter(){return require('./bill-integrations')(client,GUILD_ID);}
  async function respond(i){const [,id,stage,answer]=i.customId.split(':');const b=bills[id];if(!['yes','no'].includes(answer)||!['payment','trade'].includes(stage)||!b||i.guildId!==GUILD_ID||i.channelId!==b.channelId||i.message.author.id!==client.user.id||i.message.id!==b.promptId||b.state!==stage)return i.reply(ephemeral('This confirmation is no longer active.'));
    if(i.user.id!==b.sellerId||!isVerificationStaff(i.member)&&!i.memberPermissions?.has('ManageGuild'))return i.reply(ephemeral('Only the seller who created this bill can confirm.'));
    if(locks.has(id))return i.reply(ephemeral('Already processing.'));locks.add(id);
    try{await i.deferUpdate();if(answer==='no'){b.state=stage+'_wait';b.due=Date.now()+(stage==='payment'?60000:30000);save();await i.message.edit({components:[]});return i.followUp(ephemeral('Not confirmed. I will ask again.'));}
      const a=adapter();
      if(stage==='payment'){
        if(!b.inventory)throw Error('Reissue bill with inventory category.');
        const link=process.env.CHUPPY_PRIVATE_SERVER_URL;if(!link||!/^https:\/\//i.test(link))throw Error('Configure CHUPPY_PRIVATE_SERVER_URL first.');
        if(i.channel.permissionsFor(i.guild.roles.everyone)?.has('ViewChannel'))throw Error('Use a private customer ticket for checkout.');
        if(typeof a.queueStock!=='function'||typeof a.recordTransaction!=='function')throw Error('Stock and transaction integrations are not configured.');
        if(b.transaction==='purchase'&&!b.stockDone)a.queueStock(b,true);
        b.state='payment_processing';b.due=Date.now();save();await i.message.edit({components:[]});
        await i.followUp(ephemeral('Payment verified. Waiting for live stock processing before sending the private server link.'));
      }else if(stage==='trade'){
        if(!b.stockDone||!b.linkSent)throw Error('Payment processing is incomplete.');
        if(!b.tradeConfirmedAt){b.tradeConfirmedAt=Date.now();save();} const receipt=await a.recordTransaction({...b});
        if(!receipt.history)throw Error('Updated transactions.js required for history display.');
        b.history=receipt.history;b.rolesOK=receipt.rolesOK;b.state='history_wait';b.due=Date.now();save();await i.message.edit({components:[]});await i.followUp(ephemeral('Trade confirmed. Transaction recorded. Posting your completion and client messages now.'));
      }
    }catch(e){console.error('[BILL WORKFLOW]',e);await i.followUp(ephemeral('Checkout paused. Stock or transaction integration may be missing or failed. Contact the owner before retrying.')).catch(console.error);}finally{locks.delete(id);}
  }
  return {register,accept,respond};
};

