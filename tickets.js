"use strict";
const bunny = require("./chuppy-emojis");


// ============================================================
// CHUPPYS TICKET SYSTEM
// DISCORD.JS V14 / NODE.JS 18+ / RENDER
// COMPLETE TICKETS.JS
// ============================================================
//
// COMMANDS:
// ,claim
// ,forceclaim
// ,close
// ,close reason
// ,reopen
// ,delete
// ,savelog
//
// RECOVERY:
// ,recoverlogs
// ,recoverlogs 693
// ,recoverlogs 779
// ,recoverlogs 11/18/26
// ,recoverlogs 2026-11-18
//
// FIXES:
// - Fast ticket closing
// - Automatic archive after closing
// - Independent background archive queue
// - One archive thread per ticket
// - SHA256 attachment deduplication
// - Original quality attachments
// - No duplicate images inside HTML
// - Existing archived attachments reused
// - Partial upload recovery
// - Multipart attachments and transcripts
// - Automatic archive retries
// - Closed tickets restored after restart
// - Private technical errors
// - Deletion protection
// - Manual verification preserved
// - Existing ticket metadata supported
// - Global ticket numbering preserved
//
// Run only ONE bot instance on Render.
// No additional npm packages required.
//
// ============================================================

const {
 SlashCommandBuilder,
 EmbedBuilder,
 ActionRowBuilder,
 ButtonBuilder,
 ButtonStyle,
  StringSelectMenuBuilder,
  ModalBuilder,
  TextInputBuilder,
  TextInputStyle,
  ChannelType,
  PermissionFlagsBits: P,
  AttachmentBuilder,
  Events,
  MessageFlags,
  OverwriteType
} = require("discord.js");

const { createHash } = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

// ============================================================
// CHANNELS AND ROLES
// ============================================================

const IDS = Object.freeze({
 panel: "1530811385678790716",
 logs: "1570913954333728808",
 transcripts: "1570913954333728808",
 data: "1571112668037644388",

  owner: "1530988662970650865",
  admin: "1531800870444994641",
  mod: "1531800784700706887",
  support: "1563003884656398406",
  seller: "1550322075208646766",
  verify: "1528716328985301052"
});

const REMOVED_SELLER_ID = "1535956608335487046";
const SELLER_USER_IDS = new Set([
  "1192248188409749684",
  "1079241163455873074",
  "1032693136163622993",
  "1320199904219496530",
  "952566845939023892",
  "1473335012769267807",
  "1472856287527309313",
  "1269188505935024141",
  "1427118849215692920",
  "1328450205774909441",
  "1475237851414401105"
]);

// ============================================================
// BRANDING
// ============================================================

const BRAND = ".gg/chuppys";

// Reuse the same decorative footer artwork as vouch.js.
const TICKET_BRAND_FILE = path.join(__dirname, "chuppys-footer.png");
const TICKET_BRAND_URL = String(process.env.TICKET_BRANDING_IMAGE_URL || process.env.VOUCH_BRANDING_IMAGE_URL || "").trim();
const TICKET_BRAND_NAME = "chuppys-ticket-footer.png";
let warnedMissingTicketBrand = false;
function customerTicketPayload(payload) { return payload; }

const PREFIX = ",";
const EPHEMERAL = MessageFlags.Ephemeral;
const NONE = { parse: [] };

// ============================================================
// ARCHIVE CONFIGURATION
// ============================================================

const HTML_PART_SIZE = 7 * 1024 * 1024;
const FILE_PART_SIZE = 9 * 1024 * 1024;

const DOWNLOAD_TIMEOUT = 120000;
const DOWNLOAD_RETRIES = 5;
const ARCHIVE_RETRIES = 5;

const ARCHIVE_ROOT_MARKER =
 "CHUPPYS_ARCHIVE_ROOT_V4";

const ARCHIVE_FILE_MARKER =
 "CHUPPYS_ARCHIVE_FILE_V4";

const ARCHIVE_HTML_MARKER =
 "CHUPPYS_ARCHIVE_HTML_V4";

const ARCHIVE_COMPLETE_MARKER =
 "CHUPPYS_ARCHIVE_COMPLETE_V4";

const ARCHIVE_STATUS_MARKER =
 "CHUPPYS_ARCHIVE_STATUS_V4";

const MANIFEST_PART_MARKER =
 "CHUPPYS_MANIFEST_PART_V5";

const ARCHIVE_ERROR_MARKER =
 "CHUPPYS_PRIVATE_ARCHIVE_ERROR_V5";

// ============================================================
// VERIFICATION
// ============================================================

const VERIFY_TICKET_BUTTON_ID =
 "chuppys_create_verification_ticket";

const VERIFIED_ROLE_ID =
 "1550230619127021568";

const VERIFICATION_CATEGORY_NAME =
 "chuppys-verification";

const VERIFICATION_CATEGORY_ALIASES = [
   "chuppys-verification",
   "verification-tickets",
   "Verification tickets",
   "Verification ticket",
   "Verification",
   "Verify tickets",
   "Verify"
];

const VERIFICATION_STAFF_ROLES = [
   IDS.owner,
   IDS.admin,
   IDS.mod,
   IDS.support
];

// ============================================================
// BLACKLIST
// ============================================================

const UNBLACKLIST_BUTTON_ID =
 "chuppys_unblacklist_request";

const BLACKLIST_ROLE_ID =
 process.env.BLACKLIST_ROLE_ID || "";

const BLACKLIST_ROLE_NAME =
 "Blacklisted";

const UNBLACKLIST_CATEGORY_NAME =
 "chuppys-unblacklist";

const UNBLACKLIST_CATEGORY_ALIASES = [
   "chuppys-unblacklist",
   "Unblacklist tickets",
   "Unblacklist appeals",
   "Blacklist appeals"
];

const UNBLACKLIST_STAFF_ROLES = [
   IDS.owner,
   IDS.admin,
   IDS.mod
];

// ============================================================
// METADATA COMPATIBILITY
// ============================================================

const STATE_PREFIX =
 "CHUPPYS_PRIVATE_TICKET_METADATA_V3:";
const LEGACY_PREFIXES = [
   "CHUPPYS_PRIVATE_TICKET_METADATA_V2:",
   "CHUPPYS_TICKET_STATE_V4:",
   "CHUPPYS_TICKET_STATE_V3:",
   "CHUPPYS_TICKET_STATE_V2:"
];

const COUNTER_PREFIX =
 "CHUPPYS_GLOBAL_TICKET_COUNTER_V1:";

const OLD_COUNTER_PREFIX =
 "CHUPPYS_TICKET_COUNTERS_V1:";

const EMBED_STATE_KEY =
 "chuppys_state_v3";

const EMBED_COUNTER_KEY =
 "chuppys_counter_v1";

// ============================================================
// COMPONENT IDS
// ============================================================

const SELECT_ID =
 "chuppys_ticket_select";

const SELECT_IDS = new Set([
  SELECT_ID,
  "chuppys_ticket_category",
  "chuppys_tickets",
  "ticket_select",
  "ticket_category",
  "ticket_open",
  "ticket_create"
]);

const FORM_PREFIX =
 "chuppys_ticket_form:";

const CLOSE_PREFIX =
 "chuppys_ticket_close_modal:";

const BUTTONS = Object.freeze({
  claim: "chuppys_ticket_claim",
  close: "chuppys_ticket_close",
  reopen: "chuppys_ticket_reopen",
  delete: "chuppys_ticket_delete"
});

const PREFIX_COMMANDS = new Set([
 "claim",
 "forceclaim",
 "close",
  "reopen",
  "delete",
  "savelog",
  "recoverlogs"
]);

// ============================================================
// TICKET TYPES
// ============================================================

const SELLERS = { other: ['Felony','Dman','Vow','Kitako','Grief','Vynx','Lv','LGM','Not sure / doesn’t matter','Waffleana'], duo: ['Chuppy'], jay: ['Jay'] };
const PANEL_CHANNELS = {other: IDS.panel, duo: '1583555420730036364', jay: '1583559319545192610', staff: '1583590455432708246'};
const SELLER_IDS = {minitwxn:'1530733554869473320',twxn:'1490962480963260466',Jay:'1398772218359451668',Felony:'1079241163455873074',Kitako:'1473335012769267807',Dman:'607007033891225601',Vynx:'1457452077918847199',Lv:'1484688432470036628',LGM:'780184708059234335',Grief:'1318095981031719015',Vow:'979242820093227089',Waffleana:'1528156802884305018'};
const CHUPPY_IDS = [SELLER_IDS.minitwxn, SELLER_IDS.twxn];
function isChuppy(state) { return state.panel === 'duo'; }
function routedSellerIds(state) { return isChuppy(state) ? CHUPPY_IDS : [state.sellerId].filter(Boolean); }
function eligibleGrabSellers(state) { return [...new Set([...CHUPPY_IDS, ...Object.entries(SELLER_IDS).filter(([name]) => state.type !== "cashout" || name !== "Jay").map(([,id]) => id)])]; }
const STAFF_TICKET_ROLES = [IDS.owner, IDS.admin, IDS.mod];
const STAFF_TICKET_TYPES = {application: "Applications", support: "Support", question: "Questions", giveaway: "Giveaway", partnership: "Partnership"};
const TYPES = Object.freeze({
 proxy: {label:"Proxy Your Item",env:"PROXY_TICKET_CATEGORY_ID",categories:["Chuppy Tickets"],description:"Please provide your proxy selling details."},
 application: {label:"Application", env:"APPLICATION_TICKET_CATEGORY_ID", categories:["Applications"], description:"Please explain what you are applying for."},
 question: {label:"Question", env:"QUESTION_TICKET_CATEGORY_ID", categories:["Questions"], description:"Please ask your question."},
  service: {label:'Service',env:'JAY_TICKET_CATEGORY_ID',categories:['chuppys-jay'],description:'Jay will assist you shortly.'},
 purchase: {
   label: "Purchase",
   env: "PURCHASE_TICKET_CATEGORY_ID",
   categories: [
      "chuppys-purchase",
      "Purchasing tickets",
      "Purchase tickets"
   ],
   description:
      "Please provide your purchase details.",
   questions: [
      "What are you purchasing?",
      "Who are you buying from?",
      "Payment method?",
      "Roblox user?"
   ]
 },

 cashout: {
   label: "Cash Out",
   env: "CASHOUT_TICKET_CATEGORY_ID",
   categories: [
      "chuppys-cashout",
      "Cashout tickets",
      "Cash Out tickets"
   ],
   description:
      "Please provide your cashout details.",
   questions: [
      "What are you cashing out?",
      "How much are you looking for?",
      "Payment method?",
      "Roblox user?"
   ]
 },

 giveaway: {
  label: "Giveaway",
  env: "GIVEAWAY_TICKET_CATEGORY_ID",
  categories: [
     "chuppys-giveaway",
     "Giveaway tickets"
  ],
  description:
   "What giveaway did you win?"
},

partnership: {
  label: "Partnership",
  env: "PARTNERSHIP_TICKET_CATEGORY_ID",
  categories: [
     "chuppys-partnership",
     "Partnership tickets"
  ],
  description:
     "What server are you looking to partner with? Please include your server invite, member count and vouch count.",
  questions: [
     "How many vouches?",
     "How many server members?"
  ]
},

support: {
  label: "Support",
  env: "SUPPORT_TICKET_CATEGORY_ID",
  categories: [
     "chuppys-support",
     "Support tickets",
     "Support ticket",
     "Support",
     "Support-tickets",
     "Help and Support"
  ],
  description:
     "Please explain what you need help with."
},

verification: {
  label: "Verification",
  env: "VERIFICATION_TICKET_CATEGORY_ID",
  categories:
    VERIFICATION_CATEGORY_ALIASES,
  description:
    "A staff member will assist you shortly."
},

unblacklist: {
 label: "Unblacklist",
 env: "UNBLACKLIST_TICKET_CATEGORY_ID",
 categories:
   UNBLACKLIST_CATEGORY_ALIASES,
 description:
   "Please explain your appeal.",
 questions: [
   "Why were you blacklisted?",
   "Why should we remove your blacklist?"
 ]
  }
});

// ============================================================
// SLASH COMMAND
// ============================================================

const managementNames = ["open","claim","unclaim","forceclaim","close","reopen","delete","savelog","recoverlogs"];
const managementCommands = managementNames.map(name=>{const c=new SlashCommandBuilder().setName(name).setDescription("Ticket: "+name); if(name==="close"||name==="recoverlogs") c.addStringOption(o=>o.setName(name==="close"?"reason":"filter").setDescription("Optional reason or ticket number/date")); return c;});
const command = new SlashCommandBuilder()
 .setName("ticketpanel")
 .setDescription(
   "Post or update the Chuppys ticket panel"
 )
 .setDefaultMemberPermissions(P.ManageGuild);

// ============================================================
// RUNTIME STORAGE
// ============================================================

const tickets = new Map();
const ticketQueues = new Map();
const archiveQueues = new Map();
const archiveJobs = new Map();
const categoryJobs = new Map();
const renameJobs = new Map();
const archiveTimers = new Map();
const deletingTickets = new Set();

let initialization = null;
let initialized = false;
let recoveryRunning = false;

let globalCounter = 0;
let counterMessageId = null;

let creationQueue = Promise.resolve();
let archiveWorkerQueue = Promise.resolve();

// ============================================================
// HELPERS
// ============================================================

function sleep(ms) {
  return new Promise(resolve =>
     setTimeout(resolve, ms)
  );
}

function hash(value) {
  return createHash("sha256")
   .update(value)
   .digest("hex");
}

function safe(value, max = 900) {
    return String(value ?? "")
     .replace(/@/g, "＠")
     .replace(/```/g, "'''")
     .slice(0, max);
}

function escapeHtml(value) {
  return String(value ?? "").replace(
     /[&<>"']/g,
     character => ({
       "&": "&amp;",
       "<": "&lt;",
       ">": "&gt;",
       '"': "&quot;",
       "'": "&#39;"
     })[character]
  );
}

function safeFilename(value) {
  return String(value || "attachment")
   .replace(/[^a-zA-Z0-9._-]/g, "_")
   .slice(0, 120) || "attachment";
}

function numberText(number) {
  return String(number).padStart(4, "0");
}

function ticketSlug(value, fallback) {
 return String(value || "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g,"-").replace(/^-+|-+$/g,"") || fallback;
}
function ticketName(type, number, closed = false, vouched = false, state = {}) {
  return (
    `${closed ? "closed-" : ""}` +
    `${type}-${numberText(number)}${state.panel === "staff" ? "-" + ticketSlug(state.item,"customer").slice(0,40) : state.sellerName ? "-" + ticketSlug(state.sellerName,"unassigned").slice(0,30) + "-" + ticketSlug(state.item,"unspecified").slice(0,40) : ""}${vouched ? "-vouched" : ""}`
  ).slice(0, 100);
}

function normalizeCategoryName(value) {
  return String(value || "")
   .toLowerCase()
   .replace(/[^a-z0-9]/g, "");
}

function parseTicketName(name) {
 const match = String(name || "").match(
    /^(closed-)?(purchase|purchasing|cashout|cash-out|proxy|service|giveaway|partnership|application|question|support|verification|unblacklist)-(\d+)(?:-[a-z0-9]+(?:-[a-z0-9]+)*)?$/i
 );

    if (!match) return null;

    let type = match[2].toLowerCase();

    if (type === "purchasing") {
        type = "purchase";
    }

    if (type === "cash-out") {
      type = "cashout";
    }

    const number = Number(match[3]);

    if (
      !TYPES[type] ||
      !Number.isSafeInteger(number) ||
      number < 1
    ){
      return null;
    }

    return {
      type,
      number,
      closed: Boolean(match[1])
    };
}

function whiteEmbed(title, description) {
  return new EmbedBuilder()
   .setTitle(String(title).slice(0, 256))
   .setDescription(
     String(description || " ").slice(0, 4096)
   )
   .setFooter({ text: BRAND });
}

function footerText(message) {
  return (message.embeds || [])
   .map(embed => embed.footer?.text || "")
   .join("\n");
}

function messageUrl(guildId, channelId, messageId) {
  return (
     `https://discord.com/channels/` +
     `${guildId}/${channelId}/${messageId}`
  );
}

function isMissing(error) {
  return [10003, 10008].includes(
     Number(error?.code || error?.rawError?.code)
  );
}

async function textChannel(guild, id, label) {
    const channel =
     guild.channels.cache.get(id) ||
     await guild.channels.fetch(id);

    if (
      !channel?.isTextBased() ||
      !channel.messages?.fetch ||
      !channel.send ||
      channel.guild?.id !== guild.id
    ){
      throw new Error(
         `${label} channel unavailable: ${id}`
      );
    }

    return channel;
}

async function getMember(context) {
 if (!context.guild || !context.user?.id) {
   throw new Error(
      "Could not identify server member."
   );
 }

    const cached =
     context.guild.members.cache.get(
        context.user.id
     );

    if (cached) return cached;

    return context.guild.members.fetch(
       context.user.id
    );
}

// ============================================================
// QUEUES
// ============================================================

function queued(task) {
 const next = creationQueue.then(task);

    creationQueue = next.catch(() => {});

    return next;
}

function queueByKey(map, key, task) {
 const previous =
  map.get(key) || Promise.resolve();

    const next = previous
     .catch(() => {})
     .then(task);

    const settled = next.catch(() => {});

    map.set(key, settled);

    void settled.finally(() => {
      if (map.get(key) === settled) {
        map.delete(key);
      }
    });

    return next;
}

function queuedTicket(id, task) {
  return queueByKey(
     ticketQueues,
     id,
     task
  );
}

function queuedArchive(id, task) {
  return queueByKey(
     archiveQueues,
     id,
     task
  );
}

function archiveWorker(task) {
 const next = archiveWorkerQueue
  .catch(() => {})
  .then(task);

    archiveWorkerQueue =
     next.catch(() => {});

    return next;
}

// ============================================================
// ROLE HELPERS
// ============================================================

function hasRole(member, id) {
  return Boolean(
     member?.roles?.cache?.has(id)
  );
}

function isOwner(member) {
    return Boolean(
       member &&
       (
         member.id === member.guild.ownerId ||
         hasRole(member, IDS.owner)
       )
    );
}

function isAdmin(member) {
  return hasRole(member, IDS.admin);
}

function isMod(member) {
  return hasRole(member, IDS.mod);
}

function isSupport(member) {
  return hasRole(member, IDS.support);
}

function isSeller(member) {
  return member?.id !== REMOVED_SELLER_ID && hasRole(member, IDS.seller);
}

function isVerificationStaff(member) {
  return (
     isOwner(member) ||
     isAdmin(member) ||
     isMod(member) ||
     isSupport(member)
  );
}

function isAppealStaff(member) {
  return (
     isOwner(member) ||
     isAdmin(member) ||
     isMod(member)
  );
}

function isTradingTicket(state) {
  return (
     state.type === "purchase" ||
     state.type === "cashout" || state.type === "proxy"
  );
}

function isVerificationTicket(state) {
  return state.type === "verification";
}

function isAppealTicket(state) {
    return state.type === "unblacklist";
}

function canClaim(member, state) {
 if (member?.id === REMOVED_SELLER_ID && !isVerificationStaff(member)) return false;
 if (state.panel === "staff") return isAppealStaff(member);
 if (isChuppy(state)) return CHUPPY_IDS.includes(member.id);
 if (state.panel) return isVerificationStaff(member) || member.id === state.sellerId || (state.sellerName === "up-for-grabs" && (state.claimedBy ? member.id === state.claimedBy : eligibleGrabSellers(state).includes(member.id)));
 if (isAppealTicket(state)) {
   return isAppealStaff(member);
 }

    if (isVerificationTicket(state)) {
      return isVerificationStaff(member);
    }

    if (isOwner(member)) return true;

    if (isTradingTicket(state)) {
      return (
         isSeller(member) ||
         isSupport(member) ||
         isMod(member) ||
         isAdmin(member)
      );
    }

    return (
       isSupport(member) ||
       isMod(member) ||
       isAdmin(member)
    );
}

function canManage(member, state) {
 if (member?.id === REMOVED_SELLER_ID && !isVerificationStaff(member)) return false;
 if (state.panel === "staff") return isAppealStaff(member);
 if (isChuppy(state)) return CHUPPY_IDS.includes(member.id);
 if (state.panel) return isVerificationStaff(member) || member.id === state.sellerId || (state.sellerName === "up-for-grabs" && (state.claimedBy ? member.id === state.claimedBy : eligibleGrabSellers(state).includes(member.id)));
 if (isAppealTicket(state)) {
   return isAppealStaff(member);
 }

    if (isVerificationTicket(state)) {
      return isVerificationStaff(member);
    }

    if (
      isOwner(member) ||
      isSupport(member)
    ){
      return true;
    }

    if (state.claimedBy === member.id) {
      return true;
    }

    if (
      isTradingTicket(state) &&
      state.claimedBy
    ){
        return false;
    }

    return canClaim(member, state);
}

function canDelete(member, state) {
  return Boolean(member && state.status === "closed" &&
    (isMod(member) || canManage(member, state)));
}

// ============================================================
// BLACKLIST HELPERS
// ============================================================

async function findBlacklistRole(guild) {
 if (BLACKLIST_ROLE_ID) {
   const configured =
     guild.roles.cache.get(
       BLACKLIST_ROLE_ID
     ) ||
     await guild.roles.fetch(
       BLACKLIST_ROLE_ID
     ).catch(() => null);

        if (configured) return configured;
    }

    let role = guild.roles.cache.find(
       item =>
         item.name.toLowerCase() ===
         BLACKLIST_ROLE_NAME.toLowerCase()
    );

    if (role) return role;

    await guild.roles.fetch();

    role = guild.roles.cache.find(
       item =>
         item.name.toLowerCase() ===
         BLACKLIST_ROLE_NAME.toLowerCase()
    );

    return role || null;
}

async function isBlacklisted(member) {
 const role =
  await findBlacklistRole(member.guild);

    return Boolean(
         role &&
         member.roles.cache.has(role.id)
    );
}

// ============================================================
// PRIVATE ERROR HANDLING
// ============================================================

class TicketUserError extends Error {}

async function reportError(
 guild,
 label,
 error,
 state = null
){
 console.error(
    `[CHUPPYS] ${label}:`,
    error
 );

    if (!guild) return;

    try {
      let logs = await textChannel(
         guild,
         IDS.logs,
         "Ticket logs"
      );

         logs = await validateArchiveChannel(
            guild,
            logs
         );

         await logs.send({
          embeds: [
           whiteEmbed(
            "Private Ticket Report",

               `**Action:** ${safe(label, 150)}\n` +

               (
                state
                 ? `**Ticket:** #${numberText(state.number)}\n` +
                   `**Channel:** ${state.channelId}\n`
                 : ""
               )+

               `\n**Details:**\n${safe(error?.message || error, 1500)}`
           )
               .setFooter({
                 text:
              `${BRAND} • ${ARCHIVE_ERROR_MARKER}`
           })
           .setTimestamp()
      ],

       allowedMentions: NONE
     });

    } catch (reportFailure) {
      console.error(
         "[PRIVATE REPORT]",
         reportFailure.message
      );
    }
}

