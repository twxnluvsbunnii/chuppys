"use strict";
// CHUPPYS STOCK BOT — Discord.js v14 / Render
// Keep existing inventory.json, test-inventory.json, stock-later.json on persistent disk.
// New bills: main bot. Legacy bills: /stockbill. Only this process writes stock.
const { Client, GatewayIntentBits, REST, Routes, SlashCommandBuilder, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, PermissionFlagsBits, MessageFlags, Events } = require('discord.js');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const { timingSafeEqual, createHash } = require('node:crypto');
const TOKEN = process.env.DISCORD_TOKEN, GUILD_ID = process.env.GUILD_ID, BRAND = '.gg/chuppys', WHITE = 0xF8E8D8, EMBED_COLOR = 0xF8E8D8, NONE = { parse: [], repliedUser: false };
const BILL_STAFF_ROLE_IDS = ['1530988662970650865', '1531800870444994641', ...(process.env.BILL_STAFF_ROLE_IDS || '').split(',').map(x => x.trim()).filter(Boolean)];
const TYPES = ['stock', 'skins', 'tokens', 'lims', 'mm2', 'cashoutweapons', 'cashoutskins', 'cashouttokens', 'cashoutrobux'], CASHOUT_TYPES = ['cashoutweapons', 'cashoutskins', 'cashouttokens', 'cashoutrobux'], PURCHASE_TYPES = ['stock', 'skins', 'tokens', 'lims', 'mm2'], PAYMENT_TYPES = ['baddies', 'lims', 'mm2', 'robux'];
const TITLE_EMOJI = '<:chuppypeek:1579970337821434066>', SOLD_EMOJI = '<a:sold:1567524734885953611>', HELP_THUMBNAIL = 'https://cdn.discordapp.com/emojis/1579970337821434066.png?size=128&quality=lossless';
function inventoryTitleMatches(actual, title) { return String(actual||'').replace(/^<a?:[A-Za-z0-9_]+:\d+>\s*/, '').trim() === title; }
const FOOTER_NAME = 'chuppys-footer.png', FOOTER_PATH = path.join(__dirname,FOOTER_NAME), FOOTER_URL = String(process.env.TICKET_BRANDING_IMAGE_URL||process.env.VOUCH_BRANDING_IMAGE_URL||'').trim();
// Banner URLs: upload the supplied PNGs to a public HTTPS folder and set CHUPPYS_BANNER_BASE_URL.
function chuppysBanner(name) {
  const base = String(process.env.CHUPPYS_BANNER_BASE_URL || '').trim().replace(/\/+$/, '');
  return fs.existsSync(path.join(__dirname,'chuppys-banners',name+'.png')) ? `attachment://chuppys-banner-${name}.png` : /^https:\/\//i.test(base) ? `${base}/${name}.png` : null;
}
// Theme-only payload conversion; inventory storage remains unchanged.
function theme(payload) {
    const parts = [];
    const text = content => { if (content) for (let i=0;i<content.length;i+=3900) parts.push({type:10,content:content.slice(i,i+3900)}); };
    const separator = () => { if(parts.length && parts.at(-1).type!==14) parts.push({type:14,divider:true,spacing:1}); };
    text(payload.content);
    for (const builder of payload.embeds || []) {
        const e = builder.toJSON ? builder.toJSON() : builder;
        if(parts.length) separator();
        if(e.title) text('**'+e.title+'**');
        if(e.description) { if(e.title) separator(); text(e.description); }
        for(const f of e.fields || []) { separator(); text('**'+f.name+'**\n'+f.value); }
        if(e.footer?.text && /Bill /.test(e.footer.text)) { separator(); text(e.footer.text.replace(/^.*?Bill /,'Bill ')); }
        if(e.timestamp) text('<t:'+Math.floor(Date.parse(e.timestamp)/1000)+':f>');
        if(e.image?.url) parts.push({type:12,items:[{media:{url:e.image.url}}]});
    }
    for(const row of payload.components || []) parts.push(row.toJSON ? row.toJSON() : row);
    if(parts.length>39 || parts.filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)>4000) {
        // Keep oversized legacy payloads readable rather than dropping data.
        return {...payload,embeds:(payload.embeds||[]).map(x=>{const e=x.toJSON?x.toJSON():{...x};delete e.color;delete e.thumbnail;if (e.title && Object.values(SETTINGS).some(s=>[s.title,s.testTitle].includes(e.title))) { delete e.footer; }return e;})};
    }
    return {...payload,content:null,embeds:[],components:[{type:17,components:parts}],flags:Number(payload.flags||0)|32768};
}
function stockFooter(payload, existing=null) {
    if(existing) payload.attachments=[...existing.attachments.values()].filter(a=>a.name!==FOOTER_NAME).map(a=>({id:a.id}));
    return theme(payload);
}
function stockText(m) { return m.components?.flatMap(c=>c.components||[]).filter(c=>c.type===10).map(c=>c.content||c.data?.content||'').join('\n')||''; }

const SETTINGS = {};
for (const [type, title, channelId, testChannelId, priceType, paymentGroup] of [
    ['stock', 'Baddies Weapons', '1561574262488436826', '1567895661959979048', 'uppy', 'baddies'], ['skins', 'Baddies Skins & Styles', '1561574262488436826', '1567895661959979048', 'uppy', 'baddies'], ['tokens', 'Baddies Tokens', '1561574262488436826', '1567895661959979048', 'uppy', 'baddies'], ['lims', 'Chuppys Lims', '1568912286679302174', '1568917714330722374', 'wait', 'lims'], ['mm2', 'MM2 Stock', '1572585390865391737', '1571121325576028222', 'uppy', 'mm2'], ['cashoutweapons', 'Baddies Cash Out Weapons', '1572591467187281980', '1572744778259496970', 'uppy', 'baddies'], ['cashoutskins', 'Baddies Cash Out Skins', '1572591467187281980', '1572744778259496970', 'uppy', 'baddies'], ['cashouttokens', 'Baddies Cash Out Tokens', '1572591467187281980', '1572744778259496970', 'uppy', 'baddies'], ['cashoutrobux', 'Robux Cash Out', '1572591467187281980', '1572744778259496970', 'none', 'robux']
])
    SETTINGS[type] = { title, testTitle: 'Test ' + title, channelId, testChannelId, priceType, paymentGroup };
