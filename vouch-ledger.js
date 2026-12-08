"use strict";
const fs = require('node:fs');
const path = require('node:path');
const billDir = process.env.BILL_DATA_DIR || process.env.SPENDING_DATA_DIR || __dirname;
const dir = process.env.VOUCH_DATA_DIR || billDir;
const ledgerFile = path.join(dir, 'ticket-vouches.json');
const billFile = path.join(billDir, 'bill-workflow.json');
const read = file => {
  let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch(e) { if(e.code==='ENOENT') return {}; throw e; }
  const parsed = JSON.parse(raw); if(!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid saved records: '+path.basename(file)); return parsed;
};
function write(data) {
  fs.mkdirSync(dir,{recursive:true});
  const tmp=ledgerFile+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600}); fs.renameSync(tmp,ledgerFile);
}
const key=(guildId,billId)=>`${guildId}:${billId}`;
const manualId=ticketId=>`ticket:${ticketId}`;
const isManual=r=>r.source==='ticket' || String(r.billId).startsWith('ticket:');
function billsFor(ticketId) { return Object.values(read(billFile)).filter(b=>b && b.channelId===ticketId && b.id); }
function recordsFor(guildId,ticketId) { return Object.values(read(ledgerFile)).filter(r=>r.guildId===guildId && r.ticketId===ticketId); }
function matchingBills(guildId,ticketId,buyerId,sellerId,transaction) {
  return billsFor(ticketId).filter(b=>b.state==='complete' && b.customerId===buyerId && (!sellerId||b.sellerId===sellerId) && (!transaction||b.transaction===transaction) && (!b.guildId||b.guildId===guildId));
}
function eligible(guildId,ticketId,buyerId,sellerId,transaction) {
  const records=read(ledgerFile);
  if(records[key(guildId,manualId(ticketId))])return [];
  return matchingBills(guildId,ticketId,buyerId,sellerId,transaction).filter(b=>!records[key(guildId,b.id)]);
}
// Prefer an exact completed bill. Otherwise permit ONE ticket-level vouch,
// without claiming that checkout, payment or the selected seller was bill-verified.
function select(guildId,ticketId,buyerId,sellerId,transaction,billId,items) {
  const records=recordsFor(guildId,ticketId);
  if(records.some(isManual))throw Error('This ticket already has a vouch or a submission awaiting staff review. Please do not submit again.');
  const candidates=eligible(guildId,ticketId,buyerId,sellerId,transaction);
  if(billId) {
    const b=candidates.find(b=>b.id===billId);
    if(!b)throw Error('That bill is not a completed, unvouched transaction for this ticket. Clear the optional bill field or ask staff to check it.');
    return {...b,source:'bill'};
  }
  if(candidates.length===1)return {...candidates[0],source:'bill'};
  if(candidates.length>1)throw Error('More than one completed bill matches. Choose the correct bill in the optional bill field.');
  if(records.length)throw Error('This ticket already has a saved vouch or pending submission. For another order, select its completed bill or ask staff to review.');
  return {id:manualId(ticketId),channelId:ticketId,customerId:buyerId,sellerId,transaction,items,source:'ticket'};
}
function reserve(guildId,ticket,selection,interactionId,destinationId,rating) {
  if(ticket.status!=='open'||ticket.deleted||ticket.type!==selection.transaction||ticket.ownerId!==selection.customerId||ticket.channelId!==selection.channelId)throw Error('This ticket changed. Please check the ticket and try again.');
  // Revalidate after image preparation. Never silently switch the transaction
  // between selection and reservation if a bill completed in the meantime.
  const current=select(guildId,ticket.channelId,ticket.ownerId,selection.sellerId,selection.transaction,selection.source==='ticket'?null:selection.id,selection.items);
  if(current.id!==selection.id||current.source!==selection.source)throw Error('A matching bill became available. Please run /vouch market again.');
  const data=read(ledgerFile), id=key(guildId,current.id);
  if(data[id])throw Error('This transaction already has a vouch or a submission awaiting staff review.');
  const record={guildId,ticketId:ticket.channelId,ticketNumber:ticket.number,billId:current.id,source:current.source,buyerId:current.customerId,sellerId:current.sellerId,transaction:current.transaction,items:current.items,rating,interactionId,destinationId,status:'pending',createdAt:new Date().toISOString()};
  data[id]=record; write(data); return record;
}
function update(record,changes) {
  const data=read(ledgerFile),id=key(record.guildId,record.billId),old=data[id];
  if(!old||old.interactionId!==record.interactionId)throw Error('Vouch reservation missing or changed.');
  data[id]={...old,...changes}; write(data); return data[id];
}
function ticketStatus(guildId,ticketId) {
  const records=recordsFor(guildId,ticketId), bills=billsFor(ticketId).filter(b=>b.state==='complete'&&(!b.guildId||b.guildId===guildId));
  const posted=records.filter(r=>r.status==='posted');
  const manual=records.find(isManual)||null;
  const inProgress=billsFor(ticketId).filter(b=>(!b.guildId||b.guildId===guildId)&&!['customer','complete','cancelled','canceled','declined','void'].includes(b.state));
  const fullyVouched=manual?manual.status==='posted':bills.length>0&&!inProgress.length&&bills.every(b=>posted.some(r=>r.billId===b.id));
  return {records,bills,posted,manual,inProgress,fullyVouched};
}
module.exports={billsFor,recordsFor,eligible,select,reserve,update,ticketStatus};