// ============================================================
// RESPONSES
// ============================================================

function messageContext(message) {
  return {
    kind: "prefix",
    message,
    guild: message.guild,
    channel: message.channel,
    user: message.author,
    member: message.member
  };
}

async function reply(context, content) {
 if (context.kind === "prefix") {
   return context.message.reply({
     content,
     allowedMentions: {
       parse: [],
       repliedUser: false
     }
   });
 }

    if (context.deferred) {
      return context.editReply({
        content,
        allowedMentions: NONE
      });
    }

    if (context.replied) {
      return context.followUp({
        content,
        flags: EPHEMERAL,
        allowedMentions: NONE
        });
    }

    return context.reply({
      content,
      flags: EPHEMERAL,
      allowedMentions: NONE
    });
}

async function privateReply(context, content) {
 if (context.kind === "prefix") {
   return context.user.send({
     content,
     allowedMentions: NONE
   }).catch(() => null);
 }

    return reply(
      context,
      content
    ).catch(() => null);
}

async function removeInvocation(context) {
 if (context.kind !== "prefix") {
   return;
 }

    const message = context.message;

    if (
      message.attachments.size ||
      message.stickers?.size
    ){
      return;
    }

    await message.delete()
     .catch(() => {});
}

async function handleFailure(context, error) {
 if (error instanceof TicketUserError) {
   return privateReply(
      context,
      error.message
   );
 }

    const state =
     tickets.get(context.channel?.id)?.state;

    void reportError(
      context.guild,
      "Ticket command",
      error,
      state
 );

  await privateReply(
     context,
     "The requested action could not be completed. Staff logs have been notified where available."
  );
}

// ============================================================
// METADATA
// ============================================================

function normalizeState(data) {
 if (
   !data?.channelId ||
   !data?.ownerId ||
   !TYPES[data.type]
 ){
   return null;
 }

 const number = Number(data.number);

 if (
   !Number.isSafeInteger(number) ||
   number < 1
 ){
   return null;
 }

 return {
  channelId: String(data.channelId),
  ownerId: String(data.ownerId),
  type: data.type,
   panel: data.panel || null,
   sellerId: data.sellerId || null,
   sellerName: data.sellerName || null,
   item: data.item || null,
    bidId: data.bidId || null,
  number,

      status:
       data.status === "closed"
         ? "closed"
         : "open",

      claimedBy:
       data.claimedBy
         ? String(data.claimedBy)
         : null,

      controlMessageId:
       data.controlMessageId || null,
     closeControlMessageId:
      data.closeControlMessageId || null,

     closeReason:
      String(
        data.closeReason ||
        "No further action required."
      ).slice(0, 500),

     transcriptUrl:
       data.transcriptUrl || null,

     archiveRootId:
      data.archiveRootId || null,

     archiveThreadId:
      data.archiveThreadId || null,

     archiveSnapshot:
      data.archiveSnapshot || null,

     createdAt:
      data.createdAt || null,

     closedAt:
      data.closedAt || null,

     deleted:
      Boolean(data.deleted),

      revision:
       Number(data.revision) || 0
    };
}

function encodeStateMetadata(state) {
  return Buffer.from(
    JSON.stringify(state),
    "utf8"
  ).toString("base64url");
}

function decodeStateMetadata(value) {
 try {
   return normalizeState(
      JSON.parse(
        Buffer.from(
          value,
          "base64url"
        ).toString("utf8")
      )
   );
 } catch {
   return null;
    }
}

function metadataUrl(guildId, state) {
 const compact = { ...state };

    const base =
     `https://discord.com/channels/` +
     `${guildId}/${state.channelId}` +
     `?${EMBED_STATE_KEY}=`;

    let url =
      base + encodeStateMetadata(compact);

    if (url.length > 2048) {
      compact.closeReason = "";

        url =
         base + encodeStateMetadata(compact);
    }

    if (url.length > 2048) {
      throw new Error(
         "Ticket metadata exceeds Discord URL limit."
      );
    }

    return url;
}

function readEmbedParameter(embed, key) {
 if (!embed?.url) return null;

    try {
      const url = new URL(embed.url);

        if (url.hostname !== "discord.com") {
          return null;
        }

        return url.searchParams.get(key);

    } catch {
      return null;
    }
}

function parseState(message) {
 const content = message.content || "";

    const prefix = [
      STATE_PREFIX,
      ...LEGACY_PREFIXES
    ].find(value =>
         content.startsWith(value)
    );

    if (prefix) {
      try {
        const state = normalizeState(
           JSON.parse(
             content.slice(prefix.length)
           )
        );

          if (state) return state;

         } catch {
           // Continue checking embedded metadata.
         }
    }

    for (const embed of message.embeds || []) {
     const encoded = readEmbedParameter(
        embed,
        EMBED_STATE_KEY
     );

         if (!encoded) continue;

         const state =
          decodeStateMetadata(encoded);

         if (!state) continue;

         const reason = embed.fields?.find(
            field => field.name === "Close Reason"
         );

         if (reason?.value) {
           state.closeReason = reason.value;
         }

         return state;
    }

    return null;
}

function storagePayload(state, guildId) {
 return {
  content: "",

         embeds: [
          whiteEmbed(
           `Ticket #${numberText(state.number)} • ${TYPES[state.type].label}`,

           `**Status:** ${
                state.deleted
                 ? "Deleted"
                 : state.status
              }\n` +

              `**Ticket:** <#${state.channelId}>\n` +
              `**Creator:** <@${state.ownerId}>\n` +

              `**Claimed By:** ${
                 state.claimedBy
                  ? `<@${state.claimedBy}>`
                  : "Not claimed"
              }`
          )
              .setURL(
                metadataUrl(guildId, state)
              )
              .addFields(
                {
                  name: "Close Reason",
                  value:
                    state.closeReason ||
                    "No further action required."
                },
                {
                  name: "Archive",
                  value:
                    state.transcriptUrl
                     ? `[View Archive](${state.transcriptUrl})`
                     : "Pending"
                },
                {
                  name: "Archive Thread",
                  value:
                    state.archiveThreadId
                     ? `<#${state.archiveThreadId}>`
                     : "Not created"
                },
                {
                  name: "Control Messages",
                  value:
                    `Opening: ${state.controlMessageId || "None"}\n` +
                    `Closed: ${state.closeControlMessageId || "None"}`
                }
              )
              .setFooter({
                text:
                  `${BRAND} • Private Ticket Storage`
              })
     ],

      allowedMentions: NONE
    };
}
// ============================================================
// MESSAGE SCANNING
// ============================================================

async function scan(
 channel,
 callback,
 pages = Infinity
){
 let before;

    for (let page = 0; page < pages; page++) {
     const batch =
       await channel.messages.fetch({
         limit: 100,
         cache: false,
         ...(before ? { before } : {})
       });

        if (!batch.size) return;

        const messages = [...batch.values()]
         .sort((a, b) =>
            BigInt(a.id) > BigInt(b.id)
             ? -1
             :1
         );

        for (const message of messages) {
         const result =
           await callback(message);

            if (result === false) {
              return;
            }
        }

        if (batch.size < 100) return;

        const next =
         messages[messages.length - 1].id;

        if (next === before) return;

        before = next;
    }
}

async function allMessages(channel) {
 const messages = [];

    await scan(
     channel,
         message => {
           messages.push(message);
         }
    );

    return messages.sort((a, b) =>
       BigInt(a.id) < BigInt(b.id)
        ? -1
        :1
    );
}

// ============================================================
// PRIVATE DATA STORAGE VALIDATION
// ============================================================

async function validateDataChannel(guild) {
 const channel = await guild.channels.fetch(
    IDS.data,
    { force: true }
 );

    if (
      !channel ||
      channel.type !== ChannelType.GuildText
    ){
      throw new Error(
         "Ticket data channel unavailable."
      );
    }

    if (
      !channel.permissionOverwrites.cache
         .get(guild.roles.everyone.id)
         ?.deny.has(P.ViewChannel)
    ){
      throw new Error(
         "Ticket data channel must be private."
      );
    }

    const allowedRoles = new Set([
      IDS.owner,
      IDS.admin
    ]);

    const allowedMembers = new Set([
      guild.ownerId,
      guild.client.user.id
    ]);

    for (
     const overwrite of
     channel.permissionOverwrites.cache.values()
    ){
     if (!overwrite.allow.has(P.ViewChannel)) {
       continue;
     }

        if (
          overwrite.type === OverwriteType.Role &&
          !allowedRoles.has(overwrite.id) &&
          guild.roles.cache.get(overwrite.id)?.tags?.botId !== guild.client.user.id
        ){
          throw new Error(
             "Unexpected role in private ticket storage."
          );
        }

        if (
          overwrite.type === OverwriteType.Member &&
          !allowedMembers.has(overwrite.id)
        ){
          throw new Error(
             "Unexpected member in private ticket storage."
          );
        }
    }

    return channel;
}

// ============================================================
// SAVE STATE
// ============================================================

async function saveState(channel, entry) {
 const storage =
  await validateDataChannel(channel.guild);

    const payload = storagePayload(
       entry.state,
       channel.guild.id
    );

    let message = null;

    if (entry.storageMessageId) {
      try {
        const existing = await storage.messages.fetch({message: entry.storageMessageId, force: true});
        if (existing.author.id !== channel.client.user.id) throw new Error("Invalid ticket storage author");
        message = await editArchiveRoot(existing, payload);

        } catch (error) {
          if (!isMissing(error)) {
            throw error;
          }
        }
    }

    if (!message) {
      message =
        await storage.send(payload);

        entry.storageMessageId =
         message.id;
    }

    tickets.set(
       channel.id,
       entry
    );

    return message;
}

// ============================================================
// COUNTER
// ============================================================

function parseCounter(message) {
 const content = message.content || "";

    if (content.startsWith(COUNTER_PREFIX)) {
      const number = Number(
         content.slice(COUNTER_PREFIX.length)
      );

        if (
          Number.isSafeInteger(number) &&
          number >= 0
        ){
          return number;
        }
    }

    for (const embed of message.embeds || []) {
     const encoded = readEmbedParameter(
        embed,
        EMBED_COUNTER_KEY
     );

        if (encoded !== null) {
          const number = Number(encoded);

            if (
              Number.isSafeInteger(number) &&
              number >= 0
            ){
              return number;
            }
        }

        if (
          embed.title ===
          "Chuppys Global Ticket Counter"
        ){
          const match = String(
             embed.description || ""
          ).match(
             /Total Tickets Created:\*\*\s*`?(\d+)`?/i
          );

             if (match) {
               return Number(match[1]);
             }
        }
    }

    return null;
}

function counterPayload(number, guildId) {
 return {
  content: "",

        embeds: [
         whiteEmbed(
          "Chuppys Global Ticket Counter",

               `**Total Tickets Created:** \`${number}\`\n\n` +
               `**Next Ticket Number:** \`${numberText(number + 1)}\``
             ).setURL(
               `https://discord.com/channels/${guildId}/${IDS.data}` +
               `?${EMBED_COUNTER_KEY}=${number}`
             )
        ],

      allowedMentions: NONE
    };
}

// ============================================================
// INITIALIZATION
// ============================================================