const isCashOut = t => CASHOUT_TYPES.includes(t), usesQuantity = t => PURCHASE_TYPES.includes(t);
const client = new Client({ intents: [GatewayIntentBits.Guilds, GatewayIntentBits.GuildMessages, GatewayIntentBits.MessageContent] });
const DATA_DIR = process.env.STOCK_DATA_DIR || path.join(__dirname, 'data'), LIVE_FILE = path.join(DATA_DIR, 'inventory.json'), TEST_FILE = path.join(DATA_DIR, 'test-inventory.json'), STOCK_LATER_FILE = path.join(DATA_DIR, 'stock-later.json');
fs.mkdirSync(DATA_DIR, { recursive: true });
const clone = x => JSON.parse(JSON.stringify(x));
function saveFile(file, data) { const tmp = file + '.tmp'; try {
    const fd = fs.openSync(tmp, 'w');
    try {
        fs.writeFileSync(fd, JSON.stringify(data, null, 2), 'utf8');
        fs.fsyncSync(fd);
    }
    finally {
        fs.closeSync(fd);
    }
    fs.renameSync(tmp, file);
    return true;
}
catch (e) {
    console.error('[STORAGE]', e);
    return false;
} }
function readFile(f) { return JSON.parse(fs.readFileSync(f, 'utf8')); }
function emptyInventory() { const d = { messages: {}, payments: { baddies: '', lims: '', mm2: '', robux: '' }, pingRoles: {}, bills: {}, pendingCredits: {}, externalBillDeductions: {} }; for (const t of TYPES) {
    d[t] = [];
    d.messages[t] = null;
    d.pingRoles[t] = [];
} return d; }
function normalizeRoleIds(a) { return Array.isArray(a) ? [...new Set(a.map(String).filter(x => /^\d{17,20}$/.test(x)))].slice(0, 10) : []; }
function normalizeInventory(d) { if (!d || typeof d !== 'object' || Array.isArray(d))
    throw Error('Invalid saved inventory'); const r = { ...emptyInventory(), ...d, messages: { ...d.messages }, payments: { ...emptyInventory().payments, ...d.payments }, pingRoles: { ...d.pingRoles }, bills: { ...d.bills }, pendingCredits: { ...d.pendingCredits }, externalBillDeductions: { ...d.externalBillDeductions } }; for (const t of TYPES) {
    if (d[t] !== undefined && !Array.isArray(d[t]))
        throw Error('Invalid category ' + t);
    r[t] = (d[t] || []).map(x => { if (!x || typeof x.name !== 'string')
        throw Error('Invalid item ' + t); return { ...x }; });
    r.messages[t] = d.messages?.[t] || null;
    r.pingRoles[t] = normalizeRoleIds(d.pingRoles?.[t]);
} if (Array.isArray(d.cashout)) {
    if (!Array.isArray(d.cashoutweapons))
        r.cashoutweapons = d.cashout.map(x => ({ ...x }));
    if (!Array.isArray(d.pingRoles?.cashoutweapons))
        r.pingRoles.cashoutweapons = normalizeRoleIds(d.pingRoles?.cashout);
} for (const t of CASHOUT_TYPES)
    for (const x of r[t])
        delete x.quantity; for (const t of PURCHASE_TYPES)
    for (const x of r[t]) {
        x.quantity = Number(x.quantity);
        if (!Number.isSafeInteger(x.quantity) || x.quantity < 0)
            throw Error('Invalid quantity ' + x.name);
    } return r; }
function loadInventory(f) { if (!fs.existsSync(f)) {
    if (process.env.ALLOW_EMPTY_INVENTORY !== 'true')
        throw Error('Missing ' + f + '; restore existing data before startup.');
    const d = emptyInventory();
    if (!saveFile(f, d))
        throw Error('Cannot initialize ' + f);
    return d;
} if (!fs.existsSync(f + '.startup-backup'))
    fs.copyFileSync(f, f + '.startup-backup', fs.constants.COPYFILE_EXCL); return normalizeInventory(readFile(f)); }
let inventory = loadInventory(LIVE_FILE), testInventory = loadInventory(TEST_FILE);
function changeInventory(test, fn) { const next = clone(test ? testInventory : inventory), result = fn(next); if (!saveFile(test ? TEST_FILE : LIVE_FILE, next))
    throw Error('Save failed; no inventory changes applied.'); if (test)
    testInventory = next;
else
    inventory = next; return result; }
