"use strict";
const fs = require('node:fs');
const path = require('node:path');
const billDir = process.env.BILL_DATA_DIR || process.env.SPENDING_DATA_DIR || __dirname;
const dir = process.env.VOUCH_DATA_DIR || billDir;
const ledgerFile = path.join(dir, 'ticket-vouches.json');
const billFile = path.join(billDir, 'bill-workflow.json');
const read = (file) => {
  let raw; try { raw = fs.readFileSync(file, 'utf8'); } catch(e) { if(e.code==='ENOENT') return {}; throw e; }
  const parsed = JSON.parse(raw); if(!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw Error('Invalid saved records: '+path.basename(file)); return parsed;
};
function write(data) {
  fs.mkdirSync(dir,{recursive:true});
  const tmp=ledgerFile+'.tmp'; fs.writeFileSync(tmp,JSON.stringify(data,null,2),{mode:0o600}); fs.renameSync(tmp,ledgerFile);
}
const key=(guildId,billId)=>`${guildId}:${billId}`;
function billsFor(ticketId) { return Object.values(read(billFile)).filter(b=>b && b.channelId===ticketId && b.id); }
function recordsFor(guildId,ticketId) { return Object.values(read(ledgerFile)).filter(r=>r.guildId===guildId && r.ticketId===ticketId); }
function eligible(guildId,ticketId,buyerId,sellerId,transaction) {
  const records=read(ledgerFile);
  return billsFor(ticketId).filter(b=>b.state==='complete' && b.customerId===buyerId && (!sellerId||b.sellerId===sellerId) && (!transaction||b.transaction===transaction) && (!b.guildId||b.guildId===guildId) && !records[key(guildId,b.id)]);
}
function select(guildId,ticketId,buyerId,sellerId,transaction,billId) {
  const candidates=eligible(guildId,ticketId,buyerId,sellerId,transaction);
  if(billId) { const b=candidates.find(b=>b.id===billId); if(!b) throw Error('That bill is not a completed, unvouched transaction for this ticket, buyer and seller.'); return b; }
  if(candidates.length===1) return candidates[0];
  if(candidates.length>1) throw Error('More than one completed bill matches. Choose the correct bill in the bill option.');
  throw Error('No completed, unvouched bill matches this ticket, buyer, seller and transaction type. Ask your seller to finish checkout.');
}
function reserve(guildId,ticket,bill,interactionId,destinationId,rating) {
  const data=read(ledgerFile), id=key(guildId,bill.id);
  if(data[id]) throw Error('This bill already has a vouch or a submission awaiting staff review.');
  const current=select(guildId,ticket.channelId,ticket.ownerId,bill.sellerId,bill.transaction,bill.id);
  const record={guildId,ticketId:ticket.channelId,ticketNumber:ticket.number,billId:current.id,buyerId:current.customerId,sellerId:current.sellerId,transaction:current.transaction,items:current.items,rating,interactionId,destinationId,status:'pending',createdAt:new Date().toISOString()};
  data[id]=record; write(data); return record;
}
function update(record, changes) {
  const data=read(ledgerFile),id=key(record.guildId,record.billId),old=data[id];
  if(!old||old.interactionId!==record.interactionId) throw Error('Vouch reservation missing or changed.');
  data[id]={...old,...changes}; write(data); return data[id];
}
function ticketStatus(guildId,ticketId) {
  const records=recordsFor(guildId,ticketId), bills=billsFor(ticketId).filter(b=>b.state==='complete'&&(!b.guildId||b.guildId===guildId));
  const posted=records.filter(r=>r.status==='posted');
  // A bill accepted but still in checkout must not be presented as vouched.
  // Unaccepted/declined bills remain in 'customer' in the existing workflow.
  const inProgress=billsFor(ticketId).filter(b=>(!b.guildId||b.guildId===guildId)&&!['customer','complete','cancelled','canceled','declined','void'].includes(b.state));
  return {records,bills,posted,inProgress,fullyVouched:bills.length>0&&!inProgress.length&&bills.every(b=>posted.some(r=>r.billId===b.id))};
}
module.exports={billsFor,recordsFor,eligible,select,reserve,update,ticketStatus};