async function init(guild) {
 if (initialized) return;

    if (initialization) {
      return initialization;
    }

    initialization = (async () => {
      const data =
 await validateDataChannel(guild);

let highest = 0;
let counterMessage = null;

await scan(data, message => {
 if (
   message.author.id !==
   guild.client.user.id
 ){
   return;
 }

 const state = parseState(message);

 if (state) {
   highest = Math.max(
      highest,
      state.number
   );

     if (!tickets.has(state.channelId)) {
       tickets.set(state.channelId, {
         state,
         storageMessageId: message.id
       });
     }
 }

 const counter =
  parseCounter(message);

 if (counter !== null) {
   highest = Math.max(
      highest,
      counter
   );

     if (!counterMessage) {
       counterMessage = message;
     }
 }

 if (
   message.content.startsWith(
      OLD_COUNTER_PREFIX
   )
 ){
   try {
      const old = JSON.parse(
         message.content.slice(
           OLD_COUNTER_PREFIX.length
         )
      );
          const total = Object.values(old)
           .map(Number)
           .filter(Number.isSafeInteger)
           .reduce(
              (sum, value) => sum + value,
              0
           );

          highest = Math.max(
             highest,
             total
          );

      } catch {
        // Ignore malformed legacy counter.
      }
  }
});

if (!counterMessage) {
  const logs = await textChannel(
     guild,
     IDS.logs,
     "Ticket logs"
  );

 await scan(logs, message => {
  if (
    message.author.id !==
    guild.client.user.id
  ){
    return;
  }

      const state = parseState(message);

      if (state) {
        highest = Math.max(
           highest,
           state.number
        );

          if (!tickets.has(state.channelId)) {
            tickets.set(state.channelId, {
              state,
              storageMessageId: null
            });
          }
      }

      for (const embed of message.embeds) {
       const match = String(
         `${embed.title || ""}\n${embed.description || ""}`
          ).match(
             /(?:Ticket\s*#|Number:\*\*\s*#?)0*(\d+)/i
          );

          if (match) {
            highest = Math.max(
               highest,
               Number(match[1])
            );
          }
      }
    });
}

await guild.channels.fetch();
await guild.roles.fetch();

for (
 const channel of
 guild.channels.cache.values()
){
 const parsed =
   parseTicketName(channel.name);

    if (parsed) {
      highest = Math.max(
         highest,
         parsed.number
      );
    }
}

globalCounter = highest;

if (counterMessage) {
  counterMessageId =
    counterMessage.id;

    await counterMessage.edit(
       counterPayload(
         highest,
         guild.id
       )
    );

} else {
  const message = await data.send(
     counterPayload(
       highest,
       guild.id
     )
  );

    counterMessageId =
            message.id;
        }

        initialized = true;

        console.log(
           `[TICKETS] Loaded ${tickets.size} records.`
        );

      console.log(
         `[TICKETS] Global counter: ${globalCounter}`
      );
    })();

    try {
      await initialization;

    } finally {
      initialization = null;
    }
}

async function nextNumber(guild) {
 await init(guild);

    const data =
     await validateDataChannel(guild);

    let message = null;

    if (counterMessageId) {
      try {
        message = await data.messages.fetch(
           counterMessageId
        );

        } catch (error) {
          if (!isMissing(error)) {
            throw error;
          }
        }
    }

    if (!message) {
      message = await data.send(
         counterPayload(
           globalCounter,
           guild.id
         )
      );

        counterMessageId = message.id;
    }
    const stored = parseCounter(message);

    if (stored !== null) {
      globalCounter = Math.max(
         globalCounter,
         stored
      );
    }

    const next = globalCounter + 1;

    await message.edit(
       counterPayload(next, guild.id)
    );

    globalCounter = next;

    return next;
}

// ============================================================
// LEGACY TICKET RECOVERY
// ============================================================

function fromTopic(channel) {
 if (!channel.topic) return null;

    try {
      const raw = channel.topic.startsWith(
        "chuppys-ticket:"
      )
        ? channel.topic.slice(
            "chuppys-ticket:".length
          )
        : channel.topic;

     return normalizeState({
       ...JSON.parse(raw),
       channelId: channel.id
     });

    } catch {
      return null;
    }
}

function validWelcome(message, parsed, botId) {
 if (message.author.id !== botId) {
   return false;
 }

    return message.embeds.some(embed => {
     const title = String(
       embed.title || ""
        ).toLowerCase();

        const match =
         title.match(/#\s*0*(\d+)/);

        if (
          !match ||
          Number(match[1]) !== parsed.number
        ){
          return false;
        }

      return (
         title.includes(
           TYPES[parsed.type].label.toLowerCase()
         ) ||
         (
           parsed.type === "cashout" &&
           title.includes("cashout")
         )
      );
    });
}

function extractOwner(message) {
 for (const embed of message.embeds) {
  const match = String(
     embed.description || ""
  ).match(
     /(?:welcome|opened by|created by|creator)\s*:?\s*<@!?(\d{17,20})>/i
  );

        if (match) return match[1];
    }

    return String(message.content || "")
     .match(/<@!?(\d{17,20})>/)?.[1] || null;
}

async function recoverTicket(channel) {
 const parsed =
  parseTicketName(channel.name);

    if (!parsed) return null;

    const messages =
     await allMessages(channel);

    const opening = messages.find(
     message => validWelcome(
       message,
       parsed,
       channel.client.user.id
     )
);

if (!opening) return null;

const ownerId =
 extractOwner(opening);

if (!ownerId) return null;

let claimedBy = null;
let closeControlMessageId = null;
let closeReason =
  "No further action required.";

let status =
  parsed.closed ? "closed" : "open";

for (const message of messages) {
 if (
   message.author.id !==
   channel.client.user.id
 ){
   continue;
 }

     for (const embed of message.embeds) {
      if (embed.title === "Ticket Claimed") {
        const match = String(
           embed.description || ""
        ).match(
           /Claimed by <@!?(\d{17,20})>/i
        );

          if (match) {
            claimedBy = match[1];
          }
      }

      if (embed.title === "Ticket Closed") {
        status = "closed";

          closeControlMessageId =
           message.id;

          const match = String(
             embed.description || ""
          ).match(
             /\*\*Reason:\*\*\s*([^\n]+)/i
          );

          if (match) {
            closeReason = match[1];
          }
      }
            if (embed.title === "Ticket Reopened") {
              status = "open";
              closeControlMessageId = null;
            }
        }
    }

    const state = normalizeState({
      channelId: channel.id,
      ownerId,
      type: parsed.type,
      number: parsed.number,
      status,
      claimedBy,
      controlMessageId: opening.id,
      closeControlMessageId,
      closeReason,
      createdAt:
        opening.createdAt.toISOString()
    });

    const entry = {
      state,
      storageMessageId: null
    };

    await saveState(channel, entry);

    return entry;
}

async function loadState(channel) {
 if (
   channel?.type !== ChannelType.GuildText
 ){
   return null;
 }

    await init(channel.guild);

    const existing =
     tickets.get(channel.id);

    if (existing) {
      return existing.state.deleted
        ? null
        : existing;
    }

    const legacy = fromTopic(channel);

    if (legacy) {
      const entry = {
          state: legacy,
          storageMessageId: null
        };

        await saveState(channel, entry);

        return entry;
    }

    return recoverTicket(channel);
}

// ============================================================
// DUPLICATE TICKET PREVENTION
// ============================================================

async function existingTicket(
 guild,
 userId,
 type, routing = null
){
 await init(guild);

    for (const entry of tickets.values()) {
     const state = entry.state;

        if (
          state.deleted ||
          state.ownerId !== userId ||
          state.type !== type ||
          (routing && (state.panel !== routing.panel || state.sellerId !== routing.sellerId || (routing.bidId && state.bidId !== routing.bidId))) ||
          state.status !== "open"
        ){
          continue;
        }

        const channel =
         guild.channels.cache.get(
           state.channelId
         ) ||
         await guild.channels.fetch(
           state.channelId
         ).catch(() => null);

        if (channel) return channel;
    }

    if (routing) return null;
    for (
     const channel of
     guild.channels.cache.values()
    ){
     if (
       channel.type !== ChannelType.GuildText ||
       tickets.has(channel.id)
     ){
            continue;
        }

        const parsed =
         parseTicketName(channel.name);

        if (
          !parsed ||
          parsed.type !== type
        ){
          continue;
        }

        const entry =
         await recoverTicket(channel);

        if (
          entry?.state.ownerId === userId &&
          entry.state.status === "open"
        ){
          return channel;
        }
    }

    return null;
}

// ============================================================
// PERMISSIONS
// ============================================================

const FULL = [
   P.ViewChannel,
   P.SendMessages,
   P.ReadMessageHistory,
   P.AttachFiles,
   P.EmbedLinks
];

const READ_ONLY = [
   P.ViewChannel,
   P.ReadMessageHistory
];

const WRITE_PERMISSIONS = [
   P.SendMessages,
   P.AttachFiles,
   P.SendMessagesInThreads,
   P.CreatePublicThreads,
   P.CreatePrivateThreads
];

const BOT_PERMISSIONS = [
 ...FULL,
     P.ManageChannels,
     P.ManageMessages,
     P.ManageRoles
];

// A departed member cannot be required to have a ticket overwrite.
// Only Discord's explicit Unknown Member response proves absence.
async function ticketMemberExists(guild, id) {
  if (!id) return false;
  try {
    await guild.members.fetch({ user: id, force: true });
    return true;
  } catch (error) {
    if (Number(error?.code ?? error?.rawError?.code) === 10007) {
      return false;
    }
    throw error;
  }
}

async function permissions(guild, state) {
 const closed =
  state.status === "closed";

     const claimedTrading =
      isTradingTicket(state) &&
      Boolean(state.claimedBy);

     const result = new Map();

     function add(entry) {
       result.set(entry.id, entry);
     }

     function allowRole(id) {
      if (!guild.roles.cache.has(id)) {
        return;
      }

         add({
           id,
           type: OverwriteType.Role,
           allow: FULL,
           deny: []
         });
     }

     function allowMember(id, readOnly = false) {
      if (!id) return;

         add({
           id,
           type: OverwriteType.Member,
           allow: readOnly ? READ_ONLY : (id === SELLER_IDS.Jay && state.type === "purchase" && (state.sellerId === id || (state.sellerName === "up-for-grabs" && !state.claimedBy && !closed))) ? [...FULL, P.UseApplicationCommands] : FULL,
           deny: readOnly
             ? WRITE_PERMISSIONS
             : []
         });
     }

     add({
      id: guild.roles.everyone.id,
      type: OverwriteType.Role,
      allow: [],
      deny: [
        P.ViewChannel,
        ...WRITE_PERMISSIONS
  ]
});

if (state.panel) {
  if (!isChuppy(state)) for (const id of (state.panel === "staff" ? STAFF_TICKET_ROLES : VERIFICATION_STAFF_ROLES)) allowRole(id);
  for (const id of routedSellerIds(state)) if (await ticketMemberExists(guild,id)) allowMember(id);
  if (state.sellerName === "up-for-grabs" && !state.claimedBy && state.status !== "closed") {
    for (const id of eligibleGrabSellers(state)) if (await ticketMemberExists(guild,id)) allowMember(id);
  }
} else if (isVerificationTicket(state)) {
  for (
    const id of
    VERIFICATION_STAFF_ROLES
  ){
    allowRole(id);
  }

} else if (isAppealTicket(state)) {
  for (
    const id of
    UNBLACKLIST_STAFF_ROLES
  ){
    allowRole(id);
  }

} else {
  allowRole(IDS.owner);
  allowRole(IDS.support);

    if (!claimedTrading) {
      allowRole(IDS.admin);
      allowRole(IDS.mod);
    }

    if (
      isTradingTicket(state) &&
      !state.claimedBy
    ){
      allowRole(IDS.seller);
    }

    if (
      claimedTrading &&
      guild.roles.cache.has(IDS.seller)
    ){
      add({
         id: IDS.seller,
         type: OverwriteType.Role,
         allow: [],
         deny: [
           P.ViewChannel,
           P.SendMessages,
           P.ReadMessageHistory,
           P.AttachFiles
         ]
      });
    }
}

if (state.claimedBy && (!isChuppy(state) || CHUPPY_IDS.includes(state.claimedBy)) && await ticketMemberExists(guild, state.claimedBy)) {
  allowMember(state.claimedBy);
}
if (await ticketMemberExists(guild, state.ownerId)) {
  allowMember(state.ownerId, closed);
}
    allowMember(guild.ownerId);

    add({
      id: guild.client.user.id,
      type: OverwriteType.Member,
      allow: BOT_PERMISSIONS,
      deny: []
    });

    return [...result.values()];
}

async function checkPrivacy(channel, state) {
 const fresh =
  await channel.guild.channels.fetch(
     channel.id,
     { force: true }
  );

    const overwrites =
     fresh?.permissionOverwrites?.cache;

    if (!overwrites) {
      throw new Error(
         "Could not verify ticket privacy."
      );
    }

    if (
      !overwrites.get(
         channel.guild.roles.everyone.id
      )?.deny.has(P.ViewChannel)
    ){
      throw new Error(
         "Ticket is not private."
      );
    }

    if (
      !overwrites.get(
         state.ownerId
      )?.allow.has(P.ViewChannel) &&
      await ticketMemberExists(channel.guild, state.ownerId)
    ){
      throw new Error(
         "Ticket creator cannot view ticket."
      );
    }

    if (
      state.claimedBy &&
      (!isChuppy(state) || CHUPPY_IDS.includes(state.claimedBy)) &&
      !overwrites.get(
         state.claimedBy
      )?.allow.has(P.ViewChannel) &&
      await ticketMemberExists(channel.guild, state.claimedBy)
){
  throw new Error(
     "Ticket claimer cannot view ticket."
  );
}

let allowedRoles;

if (state.panel) {
  allowedRoles = new Set(isChuppy(state) ? [] : state.panel === "staff" ? STAFF_TICKET_ROLES : VERIFICATION_STAFF_ROLES);
} else if (isVerificationTicket(state)) {
  allowedRoles =
    new Set(VERIFICATION_STAFF_ROLES);

} else if (isAppealTicket(state)) {
  allowedRoles =
   new Set(UNBLACKLIST_STAFF_ROLES);

} else if (
  isTradingTicket(state) &&
  state.claimedBy
){
  allowedRoles = new Set([
    IDS.owner,
    IDS.support
  ]);

} else {
  allowedRoles = new Set([
   IDS.owner,
   IDS.admin,
   IDS.mod,
   IDS.support,

      ...(
        isTradingTicket(state)
           ? [IDS.seller]
           : []
      )
    ]);
}

const allowedMembers = new Set([
  state.ownerId,
  ...routedSellerIds(state),
  ...(state.sellerName === "up-for-grabs" && !state.claimedBy && state.status !== "closed" ? eligibleGrabSellers(state) : []),
  state.claimedBy,
  channel.guild.ownerId,
  channel.client.user.id
].filter(Boolean));

for (const overwrite of overwrites.values()) {
 if (
   !overwrite.allow.has(P.ViewChannel)
 ){
   continue;
 }
        if (
          overwrite.type === OverwriteType.Role &&
          !allowedRoles.has(overwrite.id)
        ){
          throw new Error(
             "Unexpected role has ticket access."
          );
        }

        if (
          overwrite.type === OverwriteType.Member &&
          !allowedMembers.has(overwrite.id)
        ){
          throw new Error(
             "Unexpected member has ticket access."
          );
        }
    }
}

async function applyPermissions(channel, state) {
 await channel.permissionOverwrites.set(
    await permissions(
       channel.guild,
       state
    ),
    "Chuppys ticket permissions"
 );

    await checkPrivacy(channel, state);
}

// ============================================================
// CATEGORY LOOKUP
// ============================================================

async function category(guild, type) {
 const config = TYPES[type];

    if (!config) {
      throw new Error(
         "Invalid ticket category."
      );
    }

    const key = `${guild.id}:${type}`;

    if (categoryJobs.has(key)) {
      return categoryJobs.get(key);
    }

    const job = (async () => {
     await guild.channels.fetch();
const configuredId =
 process.env[config.env];

if (configuredId) {
  const configured =
    await guild.channels.fetch(
       configuredId
    );

    if (
      configured?.type !==
      ChannelType.GuildCategory
    ){
      throw new Error(
         `Invalid category: ${config.env}`
      );
    }

    return configured;
}

const categories = [
   ...guild.channels.cache.values()
].filter(
   channel =>
     channel.type ===
     ChannelType.GuildCategory
);

for (const alias of config.categories) {
 const found = categories.find(
    channel =>
     normalizeCategoryName(channel.name) ===
     normalizeCategoryName(alias)
 );

    if (found) return found;
}

if (type === "support") {
  const found = categories.find(
     channel =>
      channel.name.toLowerCase()
       .includes("support")
  );

    if (found) return found;
}

if (
  type !== "verification" &&
  type !== "unblacklist"
){
  throw new Error(
          `Missing ${config.label} category.`
     );
 }

 const roles =
  type === "verification"
   ? VERIFICATION_STAFF_ROLES
   : UNBLACKLIST_STAFF_ROLES;

 const overwrites = [
    {
      id: guild.roles.everyone.id,
      type: OverwriteType.Role,
      deny: [P.ViewChannel]
    },
    {
      id: guild.client.user.id,
      type: OverwriteType.Member,
      allow: BOT_PERMISSIONS
    }
 ];

 for (const id of roles) {
  if (!guild.roles.cache.has(id)) {
    continue;
  }

     overwrites.push({
       id,
       type: OverwriteType.Role,
       allow: FULL
     });
 }

 return guild.channels.create({
  name:
    type === "verification"
     ? VERIFICATION_CATEGORY_NAME
     : UNBLACKLIST_CATEGORY_NAME,

     type: ChannelType.GuildCategory,

     permissionOverwrites: overwrites,

    reason:
      `Chuppys private ${type} category`
  });
})();

categoryJobs.set(key, job);

try {
  return await job;
    } finally {
      categoryJobs.delete(key);
    }
}

// ============================================================
// BUTTONS
// ============================================================

function ticketButton(
  action,
  label,
  style,
  disabled = false
){
  return new ButtonBuilder()
    .setCustomId(BUTTONS[action])
    .setLabel(label)
    .setStyle(style)
    .setDisabled(disabled);
}

function controls(state) {
 if (state.status === "closed") {
   return [];
 }

    return [
     new ActionRowBuilder().addComponents(
       ticketButton(
          "claim",
          state.claimedBy
           ? "Claimed"
           : "Claim",
          ButtonStyle.Secondary,
          Boolean(state.claimedBy)
       ),

             ticketButton(
               "close",
               "Close",
               ButtonStyle.Secondary
             )
         )
    ];
}

function closedControls() {
 return [
  new ActionRowBuilder().addComponents(
    ticketButton(
      "reopen",
      "Reopen",
                  ButtonStyle.Secondary
             ),

             ticketButton(
               "delete",
               "Delete",
               ButtonStyle.Secondary
             )
         )
    ];
}

// When editing a message, Discord retains old attachments unless explicitly
// told which IDs to keep. Keep only the attachment used by the embed, or
// replace all old branding attachments with one new footer.
function isTicketFooterAttachment(file) {
  return /^(?:chuppys-ticket-footer|chuppys-footer|chuppys-vouch-brand|portfolio-footer)(?:[-_ ]\d+)?\.png$/i.test(file.name || "");
}
function refreshedControlPayload(message, components) {
  const payload = { components };
  if (!message.embeds.length) return payload;
  const embeds = message.embeds.map(old => {
    const embed = EmbedBuilder.from(old);
    delete embed.data.color;
    delete embed.data.thumbnail;
    if (isTicketFooterAttachment({name: (old.image?.url || "").split("/").pop().split("?")[0]})) delete embed.data.image;
    const title = (old.title || "").replace(/^<a?:chuppyhi:\d+>\s*/i, "");
    if (title && title !== old.title) embed.setTitle(title);
    return embed;
  });
  const files = [...message.attachments.values()];
  const otherFiles = files.filter(file => !isTicketFooterAttachment(file));
  // Re-upload ONE footer and use attachment:// to bind it to the embed.
  // Explicitly remove old footer attachments, preserving unrelated files.
  // Reusing a resolved CDN image URL can display the file separately.
  return customerTicketPayload({ ...payload, embeds, attachments: otherFiles.map(file => ({id:file.id})) });
}
async function updateControls(channel, state) {
 if (!state.controlMessageId) return;
 try {
   const message = await channel.messages.fetch(state.controlMessageId);
   if (message.author.id !== channel.client.user.id) return;
   await message.edit(refreshedControlPayload(message, controls(state)));
 } catch(error) {
   console.warn("[CONTROLS]", error.message);
 }
}

async function clearClosedControls(channel, state) {
 if (!state.closeControlMessageId) {
   return;
 }

    await channel.messages.edit(
      state.closeControlMessageId,
      { components: [] }
    ).catch(() => {});
}

async function ensureClosedControls(
 channel,
 entry,
 actorId = null
){
 const state = entry.state;

    let message = null;

    if (state.closeControlMessageId) {
      message = await channel.messages.fetch(
        state.closeControlMessageId
      ).catch(() => null);
    }
if (!message && !actorId) {
  await scan(channel, item => {
    if (
      item.author.id === channel.client.user.id &&
      item.embeds.some(
         embed =>
           embed.title === "Ticket Closed"
      ) &&
      item.createdTimestamp >=
         (
           state.closedAt
            ? Date.parse(state.closedAt)
            :0
         )
    ){
      message = item;
      return false;
    }
  });
}

if (!message) {
  message = await channel.send(customerTicketPayload({
    embeds: [
     whiteEmbed(
      "Ticket Closed",

           (
            actorId
             ? `Closed by <@${actorId}>.\n\n`
             : ""
           )+

           `**Reason:** ${safe(state.closeReason, 500)}\n\n` +

           "Thank you for choosing Chuppys!"
       )
  ],

   components: closedControls(),
   allowedMentions: NONE
 }));

} else {
  if (message.author.id === channel.client.user.id) await message.edit(refreshedControlPayload(message, closedControls()));
}

if (
  state.closeControlMessageId !==
  message.id
){
  state.closeControlMessageId =
         message.id;

        await saveState(channel, entry);
    }

    return message;
}

// ============================================================
// NONBLOCKING CHANNEL RENAME
// ============================================================

function scheduleRename(channel) {
 if (renameJobs.has(channel.id)) {
   return;
 }

    const job = (async () => {
     for (let attempt = 0; attempt < 4; attempt++) {
      if (deletingTickets.has(channel.id)) {
        return;
      }

         const entry =
          tickets.get(channel.id);

         if (!entry || entry.state.deleted) {
           return;
         }

         const state = entry.state;

         let vouched = false;
         if (isTradingTicket(state)) {
           try { const status = require('./vouch-ledger').ticketStatus(channel.guild.id, channel.id); vouched = (status.records.length || status.bills.length) ? status.fullyVouched : channel.name.endsWith('-vouched'); }
           catch (error) { console.error('[VOUCH STATUS]', error.message); vouched = channel.name.endsWith('-vouched'); }
         }
         const expected = ticketName(
            state.type,
            state.number,
            state.status === "closed", vouched, state
         );

         if (channel.name === expected) {
           return;
         }

         try {
           await channel.setName(
              expected,
              "Chuppys ticket status"
           );

         } catch (error) {
           if (isMissing(error)) return;

          console.warn(
           "[RENAME]",
           error.message
            );

            await sleep(3000);
        }
      }
    })();

    renameJobs.set(channel.id, job);

    void job.finally(() => {
      renameJobs.delete(channel.id);
    }).catch(() => {});
}

// ============================================================
// TICKET PANEL
// ============================================================

function panelPayload() {
 const menu =
  new StringSelectMenuBuilder()
   .setCustomId(SELECT_ID)
   .setPlaceholder(
      "Select a ticket category"
   )
   .addOptions(
      Object.entries(TYPES)
       .filter(
         ([type]) =>
           type !== "verification" &&
           type !== "unblacklist"
       )
       .map(
         ([value, config]) => ({
           label: config.label,
           value,
           description:
             `Open a ${config.label} ticket`
         })
       )
   );

    return customerTicketPayload({
     embeds: [
       new EmbedBuilder()
              .setDescription(
           "Welcome to .gg/chuppys tickets\n\n" +
           "Select the category that best suits what you would like to do today\n\n" +
           ".gg/chuppys tickets"
         )

     ],

     components: [
        new ActionRowBuilder()
         .addComponents(menu)
     ],

      allowedMentions: NONE
    });
}

// ============================================================
// TICKET FORMS
// ============================================================

function ticketForm(type) {
 const config = TYPES[type];

    if (!config?.questions?.length) {
      throw new Error(
         "Ticket form unavailable."
      );
    }

    const modal = new ModalBuilder()
     .setCustomId(FORM_PREFIX + type)
     .setTitle(`${config.label} Ticket`);

    config.questions.forEach(
     (question, index) => {
       const appeal =
        type === "unblacklist";

          const input =
           new TextInputBuilder()
            .setCustomId(
               `answer_${index}`
            )
            .setLabel(
               question.slice(0, 45)
            )
            .setStyle(
               appeal
                 ? TextInputStyle.Paragraph
                 : TextInputStyle.Short
            )
            .setRequired(true)
            .setMaxLength(
               appeal ? 1000 : 250
            );
             if (
               type === "partnership" &&
               index === 0
             ){
               input.setPlaceholder(
                  "Enter amount; upload proof in ticket"
               );
             }

             modal.addComponents(
                new ActionRowBuilder()
                 .addComponents(input)
             );
         }
    );

    return modal;
}

function closeModal(channelId) {
  return new ModalBuilder()
   .setCustomId(
      CLOSE_PREFIX + channelId
   )
   .setTitle("Close Ticket")
   .addComponents(
      new ActionRowBuilder()
       .addComponents(
         new TextInputBuilder()
          .setCustomId("close_reason")
          .setLabel("Reason (optional)")
          .setStyle(
            TextInputStyle.Paragraph
          )
          .setRequired(false)
          .setMaxLength(500)
       )
   );
}

function verificationWelcomeDescription(userId) {
  return `Welcome <@${userId}>!\n\nPlease explain what went wrong with verification and wait for staff to assist you.`;
}

// ============================================================
// CREATE TICKET
// ============================================================

async function createTicket(
 interaction,
 type,
 answers = [], routing = null
){

 return queued(async () => {
   const guild = interaction.guild;
   const config = TYPES[type];

    if (!guild || !config) {
      throw new TicketUserError(
         "Invalid ticket category."
      );
    }

    const member =
     await guild.members.fetch({
       user: interaction.user.id,
       force: true
     });

    const blacklisted =
     await isBlacklisted(member);

    if (
      type === "unblacklist" &&
      !blacklisted
    ){
      throw new TicketUserError(
         "Only blacklisted members can open an appeal."
      );
    }

    if (
      type !== "unblacklist" &&
      blacklisted
    ){
      throw new TicketUserError(
         "Please use the blacklist appeal panel."
      );
    }

    if (
      type === "verification" &&
      member.roles.cache.has(
         VERIFIED_ROLE_ID
      )
    ){
    throw new TicketUserError(
       "You are already verified."
    );
}

await init(guild);

const existing =
 await existingTicket(
    guild,
    interaction.user.id,
    type, routing
 );

if (existing) {
  return {
    channel: existing,
    existing: true
  };
}

const parent =
 await (routing?.panel === "staff" ? staffTicketCategory(guild,type) : routing ? routedCategory(guild,routing.sellerName) : category(guild, type));

if (parent.children.cache.size >= 50) {
  throw new TicketUserError(
     "This ticket category is currently full."
  );
}

const number =
 await nextNumber(guild);

const state = {
 channelId: null,
 ownerId: interaction.user.id,
 panel: routing?.panel || null,
 sellerId: routing?.sellerId || null,
 sellerName: routing?.sellerName || null,
 item: routing?.item || null,
 bidId: routing?.bidId || null,
 type,
 number,
 status: "open",
 claimedBy: null,
 controlMessageId: null,
 closeControlMessageId: null,

    closeReason:
     "No further action required.",

    transcriptUrl: null,
    archiveRootId: null,
    archiveThreadId: null,
    archiveSnapshot: null,

    createdAt:
     new Date().toISOString(),
  closedAt: null,
  deleted: false,
  revision: 0
};

const channel =
 await guild.channels.create({
  name: ticketName(type, number, false, false, state),
  type: ChannelType.GuildText,
  parent: parent.id,
  topic: null,

     permissionOverwrites:
      await permissions(guild, state),

      reason:
        `${config.label} ticket opened by ${interaction.user.id}`
    });

state.channelId = channel.id;

const entry = {
  state,
  storageMessageId: null
};

try {
  await checkPrivacy(channel, state);

    await saveState(channel, entry);

} catch (error) {
  await channel.delete(
    "Ticket initialization failed"
  ).catch(() => {});

    throw error;
}

const details = routing ? routing.details :
 config.questions?.length &&
 answers.length

     ? config.questions.map(
        (question, index) =>
          `**${question}**\n` +

          safe(
            answers[index],
            type === "unblacklist"
             ? 1000
             : 250
          )
      ).join("\n\n")
     : config.description;

let pingRoles = [];
let description = "";

if (type === "verification") {
  pingRoles =
    VERIFICATION_STAFF_ROLES;

    description =
     verificationWelcomeDescription(
        interaction.user.id
     );

} else if (type === "unblacklist") {
  pingRoles =
   UNBLACKLIST_STAFF_ROLES;

    description =
     `Welcome <@${interaction.user.id}>!\n\n` +

     `${details}\n\n` +

     "Please provide relevant proof and wait for staff.";

} else {
  pingRoles =
   isTradingTicket(state)

         ?[
               IDS.owner,
               IDS.seller,
               IDS.support
          ]

         :[
               IDS.owner,
               IDS.support
          ];

    description =
     `Welcome <@${interaction.user.id}>!\n\n` +

     details +

     (
      type === "partnership"
       ? "\n\n**Please show proof of your vouches!**"
       : ""
     )+

     "\n\nOur team will assist you shortly.";
}
 if (routing) pingRoles = state.panel === "staff" ? STAFF_TICKET_ROLES : isChuppy(state) ? [] : [IDS.support];
 pingRoles = [
    ...new Set(pingRoles)
 ].filter(
    id => guild.roles.cache.has(id)
 );

 const welcome = await channel.send(customerTicketPayload({
  content: [
   `<@${interaction.user.id}>`,
   ...routedSellerIds(state).map(id => `<@${id}>`),
    ...pingRoles.map(
      id => `<@&${id}>`
    )
  ].join(" "),

  embeds: [
     whiteEmbed(
       `${config.label} Ticket #${numberText(number)}`,
       description
     )
  ],

  components: controls(state),

   allowedMentions: {
     parse: [],
     users: [...new Set([interaction.user.id,...routedSellerIds(state)].filter(Boolean))],
     roles: pingRoles
   }
 }));

 state.controlMessageId =
  welcome.id;

 await saveState(channel, entry)
  .catch(error => {
    void reportError(
       guild,
       "Save opening controls",
       error,
       state
    );
  });

 console.log(
    `[TICKETS] Opened #${number} (${type})`
 );

  return {
    channel,
    existing: false
  };
});
}

async function openVerificationTicket(interaction) {
 if (
   !interaction?.guild ||
   !interaction?.user ||
   !interaction.inGuild()
 ){
   throw new TicketUserError(
      "Verification requires a server."
   );
 }

    return createTicket(
       interaction,
       "verification",
       []
    );
}

// ============================================================
// PRIVATE LOG CHANNEL VALIDATION
// ============================================================

async function validateArchiveChannel(
 guild,
 channel
){
 if (
   channel.id !== IDS.logs ||
   channel.guild?.id !== guild.id ||
   channel.type !== ChannelType.GuildText
 ){
   throw new Error(
      "Invalid archive destination."
   );
 }

    const fresh =
     await guild.channels.fetch(
        channel.id,
        { force: true }
     );

    const overwrites =
     fresh?.permissionOverwrites?.cache;

    if (
      !overwrites?.get(
         guild.roles.everyone.id
      )?.deny.has(P.ViewChannel)
    ){
      throw new Error(
         "Ticket logs must deny View Channel to @everyone."
    );
}

const allowedRoles = new Set([
  IDS.owner,
  IDS.admin,
  IDS.mod
]);

const allowedMembers = new Set([
  guild.ownerId,
  guild.client.user.id
]);

for (const overwrite of overwrites.values()) {
 if (
   !overwrite.allow.has(P.ViewChannel)
 ){
   continue;
 }

    if (
      overwrite.type === OverwriteType.Role &&
      !allowedRoles.has(overwrite.id) &&
      guild.roles.cache.get(overwrite.id)?.tags?.botId !== guild.client.user.id
    ){
      throw new Error(
         `Unexpected logs role: ${overwrite.id}`
      );
    }

    if (
      overwrite.type === OverwriteType.Member &&
      !allowedMembers.has(overwrite.id)
    ){
      throw new Error(
         "Unexpected member has logs access."
      );
    }
}

const bot = fresh.permissionsFor(
   guild.client.user.id
);

const requiredArchivePermissions = [
  P.ViewChannel,
  P.SendMessages,
  P.ReadMessageHistory,
  P.AttachFiles,
  P.EmbedLinks,
  P.CreatePublicThreads,
  P.SendMessagesInThreads,
  P.ManageThreads
];
if (!bot?.has(requiredArchivePermissions)) {
  const missing = Object.entries(P).filter(([name, bit]) => requiredArchivePermissions.includes(bit) && !bot?.has(bit)).map(([name]) => name);
  throw new Error(`Bot is missing archive permissions: ${missing.join(", ")}`);
}

    return fresh;
}

// ============================================================
// DISCORD ATTACHMENT DOWNLOADS
// ============================================================

function discordAttachmentUrl(value) {
 try {
   const url = new URL(value);

        if (
          url.protocol !== "https:" ||
          url.username ||
          url.password ||
          url.port ||
          ![
             "cdn.discordapp.com",
             "media.discordapp.net"
          ].includes(url.hostname) ||
          !/^\/attachments\/\d+\/\d+\//.test(
             url.pathname
          )
        ){
          return null;
        }

        return url;

    } catch {
      return null;
    }
}

function originalCdnUrl(value) {
 const url =
  discordAttachmentUrl(value);

    if (!url) return null;

    url.hostname =
     "cdn.discordapp.com";

    for (const key of [
      "width",
      "height",
      "format",
      "quality"
    ]) {
      url.searchParams.delete(key);
    }

    return url.href;
}

async function downloadTranscriptFile(value) {
 const url =
  discordAttachmentUrl(value);

    if (!url) {
      throw new Error(
         "Invalid attachment URL."
      );
    }

    const response = await fetch(
     url.href,
     {
       redirect: "error",

             headers: {
               Accept: "*/*",
               "Accept-Encoding": "identity"
             },

             signal:
              AbortSignal.timeout(
                DOWNLOAD_TIMEOUT
              )
         }
    );

    if (!response.ok) {
      await response.body?.cancel()
        .catch(() => {});

         throw new Error(
            `Attachment HTTP ${response.status}`
         );
    }

    if (!response.body) {
      throw new Error(
         "Empty attachment response."
      );
    }

    const chunks = [];
    let size = 0;

    for await (
     const chunk of response.body
    ){
     const part = Buffer.from(chunk);
        chunks.push(part);
        size += part.length;
    }

    const length =
     response.headers.get("content-length");

    const encoding =
     response.headers.get("content-encoding");

    if (
      length !== null &&
      (!encoding || encoding === "identity") &&
      Number(length) !== size
    ){
      throw new Error(
         "Incomplete attachment download."
      );
    }

    return Buffer.concat(chunks, size);
}

// Only accept a resized fallback if its image container is complete.
const fallbackDownloads = new WeakMap();
function completeImage(b) {
  const mime = imageMime(b);
  if (mime === "image/png") {
    let p = 8, header = false, data = false;
    while (p + 12 <= b.length) {
      const n = b.readUInt32BE(p), type = b.toString("ascii", p+4, p+8);
      if (n > b.length-p-12) return false;
      if (p === 8) header = type === "IHDR" && n === 13;
      if (type === "IDAT") data = true;
      p += n+12;
      if (type === "IEND") return header && data && n === 0 && p === b.length;
    }
  }
  if (mime === "image/jpeg") return b.length > 4 && b.readUInt16BE(b.length-2) === 0xffd9;
  if (mime === "image/gif") return b.length > 14 && b[b.length-1] === 0x3b;
  if (mime === "image/webp") return b.length > 20 && b.readUInt32LE(4)+8 === b.length;
  return false;
}
async function downloadMessageAttachment(message, file) {
  let lastError, fallback;
  const expectedImage = /^image\//i.test(file.contentType || "") || /\.(png|jpe?g|gif|webp|avif)$/i.test(file.name || "");
  for (let attempt=1; attempt<=DOWNLOAD_RETRIES; attempt++) {
    let current = file;
    if (attempt > 1) {
      try {
        const fresh = await message.channel.messages.fetch({message:message.id,force:true,cache:false});
        current = fresh.attachments.get(file.id) || file;
      } catch (e) { lastError=e; }
    }
    const originals = [originalCdnUrl(current.url), current.url].filter(Boolean);
    for (const url of new Set([...originals, current.proxyURL].filter(Boolean))) {
      try {
        const buffer = await downloadTranscriptFile(url);
        if (originals.includes(url) && buffer.length === file.size) return buffer;
        if (expectedImage && completeImage(buffer) && (!fallback || buffer.length > fallback.length)) fallback=buffer;
        lastError = new Error("Original file size mismatch or proxy response");
      } catch (e) { lastError=e; }
    }
    if (fallback && attempt >= 2) break;
    if (attempt < DOWNLOAD_RETRIES) await sleep(Math.min(1500*attempt,8000));
  }
  if (fallback) { fallbackDownloads.set(fallback, file.size); return fallback; }
  throw new Error(`Could not preserve ${file.name || file.id}: ${lastError?.message || "Download failed"}`);
}

// ============================================================
// IMAGE VALIDATION
// ============================================================

function imageMime(buffer) {
 if (
   buffer.length >= 8 &&
   buffer.subarray(0, 8).equals(
      Buffer.from([
        137, 80, 78, 71,
        13, 10, 26, 10
        ])
      )
    ){
      return "image/png";
    }

    if (
      buffer.length >= 3 &&
      buffer[0] === 255 &&
      buffer[1] === 216 &&
      buffer[2] === 255
    ){
      return "image/jpeg";
    }

    const signature =
     buffer.subarray(0, 6).toString();

    if (
      signature === "GIF87a" ||
      signature === "GIF89a"
    ){
      return "image/gif";
    }

    if (
      buffer.length >= 12 &&
      buffer.subarray(0, 4).toString() === "RIFF" &&
      buffer.subarray(8, 12).toString() === "WEBP"
    ){
      return "image/webp";
    }

    if (
      buffer.length >= 12 &&
      buffer.subarray(4, 8).toString() === "ftyp" &&
      ["avif", "avis"].includes(
         buffer.subarray(8, 12).toString()
      )
    ){
      return "image/avif";
    }

    return null;
}

function imageExtension(mime) {
 return ({
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/gif": "gif",
  "image/webp": "webp",
      "image/avif": "avif"
    })[mime] || "bin";
}

// ============================================================
// ARCHIVE ROOT
// ============================================================

function archiveRootPayload(
 state,
 complete = null
){
 let description =
   `**Number:** #${numberText(state.number)}\n` +

     `**Type:** ${TYPES[state.type]?.label || state.type}\n` +

     `**Creator:** ${
       state.ownerId
        ? `<@${state.ownerId}>`
        : "Historical ticket"
     }\n` +

     `**Claimed By:** ${
       state.claimedBy
        ? `<@${state.claimedBy}>`
        : "Not claimed"
     }\n\n` +

     `**Close Reason:**\n${safe(state.closeReason, 500)}\n\n`;

    if (complete) {
      description +=
        "**Archive Status:** Complete\n" +

      `**Messages:** ${complete.messages}\n` +

      `**Attachments:** ${complete.attachments}\n` +

      `**Unique Files:** ${
        complete.uniqueFiles ??
        complete.attachments
      }\n` +

      `**Images:** ${complete.images}\n` +

      `**Transcript Parts:** ${complete.parts}\n\n` +

      `[Open Archive](${complete.url})`;

    } else {
      description +=
       "**Archive Status:** Saving\n\n" +
         "Original attachments and transcripts are organized in the attached thread.";
    }

    return {
     content: "",

        embeds: [
           whiteEmbed(
             `Ticket #${numberText(state.number)} — ${TYPES[state.type]?.label || state.type}`,
             description
           )
             .setFooter({
               text:
                `${BRAND} • ${ARCHIVE_ROOT_MARKER}:${state.channelId}`
             })
             .setTimestamp()
        ],

      allowedMentions: NONE
    };
}

// Existing archive roots may already be Components V2; the main theme
// converter must retain that format and its logical archive marker.
async function editArchiveRoot(root, payload) {
  const { Routes, MessagePayload } = require('discord.js');
  const route = Routes.channelMessage(root.channelId, root.id);
  const current = await root.client.rest.get(route);
  if (current.author?.id !== root.client.user.id) throw new Error('Invalid archive message author');
  if (!(Number(current.flags || 0) & 32768)) return root.edit(payload);
  // Resolve logical metadata through the existing theme serializer, then send
  // only V2-compatible fields directly to Discord. No legacy fields, even empty.
  if (payload.files?.length) throw new Error('Unexpected files in archive metadata edit');
  const resolved = MessagePayload.create(root, {...payload, flags: Number(current.flags)}).resolveBody().body;
  if (!resolved.components?.some(c => c.type === 17)) throw new Error('Archive metadata V2 conversion failed');
  const body = {components: resolved.components, allowed_mentions: {parse: [], replied_user: false}};
  if (payload.attachments !== undefined) body.attachments = payload.attachments;
  await root.client.rest.patch(route, {body});
  const saved = await root.channel.messages.fetch({message: root.id, force: true});
  const expected = payload.embeds?.[0]?.toJSON?.() || payload.embeds?.[0];
  if (expected?.url && !saved.embeds.some(e => e.url === expected.url)) throw new Error('Archive metadata readback mismatch');
  if (expected?.footer?.text && !saved.embeds.some(e => e.footer?.text === expected.footer.text)) throw new Error('Archive marker readback mismatch');
  return saved;
}

async function findArchiveRoot(logs, state) {
 const marker =
  `${ARCHIVE_ROOT_MARKER}:${state.channelId}`;

    if (state.archiveRootId) {
      const existing =
        await logs.messages.fetch(
          state.archiveRootId
        ).catch(() => null);

        if (
          existing?.author.id ===
             logs.client.user.id &&
          footerText(existing).endsWith(marker)
        ){
          return existing;
        }
    }

    let root = null;

    await scan(logs, message => {
      if (
        message.author.id === logs.client.user.id &&
        footerText(message).endsWith(marker)
      ){
        root = message;
        return false;
      }
    });

    return root;
}

async function getArchiveThread(logs, state) {
 let root =
   await findArchiveRoot(logs, state);

    if (!root) {
      root = await logs.send(
         archiveRootPayload(state)
      );
    }

    state.archiveRootId = root.id;

    let thread =
      root.thread ||
      await logs.guild.channels.fetch(
        root.id
      ).catch(() => null);

    if (!thread) {
      try {
        thread = await root.startThread({
          name:
           `ticket-${numberText(state.number)}-${state.type}`,

             autoArchiveDuration: 1440,

              reason:
                `Archive for ticket #${state.number}`
            });

        } catch (error) {
          thread =
           await logs.guild.channels.fetch(
             root.id
           ).catch(() => null);

            if (!thread) throw error;
        }
    }

    if (
      !thread.isThread() ||
      thread.parentId !== logs.id ||
      thread.id !== root.id
    ){
      throw new Error(
         "Invalid archive thread."
      );
    }

    if (thread.locked) {
      await thread.setLocked(false);
    }

    if (thread.archived) {
      await thread.setArchived(false);
    }

    state.archiveThreadId =
     thread.id;

    return {
      root,
      thread
    };
}

// ============================================================
// ARCHIVE CATALOG
// ============================================================

// Re-fetch uploads before declaring failure; never bypass attachment verification.
async function verifyArchiveUpload(thread, message, expectedSize) {
  if (message.attachments?.some(a => a.size === expectedSize)) return true;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise(resolve => setTimeout(resolve, 500 * attempt));
    const fresh = await thread.messages.fetch({ message: message.id, force: true, cache: false }).catch(() => null);
    if (fresh?.attachments?.some(a => a.size === expectedSize)) return true;
  }
  return false;
}