const STOCK_MANAGER_ROLE_IDS = [...new Set([...BILL_STAFF_ROLE_IDS, ...(process.env.STOCK_MANAGER_ROLE_IDS || '').split(',').map(x => x.trim()).filter(x => /^\d{17,20}$/.test(x))])];
const hasPermission = i => !!i.memberPermissions?.has(PermissionFlagsBits.ManageGuild);
const canManageStock = i => hasPermission(i) || STOCK_MANAGER_ROLE_IDS.some(id => Array.isArray(i.member?.roles) ? i.member.roles.includes(id) : i.member?.roles?.cache?.has(id));
const hasMessagePermission = m => !!m.member?.permissions?.has(PermissionFlagsBits.ManageGuild);
function isBillStaff(i) { return hasPermission(i) || BILL_STAFF_ROLE_IDS.some(id => Array.isArray(i.member?.roles) ? i.member.roles.includes(id) : i.member?.roles?.cache?.has(id)); }
async function privateReply(i, content) { const p = theme({ content, allowedMentions: NONE }); return i.deferred ? i.editReply(p) : i.replied ? i.followUp({ ...p, flags: Number(p.flags)|MessageFlags.Ephemeral }) : i.reply({ ...p, flags: Number(p.flags)|MessageFlags.Ephemeral }); }
const escapeMentions = x => String(x ?? '').replace(/@/g, '＠'), safeText = (x, max = 300) => escapeMentions(x).replace(/`/g, "'").replace(/\*/g, '\\*').trim().slice(0, max), normalizeName = x => String(x ?? '').trim().toLowerCase(), findItem = (a, n) => a.find(x => normalizeName(x.name) === normalizeName(n)), findItemIndex = (a, n) => a.findIndex(x => normalizeName(x.name) === normalizeName(n));
function formatPrice(v) { const s = String(v ?? '').trim(); if (!s)
    return 'Not set'; if (/^\$?\d+(?:\.\d+)?$/.test(s) && Number.isFinite(Number(s.replace('$', ''))))
    return '$' + Number(s.replace('$', '')).toFixed(2); return safeText(s, 120); }
const validPrice = x => String(x ?? '').trim().length > 0 && String(x).trim().length <= 120, formatMoney = c => `$${(c / 100).toFixed(2)}`;
function createInventoryEmbed(t, source, test = false) { const s = SETTINGS[t], title = test ? s.testTitle : s.title; let description = source[t].map(x => { let d = `**${safeText(x.name, 100)}** — **${formatPrice(x.price)}**`; if (s.priceType === 'uppy' && x.uppyPrice != null && x.uppyPrice !== '')
    d += ` | Uppy Price: **${safeText(x.uppyPrice, 100)}**`; if (s.priceType === 'wait' && x.waitTime)
    d += ` | Wait Time: **${safeText(x.waitTime, 200)}**`; if (usesQuantity(t))
    d = x.quantity <= 0 ? `~~${d}~~ ${SOLD_EMOJI}` : `${d} | Qty: **${x.quantity}**`; return d; }).join('\n') || 'No items are currently listed.'; const pay = String(inventory.payments[s.paymentGroup] || '').trim(); if (pay)
    description += '\n\n**Payment Methods**\n' + escapeMentions(pay); if (description.length > 4096)
    description = description.slice(0, 3990) + '\n\n*Additional items cannot fit in this embed.*'; return new EmbedBuilder().setTitle(title).setDescription(description); }
async function getTextChannel(id) { const c = await client.channels.fetch(id); if (!c?.isTextBased() || !c.messages || !c.send || c.guildId !== GUILD_ID)
    throw Error('Invalid channel ' + id); return c; }
function isInventoryMessage(m, t, test) {
    const titles = [SETTINGS[t].title];
    if (t === 'stock') titles.push('Baddies Stock');
    if (t === 'skins') titles.push('Baddies Skins');
    return m.author?.id === client.user.id && (m.embeds.some(e => titles.some(title => inventoryTitleMatches(e.title, `${test ? 'Test ' : ''}${title}`))) || titles.some(title=>stockText(m).split("\n").includes(`**${test ? 'Test ' : ''}${title}**`)));
}
async function findInventoryMessages(c, t, test) { const a = await c.messages.fetch({ limit: 100 }), matching = a.filter(m => isInventoryMessage(m, t, test)); const id = (test ? testInventory : inventory).messages[t]; let selected = id ? (matching.get(id) || await c.messages.fetch(id).catch(() => null)) : null; if (selected && !isInventoryMessage(selected, t, test))
    selected = null; return { selected: selected || matching.first() || null, matching }; }
async function cleanupDuplicateEmbeds(a, id) { for (const m of a.values())
    if (m.id !== id)
        await m.delete().catch(e => console.error('[CLEANUP]', e.message)); }
const updateQueue = new Map();
function queueInventoryTask(t, test, fn) { const k = `${t}:${test}`, p = (updateQueue.get(k) || Promise.resolve()).catch(() => { }).then(fn); updateQueue.set(k, p); p.finally(() => { if (updateQueue.get(k) === p)
    updateQueue.delete(k); }).catch(() => { }); return p; }
function queueUpdate(t, test = false) { return queueInventoryTask(t, test, () => updateInventoryEmbed(t, test)); }
async function updateInventoryEmbed(t, test) { try {
    const s = SETTINGS[t], c = await getTextChannel(test ? s.testChannelId : s.channelId), { selected, matching } = await findInventoryMessages(c, t, test);
    const embed = createInventoryEmbed(t, test ? testInventory : inventory, test);
    let m = selected;
    if (m)
        await m.edit(stockFooter({ content: test ? '' : m.content || stockText(m).split('\n').find(x=>/^(?:<@&\d+>\s*)+$/.test(x)) || '', embeds: [embed], allowedMentions: NONE },m));
    else
        m = await c.send(stockFooter({ embeds: [embed], allowedMentions: NONE }));
    changeInventory(test, n => { n.messages[t] = m.id; });
    return true;
}
catch (e) {
    console.error('[EMBED]', t, e);
    return false;
} }
async function updateAllInventories(test) { const r = {}; for (const t of TYPES)
    r[t] = await queueUpdate(t, test); return r; }
async function sendInventoryPing(i, t) { const roles = []; for (const id of inventory.pingRoles[t] || []) {
    const r = await i.guild.roles.fetch(id).catch(() => null);
    if (r && r.id !== i.guildId)
        roles.push(r.id);
} if (!roles.length)
    return privateReply(i, 'No valid ping roles. Use /ping add.'); await queueInventoryTask(t, false, async () => { const c = await getTextChannel(SETTINGS[t].channelId), { selected, matching } = await findInventoryMessages(c, t, false); const m = await c.send(stockFooter({ content: roles.map(x => `<@&${x}>`).join(' '), embeds: [createInventoryEmbed(t, inventory)], allowedMentions: { parse: [], roles } })); changeInventory(false, n => { n.messages[t] = m.id; }); if (selected && selected.id !== m.id)
    await selected.delete().catch(() => { }); await cleanupDuplicateEmbeds(matching, m.id); }); return privateReply(i, `Pinged **${SETTINGS[t].title}**.`); }
// RESTOCK ANNOUNCEMENT — persistent expiration, never re-ping on restart.
const STOCK_LATER_ROLE_ID = '1531105107586973696', STOCK_LATER_TICKET_ID = '1530811385678790716', STOCK_LATER_DURATION = 3600000, STOCK_LATER_COMMANDS = [',restock', ',stocklater', ',stock later'];
let stockLaterData = fs.existsSync(STOCK_LATER_FILE) ? readFile(STOCK_LATER_FILE) : null, stockLaterTimer = null, stockLaterBusy = false;
async function deleteStockLater() { if (!stockLaterData)
    return true; try {
    const c = await getTextChannel(stockLaterData.channelId);
    await c.messages.delete(stockLaterData.messageId);
}
catch (e) {
    if (![10008, 10003].includes(Number(e.code))) {
        console.error('[RESTOCK]', e);
        return false;
    }
} if (!saveFile(STOCK_LATER_FILE, null))
    return false; stockLaterData = null; clearTimeout(stockLaterTimer); return true; }
function scheduleStockLaterDeletion(delay) { clearTimeout(stockLaterTimer); if (!stockLaterData)
    return; const id = stockLaterData.messageId; stockLaterTimer = setTimeout(async () => { if (stockLaterData?.messageId !== id)
    return; if (stockLaterBusy)
    return scheduleStockLaterDeletion(1000); stockLaterBusy = true; try {
    if (!await deleteStockLater())
        scheduleStockLaterDeletion(30000);
}
finally {
    stockLaterBusy = false;
} }, Math.min(delay ?? Math.max(0, stockLaterData.expiresAt - Date.now()), 2147483647)); }
async function sendStockLater(m) { if (stockLaterBusy)
    return; stockLaterBusy = true; try {
    await m.delete().catch(() => { });
    if (stockLaterData && !await deleteStockLater()) {
        scheduleStockLaterDeletion(30000);
        throw Error('Previous announcement could not be deleted');
    }
    const c = await getTextChannel(SETTINGS.stock.channelId), r = await m.guild.roles.fetch(STOCK_LATER_ROLE_ID), me = await m.guild.members.fetchMe(), p = c.permissionsFor(me);
    if (!r || !p?.has(PermissionFlagsBits.SendMessages) || !p.has(PermissionFlagsBits.EmbedLinks) || (!r.mentionable && !p.has(PermissionFlagsBits.MentionEveryone)))
        throw Error('Missing restock role or permissions');
    const a = await c.send(theme({ content: `<@&${r.id}>`, embeds: [new EmbedBuilder().setTitle('Baddies Restock').setDescription(`We're restocking Baddies today!\n\nOpen a ticket in <#${STOCK_LATER_TICKET_ID}> to purchase.`)], allowedMentions: { parse: [], roles: [r.id] } }));
    stockLaterData = { channelId: c.id, messageId: a.id, expiresAt: a.createdTimestamp + STOCK_LATER_DURATION };
    if (!saveFile(STOCK_LATER_FILE, stockLaterData))
        console.error('[RESTOCK] Expiration save failed');
    scheduleStockLaterDeletion();
}
catch (e) {
    console.error('[RESTOCK]', e);
}
finally {
    stockLaterBusy = false;
} }
client.on(Events.MessageCreate, async (m) => { if (!m.author.bot && m.guild?.id === GUILD_ID && hasMessagePermission(m) && STOCK_LATER_COMMANDS.includes(m.content.trim().toLowerCase().replace(/\s+/g, ' ')))
    await sendStockLater(m); });

const GROUP_LINK = 'https://www.roblox.com/share/g/577308487';
const PS_LINK = 'https://www.roblox.com/share?code=67b8f1675c2be14889000575ca922df1&type=Server';
client.on(Events.MessageCreate, async m => {
    if(m.author.bot || m.guild?.id!==GUILD_ID) return;
    const cmd=m.content.trim().toLowerCase();
    if (cmd === ',stock') {
        if (!hasMessagePermission(m) && !STOCK_MANAGER_ROLE_IDS.some(id=>m.member?.roles?.cache?.has(id))) return;
        try {
            const url = chuppysBanner('stock');
            if (!url) { await m.reply({content:'Stock banner missing: add chuppys-banners/stock.png or configure CHUPPYS_BANNER_BASE_URL.',allowedMentions:NONE}); return; }
            const local = url.startsWith('attachment://');
            await m.channel.send({embeds:[new EmbedBuilder().setImage(url)],allowedMentions:NONE,...(local?{files:[{attachment:path.join(__dirname,'chuppys-banners','stock.png'),name:'chuppys-banner-stock.png'}]}:{})});
            await m.delete().catch(()=>{});
        } catch(e) { console.error('[STOCK BANNER]',e); await m.reply({content:'Could not post the stock banner. Check bot permissions and image configuration.',allowedMentions:NONE}).catch(()=>{}); }
        return;
    }

    if ([',robuxcashout', ',tokencashout'].includes(cmd)) {
        if (!hasMessagePermission(m) && !STOCK_MANAGER_ROLE_IDS.some(id=>m.member?.roles?.cache?.has(id))) return;
        await queueUpdate(cmd===',robuxcashout'?'cashoutrobux':'cashouttokens');
        return;
    }
    const panels={
      '!robuxcashout':['chuppy’s robux group','Join our Roblox group to purchase Robux.\n\n**Rates**\n$5.50 / 1k — under 10k\n$5.00 / 1k — 10k and above','Join group',GROUP_LINK],
      ',ps':['chuppy’s private server','Join our private server using the link below.','Join private server',PS_LINK]
    };
    if(!Object.hasOwn(panels,cmd)) return;
    const [title,description,label,url]=panels[cmd];
    try { await m.channel.send(theme({embeds:[new EmbedBuilder().setTitle(title).setDescription(description)],components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url))],allowedMentions:NONE})); } catch(e) {console.error('[STOCK PANEL]',e);}
});

