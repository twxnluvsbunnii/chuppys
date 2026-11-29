"use strict";
const fs = require('node:fs');
const path = require('node:path');
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, Events } = require('discord.js');
module.exports = ({client, isVerificationStaff, ephemeral, whiteEmbed, NONE, GUILD_ID}) => {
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
  async function accept(message){const b=bills[message.id];if(!b) throw Error('Reissue this bill using the updated command.');if(b.state==='customer'){b.state='payment_wait';b.due=Date.now()+60000;save();}}
  async function tick(){if(busy)return;busy=true;try{for(const b of Object.values(bills)){if(!['payment_wait','trade_wait'].includes(b.state)||b.due>Date.now()||locks.has(b.id))continue;locks.add(b.id);try{const stage=b.state==='payment_wait'?'payment':'trade';const ch=await client.channels.fetch(b.channelId);const msg=await ch.send({content:`<@${b.sellerId}>`,embeds:[embed(stage==='payment'?'ᆞ› payment confirmation ꒰ ꒱':'ᆞ› trade confirmation ꒰ ꒱',stage==='payment'?'Have you received and verified proof of payment?':'Is this trade done?',b)],components:[row(b.id,stage)],allowedMentions:{parse:[],users:[b.sellerId]}});b.promptId=msg.id;b.state=stage;save();}catch(e){console.error('[BILL TIMER]',e);}finally{locks.delete(b.id);}}}finally{busy=false;}}
  client.once(Events.ClientReady,()=>{const timer=setInterval(()=>tick().catch(console.error),1000);timer.unref();});
  // Integration contract: stock and transaction adapters must be idempotent by bill.id.
  function adapter(){return require('./bill-integrations');}
  async function respond(i){const [,id,stage,answer]=i.customId.split(':');const b=bills[id];if(!b||i.guildId!==GUILD_ID||i.channelId!==b.channelId||i.message.author.id!==client.user.id||i.message.id!==b.promptId||b.state!==stage)return i.reply(ephemeral('This confirmation is no longer active.'));
    if(i.user.id!==b.sellerId||!isVerificationStaff(i.member)&&!i.memberPermissions?.has('ManageGuild'))return i.reply(ephemeral('Only the seller who created this bill can confirm.'));
    if(locks.has(id))return i.reply(ephemeral('Already processing.'));locks.add(id);
    try{await i.deferUpdate();if(answer==='no'){b.state=stage+'_wait';b.due=Date.now()+(stage==='payment'?60000:30000);save();await i.message.edit({components:[]});return i.followUp(ephemeral('Not confirmed. I will ask again.'));}
      const a=adapter();
      if(stage==='payment'){
        if(b.transaction!=='purchase')throw Error('Cash-out requires a separate workflow; do not deduct stock.');
        const link=process.env.CHUPPY_PRIVATE_SERVER_URL;if(!link||!/^https:\/\//i.test(link))throw Error('Configure CHUPPY_PRIVATE_SERVER_URL first.');
        if(typeof a.deductStock!=='function'||typeof a.recordTransaction!=='function')throw Error('Stock and transaction integrations are not configured.');
        await a.deductStock({...b});
        b.stockDone=true;save();
        if(!b.linkSent){await i.channel.send({embeds:[embed('ᆞ› payment verified ꒰ ꒱',`Payment verified. [Join the private server](${link})`,b)],allowedMentions:NONE});b.linkSent=true;save();}
        b.state='trade_wait';b.due=Date.now()+30000;save();await i.message.edit({components:[]});
      }else if(stage==='trade'){
        if(!b.stockDone||!b.linkSent)throw Error('Payment processing is incomplete.');
        await a.recordTransaction({...b});b.state='complete';save();await i.message.edit({components:[]});await i.channel.send({embeds:[embed('ᆞ› transaction completed ꒰ ꒱','Payment verified. Live stock updated. Trade completed. Transaction history recorded.',b)],allowedMentions:NONE});
      }
    }catch(e){console.error('[BILL WORKFLOW]',e);await i.followUp(ephemeral('Checkout paused. Stock or transaction integration may be missing or failed. Contact the owner before retrying.')).catch(console.error);}finally{locks.delete(id);}
  }
  return {register,accept,respond};
};