async function buildArchiveCatalog(
 logs,
 thread,
 state
){
 const catalog = {
   files: new Map(),
   hashes: new Map(),
   parts: new Map(),
   html: new Map(),
   completed: new Map(),
   manifestParts: new Map(),
   legacy: []
 };

    await scan(thread, message => {
     if (
       message.author.id !==
       logs.client.user.id
     ){
       return;
     }

        const footer =
         footerText(message);

        const attachment =
         message.attachments.first();

        const fileMarker = footer.match(
           /CHUPPYS_ARCHIVE_FILE_V4:([^:]+):([a-f0-9]{64}):(\d+):(\d+):(\d+)/
        );

        if (fileMarker && attachment) {
          const [
  ,
  id,
  checksum,
  partText,
  totalText,
  sizeText
] = fileMarker;

const part = Number(partText);
const total = Number(totalText);
const size = Number(sizeText);

if (
  !Number.isSafeInteger(size) ||
  size < 0 ||
  total !== Math.max(
     1,
     Math.ceil(size / FILE_PART_SIZE)
  ) ||
  part < 1 ||
  part > total
){
  return;
}

const expected = Math.min(
   FILE_PART_SIZE,
   Math.max(
     0,
     size -
     (part - 1) * FILE_PART_SIZE
   )
);

if (attachment.size !== expected) {
  return;
}

const key =
 `${id}:${checksum}:${total}:${size}`;

if (!catalog.parts.has(key)) {
  catalog.parts.set(key, {
    id,
    checksum,
    total,
    size,
    fallback: /:fallback:\d+$/.test(footer),
    expectedSize: Number(footer.match(/:fallback:(\d+)$/)?.[1] || size),
    messages: new Map()
  });
}

const record =
 catalog.parts.get(key);
    if (!record.messages.has(part)) {
      record.messages.set(
         part,
         message.url
      );
    }

    return;
}

const htmlMarker = footer.match(
   /CHUPPYS_ARCHIVE_HTML_V4:([a-f0-9]{64}):(\d+):([a-f0-9]{64})/
);

if (htmlMarker && attachment) {
  const [, snapshot, part, checksum] =
    htmlMarker;

    const key =
     `${snapshot}:${part}:${checksum}`;

    if (!catalog.html.has(key)) {
      catalog.html.set(
         key,
         message.url
      );
    }
}

const completeMarker = footer.match(
   /CHUPPYS_ARCHIVE_COMPLETE_V4:([a-f0-9]{64})/
);

if (completeMarker) {
  const key = completeMarker[1];

    if (!catalog.completed.has(key)) {
      catalog.completed.set(
         key,
         message
      );
    }
}

const manifestMarker = footer.match(
   /CHUPPYS_MANIFEST_PART_V5:([a-f0-9]{64}):(\d+):(\d+):([a-f0-9]{64})/
);

if (manifestMarker && attachment) {
  const [
    ,
    snapshot,
    part,
    total,
        checksum
      ] = manifestMarker;

      const key =
       `${snapshot}:${part}:${total}:${checksum}`;

      if (!catalog.manifestParts.has(key)) {
        catalog.manifestParts.set(
           key,
           message
        );
      }
  }
});

// Discover old files saved directly in logs.

await scan(logs, message => {
 if (
   message.author.id !==
   logs.client.user.id
 ){
   return;
 }

 for (const embed of message.embeds) {
  if (
    embed.title !==
       "Archived Ticket Attachment" &&
    embed.title !==
       "Recovered Ticket Image"
  ){
    continue;
  }

      const ticketMatch = String(
         embed.description || ""
      ).match(
         /\*\*Ticket:\*\*\s*#?0*(\d+)/i
      );

      if (
        !ticketMatch ||
        Number(ticketMatch[1]) !==
           state.number
      ){
        continue;
      }

      const idMatch = String(
         embed.footer?.text || ""
      ).match(
         /Attachment ID: ([a-zA-Z0-9_-]+)/
      );
      const attachment =
       message.attachments.first();

      if (!idMatch || !attachment) {
        continue;
      }

      catalog.legacy.push({
        id: idMatch[1],
        name: attachment.name,
        size: attachment.size,
        urls: [message.url],
        split: false,
        legacy: true,
        message,
        attachment
      });
  }
});

for (
 const record of
 catalog.parts.values()
){
 if (
   record.messages.size !==
   record.total
 ){
   continue;
 }

 const urls = [];

 for (
  let part = 1;
  part <= record.total;
  part++
 ){
  const url =
    record.messages.get(part);

      if (url) urls.push(url);
 }

 if (urls.length !== record.total) {
   continue;
 }

 const complete = {
  id: record.id,
  checksum: record.checksum,
  size: record.size,
  fallback: record.fallback, expectedSize: record.expectedSize,
  urls,
          split: record.total > 1
        };

        if (!catalog.files.has(record.id)) {
          catalog.files.set(
             record.id,
             complete
          );
        }

        if (
          !catalog.hashes.has(record.checksum)
        ){
          catalog.hashes.set(
             record.checksum,
             complete
          );
        }
    }

    return catalog;
}

// ============================================================
// LEGACY FILE HASHES
// ============================================================

async function loadLegacyHashes(catalog) {
 for (const record of catalog.legacy) {
  if (record.checksum) continue;

        try {
          const buffer =
           await downloadMessageAttachment(
              record.message,
              record.attachment
           );

         record.checksum =
          hash(buffer);

         record.mime =
          imageMime(buffer);

         if (
           !catalog.hashes.has(record.checksum)
         ){
           catalog.hashes.set(
              record.checksum,
              record
           );
         }

        } catch (error) {
            console.warn(
               "[LEGACY ARCHIVE]",
               error.message
            );
        }
    }
}

// ============================================================
// SAVE ORIGINAL ATTACHMENT ONCE
// ============================================================

async function archiveOriginalFile(
 thread,
 catalog,
 state,
 buffer,
 originalName,
 originalId
){
 const id = String(originalId);
    const fallback = fallbackDownloads.has(buffer);
    const expectedSize = fallbackDownloads.get(buffer) ?? buffer.length;

    const checksum =
     hash(buffer);

    const mime =
     imageMime(buffer);

    // Identical bytes always reuse the existing upload.

    const existing =
     catalog.hashes.get(checksum);

    if (
      existing &&
      existing.size === buffer.length
    ){
      const record = {
         ...existing,
         id,
         mime,
         name: originalName, fallback, expectedSize
      };

        catalog.files.set(id, record);

        return record;
    }

    let filename =
      safeFilename(originalName);

    if (
      mime &&
  !/\.(png|jpe?g|gif|webp|avif)$/i.test(
    filename
  )
){
  filename +=
    `.${imageExtension(mime)}`;
}

if (fallback && mime) filename = filename.replace(/\.[^.]+$/, "") + "." + imageExtension(mime);

const total = Math.max(
   1,
   Math.ceil(
     buffer.length / FILE_PART_SIZE
   )
);

// Resume any matching partial file, even if its
// original Discord attachment ID is different.

let partial = [
   ...catalog.parts.values()
].find(
   record =>
     record.checksum === checksum &&
     record.size === buffer.length &&
     record.total === total
);

if (!partial) {
  partial = {
    id,
    checksum,
    total,
    size: buffer.length,
    messages: new Map()
  };

    catalog.parts.set(
       `${id}:${checksum}:${total}:${buffer.length}`,
       partial
    );
}

for (
 let part = 1;
 part <= total;
 part++
){
 if (partial.messages.has(part)) {
   continue;
 }

    const bytes = buffer.subarray(
     (part - 1) * FILE_PART_SIZE,
     part * FILE_PART_SIZE
);

const uploadName =
 total === 1
  ? filename
  : `${filename}.part${String(part).padStart(5, "0")}`;

const message = await thread.send({
 embeds: [
  whiteEmbed(
   mime
    ? "Saved Image"
    : "Saved Attachment",

           `**File:** ${safe(originalName, 200)}\n` +

           `**Size:** ${buffer.length.toLocaleString()} bytes\n` +

           (fallback ? `**Quality:** Fallback image (original unavailable; expected ${expectedSize} bytes)` : "**Quality:** Original-size download") +

           (
               total > 1
                ? `\n**Part:** ${part}/${total}\n\n` +
                  "Join all numbered parts to restore the original file."
                : ""
            )
          ).setFooter({
            text:
              `${ARCHIVE_FILE_MARKER}:${partial.id}:${checksum}:` +
              `${part}:${total}:${buffer.length}${fallback ? ":fallback:"+expectedSize : ""}`
          })
     ],

     files: [
        new AttachmentBuilder(bytes, {
          name: uploadName
        })
     ],

  allowedMentions: NONE
});

if (
  !await verifyArchiveUpload(thread, message, bytes.length)
){
  throw new Error(
     `Attachment upload verification failed: ${filename}`
  );
}

partial.messages.set(
 part,
 message.url
        );
    }

    const urls = [];

    for (
     let part = 1;
     part <= total;
     part++
    ){
     const url =
       partial.messages.get(part);

        if (!url) {
          throw new Error(
             "Missing attachment part."
          );
        }

        urls.push(url);
    }

    const record = {
      id,
      name: originalName,
      mime,
      size: buffer.length,
      checksum,
      urls,
      split: total > 1, fallback, expectedSize
    };

    catalog.files.set(id, record);
    catalog.hashes.set(checksum, record);

    console.log(
       `[ARCHIVE] #${state.number}: ${filename} saved.`
    );

    return record;
}

async function preserveAttachment(
 thread,
 catalog,
 state,
 message,
 file
){
 const existing =
   catalog.files.get(file.id);

    // Previously verified V4/V5 uploads can be reused
    // without downloading the original picture again.
    if (
      existing &&
      existing.checksum &&
      (existing.size === file.size || existing.fallback) &&
      existing.urls.length &&
      !existing.legacy
    ){
      return {
         ...existing,
         name: file.name || "attachment"
      };
    }

    const buffer =
     await downloadMessageAttachment(
        message,
        file
     );

    return archiveOriginalFile(
       thread,
       catalog,
       state,
       buffer,
       file.name || "attachment",
       file.id
    );
}

// ============================================================
// HTML TRANSCRIPTS
// ============================================================