// COMMAND BUILDERS
const BASE_COMMANDS = { baddiesweapons: 'stock', baddiesskins: 'skins', baddiestokens: 'tokens', stocklim: 'lims', mm2stock: 'mm2', baddiescashoutweapons: 'cashoutweapons', baddiescashoutskins: 'cashoutskins', baddiescashouttokens: 'cashouttokens', robuxcashout: 'cashoutrobux' }, MANAGEMENT_COMMANDS = {}, CLEAR_COMMANDS = {};
for (const [n, t] of Object.entries(BASE_COMMANDS)) {
    MANAGEMENT_COMMANDS[n] = [t, false];
    MANAGEMENT_COMMANDS['test' + n] = [t, true];
    CLEAR_COMMANDS['clear' + n] = [t, false];
    CLEAR_COMMANDS['testclear' + n] = [t, true];
}
// Old command names are replaced during registration; storage keys remain stable.
const HELP_STAFF_ROLE_IDS = [...BILL_STAFF_ROLE_IDS, '1531800784700706887', '1563003884656398406', ...(process.env.HELP_STAFF_ROLE_IDS || '').split(',').map(x => x.trim()).filter(Boolean)];
function canViewStockHelp(i) { return isBillStaff(i) || HELP_STAFF_ROLE_IDS.some(id => Array.isArray(i.member?.roles) ? i.member.roles.includes(id) : i.member?.roles?.cache?.has(id)); }
const staffCommand = (n, d) => new SlashCommandBuilder().setName(n).setDescription(d);
const stringOpt = (s, n, d, required = false, max = 100) => s.addStringOption(o => o.setName(n).setDescription(d).setRequired(required).setMaxLength(max));
const intOpt = (s, n, d, required = false, min = 0) => s.addIntegerOption(o => o.setName(n).setDescription(d).setRequired(required).setMinValue(min).setMaxValue(1000000));
const addNameOption = s => s.addStringOption(o => o.setName('name').setDescription('Select or type item name').setRequired(true).setAutocomplete(true));
function buildManagementCommand(n, test) {
    const c = staffCommand(n, test ? 'Manage test stock' : 'Manage live stock');
    const action = (name, desc, extra = s => s) => c.addSubcommand(s => extra(s.setName(name).setDescription(desc).addStringOption(addTypeChoice)));
    action('view', 'View or refresh inventory');
    action('add', 'Add or restock an item', s => {
        stringOpt(s, 'name', 'Item name', true);
        stringOpt(s, 'price', 'Dollar amount or custom price', true, 120);
        intOpt(s, 'quantity', 'Required except for cash-out lists');
        stringOpt(s, 'emoji', 'Optional emoji');
        s.addIntegerOption(o => o.setName('uppy_price').setDescription('Optional Uppy Price, except Lims').setMinValue(0));
        return stringOpt(s, 'wait_time', 'Optional wait time, Lims only', false, 200);
    });
    action('remove', 'Remove an item', addNameOption);
    action('qty', 'Set item quantity', s => intOpt(addNameOption(s), 'quantity', 'New quantity', true));
    action('sell', 'Deduct sold items', s => intOpt(addNameOption(s), 'quantity', 'Amount sold, default 1', false, 1));
    action('price', 'Change item price', s => stringOpt(addNameOption(s), 'price', 'New price', true, 120));
    action('uppy', 'Change or clear Uppy Price', s => addNameOption(s).addIntegerOption(o => o.setName('price').setDescription('Leave blank to clear').setMinValue(0)));
    action('wait', 'Change or clear Lims wait time', s => stringOpt(addNameOption(s), 'wait_time', 'Leave blank to clear', false, 200));
    action('clear', 'Clear all items in selected inventory', s => s.addBooleanOption(o => o.setName('confirm').setDescription('Choose True to confirm clearing all items').setRequired(true)));
    action(test ? 'publish' : 'ping', test ? 'Publish test inventory to live stock' : 'Send stock ping', s => test ? s.addBooleanOption(o => o.setName('confirm').setDescription('Choose True to publish to live stock').setRequired(true)) : s);
    return c;
}
function resolveStockCommand(i) {
    if (!['stock', 'test'].includes(i.commandName)) return null;
    const t = i.options.getString('inventory');
    return TYPES.includes(t) ? [t, i.commandName === 'test'] : null;
}

function addTypeChoice(o) { return o.setName('inventory').setDescription('Choose inventory').setRequired(true).addChoices(...TYPES.map(t => ({ name: SETTINGS[t].title, value: t }))); }
function addPaymentChoice(o) { return o.setName('category').setDescription('Choose payment category').setRequired(true).addChoices(...PAYMENT_TYPES.map(t => ({ name: t === 'mm2' ? 'MM2' : t[0].toUpperCase() + t.slice(1), value: t }))); }
const paymentCommand = staffCommand('pay', 'Manage stock payment methods');
for (const a of ['set', 'view', 'clear'])
    paymentCommand.addSubcommand(s => { s.setName(a).setDescription(`${a} payment methods`).addStringOption(addPaymentChoice); if (a === 'set')
        stringOpt(s, 'methods', 'Payment methods', true, 750); return s; });
const pingCommand = staffCommand('ping', 'Manage stock ping roles');
for (const a of ['add', 'remove', 'list', 'clear', 'send'])
    pingCommand.addSubcommand(s => { s.setName(a).setDescription(`${a} stock ping roles`).addStringOption(addTypeChoice); if (['add', 'remove'].includes(a))
        s.addRoleOption(o => o.setName('role').setDescription('Role').setRequired(true)); return s; });
// Legacy bills remain recoverable. New bills are created only by the main bot.
const chuppyCommand = new SlashCommandBuilder().setName('stockbill').setDescription('Recover existing stock bot bills');
for (const a of ['proof', 'approve', 'cancel', 'view'])
    chuppyCommand.addSubcommand(s => { s.setName(a).setDescription(`${a} a legacy bill`).addStringOption(o => o.setName('bill').setDescription('Bill reference ID').setRequired(true).setAutocomplete(true)); if (a === 'proof')
        s.addAttachmentOption(o => o.setName('screenshot').setDescription('Payment screenshot').setRequired(true)); return s; });
