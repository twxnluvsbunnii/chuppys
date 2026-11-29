'use strict';
module.exports = function createAdapters(client, guildId) {
  async function post(url, secret, body) {
    if (!secret || secret.length < 32) throw Error('Billing secret missing or too short');
    const response = await fetch(url, {method:'POST', redirect:'error', headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(25000)});
    const result=await response.json();
    if (!response.ok || result.ok !== true) throw Error('Billing bridge rejected request: '+response.status);
    return result;
  }
  return {
    async deductStock(b) {
      const base = new URL(process.env.STOCK_BOT_URL || '');
      if(base.protocol !== 'https:' || base.username || base.password) throw Error('STOCK_BOT_URL must be HTTPS');
      return post(new URL('/internal/bill/deduct',base), process.env.CHUPPY_BRIDGE_SECRET, {...b,guildId});
    },
    async recordTransaction(b) {
      if(typeof client.recordBillCredit !== 'function') throw Error('Updated transactions.js required');
      const result=await client.recordBillCredit({billId:b.id,customerId:b.customerId,approvedBy:b.sellerId,guildId,transaction:b.transaction,amountCents:Math.round(b.total*100),createdAt:b.tradeConfirmedAt});
      return result;
    }
  };
};
