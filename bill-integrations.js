'use strict';
const fs = require('node:fs');
const path = require('node:path');
const {timingSafeEqual,createHash} = require('node:crypto');
const dir = process.env.BILL_DATA_DIR || process.env.SPENDING_DATA_DIR || __dirname;
fs.mkdirSync(dir,{recursive:true});
const file = path.join(dir,'stock-bridge-jobs.json');
let jobs = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file,'utf8')) : {};
if (!jobs || typeof jobs !== 'object' || Array.isArray(jobs)) throw Error('Invalid stock bridge jobs file');
function change(fn){const next=JSON.parse(JSON.stringify(jobs));fn(next);const fd=fs.openSync(file+'.tmp','w',0o600);try{fs.writeFileSync(fd,JSON.stringify(next,null,2));fs.fsyncSync(fd);}finally{fs.closeSync(fd);}fs.renameSync(file+'.tmp',file);jobs=next;}
function ensure(b,guildId,retry=false){
  if(!process.env.CHUPPY_BRIDGE_SECRET || process.env.CHUPPY_BRIDGE_SECRET.length<32)throw Error('Configure CHUPPY_BRIDGE_SECRET first');
  const payload={id:b.id,guildId,customerId:b.customerId,sellerId:b.sellerId,inventory:b.inventory,items:b.items,transaction:b.transaction};
  const old=jobs[b.id];
  if(old && JSON.stringify(old.payload)!==JSON.stringify(payload))throw Error('Conflicting stock job');
  if(!old || (retry && old.status==='failed'))change(n=>{n[b.id]={payload,status:'pending',createdAt:Date.now(),attempt:old?old.attempt+1:1};});
  return jobs[b.id];
}
async function handle(req,res){
  const send=(status,body)=>{res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(body));};
  const secret=process.env.CHUPPY_BRIDGE_SECRET||'', hash=x=>createHash('sha256').update(x).digest();
  if(secret.length<32 || !timingSafeEqual(hash(String(req.headers.authorization||'')),hash('Bearer '+secret)))return send(401,{ok:false});
  if(req.method!=='POST')return send(405,{ok:false});
  try{
    if(req.url==='/internal/stock/poll'){
      const job=Object.values(jobs).find(j=>j.status==='pending');
      return send(200,{ok:true,job:job?{...job.payload,attempt:job.attempt}:null});
    }
    if(req.url!=='/internal/stock/result')return send(404,{ok:false});
    let raw='';for await(const chunk of req){raw+=chunk;if(Buffer.byteLength(raw)>8192)return send(413,{ok:false});}
    const b=JSON.parse(raw);const j=jobs[b.id];
    if(!j || b.attempt!==j.attempt || !['done','failed'].includes(b.status))return send(409,{ok:false});
    if(j.status==='pending')change(n=>{n[b.id].status=b.status;n[b.id].error=String(b.error||'').slice(0,300);n[b.id].finishedAt=Date.now();});
    return send(200,{ok:true});
  }catch(e){console.error('[STOCK JOB]',e.message);return send(500,{ok:false});}
}
module.exports=function(client,guildId){return {
  queueStock(b,retry=false){return ensure(b,guildId,retry);},
  async recordTransaction(b){if(typeof client.recordBillCredit!=='function')throw Error('Updated transactions.js required');return client.recordBillCredit({billId:b.id,customerId:b.customerId,approvedBy:b.sellerId,guildId,transaction:b.transaction,amountCents:Math.round(b.total*100),createdAt:b.tradeConfirmedAt});}
};};
module.exports.handle=handle;