chuppyCommand.addSubcommand(s => s.setName('pending').setDescription('View pending transaction credits'));
const getBill = id => inventory.bills[String(id)] || null;
const reserved = b => b.stockDeducted && ['confirmed', 'proof_submitted'].includes(b.status);
const hasReservedItems = t => Object.values(inventory.bills).some(b => b.inventory === t && reserved(b));
const isReservedItem = (t, n) => Object.values(inventory.bills).some(b => b.inventory === t && reserved(b) && b.items.some(x => normalizeName(x.name) === normalizeName(n)));
function parseBillItems(t, input, quantity) { const raw = String(input || '').trim(), direct = findItem(inventory[t], raw); if (direct)
    return [{ name: direct.name, quantity: quantity || 1 }]; const r = new Map(); for (const part of raw.split(/[,\n;]/)) {
    let n = part.trim(), q = 1;
    if (!n)
        continue;
    if (!findItem(inventory[t], n)) {
        const m = n.match(/^(.+?)\s+[x×]\s*(\d+)$/i);
        if (m) {
            n = m[1].trim();
            q = Number(m[2]);
        }
    }
    const x = findItem(inventory[t], n);
    if (!x)
        throw Error('Item not found: ' + safeText(n));
    if (!Number.isSafeInteger(q) || q < 1 || q > 1000000)
        throw Error('Invalid quantity');
    const k = normalizeName(x.name);
    q += (r.get(k)?.quantity || 0);
    if (q > 1000000)
        throw Error('Quantity too large');
    r.set(k, { name: x.name, quantity: q });
} if (!r.size || r.size > 20)
    throw Error('Use 1–20 items'); if (quantity && quantity !== 1)
    throw Error('Put quantities beside each item'); return [...r.values()]; }
function checkAvailability(source, t, lines) { for (const l of lines) {
    const x = findItem(source[t], l.name);
    if (!x)
        throw Error(l.name + ' no longer listed');
    if (!Number.isSafeInteger(l.quantity) || l.quantity < 1)
        throw Error('Invalid quantity');
    if (usesQuantity(t) && x.quantity < l.quantity)
        throw Error(`Only ${x.quantity} × ${x.name} available.`);
} }
const BILL_STATUS = { awaiting_confirmation: 'Awaiting confirmation', confirmed: 'Confirmed | Awaiting payment', proof_submitted: 'Payment proof submitted', payment_approved: 'Payment approved | Ledger credit pending', declined: 'Declined', cancelled: 'Cancelled' };
function createBillEmbed(b) { const e = new EmbedBuilder().setTitle('chuppy bill').addFields({ name: 'Customer', value: `<@${b.customerId}>` }, { name: 'Items', value: b.items.map(x => `${x.quantity} × ${safeText(x.name, 100)}`).join('\n').slice(0, 1024) }, { name: 'Total', value: formatMoney(b.amountCents), inline: true }, { name: 'Payment', value: b.payment, inline: true }, { name: 'Roblox Username', value: safeText(b.roblox, 20) }, { name: 'Inventory', value: SETTINGS[b.inventory].title }, { name: 'Transaction', value: b.transaction === 'cashout' ? 'Cash-out' : 'Purchase', inline: true }, { name: 'Status', value: BILL_STATUS[b.status] || b.status }).setFooter({ text: `${BRAND} | Bill ${b.id}` }).setTimestamp(new Date(b.createdAt)); if (b.stockDeducted)
    e.addFields({ name: 'Live Stock', value: 'Items deducted successfully.' }); if (b.confirmedAt)
    e.addFields({ name: 'Confirmed', value: `<t:${Math.floor(b.confirmedAt / 1000)}:f>` }); if (b.proof?.url)
    e.addFields({ name: 'Payment Proof', value: `[View screenshot](${b.proof.url})` }); if (b.status === 'payment_approved')
    e.addFields({ name: 'Transaction History', value: 'Check saved pending credit before recording manually.' }); return e; }
function createBillButtons(b) { if (b.status !== 'awaiting_confirmation')
    return []; return [new ActionRowBuilder().addComponents(...['yes', 'no'].map(a => new ButtonBuilder().setCustomId(`stockbill:${a}:${b.id}`).setLabel(a === 'yes' ? 'Yes' : 'No').setStyle(ButtonStyle.Secondary)))]; }
async function refreshBillMessage(id) { const b = getBill(id); if (!b?.messageId)
    return false; try {
    const c = await getTextChannel(b.channelId), m = await c.messages.fetch(b.messageId);
    if (m.author.id !== client.user.id)
        return false;
    await m.edit(theme({ embeds: [createBillEmbed(b)], components: createBillButtons(b), allowedMentions: NONE }));
    return true;
}
catch (e) {
    console.error('[LEGACY BILL]', id, e);
    return false;
} }
// Existing unanswered legacy bills retain their original reservation behavior.
async function handleBillButton(i) { const m = i.customId.match(/^stockbill:(yes|no):(\d{17,20})$/); if (!m)
    return; await i.deferReply({ flags: MessageFlags.Ephemeral }); const [, action, id] = m, b = getBill(id); if (!b || b.guildId !== i.guildId || b.channelId !== i.channelId || (b.messageId && b.messageId !== i.message.id) || i.message.author.id !== client.user.id)
    throw Error('Invalid legacy bill'); if (i.user.id !== b.customerId)
    throw Error('Only the selected customer can respond'); changeInventory(false, n => { const x = n.bills[id]; if (x.status !== 'awaiting_confirmation')
    throw Error('Already answered'); x.messageId = i.message.id; if (action === 'no') {
    x.status = 'declined';
    x.declinedAt = Date.now();
    return;
} checkAvailability(n, x.inventory, x.items); if (x.transaction === 'purchase' && !x.stockDeducted) {
    for (const l of x.items)
        findItem(n[x.inventory], l.name).quantity -= l.quantity;
    x.stockDeducted = true;
} x.status = 'confirmed'; x.confirmedAt = Date.now(); }); if (getBill(id).stockDeducted)
    await queueUpdate(b.inventory); await refreshBillMessage(id); return privateReply(i, action === 'no' ? 'Bill declined.' : 'Legacy bill confirmed. Use /stockbill proof.'); }
