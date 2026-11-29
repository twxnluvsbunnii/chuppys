"use strict";
const { timingSafeEqual, createHash } = require('node:crypto');
// Only the stock process writes inventory; the main bot calls this authenticated endpoint.
module.exports = ({ getInventory, changeInventory, parseBillItems, checkAvailability, findItem, queueUpdate, GUILD_ID, PURCHASE_TYPES }) => async (req, res) => {
  const send = (status, body) => { res.writeHead(status, {'Content-Type':'application/json','Cache-Control':'no-store'}); res.end(JSON.stringify(body)); };
  const secret = process.env.CHUPPY_BRIDGE_SECRET || '';
  const supplied = req.headers.authorization || '';
  const expected = `Bearer ${secret}`;
  if (secret.length < 32 || typeof supplied !== 'string' || !timingSafeEqual(createHash('sha256').update(supplied).digest(),createHash('sha256').update(expected).digest())) return send(401,{error:'Unauthorized'});
  if (req.method !== 'POST') return send(405,{error:'POST required'});
  try {
    let raw=''; for await (const chunk of req) { raw+=chunk; if(Buffer.byteLength(raw)>8192) return send(413,{error:'Request too large'}); }
    const b=JSON.parse(raw);
    if (!/^\d{17,20}$/.test(b.id) || b.guildId!==GUILD_ID || !/^\d{17,20}$/.test(b.customerId) || !/^\d{17,20}$/.test(b.sellerId) || !PURCHASE_TYPES.includes(b.inventory) || b.transaction!=='purchase' || typeof b.items!=='string' || b.items.length>1000 || !b.items.trim()) return send(400,{error:'Invalid purchase bill'});
    const signature=JSON.stringify([b.guildId,b.customerId,b.sellerId,b.inventory,b.items,b.transaction]);
    const existing=getInventory().externalBillDeductions?.[b.id];
    if(existing && existing.signature!==signature) return send(409,{error:'Bill ID conflict'});
    if(!existing){
      const lines=parseBillItems(b.inventory,b.items,null);
      changeInventory(false,next=>{
        next.externalBillDeductions ||= {};
        if(next.externalBillDeductions[b.id]) throw Error('Bill already processed; retry');
        checkAvailability(next,b.inventory,lines);
        for(const line of lines) findItem(next[b.inventory],line.name).quantity-=line.quantity;
        next.externalBillDeductions[b.id]={signature,lines,at:Date.now()};
      });
    }
    const updated=await queueUpdate(b.inventory,false);
    return send(updated?200:503,{ok:updated,deducted:true,embedUpdated:updated});
  } catch(error){ console.error('[STOCK BRIDGE]',error.message); return send(409,{error:'Stock operation failed; check stock bot logs'}); }
};