function transcriptDocument(
  state,
  rows,
  part
){
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';">
<title>Chuppys Ticket Transcript</title>
<style>
*{box-sizing:border-box}
body{
  background:#17161e;
  color:#eeeeee;
  font:15px/1.6 system-ui,sans-serif;
  max-width:900px;
 margin:auto;
 padding:24px
}
header{
  border-bottom:1px solid #45434f;
  padding-bottom:20px;
  margin-bottom:20px
}
h1{font-size:26px;margin:0}
article{
  border-bottom:1px solid #35333f;
  padding:18px 0
}
.author{font-weight:700}
small{color:#b0adbd}
.body{
  white-space:pre-wrap;
  overflow-wrap:anywhere;
  margin-top:8px
}
blockquote{
  margin:12px 0;
  border-left:3px solid white;
  background:#25232e;
  padding:12px;
  white-space:pre-wrap;
  overflow-wrap:anywhere
}
.attachment{
  border:1px solid #45434f;
  border-radius:8px;
  padding:12px;
  margin:10px 0;
  background:#211f2a;
  overflow-wrap:anywhere
}
a{color:#aaccff}
</style>
</head>
<body>
<header>
<h1>${escapeHtml(BRAND)}</h1>
<h2>Ticket #${numberText(state.number)}</h2>
<p>${escapeHtml(TYPES[state.type]?.label || state.type)}</p>
<p>Transcript Part ${part}</p>
<p>Original attachments are stored once in the Discord archive.</p>
</header>
${rows.join("\n")}
</body>
</html>`;
}

function messageHtml(message) {
 const author = escapeHtml(
     message.author?.username || "Unknown"
);

const authorId = escapeHtml(
   message.author?.id || ""
);

const date = escapeHtml(
   new Date(
     message.createdTimestamp
   ).toISOString()
);

const embeds = message.embeds.map(
 embed => {
  const fields = (
    embed.fields || []
  ).map(
    field =>
      `<p><strong>${escapeHtml(field.name)}</strong>: ` +
      `${escapeHtml(field.value)}</p>`
  ).join("");

      return (
       "<blockquote>" +

           `<b>${escapeHtml(embed.title || "Embed")}</b>` +

           `<p>${escapeHtml(embed.description || "")}</p>` +

           fields +

           "</blockquote>"
      );
  }
).join("");

const stickers = [
  ...(message.stickers?.values?.() || [])
].map(
  sticker =>
    `<p>Sticker: ${escapeHtml(sticker.name)}</p>`
).join("");

return (
 "<article>" +

     `<span class="author">${author}</span> ` +

     `<small>${date} • ${authorId}</small>` +

     `<div class="body">${escapeHtml(message.content || "")}</div>` +

     embeds +
         stickers +

         "</article>"
    );
}

function archiveLinkHtml(record) {
 const links = record.urls.map(
  (url, index) =>
    `<p><a href="${escapeHtml(url)}">` +

             (
              record.split
               ? `Open file part ${index + 1}`
               : "Open saved attachment"
             )+

        "</a></p>"
    ).join("");

    return (
     '<div class="attachment">' +

         `<strong>${escapeHtml(record.name)}</strong>` +

         `<p>Saved size: ${record.size.toLocaleString()} bytes${record.fallback ? " (fallback image; original unavailable)" : ""}</p>` +

         links +

         (
          record.split
           ? "<p>Join numbered parts to restore the original file.</p>"
           : ""
         )+

         "</div>"
    );
}

// ============================================================
// MULTIPART TRANSCRIPT WRITER
// ============================================================

function createTranscriptWriter(
 thread,
 catalog,
 state,
 snapshot
){
 let rows = [];
 let bytes = 0;
 let part = 0;
const urls = [];

async function flush() {
 if (!rows.length) return;

 part++;

 const buffer = Buffer.from(
    transcriptDocument(
       state,
       rows,
       part
    ),
    "utf8"
 );

 if (
   buffer.length > HTML_PART_SIZE
 ){
   throw new Error(
      "Transcript part exceeds upload limit."
   );
 }

 const checksum =
  hash(buffer);

 const key =
  `${snapshot}:${part}:${checksum}`;

 let url =
   catalog.html.get(key);

 if (!url) {
   const message =
     await thread.send({
       embeds: [
        whiteEmbed(
          "Ticket Transcript",

           `**Ticket:** #${numberText(state.number)}\n` +

           `**Part:** ${part}\n\n` +

            "Download the HTML file to read the conversation."
          ).setFooter({
            text:
             `${ARCHIVE_HTML_MARKER}:${snapshot}:${part}:${checksum}`
          })
     ],

     files: [
       new AttachmentBuilder(
         buffer,
                   {
                       name:
                        `transcript-${state.type}-${state.number}-part-${part}.html`
                   }
               )
          ],

           allowedMentions: NONE
         });

        if (
          !await verifyArchiveUpload(thread, message, buffer.length)
        ){
          throw new Error(
             "Transcript upload verification failed."
          );
        }

        url = message.url;

        catalog.html.set(
           key,
           url
        );
    }

    urls.push(url);

    rows = [];
    bytes = 0;
}

async function add(row) {
 const value = String(row);

    const size =
     Buffer.byteLength(value, "utf8");

    const max =
     HTML_PART_SIZE - 65536;

    if (size > max) {
      const characters =
        Array.from(value);

        for (
         let offset = 0;
         offset < characters.length;
         offset += 100000
        ){
         await add(
           '<article><div class="body">' +
                     escapeHtml(
                      characters.slice(
                        offset,
                        offset + 100000
                      ).join("")
                     )+

                     "</div></article>"
                );
            }

            return;
        }

        if (
          rows.length &&
          bytes + size + 1 > max
        ){
          await flush();
        }

        rows.push(value);
        bytes += size + 1;
    }

    async function finish() {
     if (!rows.length && !part) {
       await add(
          "<article>No messages available.</article>"
       );
     }

        await flush();

        return {
          parts: part,
          urls
        };
    }

    return {
      add,
      finish
    };
}

// ============================================================
// EXCLUDE INTERNAL COMMAND SPAM
// ============================================================

function shouldArchiveMessage(message) {
 // Never exclude a message containing attachments.

    if (
      message.attachments.size ||
      message.stickers?.size
    ){
      return true;
    }

    if (
      !message.author.bot &&
      /^,(?:delete|savelog)(?:\s|$)/i.test(
         message.content.trim()
      )
    ){
      return false;
    }

    if (
      message.author.id ===
      message.client.user.id
    ){
      if (/^(?:Finalizing the ticket archive\.|Deletion postponed; original ticket retained\.|Deletion was postponed to protect the ticket archive\.|The ticket archive has been queued\.)/.test(message.content || "")) return false;
      if (
         footerText(message).includes(
           ARCHIVE_STATUS_MARKER
         )
      ){
         return false;
      }

  if (
    /^(?:Ticket error:|Saving all ticket messages|Saving the ticket messages|Ticket archive could not be completed|Deletion cancelled because|Ticket #\d+ saved successfully)/i
       .test(message.content || "")
  ){
    return false;
  }

        if (
          message.embeds.some(
             embed => [
               "Transcript Not Saved",
               "Archive Incomplete",
               "Deletion Cancelled",
               "Ticket Archive Saved",
               "Archive Complete"
             ].includes(embed.title)
          )
        ){
          return false;
        }
    }

    return true;
}

// ============================================================
// STABLE SNAPSHOT HASH
// ============================================================
//
// Button edits and channel renames do not create
// unnecessary new archive versions.
//
// ============================================================

function snapshotHash(messages, state) {
 const digest =
  createHash("sha256");

 digest.update(
    JSON.stringify({
      channelId: state.channelId,
      status: state.status,
      reason: state.closeReason,
      claimedBy: state.claimedBy
    })
 );

 for (const message of messages) {
  digest.update(
    JSON.stringify({
      id: message.id,

    author:
     message.author?.id,

    content:
     message.content || "",

    embeds:
     message.embeds.map(
      embed => ({
       title:
         embed.title || "",

            description:
             embed.description || "",

             fields:
               embed.fields || []
           })
      ),

    stickers: [
       ...(message.stickers?.keys?.() || [])
    ],

    attachments: [
      ...message.attachments.values()
    ].map(
      file => ({
                     id: file.id,
                     name: file.name,
                     size: file.size
                   })
               )
             })
        );
    }

    return digest.digest("hex");
}

// ============================================================
// VERIFY ARCHIVED REFERENCES
// ============================================================

async function fetchArchiveReference(
 guild,
 value
){
 const url = new URL(value);

    if (
      url.protocol !== "https:" ||
      url.hostname !== "discord.com"
    ){
      throw new Error(
         "Invalid archive reference."
      );
    }

    const match = url.pathname.match(
       /^\/channels\/(\d+)\/(\d+)\/(\d+)$/
    );

    if (!match || match[1] !== guild.id) {
      throw new Error(
         "Archive reference belongs to another server."
      );
    }

    const channel =
     await guild.channels.fetch(
        match[2]
     );

    if (
      channel.id !== IDS.logs &&
      channel.parentId !== IDS.logs
    ){
      throw new Error(
         "Archive reference is outside private logs."
      );
    }
    const message =
     await channel.messages.fetch({
       message: match[3],
       force: true,
       cache: false
     });

    if (
      message.author.id !==
         guild.client.user.id ||
      !message.attachments.size
    ){
      throw new Error(
         "Archived file is missing."
      );
    }

    return message;
}

async function verifyCompletedArchive(
 guild,
 archive,
 strict = false
){
 if (
   !Array.isArray(archive.transcriptUrls) ||
   !archive.transcriptUrls.length ||
   !Array.isArray(archive.files)
 ){
   if (strict) throw new Error("Archive manifest is incomplete.");
   return false;
 }

    try {
      const cache = new Map();

     async function fetchOnce(url) {
      if (!cache.has(url)) {
        cache.set(
           url,
           await fetchArchiveReference(
             guild,
             url
           )
        );
      }

         return cache.get(url);
     }

     for (const url of archive.transcriptUrls) {
      const message =
        await fetchOnce(url);
     if (
       !message.attachments.first()
          ?.name?.endsWith(".html")
     ){
       throw new Error(`Saved transcript is not an HTML attachment: ${url}`);
     }
 }

 for (const file of archive.files) {
  if (
    !Array.isArray(file.urls) ||
    !file.urls.length
  ){
    throw new Error(`No saved references for attachment ${file.name || file.id}`);
  }

     let size = 0;

     for (const url of file.urls) {
      const message =
        await fetchOnce(url);

         const attachment =
          message.attachments.first();

         size += attachment.size;

         const marker = footerText(
            message
         ).match(
            /CHUPPYS_ARCHIVE_FILE_V4:([^:]+):([a-f0-9]{64}):(\d+):(\d+):(\d+)/
         );

         if (
           marker &&
           file.checksum &&
           marker[2] !== file.checksum
         ){
           throw new Error(`Checksum marker mismatch for ${file.name || file.id}`);
         }
     }

     if (size !== file.size) {
       throw new Error(`Saved size mismatch for ${file.name || file.id}: expected ${file.size}, found ${size}`);
     }
 }

 return true;

} catch (error) {
  console.warn(
     "[ARCHIVE VERIFY]",
     error.message
  );
        if (strict) throw error;
        return false;
    }
}

// ============================================================
// READ COMPLETED MANIFEST
// ============================================================

async function completedArchive(
 message,
 catalog,
 snapshot
){
 if (!message) return null;

    try {
      let buffer;

        const manifest =
         message.attachments.find(
            file =>
              file.name?.endsWith(
                "-manifest.json"
              )
         );

        if (manifest) {
          buffer =
            await downloadMessageAttachment(
               message,
               manifest
            );

        } else {
          const description =
           message.embeds[0]?.description || "";

         const match = description.match(
            /Manifest Parts:\*\*\s*(\d+)\s*\n\*\*Manifest SHA256:\*\*\s*([a-f0-9]{64})/
         );

         if (!match) return null;

         const total = Number(match[1]);
         const checksum = match[2];

         const buffers = [];

         for (
          let part = 1;
          part <= total;
          part++
         ){
             const key =
              `${snapshot}:${part}:${total}:${checksum}`;

             const saved =
              catalog.manifestParts.get(key);

             if (!saved) return null;

             buffers.push(
                await downloadMessageAttachment(
                  saved,
                  saved.attachments.first()
                )
             );
         }

         buffer = Buffer.concat(buffers);

         if (hash(buffer) !== checksum) {
           return null;
         }
     }

     const result = JSON.parse(
        buffer.toString("utf8")
     );

     if (
       result.snapshot !== snapshot ||
       !Array.isArray(result.transcriptUrls) ||
       !Array.isArray(result.files)
     ){
       return null;
     }

     return {
       ...result,
       url: message.url
     };

    } catch {
      return null;
    }
}

// ============================================================
// SAVE ARCHIVE MANIFEST
// ============================================================

async function saveArchiveManifest(
 thread,
 catalog,
 state,
 snapshot,
 result
){
 const manifest = {
   version: 5,

  ticket: state.number,
  channelId: state.channelId,
  type: state.type,
  creator: state.ownerId,
  claimedBy: state.claimedBy,
  closeReason: state.closeReason,
  snapshot,

  messages: result.messages,
  attachments: result.attachments,
  uniqueFiles: result.uniqueFiles,
  images: result.images,
  totalBytes: result.totalBytes,
  parts: result.parts,

  transcriptUrls:
    result.transcriptUrls,

   files:
     result.files
 };

 const buffer = Buffer.from(
    JSON.stringify(manifest, null, 2),
    "utf8"
 );

 const links = result.transcriptUrls
  .slice(0, 10)
  .map(
    (url, index) =>
      `[Transcript ${index + 1}](${url})`
  )
  .join("\n");

 let description =
   `**Ticket:** #${numberText(state.number)}\n` +

  `**Messages:** ${result.messages}\n` +

  `**Attachments:** ${result.attachments}\n` +

  `**Unique Files:** ${result.uniqueFiles}\n` +

  `**Images:** ${result.images}\n\n` +

  "**Transcript**\n" +

  links +
 "\n\nOriginal files are saved once and reused.";

const files = [];

if (buffer.length <= FILE_PART_SIZE) {
  files.push(
     new AttachmentBuilder(buffer, {
       name:
        `ticket-${state.number}-manifest.json`
     })
  );

} else {
  const checksum =
   hash(buffer);

 const total = Math.ceil(
    buffer.length / FILE_PART_SIZE
 );

 for (
  let part = 1;
  part <= total;
  part++
 ){
  const key =
    `${snapshot}:${part}:${total}:${checksum}`;

  if (
    catalog.manifestParts.has(key)
  ){
    continue;
  }

  const bytes = buffer.subarray(
     (part - 1) * FILE_PART_SIZE,
     part * FILE_PART_SIZE
  );

  const message =
   await thread.send({
    embeds: [
     whiteEmbed(
      "Archive Index",

            `**Part:** ${part}/${total}`
          ).setFooter({
            text:
              `${MANIFEST_PART_MARKER}:${key}`
          })
     ],

     files: [
               new AttachmentBuilder(bytes, {
                 name:
                  `ticket-${state.number}-manifest.json.part` +
                  String(part).padStart(5, "0")
               })
          ],

           allowedMentions: NONE
         });

        if (
          !await verifyArchiveUpload(thread, message, bytes.length)
        ){
          throw new Error(
             "Manifest part upload failed."
          );
        }

        catalog.manifestParts.set(
           key,
           message
        );
    }

    description +=
     `\n\n**Manifest Parts:** ${total}\n` +

        `**Manifest SHA256:** ${checksum}`;
}

const message =
 await thread.send({
  embeds: [
     whiteEmbed(
       "Ticket Archive Complete",
       description
     )
       .setFooter({
         text:
          `${ARCHIVE_COMPLETE_MARKER}:${snapshot}`
       })
       .setTimestamp()
  ],

      files,
      allowedMentions: NONE
    });

if (
  files.length &&
  !await verifyArchiveUpload(thread, message, buffer.length)
){
        throw new Error(
           "Archive manifest upload failed."
        );
    }

    return {
      ...manifest,
      url: message.url
    };
}

// ============================================================
// ARCHIVE IMPLEMENTATION
// ============================================================

async function buildTicketArchive(
 channel,
 state
){
 let logs = await textChannel(
    channel.guild,
    IDS.logs,
    "Ticket logs"
 );

    logs = await validateArchiveChannel(
       channel.guild,
       logs
    );

    const { root, thread } =
     await getArchiveThread(
        logs,
        state
     );

    const messages = (
      await allMessages(channel)
    ).filter(shouldArchiveMessage);

    const snapshot =
     snapshotHash(messages, state);

    const catalog =
     await buildArchiveCatalog(
        logs,
        thread,
        state
     );

    const previous =
     await completedArchive(
      catalog.completed.get(snapshot),
      catalog,
         snapshot
    );

if (
  previous &&
  previous.channelId === state.channelId &&
  await verifyCompletedArchive(
     channel.guild,
     previous
  )
){
  await editArchiveRoot(root, 
     archiveRootPayload(
       state,
       previous
     )
  );

    return {
      ...previous,
      archiveRootId: root.id,
      archiveThreadId: thread.id
    };
}

await loadLegacyHashes(catalog);

const writer =
 createTranscriptWriter(
    thread,
    catalog,
    state,
    snapshot
 );

const files = [];
const unique = new Map();
const seen = new Map();
const imageHashes = new Set();
const failures = [];

for (const message of messages) {
 await writer.add(
    messageHtml(message)
 );

    for (
     const file of
     message.attachments.values()
    ){
     let record =
       seen.get(file.id);

         if (!record) {
           try { record =
             await preserveAttachment(
                thread,
                catalog,
                state,
                message,
                file
             ); } catch (error) { failures.push(error.message); continue; }

            seen.set(
               file.id,
               record
            );
        }

        const checksum =
         record.checksum;

        unique.set(
           checksum,
           record.size
        );

        if (
          record.mime ||
          /^image\//i.test(
             file.contentType || ""
          ) ||
          /\.(png|jpe?g|gif|webp|avif|heic|bmp|tiff?)$/i.test(
             file.name || ""
          )
        ){
          imageHashes.add(checksum);
        }

        files.push({
          id: file.id,
          messageId: message.id,
          name: file.name || "attachment",
          size: record.size,
          checksum,
          urls: record.urls,
          split: record.split, fallback: !!record.fallback, expectedSize: record.expectedSize ?? file.size
        });

        await writer.add(
           archiveLinkHtml(record)
        );
    }
}

if (failures.length) {
  const payload = archiveRootPayload(state);
  payload.embeds[0].setDescription(payload.embeds[0].data.description.replace("**Archive Status:** Saving", `**Archive Status:** Incomplete (${failures.length} unavailable attachments)`));
  await editArchiveRoot(root, payload).catch(() => {});
  throw new Error(failures.join("; ").slice(0,1800));
}
const transcript =
 await writer.finish();

const result = {
 messages: messages.length,

 attachments: files.length,

 uniqueFiles: unique.size,

 images: imageHashes.size,

 totalBytes: [
    ...unique.values()
 ].reduce(
    (sum, size) => sum + size,
    0
 ),

 parts: transcript.parts,

 transcriptUrls:
   transcript.urls,

  files
};

await validateArchiveChannel(
   channel.guild,
   logs
);

const archive =
 await saveArchiveManifest(
    thread,
    catalog,
    state,
    snapshot,
    result
 );

if (
  !(await verifyCompletedArchive(
     channel.guild,
     archive,
     true
  ))
){
  throw new Error(
     "Archive verification did not complete."
  );
}

await editArchiveRoot(root, 
   archiveRootPayload(
     state,
     archive
   )
);
    console.log(
       `[ARCHIVE] #${state.number}: ` +
       `${result.messages} messages, ` +
       `${result.uniqueFiles} unique files saved.`
    );

    return {
      ...archive,
      archiveRootId: root.id,
      archiveThreadId: thread.id
    };
}

// ============================================================
// INDEPENDENT ARCHIVE QUEUE
// ============================================================
//
// Archives never hold the normal ticket lifecycle queue.
// This allows tickets to reopen without waiting for files.
//
// ============================================================

async function archiveTicket(channel, entry) {
 const running =
  archiveJobs.get(channel.id);

    if (running) {
      return running;
    }

    const state = {
      ...entry.state
    };

    const job = queuedArchive(
       channel.id,
       () => archiveWorker(
         () => buildTicketArchive(
           channel,
           state
         )
       )
    );

    archiveJobs.set(
       channel.id,
       job
    );

    try {
      return await job;

    } finally {
        if (
          archiveJobs.get(channel.id) === job
        ){
          archiveJobs.delete(channel.id);
        }
    }
}

async function commitArchive(
 channel,
 entry,
 archive
){
 entry.state.archiveRootId =
   archive.archiveRootId;

    entry.state.archiveThreadId =
     archive.archiveThreadId;

    entry.state.transcriptUrl =
     archive.url;

    entry.state.archiveSnapshot =
     archive.snapshot;

    await saveState(
       channel,
       entry
    );
}

// ============================================================
// AUTOMATIC BACKGROUND ARCHIVING
// ============================================================

function cancelArchiveTimer(id) {
 const timer =
  archiveTimers.get(id);

    if (timer) {
      clearTimeout(timer);
    }

    archiveTimers.delete(id);
}

function scheduleArchive(
 channel,
 attempt = 1,
 delay = 1500
){
 cancelArchiveTimer(channel.id);

    if (
  deletingTickets.has(channel.id)
){
  return;
}

const timer = setTimeout(
 async () => {
  archiveTimers.delete(
     channel.id
  );

  const entry =
   tickets.get(channel.id);

  if (
    !entry ||
    entry.state.deleted ||
    entry.state.status !== "closed" ||
    deletingTickets.has(channel.id)
  ){
    return;
  }

  const revision =
   entry.state.revision;

  try {
    const archive =
     await archiveTicket(
        channel,
        entry
     );

   const latest = (await allMessages(channel)).filter(shouldArchiveMessage);
   await queuedTicket(
    channel.id,

     async () => {
      const current =
       tickets.get(channel.id);

      if (
        !current ||
        current.state.deleted ||
        current.state.status !== "closed" ||
        current.state.revision !== revision ||
        deletingTickets.has(channel.id)
      ){
        return;
      }



           if (
             snapshotHash(
                latest,
                current.state
             ) !== archive.snapshot
           ){
             scheduleArchive(
                channel,
                1,
                1500
             );

                return;
           }

           await commitArchive(
              channel,
              current,
              archive
           );
       }
  );

 } catch (error) {
   if (isMissing(error)) return;

  console.error(
     `[ARCHIVE] Attempt ${attempt}:`,
     error.message
  );

  if (attempt < ARCHIVE_RETRIES) {
    scheduleArchive(
       channel,
       attempt + 1,
       Math.min(
         15000 * attempt,
         120000
       )
    );

  } else {
    await reportError(
       channel.guild,
       "Automatic archive needs attention",
       error,
       entry.state
    );
  }
  }
},
delay
    );

    archiveTimers.set(
       channel.id,
       timer
    );
}

// ============================================================
// CLAIM
// ============================================================

async function claim(
 context,
 channel,
 entry,
 force = false
){
 const member =
   await getMember(context);

    const state =
     entry.state;

    if (isChuppy(state) && !CHUPPY_IDS.includes(member.id)) return privateReply(context,"Only Chuppy sellers can claim this ticket.");
    if (force && !isOwner(member)) {
      return privateReply(
         context,
         "Only owners can force-claim tickets."
      );
    }

    if (
      !force &&
      !canClaim(member, state)
    ){
      return privateReply(
         context,
         "You cannot claim this ticket."
      );
    }

    if (state.status !== "open") {
      return privateReply(
         context,
         "Reopen this ticket first."
      );
    }

    if (state.claimedBy === member.id) {
      return privateReply(
         context,
         "You already claimed this ticket."
      );
    }
if (state.claimedBy && !force) {
  return privateReply(
     context,
     "This ticket is already claimed."
  );
}

const previous = {
  ...state
};

if (state.sellerName === "up-for-grabs") {
 const seller = Object.keys(SELLER_IDS).find(name => SELLER_IDS[name] === member.id);
 if ((!seller && !CHUPPY_IDS.includes(member.id)) || !eligibleGrabSellers(state).includes(member.id)) return privateReply(context,"Only eligible registered sellers can claim this ticket.");
 const shared = CHUPPY_IDS.includes(member.id);
 const name = shared ? "Chuppy" : seller;
 await transferSellerRoute(channel,entry,{panel:shared?"duo":seller==="Jay"?"jay":"other",sellerId:shared?SELLER_IDS.minitwxn:member.id,sellerName:name,claimedBy:member.id},name);
} else {
state.claimedBy = member.id;
state.revision++;

try {
  await applyPermissions(
     channel,
     state
  );

    await saveState(
       channel,
       entry
    );

} catch (error) {
  Object.assign(
     state,
     previous
  );

    await applyPermissions(
      channel,
      state
    ).catch(console.error);

    throw error;
}

}

await removeInvocation(context);

await updateControls(
   channel,
   state
);

await channel.send(customerTicketPayload({
 embeds: [
  whiteEmbed(
   "Ticket Claimed",

         `Claimed by <@${member.id}>.`
     )
     ],

      allowedMentions: NONE
    })).catch(error => {
      void reportError(
         channel.guild,
         "Claim notification",
         error,
         state
      );
    });

    if (context.kind !== "prefix") {
      await privateReply(
         context,
         "Ticket claimed."
      );
    }
}