function validProof(a) { return !!a && ['image/png', 'image/jpeg', 'image/webp', 'image/gif'].includes(String(a.contentType || '').toLowerCase()) && /\.(png|jpe?g|webp|gif)$/i.test(a.name || '') && a.size <= 10 * 1024 * 1024; }
async function handleChuppyCommand(i) { const sub = i.options.getSubcommand(); if (sub === 'pending') {
    if (!isBillStaff(i))
        throw Error('Staff only');
    const a = Object.values(inventory.pendingCredits).filter(x => x.status === 'pending');
    return privateReply(i, a.length ? a.slice(0, 10).map(x => `**${formatMoney(x.amountCents)}** | ${x.transaction}\n<@${x.customerId}>\nBill: \`${x.billId}\``).join('\n\n').slice(0, 1900) : 'No pending transaction credits.');
} const id = i.options.getString('bill', true), b = getBill(id); if (!b || b.guildId !== i.guildId)
    throw Error('Bill not found'); if (!isBillStaff(i) && b.customerId !== i.user.id)
    throw Error('No access to this bill'); if (sub === 'view')
    return i.editReply(theme({ embeds: [createBillEmbed(b)], allowedMentions: NONE })); if (sub === 'proof') {
    if (!['confirmed', 'proof_submitted'].includes(b.status))
        throw Error('Customer must confirm first');
    const a = i.options.getAttachment('screenshot', true);
    if (!validProof(a))
        throw Error('Upload a PNG, JPG, GIF or WEBP under 10 MB');
    const c = await getTextChannel(b.channelId), m = await c.send(theme({ embeds: [new EmbedBuilder().setTitle('Payment Proof').setDescription(`Bill: \`${id}\`\nCustomer: <@${b.customerId}>\nAmount: **${formatMoney(b.amountCents)}**\n\nAwaiting staff verification.`)], files: [{ attachment: a.url, name: a.name }], allowedMentions: NONE }));
    changeInventory(false, n => { const x = n.bills[id]; if (!['confirmed', 'proof_submitted'].includes(x.status))
        throw Error('Bill status changed'); x.proof = { url: m.url, messageId: m.id, channelId: c.id, attachmentId: m.attachments.first()?.id || null, submittedBy: i.user.id, submittedAt: Date.now() }; x.status = 'proof_submitted'; });
    await refreshBillMessage(id);
    return privateReply(i, 'Proof saved. Awaiting staff approval.');
} if (!isBillStaff(i))
    throw Error('Staff only'); if (sub === 'approve') {
    changeInventory(false, n => { const x = n.bills[id]; if (x.status !== 'proof_submitted' || !x.proof || n.pendingCredits[id])
        throw Error('Proof required or credit already exists'); x.status = 'payment_approved'; x.approvedAt = Date.now(); x.approvedBy = i.user.id; n.pendingCredits[id] = { billId: id, guildId: x.guildId, customerId: x.customerId, sellerId: x.sellerId, amountCents: x.amountCents, amount: x.amountCents / 100, transaction: x.transaction, items: clone(x.items), payment: x.payment, proofMessageId: x.proof.messageId, approvedBy: i.user.id, createdAt: x.approvedAt, status: 'pending' }; });
    await refreshBillMessage(id);
    return privateReply(i, 'Legacy payment approved. Credit is pending; verify history before recording.');
} if (sub === 'cancel') {
    let restored = false;
    changeInventory(false, n => { const x = n.bills[id]; if (!['awaiting_confirmation', 'confirmed', 'proof_submitted'].includes(x.status))
        throw Error('Approved payments require a separate refund process'); if (x.stockDeducted) {
        for (const l of x.items) {
            const y = findItem(n[x.inventory], l.name);
            if (!y || !Number.isSafeInteger(y.quantity + l.quantity))
                throw Error('Cannot restore ' + l.name);
            y.quantity += l.quantity;
        }
        x.stockDeducted = false;
        x.stockRestoredAt = Date.now();
        restored = true;
    } x.status = 'cancelled'; x.cancelledAt = Date.now(); x.cancelledBy = i.user.id; });
    if (restored)
        await queueUpdate(b.inventory);
    await refreshBillMessage(id);
    return privateReply(i, restored ? 'Bill cancelled; reserved items restored.' : 'Bill cancelled; no stock changes.');
} }
// INVENTORY MANAGEMENT
async function handleInventoryCommand(i, t, test) { const action = i.options.getSubcommand(), sub = ({ qty: 'set', uppy: 'uppyprice', wait: 'waittime' })[action] || action, s = SETTINGS[t], o = i.options;
    if (sub === 'clear' || sub === 'publish') {
        if (o.getBoolean('confirm') !== true) return privateReply(i, 'Cancelled. No stock changed.');
        if (sub === 'clear') return handleClearCommand(i, t, test);
    }
    if (['set', 'sell'].includes(sub) && !usesQuantity(t)) throw Error('Cash-out lists have no quantities.');
    if (sub === 'waittime' && t !== 'lims') throw Error('Wait time is only available for Lims.');
    if (sub === 'uppyprice' && SETTINGS[t].priceType !== 'uppy') throw Error('Use /stock wait or /test wait for Lims.');
    if (sub === 'add') {
        if (usesQuantity(t) && o.getInteger('quantity') === null) throw Error('Enter a quantity for this inventory.');
        if (!usesQuantity(t) && o.getInteger('quantity') !== null) throw Error('Leave quantity blank for cash-out lists.');
        if (SETTINGS[t].priceType !== 'uppy' && o.getInteger('uppy_price') !== null) throw Error('Use wait_time for Lims.');
        if (t !== 'lims' && o.getString('wait_time') !== null) throw Error('Wait time is only available for Lims.');
    }
 if (sub === 'ping')
    return sendInventoryPing(i, t); if (sub === 'view') {
    const updated = await queueUpdate(t, test);
    return i.editReply(theme({ content: updated ? 'Inventory refreshed.' : 'Saved inventory shown below; channel refresh failed. Check bot permissions and logs.', embeds: [createInventoryEmbed(t, test ? testInventory : inventory, test)], allowedMentions: NONE }));
} if (sub === 'publish') {
    if (!test)
        throw Error('Test only');
    if (hasReservedItems(t))
        throw Error('Resolve unpaid reservations before publishing');
    changeInventory(false, n => { if (isCashOut(t)) {
        for (const x of testInventory[t]) {
            const idx = findItemIndex(n[t], x.name);
            if (idx >= 0)
                n[t][idx] = { ...n[t][idx], ...clone(x) };
            else
                n[t].push(clone(x));
        }
    }
    else
        n[t] = clone(testInventory[t]); });
    return privateReply(i, await queueUpdate(t) ? `Published **${s.title}**.` : 'Saved, but live embed update failed.');
} let response = ''; changeInventory(test, n => { const a = n[t]; if (sub === 'add') {
    const name = o.getString('name', true).trim(), price = o.getString('price', true).trim();
    if (!name || !validPrice(price))
        throw Error('Invalid item name or price');
    const existing = findItem(a, name);
    if (existing) {
        if (usesQuantity(t)) {
            const total = existing.quantity + o.getInteger('quantity', true);
            if (!Number.isSafeInteger(total) || total > 1000000) throw Error('Quantity exceeds limit');
            existing.quantity = total;
        }
        existing.price = price;
        const emoji = o.getString('emoji');
        if (emoji !== null) existing.emoji = emoji;
        if (t === 'lims') {
            const wait = o.getString('wait_time');
            if (wait !== null) existing.waitTime = wait;
        } else {
            const uppy = o.getInteger('uppy_price');
            if (uppy !== null) existing.uppyPrice = uppy;
        }
        response = `Updated **${safeText(existing.name)}**.\nPrice: **${formatPrice(price)}**` + (usesQuantity(t) ? `\nQuantity: **${existing.quantity}**` : '');
        return;
    }
    const x = { name, price, emoji: o.getString('emoji') || null, uppyPrice: t === 'lims' ? null : o.getInteger('uppy_price'), waitTime: t === 'lims' ? o.getString('wait_time') : null };
    if (usesQuantity(t))
        x.quantity = o.getInteger('quantity', true);
    a.push(x);
    response = `Added **${safeText(name)}**.\nPrice: **${formatPrice(price)}**`;
    return;
} const idx = findItemIndex(a, o.getString('name', true)), x = a[idx]; if (!x)
    throw Error('Item not found'); if (sub === 'remove') {
    if (!test && isReservedItem(t, x.name))
        throw Error('Item belongs to an unpaid legacy bill');
    a.splice(idx, 1);
    response = `Removed **${safeText(x.name)}**.`;
    return;
} if (['set', 'sell'].includes(sub)) {
    if (!usesQuantity(t))
        throw Error('Cash-out lists have no quantities');
    const q = o.getInteger('quantity') ?? 1;
    if (sub === 'sell') {
        if (q > x.quantity)
            throw Error(`Only ${x.quantity} available.`);
        x.quantity -= q;
    }
    else {
        if (!test && isReservedItem(t, x.name))
            throw Error('Resolve unpaid reservations before setting quantity');
        x.quantity = q;
    }
    response = `Updated **${safeText(x.name)}**.\nRemaining quantity: **${x.quantity}**`;
    return;
} if (sub === 'price') {
    const p = o.getString('price', true).trim();
    if (!validPrice(p))
        throw Error('Invalid price');
    x.price = p;
    response = `Updated **${safeText(x.name)}** price to **${formatPrice(p)}**.`;
    return;
} if (sub === 'uppyprice') {
    x.uppyPrice = o.getInteger('price') ?? null;
    response = `Updated Uppy Price for **${safeText(x.name)}**.`;
    return;
} if (sub === 'waittime') {
    x.waitTime = o.getString('wait_time') || null;
    response = `Updated wait time for **${safeText(x.name)}**.`;
    return;
} throw Error('Unknown inventory action'); }); return privateReply(i, response + (await queueUpdate(t, test) ? '' : '\nEmbed update failed.')); }
async function handleClearCommand(i, t, test) { if (!test && hasReservedItems(t))
    throw Error('Resolve unpaid bills before clearing inventory'); const f = path.join(DATA_DIR, `${test ? 'test' : 'live'}-${t}-${Date.now()}.backup.json`); if (!saveFile(f, (test ? testInventory : inventory)[t]))
    throw Error('Backup failed'); changeInventory(test, n => { n[t] = []; }); return privateReply(i, `Cleared **${test ? 'test ' : ''}${SETTINGS[t].title}**.\nPrevious items were backed up.` + (await queueUpdate(t, test) ? '' : '\nEmbed refresh failed.')); }
async function handlePaymentsCommand(i) { const a = i.options.getSubcommand(), g = i.options.getString('category', true); if (!PAYMENT_TYPES.includes(g))
    throw Error('Invalid payment group'); if (a === 'view')
    return privateReply(i, `**${g} Payment Methods**\n\n` + escapeMentions(inventory.payments[g] || 'No payment methods set.')); changeInventory(false, n => { n.payments[g] = a === 'clear' ? '' : i.options.getString('methods', true).trim(); }); let ok = true; for (const t of TYPES.filter(t => SETTINGS[t].paymentGroup === g)) {
    if (!await queueUpdate(t))
        ok = false;
    if (!await queueUpdate(t, true))
        ok = false;
} return privateReply(i, 'Payment methods saved.' + (ok ? '\nLive and test embeds updated.' : '\nSome embeds failed to update.')); }
async function handlePingCommand(i) { const a = i.options.getSubcommand(), t = i.options.getString('inventory', true); if (!TYPES.includes(t))
    throw Error('Invalid inventory'); if (a === 'send')
    return sendInventoryPing(i, t); if (a === 'list')
    return privateReply(i, `**${SETTINGS[t].title} Ping Roles**\n\n` + (inventory.pingRoles[t].map(id => `<@&${id}>`).join('\n') || 'None saved.')); changeInventory(false, n => { const r = n.pingRoles[t]; if (a === 'clear') {
    n.pingRoles[t] = [];
    return;
} const role = i.options.getRole('role', true); if (role.id === i.guildId)
    throw Error('Cannot add @everyone'); if (a === 'add') {
    if (r.includes(role.id) || r.length >= 10)
        throw Error('Duplicate role or limit reached');
    r.push(role.id);
}
else if (a === 'remove') {
    const k = r.indexOf(role.id);
    if (k < 0)
        throw Error('Role not saved');
    r.splice(k, 1);
}
else
    throw Error('Unknown ping action'); }); return privateReply(i, 'Ping settings updated. No ping was sent.'); }
const commands = [staffCommand('stockhelp', 'View simplified stock commands'), staffCommand('hello', 'Check if stock bot is online'), buildManagementCommand('stock', false), buildManagementCommand('test', true), paymentCommand, pingCommand, chuppyCommand].map(c => c.toJSON());
function helpEmbeds() {
    return [new EmbedBuilder().setTitle("Chuppys Stock Help").setDescription([
        '**Live & Test Stock**',
        'Use \x60/stock\x60 for live or \x60/test\x60 for test. Pick your inventory from the dropdown.',
        '', '**Actions**',
        '\x60add\x60 — Add/restock | \x60remove\x60 — Remove item',
        '\x60qty\x60 — Set quantity | \x60sell\x60 — Deduct sold items',
        '\x60price\x60 — Change price | \x60uppy\x60 — Uppy Price',
        '\x60wait\x60 — Lims wait time | \x60view\x60 — Refresh',
        '\x60clear\x60 — Clear inventory (confirmation required)',
        '\x60/stock ping\x60 — Ping live stock',
        '\x60/test publish\x60 — Publish to live (confirmation required)',
        '', '**Other Commands**',
        '\x60/pay set\x60 | \x60/pay view\x60 | \x60/pay clear\x60',
        '\x60/ping add\x60 | \x60/ping remove\x60 | \x60/ping list\x60 | \x60/ping clear\x60 | \x60/ping send\x60',
        '\x60,restock\x60 — Announce Baddies restock',
        '`!robuxcashout` — Robux group and rates',
        '`,robuxcashout` | `,tokencashout` — Refresh cash out inventory panels',
        '`,ps` — Private server',
        '\x60/stockbill\x60 — Legacy bills | \x60/hello\x60 — Bot status',
        '\x60/chuppy bill\x60 — New bills on main bot',
        '', '*Cash-out lists have no quantities. Live publishing can replace stock.*'
    ].join('\n'))];
}

async function handleAutocomplete(i) { const f = i.options.getFocused(true), s = normalizeName(f.value); if (i.commandName === 'stockbill') {
    const staff = isBillStaff(i), a = i.options.getSubcommand();
    if (f.name !== 'bill')
        return i.respond([]);
    return i.respond(Object.values(inventory.bills).filter(b => b.guildId === i.guildId && (staff || b.customerId === i.user.id) && (a !== 'approve' || (staff && b.status === 'proof_submitted')) && (a !== 'proof' || ['confirmed', 'proof_submitted'].includes(b.status)) && (a !== 'cancel' || (staff && ['awaiting_confirmation', 'confirmed', 'proof_submitted'].includes(b.status))) && (b.id.includes(s) || normalizeName(b.roblox).includes(s))).sort((a, b) => b.createdAt - a.createdAt).slice(0, 25).map(b => ({ name: `${b.roblox} | ${formatMoney(b.amountCents)} | ${b.status}`.slice(0, 100), value: b.id })));
} const entry = resolveStockCommand(i); if (!entry)
    return i.respond([]); if (!canManageStock(i) || f.name !== 'name')
    return i.respond([]); const [t, test] = entry; return i.respond((test ? testInventory : inventory)[t].filter(x => normalizeName(x.name).includes(s)).slice(0, 25).map(x => ({ name: (isCashOut(t) ? x.name : `${x.name} (Qty: ${x.quantity})`).slice(0, 100), value: x.name.slice(0, 100) }))); }
const processedInteractions = new Set();
function rememberInteraction(id) { if (processedInteractions.has(id))
    return false; processedInteractions.add(id); setTimeout(() => processedInteractions.delete(id), 300000).unref(); return true; }