// ============================================================
// FAST CLOSE
// ============================================================

async function closeTicket(
 context,
 channel,
 entry,
 reason
){
 const member =
   await getMember(context);

    const state =
     entry.state;

    if (!canManage(member, state)) {
      return privateReply(
         context,
         "You cannot close this ticket."
      );
    }

    if (state.status === "closed") {
      await ensureClosedControls(
        channel,
        entry
      ).catch(error => {
        void reportError(
           channel.guild,
           "Repair closed controls",
           error,
           state
        );
    });

    scheduleArchive(channel);

    await removeInvocation(context);

    return privateReply(
       context,
       "This ticket is already closed."
    );
}

const previous = {
  ...state
};

state.status = "closed";

state.closeReason = String(
  reason ||
  "No further action required."
).slice(0, 500);

state.closedAt =
 new Date().toISOString();

state.closeControlMessageId = null;
state.archiveSnapshot = null;
state.revision++;

// Only permissions and durable metadata are required
// to close the ticket. No file downloads occur here.

try {
  await applyPermissions(
     channel,
     state
  );

    await saveState(
       channel,
       entry
    );

} catch (error) {
  Object.assign(
     state,
     previous
  );

    await applyPermissions(
      channel,
      state
    ).catch(console.error);
        throw error;
    }

    scheduleRename(channel);

    await removeInvocation(context);

    if (context.kind !== "prefix") {
      await privateReply(
         context,
         "Ticket closed."
      );
    }

    try {
      await ensureClosedControls(
         channel,
         entry,
         member.id
      );

        await updateControls(
           channel,
           state
        );

    } catch (error) {
      void reportError(
         channel.guild,
         "Closed ticket controls",
         error,
         state
      );
    }

    // Rename and archive independently.

    scheduleRename(channel);

    scheduleArchive(
       channel,
       1,
       1500
    );

    console.log(
       `[TICKETS] Closed #${state.number}.`
    );
}

// ============================================================
// REOPEN
// ============================================================

async function reopenTicket(
 context,
 channel,
 entry
){
 const member =
   await getMember(context);

 const state =
  entry.state;

 if (!canManage(member, state)) {
   return privateReply(
      context,
      "You cannot reopen this ticket."
   );
 }

 if (
   deletingTickets.has(channel.id)
 ){
   return privateReply(
      context,
      "This ticket is being finalized."
   );
 }

 if (state.status !== "closed") {
   return privateReply(
      context,
      "This ticket is already open."
   );
 }

 const previous = {
   ...state
 };

 state.status = "open";
 state.closedAt = null;
 state.archiveSnapshot = null;
 state.revision++;

 try {
   await applyPermissions(
      channel,
      state
   );

  await saveState(
     channel,
     entry
  );

 } catch (error) {
    Object.assign(
       state,
       previous
    );

    await applyPermissions(
      channel,
      state
    ).catch(console.error);

    throw error;
}

cancelArchiveTimer(
   channel.id
);

await removeInvocation(context);

await clearClosedControls(
   channel,
   state
);

state.closeControlMessageId = null;

await saveState(
  channel,
  entry
).catch(error => {
  void reportError(
     channel.guild,
     "Reopened ticket controls",
     error,
     state
  );
});

await updateControls(
   channel,
   state
);

await channel.send(customerTicketPayload({
 embeds: [
  whiteEmbed(
   "Ticket Reopened",

             `Reopened by <@${member.id}>.`
         )
    ],

  allowedMentions: NONE
})).catch(console.error);
    scheduleRename(channel);

    if (context.kind !== "prefix") {
      await privateReply(
         context,
         "Ticket reopened."
      );
    }
}

// ============================================================
// MANUAL SAVELOG
// ============================================================

async function saveLog(
 context,
 channel,
 entry
){
 const member =
   await getMember(context);

    if (
      !isOwner(member) &&
      !isAdmin(member) &&
      !canManage(
         member,
         entry.state
      )
    ){
      return privateReply(
         context,
         "You cannot save this ticket."
      );
    }

    if (
      entry.state.status !== "closed"
    ){
      return privateReply(
         context,
         "Close this ticket first."
      );
    }

    await removeInvocation(context);

    scheduleArchive(
       channel,
       1,
       0
    );
    await privateReply(
     context,

         "The ticket archive has been queued. Existing saved files will be reused."
    );
}

// ============================================================
// FREEZE BEFORE DELETION
// ============================================================

async function freezeTicket(
 channel,
 state
){
 const overwrites =
   await permissions(
      channel.guild,
      state
   );

    for (const overwrite of overwrites) {
     if (
       overwrite.id ===
       channel.client.user.id
     ){
       continue;
     }

         overwrite.allow = (
            overwrite.allow || []
         ).filter(
            permission =>
             !WRITE_PERMISSIONS.includes(
               permission
             )
         );

         overwrite.deny = [
            ...new Set([
               ...(overwrite.deny || []),
               ...WRITE_PERMISSIONS
            ])
         ];
    }

    await channel.permissionOverwrites.set(
     overwrites,

         "Finalize private ticket archive"
    );
}

// ============================================================
// DELETE WITH ARCHIVE PROTECTION
// ============================================================

async function deleteTicket(
 context,
 channel,
 entry
){
 const member =
   await getMember(context);

 const state =
  entry.state;

 if (!canDelete(member, state)) {
   return privateReply(
     context,

          state.status !== "closed" &&
          canManage(member, state)

           ? "Close this ticket first."

           : "You cannot delete this ticket."
     );
 }

 if (deletingTickets.has(channel.id)) {
   return privateReply(
      context,
      "This ticket is already being finalized."
   );
 }

 deletingTickets.add(
    channel.id
 );

 cancelArchiveTimer(
    channel.id
 );

 await removeInvocation(context);

 await privateReply(context, "Finalizing the ticket archive.").catch(() => {});

 let deleted = false;
 let archive = null;
 let logs = null;
 let archiveVerified = false;
 let stage = "Freeze ticket permissions";
 console.log(`[TICKETS] Delete requested for #${state.number}`);

 try {
await freezeTicket(
   channel,
   state
);

stage = "Save or reuse ticket archive";
archive = null;

for (
 let attempt = 1;
 attempt <= 3;
 attempt++
){
 archive =
   await archiveTicket(
      channel,
      entry
   );

    const latest = (
       await allMessages(channel)
    ).filter(
       shouldArchiveMessage
    );

    if (
      snapshotHash(
         latest,
         state
      ) === archive.snapshot
    ){
      break;
    }

    archive = null;
}

if (!archive) {
  throw new Error(
     "Ticket changed while archiving."
  );
}

stage = "Save archive metadata";
await commitArchive(
   channel,
   entry,
   archive
);

stage = "Check private log channel permissions";
logs =
  await textChannel(
     channel.guild,
     IDS.logs,
     "Ticket logs"
  );
logs =
  await validateArchiveChannel(
     channel.guild,
     logs
  );

stage = "Verify saved transcript and attachments";
if (
  !(await verifyCompletedArchive(
     channel.guild,
     archive,
     true
  ))
){
  throw new Error(
     "Archive verification failed."
  );
}

stage = "Check for new ticket messages";
const finalMessages = (
   await allMessages(channel)
).filter(
   shouldArchiveMessage
);

if (
  snapshotHash(
     finalMessages,
     state
  ) !== archive.snapshot
){
  throw new Error(
     "New messages detected before deletion."
  );
}

// Only delete after the final archive is verified.

stage = "Delete Discord channel";
archiveVerified = true;
try {
 await channel.delete(`Ticket deleted by ${member.id}; archive verified`);
} catch (error) {
 if (Number(error.code) !== 10003) throw error;
 // Discord confirms the ticket channel no longer exists.
}

deleted = true;

state.deleted = true;

await saveState(
  channel,
  entry
).catch(error => {
  void reportError(
   channel.guild,
   "Save deleted ticket metadata",
   error,
   state
   );
 });

 const root =
  await logs.messages.fetch(
    archive.archiveRootId
  ).catch(() => null);

 if (root) {
   const payload =
     archiveRootPayload(
        state,
        archive
     );

     payload.embeds[0].addFields({
       name: "Ticket Status",
       value:
         "Deleted • Archive preserved"
     });

     await editArchiveRoot(root, payload)
      .catch(console.error);
 }

 const thread =
  await channel.guild.channels.fetch(
    archive.archiveThreadId
  ).catch(() => null);

 if (thread?.isThread()) {
   await thread.setArchived(true)
     .catch(console.error);
 }

 console.log(
    `[TICKETS] Deleted #${state.number} after archive verification.`
 );

 await privateReply(
    context,
    `Ticket #${numberText(state.number)} was archived and deleted.`
 );

} catch (error) {
  console.error(`[TICKETS] Delete #${state.number} failed at ${stage}:`, error);
  if (!deleted && Number(error.code) === 10003) {
    // Confirm the missing channel is the ticket, not the archive.
    const missing = await channel.guild.channels.fetch(channel.id, {force:true}).then(c => !c, e => Number(e.code) === 10003);
    if (missing) {
      deleted = true;
      state.deleted = true;
      await saveState(channel, entry).catch(console.error);
      if (archiveVerified && archive && logs) {
        const root = await logs.messages.fetch(archive.archiveRootId).catch(() => null);
        if (root) { const payload = archiveRootPayload(state, archive); payload.embeds[0].addFields({name:"Ticket Status",value:"Deleted • Archive preserved"}); await editArchiveRoot(root, payload).catch(console.error); }
      } else {
        await reportError(channel.guild, "Ticket channel already missing; archive not verified during deletion", error, state).catch(console.error);
      }
      await privateReply(context, archiveVerified ? "Ticket already deleted; archive preserved." : "Ticket channel no longer exists. Check the private archive.").catch(() => {});
    }
  }
  if (!deleted) {
    await applyPermissions(
      channel,
      state
    ).catch(console.error);

     // Report immediately, independent of the interaction token or log permissions.
     void reportError(channel.guild, `Ticket deletion postponed (${stage})`, error, state);
     await privateReply(context,
       `Deletion postponed; original ticket retained.\n**Failed step:** ${stage}\n**Error:** ${safe(error?.message || error, 700)}${error?.code ? ` (code ${safe(error.code, 50)})` : ""}`
     ).catch(replyError => console.error("[DELETE REPLY]", replyError));
        }

    } finally {
      deletingTickets.delete(
         channel.id
      );

        if (!deleted) {
          scheduleArchive(
             channel,
             1,
             15000
          );
        }
    }
}

// ============================================================
// HISTORICAL TRANSCRIPT RECOVERY
// ============================================================