client.on(Events.InteractionCreate, async (i) => { if (i.guildId !== GUILD_ID)
    return; try {
    if (i.isAutocomplete())
        return await handleAutocomplete(i);
    if (i.isButton()) {
        if (!i.customId.startsWith('stockbill:') || !rememberInteraction(i.id))
            return;
        return await handleBillButton(i);
    }
    if (!i.isChatInputCommand() || !commands.some(c => c.name === i.commandName) || !rememberInteraction(i.id))
        return;
    const n = i.commandName;
    if (n === 'stockhelp' && !canViewStockHelp(i))
        return privateReply(i, 'Staff only.');
    if (n !== 'stockbill' && n !== 'stockhelp' && !canManageStock(i))
        return privateReply(i, 'You need Manage Server or an authorized stock manager role.');
    await i.deferReply({ flags: MessageFlags.Ephemeral });
    if (n === 'stockbill')
        return await handleChuppyCommand(i);
    if (n === 'stockhelp') {
        const pages = helpEmbeds();
        await i.editReply(theme({ embeds: [pages[0]], allowedMentions: NONE }));
        for (const e of pages.slice(1))
            await i.followUp(theme({ embeds: [e], flags: MessageFlags.Ephemeral, allowedMentions: NONE }));
        return;
    }
    if (n === 'hello')
        return privateReply(i, 'Chuppys Stock bot is online!');
    if (n === 'pay')
        return await handlePaymentsCommand(i);
    if (n === 'ping')
        return await handlePingCommand(i);
    if (n === 'stock' || n === 'test') {
        const entry = resolveStockCommand(i);
        if (!entry) throw Error('Choose a valid inventory.');
        return await handleInventoryCommand(i, ...entry);
    }
}
catch (e) {
    console.error('[INTERACTION]', e);
    if (i.isAutocomplete()) {
        if (!i.responded)
            await i.respond([]).catch(() => { });
        return;
    }
    await privateReply(i, String(e.message || 'Something went wrong').slice(0, 1900)).catch(console.error);
} });
async function registerCommands() { const rest = new REST({ version: '10' }).setToken(TOKEN), route = Routes.applicationGuildCommands(client.user.id, GUILD_ID), existing = await rest.get(route), desired = new Set(commands.map(c => c.name)), legacy = new Set([...Object.keys(MANAGEMENT_COMMANDS), ...Object.keys(CLEAR_COMMANDS), 'stockpayments', 'stockping', 'chuppy', 'baddiescashout', 'testbaddiescashout', 'clearbaddiescashout', 'testclearbaddiescashout', 'baddiesstock', 'testbaddiesstock', 'clearbaddiesstock', 'testclearbaddiesstock']); const preserved = existing.filter(c => !desired.has(c.name) && !legacy.has(c.name)).map(c => Object.fromEntries(Object.entries({ name: c.name, type: c.type, description: c.description, options: c.options, default_member_permissions: c.default_member_permissions, nsfw: c.nsfw }).filter(([, v]) => v !== undefined))); await rest.put(route, { body: [...preserved, ...commands] }); console.log(`[COMMANDS] Registered ${commands.length} commands.`); }
async function removeLegacyEmbeds(live, test) { for (const [t1, t2, title] of [['stock', 'skins', 'Chuppys Baddies'], ['cashoutweapons', 'cashoutskins', 'Baddies Cash Out']])
    for (const isTest of [false, true]) {
        const r = isTest ? test : live;
        if (!r[t1] || !r[t2])
            continue;
        try {
            const s = SETTINGS[t1], c = await getTextChannel(isTest ? s.testChannelId : s.channelId), messages = await c.messages.fetch({ limit: 100 });
            for (const m of messages.values())
                if (m.author.id === client.user.id && m.embeds.some(e => inventoryTitleMatches(e.title, `${isTest ? 'Test ' : ''}${title}`)))
                    await m.delete().catch(() => { });
        }
        catch (e) {
            console.error('[LEGACY CLEANUP]', e);
        }
    } }
// Outbound worker: no incoming HTTP service needed.
async function applyStockJob(b) {
    if (!b || !/^\d{17,20}$/.test(b.id) || b.guildId !== GUILD_ID || !/^\d{17,20}$/.test(b.customerId) || !/^\d{17,20}$/.test(b.sellerId) || !PURCHASE_TYPES.includes(b.inventory) || b.transaction !== 'purchase' || typeof b.items !== 'string' || !b.items.trim() || b.items.length > 1000)
        return {status:'failed',error:'Invalid purchase bill; inventory category required'};
    if (Object.hasOwn(inventory.bills, b.id))
        return {status:'failed',error:'Bill ID belongs to a legacy stock bill'};
    const signature = JSON.stringify([b.guildId, b.customerId, b.sellerId, b.inventory, b.items, b.transaction]), old = inventory.externalBillDeductions[b.id];
    if (old && old.signature !== signature)
        return {status:'failed',error:'Bill ID conflict'};
    if (!old) {
        let lines; try { lines = parseBillItems(b.inventory, b.items, null); checkAvailability(inventory,b.inventory,lines); } catch(e) { return {status:"failed",error:e.message}; }
        changeInventory(false, n => { if (n.externalBillDeductions[b.id])
            throw Error('Bill already processed; retry'); checkAvailability(n, b.inventory, lines); for (const l of lines)
            findItem(n[b.inventory], l.name).quantity -= l.quantity; n.externalBillDeductions[b.id] = { signature, lines, at: Date.now() }; });
    }
    const updated = await queueUpdate(b.inventory);
    return updated ? {status:"done"} : {status:"retry"};
}
let polling=false;
async function pollMainBot(){
  if(polling || !client.isReady())return;
  const secret=process.env.CHUPPY_BRIDGE_SECRET||'';
  if(secret.length<32)return;
  polling=true;
  try{
    const base=new URL(process.env.MAIN_BOT_URL||'https://chuppys-1.onrender.com');
    if(base.protocol!=='https:'||base.username||base.password)throw Error('MAIN_BOT_URL must be HTTPS');
    const post=async(route,body)=>{const res=await fetch(new URL(route,base),{method:'POST',redirect:'error',headers:{authorization:'Bearer '+secret,'content-type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(15000)});if(!res.ok)throw Error('Main bot bridge HTTP '+res.status);const result=await res.json();if(!result.ok)throw Error('Main bot bridge rejected request');return result;};
    const {job}=await post('/internal/stock/poll',{});
    if(!job)return;
    const result=await applyStockJob(job);
    if(result.status!=='retry')await post('/internal/stock/result',{id:job.id,attempt:job.attempt,...result});
  }catch(e){console.error('[STOCK POLL]',e.message);}finally{polling=false;}
}
client.once(Events.ClientReady,()=>{if((process.env.CHUPPY_BRIDGE_SECRET||'').length<32){console.warn('[STOCK POLL] Configure CHUPPY_BRIDGE_SECRET');return;}setInterval(pollMainBot,5000).unref();void pollMainBot();});
client.once(Events.ClientReady, async () => { console.log(`[READY] ${client.user.tag} | ${DATA_DIR}`); if (!process.env.STOCK_DATA_DIR)
    console.warn('[STORAGE] Local files may disappear on redeploy.'); try {
    await registerCommands();
}
catch (e) {
    console.error('[REGISTRATION]', e);
} if (stockLaterData)
    scheduleStockLaterDeletion(); const l = await updateAllInventories(false), t = await updateAllInventories(true);  for (const b of Object.values(inventory.bills))
    if (['awaiting_confirmation', 'confirmed', 'proof_submitted', 'payment_approved'].includes(b.status))
        await refreshBillMessage(b.id); console.log('[BILLS] Legacy bills preserved; new bills handled by main bot.'); console.log('[BRIDGE]', process.env.CHUPPY_BRIDGE_SECRET?.length >= 32 ? 'Enabled' : 'Disabled: configure CHUPPY_BRIDGE_SECRET'); console.log('[LEDGER] Main bot transaction integration required.'); });
client.on('error', e => console.error('[DISCORD CLIENT]', e));
process.on('unhandledRejection', e => console.error('[UNHANDLED REJECTION]', e));
if (!TOKEN || !GUILD_ID) {
    console.error('[LOGIN] Missing DISCORD_TOKEN or GUILD_ID');
    process.exit(1);
}
client.login(TOKEN).catch(e => { console.error('[LOGIN]', e); process.exit(1); });