function decodeTranscriptUrl(value) {
  return String(value || "")
   .replace(/&amp;/g, "&")
   .replace(/&#38;/g, "&")
   .replace(/&#x26;/gi, "&")
   .replace(/&quot;/g, '"')
   .replace(/&#39;/g, "'");
}

function extractOldAttachments(html) {
 const results = new Map();

    const pattern =
     /(?:href|src)\s*=\s*["']([^"']+)["']/gi;

    for (const match of html.matchAll(pattern)) {
     const value =
       decodeTranscriptUrl(match[1]);

        const url =
         discordAttachmentUrl(value);

        if (!url) continue;
        const parts =
         url.pathname.split("/");

        const channelId = parts[2];
        const attachmentId = parts[3];

        let name;

        try {
          name = decodeURIComponent(
             parts.slice(4).join("/")
          );

        } catch {
          name = "attachment";
        }

        if (
          !/\.(png|jpe?g|gif|webp|avif)$/i.test(name)
        ){
          continue;
        }

        results.set(
           attachmentId,
           {
             channelId,
             attachmentId,
             name,
             url: value
           }
        );
    }

    return [...results.values()];
}

function extractEmbeddedImages(html) {
 const results = new Map();

 const pattern =
   /<img\b[^>]*\bsrc\s*=\s*["']data:(image\/(?:png|jpeg|gif|webp|avif));base64,([A-Za-z0-9+/=\s]+)["'][^>]*>/gi;

    for (const match of html.matchAll(pattern)) {
     try {
       const buffer =
         Buffer.from(
            match[2],
            "base64"
         );

         const mime =
          imageMime(buffer);

         if (!mime) continue;

         const checksum =
          hash(buffer);

         const alt = match[0].match(
            /\balt=["']([^"']+)["']/i
         );

         const name = alt
          ? safeFilename(
              decodeTranscriptUrl(
                alt[1]
              )
            )
          : `image-${checksum.slice(0, 12)}.${imageExtension(mime)}`;

         results.set(
            checksum,
            {
              buffer,
              name,
              checksum
            }
         );

        } catch {
          // Ignore malformed image data.
        }
    }

    return [...results.values()];
}

async function recoverOldImage(
 guild,
 old,
 indexes
){
 if (!indexes.has(old.channelId)) {
   const result = new Map();

        const channel =
         await guild.channels.fetch(
           old.channelId
         ).catch(() => null);

        if (
          channel?.guild?.id === guild.id &&
          channel?.messages &&
          parseTicketName(channel.name)
        ){
        await scan(channel, message => {
          for (
            const attachment of
            message.attachments.values()
          ){
            result.set(
               attachment.id,
               {
                 message,
                 attachment
               }
            );
          }
        });
    }

    indexes.set(
       old.channelId,
       result
    );
}

const original =
 indexes.get(old.channelId)
   ?.get(old.attachmentId);

if (original) {
  return downloadMessageAttachment(
     original.message,
     original.attachment
  );
}

let lastError;

for (
 let attempt = 1;
 attempt <= 3;
 attempt++
){
 try {
   const buffer =
     await downloadTranscriptFile(
        originalCdnUrl(old.url) ||
        old.url
     );

        if (!imageMime(buffer)) {
          throw new Error(
             "Invalid historical image."
          );
        }

        return buffer;
        } catch (error) {
          lastError = error;

            if (attempt < 3) {
              await sleep(
                 1500 * attempt
              );
            }
        }
    }

    throw lastError ||
     new Error(
        "Original image unavailable."
     );
}

// ============================================================
// EASTERN DATE FILTER
// ============================================================

const easternFormatter =
 new Intl.DateTimeFormat(
    "en-US",
    {
      timeZone: "America/New_York",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }
 );

function easternDate(value) {
 const date = new Date(value);

    if (
      Number.isNaN(date.getTime())
    ){
      return null;
    }

    const parts = Object.fromEntries(
       easternFormatter
        .formatToParts(date)
        .map(
          part => [
            part.type,
            part.value
          ]
        )
    );

    return (
         `${parts.year}-${parts.month}-${parts.day}`
    );
}

function parseRecoveryFilter(message) {
 let value = message.content
   .trim()
   .split(/\s+/)
   .slice(1)
   .join(" ")
   .trim();

    if (!value) {
      return {
        type: "all",
        value: null
      };
    }

    if (/^#?\d+$/.test(value)) {
      const number = Number(
         value.replace(/^#/, "")
      );

         if (
           !Number.isSafeInteger(number) ||
           number < 1
         ){
           return null;
         }

         return {
           type: "ticket",
           value: number
         };
    }

    const short = value.match(
       /^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/
    );

    if (short) {
      const year =
        short[3].length === 2
         ? `20${short[3]}`
         : short[3];

         value =
          `${year}-` +
          `${short[1].padStart(2, "0")}-` +
          `${short[2].padStart(2, "0")}`;
    }

    if (
     /^\d{4}-\d{2}-\d{2}$/.test(value)
    ){
     const date = new Date(
        `${value}T12:00:00Z`
     );

        if (
          Number.isNaN(date.getTime()) ||
          date.toISOString().slice(0, 10) !==
             value
        ){
          return null;
        }

        return {
          type: "date",
          value
        };
    }

    return null;
}

function transcriptMatchesDate(
 html,
 target
){
 const timestamps = html.match(
   /\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z/g
 ) || [];

    return timestamps.some(
       timestamp =>
         easternDate(timestamp) === target
    );
}

// ============================================================
// RECOVER LOGS
// ============================================================

async function recoverLogs(message) {
 const context =
  message.interaction || messageContext(message);

    const member =
     await getMember(context);

    if (
      !isOwner(member) &&
      !isAdmin(member)
    ){
      return privateReply(
         context,
         "Only owners and admins can recover logs."
    );
}

if (
  message.channel.id !== IDS.logs
){
  return privateReply(
     context,
     `Use this command in <#${IDS.logs}>.`
  );
}

if (recoveryRunning) {
  return privateReply(
     context,
     "Recovery is already running."
  );
}

const filter =
 parseRecoveryFilter(message);

if (!filter) {
  return privateReply(
    context,

         "**Recovery Commands**\n\n" +

         "`,recoverlogs`\n" +
         "`,recoverlogs 779`\n" +
         "`,recoverlogs 11/18/26`\n" +
         "`,recoverlogs 2026-11-18`"
    );
}

recoveryRunning = true;

const guild = message.guild;

const counts = {
  checked: 0,
  matched: 0,
  recovered: 0,
  skipped: 0,
  unavailable: 0,
  errors: 0,
  existing: 0
};

let status = null;

const failed = new Set();
const indexes = new Map();
const searchLabel =
 filter.type === "all"

  ? "All tickets"

  : filter.type === "ticket"

    ? `Ticket #${numberText(filter.value)}`

    : `${filter.value} (Eastern Time)`;

async function progress(finished = false) {
 if (!status) return;

 await status.edit({
  embeds: [
   whiteEmbed(
    finished
      ? "Ticket Recovery Finished"
      : "Recovering Ticket Archives",

     `**Search:** ${searchLabel}\n\n` +

     `**Transcripts Checked:** ${counts.checked}\n` +

     `**Matching Transcripts:** ${counts.matched}\n` +

     `**Recovered Images:** ${counts.recovered}\n` +

     `**Already Saved:** ${counts.skipped}\n` +

     `**Unavailable:** ${counts.unavailable}\n` +

     `**Errors:** ${counts.errors}\n` +

     `**Existing Tickets Saved:** ${counts.existing}\n\n` +

     (
      finished
        ? "Original logs have been preserved."
        : "Checking available original files."
     )+

     (
         finished && failed.size

          ? "\n\n**Unavailable Files:**\n" +

           [...failed]
             .slice(0, 8)
             .map(
               name =>
                 `• ${safe(name, 100)}`
                     )
                     .join("\n")

                  : ""
              )
          )
     ],

      allowedMentions: NONE
    }).catch(() => {});
}

try {
  const logs =
   await validateArchiveChannel(
      guild,
      message.channel
   );

    await init(guild);

    status = await logs.send({
     embeds: [
       whiteEmbed(
        "Recovering Ticket Archives",

              `**Search:** ${searchLabel}\n\n` +

              "Previously saved files will be reused."
          )
     ],

      allowedMentions: NONE
    });

    await removeInvocation(context);

    // Recover existing closed tickets first.

    await guild.channels.fetch();

    for (
     const channel of
     guild.channels.cache.values()
    ){
     if (
       channel.type !== ChannelType.GuildText
     ){
       continue;
     }

     if (
       !parseTicketName(channel.name) &&
       !tickets.has(channel.id)
){
  continue;
}

try {
  const entry =
   await queuedTicket(
      channel.id,
      () => loadState(channel)
   );

 if (
   !entry ||
   entry.state.status !== "closed" ||
   deletingTickets.has(channel.id)
 ){
   continue;
 }

 if (
   filter.type === "ticket" &&
   entry.state.number !== filter.value
 ){
   continue;
 }

 if (filter.type === "date") {
   const messages =
     await allMessages(channel);

     if (
       !messages.some(
          item =>
            easternDate(
              item.createdAt
            ) === filter.value
       )
     ){
       continue;
     }
 }

 const revision =
  entry.state.revision;

 const archive =
  await archiveTicket(
     channel,
     entry
  );

 await queuedTicket(
  channel.id,
             async () => {
               if (
                 entry.state.status === "closed" &&
                 entry.state.revision === revision &&
                 !entry.state.deleted &&
                 !deletingTickets.has(channel.id)
               ){
                 await commitArchive(
                    channel,
                    entry,
                    archive
                 );
               }
             }
        );

        counts.existing++;

    } catch (error) {
      counts.errors++;

        console.error(
           "[RECOVERY LIVE TICKET]",
           error.message
        );
    }

    await progress();
}

// Find historical HTML transcripts in the
// original private logs channel.

await scan(logs, async log => {
 if (
   log.author.id !==
   guild.client.user.id
 ){
   return;
 }

    for (
     const file of
     log.attachments.values()
    ){
     const filename =
       file.name || "";

        const match = filename.match(
           /^(?:recovered-)*transcript-([a-z-]+)-(\d+)(?:-\d+)?(?:-part-\d+)?\.html$/i
        );

        if (!match) continue;
const number =
 Number(match[2]);

if (
  filter.type === "ticket" &&
  number !== filter.value
){
  continue;
}

counts.checked++;

try {
  const buffer =
   await downloadMessageAttachment(
      log,
      file
   );

 const html =
  buffer.toString("utf8");

 if (
   filter.type === "date" &&
   !transcriptMatchesDate(
      html,
      filter.value
   )
 ){
   continue;
 }

 const linked =
  extractOldAttachments(html);

 const embedded =
  extractEmbeddedImages(html);

 if (
   !linked.length &&
   !embedded.length
 ){
   continue;
 }

 counts.matched++;

 const saved = [
    ...tickets.values()
 ].find(
    entry =>
      entry.state.number === number
 );
let historicalType =
  match[1].toLowerCase();

if (
  historicalType === "cash-out"
){
  historicalType = "cashout";
}

if (
  historicalType === "purchasing"
){
  historicalType = "purchase";
}

if (!TYPES[historicalType]) {
  historicalType = "support";
}

const state = saved

 ? { ...saved.state }

 :{
      channelId:
       `historical-${number}`,

      number,

      type:
       historicalType,

      ownerId: null,
      claimedBy: null,

      status: "closed",

      closeReason:
       "Recovered historical transcript.",

    archiveRootId: null,
    archiveThreadId: null
  };

await queuedArchive(
 state.channelId,

 () => archiveWorker(
   async () => {
     await validateArchiveChannel(
        guild,
        logs
     );
const { thread } =
 await getArchiveThread(
    logs,
    state
 );

const catalog =
 await buildArchiveCatalog(
    logs,
    thread,
    state
 );

await loadLegacyHashes(
   catalog
);

let added = 0;

// Recover embedded copies first.
// Linked copies with identical bytes
// will then be skipped.

for (const image of embedded) {
 if (
   catalog.hashes.has(
      image.checksum
   )
 ){
   counts.skipped++;
   continue;
 }

 try {
   await archiveOriginalFile(
      thread,
      catalog,
      state,
      image.buffer,
      image.name,
      `hash-${image.checksum}`
   );

  counts.recovered++;
  added++;

 } catch (error) {
   counts.errors++;
   failed.add(image.name);

  console.error(
     "[RECOVERY EMBEDDED]",
     error.message
  );
    }
}

for (const old of linked) {
 if (
   catalog.files.has(
      old.attachmentId
   )
 ){
   counts.skipped++;
   continue;
 }

    try {
      const image =
       await recoverOldImage(
          guild,
          old,
          indexes
       );

        if (!imageMime(image)) {
          throw new Error(
             "Invalid image."
          );
        }

        if (
          catalog.hashes.has(
             hash(image)
          )
        ){
          counts.skipped++;
          continue;
        }

        await archiveOriginalFile(
           thread,
           catalog,
           state,
           image,
           old.name,
           old.attachmentId
        );

        counts.recovered++;
        added++;

    } catch (error) {
      counts.unavailable++;
      failed.add(old.name);

        console.warn(
         "[RECOVERY LINKED]",
                                     error.message
                                );
                            }
                        }

                        if (added) {
                          await thread.send({
                            embeds: [
                             whiteEmbed(
                              "Historical Image Recovery",

                                      `**Ticket:** #${numberText(number)}\n` +

                                      `**New Images:** ${added}\n\n` +

                                      `[Original Transcript](${log.url})\n\n` +

                                       "Original logs have been preserved."
                                     ).setTimestamp()
                                ],

                              allowedMentions: NONE
                            });
                        }
                    }
                )
           );

       } catch (error) {
         counts.errors++;

           console.error(
              "[RECOVERY HTML]",
              error.message
           );
       }

       if (
         counts.checked % 10 === 0 ||
         filter.type === "ticket"
       ){
         await progress();
       }
   }
 });

 await progress(true);

} catch (error) {
  await reportError(
     guild,
     "Historical recovery",
     error
  );
     if (status) {
       await status.edit({
         embeds: [
          whiteEmbed(
            "Recovery Paused",

                   "Previously saved files have been retained. Check the private reports before retrying."
               )
          ],

           allowedMentions: NONE
         }).catch(() => {});
     }

    } finally {
      recoveryRunning = false;
    }
}

// ============================================================
// RESTORE EXISTING TICKETS
// ============================================================

async function syncExistingTickets(guild) {
 await init(guild);
 await guild.channels.fetch();
 for (const category of guild.channels.cache.values()) {
   if (category.type === ChannelType.GuildCategory && category.name === 'Chuppy Tickets' && category.permissionOverwrites.cache.has('1528156802884305018')) {
     await category.permissionOverwrites.delete('1528156802884305018', 'Restore private Chuppy team').catch(error => console.error('[CHUPPY PRIVACY]', error.message));
   }
 }

    for (
     const channel of
     guild.channels.cache.values()
    ){
     if (
       channel.type !== ChannelType.GuildText
     ){
       continue;
     }

     if (
       !parseTicketName(channel.name) &&
       !tickets.has(channel.id)
     ){
       continue;
     }

     try {
       await queuedTicket(
        channel.id,

          async () => {
           const entry =
            await loadState(channel);

               if (
                    !entry ||
                    entry.state.deleted
                  ){
                    return;
                  }

                  await applyPermissions(
                     channel,
                     entry.state
                  );

                  await updateControls(
                     channel,
                     entry.state
                  );

                  if (
                    entry.state.status === "closed"
                  ){
                    await ensureClosedControls(
                       channel,
                       entry
                    );

                      // Resume unfinished archives after restart.
                      // Completed archives are reused.

                      scheduleArchive(
                         channel,
                         1,
                         3000
                      );
                  }

                  scheduleRename(channel);
              }
         );

        } catch (error) {
          console.error(
             `[RESTORE] ${channel.name}:`,
             error.message
          );
        }
    }
}

// ============================================================
// /TICKETPANEL
// ============================================================

async function routedCategory(guild,seller) {
 const name = seller === 'Chuppy' ? 'Chuppy Tickets' : seller === 'up-for-grabs' ? 'Up for Grabs' : ticketSlug(seller,'unassigned') + '-tickets';
 await guild.channels.fetch();
 return guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name===name) || guild.channels.create({name,type:ChannelType.GuildCategory,permissionOverwrites:[{id:guild.id,deny:[P.ViewChannel]},{id:guild.client.user.id,allow:BOT_PERMISSIONS},...(seller === 'Chuppy' ? CHUPPY_IDS.map(id=>({id,type:OverwriteType.Member,allow:FULL})) : VERIFICATION_STAFF_ROLES.filter(id=>guild.roles.cache.has(id)).map(id=>({id,allow:FULL})))]});
}
async function staffTicketCategory(guild,type) {
 const name = STAFF_TICKET_TYPES[type];
 if (!name) throw new TicketUserError('Invalid support ticket type.');
 await guild.channels.fetch();
 const permissionOverwrites = [{id:guild.id,type:OverwriteType.Role,deny:[P.ViewChannel]},{id:guild.client.user.id,type:OverwriteType.Member,allow:BOT_PERMISSIONS},...STAFF_TICKET_ROLES.filter(id=>guild.roles.cache.has(id)).map(id=>({id,type:OverwriteType.Role,allow:FULL}))];
 const existing = guild.channels.cache.find(c=>c.type===ChannelType.GuildCategory && c.name===name);
 if (existing) return existing;
 return guild.channels.create({name,type:ChannelType.GuildCategory,permissionOverwrites});
}
function routeMenu(panel) {
 if (panel === 'staff') return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('chuppys_ticket_route:staff').setPlaceholder('How can we help?').addOptions(Object.entries(STAFF_TICKET_TYPES).map(([value,label])=>({value,label}))));
 return new ActionRowBuilder().addComponents(new StringSelectMenuBuilder().setCustomId('chuppys_ticket_route:'+panel).setPlaceholder('Which seller?').addOptions(SELLERS[panel].map((label,i)=>({label,value:String(i)}))));
}
async function panelCommand(interaction) {
 if (!interaction.memberPermissions?.has(P.ManageGuild)) return reply(interaction,'Manage Server permission is required.');
 await interaction.deferReply({flags:EPHEMERAL});
 for (const [panel,id] of Object.entries(PANEL_CHANNELS)) {
  const channel=await textChannel(interaction.guild,id,'Ticket panel');
  const payload=customerTicketPayload({embeds:[whiteEmbed({other:'Market Tickets',duo:'Chuppy Tickets',jay:'Jays Tickets',staff:'Support Tickets'}[panel],panel==='staff'?'Choose an option to open a private ticket.':'Choose your seller to open a private ticket.')],components:[routeMenu(panel)],allowedMentions:NONE});
  const messages=await channel.messages.fetch({limit:100});
  const existing=messages.find(m=>m.author.id===interaction.client.user.id && m.components.some(row=>row.components.some(c=>SELECT_IDS.has(c.customId)||c.customId==='chuppys_ticket_route:'+panel)));
  if(existing) await existing.edit({...payload,attachments:[]}); else await channel.send(payload);
 }
 return reply(interaction,'All four ticket panels updated.');
}
async function routedInteraction(i) {
 const [kind,panel,index,type]=i.customId.split(':');
 if (panel === 'staff') {
  if (kind !== 'chuppys_ticket_route' || !i.isStringSelectMenu() || i.channelId !== PANEL_CHANNELS.staff) throw new TicketUserError('Invalid support panel.');
  const selected = i.values[0];
  if (!Object.hasOwn(STAFF_TICKET_TYPES,selected)) throw new TicketUserError('Invalid support ticket type.');
  await i.deferReply({flags:EPHEMERAL});
  const result = await createTicket(i,selected,[],{panel:'staff',sellerId:null,sellerName:null,item:i.user.username,details:TYPES[selected].description});
  return reply(i,result.existing?`You already have an open ticket: ${result.channel}`:`Your ticket is ready: ${result.channel}`);
 }
 if (!SELLERS[panel]) throw new TicketUserError('Invalid panel.');
 const n=panel==='duo'?0:kind==='chuppys_ticket_route'?Number(i.values[0]):Number(index);
 const seller=SELLERS[panel][n];
 if(!seller) throw new TicketUserError('Invalid seller.');
 if(kind==='chuppys_ticket_route' && panel!=='jay') return i.reply({flags:EPHEMERAL,content:panel==='duo'?'Purchase, cashout, highest bidder or proxy your item?':'Purchase or cashout?',components:[new ActionRowBuilder().addComponents(...['purchase','cashout',...(panel==='duo'?['bid','proxy']:[])].map(t=>{const b=new ButtonBuilder().setCustomId(`chuppys_ticket_kind:${panel}:${n}:${t}`).setLabel(t==='purchase'?'Purchase':t==='bid'?'Highest Bidder':t==='proxy'?'Proxy Your Item':'Cashout').setStyle(ButtonStyle.Secondary);if(panel==='duo')b.setEmoji({id:'1586180412114341918'});return b;}))]});
 if(type==='bid' && panel==='duo' && i.isButton()) return claimBidTicket(i);
 const chosen=panel==='jay'?'purchase':type;
 if(chosen==='proxy' && (panel!=='duo'||i.channelId!==PANEL_CHANNELS.duo)) throw new TicketUserError('Proxy selling is only available through Chuppy tickets.');
 if(!['purchase','cashout','proxy'].includes(chosen)) throw new TicketUserError('Invalid transaction.');
 const questions=chosen==='proxy'?['What items are you selling?','Desired selling price','Payment method','Roblox username']:[chosen==='cashout'?'What are you selling?':'What are you buying?','Payment method','Roblox username'];
 if(!i.isModalSubmit()) {
  const modal=new ModalBuilder().setCustomId(`chuppys_ticket_routedform:${panel}:${n}:${chosen}`).setTitle(panel==='jay'?'Jay • Digital Shop':chosen==='proxy'?'Proxy your item':'Transaction details');
  questions.forEach((q,j)=>modal.addComponents(new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId('answer_'+j).setLabel(q).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(250))));
  return i.showModal(modal);
 }
 await i.deferReply({flags:EPHEMERAL});
 const sellerId=panel==='duo'?SELLER_IDS.minitwxn:seller.startsWith('Not sure')?null:SELLER_IDS[seller]||process.env['TICKET_SELLER_'+seller.toUpperCase()+'_ID'];
 if(!seller.startsWith('Not sure') && (!sellerId || !await ticketMemberExists(i.guild,sellerId))) throw new TicketUserError('This seller is not configured. Please contact Ticket Support.');
 const details='**Seller:** '+seller+'\n**Transaction:** '+chosen+'\n\n'+questions.map((q,j)=>`**${q}**\n${safe(i.fields.getTextInputValue('answer_'+j),250)}`).join('\n\n');
 const result=await createTicket(i,chosen,[],{panel,sellerId,details,sellerName:seller.startsWith('Not sure')?'up-for-grabs':seller,item:i.fields.getTextInputValue('answer_0')});
 return reply(i,`Your ticket is ready: ${result.channel}`);
}
module.exports.openJay = i => routedInteraction(i);

// ============================================================
// SELECT MENU
// ============================================================

async function selectTicket(interaction) {
 const type = String(
   interaction.values?.[0] || ""
 ).toLowerCase();

    if (
      !TYPES[type] ||
      type === "verification" ||
      type === "unblacklist"
    ){
      return reply(
         interaction,
         "Please select a valid category."
      );
    }

    if (["purchase","cashout","proxy"].includes(type)) return reply(interaction,"Please use the new seller panel.");
    if (["application","question"].includes(type)) return reply(interaction,"Please use the Support Tickets panel.");
    if (TYPES[type].questions?.length) {
      return interaction.showModal(
         ticketForm(type)
      );
    }

    await interaction.deferReply({
      flags: EPHEMERAL
    });

    const result =
     await createTicket(
        interaction,
        type
     );

    return reply(
     interaction,

         result.existing

          ? `You already have an open ticket: ${result.channel}`

          : `Your ticket is ready: ${result.channel}`
    );
}

// ============================================================
// FORM SUBMISSION
// ============================================================

async function submitForm(interaction) {
 const type =
  interaction.customId.slice(
     FORM_PREFIX.length
  );

    if (["purchase","cashout","proxy"].includes(type)) return reply(interaction,"Please use the new seller panel.");
    if (["application","question"].includes(type)) return reply(interaction,"Please use the Support Tickets panel.");
    if (!TYPES[type]?.questions?.length) {
      return reply(
         interaction,
         "Invalid ticket form."
      );
    }

    const answers =
     TYPES[type].questions.map(
        (_, index) =>
          interaction.fields.getTextInputValue(
            `answer_${index}`
          )
     );

    await interaction.deferReply({
      flags: EPHEMERAL
    });

    const result =
     await createTicket(
        interaction,
        type,
        answers
     );

    return reply(
     interaction,

         result.existing

          ? `You already have an open ticket: ${result.channel}`

          : `Your ticket is ready: ${result.channel}`
    );
}

// ============================================================
// VERIFICATION BUTTON
// ============================================================

async function handleVerificationButton(interaction) {
  if (!interaction.inGuild() || interaction.channelId !== IDS.verify) return reply(interaction, `Please use the verification panel in <#${IDS.verify}>.`);
  await interaction.deferReply({flags:EPHEMERAL});
  const result = await openVerificationTicket(interaction);
  return reply(interaction, result.existing ? `You already have an open verification ticket: ${result.channel}` : `Your verification help ticket is ready: ${result.channel}`);
}

// ============================================================
// BUTTON ACTION DETECTION
// ============================================================

function actionFor(customId) {
 for (
   const [action, id] of
   Object.entries(BUTTONS)
 ){
   if (customId === id) {
     return action;
   }
 }

    if (
      customId.startsWith(
         "chuppys_ticket:"
      )
    ){
      const action =
         customId.slice(
            "chuppys_ticket:".length
         );

         if (
           [
             "claim",
             "close",
             "reopen",
             "delete"
           ].includes(action)
         ){
           return action;
         }
    }
    return null;
}

// ============================================================
// RUN TICKET ACTION
// ============================================================

async function transferSellerRoute(channel, entry, changes, categoryName) {
 const state = entry.state;
 const previous = {...state};
 const previousParent = channel.parentId;
 const target = await routedCategory(channel.guild, categoryName);
 Object.assign(state, changes, {revision: state.revision + 1});
 try {
  await channel.setParent(target.id, {lockPermissions:false, reason:"Ticket seller transfer"});
  await applyPermissions(channel,state);
  await saveState(channel,entry);
 } catch (error) {
  Object.assign(state,previous);
  await applyPermissions(channel,state).catch(console.error);
  await channel.setParent(previousParent,{lockPermissions:false}).catch(console.error);
  await saveState(channel,entry).catch(console.error);
  throw error;
 }
 await updateControls(channel,state);
 scheduleRename(channel);
}

async function openChuppyTicket(context,channel,entry) {
 const member = await getMember(context);
 if (!CHUPPY_IDS.includes(member.id) || !isChuppy(entry.state) || entry.state.status !== "open")
  return privateReply(context,"Only Chuppy sellers can release an active Chuppy ticket.");
 await transferSellerRoute(channel,entry,{panel:"other",sellerId:null,sellerName:"up-for-grabs",claimedBy:null},"up-for-grabs");
 await channel.send({embeds:[whiteEmbed("Up for Grabs","This ticket is now available for registered sellers to claim.")],allowedMentions:NONE}).catch(console.error);
 return privateReply(context,"Ticket moved to Up for Grabs.");
}

async function runTicketAction(
 context,
 channel,
 action,
 reason = ""
){
 if (
   deletingTickets.has(channel.id)
 ){
   return privateReply(
      context,
      "This ticket is being finalized."
   );
 }

    return queuedTicket(
     channel.id,

     async () => {
      const entry =
       await loadState(channel);

      if (!entry) {
        return privateReply(
           context,
           "This is not a recognized ticket."
        );
      }

      switch (action) {
       case "open": return openChuppyTicket(context,channel,entry);
       case "unclaim": {
        const member=await getMember(context);
        if (isChuppy(entry.state) ? !CHUPPY_IDS.includes(member.id) : !isVerificationStaff(member) && member.id!==entry.state.claimedBy) return privateReply(context,"You cannot unclaim this ticket.");
        const previous={...entry.state}; entry.state.claimedBy=null; entry.state.revision++;
        try {await applyPermissions(channel,entry.state); await saveState(channel,entry);} catch(e){Object.assign(entry.state,previous); await applyPermissions(channel,entry.state).catch(console.error); throw e;}
        await updateControls(channel,entry.state); return reply(context,"Ticket unclaimed.");
       }
       case "claim":
        return claim(
           context,
           channel,
           entry
        );

        case "forceclaim":
         return claim(
            context,
            channel,
            entry,
            true
         );

        case "close":
         return closeTicket(
                       context,
                       channel,
                       entry,
                       reason
                  );

                 case "reopen":
                  return reopenTicket(
                     context,
                     channel,
                     entry
                  );

                 case "delete":
                  return deleteTicket(
                     context,
                     channel,
                     entry
                  );

                 case "savelog":
                  return saveLog(
                     context,
                     channel,
                     entry
                  );
             }
         }
    );
}

// ============================================================
// BUTTON HANDLER
// ============================================================

async function handleButton(
 interaction,
 action
){
 const channel =
   interaction.channel;

    if (
      !channel ||
      channel.type !== ChannelType.GuildText
    ){
      return reply(
         interaction,
         "Use this button inside a ticket."
      );
    }

    if (action === "close") {
      if (
          !parseTicketName(channel.name) &&
          !tickets.has(channel.id)
        ){
          return reply(
             interaction,
             "This is not a recognized ticket."
          );
        }

        // Show modal immediately to prevent
        // Discord interaction timeout.

        return interaction.showModal(
           closeModal(channel.id)
        );
    }

    await interaction.deferReply({
      flags: EPHEMERAL
    });

    return runTicketAction(
       interaction,
       channel,
       action
    );
}

// ============================================================
// CLOSE FORM
// ============================================================

async function handleCloseForm(interaction) {
 const channelId =
  interaction.customId.slice(
     CLOSE_PREFIX.length
  );

    if (
      channelId !== interaction.channelId
    ){
      return reply(
         interaction,
         "This form belongs to another ticket."
      );
    }

    const reason =
     interaction.fields
       .getTextInputValue(
         "close_reason"
       )
       .trim();
    await interaction.deferReply({
      flags: EPHEMERAL
    });

    return runTicketAction(
       interaction,
       interaction.channel,
       "close",
       reason
    );
}

// ============================================================
// PREFIX COMMANDS
// ============================================================

async function handlePrefix(message) {
 if (
   !message.guild ||
   message.author.bot ||
   !message.content.startsWith(PREFIX)
 ){
   return;
 }

    const raw = message.content
     .slice(PREFIX.length)
     .trim();

    const commandName =
     raw.split(/\s+/, 1)[0] || "";

    const name =
     commandName.toLowerCase();

    if (!PREFIX_COMMANDS.has(name)) {
      return;
    }

    if (
      message.channel.type !==
      ChannelType.GuildText
    ){
      return;
    }

    if (name === "recoverlogs") {
      return recoverLogs(message);
    }

    if (
      !parseTicketName(
         message.channel.name
      ) &&
      !tickets.has(message.channel.id)
    ){
      return;
    }

    const reason = raw.slice(
      commandName.length
    ).trim().slice(0, 500);

    if (name === "claim" && message.author.id === SELLER_IDS.Jay) {
      const entry = await loadState(message.channel);
      if (!entry || entry.state.type !== "purchase" || entry.state.sellerName !== "up-for-grabs" || entry.state.panel !== "other") return;
    }
    return runTicketAction(
       messageContext(message),
       message.channel,
       name,
       reason
    );
}

// ============================================================
// INSTALL TICKET MODULE
// ============================================================

// Shared by the ticket event handlers and exported refreshStyling.
function correctGuild(guildId) {
  const configured = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  return Boolean(guildId && (!configured || guildId === configured));
}

function setupTickets(client) {
 const INSTALL_KEY = Symbol.for(
    "chuppys.tickets.singleHandler"
 );

    if (
      client[INSTALL_KEY] ||
      client.__chuppysTicketsInstalled
    ){
      console.warn(
         "[TICKETS] Handler already installed."
      );

        return;
    }

    client[INSTALL_KEY] = true;

    client.__chuppysTicketsInstalled =
     true;
    installBids(client);

    const vouchRenameTimer = setInterval(() => {
      for (const [id, entry] of tickets) {
        if (entry.state.deleted || !isTradingTicket(entry.state)) continue;
        const channel = client.channels.cache.get(id);
        if (!channel || !correctGuild(channel.guild.id)) continue;
        try {
          const status = require('./vouch-ledger').ticketStatus(channel.guild.id,id);
          if (status.records.length || channel.name.endsWith('-vouched')) scheduleRename(channel);
        } catch(error) { console.warn('[VOUCH RENAME]', error.message); }
      }
    }, 60000);
    vouchRenameTimer.unref();
    const seenMessages = new Set();
    const seenInteractions = new Set();

    function firstTime(set, id) {
     if (set.has(id)) {
       return false;
     }

        set.add(id);

        if (set.size > 5000) {
          set.delete(
             set.values().next().value
        );
    }

    return true;
}



// ==========================================================
// READY
// ==========================================================

let readyStarted = false;

async function onReady() {
 if (readyStarted) return;

    readyStarted = true;

    try {
      const guildId =
       process.env.DISCORD_GUILD_ID;

        if (!guildId) {
          throw new Error(
             "DISCORD_GUILD_ID is missing."
          );
        }

        const guild =
         await client.guilds.fetch(
            guildId
         );

        await init(guild);

        console.log(
           "[TICKETS] Ticket metadata loaded."
        );

        console.log(
           `[TICKETS] Next ticket: ${globalCounter + 1}`
        );

        void syncExistingTickets(
          guild
        ).catch(error => {
  console.error(
     "[RESTORE]",
     error
  );
});

for (
  const type of [
    "unblacklist"
  ]
){
  void category(
    guild,
    type
  ).catch(error => {
    console.error(
       `[CATEGORY] ${type}:`,
       error.message
    );
  });
}

console.log(
   "[TICKETS] All seven ticket types enabled."
);

console.log(
   "[TICKETS] Fast closing enabled."
);

console.log(
   "[ARCHIVE] Automatic archive on close enabled."
);

console.log(
   "[ARCHIVE] Independent background queue enabled."
);

console.log(
   "[ARCHIVE] One organized thread per ticket."
);

console.log(
   "[ARCHIVE] SHA256 deduplication enabled."
);

console.log(
   "[ARCHIVE] Original quality enabled."
);

console.log(
   "[ARCHIVE] Existing attachments reused."
);
        console.log(
           "[ARCHIVE] Automatic retries enabled."
        );

        console.log(
           "[ARCHIVE] Multipart file support enabled."
        );

        console.log(
           "[ARCHIVE] No fixed combined archive size limit."
        );

        console.log(
           "[ARCHIVE] Deletion protection enabled."
        );

        console.log(
           "[RECOVERY] Historical image recovery enabled."
        );

        console.log(
           "[VERIFY] Manual verification preserved."
        );

        console.log(
           "[TICKETS] Private error reporting enabled."
        );

        console.log(
           `[TICKETS] Logs: ${IDS.logs}`
        );

        console.log(
           `[TICKETS] Data: ${IDS.data}`
        );

        console.log(
           "[TICKETS] Chuppys ticket system ready."
        );

    } catch (error) {
      readyStarted = false;

        console.error(
           "[TICKETS] Startup:",
           error
        );
    }
}

client.once(
 Events.ClientReady,
 onReady
);

if (client.isReady()) {
  void onReady();
}

// ==========================================================
// PREFIX LISTENER
// ==========================================================

client.on(
 Events.MessageCreate,

     async message => {
      if (
        !message.guild ||
        message.author.bot ||
        !correctGuild(message.guild.id) ||
        !message.content.startsWith(PREFIX)
      ){
        return;
      }

      const name = message.content
       .slice(PREFIX.length)
       .trim()
       .split(/\s+/, 1)[0]
       ?.toLowerCase();

      // Enable the claim shortcut for Jay without re-enabling other legacy commands.
      if (name !== "claim" || message.author.id !== SELLER_IDS.Jay) {
        return;
      }

      if (
        !firstTime(
           seenMessages,
           message.id
        )
      ){
        return;
      }

      try {
        await handlePrefix(message);

      } catch (error) {
        // Never send raw technical errors
        // inside customer tickets.

          await handleFailure(
             messageContext(message),
             error
          );
      }
     }
);

// ==========================================================
// INTERACTION LISTENER
// ==========================================================

client.on(
 Events.InteractionCreate,

     async interaction => {
      if (
        interaction.guildId &&
        !correctGuild(interaction.guildId)
      ){
        return;
      }

         const routed = (interaction.isStringSelectMenu() || interaction.isButton() || interaction.isModalSubmit()) && /^chuppys_ticket_(route|kind|routedform):/.test(interaction.customId);
         const management = interaction.isChatInputCommand() && managementNames.includes(interaction.commandName);
         if (routed || management) {
          try {
           if (!interaction.inGuild()) return reply(interaction,'Server only.');
           if (routed) return await routedInteraction(interaction);
           await interaction.deferReply({flags:EPHEMERAL});
           if(interaction.commandName==='open' && interaction.channel?.type !== ChannelType.GuildText) return reply(interaction,"Use this command inside a Chuppy ticket.");
           if(interaction.commandName==='recoverlogs') return await recoverLogs({interaction,guild:interaction.guild,channel:interaction.channel,content:',recoverlogs '+(interaction.options.getString('filter')||'')});
           return await runTicketAction(interaction,interaction.channel,interaction.commandName,interaction.commandName==='close'?(interaction.options.getString('reason')||''):'');
          } catch(e){return handleFailure(interaction,e);}
         }
         const isPanel =
          interaction.isChatInputCommand() &&
          interaction.commandName ===
            "ticketpanel";

         const isSelect =
          interaction.isStringSelectMenu() &&
          SELECT_IDS.has(
             interaction.customId
          );

         const isForm =
          interaction.isModalSubmit() &&
          interaction.customId.startsWith(
             FORM_PREFIX
          );

         const isClose =
          interaction.isModalSubmit() &&
          interaction.customId.startsWith(
             CLOSE_PREFIX
          );

         const isVerification =
          interaction.isButton() &&
          interaction.customId ===
            VERIFY_TICKET_BUTTON_ID;

         const isUnblacklist =
          interaction.isButton() &&
          interaction.customId ===
            UNBLACKLIST_BUTTON_ID;

         const action =
          interaction.isButton()
  ? actionFor(
     interaction.customId
   )

  : null;

// The legacy secure verification button
// remains owned by index.js.

if (
  !isPanel &&
  !isSelect &&
  !isForm &&
  !isClose &&
  !isVerification &&
  !isUnblacklist &&
  !action
){
  return;
}

if (
  !firstTime(
     seenInteractions,
     interaction.id
  )
){
  return;
}

try {
  if (!interaction.inGuild()) {
    return reply(
       interaction,
       "Tickets only work inside the server."
    );
  }

 if (isVerification) {
   return await handleVerificationButton(
      interaction
   );
 }

 if (isUnblacklist) {
   return await interaction.showModal(
      ticketForm("unblacklist")
   );
 }

 if (isPanel) {
   return await panelCommand(
      interaction
   );
          }

          if (isSelect) {
            return await selectTicket(
               interaction
            );
          }

          if (isForm) {
            return await submitForm(
               interaction
            );
          }

          if (isClose) {
            return await handleCloseForm(
               interaction
            );
          }

          if (action) {
            return await handleButton(
               interaction,
               action
            );
          }

         } catch (error) {
           await handleFailure(
              interaction,
              error
           );
         }
     }
);

// ==========================================================
// CLOSED TICKET CONTENT CHANGES
// ==========================================================
//
// If staff add another picture to a closed ticket,
// update its archive without uploading old pictures.
//
// ==========================================================

client.on(
 Events.MessageCreate,

     message => {
      if (
        !message.guild ||
        !correctGuild(message.guild.id) ||
        message.author.bot ||
        deletingTickets.has(message.channel.id)
         ){
           return;
         }

         const entry =
          tickets.get(message.channel.id);

         if (
           !entry ||
           entry.state.status !== "closed" ||
           entry.state.deleted ||
           !shouldArchiveMessage(message)
         ){
           return;
         }

         scheduleArchive(
            message.channel,
            1,
            5000
         );
     }
);

client.on(
 Events.MessageUpdate,

     (oldMessage, newMessage) => {
       if (
         !newMessage.guild ||
         !correctGuild(newMessage.guild.id) ||
         newMessage.author?.bot ||
         deletingTickets.has(
            newMessage.channel.id
         )
       ){
         return;
       }

         const entry =
          tickets.get(
             newMessage.channel.id
          );

         if (
           entry?.state.status === "closed" &&
           !entry.state.deleted
         ){
           scheduleArchive(
              newMessage.channel,
              1,
              5000
           );
         }
         }
    );

    // ==========================================================
    // CHANNEL CLEANUP
    // ==========================================================

    client.on(
     Events.ChannelDelete,

         channel => {
          cancelArchiveTimer(
             channel.id
          );

             const entry =
              tickets.get(channel.id);

             if (
               entry &&
               !deletingTickets.has(channel.id)
             ){
               console.warn(
                  `[TICKETS] #${entry.state.number} was deleted outside the ticket system.`
               );
             }
         }
    );

    console.log(
       "[TICKETS] Single handler installed."
    );

    console.log(
       "[TICKETS] Existing metadata supported."
    );

    console.log(
       "[TICKETS] Automatic organized archives installed."
    );
}

// ============================================================
// EXPORTS
// ============================================================


// Bidding: one active auction per server. Persist on the configured data volume.
const BID_CHANNEL = '1585079235847135442';
const bidCommands = [new SlashCommandBuilder().setName('bid').setDescription('Manage bidding')
 .addSubcommand(s=>s.setName('start').setDescription('Start a bid').addStringOption(o=>o.setName('name').setDescription('Item name').setMaxLength(100).setRequired(true)).addIntegerOption(o=>o.setName('duration').setDescription('Duration in minutes').setMinValue(1).setMaxValue(10080).setRequired(true)).addStringOption(o=>o.setName('emoji').setDescription('Optional server emoji, name or ID').setMaxLength(100).setRequired(false)))
 .addSubcommand(s=>s.setName('end').setDescription('End bidding now'))
 .addSubcommand(s=>s.setName('cancel').setDescription('Cancel bidding'))
 .addSubcommand(s=>s.setName('remove').setDescription('Remove an invalid bid (defaults to highest)').addNumberOption(o=>o.setName('amount').setDescription('Exact bid amount to remove').setMinValue(0.01).setMaxValue(999999999.99)).addStringOption(o=>o.setName('reason').setDescription('Optional removal reason').setMaxLength(300)))
 .addSubcommand(s=>s.setName('status').setDescription('View active bid'))
 .addSubcommand(s=>s.setName('extend').setDescription('Extend bidding').addIntegerOption(o=>o.setName('minutes').setDescription('Extra minutes').setMinValue(1).setMaxValue(10080).setRequired(true))),
 new SlashCommandBuilder().setName('leaderboard').setDescription('Show bid rankings'),
 new SlashCommandBuilder().setName('ticketcleanup').setDescription('Review or delete empty obsolete ticket categories').setDefaultMemberPermissions(P.ManageGuild).addBooleanOption(o=>o.setName('confirm').setDescription('Delete listed empty legacy categories'))];
const bidPayments = ['Apple Pay','Venmo','Cash App','Chime','PayPal','Zelle'];
const bidQueues = new Map();
const bidFile = g=>path.join(process.env.SPENDING_DATA_DIR || process.env.DATA_DIR || __dirname,`bids-${g.id}.json`);
function readBids(g){try{return JSON.parse(fs.readFileSync(bidFile(g),'utf8'));}catch(e){if(e.code==='ENOENT')return [];throw e;}}
function writeBids(g,a){const f=bidFile(g);fs.mkdirSync(path.dirname(f),{recursive:true});fs.writeFileSync(f+'.tmp',JSON.stringify(a),{mode:0o600});fs.renameSync(f+'.tmp',f);}
const bidMoney = n=>'$'+(n/100).toFixed(2);
function bidCents(s){if(!/^\d{1,9}(?:\.\d{1,2})?$/.test(s.trim()))return 0;return Math.round(Number(s)*100);}
const bidText = content=>({type:10,content});
const bidDivider = ()=>({type:14,divider:true,spacing:1});
function bidCard(parts, ephemeral=false, users=[]){parts=[...parts];if(parts.at(-1)?.type!==14)parts.push(bidDivider());parts.push(bidText('-# chuppy’s market'));return {flags:32768|(ephemeral?64:0),components:[{type:17,components:parts}],allowedMentions:{parse:[],users}};}
function bidView(a){const h=a.bids.at(-1),prev=a.bids.at(-2);return bidCard([bidText('**BID: '+a.item+'**'),bidDivider(),bidText(a.status==='ended'?(h?`Congratulations <@${h.user}>! You had the highest bid for ${a.item}.\nWinning bid: ${bidMoney(h.amount)}\nPlease make a <#${PANEL_CHANNELS.duo}> and select **Highest Bidder**.`:'Bidding ended with no bids.'):a.status==='cancelled'?'Bidding cancelled.':`Current bid: ${h?bidMoney(h.amount)+' by <@'+h.user+'>':'No bids yet'}\n-# Previous bid: ${prev?bidMoney(prev.amount)+' by <@'+prev.user+'>':'None'}`),bidDivider(),...(a.status==='active'?[bidText(`Time left: <t:${Math.floor(a.ends/1000)}:R>`),bidDivider(),{type:1,components:[{type:2,style:2,label:'Enter Bid',custom_id:'auction:enter:'+a.id}]}]:[])]);}
async function syncBid(g,a){const c=await textChannel(g,BID_CHANNEL,'Bids');if(a.message){const m=await c.messages.fetch(a.message);await m.edit(bidView(a));}else{const m=await c.send(bidView(a));a.message=m.id;}}
async function settleBids(g,all){for(const a of all){if(a.status==='active'&&Date.now()>=a.ends){a.status='ended';a.dirty=true;writeBids(g,all);}if(a.dirty){await syncBid(g,a);a.dirty=false;writeBids(g,all);}}}
function bidModal(id,title,fields){return {custom_id:id,title,components:fields.map(([key,label])=>({type:1,components:[{type:4,custom_id:key,label,style:1,required:true,max_length:100}]}))};}
async function claimBidTicket(i){await i.deferReply({flags:EPHEMERAL});return queueByKey(bidQueues,i.guild.id,async()=>{const all=readBids(i.guild);await settleBids(i.guild,all);const a=all.find(x=>x.status==='ended'&&x.bids.at(-1)?.user===i.user.id&&!x.ticket);if(!a)return reply(i,'You have no unclaimed winning bids.');const h=a.bids.at(-1);await init(i.guild);const prior=[...tickets.values()].find(e=>e.state.bidId===a.id);if(prior){a.ticket=prior.state.channelId;writeBids(i.guild,all);return reply(i,'A ticket was already created for this bid.');}const result=await createTicket(i,'purchase',[],{panel:'duo',sellerId:SELLER_IDS.minitwxn,sellerName:'Chuppy',item:a.item,bidId:a.id,details:`**Highest Bidder**\n**Item:** ${safe(a.item)}\n**Winning bid:** ${bidMoney(h.amount)}\n**Buyer:** <@${h.user}>\n**Payment method:** ${h.payment}`});a.ticket=result.channel.id;writeBids(i.guild,all);return reply(i,`Your ticket is ready: ${result.channel}`);});}
function installBids(client){
 const tick=()=>{for(const g of client.guilds.cache.values())if(correctGuild(g.id))void queueByKey(bidQueues,g.id,()=>settleBids(g,readBids(g))).catch(e=>console.error('[BIDS]',e));};
 const timer=setInterval(tick,5000);timer.unref?.();client.once(Events.ClientReady,tick);
 client.on(Events.InteractionCreate,async i=>{const slash=i.isChatInputCommand()&&['bid','leaderboard','ticketcleanup'].includes(i.commandName);const component=(i.isButton()||i.isModalSubmit())&&i.customId.startsWith('auction:');if(!slash&&!component)return;if(!i.inGuild()||!correctGuild(i.guildId))return;
 try{const g=i.guild, staff=isAppealStaff(await getMember(i));const sub=slash&&i.commandName==='bid'?i.options.getSubcommand():null;
 if((sub&&sub!=='status'||i.commandName==='ticketcleanup'||i.customId?.startsWith('auction:start:'))&&!staff)return reply(i,'Staff only.');
 if(i.isButton()&&i.customId.startsWith('auction:enter:')){const a=readBids(g).find(x=>x.id===i.customId.split(':')[2]);if(!a||a.status!=='active'||Date.now()>=a.ends)return reply(i,'Bidding is closed.');return i.showModal({custom_id:'auction:submit:'+a.id,title:'Enter Bid',components:[{type:18,label:'how much is your bid?',component:{type:4,custom_id:'amount',style:1,required:true,max_length:12}},{type:18,label:'payment method?',component:{type:3,custom_id:'payment',required:true,min_values:1,max_values:1,options:bidPayments.map(v=>({label:v,value:v}))}}]});}
 await i.deferReply({flags:EPHEMERAL});
 if(i.commandName==='ticketcleanup'){const legacy=new Set(['chuppys-purchase','Purchasing tickets','Purchase tickets','chuppys-cashout','Cashout tickets','Cash Out tickets','chuppys-giveaway','Giveaway tickets','chuppys-partnership','Partnership tickets','Support tickets','Support ticket','Support-tickets','Help and Support','chuppys-support']);const channels=await g.channels.fetch();const candidates=[...channels.values()].filter(c=>c.type===ChannelType.GuildCategory&&legacy.has(c.name)&&!channels.some(x=>x.parentId===c.id)&&!Object.values(process.env).includes(c.id));if(!i.options.getBoolean('confirm'))return reply(i,'Empty legacy categories: '+(candidates.map(c=>c.name).join(', ')||'None')+'. Run again with confirm:true to delete.');let count=0;for(const c of candidates){const fresh=await g.channels.fetch();if(!fresh.some(x=>x.parentId===c.id)){await c.delete('Confirmed obsolete empty ticket category');count++;}}return reply(i,`Deleted ${count} empty legacy categories.`);}
 return await queueByKey(bidQueues,g.id,async()=>{const all=readBids(g);await settleBids(g,all);let a=all.find(x=>x.status==='active');
 if(sub==='start'){if(a)return reply(i,'A bid is already active.');
 const raw=(i.options.getString('emoji')||'').trim();let emoji=null;
 if(raw){const match=raw.match(/^<a?:[\w]+:(\d{17,20})>$/);const key=match?.[1]||raw.replace(/^:|:$/g,'');const emojis=g.emojis.cache;emoji=emojis.find(e=>e.id===key||e.name.toLowerCase()===key.toLowerCase());if(!emoji||emoji.available===false)return reply(i,'Choose an available server emoji by name or ID.');}
 const name=i.options.getString('name',true).trim().replace(/[\r\n]/g,' ');const mins=i.options.getInteger('duration',true);if(!name||!Number.isInteger(mins)||mins<1||mins>10080)return reply(i,'Enter an item and a duration of 1–10080 minutes.');const item=(emoji?`<${emoji.animated?'a':''}:${emoji.name}:${emoji.id}> `:'')+name;a={id:i.id,item,ends:Date.now()+mins*60000,status:'active',bids:[],dirty:true};all.push(a);writeBids(g,all);await settleBids(g,all);return reply(i,'Bid posted in <#'+BID_CHANNEL+'>.');}
 if(i.isModalSubmit()&&i.customId.startsWith('auction:submit:')){if(!a||a.id!==i.customId.split(':')[2]||Date.now()>=a.ends)return reply(i,'Bidding is closed.');if(await isBlacklisted(await getMember(i)))return reply(i,'You cannot bid.');const amount=bidCents(i.fields.getTextInputValue('amount'));const payment=i.fields.getStringSelectValues?.('payment')?.[0]||i.fields.fields.get('payment')?.values?.[0];if(!bidPayments.includes(payment))return reply(i,'Select a payment method.');const last=[...a.bids,...(a.removedBids||[])].filter(b=>b.user===i.user.id).sort((x,y)=>y.time-x.time)[0];if(last&&Date.now()-last.time<5000)return reply(i,'Wait five seconds between bids.');if(amount<=(a.bids.at(-1)?.amount||0))return reply(i,'Your bid must be higher than the current bid.');if(Date.now()>=a.ends)return reply(i,'Bidding is closed.');a.bids.push({user:i.user.id,amount,payment,time:Date.now()});a.dirty=true;writeBids(g,all);await settleBids(g,all);return reply(i,'Bid accepted: '+bidMoney(amount));}
 if(i.commandName==='leaderboard'){const b=a||all.at(-1);if(!b)return reply(i,'No bids yet.');const best=new Map();for(const x of b.bids)best.set(x.user,x);const ranks=[...best.values()].sort((x,y)=>y.amount-x.amount).slice(0,20);return i.editReply(bidCard([bidText('**bid leaderboard**'),bidDivider(),bidText('**BID: '+b.item+'**'),bidDivider(),bidText(ranks.map((x,n)=>`${n+1}. <@${x.user}> — ${bidMoney(x.amount)}`).join('\n')||'No bids yet.')],false));}
 if(!a)return reply(i,'No active bid.');if(sub==='status')return reply(i,`Current bid: ${bidMoney(a.bids.at(-1)?.amount||0)}. Ends <t:${Math.floor(a.ends/1000)}:R>.`);if(sub==='remove'){const amount=i.options.getNumber('amount');const idx=amount===null?a.bids.length-1:a.bids.findIndex(b=>b.amount===Math.round(amount*100));if(idx<0)return reply(i,'No matching bid.');const [removed]=a.bids.splice(idx,1);a.removedBids??=[];a.removedBids.push({...removed,removedBy:i.user.id,removedAt:Date.now(),reason:i.options.getString('reason')||null});a.dirty=true;writeBids(g,all);await settleBids(g,all);return reply(i,'Removed '+bidMoney(removed.amount)+'. Current bid: '+(a.bids.length?bidMoney(a.bids.at(-1).amount):'No bids yet')+'.');}if(sub==='extend')a.ends+=i.options.getInteger('minutes')*60000;else if(sub==='end')a.status='ended';else if(sub==='cancel')a.status='cancelled';else return reply(i,'Unknown bid action.');a.dirty=true;writeBids(g,all);await settleBids(g,all);return reply(i,'Bid updated.');});
 }catch(e){console.error('[BIDS]',e);await reply(i,'Unable to complete bidding action. Check bot logs.').catch(()=>{});}});
}

module.exports = setupTickets;
module.exports.openJay = i => i.showModal(new ModalBuilder().setCustomId("chuppys_ticket_routedform:jay:0:purchase").setTitle("Jay • Digital Shop").addComponents(...["What are you buying?","Payment method","Roblox username"].map((q,j)=>new ActionRowBuilder().addComponents(new TextInputBuilder().setCustomId("answer_"+j).setLabel(q).setStyle(TextInputStyle.Short).setRequired(true).setMaxLength(250)))));
module.exports.commands = [...managementCommands, ...bidCommands];

module.exports.command =
 command;

module.exports.openVerificationTicket =
 openVerificationTicket;
// ============================================================
// END OF CHUPPYS TICKETS.JS
// ============================================================
 

// Trusted ticket lookup for the vouch module; no channel-name guessing.
module.exports.getVouchTicket = async function(channel) {
  const guildId = process.env.DISCORD_GUILD_ID || process.env.GUILD_ID;
  if (!channel?.guild || !guildId || channel.guild.id !== guildId) return null;
  const entry = await loadState(channel);
  return entry && !entry.state.deleted && entry.state.channelId === channel.id ? {...entry.state} : null;
};
module.exports.refreshVouchTicketName = async function(channel) {
  const entry = await loadState(channel);
  if (!entry || entry.state.deleted) return;
  scheduleRename(channel);
  await renameJobs.get(channel.id);
};

// Styling-only refresh of open ticket control messages. No state writes, pings,
// replacement messages, archives, or vouch ledger modifications.
module.exports.refreshStyling = async function(guild) {
  if (!guild || !correctGuild(guild.id)) throw new Error("Wrong guild");
  await init(guild);
  const summary = {updated:0,skipped:0,failed:0};
  for (const [id, initial] of [...tickets.entries()]) {
    if (initial.state.deleted || initial.state.status !== "open") continue;
    try {
      await queuedTicket(id, async () => {
        const state = tickets.get(id)?.state;
        if (!state || state.deleted || state.status !== "open" || !state.controlMessageId || deletingTickets.has(id)) {summary.skipped++;return;}
        const channel = await guild.channels.fetch(id).catch(() => null);
        if (!channel?.messages || channel.guild.id !== guild.id) {summary.skipped++;return;}
        const message = await channel.messages.fetch({message:state.controlMessageId,force:true,cache:false});
        if (message.author.id !== guild.client.user.id) {summary.skipped++;return;}
        await message.edit({...refreshedControlPayload(message, controls(state)),allowedMentions:NONE});
        summary.updated++;
      });
    } catch(error) {summary.failed++;console.warn("[TICKET THEME]",id,error.message);}
  }
  return summary;
};
