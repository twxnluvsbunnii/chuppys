    "use strict";
    const bunny = require("./chuppy-emojis");


    // ============================================================
    // CHUPPYS MAIN BOT — DISCORD.JS V14 / RENDER
    // ============================================================
    //
    // MODULES:
    // - vouch.js
    // - transactions.js
    // - tickets.js
    // - tiktok.js
    //
    // SELF ROLES:
    // ,roles / ,pings
    // ,age
    // ,pronouns
    // ,zone / ,timezone
    //
    // BOOSTER PERKS:
    // ,boosterperks / ,boostperks
    //
    // Beige embeds, plain role menus and single decorative panel footers.
    // Decorative text hearts removed.
    // Duplicate role panel cleanup.
    // Duplicate command protection.
    // Run only ONE main bot instance on Render.
    //
    // ============================================================

    const http = require("http");
    const { createHash } = require("node:crypto");
    const path = require("node:path");
    const fs = require("node:fs");

    const {
      Client,
      GatewayIntentBits,
      EmbedBuilder,
      ActionRowBuilder,
      ButtonBuilder,
      ButtonStyle,
      StringSelectMenuBuilder,
      Events,
      PermissionsBitField,
      PermissionFlagsBits,
      MessageFlags,
      MessageType,
      SlashCommandBuilder,
      REST,
      Routes,
      ModalBuilder,
      TextInputBuilder,
      TextInputStyle,
      ChannelType,
      ActivityType
    } = require("discord.js");

    // ============================================================
    // RENDER SERVER
    // ============================================================

    const PORT = Number(process.env.PORT) || 3000;


    http.createServer((req, res) => {
      if (["/internal/stock/poll", "/internal/stock/result"].includes(req.url)) {
        return require("./bill-integrations").handle(req,res);
      }
      if (req.url === "/internal/bill/credit") {
        if (typeof client.handleBillCredit !== "function") { res.writeHead(503); return res.end(JSON.stringify({ok:false})); }
        return client.handleBillCredit(req,res);
      }
      res.writeHead(200, {
        "Content-Type": "text/plain"
      });

      res.end("Chuppys bot is running!");
    }).listen(PORT, "0.0.0.0", () => {
      console.log(`[WEB] Listening on port ${PORT}`);
    });

    // ============================================================
    // ENVIRONMENT
    // ============================================================

    const TOKEN = process.env.DISCORD_BOT_TOKEN;
    const GUILD_ID = process.env.DISCORD_GUILD_ID;

    const BRAND = ".gg/chuppys";
    const WHITE = 0x2B2D31; // Chuppys beige, including shared whiteEmbed helper
    const EPHEMERAL = MessageFlags.Ephemeral;
    // Confirmed Chuppys thumbnail assignments; preserve customer media and log avatars.
    const CHUPPY_THUMBNAILS = Object.freeze({
      "seller": "https://cdn.discordapp.com/emojis/1579973833233010809.png?size=128&quality=lossless",
      "question": "https://cdn.discordapp.com/emojis/1579970532353253406.png?size=128&quality=lossless",
      "welcome": "https://cdn.discordapp.com/emojis/1579969481789407332.png?size=128&quality=lossless",
      "leave": "https://cdn.discordapp.com/emojis/1579970106262560779.png?size=128&quality=lossless",
      "giveaway": "https://cdn.discordapp.com/emojis/1579969883146424542.png?size=128&quality=lossless",
      "stock": "https://cdn.discordapp.com/emojis/1579970337821434066.png?size=128&quality=lossless"
    });
    function applyConfirmedThumbnail(embed) {
      const title = String(embed.data.title || "").trim().toLowerCase();
      const key = title === "seller rules" || /(?:^|\s)payment methods$/.test(title) ? "seller" :
        title.startsWith("question from ") || title === "response to your question" ? "question" :
        title === "welcome to .gg/chuppys" ? "welcome" : title === "goodbye" ? "leave" :
        /^(?:cashing out robux|robux cash out|robux cashout)$/.test(title) ? "stock" : null;
      const extra = title.startsWith("reminder to vouch") ? "vouchreminder" :
        title === "ticket reminder" ? "ticketreminder" : /thank you for boosting|booster perks/.test(title) ? "boost" :
        title.includes("bot commands") ? "help" : title === "welcome to chuppy's" || title === "verify to access .gg/chuppys" ? "verify" :
        title === "new vouch" ? "vouch" : title.includes("bill") || /payment (?:verified|confirmation)|trade confirmation|transaction completed|stock processing paused/.test(title) ? "bill" :
        title.includes("afk") ? "afk" : null;
      if (key) embed.setThumbnail(CHUPPY_THUMBNAILS[key]);
      else if (extra) embed.setThumbnail(bunny.url(extra));
      return embed;
    }


    // Shared artwork for informational panels. Ordinary confirmations, bills and logs stay compact.
    const PANEL_FOOTER_PATH = path.join(__dirname, "chuppys-footer.png");
    const PANEL_FOOTER_NAME = "chuppys-footer.png";
    const PANEL_FOOTER_URL = String(process.env.TICKET_BRANDING_IMAGE_URL || process.env.VOUCH_BRANDING_IMAGE_URL || "").trim();

    function panelFooterPayload(payload, editing = false) { return payload; }
    function announcementFooterPayload(payload) { return payload; }
    function welcomeFooterPayload(payload) { return payload; }

    function restyleLegacyEmbed(original) {
      const json = typeof original.toJSON === "function" ? original.toJSON() : { ...original };
      const clean = value => typeof value === "string" ? value.replace(/<a?:zvpocong:\d+>|:zvpocong:/gi, bunny.tag("chuppy")).replace(/<a?:[^:>]*(?:mocha|bear)[^:>]*:\d+>/gi, "").trim() : value;
      const emojiUrl = value => typeof value === "string" && /discord(?:app)?\.(?:com|net)\/emojis\//i.test(value);
      const data = { ...json, color: WHITE };
      if (emojiUrl(data.thumbnail?.url)) delete data.thumbnail;
      if (data.title) data.title = clean(data.title);
      if (data.description) data.description = clean(data.description);
      if (data.fields) data.fields = data.fields.map(f => ({ ...f, name: clean(f.name) || "Details", value: clean(f.value) || "—" }));
      if (data.footer) {
        data.footer = { ...data.footer, text: clean(data.footer.text) || BRAND };
        if (emojiUrl(data.footer.icon_url)) delete data.footer.icon_url;
      }
      if (data.author) {
        data.author = { ...data.author, name: clean(data.author.name) || BRAND };
        if (emojiUrl(data.author.icon_url)) delete data.author.icon_url;
      }
      return new EmbedBuilder(data);
    }

    const NONE = {
      parse: [],
      repliedUser: false
    };

    // ============================================================
    // GENERAL CHANNELS
    // ============================================================

    const WELCOME_CHANNEL_ID = "1530755165412524042";
    const GOODBYE_CHANNEL_ID = "1530761366489530480";

    const NITRO_CHANNEL_ID = "1555760937557041273";
    const DECOR_CHANNEL_ID = "1555769588229345280";
    const BOOSTIES_CHANNEL_ID = "1555769708928831489";

    const SELLERS_CHANNEL_ID = "1551713598181605496";
    const SELLER_ROLE_ID = "1550322075208646766";
    const SELLER_ANNOUNCEMENT_CHANNEL_ID = "1580242418685710336";
    const STAFF_CHANNEL_ID = "1561013244905132122";

    const ROBUX_CASHOUT_CHANNEL_ID = "1552385740405473513";


    const REQUEST_CHANNEL_ID = "1569732416388726834";


    const VERIFY_CHANNEL_ID = "1528716328985301052";
    const ROLES_CHANNEL_ID = "1530808091380285592";

    const RANKED_ROLES_CHANNEL_ID = "1567178497917718568";


    const QUESTION_CHANNEL_ID = "1566490648549527602";
    const QUESTION_TICKET_CHANNEL_ID = "1530811385678790716";

    const TICKET_SUPPORT_ROLE_ID = "1563003884656398406";

    const RULES_CHANNEL_ID = "1551275482857865336";
    const QUICK_VOUCH_CHANNEL_ID = "1552903786077360269";
    const PARTNER_AD_CHANNEL_ID = "1552387259276329110";

    const INVITE_CHANNEL_ID = "1560249120667734016";
    const INVITE_BOT_ID = "499595256270946326";

    // ============================================================
    // VOUCH TUTORIAL CHANNELS
    // ============================================================

    const VOUCH_TUTORIAL_CHANNEL_ID =
      "1562958688896028802";

    const INVITE_VOUCH_TUTORIAL_CHANNEL_ID =
      "1572990426351407287";

    const GIVEAWAY_VOUCH_TUTORIAL_CHANNEL_ID =
      "1572990469506596934";

    const CONVERTER_VOUCH_TUTORIAL_CHANNEL_ID =
      "1573509380366925844";

    // ============================================================
    // VOUCH SOURCE CHANNELS
    // ============================================================

    const PERSONAL_VOUCH_CHANNEL_ID =
      "1562227276051910676";

    const VOUCH_CHANNEL_ID =
      "1530811494168657980";

    const GIVEAWAY_VOUCH_CHANNEL_ID =
      "1572974320781885450";

    const INVITE_VOUCH_CHANNEL_ID =
      "1572972324930724041";

    const CONVERTER_VOUCH_CHANNEL_ID =
      "1573189115162402857";

    const MIDDLEMAN_VOUCH_CHANNEL_ID = "1579294838396813363";
    const MIDDLEMAN_VOUCH_TUTORIAL_CHANNEL_ID = "1579295442892755004";

    const VOUCH_SOURCE_CHANNEL_IDS = [
      MIDDLEMAN_VOUCH_CHANNEL_ID,
      PERSONAL_VOUCH_CHANNEL_ID,
      VOUCH_CHANNEL_ID,
      INVITE_VOUCH_CHANNEL_ID,
      GIVEAWAY_VOUCH_CHANNEL_ID,
      CONVERTER_VOUCH_CHANNEL_ID
    ];

    // ============================================================
    // VOUCH COUNTERS
    // ============================================================

    const COUNT_CATEGORY_ID =
      "1566512371521036329";

    const CHUPPY_COUNT_CHANNEL_ID =
      "1553242286412922960";

    const SERVER_COUNT_CHANNEL_ID =
      "1562266346891247688";

    const INVITE_COUNT_CHANNEL_ID =
      process.env.INVITE_COUNT_CHANNEL_ID || "";

    const GIVEAWAY_COUNT_CHANNEL_ID =
      process.env.GIVEAWAY_COUNT_CHANNEL_ID || "";

    const CONVERTER_COUNT_CHANNEL_ID =
      process.env.CONVERTER_COUNT_CHANNEL_ID || "";

    const COUNT_NAMES = Object.freeze({
      personal: "╭・chuppy total vouches : ",
      invite: "┃・invite・vouches : ",
      giveaway: "┃・giveaway・vouches : ",
      converter: "┃・converter・vouches : ",
      server: "╰・server total vouches : "
    });

    // ============================================================
    // VOUCH SETTINGS
    // ============================================================

    const OLD_VOUCH_REACTION_IDS = new Set(["1579995614047903795", "1561094713153429746", "1561197586554036318", "1565501941675462719", "1579970442259730473", "1579949406843838495"]);

    const AUTO_ROUTE_VOUCHES =
      process.env.AUTO_ROUTE_VOUCHES !== "false";

    const VOUCH_ORIGIN_MARKER =
      "CHUPPYS_VOUCH_ORIGIN";

    const NAT_CONVERTER_ID = "727673410737668107";

    const PERSONAL_SELLER_IDS = [
      "1530733554869473320",
      "1490962480963260466"
    ];

    // ============================================================
    // STAFF ROLES
    // ============================================================

    const OWNER_ROLE_ID = "1530988662970650865";
    const ADMIN_ROLE_ID = "1531800870444994641";
    const MOD_ROLE_ID = "1531800784700706887";

    const VERIFICATION_STAFF_ROLE_IDS = [
      OWNER_ROLE_ID,
      ADMIN_ROLE_ID,
      MOD_ROLE_ID,
      TICKET_SUPPORT_ROLE_ID
    ];

    // ============================================================
    // BLACKLIST
    // ============================================================

    const BLACKLIST_ROLE_NAME = "Softbanned";

    const BLACKLIST_ROLE_ID = "1574205064841662594";

    const BLACKLIST_LOG_CHANNEL_ID =
      "1572620097267437743";

    const UNBLACKLIST_BUTTON_ID =
      "chuppys_unblacklist_request";

    const UNBLACKLIST_PANEL_TITLE =
      "Request to Be Unsoftbanned";


    // ============================================================
    // VERIFICATION
    // ============================================================

    const VERIFY_BUTTON_ID =
      "chuppys_verify";

    const VERIFY_TICKET_BUTTON_ID =
      "chuppys_create_verification_ticket";

    const VERIFY_SECURE_TICKET_BUTTON_ID =
      "chuppys_secure_verification_ticket_v2";


    const CHUPPYS_ROLE_ID =
      "1550230619127021568";

    const CLIENT_ROLE_ID =
      "1550373434301878282";

    const CLIENT_BUTTON_ID =
      "chuppys_client";


    // Optional exact role ID; otherwise locate the existing Non Chuppy role by name.
    const NON_CHUPPY_ROLE_ID = process.env.NON_CHUPPY_ROLE_ID || "";

    async function findNonChuppyRole(guild) {
      if (NON_CHUPPY_ROLE_ID) {
        const role = await guild.roles.fetch(NON_CHUPPY_ROLE_ID);
        if (!role || role.id === guild.id || role.id === CHUPPYS_ROLE_ID ||
            PING_ROLE_IDS.includes(role.id) || role.id === CLIENT_ROLE_ID) {
          throw new Error("Invalid NON_CHUPPY_ROLE_ID configuration.");
        }
        return role;
      }
      const roles = await guild.roles.fetch();
      const matches = roles.filter(role =>
        role.id !== guild.id && !role.managed &&
        ["nonchuppy", "nonchuppys"].includes(
          role.name.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, "")
        )
      );
      if (matches.size !== 1) {
        throw new Error("Non Chuppy role missing or ambiguous; set NON_CHUPPY_ROLE_ID in Render.");
      }
      return matches.first();
    }

    const VERIFICATION_TICKET_CATEGORY_ID =
      process.env.VERIFICATION_TICKET_CATEGORY_ID || "";

    const VERIFICATION_WELCOME_TITLE =
      "welcome to chuppy’s market";

    // ============================================================
    // LEGACY GIVEAWAY MODULE CONFIGURATION (module controls its own appearance)
    // ============================================================


    const GIVEAWAY_EMOJI_ID = "1579969883146424542";
    const GIVEAWAY_THUMBNAIL_URL = "https://cdn.discordapp.com/emojis/1579969883146424542.png?size=128&quality=lossless";

    // ============================================================
    // PING ROLES
    // ============================================================

    const PING_ROLES = Object.freeze({
      welcome: "1531039846871728248",
      announcement: "1531084435716571137",
      streaming: "1531104789075853472",
      giveaway: "1531104886630907925",
      stock: "1531105107586973696",
      cashout: "1551276593425682543",
      flashsale: "1558913216602706011",
      partnership: "1568240267344093254",
      adoptme: "1568240367076122634",
      robux: "1568283533879939123",
      mm2: "1568240484206514248",
      scammer: "1569731217799127210",
      limiteds: "1569731506706849872",
      bid: "1586191669961822308"
    });

    const PING_ROLE_IDS =
      Object.values(PING_ROLES);

    // ============================================================
    // AGE ROLES
    // ============================================================

    const AGE_ROLES = Object.freeze({
      under18: "1531084465126772877",
      age18to20: "1531084550849954003",
      age21plus: "1531084611399188640"
    });

    const AGE_ROLE_IDS =
      Object.values(AGE_ROLES);

    // ============================================================
    // PRONOUN ROLES
    // ============================================================

    const PRONOUN_ROLES = Object.freeze({
      sheher: "1531084942241697854",
      hehim: "1531086100867842190",
      theythem: "1531101006451048448"
    });

    const PRONOUN_ROLE_IDS =
      Object.values(PRONOUN_ROLES);

    // ============================================================
    // TIME ZONE ROLES
    // ============================================================

    const TIMEZONE_ROLES = Object.freeze({
      est: "1575765543879839826",
      cst: "1575842944370610176",
      mst: "1575843011890258050",
      pst: "1575843076289732618"
    });

    const TIMEZONE_ROLE_IDS =
      Object.values(TIMEZONE_ROLES);

    // ============================================================
    // SELF ROLE MENU IDS
    // ============================================================

    const ROLE_MENU_IDS = {
      pings: "chuppys_self_roles",
      age: "chuppys_second_roles",
      pronouns: "chuppys_pronoun_roles",
      zone: "chuppys_timezone_roles"
    };

    // ============================================================
    // SELF ROLE MENU CONFIGURATION
    // ============================================================

    const ROLE_MENU_CONFIG = {
      pings: {
        customId: ROLE_MENU_IDS.pings,
        title: "pings",
        placeholder: "choose your ping roles",
        instruction: "please choose your roles below",
        roles: PING_ROLE_IDS.filter(id => id !== PING_ROLES.welcome),

        options: [
          ["annc ping", PING_ROLES.announcement],
          ["services ping", PING_ROLES.streaming],
          ["giveaway ping", PING_ROLES.giveaway],
          ["baddies ping", PING_ROLES.stock],
          ["cashout ping", PING_ROLES.cashout],
          ["flash sale ping", PING_ROLES.flashsale],
          ["partnership ping", PING_ROLES.partnership],
          ["adopt me ping", PING_ROLES.adoptme],
          ["robux ping", PING_ROLES.robux],
          ["mm2 ping", PING_ROLES.mm2],
          ["scammer ping", PING_ROLES.scammer],
          ["limiteds ping", PING_ROLES.limiteds],
          ["bid ping", PING_ROLES.bid]
        ],

        success:
          "your ping roles have been updated"
      },

      age: {
        customId: ROLE_MENU_IDS.age,
        title: "age",
        placeholder: "choose your age",
        instruction: "please choose your age below",
        roles: AGE_ROLE_IDS,
        maxValues: 1,

        options: [
          ["- 18", AGE_ROLES.under18],
          ["18 - 20", AGE_ROLES.age18to20],
          ["21 +", AGE_ROLES.age21plus]
        ],

        success:
          "your age role has been updated"
      },

      pronouns: {
        customId: ROLE_MENU_IDS.pronouns,
        title: "pronouns",
        placeholder: "choose your pronouns",
        instruction: "please choose your pronouns below",
        roles: PRONOUN_ROLE_IDS,

        options: [
          ["she her", PRONOUN_ROLES.sheher],
          ["he him", PRONOUN_ROLES.hehim],
          ["they them", PRONOUN_ROLES.theythem]
        ],

        success:
          "your pronoun roles have been updated"
      },

      zone: {
        customId: ROLE_MENU_IDS.zone,
        title: "time zones",
        placeholder: "choose your time zone",
        instruction: "please choose your time zone below",
        roles: TIMEZONE_ROLE_IDS,
        maxValues: 1,

        options: [
          ["est", TIMEZONE_ROLES.est],
          ["cst", TIMEZONE_ROLES.cst],
          ["mst", TIMEZONE_ROLES.mst],
          ["pst", TIMEZONE_ROLES.pst]
        ],

        success:
          "your time zone role has been updated"
      }
    };

    const ROLE_COMMANDS = {
      ",roles": "pings",
      ",pings": "pings",
      ",age": "age",
      ",pronouns": "pronouns",
      ",pronoun": "pronouns",
      ",zone": "zone",
      ",timezone": "zone",
      ",timezones": "zone"
    };

    // ============================================================
    // BOOSTER PERKS
    // ============================================================

    const BOOST_ANNOUNCEMENT_CHANNEL_ID = "1570412397712244906";
    const BOOSTER_PERKS_CHANNEL_ID = "1573961905540964352";

    const BOOSTER_PERKS_TITLE =
      "booster perks";

    const BOOSTER_PERKS_COMMANDS = [
      ",boosterperks",
      ",boostperks",
      ",booster",
      "!boosterperks",
      "!boostperks"
    ];

    const BOOSTER_PERKS_TEXT =
      "Thank you for boosting **.gg/chuppys**!\n\n" +
      "Picture permissions\n\n" +
      "Exclusive discounts\n\n" +
      "Booster color role\n\n" +
      "Booster role icon\n\n" +
      "Nickname permissions\n\n" +
      "-# Perks are available while actively boosting.";

    // ============================================================
    // RANKED ROLES
    // ============================================================

    const RANKED_ROLE_IDS = [
      "1550374791217680485",
      "1562961485091573902",
      "1550374678449754163",
      "1561439464327483583",
      "1550374524640436235",
      "1550374377130827856",
      "1550374079385575454",
      "1550373983336144936",
      "1550373843170889728",
      "1550373695204360252",
      "1550373612144304219"
    ];

    // ============================================================
    // EMOJIS / IMAGES
    // ============================================================

    const INVITE_REACTION_EMOJI =
      "👋";




    const VOUCH_TUTORIAL_IMAGES = {
      command:
        "https://raw.githubusercontent.com/twxnluvsbunnii/chuppys/main/IMG_5265.jpeg",

      completed:
        "https://raw.githubusercontent.com/twxnluvsbunnii/chuppys/main/IMG_5267.jpeg",

      success:
        "https://raw.githubusercontent.com/twxnluvsbunnii/chuppys/main/IMG_5266.jpeg"
    };

    // ============================================================
    // PAYMENT SETTINGS
    // ============================================================

    const PAYMENT_METHODS_TEXT =
      "**Payment Methods**\n" +
      "> Apple Pay\n" +
      "> Venmo\n" +
      "> Cash App\n" +
      "> Chime\n" +
      "> PayPal\n" +
      "> Zelle";

    const EXTRA_PAYMENT_METHODS = [5, 6].map(n => ({
      name: process.env[`PAYMENT_METHOD_${n}_NAME`] || "",
      details: process.env[`PAYMENT_METHOD_${n}_DETAILS`] || "",
      url: process.env[`PAYMENT_METHOD_${n}_URL`] || ""
    }));

    // ============================================================
    // SLASH COMMANDS
    // ============================================================

    const QUESTION_COMMAND = new SlashCommandBuilder()
      .setName("question")
      .setDescription("Submit a question to the Chuppys team.")
      .addStringOption(option =>
        option
          .setName("question")
          .setDescription("Type the question you want to ask.")
          .setRequired(true)
          .setMaxLength(2000)
      )
      .addAttachmentOption(option =>
        option
          .setName("picture")
          .setDescription("Optionally attach a picture.")
          .setRequired(false)
      );

    const REQUEST_COMMAND = new SlashCommandBuilder()
      .setName("request")
      .setDescription("Request items for Chuppys to stock up on.")
      .addStringOption(option =>
        option
          .setName("category")
          .setDescription("Choose the request category.")
          .setRequired(true)
          .addChoices(
            ...[
              "Baddies",
              "MM2",
              "Adopt Me",
              "Blade Ball",
              "Robux"
            ].map(name => ({
              name,
              value: name
            }))
          )
      )
      .addStringOption(option =>
        option
          .setName("items")
          .setDescription("What should Chuppys stock up on?")
          .setRequired(true)
          .setMaxLength(1000)
      );

    // ============================================================
    // CHUPPY BILL COMMAND
    // ============================================================

    const BILL_BUTTON_PREFIX = "chuppys_bill:";
    const billResponseLocks = new Set();


    const CHUPPY_COMMAND = new SlashCommandBuilder()
      .setName("chuppy")
      .setDescription("Chuppys transaction commands.")
      .addSubcommand(subcommand =>
        subcommand
          .setName("request")
          .setDescription("Request a custom payment without using stock inventory.")
          .addUserOption(option => option.setName("customer").setDescription("Who should receive the payment request?").setRequired(true))
          .addNumberOption(option => option.setName("amount").setDescription("Amount in USD, for example 12.50.").setMinValue(0.01).setMaxValue(1000000).setRequired(true))
          .addStringOption(option => option.setName("reason").setDescription("What is this payment for? (optional)").setMaxLength(1000).setRequired(false))
      );

    const BILL_COMMAND = new SlashCommandBuilder()
          .setName("bill")
          .setDescription("Create a purchase or cash-out bill for a customer to confirm.")
          .addUserOption(option =>
            option.setName("customer")
              .setDescription("Select the customer who must confirm the bill.")
              .setRequired(true)
          )
          .addNumberOption(option =>
            option.setName("total")
              .setDescription("Total price in USD, for example 25.50.")
              .setMinValue(0.01)
              .setMaxValue(1000000)
              .setRequired(true)
          )
          .addStringOption(option =>
            option.setName("items")
              .setDescription("Items and quantities for the transaction.")
              .setMaxLength(1000)
              .setRequired(true)
          )
          .addStringOption(option =>
            option.setName("payment")
              .setDescription("Choose the payment method.")
              .setRequired(true)
              .addChoices(...[
                "Apple Pay", "Venmo", "Cash App", "Chime", "PayPal", "Zelle"
              ].map(name => ({ name, value: name })))
          )
          .addStringOption(option =>
            option.setName("roblox")
              .setDescription("Enter the customer's Roblox username.")
              .setMaxLength(20)
              .setRequired(true)
          )
          .addStringOption(option => option.setName("inventory").setDescription("Live inventory category").setRequired(true).addChoices(...[["Baddies Stock","stock"],["Baddies Skins","skins"],["Lims","lims"],["MM2","mm2"],["Cash-out Weapons","cashoutweapons"],["Cash-out Skins","cashoutskins"]].map(([name,value])=>({name,value}))))
          .addStringOption(option =>
            option.setName("transaction")
              .setDescription("Purchase or Cash-out (defaults to ticket type or Purchase).")
              .setRequired(false)
              .addChoices({ name: "Purchase", value: "purchase" }, { name: "Cash-out", value: "cashout" })
          );

    const HELP_COMMAND = new SlashCommandBuilder()
      .setName("help")
      .setDescription("View Chuppys bot commands.");

    // ============================================================
    // RUNTIME
    // ============================================================

    const afkUsers = new Map();

    const locks = {
      seller: new Set(),
      client: new Set(),
      welcome: new Set(),
      promoter: new Set(),
      role: new Set(),
      roleSelect: new Set(),
      payment: new Set(),
      softban: new Set(),
      appeal: new Set(),
      vouchRoute: new Set(),
      vouchTutorial: new Set(),
      verifyApprove: new Set(),
      boosterPerks: new Set()
    };

    const welcomeMessageIds = new Map();

    const processedMessages = new Set();
    const processedInteractions = new Set();

    const panelQueues = new Map();

    let vouchCounterTimer = null;
    let vouchCounterUpdateRunning = false;
    let vouchCounterRecountRequested = false;
    let counterCache = null;

    const routedMessages = new Set();

    let tiktokModuleLoaded = false;

    // ============================================================
    // DISCORD CLIENT
    // ============================================================

    const client = new Client({
      intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildEmojisAndStickers,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
      ]
    });

    // One gray theme for every ordinary Discord message button, including module-generated
    // buttons and raw API components. Link/premium styles, custom IDs, disabled state and URLs are untouched.
    function grayButtonComponents(components) {
      if (!Array.isArray(components)) return components;
      return components.map(component => {
        if (!component || typeof component !== "object") return component;
        const copy = { ...component };
        if (copy.type === 2 && [1, 2, 3].includes(copy.style)) copy.style = ButtonStyle.Secondary;
        if (Array.isArray(copy.components)) copy.components = grayButtonComponents(copy.components);
        if (copy.accessory) copy.accessory = grayButtonComponents([copy.accessory])[0];
        return copy;
      });
    }
    function installGrayButtonTheme() {
      const { MessagePayload } = require("discord.js");
      const key = Symbol.for("chuppys.gray-button-theme.v1");
      const prototype = MessagePayload?.prototype;
      if (!prototype || typeof prototype.resolveBody !== "function") {
        console.warn("[THEME] MessagePayload unavailable; using local gray buttons only.");
        return;
      }
      if (prototype[key]) return;
      const resolveBody = prototype.resolveBody;
      prototype.resolveBody = function (...args) {
        const result = resolveBody.apply(this, args);
        if (Array.isArray(result.body?.components)) result.body.components = grayButtonComponents(result.body.components);
        return result;
      };
      Object.defineProperty(prototype, key, { value: true });
    }
    installGrayButtonTheme();

    // Clean theme: normalize outgoing bot messages across all loaded modules.
    const brandDisplay = value => typeof value !== 'string' ? value : value.replace(/\bchuppy['’]s\b/gi, 'chuppy’s');
    const welcomeDisplay = value => brandDisplay(value).replace(/welcome to (?:\.gg\/chuppys|chuppy’s(?: market)?)(?=\s*\*\*|\s*$)/gi, 'welcome to chuppy’s market');
    const cleanThemeText = value => typeof value !== 'string' ? value : brandDisplay(value)
      .replace(/<a?:[\w]+:\d+>/g, '')
      .replace(/[0-9#*]\uFE0F?\u20E3/gu, '')
      .replace(/[\p{Extended_Pictographic}\uFE0F\u200D\u20E3]/gu, '')
      .replace(/[\p{Regional_Indicator}\p{Emoji_Modifier}]/gu, '')
      .replace(/[ᆞ›꒰꒱♡♥୨୧✧✦・]/gu, ' ')
      .replace(/^\s*[─━—–_\-⎯═]{5,}\s*$/gm, '')
      .replace(/\n{3,}/g, '\n\n')
      .replace(/[ \t]{2,}/g, ' ').trim();
    function isThemeBrandImage(url) {
      if (!url) return false;
      return isRulesFooterImage(url) || sameWelcomeImage(url, PANEL_FOOTER_URL) ||
        sameWelcomeImage(url, process.env.TICKET_BRANDING_IMAGE_URL) ||
        sameWelcomeImage(url, process.env.VOUCH_BRANDING_IMAGE_URL) || /\/emojis\//i.test(url);
    }
    function isThemeBrandFile(file) {
      const name = typeof file === 'string' ? file : file?.name || (typeof file?.attachment === 'string' ? file.attachment : '');
      return isChuppysFooterName(path.basename(name || '')) || isThemeBrandImage(file?.url);
    }
    const CHUPPY_CAT_URL = 'https://cdn.discordapp.com/emojis/1586180412114341918.png';
    const PAY_EMOJIS = Object.freeze({paypal:'1586179853143646360',cashapp:'1586179776123510825',chime:'1586179659522121859',zelle:'1586179727604056156',venmo:'1586179554026987640',applepay:'1586179921682636851'});
    function applyPayEmoji(c) {
      if(c.type!==2 || !/^chuppys_(?:privatepay|requestpay):/.test(c.custom_id||''))return;
      const name=String(c.label||'').replace(/^Reveal\s+/i,'').toLowerCase().replace(/[^a-z]/g,'');
      if(PAY_EMOJIS[name])c.emoji={id:PAY_EMOJIS[name],name};
    }
    function catThumbnail(c) {
      if(c.type!==17 || !Array.isArray(c.components))return;
      const parts=c.components;
      if(parts.some(x=>x.type===10 && ['**baddies proxy selling**','**How to vouch**'].includes(x.content)))return;
      if(parts.some(x=>x.type===9 && x.accessory?.type===11 && x.accessory.media?.url?.includes('/emojis/1586180412114341918.')))return;
      const count=x=>1+(x.components||[]).reduce((n,y)=>n+count(y),0)+(x.accessory?count(x.accessory):0);
      if(count(c)>36)return;
      const i=parts.findIndex((x,j)=>j>parts.findIndex(y=>y.type===10) && x.type===10 && x.content!==MARKET_FOOTER);
      if(i<0)return;
      parts.splice(i,1,{type:9,components:[parts[i]],accessory:{type:11,media:{url:CHUPPY_CAT_URL}}});
    }
    function cleanThemeEmbed(original) {
      const e = {...original};
      delete e.color; if(e.title||e.description||e.fields?.length||e.author||e.footer)e.thumbnail={url:CHUPPY_CAT_URL}; else delete e.thumbnail;
      // Internal routing and archive markers must remain readable by the bot.
      if (e.footer && !/CHUPPYS_|Question User ID:|VOUCH_ORIGIN|Private Ticket Storage/i.test(e.footer.text || '')) delete e.footer;
      if (e.author) { e.author = {...e.author}; delete e.author.icon_url; e.author.name = cleanThemeText(e.author.name) || 'Chuppys'; }
      if (e.image && isThemeBrandImage(e.image.url)) delete e.image;
      for (const key of ['title','description']) if (typeof e[key] === 'string') { e[key] = cleanThemeText(e[key]); if (!e[key]) delete e[key]; }
      if (e.fields) e.fields = e.fields.map(f => ({...f,name:cleanThemeText(f.name)||'Details',value:cleanThemeText(f.value)||'None'}));
      return e;
    }
    function cleanThemeComponents(rows) {
      return grayButtonComponents(rows).map(c => {
        if (c.type === 17) { delete c.accent_color; const heading=c.components?.find(x=>x.type===10)?.content?.match(/^\s*\*\*([^\n]+?)\*\*/)?.[1]; const key=panelBannerKey(heading); if(['cashout','giveaway','flashsale','tyboost','verify'].includes(key) && !c.components.some(x=>x.type===12)){const url=chuppysBanner(key);if(url)c.components.unshift(bannerMedia(url));} if(c.components?.some(x=>x.type===10 && /^(?:\*\*)?(?:chuppy[’']?s?\s+)?bids?[:\s*]/i.test(x.content||'')) && !c.components.some(x=>x.type===12)) {const url=chuppysBanner('roles');if(url)c.components.unshift(bannerMedia(url));} }
        if (c.components) c.components = cleanThemeComponents(c.components);
        if (c.accessory) c.accessory = cleanThemeComponents([c.accessory])[0];
        if (c.type === 2 && c.emoji && !c.label) c.label = 'Select';
        delete c.emoji; applyPayEmoji(c);
        if (c.type === 10 && typeof c.content === "string" && !c.content.startsWith("**BID: ")) c.content = (cleanThemeText(c.content) || "Details").replace(/^(\s*)- (?=18(?:\s|$))/gm, "$1\\- ");
        if (typeof c.label === 'string') c.label = cleanThemeText(c.label) || 'Select';
        if (typeof c.placeholder === 'string') c.placeholder = cleanThemeText(c.placeholder) || 'Select an option';
        if (c.options) c.options = c.options.map(o => { const n={...o,label:cleanThemeText(o.label)||'Option'};delete n.emoji;if(Object.values(ROLE_MENU_IDS).includes(c.custom_id))n.emoji={id:"1586180412114341918",name:"chuppycat"};if(n.description)n.description=cleanThemeText(n.description)||undefined;return n; });
        return c;
      });
    }
    // Persistent compatibility metadata for handlers that inspect legacy embeds.
    const nativeThemeDir = path.join(process.env.SPENDING_DATA_DIR || process.env.DATA_DIR || __dirname, 'native-theme-metadata');
    const nativeThemeFlag = 32768;
    function isArchivePayload(options) {
      return (options?.embeds || []).some(e => /CHUPPYS_(?:ARCHIVE|MANIFEST|PRIVATE_ARCHIVE)|Private Ticket Storage/i.test((e.toJSON?.() || e).footer?.text || ''));
    }
// Banner URLs: upload the supplied PNGs to a public HTTPS folder and set CHUPPYS_BANNER_BASE_URL.
function chuppysBanner(name) {
  if(["divider", "dividerskinny", "dividerskinnyclear"].includes(name)) name = "dividerclear";
  const base = String(process.env.CHUPPYS_BANNER_BASE_URL || '').trim().replace(/\/+$/, '');
  return name && fs.existsSync(path.join(__dirname,'chuppys-banners',name+'.png')) ? `attachment://chuppys-banner-${name}.png` : /^https:\/\//i.test(base) && name ? `${base}/${name}.png` : null;
}
function bannerMedia(url) { return {type:12,items:[{media:{url}}]}; }
    function isActualVouchTitle(title) { return /^(?:new vouch|(?:market|purchase|cash[ -]?out|giveaway|invite(?: challenge)?|converter|middle\s*man) vouch)$/i.test(String(title||'').trim()); }
    function bannerFreeVouch(title) { return isActualVouchTitle(title) || /^how to vouch$/i.test(String(title||'').trim()); }
    function compactPaymentText(value) {
      return typeof value === 'string' ? value.replace(/Please select a payment method below & show a screenshot after\.\s*(?:\*\*(?:cash app|paypal|venmo|chime|apple pay|zelle)\*\*\s*)*/gi, 'Please select a payment method below & show a screenshot after.') : value;
    }
    function panelBannerKey(title) {
      const t = cleanThemeText(String(title || '')).toLowerCase().trim().replace(/’/g, "'");
      if (t === "chuppy's payments") return 'roles';
      if (t === "welcome to chuppy's market") return 'roles';
      if (/\bbids?\b/.test(t) || t === 'client role') return 'roles';
      if (t === '.gg/chuppys rules' || t === 'seller rules') return 'rules';
      if (['services','jays digital shop','market'].includes(t)) return 'services';
      if (/^(?:thank you for boosting|ty for boost)/.test(t)) return 'tyboost';
      if (['boost','boosts','booster perks'].includes(t)) return 'roles';
      if (/^(?:verify to access|verification panel)/.test(t)) return 'verify';
      if (/^(?:(?:new|active|ended) )?giveaway(?:\b|$)/.test(t) && !/vouch|log|tutorial/.test(t)) return 'giveaway';
      if (t === '.gg/chuppys ranked roles' || t.startsWith('reminder to vouch')) return 'roles';
      if (['nitro','decors'].includes(t)) return t;
      if (t === 'select your roles' || t === 'welcome to chuppy\'s' || t === 'new loyal chuppy' || t === 'how to become a loyal chuppy') return 'roles';
      if (t === 'verify to access .gg/chuppys' || t === "chuppy's payments" || t === 'welcome to .gg/chuppys') return 'roles';
      if (['market tickets','chuppy tickets','jays tickets','support tickets'].includes(t)) return 'tickets';
      return null;
    }
    function softbanDisplay(value) {
      return typeof value === 'string' ? value.replace(/\bunblacklisted\b/gi, 'unsoftbanned').replace(/\bunblacklist\b/gi, 'unsoftban').replace(/\bblacklisted\b/gi, 'softbanned').replace(/\bblack[ -]?list(?:ing)?\b/gi, 'softban') : value;
    }
    const MARKET_FOOTER = "-# chuppy’s market";
    function jayBrand(value) { return /\bjay(?:['’]?s)?[\s•_-]+(?:shop|digital|tickets|boosts|nitro|decors|services|payments)/i.test(String(value||'')); }
    function marketContainer(c, jay=false) {
      if(c.type!==17 || !Array.isArray(c.components))return c;
      const parts=c.components;
      if(parts.some(x=>x.type===10 && x.content==='**How to become a Loyal Chuppy**') && !parts.some(x=>x.type===10 && /Check your profile/.test(x.content||'')))return c;
      if(jay || parts.some(x=>x.type===10 && jayBrand(x.content)))return c;
      if(!parts.some(x=>x.type===10))return c;
      const footerIndex=parts.findIndex(x=>x.type===10 && x.content===MARKET_FOOTER);
      if(footerIndex>=0){
        const footer=parts[footerIndex];
        const hasDivider=parts[footerIndex-1]?.type===14 && parts[footerIndex-1]?.divider!==false;
        if(footerIndex===parts.length-1 && hasDivider)return c;
        if(!hasDivider && parts.length>=38)return c;
        parts.splice(footerIndex,1);
        if(hasDivider)parts.splice(footerIndex-1,1);
        if(parts.at(-1)?.type!==14 || parts.at(-1)?.divider===false)parts.push({type:14,divider:true,spacing:1});
        parts.push(footer);
        return c;
      }
      if(parts.length>=37 || parts.filter(x=>x.type===10).reduce((n,x)=>n+String(x.content||"").length,0)+MARKET_FOOTER.length>4000)return c;
      if(parts.at(-1)?.type!==14)parts.push({type:14,divider:true,spacing:1});
      parts.push({type:10,content:MARKET_FOOTER});
      return c;
    }
    function decorativeDivider(c, resolve=chuppysBanner) {
      if(c.type!==17 || !Array.isArray(c.components))return;
      const parts=c.components;
      if(!parts.some(x=>x.type===10 || x.type===9) || parts.some(x=>x.type===10 && jayBrand(x.content)))return;
      const copy = parts.flatMap(x=>x.type===10?[x.content]:x.type===9?(x.components||[]).filter(y=>y.type===10).map(y=>y.content):[]).filter(t=>t && t!==MARKET_FOOTER);
      if(parts.some(x=>x.type===10 && ['**baddies proxy selling**','**How to vouch**'].includes(x.content)))return;
      const heading = String(copy[0]||'').replace(/^[*#\s]+|[*\s]+$/g,'');
      const isVouch = /\bvouch(?:es)?\b/i.test(heading) && !/tutorial|how to|reminder|instructions/i.test(heading);
      if(isVouch){
        const art=/(?:^|[/:])(?:chuppys-banner-)?(?:divider|dividerskinny|dividerclear|dividerskinnyclear)\.png(?:[?#]|$)/i;
        for(let i=parts.length-1;i>=0;i--){const x=parts[i];if(x.type!==12)continue;const items=(x.items||[]).filter(y=>!art.test(y.media?.url||''));if(!items.length)parts.splice(i,1);else x.items=items;}
        return;
      }
      const compact = !isVouch && (/^2\. Check your profile$/i.test(heading.split("\n")[0]) || /^(?:up for grabs|staff response reminder|ticket reminder|verification ticket|.*confirmation|.*confirmed|.*completed|.*reminder|.*claimed|.*closed|.*reopened)$/i.test(heading) || (!panelBannerKey(heading) && copy.join(' ').length<=350 && !parts.some(x=>x.type===1 && (x.components||[]).some(y=>y.type===3))));
      if(compact){
        const art=/(?:^|[/:])(?:chuppys-banner-)?(?:divider|dividerskinny|dividerclear|dividerskinnyclear)\.png(?:[?#]|$)/i;
        for(let i=parts.length-1;i>=0;i--){const x=parts[i];if(x.type!==12)continue;const items=(x.items||[]).filter(y=>!art.test(y.media?.url||''));if(!items.length)parts.splice(i,1);else if(items.length!==x.items.length)x.items=items;}
        return;
      }
      if(parts.some(x=>x.type===12 && (x.items||[]).some(i=>/\/(?:chuppys-banner-)?(?:roles|rules|tickets|boosts|services|nitro|decors|cashout|giveaway|flashsale|tyboost|verify|pay|divider|dividerskinny|dividerclear|dividerskinnyclear)\.png(?:[?#]|$)/i.test(i.media?.url||''))))return;
      if(parts.length>=30)return;
      const url=resolve('divider');if(!url)return;
      const idx=parts.findIndex(x=>x.type===10 && x.content===MARKET_FOOTER);
      parts.splice(idx>0 && parts[idx-1].type===14?idx-1:idx>=0?idx:parts.length,0,bannerMedia(url));
    }
    function nativeThemeConvert(body, payload) {
      const embeds = body.embeds;
      const mustUseV2 = !!(Number(body.flags || 0) & nativeThemeFlag) || !!payload.target?.flags?.has?.(nativeThemeFlag) || !!payload.target?.message?.flags?.has?.(nativeThemeFlag);
      // Archive uploads must retain standard Discord attachment handling and durable markers.
      // Keep these embeds colorless; do not convert file-bearing archives to V2.
      if (!mustUseV2 && embeds.some(e => /CHUPPYS_ARCHIVE|CHUPPYS_MANIFEST|Private Ticket Storage/i.test(e.footer?.text || ''))) return;
      if (!mustUseV2 && (payload.options?.files?.length || body.attachments?.length)) return;
      const logLayout = embeds.some(e => /log|archive|transcript|private ticket|ticket counter|ticket report/i.test(e.title || '') || /CHUPPYS_ARCHIVE|Private Ticket Storage/i.test(e.footer?.text || ''));
      const rows = body.components || [];
      const text = content => ({type:10,content});
      const sep = () => ({type:14,divider:true,spacing:1});
      const parts = [];
      const add = value => {
        if (!value) return;
        while (value.length > 3900) { let n=value.lastIndexOf('\n',3900); if(n<1)n=3900; parts.push(text(value.slice(0,n))); value=value.slice(n).trimStart(); }
        if(value)parts.push(text(value));
      };
      for (const e of embeds) {
        if(parts.length){const divider=chuppysBanner("dividerclear");parts.push(divider?bannerMedia(divider):sep());}
        if (/^chuppy[’']s payments$/i.test(e.title||'') && rows.length) e.description=compactPaymentText(e.description);
        const bannerKey = panelBannerKey(e.title) || (/Please click the button below for the client role/i.test(e.description || "") ? "roles" : null);
        const banner = chuppysBanner(bannerKey || "");
        if (bannerKey && banner) parts.push(bannerMedia(banner));
        if(e.author?.name)add(e.author.name);
        if(e.title){add('**'+e.title+'**');parts.push(sep());}
        const shopPanel = ['nitro','decors','boost','services'].includes(e.title) && e.footer?.text === 'CHUPPYS_SHOP_PANEL';
        if (shopPanel) {
          if (e.title === 'boost' && e.fields?.length === 2) {
            const left = [e.fields[0].name, ...e.fields[0].value.split('\n')];
            const right = [e.fields[1].name, ...e.fields[1].value.split('\n')];
            const lines = left.map((line, i) => line.padEnd(17, '\u00a0') + (right[i] || ''));
            add('```\n' + lines.join('\n') + '\n```');
          } else add(e.description);
          parts.push(sep());
          add('-# .gg/chuppys jays shop');
        } else if (logLayout) {
          add(e.description);
          for (const f of e.fields || []) { if(parts.length && parts.at(-1).type !== 14) parts.push(sep()); add('**'+f.name+'**\n'+f.value); }
        } else add([e.description,...(e.fields||[]).map(f=>'**'+f.name+'**\n'+f.value)].filter(Boolean).join('\n\n'));
        if(e.image?.url && e.image.url !== banner)parts.push({type:12,items:[{media:{url:e.image.url}}]});
        if(e.url && !/[?&]chuppys_(?:state_v3|counter_v1)=/.test(e.url))add('[Open link]('+e.url+')');
        if(e.timestamp && Number.isFinite(Date.parse(e.timestamp)))add('<t:'+Math.floor(Date.parse(e.timestamp)/1000)+':f>');
      }
      while(parts.at(-1)?.type===14)parts.pop();
      if(!parts.length)add('Details');
      if(rows.length)parts.push(sep());
      if(!parts.some(x=>x.type===10 && jayBrand(x.content))) {if(parts.at(-1)?.type!==14)parts.push(sep());parts.push(text(MARKET_FOOTER));}
      const count = 1+parts.length+rows.reduce((n,r)=>n+1+(r.components?.length||0),0)+(body.content?1:0);
      if(count>40 || parts.filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)+(body.content?.length||0)>4000) {if(mustUseV2)throw Error('Existing native message exceeds safe conversion limits');console.warn('[THEME] Oversized legacy payload retained');return;}
      fs.mkdirSync(nativeThemeDir,{recursive:true});
      let id, file;
      const metadata=JSON.stringify({embeds,content:body.content||'',rows});
      for(;;){id=require('node:crypto').randomInt(100000000,2147483647);file=path.join(nativeThemeDir,id+'.json');try{fs.writeFileSync(file,metadata,{flag:'wx',mode:0o600});break;}catch(e){if(e.code!=='EEXIST')throw e;}}
      body.components=[...(body.content?[text(body.content)]:[]),{type:17,id,components:[...parts,...rows]}];
      marketContainer(body.components.at(-1));
      body.content=null;body.embeds=[];body.flags=Number(body.flags||0)|nativeThemeFlag;
      if (mustUseV2) { delete body.embeds; delete body.content; }
       // V2 text mentions must be included in allowed_mentions to resolve reliably.
       if (embeds.some(e => /^new vouch$/i.test(e.title || ''))) {
         const ids = [...new Set([...JSON.stringify(embeds).matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]))];
         if (ids.length) body.allowed_mentions = {parse:[],users:ids.slice(0,100),replied_user:false};
       }

    }
    {
      const proto=require('discord.js').Message.prototype;
      const patch=proto._patch;
      proto._patch=function(data){
        const result=patch.call(this,data);
        if(!this.flags?.has(nativeThemeFlag)||!Array.isArray(data.components)||this.author?.id!==this.client.user?.id)return result;
        for(const c of data.components){
          if(c.type!==17||!c.id)continue;
          try{
            const meta=JSON.parse(fs.readFileSync(path.join(nativeThemeDir,Number(c.id)+'.json'),'utf8'));
            this.nativeThemeRawComponents=this.components;
            // Restore logical metadata without calling Message._patch on an incomplete API object.
            const { Embed } = require('discord.js');
            this.embeds = (meta.embeds || []).map(e => new Embed(e));
            this.content = meta.content || '';
            const container = this.nativeThemeRawComponents.find(x => x.id === c.id || x.data?.id === c.id) || this.nativeThemeRawComponents.find(x => x.type === 17);
            this.components = [...this.nativeThemeRawComponents.filter(x => x.type === 1), ...(container?.components || []).filter(x => x.type === 1)];
            break;
          }catch(e){if(e.code!=='ENOENT')console.warn('[THEME METADATA]',e.message);}
        }
        return result;
      };
    }
    {
      const proto = require('discord.js').MessagePayload.prototype;
      const previous = proto.resolveBody;
      const previousFiles = proto.resolveFiles;
      if (typeof previousFiles === 'function') proto.resolveFiles = function (...args) {
        if (!isArchivePayload(this.options) && Array.isArray(this.options?.files)) this.options = {...this.options, files:this.options.files.filter(f=>!isThemeBrandFile(f))};
        return previousFiles.apply(this,args);
      };
      proto.resolveBody = function (...args) {
        if (!isArchivePayload(this.options) && Array.isArray(this.options?.files)) this.options = {...this.options, files:this.options.files.filter(f=>!isThemeBrandFile(f))};
        const result = previous.apply(this,args);
        const body = result.body;
        if (body) {
          if (typeof body.content === 'string') body.content = cleanThemeText(body.content);
          if (Array.isArray(body.embeds)) body.embeds = body.embeds.map(e => { if (!isArchivePayload(this.options)) return cleanThemeEmbed(e); const copy={...e}; delete copy.color; delete copy.thumbnail; return copy; }).filter(e=>e.title||e.description||e.fields?.length||e.image||e.author||e.footer);
          if (Array.isArray(body.components)) body.components = cleanThemeComponents(body.components);
          // Convert all legacy embed payloads, retaining logical metadata off-message.
          const target = this.target?.nativeThemeRawComponents ? this.target : this.target?.message?.nativeThemeRawComponents ? this.target.message : null;
          if(target && !body.embeds?.length && !body.components?.some(c=>c.type===17) && (body.components!==undefined || body.content!==undefined)) {
            body.embeds=target.embeds.map(e=>e.toJSON());
            if(body.components===undefined)body.components=target.components.map(c=>c.toJSON());
            if(body.content===undefined)body.content=target.content;
          }
          if (body.embeds?.length && !body.components?.some(c=>c.type===17)) {
            nativeThemeConvert(body, this);
          }
          if (!isArchivePayload(this.options) && Array.isArray(body.components)) {
            const jay = jayBrand(this.target?.name || this.target?.channel?.name || this.target?.message?.channel?.name);
            for (const c of body.components) { if (!jay) {marketContainer(c); decorativeDivider(c);} catThumbnail(c); }
          }
          if (Array.isArray(body.components) && body.components.some(c=>c.type===17 && c.components?.some(x=>x.type===10 && /^\*\*BID: /i.test(x.content||'')))) {
            const users=[...new Set([...JSON.stringify(body.components).matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]))];
            if(users.length<=100)body.allowed_mentions={...body.allowed_mentions,parse:[],users,replied_user:false};
          }
          // Preserve the requested cat bullets on the main rules panel only.
          for(const c of body.components||[])if(c.type===17&&c.components?.some(x=>x.type===10&&x.content==='**.gg/chuppys rules**')){
            const ruleText=c.components.find(x=>x.type===10&&(x.content?.includes('Discrimination, including racism and homophobia') || x.content?.includes('Any racism or homophobia is prohibited')));
            if(ruleText)ruleText.content=SERVER_RULES.map(r=>'<:chuppycat:1586180412114341918> '+r).join('\n\n');
          }
          const bannerNames = [...new Set([...JSON.stringify(body.components || []).matchAll(/attachment:\/\/chuppys-banner-([a-z]+)\.png/g)].map(m=>m[1]))];
          if (bannerNames.length) {
            const files = [...(this.options.files || [])];
            const attachments = [...(body.attachments || [])];
            const old = this.target?.attachments || this.target?.message?.attachments;
            if (body.attachments == null && old) for (const a of old.values()) if (!a.name.startsWith('chuppys-banner-')) attachments.push({id:a.id});
            for (const name of bannerNames) {
              const filename = `chuppys-banner-${name}.png`;
              const file = path.join(__dirname,'chuppys-banners',name+'.png');
              if (!fs.existsSync(file)) continue;
              attachments.push({id:files.length,filename});
              files.push({attachment:file,name:filename});
            }
            this.options = {...this.options,files}; body.attachments=attachments;
          }
          // V2 edits must never carry legacy embeds, even if a caller supplies both.
          if ((Number(body.flags || 0) & nativeThemeFlag) && body.embeds?.length) {
            throw Error('Unsafe native message edit: legacy embeds remain');
          }


        }
        return result;
      };
    }
    // Explicit owner-only migration; no reposts, no changes to customer messages.
    let cleanMigrationRunning = false;
    async function runThemeMigration(message, logsOnly = false) {
      if (!message.guild || message.author.bot || (GUILD_ID && message.guild.id !== GUILD_ID)) return; 
      if (message.author.id !== message.guild.ownerId && !message.member?.roles.cache.has(OWNER_ROLE_ID)) return;
      if (cleanMigrationRunning) return;
      cleanMigrationRunning = true;
      let updated=0, failed=0, skipped=0, reactionsRemoved=0;
      try {
        const channels = await message.guild.channels.fetch();
        for (const ch of channels.values()) {
          if (logsOnly && ![BLACKLIST_LOG_CHANNEL_ID, '1570913954333728808'].includes(ch?.id) && !/(?:log|transcript|archive)/i.test(ch?.name || '')) continue;
          if (logsOnly && ch?.id === '1571112668037644388') continue;
          if (!ch?.messages?.fetch || !ch.permissionsFor(message.guild.members.me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory])) { skipped++; continue; }
          let before;
          try {
            while (true) {
              const batch = await ch.messages.fetch({limit:100,cache:false,...(before?{before}:{})});
              if (!batch.size) break;
              for (const post of batch.values()) {
                for (const r of post.reactions.cache.values()) if (!logsOnly && r.me && r.emoji.id !== "1586180412114341918" && /bunny|chuppy/i.test(r.emoji.name || "")) { try { await r.users.remove(client.user.id); reactionsRemoved++; } catch(e) { failed++; } }
                if (post.author.id !== client.user.id || !post.editable) continue;
                const roleType = Object.keys(ROLE_MENU_CONFIG).find(type => isRolePanelMessage(post,type));
                if (roleType) {
                  if (ch.id === ROLES_CHANNEL_ID) continue; // use refreshroles to consolidate safely
                  try { await post.edit({...makeRolePanel(roleType),content:null,embeds:[]}); updated++; }
                  catch(e) { failed++; console.warn('[ROLE THEME]',post.id,e.message); }
                  continue;
                }
                if (post.flags?.has(32768)) {
                  if (logsOnly && post.nativeThemeRawComponents && post.embeds.length) {
                    try { await post.edit({content:post.content,embeds:post.embeds.map(e=>e.toJSON()),components:post.components.map(c=>c.toJSON()),allowedMentions:NONE}); updated++; } catch(e) { failed++; console.warn('[LOG THEME]',post.id,e.message); }
                    continue;
                  }
                  const original = (post.nativeThemeRawComponents || post.components).map(c=>c.toJSON());
                  const components = cleanThemeComponents(original);
                  if (JSON.stringify(original)!==JSON.stringify(components)) {
                    try { await post.edit({components,allowedMentions:NONE}); updated++; }
                    catch(e) { failed++; console.warn('[V2 THEME]',post.id,e.message); }
                  }
                  continue;
                }
                const keep = [...post.attachments.values()].filter(a=>!isThemeBrandFile(a));
                const removed = keep.length !== post.attachments.size;
                const old = post.embeds.map(e=>e.toJSON());
                const embeds = old.map(cleanThemeEmbed).filter(e=>e.title||e.description||e.fields?.length||e.image||e.author||e.footer);
                const content = cleanThemeText(post.content);
                const oldRows = post.components.map(c=>c.toJSON());
                const components = cleanThemeComponents(oldRows);
                if (!old.length && content === post.content && !removed && JSON.stringify(oldRows)===JSON.stringify(components)) continue;
                if (!content && !embeds.length && !components.length && !keep.length) { skipped++; continue; }
                try { await post.edit({content,embeds,components,attachments:keep.map(a=>({id:a.id})),allowedMentions:NONE});updated++; } catch(e) {failed++;console.warn('[CLEAN THEME]',post.id,e.message);}
              }
              const next=batch.last().id;if(next===before||batch.size<100)break;before=next;
            }
          } catch(e) {failed++;console.warn('[CLEAN THEME]',ch.id,e.message);}
        }
      } finally {cleanMigrationRunning=false;await message.channel.send({content:`Clean theme migration finished. Updated: ${updated}. Channel names unchanged. Bot reactions removed: ${reactionsRemoved}. Errors: ${failed}. Skipped channels: ${skipped}.`,allowedMentions:NONE}).catch(console.error);}
    }
    client.on(Events.MessageCreate, async message => {
      const cmd = message.content.trim().toLowerCase();
      if ([",cleantheme", ",refreshlogs"].includes(cmd)) await runThemeMigration(message, cmd === ",refreshlogs");
    });


    // Repair existing V2 vouch mentions in place using the original component IDs and text.
    const vouchLogBuyers = Object.freeze({
  "1583258496949031037": "1311276761987809333",
  "1583259026823581878": "1070154537161203742",
  "1583260859583438998": "1565355886279393281",
  "1583269498054643796": "1363314719452041398",
  "1583184804193636454": "1498459940896116967",
  "1583225525055520878": "1153103431318372364",
  "1583231811264450581": "1565355886279393281",
  "1583249403752222790": "1356110491747094660",
  "1583256855767941151": "1311276761987809333",
  "1583131052291920053": "1006077446933721158",
  "1583173607763484723": "1565355886279393281",
  "1583174633891434567": "979242820093227089",
  "1582634482098241607": "834746360019943434",
  "1582637088992403558": "1133466795366424659",
  "1582637250632745011": "1133466795366424659",
  "1582863513884426332": "1313018564608786446",
  "1582896031505322085": "1500281364476461247",
  "1582907034813341730": "1334046993303080986",
  "1582954392783556710": "1515094775177543682",
  "1583070499414745150": "842154018809708574",
  "1583090349583368263": "1311276761987809333",
  "1583109673781829733": "1311276761987809333",
  "1583130814072356915": "1006077446933721158",
  "1582549199340310620": "1070154537161203742",
  "1582555998982250509": "1006077446933721158",
  "1582600314333171762": "1530733554869473320",
  "1582601513954713652": "1381473377696350238",
  "1582531098317955152": "992718625838481448",
  "1582532088391934034": "1344561330559914027",
  "1582532712634519616": "992718625838481448",
  "1582541338681811056": "1006077446933721158",
  "1582524734262739045": "1399860063325130863",
  "1582526644898238495": "663910069288697871",
  "1582527300132667505": "1399860063325130863",
  "1582527792598351995": "663910069288697871",
  "1582495241162727475": "827842654406574100",
  "1582498807378346027": "1023260637910024252",
  "1582501722486743172": "951585459220389909",
  "1582523642745720978": "1399860063325130863",
  "1584230562644893748": "1399551095881207942",
  "1584338619626422273": "1399551095881207942",
  "1584359853256867961": "1133466795366424659",
  "1584361854547792086": "1542732823386136627",
  "1579303660490334308": "1484688432470036628",
  "1579406325253939325": "1566391911277662220",
  "1579439544997122059": "1566391911277662220",
  "1579602691410366465": "1523103876591386810",
  "1579628018505351324": "1188287035295928471",
  "1579668856983785635": "1379253570913701968",
  "1579691584985890869": "1565355886279393281",
  "1579708971688923257": "1530733554869473320",
  "1579709185728315402": "1381473377696350238",
  "1579845981493665832": "1459903723798134885",
  "1579886939908083772": "1004565614049894420",
  "1579891639822975206": "1398772218359451668",
  "1579989166190759937": "1104932416713396265",
  "1580001368662347799": "1328144603257376808",
  "1580347821452951663": "1004459203131351160",
  "1580363361382834278": "1530733554869473320",
  "1580371906903801908": "533509324887293972",
  "1580389863159763026": "1510447203842527235",
  "1580691890100109333": "1384862796486938764",
  "1580767417863241759": "1525138983883898891",
  "1580768413335298151": "1328144603257376808",
  "1580879124799557633": "1530733554869473320",
  "1580940979853332570": "1530733554869473320",
  "1581046955897790525": "1420774329129635841",
  "1581049326707146895": "1444798283317903583",
  "1581084287225167933": "1381473377696350238",
  "1581135796939919362": "1384862796486938764",
  "1581389554206904423": "1477158986829664402",
  "1581405139653107834": "1241168751655911475",
  "1581416796198535282": "1549575106651492456",
  "1581461137676042260": "1394835754013950062",
  "1581463064287649792": "1394835754013950062",
  "1581760870005080114": "1567673963222532277",
  "1581772918982053980": "1530733554869473320",
  "1581792855285047390": "1523103876591386810",
  "1581811087031017564": "1477158986829664402",
  "1581845067268890724": "1549575106651492456",
  "1581845902258081994": "1328144603257376808",
  "1581852381417836607": "1138678093616271572",
  "1582091563411181591": "952666773893836830",
  "1582091943188500587": "1311276761987809333",
  "1582177260348243969": "1557513983907594324",
  "1582181382602494003": "1530733554869473320",
  "1582181644016820266": "1530733554869473320",
  "1582238032763953173": "1429265510205493289",
  "1582248682034692238": "1399860063325130863",
  "1582252100983726081": "951585459220389909",
  "1582260750192476224": "1576413080018227336",
  "1582269217925767229": "1576413080018227336",
  "1582481507019399259": "1292126109311176807",
  "1582485952130191442": "1530733554869473320",
  "1582494821820661826": "1404593787509936128",
  "1583272217465065533": "1311276761987809333",
  "1583281739969859624": "1535956608335487046",
  "1583313155122135176": "1349425277100626003",
  "1583314368811241533": "1356110491747094660",
  "1583329712023933081": "1477158986829664402",
  "1583339208976638063": "1549575106651492456",
  "1583375357975728271": "1384862796486938764",
  "1583400890428297306": "1457452077918847199",
  "1583400959273603086": "979242820093227089",
  "1583401548682240124": "1457452077918847199",
  "1583402060827852821": "1358058459060244480",
  "1583539152329379880": "1523103876591386810",
  "1583544144238739588": "1358058459060244480",
  "1583553617644884009": "1006077446933721158",
  "1583553886013358163": "1006077446933721158",
  "1583554178477858848": "1006077446933721158",
  "1583554271851454517": "1006077446933721158",
  "1583562733213847572": "1583233204951973890",
  "1583569535699521618": "1565355886279393281",
  "1583574451646238791": "1531940137469218826",
  "1583575238489153580": "1530733554869473320",
  "1583582644229115996": "979242820093227089",
  "1583584892367937698": "1477158986829664402",
  "1583634060134191207": "1253236396844519485",
  "1583635501716480010": "1253236396844519485",
  "1583652108819763321": "1089358434295611572",
  "1583665462363947129": "1153542387843469413",
  "1583670549714833500": "1341202955789013002",
  "1583679487541780675": "979242820093227089",
  "1583738655053189163": "1356110491747094660",
  "1583891564755947710": "1508025525602619563",
  "1583891952204644363": "1508025525602619563",
  "1583903371566514177": "824694926176288819",
  "1583921459703845026": "1385633938890031146",
  "1583922076987822121": "1523103876591386810",
  "1583985686569296025": "1311276761987809333",
  "1583988350040277023": "951585459220389909",
  "1584005050823475413": "1385633938890031146",
  "1584018812032913620": "1450670945000886348",
  "1584024300560711681": "853223996094808094",
  "1584037874381365339": "1427390569939861628",
  "1584040640277385268": "1551797790890528923",
  "1584073035265220678": "1543208370230530146",
  "1584123784020107318": "827842654406574100"
});
    let vouchMentionRepairRunning = false;
    async function repairVouchMentions(guild, dryRun = true) {
      if (vouchMentionRepairRunning) throw Error('Vouch repair already running');
      vouchMentionRepairRunning = true;
      const seen=new Set(), matched=new Set(), errors=[], accessible=[];
      let scanned=0, found=0, eligible=0, edited=0, correct=0, review=0, failed=0;
      const buyerLine=/^(\s*(?:\*\*)?(?:client|buyer|customer|vouched by|submitted by)(?:\*\*)?\s*:(?:\*\*)?[ \t]*)([^\r\n]+)/im;
      const buyerLabel=/^(?:client|buyer|customer|vouched by|submitted by)\s*:?$/i;
      const title=/\b(?:new vouch|(?:market|purchase|cash[ -]?out|giveaway|invite(?: challenge)?|converter|middle\s*man) vouch)\b/i;
      const report=(where,e)=>{failed++;const s=`${where}: ${e?.message||e}`;if(errors.length<20)errors.push(s);console.warn('[VOUCH REPAIR]',s);};
      const walk=(nodes,fn)=>{for(const c of nodes||[]){if(c.type===10)fn(c,'content');if(c.components)walk(c.components,fn);if(c.accessory?.type===10)fn(c.accessory,'content');}};
      const userCache=new Map();
      async function inspect(post,channelId){
        if(!post?.id||seen.has(post.id))return;seen.add(post.id);scanned++;
        if(post.author?.id!==client.user.id)return;
        const logged=vouchLogBuyers[post.id];
        const components=JSON.parse(JSON.stringify(post.components||[]));
        const embeds=JSON.parse(JSON.stringify(post.embeds||[]));
        const texts=[];walk(components,(o,k)=>texts.push(o[k]||''));
        for(const e of embeds)texts.push(e.title||'',e.description||'');
        if(!logged&&!title.test(texts.join('\n')))return;
        found++;if(logged)matched.add(post.id);
        const slots=[];
        const add=(o,k)=>{const m=String(o[k]||'').match(buyerLine);if(m)slots.push({o,k,m});};
        walk(components,add);
        for(const e of embeds){add(e,'description');for(const f of e.fields||[]){if(buyerLabel.test(String(f.name||'').replace(/\*/g,'').trim()))slots.push({o:f,k:'value',m:['', '',f.value],field:true});}}
        if(slots.length!==1){review++;return;}
        const {o,k,m,field}=slots[0];const old=m[2].trim();
        const labelCorrect=field ? /^client\s*:?$/i.test(String(o.name||'').replace(/\*/g,'').trim()) : /\bclient\b/i.test(m[1]);
        const clientPrefix=prefix=>prefix.replace(/buyer|customer|vouched by|submitted by/i,'client');
        const existing=old.match(/^<@!?(\d{17,20})>$/)?.[1];
        if(logged&&existing&&logged!==existing){review++;return;}
        let id=logged||existing;
        if(!id && /^@[a-z0-9_.]{2,32}$/i.test(old) && !/^@unknown[-_ ]?user$/i.test(old)){
          const name=old.slice(1).toLowerCase();
          const members=await guild.members.search({query:name,limit:100});
          const exact=[...members.values()].filter(m=>m.user.username.toLowerCase()===name);
          if(exact.length===1)id=exact[0].id;
        }
        if(!id){review++;return;}
        let user=userCache.get(id);if(!user){user=await client.users.fetch(id);userCache.set(id,user);}
        if(!user?.username){review++;return;}
        const display=`<@${id}>`;
        // V2 needs the user in the message mention metadata, not just the text.
        if(labelCorrect && old===display && (!(post.flags & nativeThemeFlag) || (post.mentions||[]).some(u=>u.id===id))){correct++;return;}
        eligible++;if(dryRun)return;
        o[k]=field?display:o[k].replace(buyerLine,(_,prefix)=>clientPrefix(prefix)+display);
        if(field)o.name=clientPrefix(o.name);
        const ids=[...new Set([...JSON.stringify({components,embeds,content:post.content||''}).matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]))];
        const body={allowed_mentions:{parse:[],users:ids.slice(0,100),replied_user:false}};
        if(post.flags & nativeThemeFlag)body.components=components;
        else {body.embeds=embeds.map(e=>{const {type,provider,video,...rest}=e;return rest;});}
        await client.rest.patch(Routes.channelMessage(channelId,post.id),{body});edited++;
        for(const c of components){if(c.type!==17||!c.id)continue;const file=path.join(nativeThemeDir,Number(c.id)+'.json');if(!fs.existsSync(file))continue;try{const meta=JSON.parse(fs.readFileSync(file,'utf8'));for(const e of meta.embeds||[]){if(typeof e.description==='string')e.description=e.description.replace(buyerLine,(_,prefix)=>clientPrefix(prefix)+display);for(const f of e.fields||[])if(buyerLabel.test(String(f.name||'').replace(/\*/g,'').trim())){f.value=display;f.name=clientPrefix(f.name);}}fs.writeFileSync(file,JSON.stringify(meta));}catch(e){report('metadata '+post.id,e);}}
      }
      try{
        for(const channelId of VOUCH_SOURCE_CHANNEL_IDS){let before;let count=0;try{
          for(;;){const page=await client.rest.get(Routes.channelMessages(channelId),{query:new URLSearchParams({limit:'100',...(before?{before}:{})})});if(!Array.isArray(page))throw Error('Unexpected Discord response');if(!before)accessible.push(channelId);if(!page.length)break;
            for(const post of page){count++;try{await inspect(post,channelId);}catch(e){report(channelId+'/'+post.id,e);}}
            const next=page[page.length-1]?.id;if(!next||next===before)throw Error('Pagination stalled');before=next;if(page.length<100)break;
          }
        }catch(e){report('channel '+channelId,e);}console.log('[VOUCH REPAIR SCAN]',channelId,count);}
        // Independently fetch exact logged IDs missed by pagination. Never infer buyer by order.
        for(const id of Object.keys(vouchLogBuyers)){if(matched.has(id)||seen.has(id))continue;for(const channelId of accessible){try{const post=await client.rest.get(Routes.channelMessage(channelId,id));await inspect(post,channelId);break;}catch(e){if(Number(e.code)!==10008&&Number(e.status)!==404){report('direct '+channelId+'/'+id,e);}}}}
        const summary=`Vouch ${dryRun?'preview':'repair'}: ${scanned} messages scanned, ${found} vouches found, ${eligible} eligible, ${edited} edited, ${correct} already correct, ${review} need review, ${failed} errors. Exact logs located: ${matched.size}/${Object.keys(vouchLogBuyers).length}.`;
        return (summary+(errors.length?'\n'+errors.slice(0,6).join('\n'):'')).slice(0,1900);
      }finally{vouchMentionRepairRunning=false;}
    }
    client.on(Events.MessageCreate, async message=>{
      const cmd=message.content.trim().toLowerCase();
      if(![',repairvouches',',repairvouches apply'].includes(cmd)||!message.guild||message.author.bot||(GUILD_ID&&message.guild.id!==GUILD_ID))return;
      if(message.author.id!==message.guild.ownerId&&!message.member?.roles.cache.has(OWNER_ROLE_ID))return;
      const sendRepairStatus = async content => client.rest.post(Routes.channelMessages(message.channelId || message.channel.id), {body:{content:String(content).slice(0,1900),allowed_mentions:{parse:[],replied_user:false}}});
      try {
        const result = await repairVouchMentions(message.guild,cmd===',repairvouches');
        console.log('[VOUCH REPAIR RESULT]',result);
        await sendRepairStatus(result);
      } catch(e) {
        console.error('[VOUCH MENTION REPAIR]',e?.stack || e);
        await sendRepairStatus('Vouch repair error: '+String(e?.message || e).slice(0,1500)).catch(err=>console.error('[VOUCH REPAIR REPORT]',err?.stack || err));
      }
    });

    bunny.bind(client);

    // ============================================================
    // LOYAL CHUPPYS — SERVER TAG ANNOUNCEMENTS
    // Detect the actual Discord server identity, not nickname or text.
    // Existing tag wearers are silently baselined when the bot starts.
    // ============================================================
    const loyalTagStates = new Map();
    const LOYAL_TAG_CHANNEL_ID = "1580210950462640198";
    const LOYAL_TAG_ROLE_ID = "1567054817149325464";
    const loyalRoleQueues = new Map();
    const LOYAL_TUTORIAL_CHANNEL_ID = "1567084939646730271";
    const LOYAL_TUTORIAL_TITLE = "How to become a Loyal Chuppy";
    const LOYAL_TUTORIAL_IMAGES = ["loyal-tag-settings.jpeg", "loyal-tag-profile.jpeg"];
    function cleanRolePanel(title, description, extra = []) {
      return {flags:32768, components:[{type:17,components:[...(chuppysBanner(title === 'Select your roles' ? 'roles' : panelBannerKey(title) || '') && (title === 'Select your roles' || panelBannerKey(title)) ? [bannerMedia(chuppysBanner(title === 'Select your roles' ? 'roles' : panelBannerKey(title)))] : []),{type:10,content:'**'+cleanThemeText(title)+'**'},{type:14,divider:true,spacing:1},{type:10,content:cleanThemeText(description)},...extra]}],allowedMentions:NONE};
    }
    function rolePanelMatches(post, title) {
      return post.embeds.some(e=>normalizePanelTitle(e.title)===normalizePanelTitle(title)) || (post.nativeThemeRawComponents || post.components).some(c=>c.toJSON().components?.some(x=>x.type===10 && x.content==='**'+cleanThemeText(title)+'**'));
    }
    async function upsertLoyalTutorial(guild) {
      if (GUILD_ID && guild.id !== GUILD_ID) throw Error("Wrong server");
      const channel = await guild.channels.fetch(LOYAL_TUTORIAL_CHANNEL_ID);
      const files = LOYAL_TUTORIAL_IMAGES.map(name => ({attachment:path.join(__dirname,name),name}));
      if (files.some(file => !fs.existsSync(file.attachment))) throw Error("Upload loyal-tag-settings.jpeg and loyal-tag-profile.jpeg beside index.js first.");
      const divider = chuppysBanner("dividerclear");
      if (!divider) throw Error("Upload dividerclear.png to chuppys-banners first.");
      const payload = cleanRolePanel(LOYAL_TUTORIAL_TITLE, `Want the <@&${LOYAL_TAG_ROLE_ID}> role? Rep our server tag!\n\n**1. Equip our tag**\nOpen your Discord profile settings, find **Server Tag**, select **chuppy’s market**, then save your changes.`, [
        {type:12,items:[{media:{url:`attachment://${LOYAL_TUTORIAL_IMAGES[0]}`}}]}
      ]);
      payload.components.push({type:17,components:[bannerMedia(divider)]}, {type:17,components:[
        {type:10,content:`**2. Check your profile**\nKeep the server tag equipped to receive and retain <@&${LOYAL_TAG_ROLE_ID}> automatically. Contact staff if the role does not appear.`},
        {type:12,items:[{media:{url:`attachment://${LOYAL_TUTORIAL_IMAGES[1]}`}}]}
      ]});
      return upsertBotMessage(channel, post=>rolePanelMatches(post,LOYAL_TUTORIAL_TITLE), {...payload,files,attachments:[]},10);
    }
    // Refresh only recognized loyal/boost announcements in their existing channels.
    let loyalBoostRefreshRunning = false;
    async function refreshLoyalBoostHistory(guild) {
      if (loyalBoostRefreshRunning) throw Error("A refresh is already running.");
      loyalBoostRefreshRunning = true;
      let updated=0, failed=0, scanned=0;
      try {
        for (const [channelId, titlePattern] of [
          [LOYAL_TAG_CHANNEL_ID, /^(?:new loyal chuppy|new loyal chuppys)$/i],
          [BOOST_ANNOUNCEMENT_CHANNEL_ID, /^thank you for boosting(?:\s+.*)?!?$/i]
        ]) {
          let before;
          try {
            for (;;) {
              const page=await client.rest.get(Routes.channelMessages(channelId),{query:new URLSearchParams({limit:'100',...(before?{before}:{})})});
              if (!Array.isArray(page)) throw Error('Invalid history response');
              if (!page.length) break;
              for (const post of page) {
                const giveawayControls=c=>String(c.custom_id||'').startsWith('chuppys_giveaway:')||(c.components||[]).some(giveawayControls)||(c.accessory&&giveawayControls(c.accessory));
                if((post.components||[]).some(giveawayControls)||JSON.stringify(post.components||[]).includes('This giveaway has ended')||JSON.stringify(post.components||[]).includes('This giveaway was cancelled')){skipped++;continue;}
                scanned++;
                if (post.author?.id!==client.user.id) continue;
                const plainTitle=x=>cleanThemeText(String(x||'')).replace(/\*/g,'').trim();
                const raw=post.components||[];
                const existing=raw.find(c=>c.type===17 && c.components?.some(x=>x.type===10 && titlePattern.test(plainTitle(x.content))));
                const embed=(post.embeds||[]).find(e=>titlePattern.test(plainTitle(e.title)));
                if (!existing && !embed) continue;
                try {
                  let components;
                  if (existing) {
                    components=cleanThemeComponents(JSON.parse(JSON.stringify(raw)));
                  } else {
                    // Do not discard additional embeds or interactive controls.
                    if (post.embeds.length!==1 || raw.length) continue;
                    const e=cleanThemeEmbed(embed);
                    const extra=[];
                    for(const f of e.fields||[]) extra.push({type:14,divider:true,spacing:1},{type:10,content:'**'+f.name+'**\n'+f.value});
                    if(e.image?.url)extra.push({type:12,items:[{media:{url:e.image.url}}]});
                    if(e.timestamp && Number.isFinite(Date.parse(e.timestamp)))extra.push({type:10,content:'<t:'+Math.floor(Date.parse(e.timestamp)/1000)+':f>'});
                    components=cleanRolePanel(e.title,e.description||'Thank you for supporting our server!',extra).components;
                    if(post.content)components.unshift({type:10,content:cleanThemeText(post.content)||'Thank you'});
                  }
                  await client.rest.patch(Routes.channelMessage(channelId,post.id),{body:{flags:Number(post.flags||0)|32768,content:null,embeds:[],components,allowed_mentions:{parse:[],replied_user:false}}});
                  updated++;
                } catch(e) { failed++; console.warn('[LOYAL BOOST REFRESH]',post.id,e.message); }
              }
              const next=page.at(-1)?.id;
              if(!next||next===before)throw Error('History pagination stalled');
              before=next;if(page.length<100)break;
            }
          }catch(e){failed++;console.warn('[LOYAL BOOST REFRESH CHANNEL]',channelId,e.message);}
        }
        return {updated,failed,scanned,skipped:scanned-updated};
      }finally{loyalBoostRefreshRunning=false;}
    }
    client.on(Events.MessageCreate, async message=>{
      if(message.author.bot||!message.guild||(GUILD_ID&&message.guild.id!==GUILD_ID)||message.content.trim().toLowerCase()!==',refreshloyalboost')return;
      if(!canBlacklist(message.member))return;
      try {
        let tutorial='updated';
        try{await upsertLoyalTutorial(message.guild);}catch(e){tutorial='failed: '+e.message;}
        const r=await refreshLoyalBoostHistory(message.guild);
        await message.reply({content:`Loyal tutorial: ${tutorial}. Announcements: ${r.updated} updated, ${r.scanned} scanned, ${r.failed} errors.`,allowedMentions:NONE});
      }catch(e){console.error('[LOYAL BOOST REFRESH]',e);await message.reply({content:'Refresh failed: '+e.message,allowedMentions:NONE}).catch(()=>{});}
    });
    async function handleLoyalTutorial(message) {
      if (!canBlacklist(message.member)) return message.reply({content:"Only Owner, Admin and Mod can post this tutorial.",allowedMentions:NONE});
      try { await upsertLoyalTutorial(message.guild); return message.reply({content:`Loyal Chuppy tutorial updated in <#${LOYAL_TUTORIAL_CHANNEL_ID}>.`,allowedMentions:NONE}); }
      catch (error) { console.error("[LOYAL TUTORIAL]",error);return message.reply({content:`Could not update tutorial: ${safeText(error.message,250)}`,allowedMentions:NONE}); }
    }

    // Serialize changes per member so rapid tag toggles cannot leave the wrong role.
    function syncLoyalTagRole(userId) {
      const previous = loyalRoleQueues.get(userId) || Promise.resolve();
      const task = previous.catch(() => {}).then(async () => {
        const guild = await client.guilds.fetch(GUILD_ID);
        const member = await guild.members.fetch({user:userId,force:true});
        const desired = loyalTagStates.get(userId);
        if (typeof desired !== "boolean" || member.user.bot) return;
        if (member.roles.cache.has(LOYAL_TAG_ROLE_ID) === desired) return;
        const role = await guild.roles.fetch(LOYAL_TAG_ROLE_ID);
        const me = await guild.members.fetchMe();
        if (!role || !me.permissions.has(PermissionFlagsBits.ManageRoles) || !role.editable) {
          throw Error("Check Manage Roles and move the bot role above Loyal Chuppy (" + LOYAL_TAG_ROLE_ID + ")");
        }
        // A newer tag event may have arrived while the member and role were fetched.
        if (loyalTagStates.get(userId) !== desired) return;
        if (desired) await member.roles.add(role, "Equipped the Chuppys server tag");
        else await member.roles.remove(role, "Removed the Chuppys server tag");
        console.log(`[LOYAL ROLE] ${desired ? "Added" : "Removed"} for ${userId}`);
      }).catch(error => console.warn("[LOYAL ROLE]", userId, error.message));
      loyalRoleQueues.set(userId, task);
      void task.finally(() => { if (loyalRoleQueues.get(userId) === task) loyalRoleQueues.delete(userId); });
      return task;
    }
    function loyalTagState(user) {
      if (!user || !Object.hasOwn(user, "primary_guild")) return undefined;
      const identity = user.primary_guild;
      if (identity === null) return false;
      if (!identity || !Object.hasOwn(identity, "identity_enabled")) return undefined;
      return identity.identity_enabled === true && identity.identity_guild_id === GUILD_ID;
    }
    function cachedLoyalState(user) {
      if (!user || user.primaryGuild === undefined) return undefined;
      return user.primaryGuild?.identityEnabled === true && user.primaryGuild?.identityGuildId === GUILD_ID;
    }
    async function getLoyalTagChannel(guild) {
      const channel = await guild.channels.fetch(LOYAL_TAG_CHANNEL_ID);
      if (!channel || channel.guildId !== guild.id || ![ChannelType.GuildText, ChannelType.GuildAnnouncement].includes(channel.type)) {
        throw Error("Loyal Chuppys channel 1580210950462640198 is not a valid text channel in this server");
      }
      return channel;
    }
    function makeLoyalTagEmbed(user) {
      return new EmbedBuilder().setColor(WHITE)
        .setAuthor({name:user.username, iconURL:user.displayAvatarURL({size:128})})
        .setTitle("New Loyal Chuppy")
        .setDescription(`Thank you <@${user.id}> for repping **${BRAND}** tag!`)
        .setTimestamp();
    }
    async function sendLoyalTagAnnouncement(userId, preview = false) {
      const guild = await client.guilds.fetch(GUILD_ID);
      const channel = await getLoyalTagChannel(guild);
      const user = await client.users.fetch(userId);
      await channel.send({...cleanRolePanel("New Loyal Chuppy", `Thank you <@${user.id}> for repping **${BRAND}** tag!`),allowedMentions:{parse:[],users:preview?[]:[user.id],repliedUser:false}});
    }
    async function baselineLoyalTags() {
      if (!GUILD_ID) return;
      let after = "0";
      // Paginated REST list: avoids polling each user individually.
      while (true) {
        const page = await client.rest.get(Routes.guildMembers(GUILD_ID), {query:new URLSearchParams({limit:"1000",after})});
        if (!Array.isArray(page) || !page.length) break;
        let highest = BigInt(after);
        for (const member of page) {
          const user=member.user;
          if (!user?.id) continue;
          const n=BigInt(user.id);if(n>highest)highest=n;
          if (user.bot || loyalTagStates.has(user.id)) continue;
          const state=loyalTagState(user);
          if (state !== undefined) {
            loyalTagStates.set(user.id,state);
            // Silently reconcile existing members without sending old tag announcements.
            if (!Array.isArray(member.roles) || member.roles.includes(LOYAL_TAG_ROLE_ID) !== state) {
              await syncLoyalTagRole(user.id);
            }
          }
          // An omitted field is not sufficient evidence to remove an existing role.
          else if (!Object.hasOwn(user,"primary_guild")) loyalTagStates.set(user.id,false);
        }
        if (page.length<1000 || highest===BigInt(after)) break;
        after=highest.toString();
      }
      console.log(`[LOYAL TAG] Baselined ${loyalTagStates.size} members.`);
      try{await getLoyalTagChannel(await client.guilds.fetch(GUILD_ID));}catch(e){console.warn("[LOYAL TAG]",e.message);}
    }
    client.once(Events.ClientReady, () => {
      void baselineLoyalTags().catch(e=>console.error("[LOYAL TAG BASELINE]",e.message));
    });
    // Read the raw member update as well, so explicit null/removal and older v14
    // user structures are handled. Never treat a partial update as a removal.
    client.on("raw", packet => {
      if (!["GUILD_MEMBER_UPDATE","GUILD_MEMBER_ADD","GUILD_MEMBER_REMOVE"].includes(packet.t) || packet.d?.guild_id !== GUILD_ID) return;
      const user=packet.d.user;
      if (!user?.id || user.bot) return;
      if (packet.t === "GUILD_MEMBER_REMOVE") {loyalTagStates.delete(user.id);return;}
      const next=loyalTagState(user);
      if (next === undefined) return;
      const old=loyalTagStates.has(user.id)?loyalTagStates.get(user.id):cachedLoyalState(client.users.cache.get(user.id));
      loyalTagStates.set(user.id,next);
      const roles = packet.d.roles;
      // Only touch the configured role. Role-only updates that already match need no write.
      if (old !== next || (Array.isArray(roles) && roles.includes(LOYAL_TAG_ROLE_ID) !== next)) {
        void syncLoyalTagRole(user.id);
      }
      if (packet.t !== "GUILD_MEMBER_UPDATE" || old !== false || next !== true) return;
      void sendLoyalTagAnnouncement(user.id).catch(e=>{
        console.error("[LOYAL TAG ANNOUNCEMENT]",e.message);
        // Announcement failures must not overwrite the actual tag state used for roles.
      });
    });
    // Staff preview. Does not change roles, tag states or ping a member.
    client.on(Events.MessageCreate, message => {
      if(message.guild?.id!==GUILD_ID || message.author.bot || message.content.trim().toLowerCase()!==",testloyal" || !isVerificationStaff(message.member))return;
      void sendLoyalTagAnnouncement(message.author.id, true).catch(e=>{
        console.error("[LOYAL TAG TEST]",e.message);
        void message.channel.send({content:"Could not send Loyal Chuppy preview. Check the destination channel and bot permissions.",allowedMentions:{parse:[]}}).catch(()=>{});
      });
    });


    // Hide comma-prefixed command messages globally, including module commands.
    // Replies become ordinary channel messages so deleted command references cannot fail.
    client.prependListener(Events.MessageCreate, message => {
      if (!message.guild || message.author.bot || (GUILD_ID && message.guild.id !== GUILD_ID) ||
          !/^,\S/.test(message.content.trim())) return;
      message.reply = options => {
        const payload = typeof options === "string" ? { content: options } : { ...options };
        delete payload.reply;
        payload.allowedMentions = { parse: [], ...payload.allowedMentions, repliedUser: false };
        return message.channel.send(payload);
      };
      // Let all synchronous listeners inspect the original message first.
      setImmediate(() => void deleteCommandMessage(message));
    });

    // ============================================================
    // LOAD MODULES
    // ============================================================

    const timerModule = require("./timer");
    const calculatorModule = require("./calculator");
    const timerRuntime = timerModule.init(client);
    const giveawayModule = require("./giveaway");
    const giveawayRuntime = giveawayModule.init({client, isVerificationStaff, roleId: PING_ROLES.giveaway, emojiId: GIVEAWAY_EMOJI_ID, thumbnail: GIVEAWAY_THUMBNAIL_URL, brand: BRAND, guildId: GUILD_ID});

    require("./vouch")(client);
    // Keep the existing transaction module and its storage unchanged.
    // Adapt only its message listeners so existing history and rewards are reused.
    require("./transactions")(client);
    const billFlow = require("./bill-flow")({ client, isVerificationStaff, ephemeral, whiteEmbed, NONE, GUILD_ID, sendPaymentEmbed, sendBillClientEmbed, sendSelectedBillPayment });
    const ticketModule = require("./tickets");

    if (
      typeof ticketModule !== "function" ||
      !ticketModule.command
    ) {
      throw new Error(
        "tickets.js must export a setup function and command."
      );
    }

    ticketModule(client);

    console.log(
      "[MODULES] Vouch, transactions and tickets loaded."
    );

    // ============================================================
    // LOAD TIKTOK MODULE
    // ============================================================

    try {
      const tiktokModule = require("./tiktok");

      const setupTikTok =
        typeof tiktokModule === "function"
          ? tiktokModule
          : tiktokModule.setupTikTok;

      if (typeof setupTikTok !== "function") {
        throw new Error(
          "tiktok.js must export a setup function."
        );
      }

      setupTikTok(client);

      tiktokModuleLoaded = true;

      console.log(
        "[MODULES] TikTok live notification module loaded."
      );

    } catch (error) {
      tiktokModuleLoaded = false;

      console.error(
        "[TIKTOK] Module failed to load:",
        error
      );

      console.warn(
        "[TIKTOK] Main bot will continue without TikTok notifications."
      );
    }

    // ============================================================
    // GENERAL HELPERS
    // ============================================================

    function safeText(value, max = 1900) {
      return String(value ?? "")
        .replace(/@/g, "＠")
        .slice(0, max);
    }

    function ephemeral(content) {
      return {
        content,
        flags: EPHEMERAL,
        allowedMentions: NONE
      };
    }

    function welcomeChannelLinks(description = "") {
      const links = [
        [RULES_CHANNEL_ID, "help"],
        [ROLES_CHANNEL_ID, "chuppy"],
        [VERIFY_CHANNEL_ID, "verify"]
      ];
      const ids = new Set(links.map(([id]) => id));
      // Remove the previous standalone labelled or emoji-prefixed link rows.
      // Preserve the original greeting, member mention and any unrelated text.
      const oldRow = /^\s*(?:(?:<a?:\w+:\d+>|\*\*(?:rules|choose your roles|get verified):\*\*|(?:rules|choose your roles|get verified):)\s*)*<#(\d+)>\s*$/i;
      const body = String(description).split(/\r?\n/).filter(line => {
        const match = line.match(oldRow);
        if (match && ids.has(match[1])) return false;
        const rowIds = [...line.matchAll(/<#(\d+)>/g)].map(m=>m[1]);
        return !(rowIds.length && rowIds.every(id=>ids.has(id)) && !line.replace(/<#\d+>|<a?:\w+:\d+>/g, "").trim());
      }).join("\n").trim();
      const channelRows = links.map(([id]) => `<#${id}>`).join("\u2003\u2003");
      return [body, channelRows].filter(Boolean).join("\n\n");
    }
    function makeMemberWelcomeEmbed(memberId, guildName) {
      return whiteEmbed("welcome to chuppy’s market", welcomeChannelLinks(
        `Welcome <@${memberId}>!\n\nWe're happy to have you here. Follow these steps to get started and enjoy your stay!`
      )).setThumbnail(CHUPPY_THUMBNAILS.welcome).setFooter({text:guildName});
    }

    function whiteEmbed(title, description) {
      return applyConfirmedThumbnail(new EmbedBuilder()
        .setColor(WHITE)
        .setTitle(title)
        .setDescription(description)
        .setFooter({ text: BRAND }));
    }

    function canManageServer(member) {
      return Boolean(
        member?.permissions?.has(
          PermissionFlagsBits.ManageGuild
        )
      );
    }

    function isTicketSupport(member) {
      return Boolean(
        member?.roles?.cache?.has(
          TICKET_SUPPORT_ROLE_ID
        )
      );
    }

    function isVerificationStaff(member) {
      if (!member?.guild) {
        return false;
      }

      return Boolean(
        member.id === member.guild.ownerId ||
        member.permissions?.has(
          PermissionFlagsBits.Administrator
        ) ||
        VERIFICATION_STAFF_ROLE_IDS.some(
          id => member.roles.cache.has(id)
        )
      );
    }

    function lock(set, key) {
      if (set.has(key)) {
        return false;
      }

      set.add(key);
      return true;
    }

    // ============================================================
    // DUPLICATE EVENT PROTECTION
    // ============================================================

    function rememberEvent(set, id, duration = 300000) {
      if (set.has(id)) {
        return false;
      }

      set.add(id);

      const timer = setTimeout(() => {
        set.delete(id);
      }, duration);

      timer.unref?.();

      return true;
    }

    // ============================================================
    // PANEL UPDATE QUEUE
    // ============================================================

    async function queuePanelUpdate(key, task) {
      const previous =
        panelQueues.get(key) || Promise.resolve();

      const current =
        previous.catch(() => {}).then(task);

      panelQueues.set(key, current);

      try {
        return await current;

      } finally {
        if (panelQueues.get(key) === current) {
          panelQueues.delete(key);
        }
      }
    }

    // ============================================================
    // SAFE COMMAND DELETION
    // ============================================================

    async function deleteCommandMessage(message) {
      if (!message.deletable) {
        return;
      }

      await message.delete().catch(error => {
        if (error.code !== 10008) {
          console.warn(
            "[COMMAND DELETE]",
            error.message
          );
        }
      });
    }

    async function privateNotice(user, content) {
      try {
        await user.send({
          content,
          allowedMentions: NONE
        });

      } catch {
        console.warn(
          `[DM] Unable to notify ${user.id}`
        );
      }
    }

    async function interactionError(interaction, error) {
      console.error("[INTERACTION]", error);

      if (!interaction.isRepliable()) {
        return;
      }

      // Ignore already acknowledged or expired interactions.

      if (
        error?.code === 40060 ||
        error?.code === 10062
      ) {
        return;
      }

      const content =
        "Something went wrong while processing that interaction.";

      try {
        if (interaction.deferred) {
          return await interaction.editReply({
            content
          });
        }

        if (interaction.replied) {
          return await interaction.followUp(
            ephemeral(content)
          );
        }

        return await interaction.reply(
          ephemeral(content)
        );

      } catch (replyError) {
        console.error(
          "[INTERACTION] Reply failed:",
          replyError
        );
      }
    }

    // ============================================================
    // BOT MESSAGE HELPERS
    // ============================================================

    async function findBotMessages(
      channel,
      predicate,
      pages = 10
    ) {
      const results = [];
      let before;

      for (let i = 0; i < pages; i++) {
        const batch = await channel.messages.fetch({
          limit: 100,
          cache: false,
          ...(before ? { before } : {})
        });

        if (!batch.size) {
          break;
        }

        for (const message of batch.values()) {
          if (
            message.author?.id === client.user.id &&
            predicate(message)
          ) {
            results.push(message);
          }
        }

        if (batch.size < 100) {
          break;
        }

        const nextBefore = batch.last()?.id;

        if (!nextBefore || nextBefore === before) {
          break;
        }

        before = nextBefore;
      }

      results.sort(
        (a, b) =>
          a.createdTimestamp - b.createdTimestamp
      );

      return results;
    }

    // ============================================================
    // DUPLICATE-SAFE EMBED UPDATER
    // ============================================================

    async function upsertBotMessage(
      channel,
      predicate,
      payload,
      pages = 10
    ) {
      if (!channel?.messages || !channel?.send) {
        throw new Error(
          "The message channel is unavailable."
        );
      }

      return queuePanelUpdate(
        channel.id,

        async () => {
          const matching =
            await findBotMessages(
              channel,
              predicate,
              pages
            );

          let result = null;
          let updated = false;

          // Keep an existing message whenever possible.

          for (const existing of matching) {
            try {
              result = await existing.edit(panelFooterPayload((Number(payload.flags || 0) & 32768) ? {...payload,content:null,embeds:[]} : payload, true));
              updated = true;
              break;

            } catch (error) {
              if (error.code !== 10008) {
                throw error;
              }
            }
          }

          // Only create a message if none exists.

          if (!result) {
            result = await channel.send(panelFooterPayload(payload));
          }

          // Delete other matching messages from this bot.

          for (const duplicate of matching) {
            if (duplicate.id === result.id) {
              continue;
            }

            try {
              await duplicate.delete();

              console.log(
                `[DUPLICATE CLEANUP] Removed ${duplicate.id}`
              );

            } catch (error) {
              if (error.code !== 10008) {
                console.error(
                  "[DUPLICATE CLEANUP]",
                  error
                );
              }
            }
          }

          return {
            message: result,
            updated
          };
        }
      );
    }

    // Fast application embeds: independent queues and remembered message IDs.
    const applicationMessageIds = new Map();
    async function upsertApplicationMessage(channel, kind, predicate, payload) {
      const key = `application:${channel.id}:${kind}`;
      return queuePanelUpdate(key, async () => {
        const start = Date.now();
        const remembered = applicationMessageIds.get(key);
        if (remembered) {
          try {
            const result = await channel.messages.edit(remembered, panelFooterPayload(payload, true));
            console.log(`[APPLICATION] ${kind} updated in ${Date.now() - start}ms`);
            return { message: result, updated: true };
          } catch (error) {
            if (Number(error.code) !== 10008) throw error;
            applicationMessageIds.delete(key);
          }
        }
        // On a cold cache, inspect only the most recent 100 messages.
        const matching = await findBotMessages(channel, predicate, 1);
        let result;
        let updated = false;
        for (const existing of matching) {
          try {
            result = await existing.edit(panelFooterPayload((Number(payload.flags || 0) & 32768) ? {...payload,content:null,embeds:[]} : payload, true));
            updated = true;
            break;
          } catch (error) {
            if (Number(error.code) !== 10008) throw error;
          }
        }
        if (!result) result = await channel.send(panelFooterPayload(payload));
        applicationMessageIds.set(key, result.id);
        if (applicationMessageIds.size > 2000) {
          applicationMessageIds.delete(applicationMessageIds.keys().next().value);
        }
        console.log(`[APPLICATION] ${kind} ${updated ? "updated" : "sent"} in ${Date.now() - start}ms`);
        for (const duplicate of matching) {
          if (duplicate.id === result.id) continue;
          await duplicate.delete().catch(error => {
            if (Number(error.code) !== 10008) console.warn("[APPLICATION CLEANUP]", error.message);
          });
        }
        return { message: result, updated };
      });
    }

    // ============================================================
    // FAST ,VERIFY EMBED
    // ============================================================

    function makeVerificationWelcomeEmbed() {
      return whiteEmbed(
        VERIFICATION_WELCOME_TITLE,
        "Welcome to **.gg/chuppys**!\n\n" +
        "**1.** Tell us who invited you.\n" +
        "**2.** Send a clear screenshot of your invite.\n" +
        `**3.** Select your roles in <#${ROLES_CHANNEL_ID}>.\n` +
        `**4.** When finished, ping <@&${TICKET_SUPPORT_ROLE_ID}>.\n\n` +
        "-# Complete all steps before pinging staff."
      ).setFooter(null);
    }

    async function handleWelcomeCommand(message) {
      const channelId = message.channel.id;

      if (!lock(locks.welcome, channelId)) {
        return;
      }

      try {
        const payload = {
          content: "",
          embeds: [
            makeVerificationWelcomeEmbed()
          ],
          components: [],
          allowedMentions: NONE
        };

        const sent = await message.channel.send(payload);
        welcomeMessageIds.set(channelId, sent.id);
        console.log(`[VERIFY] Sent welcome embed in ${channelId}`);

      } catch (error) {
        console.error(
          "[WELCOME COMMAND ERROR]",
          error
        );

        await message.reply({
          content:
            "I couldn't send the welcome embed. " +
            "Check my Send Messages and Embed Links permissions.",

          allowedMentions: NONE
        }).catch(console.error);

      } finally {
        locks.welcome.delete(channelId);
      }
    }

    // ============================================================
    // BLACKLIST LOOKUP
    // ============================================================

    // Use only the configured role for new blacklists; recognize legacy duplicates on members.
    function isBlacklistRole(role) {
      return role.id === BLACKLIST_ROLE_ID || [BLACKLIST_ROLE_NAME.toLowerCase(), "blacklisted", "softban"].includes(role.name.trim().toLowerCase());
    }

    async function findBlacklistRole(guild) {
      return guild.roles.fetch(BLACKLIST_ROLE_ID);
    }

    async function ensureBlacklistRole(guild) {
      const role = await findBlacklistRole(guild);
      if (!role || role.managed || role.id === guild.id) {
        throw new Error("Configured Softbanned role is missing or invalid. No role was created.");
      }
      return role;
    }

    async function isBlacklisted(member) {
      return Boolean(member?.guild && member.roles.cache.some(isBlacklistRole));
    }

    function canBlacklist(member) {
      if (!member?.guild) {
        return false;
      }

      return Boolean(
        member.id === member.guild.ownerId ||
        [
          OWNER_ROLE_ID,
          ADMIN_ROLE_ID,
          MOD_ROLE_ID
        ].some(
          id => member.roles.cache.has(id)
        )
      );
    }

    function canModerateTarget(actor, target) {
      return Boolean(
        actor &&
        target &&
        actor.id !== target.id &&
        target.id !== target.guild.ownerId &&
        (
          actor.id === actor.guild.ownerId ||
          actor.roles.highest.position >
            target.roles.highest.position
        )
      );
    }

    // ============================================================
    // BLACKLIST EMBEDS
    // ============================================================

    function makeBlacklistEmbed(target, moderator, reason) {
      return whiteEmbed(
        "Member Softbanned",

        `**Member:** <@${target.id}>\n` +
        `**User ID:** \`${target.id}\`\n\n` +

        "**Reason for Softban**\n" +
        `${safeText(reason, 1000)}\n\n` +

        `**Softbanned By:** <@${moderator.id}>\n\n` +

        "The member has received the Softbanned role."
      )
        .setThumbnail(
          target.user.displayAvatarURL()
        )
        .setTimestamp();
    }

    function makeBlacklistDMEmbed(guild, reason) {
      return whiteEmbed(
        "You Have Been Softbanned",

        `You have been softbanned from **${safeText(guild.name)}**.\n\n` +

        "**Reason**\n" +
        `${safeText(reason, 1000)}\n\n` +

        "Your normal server access has been restricted.\n\n" +

        "**Want to Appeal?**\n" +
        "Use the server's unsoftban appeal panel " +
        "to request a review.\n\n" +

        "An appeal does not guarantee removal."
      )
        .setTimestamp();
    }

    function makeUnblacklistPanelEmbed() {
      return whiteEmbed(
        UNBLACKLIST_PANEL_TITLE,

        "Have you been softbanned from **.gg/chuppys**?\n\n" +

        "If you believe your softban should be reconsidered, " +
        "you can request an appeal.\n\n" +

        "**How to Appeal**\n\n" +

        "1. Click **Request Unsoftban Ticket**.\n\n" +
        "2. Explain why you were softbanned.\n\n" +
        "3. Explain why the softban should be removed.\n\n" +
        "4. Provide relevant screenshots or proof.\n\n" +
        "5. Wait for staff to review your appeal.\n\n" +

        "**Important**\n" +
        "Submitting an appeal does not guarantee approval. " +
        "Do not spam duplicate appeals."
      );
    }

    function makeUnblacklistPanelButtons() {
      return [
        new ActionRowBuilder().addComponents(
          new ButtonBuilder()
            .setCustomId(UNBLACKLIST_BUTTON_ID)
            .setLabel("Request Unsoftban Ticket")
            .setStyle(ButtonStyle.Secondary)
        )
      ];
    }

    // ============================================================
    // UNBLACKLIST PANEL
    // ============================================================

    async function postUnblacklistPanel(channel) {
      return upsertBotMessage(
        channel,

        message =>
          message.embeds.some(
            embed =>
              embed.title === UNBLACKLIST_PANEL_TITLE
          ) ||
          message.components.some(
            row =>
              row.components.some(
                component =>
                  component.customId === UNBLACKLIST_BUTTON_ID
              )
          ),

        {
          content: "",
          embeds: [
            makeUnblacklistPanelEmbed()
          ],
          components: makeUnblacklistPanelButtons(),
          allowedMentions: NONE
        },

        10
      );
    }

    async function handleUnblacklistPanelCommand(message) {
      if (!canBlacklist(message.member)) {
        return message.reply(
          "Only Owner, Admin and Mod can post this panel."
        );
      }

      if (!lock(locks.appeal, message.channel.id)) {
        return;
      }

      try {
        await postUnblacklistPanel(message.channel);

        await deleteCommandMessage(message);

      } finally {
        locks.appeal.delete(message.channel.id);
      }
    }

    // ============================================================
    // BLACKLIST COMMAND
    // ============================================================

    async function handleBlacklistCommand(
      message,
      targetId,
      reason
    ) {
      if (!canBlacklist(message.member)) {
        return message.reply(
          "Only Owner, Admin and Mod can softban members."
        );
      }

      const clean =
        String(reason || "").trim();

      if (!clean) {
        return message.reply(
          "A softban reason is required."
        );
      }

      if (clean.length > 1000) {
        return message.reply(
          "The reason must be 1000 characters or fewer."
        );
      }

      const key =
        `${message.guild.id}:${targetId}`;

      if (!lock(locks.softban, key)) {
        return message.reply(
          "A softban action is already processing."
        );
      }

      try {
        const guild = message.guild;

        const actor = await guild.members.fetch({
          user: message.author.id,
          force: true
        });

        const target = await guild.members.fetch({
          user: targetId,
          force: true
        }).catch(() => null);

        if (!target) {
          return message.reply(
            "I couldn't find that member."
          );
        }

        if (target.user.bot) {
          return message.reply(
            "You cannot softban bots."
          );
        }

        if (!canModerateTarget(actor, target)) {
          return message.reply(
            "You cannot softban yourself, the owner, " +
            "or someone with an equal or higher role."
          );
        }

        const bot =
          await guild.members.fetchMe();

        if (!bot.permissions.has(
          PermissionFlagsBits.ManageRoles
        )) {
          return message.reply(
            "The bot needs Manage Roles permission."
          );
        }

        if (
          target.roles.highest.position >=
          bot.roles.highest.position
        ) {
          return message.reply(
            "Move the bot role above the target member's roles."
          );
        }

        const softbanned = await ensureBlacklistRole(guild).catch(error => { console.error("[BLACKLIST ROLE]", error); return null; });
        if (!softbanned) return message.reply("Configured Softbanned role 1574205064841662594 is unavailable. No role was created.");

        if (
          softbanned.managed ||
          softbanned.position >=
            bot.roles.highest.position
        ) {
          return message.reply(
            "Move the Softbanned role below the bot role."
          );
        }

        if (
          target.roles.cache.some(isBlacklistRole)
        ) {
          return message.reply(
            "That member is already softbanned."
          );
        }

        const unremovable =
          target.roles.cache.filter(
            role =>
              role.id !== guild.id &&
              role.id !== softbanned.id &&
              (
                role.managed ||
                role.position >=
                  bot.roles.highest.position
              )
          );

        if (unremovable.size) {
          return message.reply(
            "Some member roles cannot be removed. " +
            "Check the bot's role hierarchy."
          );
        }

        // Save roles before changing Discord permissions; fail closed if storage fails.
        const backup = blacklistBackupPath(guild.id, target.id);
        fs.mkdirSync(path.dirname(backup), { recursive: true });
        const temp = `${backup}.${process.pid}.tmp`;
        fs.writeFileSync(temp, JSON.stringify({
          guildId: guild.id, userId: target.id,
          roles: target.roles.cache.filter(role => role.id !== guild.id && role.id !== softbanned.id && !role.managed).map(role => role.id),
          savedAt: new Date().toISOString(), moderatorId: actor.id
        }, null, 2), { mode: 0o600 });
        fs.renameSync(temp, backup);

        await target.roles.set(
          [softbanned.id],
          `Softbanned by ${actor.user.tag}: ${clean.slice(0, 400)}`
        );

        let logged = false;
        let dmed = false;

        try {
          const channel =
            await guild.channels.fetch(
              BLACKLIST_LOG_CHANNEL_ID
            );

          await channel.send({
            embeds: [
              makeBlacklistEmbed(
                target,
                actor,
                clean
              )
            ],
            allowedMentions: NONE
          });

          logged = true;

        } catch (error) {
          console.error(
            "[BLACKLIST] Log:",
            error
          );
        }

        try {
          await target.user.send({
            embeds: [
              makeBlacklistDMEmbed(guild, clean)
            ],
            allowedMentions: NONE
          });

          dmed = true;

        } catch (error) {
          console.error(
            "[BLACKLIST] DM:",
            error.message
          );
        }

        await message.reply({
          embeds: [
            whiteEmbed(
              "Softban Applied",

              `**Member:** <@${target.id}>\n\n` +
              `**Reason:** ${safeText(clean, 1000)}\n\n` +
              "**Roles:** Replaced with Softbanned role.\n" +
              `**Log:** ${logged ? "Sent" : "Failed"}\n` +
              `**DM:** ${dmed ? "Sent" : "Failed"}`
            ).setTimestamp()
          ],

          allowedMentions: NONE
        });

      } finally {
        locks.softban.delete(key);
      }
    }

    // Persistent softban role backups. Set BLACKLIST_DATA_DIR to the mounted disk on Render.
    function blacklistBackupPath(guildId, userId) {
      return path.join(process.env.BLACKLIST_DATA_DIR || process.env.DATA_DIR || __dirname,
        "blacklist-role-backups", guildId, `${userId}.json`);
    }

    async function handleUnblacklistCommand(message, targetId) {
      const reply = content => message.reply({ content, allowedMentions: NONE });
      const guild = message.guild;
      const key = `${guild.id}:${targetId}`;
      if (!canBlacklist(message.member)) return reply("Only Owner, Admin and Mod can unsoftban members.");
      if (!lock(locks.softban, key)) return reply("A softban action is already processing.");
      try {
        const actor = await guild.members.fetch({ user: message.author.id, force: true });
        const target = await guild.members.fetch({ user: targetId, force: true }).catch(() => null);
        if (!target || target.user.bot || !canBlacklist(actor) || !canModerateTarget(actor, target)) {
          return reply("Cannot unsoftban this member. Check staff permissions and role hierarchy.");
        }
        const blacklistRoles = target.roles.cache.filter(isBlacklistRole);
        if (!blacklistRoles.size) return reply("That member is not softbanned.");
        const bot = await guild.members.fetchMe();
        const verified = await guild.roles.fetch(CHUPPYS_ROLE_ID).catch(() => null);
        if (!verified || verified.managed || !verified.editable) return reply("The verified Chuppy role is missing or above the bot role.");
        if (!bot.permissions.has(PermissionFlagsBits.ManageRoles) || !target.manageable || blacklistRoles.some(role => !role.editable)) {
          return reply("The bot needs Manage Roles and must be above the member and all Softbanned roles.");
        }
        if (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(verified) <= 0) return reply("Your role must be above the verified Chuppy role.");
        // Do not restore historical staff or other saved roles; grant verified Chuppy access only.
        const nonChuppyRoles = target.roles.cache.filter(role => role.id !== guild.id && ((NON_CHUPPY_ROLE_ID && role.id === NON_CHUPPY_ROLE_ID) || ["nonchuppy", "nonchuppys"].includes(role.name.normalize("NFKC").toLowerCase().replace(/[^a-z0-9]/g, ""))));
        if (nonChuppyRoles.some(role => !role.editable)) return reply("Move the Non Chuppy role below the bot role.");
        const removed = new Set([...blacklistRoles.keys(), ...nonChuppyRoles.keys()]);
        const finalRoles = [...target.roles.cache.keys()].filter(id => id !== guild.id && !removed.has(id));
        if (!finalRoles.includes(verified.id)) finalRoles.push(verified.id);
        await target.roles.set(finalRoles, `Unsoftbanned by ${actor.user.tag}`);
        const confirmed = await guild.members.fetch({ user: targetId, force: true });
        if (confirmed.roles.cache.some(isBlacklistRole) || !confirmed.roles.cache.has(verified.id) || [...nonChuppyRoles.keys()].some(id => confirmed.roles.cache.has(id))) return reply("Role change could not be confirmed. Check permissions or other moderation bots.");
        const description = `**Member:** <@${target.id}>\n**User ID:** \`${target.id}\`\n\n**Unsoftbanned By:** <@${actor.id}>\n\nThe member has had their Softbanned role removed and their Verified Chuppy role restored.`;
        const embed = whiteEmbed("Member Unsoftbanned", description).setThumbnail(target.user.displayAvatarURL()).setTimestamp();
        let logged = true;
        try { const channel = await guild.channels.fetch(BLACKLIST_LOG_CHANNEL_ID); await channel.send({ embeds: [embed], allowedMentions: NONE }); }
        catch (error) { logged = false; console.error("[UNBLACKLIST LOG]", error); }
        await privateNotice(target.user, `You have been unsoftbanned from ${guild.name} and given the verified Chuppy role.`);
        return message.reply({ embeds: [EmbedBuilder.from(embed).setTitle("Softban Removed").setDescription(description + `\n\n**Log:** ${logged ? "Sent" : "Failed"}`)], allowedMentions: NONE });
      } finally { locks.softban.delete(key); }
    }

    // Refresh the existing main server rules without reposting or rewriting the rules.
    function isMainRulesEmbed(embed) {
      return /^(?:\.gg\/chuppys|chuppy[’']s market) rules$/i.test(String(embed?.title || "").replace(/<a?:[A-Za-z0-9_]+:\d+>/g, "").trim());
    }

    function isChuppysFooterName(name) {
      return /^(?:chuppys(?:-ticket|-vouch)?-footer|chuppys-vouch-brand|portfolio-footer)(?:[-_ ]\d+)?\.png$/i.test(String(name || ""));
    }
    function isRulesFooterImage(url) {
      if (!url) return false;
      if (PANEL_FOOTER_URL && url === PANEL_FOOTER_URL) return true;
      if (String(url).startsWith("attachment://")) return isChuppysFooterName(String(url).slice(13));
      try { return isChuppysFooterName(decodeURIComponent(new URL(url).pathname).split("/").pop()); }
      catch { return false; }
    }

    const SERVER_RULES = [
  "Discrimination, including racism and homophobia, is not tolerated. A first offense will result in a warning; a second offense will result in a **server ban**.",
  "Treat everyone with respect. Bullying, harassment or targeting other members will result in an **immediate ban without warning**.",
  "Advertising other servers or personal businesses is not permitted. Unauthorized promotion will result in a **ban without warning**.",
  "Picture permissions are reserved exclusively for members with the **booster role**. Misusing these permissions or breaking picture rules will result in a **server ban**.",
  "Respect everyone’s privacy. Sharing or exposing someone’s personal information without permission (doxxing) will result in a **permanent ban with no appeal**.",
  "Threats of harm against any person or group are prohibited. Creating, sharing, requesting or attempting to distribute content that depicts, promotes or normalizes child sexual abuse is strictly prohibited.",
  "Never share or make sexually explicit content accessible to anyone under 18. Violating this rule will result in an **immediate ban**."
];
    async function handleMainRulesRefresh(message, raw) {
      const notice = content => message.reply({content,allowedMentions:NONE});
      if (GUILD_ID && message.guild.id !== GUILD_ID) return;
      if (!canBlacklist(message.member)) return notice("Only Owner, Admin and Mod can refresh the server rules.");
      const parsed=raw.match(/^,(?:rules|refreshrules)(?:\s+(\d{17,20}))?$/i);
      if(!parsed)return notice("Usage: ,rules or ,rules MESSAGE_ID");
      const channel=await message.guild.channels.fetch(RULES_CHANNEL_ID);
      if(!channel?.messages||!channel.send)return notice("Rules channel unavailable.");
      return queuePanelUpdate(channel.id,async()=>{
        const matches=m=>m.author?.id===client.user.id && (m.embeds.some(isMainRulesEmbed)||(m.nativeThemeRawComponents||m.components||[]).some(c=>{const j=c.toJSON?.()||c;return j.type===17&&(j.components||[]).some(x=>x.type===10&&isMainRulesEmbed({title:String(x.content||'').replace(/^[*#\s]+|[*\s]+$/g,'')}));}));
        const candidates=parsed[1]?[await channel.messages.fetch(parsed[1])].filter(matches):await findBotMessages(channel,matches,50);
        if(parsed[1]&&!candidates.length)return notice("That message is not a recognized rules panel owned by this bot.");
        if(candidates.length>1)return notice("Multiple rules panels found. Use ,rules MESSAGE_ID.");
        const url=chuppysBanner('rules');
        if(!url)return notice("Upload rules.png to chuppys-banners first.");
        const payload={flags:32768,content:null,embeds:[],components:[{type:17,components:[bannerMedia(url),{type:10,content:'**.gg/chuppys rules**'},{type:14,divider:true,spacing:1},{type:10,content:SERVER_RULES.map(r=>'<:chuppycat:1586180412114341918> '+r).join('\n\n')},{type:14,divider:true,spacing:1},{type:10,content:MARKET_FOOTER}]}],allowedMentions:NONE};
        if(candidates.length)await candidates[0].edit({...payload,attachments:[...candidates[0].attachments.values()].filter(a=>a.name!=='chuppys-banner-rules.png').map(a=>({id:a.id}))});
        else await channel.send(payload);
        return notice(candidates.length?'Server rules updated.':'Server rules posted.');
      });
    }

    async function handleSellerRules(message) {
      if (!canBlacklist(message.member)) return message.reply({ content: "Only Owner, Admin and Mod can post seller rules.", allowedMentions: NONE });
      const embed = whiteEmbed("seller rules", [
        "**1. Seller limits**",
        "Do not exceed your assigned selling limit. Check your remaining limit before accepting or completing orders. If you are unsure, ask an admin or owner first.",
        "**2. Strike policy**",
        "Every instance of exceeding your limit results in one strike. Three strikes result in demotion.",
        "**3. Tickets & customer service**",
        "Attend tickets to the best of your abilities. Respond promptly, stay respectful, and follow through on orders. If you cannot help, notify another staff member so the ticket is not left unattended.",
        "**4. Ask for help**",
        "Help is always available. If you are unsure about an order, payment, limit, or procedure, ask staff before proceeding.",
        "**5. Communication**",
        "Keep open communication with admins and other staff. Report delays, issues, mistakes, and availability changes so admins can keep the owners informed.",
        "**6. Accountability**",
        "Be honest about transactions and any issues. Follow staff instructions and treat customers and fellow staff respectfully.",
        "-# Thank you for helping keep .gg/chuppys organized and reliable."
      ].join("\n\n"));
      await upsertBotMessage(message.channel, m => m.embeds.some(e => e.title === "seller rules"), { embeds: [embed], allowedMentions: NONE }, 5);
      await deleteCommandMessage(message);
    }

    // ============================================================
    // SELF ROLE EMBEDS
    // ============================================================

    function makeRolePanel(type) {
      return {...cleanRolePanel("Select your roles", `Select your roles before verifying at <#${VERIFY_CHANNEL_ID}>.`,
        ["pings", "pronouns", "age", "zone"].map(key => makeRoleDropdown(key).toJSON())), attachments:[]};
    }

    // ============================================================
    // SELF ROLE DROPDOWNS
    // ============================================================
    //
    // Dropdown options use text labels without decorative emojis.
    //
    // Pings: multiple selections
    // Age: one selection
    // Pronouns: multiple selections
    // Time zone: one selection
    //
    // ============================================================

    function makeRoleDropdown(type) {
      const config =
        ROLE_MENU_CONFIG[type];

      if (!config) {
        throw new Error(
          `Unknown role dropdown: ${type}`
        );
      }

      const descriptions = {
        pings: ["Server announcements and updates.", "Service announcements and availability.", "New giveaways and prizes.", "Baddies stock and restocks.", "Cash-out availability and updates.", "Limited-time flash sales.", "New server partnerships.", "Adopt Me stock and updates.", "Robux stock and updates.", "MM2 stock and updates.", "Scammer alerts and safety notices.", "Limited items and restocks.", "New bids and auctions."],
        age: ["Under 18 years old.", "18 to 20 years old.", "21 years old or older."],
        pronouns: ["She / her pronouns.", "He / him pronouns.", "They / them pronouns."],
        zone: ["Eastern time.", "Central time.", "Mountain time.", "Pacific time."]
      };
      const placeholders = {pings:"Get your pings here",pronouns:"Get your pronouns here",age:"Get your ages here",zone:"Get your time zones here"};
      const options = config.options.map(([label,value],i) => ({label:cleanThemeText(label),value,description:descriptions[type][i],emoji:{id:"1586180412114341918",name:"chuppycat"}}));

      const menu =
        new StringSelectMenuBuilder()
          .setCustomId(config.customId)
          .setPlaceholder(placeholders[type])
          .setMinValues(0)
          .setMaxValues(
            config.maxValues || options.length
          )
          .addOptions(options);

      return new ActionRowBuilder()
        .addComponents(menu);
    }

    // ============================================================
    // IDENTIFY OLD AND NEW ROLE PANELS
    // ============================================================

    function normalizePanelTitle(value) {
      return String(value || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
    }

    function isRolePanelMessage(message, type) {
      if (
        message.author?.id !== client.user.id
      ) {
        return false;
      }

      const config =
        ROLE_MENU_CONFIG[type];

      if (!config) {
        return false;
      }

      const flatten = rows => rows.flatMap(row => [row, ...flatten(row.components || [])]);
      const components = flatten(message.components || []);

      // Exact dropdown ID.

      if (
        components.some(
          component =>
            component.customId === config.customId
        )
      ) {
        return true;
      }

      // Identify older panels by their dropdown role values.

      if (
        components.some(component => {
          const options = component.options || [];

          return (
            options.length > 0 &&
            options.every(
              option =>
                config.roles.includes(option.value)
            )
          );
        })
      ) {
        return true;
      }

      // Identify old styled titles.

      const titles = {
        pings: [
          "pings",
          "pingroles",
          "selfroles"
        ],

        age: [
          "age",
          "ageroles"
        ],

        pronouns: [
          "pronouns",
          "pronounroles"
        ],

        zone: [
          "zone",
          "timezone",
          "timezones",
          "timezoneroles"
        ]
      };

      return message.embeds.some(embed => {
        const title =
          normalizePanelTitle(embed.title);

        const description =
          embed.description || "";

        const matchingRoles =
          config.roles.filter(
            id =>
              description.includes(`<@&${id}>`)
          );

        return (
          titles[type].includes(title) &&
          matchingRoles.length > 0
        );
      });
    }

    // ============================================================
    // DUPLICATE-SAFE ROLE PANEL
    // ============================================================

    async function postRolePanel(guild, type) {
      const channel =
        await guild.channels.fetch(
          ROLES_CHANNEL_ID
        );

      if (!channel?.messages || !channel.send) {
        throw new Error(
          "The roles channel is unavailable."
        );
      }

      return upsertBotMessage(
        channel,

        message =>
          Object.keys(ROLE_MENU_CONFIG).some(key => isRolePanelMessage(message, key)),

        makeRolePanel(type),

        Infinity
      );
    }

    // ============================================================
    // ROLE PANEL COMMAND
    // ============================================================

    async function handleRolePanelCommand(message, type) {
      if (!canManageServer(message.member)) {
        return message.reply({
          content:
            "You need Manage Server permission.",

          allowedMentions: NONE
        });
      }

      const key =
        `${message.guild.id}:${type}`;

      if (!lock(locks.role, key)) {
        return;
      }

      try {
        const result =
          await postRolePanel(
            message.guild,
            type
          );

        console.log(
          `[ROLE PANEL] ${type} ${
            result.updated ? "updated" : "posted"
          }: ${result.message.id}`
        );

        // Do not send a public confirmation.
        // Delete the original command after success.

        await deleteCommandMessage(message);

      } finally {
        locks.role.delete(key);
      }
    }

    // ============================================================
    // REFRESH ALL FOUR ROLE PANELS
    // ============================================================
    //
    // Command:
    // ,refreshroles
    //
    // Updates pings, age, pronouns and time zones.
    // Removes matching duplicate messages.
    //
    // ============================================================

    async function refreshAllRolePanels(guild) {
      try {
        const result = await postRolePanel(guild, "pings");
        return [{type:"all roles",success:true,updated:result.updated}];
      } catch (error) {
        console.error("[ROLE REFRESH]",error);
        return [{type:"all roles",success:false}];
      }
    }

    async function handleRefreshRolesCommand(message) {
      if (!canManageServer(message.member)) {
        return message.reply({
          content:
            "You need Manage Server permission.",

          allowedMentions: NONE
        });
      }

      const key =
        `${message.guild.id}:refresh-all`;

      if (!lock(locks.role, key)) {
        return;
      }

      try {
        const results =
          await refreshAllRolePanels(
            message.guild
          );

        const failed =
          results.filter(
            result => !result.success
          );

        if (failed.length) {
          return message.reply({
            content:
              "Some role panels could not be updated: " +
              failed.map(
                result => result.type
              ).join(", "),

            allowedMentions: NONE
          });
        }

        await deleteCommandMessage(message);

      } finally {
        locks.role.delete(key);
      }
    }

    // ============================================================
    // SELF ROLE SELECTION
    // ============================================================

    async function handleRoleSelection(interaction, type) {
      const config =
        ROLE_MENU_CONFIG[type];

      if (!config || !interaction.inGuild()) {
        return interaction.reply(
          ephemeral("Invalid role selection.")
        );
      }

      if (
        interaction.channelId !== ROLES_CHANNEL_ID
      ) {
        return interaction.reply(
          ephemeral(
            `Please select your roles in <#${ROLES_CHANNEL_ID}>.`
          )
        );
      }

      await interaction.deferReply({
        flags: EPHEMERAL
      });

      const key =
        `${interaction.guildId}:${interaction.user.id}`;

      if (!lock(locks.roleSelect, key)) {
        return interaction.editReply(
          "Your previous role selection is still processing."
        );
      }

      try {
        const selected =
          new Set(interaction.values);

        if (
          [...selected].some(
            id => !config.roles.includes(id)
          )
        ) {
          return interaction.editReply(
            "An invalid role was selected."
          );
        }

        if (
          config.maxValues &&
          selected.size > config.maxValues
        ) {
          return interaction.editReply(
            "Please select only one role from this menu."
          );
        }

        const member =
          await interaction.guild.members.fetch({
            user: interaction.user.id,
            force: true
          });

        if (await isBlacklisted(member)) {
          return interaction.editReply(
            "You are softbanned and cannot claim self roles."
          );
        }

        const bot =
          await interaction.guild.members.fetchMe();

        if (!bot.permissions.has(
          PermissionFlagsBits.ManageRoles
        )) {
          throw new Error(
            "The bot needs Manage Roles permission."
          );
        }

        const current =
          config.roles.filter(
            id =>
              member.roles.cache.has(id)
          );

        const toRemove =
          current.filter(
            id =>
              !selected.has(id)
          );

        const toAdd =
          [...selected].filter(
            id =>
              !member.roles.cache.has(id)
          );

        const affectedRoles = [
          ...new Set([
            ...toRemove,
            ...toAdd
          ])
        ];

        for (const id of affectedRoles) {
          const role =
            interaction.guild.roles.cache.get(id) ||
            await interaction.guild.roles.fetch(id)
              .catch(() => null);

          if (
            !role ||
            role.managed ||
            role.comparePositionTo(
              bot.roles.highest
            ) >= 0
          ) {
            throw new Error(
              `The bot cannot manage role ${id}.`
            );
          }
        }

        // Only modify roles belonging to the selected menu.
        // Never replace the user's entire role list.

        for (const id of toRemove) {
          await member.roles.remove(
            id,
            `Chuppys ${type} self-role selection`
          );
        }

        for (const id of toAdd) {
          await member.roles.add(
            id,
            `Chuppys ${type} self-role selection`
          );
        }

        // One private response only.

        await interaction.editReply({
          content: config.success,
          allowedMentions: NONE
        });

      } catch (error) {
        console.error(
          `[SELF ROLES] ${type}:`,
          error
        );

        await interaction.editReply(
          "Your roles could not be fully updated. " +
          "Please try again or contact staff."
        ).catch(console.error);

      } finally {
        locks.roleSelect.delete(key);
      }
    }

    // ============================================================
    // BOOSTER PERKS EMBED
    // ============================================================

    function makeBoosterPerksEmbed() {
      return whiteEmbed(
        BOOSTER_PERKS_TITLE,
        BOOSTER_PERKS_TEXT
      );
    }

    async function handleBoosterPerksCommand(message) {
      if (!canManageServer(message.member)) {
        return message.reply({
          content:
            "You need Manage Server permission.",

          allowedMentions: NONE
        });
      }

      const key = BOOSTER_PERKS_CHANNEL_ID;

      if (!lock(locks.boosterPerks, key)) {
        return;
      }

      try {
        const channel = await message.guild.channels.fetch(BOOSTER_PERKS_CHANNEL_ID);

        const result =
          await upsertBotMessage(
            channel,

            msg => rolePanelMatches(msg, BOOSTER_PERKS_TITLE),
            cleanRolePanel(BOOSTER_PERKS_TITLE, BOOSTER_PERKS_TEXT),

            Infinity
          );

        console.log(
          `[BOOSTER PERKS] ${
            result.updated ? "Updated" : "Posted"
          } in ${channel.id}`
        );

        await deleteCommandMessage(message);

      } finally {
        locks.boosterPerks.delete(key);
      }
    }

    // ============================================================
    // VERIFICATION PANEL
    // ============================================================

    function makeVerificationEmbed() {
      return new EmbedBuilder().setTitle("Verify to Access .gg/chuppys")
        .setDescription("━━━━━━━━━━━━━━━━━━━\n\n" +
          `Complete your age, pronouns and time zone roles in <#${ROLES_CHANNEL_ID}> before verifying.\n\n` +
          "Press verify below to gain access to the server.\n\nIf verification does not work, select verification help to open a private ticket.");
    }

    function makeVerificationButton() {
      return new ActionRowBuilder().addComponents(new ButtonBuilder()
        .setCustomId(VERIFY_BUTTON_ID).setLabel("verify").setStyle(ButtonStyle.Secondary), new ButtonBuilder()
        .setCustomId(VERIFY_TICKET_BUTTON_ID).setLabel("verification help").setStyle(ButtonStyle.Secondary));
    }

    async function handleSelfVerification(interaction) {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID || interaction.channelId !== VERIFY_CHANNEL_ID) {
        return interaction.reply(ephemeral(`Please verify in <#${VERIFY_CHANNEL_ID}>.`));
      }
      await interaction.deferReply({ flags: EPHEMERAL });
      const key = `self:${interaction.guildId}:${interaction.user.id}`;
      if (!lock(locks.verifyApprove, key)) return interaction.editReply("Verification is already in progress.");
      try {
        const guild = interaction.guild;
        const member = await guild.members.fetch({user: interaction.user.id, force: true});
        if (member.user.bot || member.pending || await isBlacklisted(member)) return interaction.editReply("You cannot verify at this time. Please contact staff.");
        const non = await findNonChuppyRole(guild);
        const verified = await guild.roles.fetch(CHUPPYS_ROLE_ID);
        if (member.roles.cache.has(CHUPPYS_ROLE_ID) && !member.roles.cache.has(non.id)) return interaction.editReply("You are already verified.");
        const missing = [["age", AGE_ROLE_IDS], ["pronouns", PRONOUN_ROLE_IDS], ["time zone", TIMEZONE_ROLE_IDS]].filter(([, ids]) => !ids.some(id => member.roles.cache.has(id))).map(([name]) => name);
        if (missing.length) return interaction.editReply({content: `Please complete your ${missing.join(", ")} roles in <#${ROLES_CHANNEL_ID}> before verifying.`, allowedMentions: NONE});
        const bot = await guild.members.fetchMe();
        if (!verified?.editable || !non.editable || !member.manageable || !bot.permissions.has(PermissionFlagsBits.ManageRoles)) throw new Error("Verification role hierarchy or permissions invalid");
        await member.roles.add(verified.id, "Completed self verification");
        if (member.roles.cache.has(non.id)) await member.roles.remove(non.id, "Completed self verification");
        return interaction.editReply("You are now verified. Welcome to Chuppy's!");
      } catch (error) {
        console.error("[VERIFY] Self verification:", error);
        return interaction.editReply("Verification could not be completed. Please try again or contact staff.").catch(() => {});
      } finally { locks.verifyApprove.delete(key); }
    }

    function isVerificationPanel(post) {
      const ids = [VERIFY_BUTTON_ID, VERIFY_TICKET_BUTTON_ID, VERIFY_SECURE_TICKET_BUTTON_ID];
      const has = c => ids.includes(c.custom_id || c.customId) || (c.components || []).some(has) || (c.accessory && has(c.accessory));
      return (post.components || []).some(has) || (post.embeds || []).some(e => /^(?:verify to access|verification panel)$/i.test(String(e.title || '').trim()) || /^verify to access\b/i.test(e.title || ''));
    }
    async function refreshVerificationPanel(channelId, post) {
      const embed = makeVerificationEmbed().toJSON();
      const parts = [], files = [];
      let url = chuppysBanner('verify');
      const attachments = (post?.attachments || []).map(a => ({id:a.id}));
      if (url?.startsWith('attachment://')) {
        const existing = (post?.attachments || []).find(a => a.filename === 'chuppys-banner-verify.png');
        if (existing) url = existing.url;
        else {files.push({name:'chuppys-banner-verify.png',data:fs.readFileSync(path.join(__dirname,'chuppys-banners','verify.png'))});attachments.push({id:0,filename:'chuppys-banner-verify.png'});}
      }
      if(url) parts.push(bannerMedia(url));
      parts.push({type:10,content:'**'+embed.title+'**'},{type:14,divider:true,spacing:1},{type:10,content:cleanThemeText(embed.description)},makeVerificationButton().toJSON());
      const container={type:17,components:parts};marketContainer(container);catThumbnail(container);
      const body={flags:Number(post?.flags || 0)|nativeThemeFlag,components:[container],allowed_mentions:{parse:[]}};
      if(post){body.attachments=attachments;body.embeds=[];body.content=null;return client.rest.patch(Routes.channelMessage(channelId,post.id),{body,files});}
      if(files.length)body.attachments=attachments;
      return client.rest.post(Routes.channelMessages(channelId),{body,files});
    }
    async function sendOrUpdateVerificationMessage() {
      return queuePanelUpdate(VERIFY_CHANNEL_ID,async()=>{
        let before, found=0;
        for(;;){
          const page=await client.rest.get(Routes.channelMessages(VERIFY_CHANNEL_ID),{query:new URLSearchParams({limit:'100',...(before?{before}:{})})});
          for(const post of page){if(post.author?.id===client.user.id && !post.webhook_id && isVerificationPanel(post)){await refreshVerificationPanel(VERIFY_CHANNEL_ID,post);found++;}}
          if(page.length<100)break;
          const next=page.at(-1)?.id;if(!next||next===before)throw Error('Verification history pagination stalled');before=next;
        }
        if(!found)await refreshVerificationPanel(VERIFY_CHANNEL_ID,null);
        console.log('[VERIFY] Verification panel updated.');
      }).catch(error=>console.error('[VERIFY] Panel:',error));
    }

    // ============================================================
    // OFFICIAL VERIFICATION TICKET CHECK
    // ============================================================

    async function isOfficialVerificationTicket(channel) {
      if (
        !channel?.guild ||
        channel.type !== ChannelType.GuildText
      ) {
        return false;
      }

      if (
        !/^(?:closed-)?verification-\d+$/i.test(
          channel.name
        )
      ) {
        return false;
      }

      if (!channel.parentId) {
        return false;
      }

      const parent =
        await channel.guild.channels.fetch(
          channel.parentId
        ).catch(() => null);

      if (
        !parent ||
        parent.type !== ChannelType.GuildCategory
      ) {
        return false;
      }

      if (VERIFICATION_TICKET_CATEGORY_ID) {
        return (
          parent.id ===
          VERIFICATION_TICKET_CATEGORY_ID
        );
      }

      const normalized =
        parent.name
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");

      const approvedNames = new Set([
        "chuppysverification",
        "verificationtickets",
        "verificationticket",
        "verification",
        "verifytickets",
        "verify"
      ]);

      return approvedNames.has(normalized);
    }

    // ============================================================
    // VERIFICATION TICKET OPENER
    // ============================================================

    async function verificationTicketOwnerId(channel) {
      if (!(await isOfficialVerificationTicket(channel))) {
        return null;
      }

      const numberMatch =
        channel.name.match(
          /verification-(\d+)$/i
        );

      if (!numberMatch) {
        return null;
      }

      const expectedNumber =
        Number(numberMatch[1]);

      let before;

      for (let page = 0; page < 10; page++) {
        const messages =
          await channel.messages.fetch({
            limit: 100,
            ...(before ? { before } : {})
          });

        if (!messages.size) {
          break;
        }

        for (const message of messages.values()) {
          if (message.author.id !== client.user.id) {
            continue;
          }

          const hasControls =
            message.components.some(
              row =>
                row.components.some(
                  component =>
                    [
                      "chuppys_ticket_claim",
                      "chuppys_ticket_close"
                    ].includes(component.customId) ||
                    String(
                      component.customId || ""
                    ).startsWith("chuppys_ticket:")
                )
            );

          if (!hasControls) {
            continue;
          }

          for (const embed of message.embeds) {
            const title =
              String(embed.title || "");

            if (!/verification\s+ticket/i.test(title)) {
              continue;
            }

            const titleNumber =
              title.match(/#\s*0*(\d+)/);

            if (
              !titleNumber ||
              Number(titleNumber[1]) !== expectedNumber
            ) {
              continue;
            }

            const description =
              String(embed.description || "");

            const ownerMatch =
              description.match(
                /welcome\s*<@!?(\d{17,20})>/i
              );

            if (ownerMatch) {
              return ownerMatch[1];
            }
          }
        }

        if (messages.size < 100) {
          break;
        }

        before = messages.last().id;
      }

      return null;
    }

    // ============================================================
    // HIDE VERIFICATION COMMAND
    // ============================================================

    async function hideVerificationCommand(message) {
      const bot =
        await message.guild.members.fetchMe();

      const permissions =
        message.channel.permissionsFor(bot);

      if (!permissions?.has(
        PermissionFlagsBits.ManageMessages
      )) {
        await privateNotice(
          message.author,
          "Verification was not processed because " +
          "the bot needs Manage Messages permission."
        );

        return false;
      }

      try {
        await message.delete();
        return true;

      } catch (error) {
        console.error(
          "[VERIFY] Could not delete command:",
          error
        );

        await privateNotice(
          message.author,
          "Verification was not processed because " +
          "the command could not be hidden."
        );

        return false;
      }
    }

    // ============================================================
    // MANUAL VERIFICATION
    // ============================================================

    async function approveVerification(message, targetId) {
      if (!isVerificationStaff(message.member)) {
        return;
      }

      const official =
        await isOfficialVerificationTicket(
          message.channel
        );

      if (!official) {
        await privateNotice(
          message.author,
          "Verification approval only works " +
          "inside an official verification ticket."
        );

        return;
      }

      const ticketOwnerId =
        await verificationTicketOwnerId(
          message.channel
        );

      if (!ticketOwnerId) {
        await privateNotice(
          message.author,
          "I couldn't verify the owner of this ticket. " +
          "Make sure the original ticket message still exists."
        );

        return;
      }

      if (ticketOwnerId !== targetId) {
        await privateNotice(
          message.author,
          "You can only verify the member " +
          "who opened this verification ticket."
        );

        return;
      }

      const key =
        `${message.guild.id}:${targetId}`;

      if (!lock(locks.verifyApprove, key)) {
        return;
      }

      try {
        const guild = message.guild;

        const member =
          await guild.members.fetch({
            user: targetId,
            force: true
          }).catch(() => null);

        if (!member) {
          await privateNotice(
            message.author,
            "That member is no longer in the server."
          );

          return;
        }

        if (member.user.bot) {
          return;
        }

        if (await isBlacklisted(member)) {
          await privateNotice(
            message.author,
            "This member is softbanned and cannot be verified."
          );

          return;
        }

        const nonChuppyRole = await findNonChuppyRole(guild);
        const alreadyVerified = member.roles.cache.has(CHUPPYS_ROLE_ID);

        if (alreadyVerified && !member.roles.cache.has(nonChuppyRole.id)) {
          await privateNotice(message.author, "This member is already verified.");
          return;
        }

        const bot =
          await guild.members.fetchMe();

        const verifiedRole =
          guild.roles.cache.get(CHUPPYS_ROLE_ID) ||
          await guild.roles.fetch(
            CHUPPYS_ROLE_ID
          ).catch(() => null);

        if (!verifiedRole) {
          await privateNotice(
            message.author,
            "The verified role could not be found."
          );

          return;
        }

        if (
          !bot.permissions.has(
            PermissionFlagsBits.ManageRoles
          ) ||
          !member.manageable ||
          !nonChuppyRole.editable ||
          !verifiedRole.editable
        ) {
          await privateNotice(
            message.author,
            "The bot needs Manage Roles permission " +
            "and must be above the verified role."
          );

          return;
        }

        const verificationReason =
          `Manually verified by ${message.author.tag} in ticket ${message.channel.id}`;

        if (!alreadyVerified) {
          await member.roles.add(CHUPPYS_ROLE_ID, verificationReason);
        }
        if (member.roles.cache.has(nonChuppyRole.id)) {
          await member.roles.remove(nonChuppyRole.id, verificationReason);
        }

        const rulesUrl =
          `https://discord.com/channels/` +
          `${guild.id}/${RULES_CHANNEL_ID}`;

        const embed = whiteEmbed(
          "Verification Approved",

          `**Member:** <@${member.id}>\n\n` +

          `**Approved by:** <@${message.author.id}>\n\n` +

          "Your verification has been approved!\n\n" +

          "You now have access to **.gg/chuppys**.\n\n" +

          "**SERVER RULES**\n" +
          `Please review <#${RULES_CHANNEL_ID}>.\n\n` +

          `[Click Here to Read the Rules](${rulesUrl})\n\n` +

          "**SERVER ROLES**\n" +
          `Please select your roles in <#${ROLES_CHANNEL_ID}>.\n\n` +

          "Thank you for verifying! Welcome to Chuppy's!"
        ).setTimestamp();

        await message.channel.send({
          content: `<@${member.id}>`,
          embeds: [embed],

          allowedMentions: {
            parse: [],
            users: [member.id]
          }
        });

        console.log(
          `[VERIFY] ${member.id} approved by ${message.author.id}`
        );

      } catch (error) {
        console.error(
          "[VERIFY] Approval failed:",
          error
        );

        await privateNotice(
          message.author,
          "Verification failed. Check the bot's permissions."
        );

      } finally {
        locks.verifyApprove.delete(key);
      }
    }

    // ============================================================
    // SLASH COMMAND REGISTRATION
    // ============================================================

    // Persistent silent sticky messages, one per channel.
    const stickyFile = path.join(process.env.DATA_DIR || process.env.BLACKLIST_DATA_DIR || __dirname, 'sticky-messages.json');
    let stickyState = {};
    try { stickyState = JSON.parse(fs.readFileSync(stickyFile, 'utf8')); } catch(e) { if(e.code !== 'ENOENT') throw e; }
    const stickyCommands = ['sticky','edit','editsticky','unsticky','unstick','stickylist'].map(name => {
      const c = new SlashCommandBuilder().setName(name).setDescription(name === 'stickylist' ? 'List sticky messages' : ['unsticky','unstick'].includes(name) ? 'Remove a sticky message' : 'Set or edit a silent sticky message');
      if (['sticky','edit','editsticky'].includes(name)) c.addStringOption(o=>o.setName('message').setDescription('Message text; use \\n for line breaks').setRequired(true).setMaxLength(2000));
      if(name !== 'stickylist') c.addChannelOption(o=>o.setName('channel').setDescription('Defaults to current channel').addChannelTypes(ChannelType.GuildText,ChannelType.GuildAnnouncement));
      return c;
    });
    function saveSticky() { fs.mkdirSync(path.dirname(stickyFile),{recursive:true}); fs.writeFileSync(stickyFile+'.tmp',JSON.stringify(stickyState)); fs.renameSync(stickyFile+'.tmp',stickyFile); }
    const stickyQueues = new Map(), stickyTimers = new Map(), stickyOwn = new Set();
    function stickyQueue(id, fn) { const p=(stickyQueues.get(id)||Promise.resolve()).catch(()=>{}).then(fn); stickyQueues.set(id,p); p.finally(()=>{if(stickyQueues.get(id)===p)stickyQueues.delete(id);}).catch(()=>{}); return p; }
    async function deleteStickyMessage(channel,id) { if(!id)return; const m=await channel.messages.fetch(id).catch(e=>{if(Number(e.code)===10008)return null;throw e;}); if(m?.author.id===client.user.id)await m.delete(); }
    async function refreshSticky(channel) {
      const state=stickyState[channel.id]; if(!state)return;
      if(state.messageId)await deleteStickyMessage(channel,state.messageId);
      // Ignore the gateway event for our own plain, silent sticky messages.
      const m=await channel.send({content:state.content,flags:4096,allowedMentions:{parse:[],repliedUser:false}});
      stickyOwn.add(m.id); if(stickyOwn.size>1000)stickyOwn.delete(stickyOwn.values().next().value);
      state.messageId=m.id;saveSticky();
    }
    client.on(Events.MessageCreate,m=>{
      if(m.guildId!==GUILD_ID || !stickyState[m.channelId] || stickyOwn.has(m.id))return;
      if(m.author.id===client.user.id && m.flags?.has(4096) && !m.embeds.length && !m.components.length && m.content===cleanThemeText(stickyState[m.channelId].content))return;
      clearTimeout(stickyTimers.get(m.channelId));
      stickyTimers.set(m.channelId,setTimeout(()=>{stickyTimers.delete(m.channelId);stickyQueue(m.channelId,()=>refreshSticky(m.channel)).catch(e=>console.warn('[STICKY]',e.message));},1200));
    });
    client.on(Events.InteractionCreate,async i=>{
      if(!i.isChatInputCommand() || i.guildId!==GUILD_ID || !stickyCommands.some(c=>c.name===i.commandName))return;
      if(!isVerificationStaff(i.member) && !i.memberPermissions?.has(PermissionFlagsBits.ManageMessages) && i.user.id!==i.guild?.ownerId)return i.reply({content:'Staff only.',flags:64});
      await i.deferReply({flags:64});
      try {
        if(i.commandName==='stickylist')return i.editReply({content:Object.keys(stickyState).map(id=>`<#${id}>`).join('\n').slice(0,1900)||'No active sticky messages.',allowedMentions:NONE});
        const c=i.options.getChannel('channel')||i.channel;
        if(!c?.messages||!c.send||c.guildId!==GUILD_ID||!c.permissionsFor?.(i.member)?.has(PermissionFlagsBits.ViewChannel) && i.user.id!==i.guild?.ownerId)throw Error('Choose a server text channel you can access.');
        await stickyQueue(c.id,async()=>{
          if(['unsticky','unstick'].includes(i.commandName)){if(!stickyState[c.id])throw Error('No active sticky in this channel.');clearTimeout(stickyTimers.get(c.id));stickyTimers.delete(c.id);await deleteStickyMessage(c,stickyState[c.id]?.messageId);delete stickyState[c.id];saveSticky();return;}
          if(['edit','editsticky'].includes(i.commandName)&&!stickyState[c.id])throw Error('No sticky exists. Use /sticky first.');
          const content=i.options.getString('message',true).replace(/\\n/g,'\n');
          if(!cleanThemeText(content))throw Error('Message cannot be empty.');
          stickyState[c.id]={content,messageId:stickyState[c.id]?.messageId||null};saveSticky();await refreshSticky(c);
        });
        await i.editReply({content:['unsticky','unstick'].includes(i.commandName)?'Sticky removed.':'Silent sticky saved.',allowedMentions:NONE});
      }catch(e){await i.editReply({content:'Sticky error: '+String(e.message).slice(0,300),allowedMentions:NONE});}
    });
    client.once(Events.ClientReady,()=>{for(const id of Object.keys(stickyState))stickyQueue(id,async()=>{const c=await client.channels.fetch(id);if(c?.guildId===GUILD_ID&&c.send)await refreshSticky(c);}).catch(e=>console.warn('[STICKY RESTORE]',e.message));});

    async function registerQuestionCommand() {
      if (!TOKEN || !GUILD_ID || !client.user) {
        return;
      }

      const rest = new REST({
        version: "10"
      }).setToken(TOKEN);

      const route =
        Routes.applicationGuildCommands(
          client.user.id,
          GUILD_ID
        );

      try {
        const existing =
          await rest.get(route);

        const commands = [
          QUESTION_COMMAND,
          SELLER_COMMAND,
          REQUEST_COMMAND,
          HELP_COMMAND,
          ...stickyCommands,
          CHUPPY_COMMAND,
          BILL_COMMAND,
          ...ticketModule.commands,
          ticketModule.command,
          timerModule.command,
          calculatorModule.command,
          giveawayModule.command,
        ];

        // Remove retired commands from Discord without touching other modules.
        const retired = new Set(["schedule", "fastpass", "prices", "portfolio", "queue"]);
        for (const command of existing) {
          if (command.type === 1 && retired.has(command.name)) {
            await rest.delete(Routes.applicationGuildCommand(client.user.id, GUILD_ID, command.id));
          }
        }

        for (const definition of commands) {
          try {
          const body =
            definition.toJSON();

          const found =
            existing.find(
              command =>
                command.name === body.name
            );

          if (found) {
            await rest.patch(
              Routes.applicationGuildCommand(
                client.user.id,
                GUILD_ID,
                found.id
              ),
              { body }
            );

          } else {
            await rest.post(
              route,
              { body }
            );
          }

          console.log(
            `[COMMANDS] Registered /${body.name}`
          );
          } catch (error) { console.error("[COMMANDS] Individual registration failed:", definition?.name, error); }
        }

      } catch (error) {
        console.error(
          "[COMMANDS] Registration failed:",
          error
        );
      }
    }

    // ============================================================
    // QUESTION PERMISSIONS
    // ============================================================

    function canReplyToQuestion(interaction) {
      if (!interaction.inGuild()) {
        return false;
      }

      const permissions =
        interaction.memberPermissions;

      if (
        permissions?.has(
          PermissionsBitField.Flags.Administrator
        ) ||
        permissions?.has(
          PermissionsBitField.Flags.ManageGuild
        ) ||
        permissions?.has(
          PermissionsBitField.Flags.ManageMessages
        )
      ) {
        return true;
      }

      const roles =
        interaction.member?.roles;

      return Boolean(
        roles?.cache?.has?.(
          TICKET_SUPPORT_ROLE_ID
        ) ||
        (
          Array.isArray(roles) &&
          roles.includes(
            TICKET_SUPPORT_ROLE_ID
          )
        )
      );
    }

    // ============================================================
    // CLIENT PANEL
    // ============================================================

    function makeClientEmbed() {
      return new EmbedBuilder()
        .setColor(WHITE)
        .setDescription(
          "Thank you for shopping at **.gg/chuppys**!\n\n" +

          "Please click the button below for the client role " +
          "to be able to successfully submit a vouch."
        )
        .setFooter({
          text: BRAND
        });
    }

    async function sendBillClientEmbed(channel, nonce) {
      return channel.send(panelFooterPayload({ embeds: [makeClientEmbed()], components: [makeClientButton()], allowedMentions: NONE, nonce, enforceNonce: true }));
    }

    function makeClientButton() {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(CLIENT_BUTTON_ID)
          .setLabel("client")
          .setStyle(ButtonStyle.Secondary)
      );
    }

    // ============================================================
    // VOUCH FORWARD HELPERS
    // ============================================================

    function isForward(message) {
      const type =
        message.reference?.type ??
        message.messageReference?.type ??
        -1;

      return Number(type) === 1;
    }

    function getSnapshot(message) {
      return (
        message.messageSnapshots?.first?.() ||
        [
          ...(message.messageSnapshots?.values?.() || [])
        ][0] ||
        null
      );
    }

    function getVouchData(message) {
      return getSnapshot(message) || message;
    }

    function getEmbeds(message) {
      const data = getVouchData(message);

      const embeds = [...(data.embeds || [])];
      if(embeds.length) return embeds;
      const texts=[];
      function visit(c){const j=c.toJSON?.() || c.data || c; if(j.type===10)texts.push(j.content||''); for(const child of c.components || j.components || [])visit(child);}
      for(const c of data.nativeThemeRawComponents || data.components || [])visit(c);
      const title=texts.map(t=>t.replace(/^[*#\s]+|[*\s]+$/g,'')).find(isActualVouchTitle);
      return title ? [{title,description:texts.join('\n')}] : [];
    }

    function getAttachments(message) {
      const data = getVouchData(message);

      return [
        ...(data.attachments?.values?.() || [])
      ];
    }

    function getOriginalReference(message) {
      const reference =
        message.reference ||
        message.messageReference;

      if (!isForward(message)) {
        return null;
      }

      const messageId =
        reference?.messageId ||
        reference?.message_id;

      const channelId =
        reference?.channelId ||
        reference?.channel_id;

      if (messageId && channelId) {
        return `${channelId}:${messageId}`;
      }

      return null;
    }

    function getMoveOrigin(message) {
      for (const embed of getEmbeds(message)) {
        const footer =
          embed.footer?.text || "";

        const match = footer.match(
          /CHUPPYS_VOUCH_ORIGIN:(\d{17,20}):(\d{17,20})/
        );

        if (match) {
          return `${match[1]}:${match[2]}`;
        }
      }

      return null;
    }

    function normalizedVouchText(value) {
      return String(value || "")
        .replace(
          /CHUPPYS_VOUCH_ORIGIN:\d{17,20}:\d{17,20}/g,
          ""
        )
        .replace(/\s+/g, " ")
        .trim()
        .toLowerCase();
    }

    function vouchFingerprint(message) {
      const data =
        getVouchData(message);

      const embeds =
        getEmbeds(message).map(embed => ({
          title:
            normalizedVouchText(embed.title),

          description:
            normalizedVouchText(embed.description),

          fields:
            (embed.fields || []).map(field => ({
              name:
                normalizedVouchText(field.name),

              value:
                normalizedVouchText(field.value)
            })),

          image:
            embed.image?.url || ""
        }));

      const attachments =
        getAttachments(message)
          .map(
            attachment =>
              attachment.url ||
              attachment.name ||
              ""
          )
          .sort();

      const content =
        normalizedVouchText(data.content);

      if (
        !content &&
        !embeds.length &&
        !attachments.length
      ) {
        return null;
      }

      return createHash("sha256")
        .update(JSON.stringify({
          content,
          embeds,
          attachments
        }))
        .digest("hex");
    }

    function originalVouchKey(message) {
      const movedOrigin =
        getMoveOrigin(message);

      if (movedOrigin) {
        return movedOrigin;
      }

      const originalReference =
        getOriginalReference(message);

      if (originalReference) {
        return originalReference;
      }

      if (isForward(message)) {
        const fingerprint =
          vouchFingerprint(message);

        if (fingerprint) {
          return `forward:${fingerprint}`;
        }
      }

      return `${message.channel.id}:${message.id}`;
    }

    // ============================================================
    // VOUCH TYPE DETECTION
    // ============================================================

    function detectVouchType(message) {
      const embeds =
        getEmbeds(message);

      for (const embed of embeds) {
        const description =
          embed.description || "";

        const typeMatch =
          description.match(
            /\*\*vouch type:\*\*\s*([^\n]+)/i
          );

        if (typeMatch) {
          const type =
            typeMatch[1]
              .replace(/<a?:\w+:\d+>/g, "")
              .trim()
              .toLowerCase();

          if (/middleman|middle man/.test(type)) return "middleman";
          if (/converter/.test(type)) {
            return "converter";
          }

          if (/invite/.test(type)) {
            return "invite";
          }

          if (/giveaway/.test(type)) {
            return "giveaway";
          }

          if (/market|purchase|cash out/.test(type)) {
            return "market";
          }
        }
      }

      const data =
        getVouchData(message);

      const text = [
        data.content || "",

        ...embeds.map(
          embed =>
            `${embed.title || ""}\n` +
            `${embed.description || ""}`
        )
      ].join("\n").toLowerCase();

      if (!/\bvouch(?:es|ed|ing)?\b/.test(text)) {
        return null;
      }

      const types = [];
      if (/middleman vouch|middle man vouch/.test(text)) types.push("middleman");

      if (/converter|conversion fee/.test(text)) {
        types.push("converter");
      }

      if (/invite challenge|invite vouch/.test(text)) {
        types.push("invite");
      }

      if (/giveaway vouch|giveaway reward/.test(text)) {
        types.push("giveaway");
      }

      if (
        /market vouch|market purchase|market cash out/.test(text)
      ) {
        types.push("market");
      }

      return types.length === 1
        ? types[0]
        : null;
    }

    function isVouchDivider(message) {
      const data=getVouchData(message);
      const components=data.nativeThemeRawComponents || data.components || [];
      const raw=JSON.stringify(components.map(c=>c.toJSON?.() || c));
      return !String(data.content||'').trim() && !(data.embeds||[]).some(e=>e.title||e.description||e.fields?.length) && !/"type":10\b/.test(raw) && /(?:dividerclear|dividerskinnyclear|dividerskinny|divider)\.png/i.test(raw+JSON.stringify(getAttachments(message).map(a=>a.name)));
    }
    function looksLikeVouch(message) {
      if (message.system || isVouchDivider(message)) {
        return false;
      }

      if (getMoveOrigin(message)) {
        return true;
      }

      const embeds =
        getEmbeds(message);

      if (
        embeds.some(embed =>
          /^new vouch$/i.test(
            (embed.title || "").trim()
          )
        )
      ) {
        return true;
      }

      if (detectVouchType(message)) {
        return true;
      }

      const data =
        getVouchData(message);

      const text = [
        data.content || "",

        ...embeds.map(
          embed =>
            `${embed.title || ""}\n` +
            `${embed.description || ""}`
        )
      ].join("\n");

      return !/^\s*[,/]/.test(text) && /\bvouch\b/i.test(text) && (isForward(message) || getAttachments(message).length > 0 || /<@!?\d{17,20}>/.test(text));
    }

    function vouchDestination(type, message) {
      // Only two public vouch destinations remain:
      // PERSONAL_VOUCH_CHANNEL_ID = chuppy-vouches
      // VOUCH_CHANNEL_ID = market-vouches
      if (["middleman", "converter", "giveaway", "invite"].includes(type)) {
        return PERSONAL_VOUCH_CHANNEL_ID;
      }

      if (type === "market") {
        const description =
          getEmbeds(message)
            .map(
              embed => embed.description || ""
            )
            .join("\n");

        const sellerId =
          description.match(
            /\*\*seller:\*\*\s*<@!?(\d{17,20})>/i
          )?.[1];

        if (PERSONAL_SELLER_IDS.includes(sellerId)) {
          return PERSONAL_VOUCH_CHANNEL_ID;
        }

        if (sellerId) {
          return VOUCH_CHANNEL_ID;
        }
      }

      return null;
    }

    function buildMovedVouch(message) {
      const data =
        getVouchData(message);

      const embeds =
        getEmbeds(message);

      const origin =
        getMoveOrigin(message) ||
        getOriginalReference(message) ||
        `${message.channel.id}:${message.id}`;

      const movedEmbeds =
        embeds.slice(0, 10).map(original => {
          const json =
            typeof original.toJSON === "function"
              ? original.toJSON()
              : { ...original };

          const previousFooter =
            (json.footer?.text || "").replace(/<a?:[A-Za-z0-9_]+:\d+>/g, "").trim();

          return restyleLegacyEmbed(json)
            .setThumbnail(bunny.url("vouch"))
            .setTimestamp(message.createdAt || new Date(message.createdTimestamp))
            .setFooter({
              text:
                `${previousFooter ? previousFooter + " • " : ""}` +
                `${VOUCH_ORIGIN_MARKER}:${origin}`
            });
        });

      if (!movedEmbeds.length) {
        movedEmbeds.push(
          new EmbedBuilder()
            .setColor(WHITE)
            .setTitle("NEW VOUCH")
            .setThumbnail(bunny.url("vouch"))
            .setDescription(
              safeText(
                data.content || "Vouch",
                3500
              )
            )
            .setTimestamp(message.createdAt || new Date(message.createdTimestamp))
            .setFooter({
              text:
                `${VOUCH_ORIGIN_MARKER}:${origin}`
            })
            .setTimestamp()
        );
      }

      const attachmentUrls =
        getAttachments(message)
          .map(attachment => attachment.url)
          .filter(Boolean);

      return {
        content: "",
        embeds: movedEmbeds,
        attachmentUrls,
        origin
      };
    }

    // ============================================================
    // VOUCH REACTION CLEANUP
    // ============================================================

    // React only to bot-owned divider messages beneath vouches.
    async function reactToVouchDivider(message) {
      if (![PERSONAL_VOUCH_CHANNEL_ID,VOUCH_CHANNEL_ID].includes(message.channelId) || message.author?.id !== client.user.id || !isVouchDivider(message)) return;
      try {
        if (message.reactions.cache.some(r => r.emoji.id === '1586180412114341918' && r.me)) return;
        await message.react('1586180412114341918');
      } catch (error) {
        console.warn('[VOUCH CAT REACTION]', message.id, error.code, error.message);
      }
    }

    // Staff can replace the bot's legacy reactions with the Chuppys bunny.
    const heartCleanupLocks = new Set();
    async function clearBotWhiteHearts(message) {
      const guild = message.guild;
      const reply = content => message.reply({ content, allowedMentions: NONE });
      if (GUILD_ID && guild.id !== GUILD_ID) return;
      if (!canBlacklist(message.member)) return reply("Only Owner, Admin and Mod can clear bot reactions.");
      if (heartCleanupLocks.has(guild.id)) return reply("White-heart cleanup is already running.");
      heartCleanupLocks.add(guild.id);
      let removed = 0, restored = 0, scanned = 0, failed = 0;
      try {
        await reply("Removing this bot's legacy vouch reactions.");
        for (const id of new Set(VOUCH_SOURCE_CHANNEL_IDS)) {
          try {
            const channel = await guild.channels.fetch(id);
            if (!channel?.messages?.fetch) { failed++; continue; }
            let before;
            while (true) {
              const batch = await channel.messages.fetch({ limit: 100, cache: false, ...(before ? { before } : {}) });
              if (!batch.size) break;
              for (const post of batch.values()) {
                scanned++;
                if (!looksLikeVouch(post)) continue;
                for (const reaction of post.reactions.cache.values()) {
                  if (!reaction.me || !looksLikeVouch(post) || !(OLD_VOUCH_REACTION_IDS.has(reaction.emoji.id) || /mocha|bear/i.test(reaction.emoji.name || "") || (!reaction.emoji.id && reaction.emoji.name === String.fromCodePoint(0x1f90d)))) continue;
                  try {
                    await reaction.users.remove(client.user.id);
                    removed++;
                  }
                  catch (error) { failed++; console.warn("[HEART CLEANUP]", post.id, error.message); }
                }
              }
              const next = batch.last()?.id;
              if (batch.size < 100 || !next || next === before) break;
              before = next;
            }
          } catch (error) { failed++; console.warn("[HEART CLEANUP]", id, error.message); }
        }
        await reply(`Vouch reaction refresh finished. Old bot reactions removed: ${removed}. Messages checked: ${scanned}. Errors: ${failed}. Member reactions were left untouched.`);
      } finally { heartCleanupLocks.delete(guild.id); }
    }

    // ============================================================
    // VOUCH ROUTING
    // ============================================================

    async function routeVouch(message) {
      if (!AUTO_ROUTE_VOUCHES || !message.guild) {
        return false;
      }

      if (
        !VOUCH_SOURCE_CHANNEL_IDS.includes(
          message.channel.id
        )
      ) {
        return false;
      }

      if (!looksLikeVouch(message)) {
        return false;
      }

      if (getMoveOrigin(message) || (isForward(message) && (getVouchData(message).components || []).length)) {
        return false;
      }

      const type =
        detectVouchType(message);

      if (!type) {
        return false;
      }

      const destinationId =
        vouchDestination(type, message);

      if (
        !destinationId ||
        destinationId === message.channel.id
      ) {
        return false;
      }

      if (routedMessages.has(message.id)) {
        return false;
      }

      if (!lock(locks.vouchRoute, message.id)) {
        return false;
      }

      try {
        const destination =
          await message.guild.channels.fetch(
            destinationId
          );

        if (!destination?.send) {
          throw new Error(
            "Destination channel unavailable."
          );
        }

        const bot =
          await message.guild.members.fetchMe();

        const sourcePermissions =
          message.channel.permissionsFor(bot);

        const destinationPermissions =
          destination.permissionsFor(bot);

        const canDelete =
          message.author.id === client.user.id ||
          sourcePermissions?.has(
            PermissionFlagsBits.ManageMessages
          );

        if (!canDelete) {
          console.warn(
            "[VOUCH ROUTER] Missing Manage Messages."
          );

          return false;
        }

        if (
          !destinationPermissions?.has([
            PermissionFlagsBits.ViewChannel,
            PermissionFlagsBits.SendMessages,
            PermissionFlagsBits.EmbedLinks
          ])
        ) {
          return false;
        }

        const payload =
          buildMovedVouch(message);

        if (
          getAttachments(message).length !==
          payload.attachmentUrls.length
        ) {
          return false;
        }

        const files =
          payload.attachmentUrls.map(
            (url, index) => ({
              attachment: url,
              name: `vouch-proof-${index + 1}`
            })
          );

        if (
          files.length &&
          !destinationPermissions.has(
            PermissionFlagsBits.AttachFiles
          )
        ) {
          return false;
        }

        const recent =
          await destination.messages.fetch({
            limit: 100
          });

        const existingCopy =
          recent.find(
            candidate =>
              getMoveOrigin(candidate) === payload.origin
          );

        if (existingCopy) {
          await message.delete();

          rememberEvent(
            routedMessages,
            message.id
          );

          scheduleVouchCounterUpdate();

          return true;
        }

        const copied =
          await destination.send({
            content: payload.content,
            embeds: payload.embeds,
            files,
            allowedMentions: NONE
          });

        try {
          await message.delete();

        } catch (error) {
          console.error(
            "[VOUCH ROUTER] Source deletion failed:",
            error
          );

          rememberEvent(
            routedMessages,
            message.id
          );

          scheduleVouchCounterUpdate();

          return true;
        }

        rememberEvent(
          routedMessages,
          message.id
        );

        console.log(
          `[VOUCH ROUTER] ${type}: ` +
          `${message.channel.id} -> ${destinationId}`
        );

        console.log(
          `[VOUCH ROUTER] New message: ${copied.id}`
        );

        scheduleVouchCounterUpdate();

        return true;

      } catch (error) {
        console.error(
          "[VOUCH ROUTER] Failed:",
          error
        );

        return false;

      } finally {
        locks.vouchRoute.delete(message.id);
      }
    }

    // ============================================================
    // VOUCH RECORDS
    // ============================================================

    function makeVouchRecord(message) {
      if (!looksLikeVouch(message)) {
        return null;
      }

      const key =
        originalVouchKey(message);

      if (!key) {
        return null;
      }

      return {
        key,

        fingerprint:
          vouchFingerprint(message),

        channelId:
          message.channel.id,

        forwarded:
          isForward(message),

        converterId: getEmbeds(message).map(embed => embed.description || "")
          .join("\n").match(/^\*\*converter:\*\*\s*<@!?(\d{17,20})>/im)?.[1] || null,

        created:
          message.createdTimestamp
      };
    }

    async function fetchChannelVouches(channelId) {
      const channel =
        await client.channels.fetch(channelId);

      if (
        !channel?.messages ||
        !channel.isTextBased()
      ) {
        throw new Error(
          `Vouch source channel ${channelId} unavailable.`
        );
      }

      const results = [];
      let before;

      while (true) {
        const messages =
          await channel.messages.fetch({
            limit: 100,
            ...(before ? { before } : {})
          });

        if (!messages.size) {
          break;
        }

        for (const message of messages.values()) {
          if (message.system || isVouchDivider(message)) {
            continue;
          }

          const marketChannel = [
            PERSONAL_VOUCH_CHANNEL_ID,
            VOUCH_CHANNEL_ID
          ].includes(channelId);

          let record =
            makeVouchRecord(message);

          if (!record && marketChannel) {
            if (
              message.author?.bot || /^\s*[,/]/.test(message.content||'') ||
              !(
                message.content?.trim() ||
                message.embeds?.length ||
                message.attachments?.size
              )
            ) {
              continue;
            }

            record = {
              key:
                `${channelId}:${message.id}`,

              fingerprint:
                vouchFingerprint(message),

              channelId,

              forwarded:
                isForward(message),

              created:
                message.createdTimestamp
            };
          }

          if (record) {
            results.push(record);
          }
        }

        if (messages.size < 100) {
          break;
        }

        before = messages.last().id;
      }

      console.log(
        `[VOUCH SCAN] ${channelId}: ${results.length} candidates`
      );

      return results;
    }

    function uniqueVouchRecords(records) {
      const byKey = new Map();

      const sorted =
        [...records].sort(
          (a, b) => a.created - b.created
        );

      for (const record of sorted) {
        if (!byKey.has(record.key)) {
          byKey.set(record.key, record);
        }
      }

      const values =
        [...byKey.values()];

      const seenForwardFingerprints =
        new Set();

      return values.filter(record => {
        if (
          record.key.startsWith("forward:") &&
          record.fingerprint
        ) {
          if (
            seenForwardFingerprints.has(
              record.fingerprint
            )
          ) {
            return false;
          }

          seenForwardFingerprints.add(
            record.fingerprint
          );
        }

        return true;
      });
    }

    function uniqueVouches(records) {
      return uniqueVouchRecords(records).length;
    }

    // ============================================================
    // COUNTER CHANNEL CREATION
    // ============================================================

    async function findOrCreateCountChannel(
      guild,
      configuredId,
      prefix
    ) {
      if (configuredId) {
        const existing =
          await guild.channels.fetch(
            configuredId
          ).catch(() => null);

        if (existing) {
          return existing;
        }
      }

      await guild.channels.fetch();

      const found =
        guild.channels.cache.find(
          channel =>
            channel.parentId === COUNT_CATEGORY_ID &&
            channel.name?.startsWith(prefix)
        );

      if (found) {
        return found;
      }

      const original =
        await guild.channels.fetch(
          CHUPPY_COUNT_CHANNEL_ID
        );

      if (!original) {
        throw new Error(
          "Original Chuppy counter unavailable."
        );
      }

      const category =
        await guild.channels.fetch(
          COUNT_CATEGORY_ID
        );

      if (
        !category ||
        category.type !== ChannelType.GuildCategory
      ) {
        throw new Error(
          "Counter category unavailable."
        );
      }

      const type =
        original.type === ChannelType.GuildVoice
          ? ChannelType.GuildVoice
          : ChannelType.GuildText;

      const permission =
        type === ChannelType.GuildVoice
          ? PermissionFlagsBits.Connect
          : PermissionFlagsBits.SendMessages;

      const created =
        await guild.channels.create({
          name: `${prefix}0`,
          type,
          parent: COUNT_CATEGORY_ID,

          permissionOverwrites: [
            {
              id: guild.id,
              deny: [permission]
            }
          ],

          reason:
            "Chuppys automatic vouch counter"
        });

      console.log(
        `[VOUCH COUNTER] Created ${created.id}`
      );

      return created;
    }

    // ============================================================
    // COUNTER RENAMING
    // ============================================================

    async function renameCounterChannel(channel, name) {
      if (
        !channel ||
        typeof channel.setName !== "function"
      ) {
        throw new Error(
          "Counter channel unavailable."
        );
      }

      if (channel.name !== name) {
        await channel.setName(
          name,
          "Chuppys automatic vouch recount"
        );
      }
    }

    // ============================================================
    // COUNTER ORDER
    // ============================================================

    async function orderVouchCounters(
      guild,
      personal,
      invite,
      giveaway,
      converter,
      server
    ) {
      const counters = [
        personal,
        invite,
        giveaway,
        converter,
        server
      ];

      for (const channel of [
        invite,
        giveaway,
        converter
      ]) {
        if (
          channel.parentId !== COUNT_CATEGORY_ID
        ) {
          await channel.setParent(
            COUNT_CATEGORY_ID,
            {
              lockPermissions: false
            }
          );
        }
      }

      const refreshed =
        await Promise.all(
          counters.map(
            channel =>
              guild.channels.fetch(channel.id)
          )
        );

      if (
        !refreshed.every(
          channel =>
            channel.parentId === COUNT_CATEGORY_ID
        )
      ) {
        console.warn(
          "[VOUCH COUNTER] Original counter locations preserved."
        );

        return;
      }

      const alreadyOrdered =
        refreshed.every(
          (channel, index) =>
            index === 0 ||
            refreshed[index - 1].position <
              channel.position
        );

      if (alreadyOrdered) {
        return;
      }

      const base =
        refreshed[0].position;

      await guild.channels.setPositions(
        refreshed.map(
          (channel, index) => ({
            channel: channel.id,
            position: base + index
          })
        )
      );
    }

    // ============================================================
    // RECOUNT VOUCHES
    // ============================================================

    async function recountAllVouches() {
      if (vouchCounterUpdateRunning) {
        vouchCounterRecountRequested = true;
        return;
      }

      vouchCounterUpdateRunning = true;
      try {
        const guild = client.guilds.cache.get(GUILD_ID) || await client.guilds.fetch(GUILD_ID);
        const [chuppyMessages, marketMessages] = await Promise.all([
          fetchChannelVouches(PERSONAL_VOUCH_CHANNEL_ID),
          fetchChannelVouches(VOUCH_CHANNEL_ID)
        ]);

        const chuppyTotal = uniqueVouches(chuppyMessages);
        const marketTotal = uniqueVouches(marketMessages);
        const serverTotal = uniqueVouches([...chuppyMessages, ...marketMessages]);

        const [chuppyChannel, marketChannel] = await Promise.all([
          guild.channels.fetch(PERSONAL_VOUCH_CHANNEL_ID),
          guild.channels.fetch(VOUCH_CHANNEL_ID)
        ]);
        if (!chuppyChannel?.setName || !marketChannel?.setName) {
          throw new Error("The chuppy-vouches or market-vouches destination channel is unavailable.");
        }

        const updates = await Promise.allSettled([
          renameCounterChannel(chuppyChannel, `┃・chuppy・vouches・${chuppyTotal}`),
          renameCounterChannel(marketChannel, `┃・market・vouches・${marketTotal}`)
        ]);
        for (const result of updates) {
          if (result.status === "rejected") console.error("[VOUCH COUNTER] Channel rename failed:", result.reason);
        }

        counterCache = {
          chuppy: chuppyTotal,
          market: marketTotal,
          serverTotal,
          checkedAt: new Date().toISOString()
        };
        console.log("[VOUCH COUNTER] Recount:", counterCache);
      } catch (error) {
        console.error("[VOUCH COUNTER] Recount failed:", error);
      } finally {
        vouchCounterUpdateRunning = false;
        if (vouchCounterRecountRequested) {
          vouchCounterRecountRequested = false;
          scheduleVouchCounterUpdate();
        }
      }
    }

    // Copy legacy category vouches into chuppy-vouches in original date order.
    // Originals are deliberately retained until staff verifies the migration.
    const VOUCH_MIGRATION_SOURCE_IDS = Object.freeze([
      MIDDLEMAN_VOUCH_CHANNEL_ID,
      INVITE_VOUCH_CHANNEL_ID,
      GIVEAWAY_VOUCH_CHANNEL_ID,
      CONVERTER_VOUCH_CHANNEL_ID
    ]);
    const vouchMigrationLocks = new Set();

    async function fetchAllMessagesForMigration(channel) {
      const all = [];
      let before;
      while (true) {
        const batch = await channel.messages.fetch({ limit: 100, cache: false, ...(before ? { before } : {}) });
        if (!batch.size) break;
        all.push(...batch.values());
        const next = batch.last()?.id;
        if (batch.size < 100 || !next || next === before) break;
        before = next;
      }
      return all;
    }

    async function migrateLegacyVouches(message) {
      const guild = message.guild;
      if (!guild || guild.id !== GUILD_ID) return;
      if (!canManageServer(message.member)) {
        await message.reply({ content: "You need Manage Server permission to migrate vouches.", allowedMentions: NONE });
        return;
      }
      if (vouchMigrationLocks.has(guild.id)) {
        await message.reply({ content: "A vouch migration is already running.", allowedMentions: NONE });
        return;
      }
      vouchMigrationLocks.add(guild.id);
      let copied = 0, skipped = 0, failed = 0;
      try {
        await message.reply({ content: "Starting vouch migration. I will copy legacy vouches into chuppy-vouches in oldest-to-newest date order. Original messages will NOT be deleted.", allowedMentions: NONE });
        const destination = await guild.channels.fetch(PERSONAL_VOUCH_CHANNEL_ID);
        if (!destination?.send || !destination?.messages?.fetch) throw new Error("Chuppy vouch destination is unavailable.");
        const botMember = await guild.members.fetchMe();
        const permissions = destination.permissionsFor(botMember);
        if (!permissions?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.EmbedLinks, PermissionFlagsBits.AttachFiles])) {
          throw new Error("The bot needs View Channel, Send Messages, Embed Links and Attach Files in chuppy-vouches.");
        }

        const existingMessages = await fetchAllMessagesForMigration(destination);
        const existingOrigins = new Set(existingMessages.map(getMoveOrigin).filter(Boolean));
        const pending = [];
        for (const channelId of VOUCH_MIGRATION_SOURCE_IDS) {
          const source = await guild.channels.fetch(channelId).catch(() => null);
          if (!source?.messages?.fetch) { console.warn(`[VOUCH MIGRATION] Source unavailable: ${channelId}`); failed++; continue; }
          const history = await fetchAllMessagesForMigration(source);
          for (const original of history) {
            if (!looksLikeVouch(original)) continue;
            const origin = `${original.channel.id}:${original.id}`;
            if (existingOrigins.has(origin) || getMoveOrigin(original)) { skipped++; continue; }
            pending.push(original);
          }
        }

        pending.sort((a, b) => a.createdTimestamp - b.createdTimestamp || a.id.localeCompare(b.id));
        for (const original of pending) {
          const payload = buildMovedVouch(original);
          if (existingOrigins.has(payload.origin)) { skipped++; continue; }
          try {
            const files = payload.attachmentUrls.map((url, index) => ({ attachment: url, name: `vouch-proof-${index + 1}` }));
            await destination.send({
              content: payload.content,
              embeds: payload.embeds,
              files,
              allowedMentions: NONE
            });
            existingOrigins.add(payload.origin);
            copied++;
          } catch (error) {
            failed++;
            console.error(`[VOUCH MIGRATION] Failed ${original.id}:`, error.message);
          }
        }

        await recountAllVouches();
        await message.channel.send({
          content: `Vouch migration finished.
• Copied: **${copied}**
• Already present/skipped: **${skipped}**
• Errors: **${failed}**

Original vouch messages were kept. Check chuppy-vouches before deleting the old invite, giveaway, converter and middleman channels.`,
          allowedMentions: NONE
        });
      } catch (error) {
        console.error("[VOUCH MIGRATION]", error);
        await message.channel.send({ content: `Vouch migration stopped: ${safeText(error.message)}`, allowedMentions: NONE }).catch(() => {});
      } finally {
        vouchMigrationLocks.delete(guild.id);
      }
    }

    function scheduleVouchCounterUpdate() {
      clearTimeout(vouchCounterTimer);

      vouchCounterTimer = setTimeout(() => {
        void recountAllVouches();
      }, 3500);
    }

    // ============================================================
    // VOUCH TUTORIAL SETTINGS
    // ============================================================

    const VOUCH_TUTORIAL_CHANNELS = Object.freeze({ all: VOUCH_TUTORIAL_CHANNEL_ID });
    const VOUCH_TUTORIALS = { all: { title: "How to vouch" } };
    const VOUCH_TUTORIAL_COMMANDS = Object.freeze({ "!vouchtut": "all" });
    const OLD_VOUCH_TUTORIAL_TITLES = new Set([
      "HOW TO VOUCH — CHUPPYS MARKET", "HOW TO VOUCH — MARKET SELLERS",
      "HOW TO VOUCH — INVITE CHALLENGE", "HOW TO VOUCH — GIVEAWAY",
      "HOW TO VOUCH — CONVERTER FEES", "HOW TO VOUCH — MIDDLEMAN"
    ]);
    function makeVouchTutorialEmbed() {
      return new EmbedBuilder().setTitle("How to vouch").setDescription([
        "Use `/vouch` and choose the correct type.",
        "**Purchase / Cash Out:** select your seller and enter the items.",
        "**Giveaway / Invite Challenge:** select your host after receiving your reward.",
        "**Converter:** select your converter, enter conversion details and fee.",
        "**Middleman:** select your middleman and enter what was traded. Feedback is optional.",
        "Select a rating from 1–5 and attach screenshot proof. Cover usernames and private information in the screenshot, but keep the transaction visible.",
        "Submit only after completion. No duplicate or fake vouches."
      ].join("\n\n"));
    }
    function makeQuickVouchEmbed() {
      return new EmbedBuilder().setTitle("How to vouch").setDescription(
        "Use `/vouch` and select the correct vouch type and seller. Rate your experience and attach a screenshot of your completed transaction or reward.\n\n" +
        "Please cover the username and any private information in your screenshot, while keeping proof visible.\n\n" +
        `For the full tutorial, go to <#${VOUCH_TUTORIAL_CHANNEL_ID}>.`
      );
    }
    async function sendVouchTutorial(guild) {
      const channel = await guild.channels.fetch(VOUCH_TUTORIAL_CHANNEL_ID);
      if (!channel?.send || !channel?.messages) throw new Error("Tutorial channel unavailable.");
      const result = await upsertBotMessage(channel, message => message.embeds.some(e => String(e.title||"").toLowerCase() === "how to vouch" || OLD_VOUCH_TUTORIAL_TITLES.has(e.title)), {content:"", embeds:[makeVouchTutorialEmbed()], components:[], allowedMentions:NONE}, 10);
      return result;
    }

    // Refresh only recognized reusable panels, in place. Never modify orders or logs.
    const REFRESH_TICKET_PANEL_ID = "1530811385678790716";
    const REFRESH_TICKET_MENU_IDS = new Set(["chuppys_ticket_select", "chuppys_ticket_category", "chuppys_tickets", "ticket_select", "ticket_category", "ticket_open", "ticket_create"]);
    const REFRESH_ANNOUNCEMENT_CHANNELS = new Set([WELCOME_CHANNEL_ID, GOODBYE_CHANNEL_ID, BOOST_ANNOUNCEMENT_CHANNEL_ID]);
    const REFRESH_FIXED_CHANNELS = new Set([...REFRESH_ANNOUNCEMENT_CHANNELS, RULES_CHANNEL_ID, VERIFY_CHANNEL_ID, ROLES_CHANNEL_ID, RANKED_ROLES_CHANNEL_ID, BOOSTER_PERKS_CHANNEL_ID, NITRO_CHANNEL_ID, DECOR_CHANNEL_ID, BOOSTIES_CHANNEL_ID, SELLERS_CHANNEL_ID, STAFF_CHANNEL_ID, ROBUX_CASHOUT_CHANNEL_ID, REFRESH_TICKET_PANEL_ID, ...Object.values(VOUCH_TUTORIAL_CHANNELS)]);
    const REFRESH_SKIP_CHANNELS = new Set([LOYAL_TUTORIAL_CHANNEL_ID, BLACKLIST_LOG_CHANNEL_ID, QUESTION_CHANNEL_ID, REQUEST_CHANNEL_ID, "1570913954333728808", "1571112668037644388", ...VOUCH_SOURCE_CHANNEL_IDS, "1585079235847135442"]);
    const REFRESH_TITLES = new Set(["seller rules", ".gg/chuppys ranked roles", ".gg/chuppys promoter information", ".gg/chuppys partnership", ".gg/chuppys moderator responsibilities", "cashing out robux", "robux cash out", "robux cashout", "request to be unsoftbanned", "request to be unblacklisted", "payment methods", "dman payment methods", "vynx payment methods"]);
    function refreshComponentIds(message) {
      return (message.components || []).flatMap(row => (row.components || []).map(c => c.customId || c.custom_id));
    }
    function refreshPanelKind(message, embed) {
      const title = String(embed.title || "").replace(/<a?:\w+:\d+>/g, "").trim().toLowerCase();
      const desc = String(embed.description || "").replace(/<a?:\w+:\d+>/g, "");
      const ids = refreshComponentIds(message);
      const ch = message.channelId || message.channel?.id;
      if (ch === WELCOME_CHANNEL_ID && ["welcome to .gg/chuppys", "welcome to chuppy’s market"].includes(title)) return "welcome";
      if (ch === GOODBYE_CHANNEL_ID && title === "goodbye") return "leave";
      if (ch === BOOST_ANNOUNCEMENT_CHANNEL_ID && title === "thank you for boosting .gg/chuppys!") return "boost";
      if (ch === RULES_CHANNEL_ID && isMainRulesEmbed(embed)) return "rules";
      if (ch === VERIFY_CHANNEL_ID && (title === "verify to access .gg/chuppys" || ids.some(id => [VERIFY_BUTTON_ID, VERIFY_TICKET_BUTTON_ID, VERIFY_SECURE_TICKET_BUTTON_ID].includes(id)))) return "verify";
      if (ch === ROLES_CHANNEL_ID) {
        for (const type of Object.keys(ROLE_MENU_CONFIG)) if (isRolePanelMessage(message, type)) return `role:${type}`;
      }
      if (ch === REFRESH_TICKET_PANEL_ID && ids.some(id => REFRESH_TICKET_MENU_IDS.has(id))) return "ticket";
      for (const [type, tutorial] of Object.entries(VOUCH_TUTORIALS)) {
        if (ch === VOUCH_TUTORIAL_CHANNELS[type] && title === tutorial.title.toLowerCase()) return `tutorial:${type}`;
      }
      if (ids.includes(CLIENT_BUTTON_ID) && desc.includes("Please click the button below for the client role")) return "client";
      if (ids.includes(UNBLACKLIST_BUTTON_ID) || title === UNBLACKLIST_PANEL_TITLE.toLowerCase()) return "appeal";
      if (ch === BOOSTER_PERKS_CHANNEL_ID && normalizePanelTitle(title) === normalizePanelTitle(BOOSTER_PERKS_TITLE)) return "info";
      if (REFRESH_TITLES.has(title)) return "info";
      if ((ch === NITRO_CHANNEL_ID && /^\s*# NITRO\b/i.test(desc)) || (ch === DECOR_CHANNEL_ID && /^\s*# DECOR\b/i.test(desc)) || (ch === BOOSTIES_CHANNEL_ID && /^\s*# (?:1|3) MONTHS?\b/i.test(desc)) || (ch === SELLERS_CHANNEL_ID && /^\s*# \.gg\/chuppys sellers\b/i.test(desc)) || (ch === STAFF_CHANNEL_ID && /^\s*# \.gg\/chuppys staff\b/i.test(desc)) || /^\*\*Interested in selling at \.gg\/chuppys\*\*/i.test(desc)) return "info";
      return null;
    }
    function refreshPanelComponents(rows) {
      // Preserve custom IDs, role options, links, disabled state and selection limits.
      return grayButtonComponents(rows.map(row => {
        const data = typeof row.toJSON === "function" ? row.toJSON() : JSON.parse(JSON.stringify(row));
        for (const component of data.components || []) {
          // Emoji-only buttons must retain their emoji so they remain valid.
          if (component.label || component.type !== 2) delete component.emoji;
          for (const option of component.options || []) { delete option.emoji; if(Object.values(ROLE_MENU_IDS).includes(component.custom_id)) option.emoji={id:"1586180412114341918",name:"chuppycat"}; }
        }
        return data;
      }));
    }
    // Match existing Discord CDN and media URLs even when their signed queries differ.
    function sameWelcomeImage(a, b) {
      if (!a || !b) return false;
      if (a === b) return true;
      try {
        const x = new URL(a), y = new URL(b);
        const discord = host => /^(?:cdn|media)\.discordapp\.(?:com|net)$/i.test(host);
        return x.pathname === y.pathname && (x.hostname === y.hostname || (discord(x.hostname) && discord(y.hostname)));
      } catch { return false; }
    }
    function buildWelcomeRefreshEdit(post, index, restyle = false) {
      const old = post.embeds[index];
      const embed = restyle ? restyleLegacyEmbed(old) : EmbedBuilder.from(old);
      const description = welcomeChannelLinks(old.description || "Welcome to Chuppys!");
      embed.setDescription(description).setFooter(null);
      const oldImage = old.image?.url;
      const attachments = [...post.attachments.values()];
      const matchesImage = (a, url) => sameWelcomeImage(a.url, url) || url === `attachment://${a.name}`;
      const isFooter = url => isRulesFooterImage(url) || sameWelcomeImage(url, oldImage);
      // Only discard image-only duplicates of the welcome graphic; keep other embeds.
      const otherEmbeds = post.embeds.filter((e, i) => i !== index && !(
        e.image?.url && isFooter(e.image.url) && !e.title && !e.description &&
        !e.author && !e.footer && !e.thumbnail && !e.fields?.length
      ));
      const footerAttachments = attachments.filter(a => isChuppysFooterName(a.name) || matchesImage(a, oldImage) || sameWelcomeImage(a.url,PANEL_FOOTER_URL));
      const keep = attachments.filter(a => !footerAttachments.includes(a) || otherEmbeds.some(e => matchesImage(a,e.image?.url) || matchesImage(a,e.thumbnail?.url)));
      const hosted = /^https:\/\//i.test(PANEL_FOOTER_URL) && !attachments.some(a => matchesImage(a,PANEL_FOOTER_URL));
      const local = fs.existsSync(PANEL_FOOTER_PATH);
      let files;
      if (hosted) {
        embed.setImage(PANEL_FOOTER_URL);
      } else if (local && (footerAttachments.length || !oldImage)) {
        // Replace legacy loose/duplicate footer attachments with one freshly bound file.
        let name = PANEL_FOOTER_NAME;
        if (keep.some(a => a.name === name)) name = `chuppys-footer-${post.id}.png`;
        embed.setImage(`attachment://${name}`);
        files = [{attachment:PANEL_FOOTER_PATH,name}];
      } else if (footerAttachments.length) {
        const existing = footerAttachments.find(a => matchesImage(a,oldImage)) || footerAttachments[0];
        if (!keep.includes(existing)) keep.push(existing);
        embed.setImage(`attachment://${existing.name}`);
      } else if (oldImage) {
        embed.setImage(oldImage);
      } else if (local) {
        embed.setImage(`attachment://${PANEL_FOOTER_NAME}`);
        files = [{attachment:PANEL_FOOTER_PATH,name:PANEL_FOOTER_NAME}];
      }
      const mention = String(post.content || "").match(/<@!?(\d{17,20})>/) || description.match(/<@!?(\d{17,20})>/);
      const content = mention ? `<@${mention[1]}>` : post.content || "";
      const embeds = [embed,...otherEmbeds.map(e => EmbedBuilder.from(e))];
      const changed = restyle || !!files || content !== post.content || description !== old.description || !!old.footer || embed.data.image?.url !== oldImage || keep.length !== attachments.length || embeds.length !== post.embeds.length || index !== 0;
      if (!changed) return null;
      return {content,embeds,attachments:keep.map(a => ({id:a.id})),...(files ? {files} : {}),allowedMentions:NONE};
    }

    function buildRefreshPanelEdit(message) {
      if (message.author?.id !== client.user.id || !message.embeds?.length) return null;
      // Current supported panels use one main embed. Keep auxiliary media embeds unchanged.
      const matches = message.embeds.map((embed, index) => ({index, kind: refreshPanelKind(message, embed)})).filter(x => x.kind);
      if (!matches.length) return null;
      // In ambiguous old multi-panel messages, leave the message alone rather than overwrite the wrong panel.
      if (matches.length !== 1) throw new Error("Multiple recognized panels share one message; refresh those individually.");
      const {index, kind} = matches[0];
      if (kind === "welcome") {
        const payload = buildWelcomeRefreshEdit(message,index,true);
        return payload ? {kind,payload} : null;
      }
      const isAnnouncement = ["welcome", "leave", "boost"].includes(kind);
      const old = message.embeds[index];
      let embed = restyleLegacyEmbed(old);
      let components = refreshPanelComponents(message.components || []);
      if (kind === "verify") { embed = makeVerificationEmbed(); components = [makeVerificationButton()]; }
      else if (kind.startsWith("role:")) { return {kind,payload:{...makeRolePanel(kind.slice(5)),content:null,embeds:[]}}; }
      else if (kind.startsWith("tutorial:")) { embed = makeVouchTutorialEmbed(kind.slice(9)); }
      else if (kind === "client") { embed = makeClientEmbed(); components = [makeClientButton()]; }
      // Do not replace meaningful images. A decorative emoji image may be removed.
      applyConfirmedThumbnail(embed);
      if (kind === "ticket") embed.setThumbnail(bunny.url("ticket"));
      if (message.channel.id === SELLERS_CHANNEL_ID && /^# \.gg\/chuppys sellers\s*$/i.test(String(old.description || "").split("\n")[0].trim())) embed.setThumbnail(bunny.url("seller"));
      const oldImage = old.image?.url;
      const emojiImage = /discord(?:app)?\.(?:com|net)\/emojis\//i.test(oldImage || "");
      const usefulImage = oldImage && !isRulesFooterImage(oldImage) && !emojiImage;
      if (usefulImage) embed.setImage(oldImage);
      else if (embed.data.image) embed.setImage(null);
      if (embed.data.footer?.text === BRAND || embed.data.footer?.text === `${BRAND} • Verification` || embed.data.footer?.text === ".gg/chuppys tickets") embed.setFooter(null);
      const local = fs.existsSync(PANEL_FOOTER_PATH);
      const url = local ? `attachment://${PANEL_FOOTER_NAME}` : PANEL_FOOTER_URL;
      const addFooter = !usefulImage && (local || /^https:\/\//i.test(url));
      const allOtherEmbeds = message.embeds.filter((_, i) => i !== index);
      // Preserve footer attachments referenced by a different embed. In that rare case use the existing URL.
      const sharedFooter = allOtherEmbeds.some(e => isRulesFooterImage(e.image?.url) || isRulesFooterImage(e.thumbnail?.url));
      const attachments = [...message.attachments.values()].filter(a => sharedFooter || !isChuppysFooterName(a.name)).map(a => ({id:a.id}));
      let files;
      if (addFooter) {
        if (isAnnouncement && [BRAND, message.guild?.name].includes(embed.data.footer?.text)) embed.setFooter(null);
        const existing = [...message.attachments.values()].find(a => isChuppysFooterName(a.name));
        if (sharedFooter && existing) embed.setImage(`attachment://${existing.name}`);
        else { embed.setImage(url); if (local) files = [{attachment:PANEL_FOOTER_PATH,name:PANEL_FOOTER_NAME}]; }
      } else if (!usefulImage && isRulesFooterImage(oldImage)) {
        // No replacement artwork available: preserve existing footer instead of dropping it.
        embed.setImage(oldImage);
        for (const a of message.attachments.values()) if (isChuppysFooterName(a.name) && !attachments.some(x => x.id === a.id)) attachments.push({id:a.id});
      }
      const payload = {embeds: message.embeds.map((e,i) => i === index ? embed : EmbedBuilder.from(e)), components, attachments, allowedMentions:NONE, ...(files ? {files} : {})};
      // Remove only the old standalone tutorial command box, now contained in the embed.
      if (kind.startsWith("tutorial:") && /^\s*```(?:\w+)?\s*\/vouch\s+\w+\s*```\s*$/i.test(message.content || "")) payload.content = "";
      return {kind,payload};
    }
    // Refresh question cards only; the question footer contains the DM recipient ID.
    // Never change that metadata, the original question, images or existing custom IDs.
    function buildQuestionRefreshEdit(post) {
      if (post.author?.id !== client.user.id || post.channelId !== QUESTION_CHANNEL_ID) return null;
      const embeds = post.embeds || [];
      const first = embeds[0];
      if (!first || !/^question from\s+\S/i.test(String(first.title || '').trim())) return null;
      const rows = (post.components || []).map(row => row.toJSON());
      const ids = rows.flatMap(row => (row.components || []).map(c => c.custom_id || ''));
      const hasQuestionControl = ids.some(id => id === 'question_ticket' || /^question_reply(?::\d{17,20})?$/.test(id));
      const hasRecipient = /Question User ID:\s*\d{17,20}\b/.test(first.footer?.text || '');
      if (!hasRecipient && !hasQuestionControl) return null;
      const thumbnail = bunny.url('question');
      const oldId = String(first.thumbnail?.url || '').match(/\/emojis\/(\d+)\./)?.[1];
      const data = first.toJSON();
      let changed = data.color !== WHITE || oldId !== bunny.id('question');
      data.color = WHITE;
      if (oldId !== bunny.id('question')) data.thumbnail = {url: thumbnail};
      for (const row of rows) {
        for (const component of row.components || []) {
          if (component.type !== 2 || !(component.custom_id === 'question_ticket' || /^question_reply(?::\d{17,20})?$/.test(component.custom_id || ''))) continue;
          if (component.style !== ButtonStyle.Secondary) { component.style = ButtonStyle.Secondary; changed = true; }
          if (component.emoji && component.label) { delete component.emoji; changed = true; }
        }
      }
      if (!changed) return {changed:false};
      return {changed:true,payload:{embeds:[new EmbedBuilder(data),...embeds.slice(1).map(e => EmbedBuilder.from(e))],components:rows,allowedMentions:NONE}};
    }

    async function refreshQuestionHistory(guild) {
      const key = `questions-refresh:${guild.id}`;
      if (!lock(locks.role,key)) throw Error('A question refresh is already running.');
      const result = {updated:0,skipped:0,failed:0,scanned:0,errors:[]};
      try {
        const channel = await guild.channels.fetch(QUESTION_CHANNEL_ID);
        if (!channel?.messages?.fetch) throw Error('Questions channel unavailable.');
        const bot = guild.members.me || await guild.members.fetchMe();
        if (!channel.permissionsFor(bot)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory])) throw Error('Missing View Channel or Read Message History in questions.');
        let before;
        while (true) {
          const page = await channel.messages.fetch({limit:100,cache:false,...(before?{before}:{})});
          if (!page.size) break;
          const ordered = [...page.values()].sort((a,b) => BigInt(a.id)>BigInt(b.id)?-1:1);
          for (const post of ordered) {
            result.scanned++;
            try {
              const edit = buildQuestionRefreshEdit(post);
              if (!edit) continue;
              if (!edit.changed) { result.skipped++; continue; }
              await post.edit(edit.payload);
              result.updated++;
            } catch (error) {
              result.failed++;
              console.warn('[QUESTION REFRESH]',post.id,error.message);
              if (result.errors.length<5) result.errors.push(`${post.url}: ${safeText(error.message,120)}`);
            }
          }
          const next = ordered[ordered.length-1].id;
          if (before && BigInt(next)>=BigInt(before)) throw Error('Question history pagination did not advance.');
          before = next;
          if (page.size<100) break;
        }
        return result;
      } finally { locks.role.delete(key); }
    }

    async function handleRefreshQuestions(message) {
      if (GUILD_ID && message.guild.id !== GUILD_ID) return;
      if (!canBlacklist(message.member)) return message.reply({content:'Only Owner, Admin and Mod can refresh questions.',allowedMentions:NONE});
      const report = await message.channel.send({content:'Refreshing existing questions…',allowedMentions:NONE});
      try {
        const r = await refreshQuestionHistory(message.guild);
        return await report.edit({content:`**Question refresh complete**\nUpdated: ${r.updated} • Already current: ${r.skipped} • Failed: ${r.failed}\nScanned ${r.scanned} messages in <#${QUESTION_CHANNEL_ID}>.${r.errors.length?'\n'+r.errors.join('\n'):''}`.slice(0,2000),allowedMentions:NONE});
      } catch (error) {
        console.error('[QUESTION REFRESH]',error);
        return report.edit({content:`Question refresh stopped: ${safeText(error.message,300)}. Run the command again to retry.`,allowedMentions:NONE}).catch(()=>{});
      }
    }

    // Refresh welcome layout in place; remove duplicate branding without repinging.
    async function handleRefreshWelcome(message) {
      if (GUILD_ID && message.guild.id !== GUILD_ID) return;
      if (!canBlacklist(message.member)) return message.reply({content:"Only Owner, Admin and Mod can refresh welcomes.",allowedMentions:NONE});
      const key = `welcome-refresh:${message.guild.id}`;
      if (!lock(locks.role,key)) return message.reply({content:"A welcome refresh is already running.",allowedMentions:NONE});
      let report, updated = 0, unchanged = 0, failed = 0;
      try {
        report = await message.channel.send({content:"Refreshing existing welcome messages…",allowedMentions:NONE});
        const channel = await message.guild.channels.fetch(WELCOME_CHANNEL_ID);
        if (!channel?.messages?.fetch) throw Error("Welcome channel unavailable.");
        const bot = message.guild.members.me || await message.guild.members.fetchMe();
        if (!channel.permissionsFor(bot)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory])) throw Error("Missing View Channel or Read Message History in welcome.");
        await queuePanelUpdate(channel.id, async () => {
          let before;
          while (true) {
            const batch = await channel.messages.fetch({limit:100,cache:false,...(before?{before}:{})});
            if (!batch.size) break;
            const ordered = [...batch.values()].sort((a,b) => BigInt(a.id)>BigInt(b.id)?-1:1);
            for (const post of ordered) {
              if (post.author?.id !== client.user.id) continue;
              const raw = (post.nativeThemeRawComponents || post.components || []).map(c=>c.toJSON());
              if (raw.some(c=>c.type===17) && /welcome to (?:chuppy[’']s market|\.gg\/chuppys)/i.test(JSON.stringify(raw))) {
                const fix = c => { if(c.type===10 && typeof c.content==='string' && [RULES_CHANNEL_ID,ROLES_CHANNEL_ID,VERIFY_CHANNEL_ID].every(id=>c.content.includes(`<#${id}>`))) c.content=welcomeChannelLinks(c.content); for(const x of c.components||[])fix(x); };
                const beforeStyle=JSON.stringify(raw); raw.forEach(fix);
                if(JSON.stringify(raw)===beforeStyle){unchanged++;continue;}
                try { await client.rest.patch(Routes.channelMessage(channel.id,post.id),{body:{components:raw,allowed_mentions:{parse:[],replied_user:false}}}); updated++; } catch(error){failed++;console.warn('[WELCOME REFRESH]',post.id,error.message);}
                continue;
              }
              const matches = post.embeds.map((e,i) => ({e,i})).filter(({e}) => refreshPanelKind(post,e) === "welcome");
              if (matches.length !== 1) continue;
              const {i} = matches[0];
              try {
                const payload = buildWelcomeRefreshEdit(post,i);
                if (!payload) { unchanged++; continue; }
                await post.edit(payload);
                updated++;
              } catch(error) { failed++; console.warn("[WELCOME REFRESH]",post.id,error.message); }
            }
            const next = ordered[ordered.length-1].id;
            if (before && BigInt(next)>=BigInt(before)) throw Error("Welcome history pagination did not advance.");
            before = next;
            if (batch.size < 100) break;
          }
        });
        await report.edit({content:`**Welcome refresh complete**\nUpdated: ${updated} • Already current: ${unchanged} • Failed: ${failed}`,allowedMentions:NONE});
      } catch(error) {
        console.error("[WELCOME REFRESH]",error);
        const content = `Welcome refresh stopped: ${safeText(error.message,300)}. Updated: ${updated}.`;
        if (report) await report.edit({content,allowedMentions:NONE}).catch(()=>{});
        else await message.reply({content,allowedMentions:NONE}).catch(()=>{});
      } finally { locks.role.delete(key); }
    }

    // Preservation-first refresh: raw REST avoids the global payload rewriter.
    async function repairBidMentions(message) {
      if (!message.guild || (GUILD_ID && message.guild.id !== GUILD_ID) || (message.author.id !== message.guild.ownerId && !message.member?.roles.cache.has(OWNER_ROLE_ID))) return;
      const file=path.join(process.env.SPENDING_DATA_DIR || process.env.DATA_DIR || __dirname,`bids-${message.guild.id}.json`);
      let bids=[];try{bids=JSON.parse(fs.readFileSync(file,'utf8'));if(!Array.isArray(bids))throw Error('Invalid bid records');}catch(e){console.warn('[BID REPAIR RECORDS]',e.message);bids=[];}
      const confirmed={'med spray':'1075486452948934758','ice katana':'1160173108561461288','cloak':'989306308979208212'};
      const channel='1585079235847135442', ticket='1583555420730036364';
      const normalize=t=>String(t).toLowerCase().replace(/<a?:\w+:\d+>/g,'').replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu,'').trim();
      const records=new Map(bids.filter(a=>a.status==='ended'&&a.message).map(a=>[String(a.message),a]));
      let updated=0,skipped=0,failed=0,before;
      const candidates=[];
      try{for(;;){const page=await client.rest.get(Routes.channelMessages(channel),{query:new URLSearchParams({limit:'100',...(before?{before}:{})})});if(!page.length)break;for(const post of page){if(post.author?.id!==client.user.id)continue;const text=[];const collect=c=>{if(c.type===10)text.push(c.content);(c.components||[]).forEach(collect);};(post.components||[]).forEach(collect);const line=text.join('\n').match(/Congratulations (?:<@!?\d{17,20}>|@unknown-user)! You had the highest bid for ([^\n]+)\.\s*\nWinning bid:/);if(line)candidates.push({post,key:normalize(line[1])});}const next=page.at(-1).id;if(next===before)throw Error('Pagination stalled');before=next;if(page.length<100)break;}}catch(e){return message.reply({content:'Bid scan failed; no messages changed. '+e.message,allowedMentions:NONE});}
      for(const {post,key} of candidates){try{
        const record=records.get(post.id), saved=record?.bids?.at(-1)?.user;
        const unique=candidates.filter(x=>x.key===key).length===1;
        const winner=unique&&confirmed[key]?confirmed[key]:saved;
        let found=0;
        const walk=c=>{const n={...c};if(n.type===10&&typeof n.content==='string')n.content=n.content.replace(/(Congratulations )(<@!?\d{17,20}>|@unknown-user)(! You had the highest bid for )/g,(_,x,y,z)=>{found++;return x+(/^\d{17,20}$/.test(String(winner))?'<@'+winner+'>':y)+z;}).replace(/(Please make a )[^\n]+?( and select \*\*Highest Bidder\*\*)/g,'$1<#'+ticket+'>$2');if(n.components)n.components=n.components.map(walk);return n;};
        const components=(post.components||[]).map(walk);if(found!==1){skipped++;continue;}
        const users=[...new Set([...JSON.stringify(components).matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1]).concat((post.mentions||[]).map(u=>u.id)))];
        if(users.length>100){skipped++;continue;}
        await client.rest.patch(Routes.channelMessage(channel,post.id),{body:{components,allowed_mentions:{parse:[],users,roles:post.mention_roles||[],replied_user:false}}});updated++;
      }catch(e){failed++;console.warn('[BID MENTION REPAIR]',post.id,e.message);}}
      return message.reply({content:`Bid messages refreshed: ${updated}. Skipped: ${skipped}. Failed: ${failed}. Saved bid records were not modified. Duplicate item names require message IDs for manual winner repair.`,allowedMentions:NONE});
    }
    async function handleRefreshAll(message) {
      if (!message.guild || (GUILD_ID && message.guild.id !== GUILD_ID)) return;
      if (message.author.id !== message.guild.ownerId && !message.member?.roles.cache.has(OWNER_ROLE_ID)) return message.reply({content:"Only the Owner can refresh everything.",allowedMentions:NONE});
      const key = `refresh-all:${message.guild.id}`;
      if (!lock(locks.role,key)) return message.reply({content:"A refresh is already running.",allowedMentions:NONE});
      let scanned=0, updated=0, unchanged=0, failed=0, skipped=0, report, removedBanners=0, lastProgress=0;
      const errors=[];
      const fail=(where,e)=>{failed++;console.warn('[REFRESH ALL]',where,e);if(errors.length<8)errors.push(`${where}: ${String(e.message||e).slice(0,120)}`);};
      const style = c => {
        const n={...c};
        if(n.type===17) delete n.accent_color;
        if(n.type===10 && typeof n.content==='string') n.content=welcomeDisplay(n.content);
        if(n.type===2 && [1,2,3].includes(n.style))n.style=2;
        if(n.label) n.label=cleanThemeText(n.label)||'Select';
        if(n.type===2 && n.emoji && !n.label)n.label='Select';
        delete n.emoji; applyPayEmoji(n);
        if(n.options)n.options=n.options.map(o=>{const x={...o};delete x.emoji;if(Object.values(ROLE_MENU_IDS).includes(n.custom_id))x.emoji={id:"1586180412114341918",name:"chuppycat"};return x;});

        if(n.components) n.components=n.components.map(style);
        if(n.accessory) n.accessory=style(n.accessory);
        return n;
      };
      try {
        report=await message.reply({content:'Refreshing existing messages in place. No messages or saved records will be deleted.',allowedMentions:NONE});
        if(typeof giveawayRuntime.refreshStyling==='function') {
          try {const g=await giveawayRuntime.refreshStyling(message.guild.id);updated+=g.updated;skipped+=g.skipped;failed+=g.failed;}catch(e){fail('giveaway styling',e);}
        }
        const channels=await message.guild.channels.fetch();
        const all=new Map([...channels].filter(([,c])=>c));
        try {const active=await message.guild.channels.fetchActiveThreads();for(const [id,c] of active.threads)all.set(id,c);}catch(e){fail('active threads',e);}
        for(const ch of [...all.values()]) {
          if(!ch.threads?.fetchArchived)continue;
          for(const type of ['public','private']) {
            if(type==='private' && ch.type!==ChannelType.GuildText)continue;
            try {
              let before;
              for(;;){const page=await ch.threads.fetchArchived({type,limit:100,...(before?{before}:{})},false);for(const [id,t] of page.threads)all.set(id,t);if(!page.hasMore)break;const last=page.threads.last();const next=last?.archiveTimestamp;if(!next||next===before)throw Error('Archived thread pagination stalled');before=next;}
            }catch(e){fail(ch.name+' '+type+' archives',e);}
          }
        }
        for(const ch of [...all.values()].sort((a,b)=>Number(VOUCH_SOURCE_CHANNEL_IDS.includes(b.id))-Number(VOUCH_SOURCE_CHANNEL_IDS.includes(a.id)))) {
          if(!ch.messages?.fetch)continue;
          if(!ch.permissionsFor(message.guild.members.me || await message.guild.members.fetchMe())?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.ReadMessageHistory])){skipped++;continue;}
          let before;
          try {
            for(;;){
              const page=await client.rest.get(Routes.channelMessages(ch.id),{query:new URLSearchParams({limit:'100',...(before?{before}:{})})});
              if(!Array.isArray(page))throw Error('Invalid history response');if(!page.length)break;
              for(const post of page){
                if(post.author?.id!==client.user.id || post.webhook_id || post.id===report.id)continue;
                if(ch.id==='1585079235847135442'){skipped++;continue;}
                scanned++;
                if(Date.now()-lastProgress>15000){lastProgress=Date.now();await client.rest.patch(Routes.channelMessage(message.channelId,report.id),{body:{content:`Refreshing: ${scanned} scanned, ${updated} updated, ${failed} errors. Current channel: ${ch.name}`,allowed_mentions:{parse:[]}}}).catch(()=>{});}
                try {
                if(ch.id===VERIFY_CHANNEL_ID && isVerificationPanel(post)){await refreshVerificationPanel(ch.id,post);updated++;continue;}
                const giveawayControl=c=>String(c.custom_id||'').startsWith('chuppys_giveaway:') || (c.components||[]).some(giveawayControl);
                if(typeof giveawayRuntime.refreshStyling==='function' && ((post.components||[]).some(giveawayControl) || /This giveaway has ended|This giveaway was cancelled/i.test(JSON.stringify(post.components||[])))){skipped++;continue;}
                let removedHere=0;
                const bannerName = u => {
                  let filename=String(u||'').split(/[?#]/)[0].split('/').pop();
                  try{filename=decodeURIComponent(filename);}catch{}
                  const direct=filename.match(/^chuppys-banner-(rules|roles|tickets|boosts|services|nitro|decors|cashout|giveaway|flashsale|tyboost|verify|pay)\.png$/i);
                  if(direct)return direct[1].toLowerCase();
                  if(/\/chuppys-banners\//i.test(String(u||'')) || (post.attachments||[]).some(a=>a.filename===filename && /^(?:roles|rules|tickets|boosts|services|nitro|decors|cashout|giveaway|flashsale|tyboost|verify|pay)\.png$/i.test(filename)))return filename.match(/^(rules|roles|tickets|boosts|services|nitro|decors|cashout|giveaway|flashsale|tyboost|verify|pay)\.png$/i)?.[1]?.toLowerCase();
                  return null;
                };
                const isRoleMedia = item => bannerName(item?.media?.url)==='roles' || bannerName(item?.media?.proxy_url)==='roles';
                const body={allowed_mentions:{parse:[],replied_user:false}};
                const old=post.components||[];const components=old.map(style);
                const jay = jayBrand(ch.name) || old.some(c=>c.components?.some(x=>x.type===10 && jayBrand(x.content)));
                for(const c of components) {
                  if(c.type!==17)continue;
                  const heading=c.components?.find(x=>x.type===10)?.content||'';
                  if(/black[ -]?list|unblacklist|softban/i.test(heading)) {
                    for(const x of c.components||[]) {
                      if(x.type===10) x.content=softbanDisplay(x.content);
                      if(x.type===1) for(const b of x.components||[]) if(b.label)b.label=softbanDisplay(b.label);
                    }
                  }
                  if(!jay)marketContainer(c);
                }
                if(JSON.stringify(old)!==JSON.stringify(components))body.components=components;
                if(!(Number(post.flags||0)&32768) && (post.embeds||[]).length) {
                  const es=post.embeds.map(e=>{const n={...e};delete n.color;n.thumbnail={url:CHUPPY_CAT_URL};
                    if(n.title)n.title=welcomeDisplay(n.title);
                    if(n.description)n.description=brandDisplay(n.description);
                    if(/^chuppy[’']s payments$/i.test(n.title||'') && old.some(r=>r.type===1))n.description=compactPaymentText(n.description);
                    if(n.fields)n.fields=n.fields.map(f=>({...f,name:brandDisplay(f.name),value:brandDisplay(f.value)}));
                    if(n.image && isThemeBrandImage(n.image.url))delete n.image;
                    if(/black[ -]?list|unblacklist|softban/i.test(n.title||'')) {n.title=softbanDisplay(n.title);if(n.description)n.description=softbanDisplay(n.description);if(n.fields)n.fields=n.fields.map(f=>({...f,name:softbanDisplay(f.name)}));}
                    return n;});
                  if(JSON.stringify(es)!==JSON.stringify(post.embeds))body.embeds=es;
                }
                if(!(Number(post.flags||0)&32768) && !jay && (post.embeds||[]).length && !(post.embeds||[]).some(e=>jayBrand(e.title)||jayBrand(e.footer?.text)||/CHUPPYS_|Private Ticket Storage/i.test(e.footer?.text||''))) {
                  const es=(body.embeds||post.embeds).map(e=>({...e}));
                  const last=es.at(-1); if((!last.footer || /^(?:\.gg\/chuppys|chuppy[’']?s market)$/i.test(last.footer.text||'')) && (last.title||last.description||last.fields?.length)){last.footer={text:"chuppy’s market"};body.embeds=es;}
                }
                const bannerFiles=[];
                const attachBanner=(name)=>{
                  if(["divider", "dividerskinny", "dividerskinnyclear"].includes(name)) name = "dividerclear";
                  const url=chuppysBanner(name); if(!url)return null;
                  if(url.startsWith('attachment://')) {
                    const filename=`chuppys-banner-${name}.png`;
                    const existing=(post.attachments||[]).find(a=>a.filename===filename);
                    if(existing)return existing.url;
                    if(!bannerFiles.some(f=>f.name===filename))bannerFiles.push({name:filename,data:fs.readFileSync(path.join(__dirname,'chuppys-banners',name+'.png'))});
                  }
                  return url;
                };
                for(const c of components) {
                  if(c.type!==17 || !c.components)continue;
                  const title=c.components.find(x=>x.type===10)?.content?.match(/^\s*\*\*([^\n]+?)\*\*/)?.[1];
                  if(bannerFreeVouch(title) || c.components.some(x=>x.type===10 && isActualVouchTitle(String(x.content||'').replace(/^\*\*|\*\*$/g,'')))) {
                    c.components=c.components.flatMap(x=>{
                      if(x.type!==12 || !Array.isArray(x.items))return [x];
                      const items=x.items.filter(item=>!(bannerName(item?.media?.url)||bannerName(item?.media?.proxy_url)));
                      removedHere+=x.items.length-items.length;
                      return items.length?[{...x,items}]:[];
                    });
                    if(removedHere)body.components=components;
                    continue;
                  }
                  if (/^chuppy[’']s payments$/i.test(title||'') && c.components.some(x=>x.type===1)) {
                    for(const x of c.components.flatMap(x=>x.type===9?x.components||[]:[x])) if(x.type===10) {const next=compactPaymentText(x.content);if(next!==x.content){x.content=next;body.components=components;}}
                  }
                  const name=panelBannerKey(title); if(!name||jay)continue;
                  const known = bannerName;
                  if(name==='tyboost') {
                    const url=attachBanner(name);if(!url)continue;
                    const media=c.components.filter(x=>x.type===12).flatMap(x=>x.items||[]);
                    if(media.filter(i=>known(i.media?.url)==='tyboost').length===1 && !media.some(i=>known(i.media?.url)!=='tyboost' && (known(i.media?.url)||isThemeBrandImage(i.media?.url))))continue;
                    c.components=c.components.flatMap(x=>{if(x.type!==12)return [x];const items=(x.items||[]).filter(i=>!known(i.media?.url)&&!isThemeBrandImage(i.media?.url));return items.length?[{...x,items}]:[];});
                    c.components.unshift(bannerMedia(url));body.components=components;continue;
                  }
                  const existing = c.components.find(x=>x.type===12 && x.items?.length===1 && known(x.items[0].media?.url));
                  if(existing && known(existing.items[0].media.url)===name)continue;
                  const url=attachBanner(name);if(url){if(existing)c.components.splice(c.components.indexOf(existing),1);c.components.unshift(bannerMedia(url));body.components=components;}
                }
                if(!(Number(post.flags||0)&32768)) {
                  const embeds=(body.embeds||post.embeds||[]).map(e=>({...e}));
                  if(embeds.some(e=>bannerFreeVouch(e.title))) {
                    const known=u=>!!bannerName(u);
                    for(let j=embeds.length-1;j>=0;j--){const e=embeds[j];if(!e.title&&!e.description&&!e.fields?.length&&known(e.image?.url)){embeds.splice(j,1);removedHere++;}else if(bannerFreeVouch(e.title)&&known(e.image?.url)){delete e.image;removedHere++;}}
                    if(removedHere)body.embeds=embeds;
                  }
                  for(const e of [...embeds]){const name=panelBannerKey(e.title);if(!name)continue;const known=u=>String(u||'').match(/(?:chuppys-banner-|\/chuppys-banners\/)(rules|roles|tickets|boosts|services|nitro|decors|cashout|giveaway|flashsale|tyboost|verify|pay)\.png(?:\?|$)/i)?.[1]; if(known(e.image?.url)===name)continue; const prior=embeds.find(x=>!x.title&&!x.description&&!x.fields?.length&&known(x.image?.url));if(prior&&known(prior.image.url)===name)continue;const url=attachBanner(name);if(!url)continue;if(!e.image||known(e.image.url))e.image={url};else if(prior)prior.image={url};else if(embeds.length<10)embeds.unshift({image:{url}});else continue;body.embeds=embeds;}
                }

                // Only migrate recognized display panels; leave operational legacy records readable.
                if(!(Number(post.flags||0)&nativeThemeFlag) && !jay && (post.embeds||[]).length===1 && (!(post.attachments||[]).length || panelBannerKey(post.embeds[0]?.title)==='tyboost') && old.every(r=>r.type===1)) {
                  const original=post.embeds[0];
                  if((panelBannerKey(original.title) || /^how to vouch$/i.test(original.title||'')) && !/CHUPPYS_|Private Ticket Storage|Question User ID:/i.test(original.footer?.text||'') && !original.url && (!original.image || (panelBannerKey(original.title)==='tyboost' && (isThemeBrandImage(original.image.url)||bannerName(original.image.url)))) && !original.author) {
                    const e={...(body.embeds||post.embeds)[0]};
                    const name=panelBannerKey(e.title);const url=attachBanner(name);
                    const parts=[];if(url)parts.push(bannerMedia(url));
                    if(e.title)parts.push({type:10,content:'**'+e.title+'**'},{type:14,divider:true,spacing:1});
                    const content=[e.description,...(e.fields||[]).map(f=>'**'+f.name+'**\n'+f.value)].filter(Boolean).join('\n\n');
                    if(content)parts.push({type:10,content});
                    if(e.timestamp && Number.isFinite(Date.parse(e.timestamp)))parts.push({type:10,content:'<t:'+Math.floor(Date.parse(e.timestamp)/1000)+':f>'});
                    if(original.footer?.text && !/^(?:\.gg\/chuppys|chuppy[’']?s market)$/i.test(original.footer.text))parts.push({type:10,content:original.footer.text});
                    parts.push(...components);
                    const container={type:17,components:parts};marketContainer(container);
                    if(parts.filter(x=>x.type===10).reduce((n,x)=>n+x.content.length,0)+(post.content||'').length<=4000 && 1+parts.length+components.reduce((n,r)=>n+(r.components?.length||0),0)+(post.content?1:0)<=40) {
                      fs.mkdirSync(nativeThemeDir,{recursive:true});
                      let id;for(;;){id=require('node:crypto').randomInt(100000000,2147483647);try{fs.writeFileSync(path.join(nativeThemeDir,id+'.json'),JSON.stringify({embeds:[original],content:post.content||'',rows:old}),{flag:'wx',mode:0o600});break;}catch(e){if(e.code!=='EEXIST')throw e;}}
                      container.id=id;body.components=[...(post.content?[{type:10,content:post.content}]:[]),container];body.embeds=[];body.content=null;body.flags=Number(post.flags||0)|nativeThemeFlag;
                    }
                  }
                }
                const finalComponents=body.components||components;
                const beforeCat=JSON.stringify(finalComponents);
                for(const c of finalComponents){
                  catThumbnail(c);
                  if(!jay && c.type===17) {
                    for(const part of c.components||[]) if(part.type===12) for(const item of part.items||[]) {
                      const oldName=String(item.media?.url||'').match(/(?:^|\/)(?:chuppys-banner-)?(divider|dividerskinny|dividerskinnyclear)\.png(?:[?#]|$)/i)?.[1];
                      if(oldName){const url=attachBanner(oldName);if(url)item.media={url};}
                    }
                    decorativeDivider(c,attachBanner);
                  }
                }
                if(JSON.stringify(finalComponents)!==beforeCat)body.components=finalComponents;
                // Retain all original attachments, including proof and historical artwork.
                if(bannerFiles.length)body.attachments=[...(body.attachments || (post.attachments||[]).map(a=>({id:a.id}))),...bannerFiles.map((f,id)=>({id,filename:f.name}))];
                if(!body.components&&!body.embeds){unchanged++;continue;}
                // Keep original mention resolution for existing accounts, without replaying sends.
                const ids=[...new Set((post.mentions||[]).map(u=>u.id).filter(Boolean).concat([...JSON.stringify([body.components||post.components,body.embeds||post.embeds,post.content]).matchAll(/<@!?(\d{17,20})>/g)].map(m=>m[1])))];
                if(ids.length>100){skipped++;continue;}
                if(ids.length)body.allowed_mentions.users=ids;
                const roleIds=[...new Set((post.mention_roles||[]).concat([...JSON.stringify([body.components||post.components,body.embeds||post.embeds,post.content]).matchAll(/<@&(\d{17,20})>/g)].map(m=>m[1])))]; if(roleIds.length>100){skipped++;continue;} body.allowed_mentions.roles=roleIds;
                try{await client.rest.patch(Routes.channelMessage(ch.id,post.id),{body,files:bannerFiles});updated++;removedBanners+=removedHere;}catch(e){fail(ch.name+'/'+post.id,e);}
                }catch(e){fail(ch.name+'/'+post.id,e);}
              }
              const next=page.at(-1)?.id;if(!next||next===before)throw Error('History pagination stalled');before=next;if(page.length<100)break;
            }
          }catch(e){fail(ch.name,e);}
        }
      }catch(e){fail('refresh',e);}
      finally{locks.role.delete(key);const content=`Refresh complete. Bot messages scanned: ${scanned}. Updated: ${updated}. Vouch banners removed: ${removedBanners}. Unchanged: ${unchanged}. Skipped: ${skipped}. Errors: ${failed}.\nExisting text, media, controls and saved state retained. Legacy embeds retain existing information and metadata footers.\n${errors.join('\n')}`.slice(0,1900);if(report)await client.rest.patch(Routes.channelMessage(message.channelId,report.id),{body:{content,allowed_mentions:{parse:[]}}}).catch(console.error);else await message.reply({content,allowedMentions:NONE}).catch(console.error);}
    }

    async function handleVouchTutorialCommand(message) {
      if (!canManageServer(message.member)) return message.reply("You need Manage Server permission.");
      const key = `${message.guild.id}:vouch-tutorials`;
      if (!lock(locks.vouchTutorial, key)) return;
      try {
        await sendVouchTutorial(message.guild);
        return message.reply({content:`Tutorial updated in <#${VOUCH_TUTORIAL_CHANNEL_ID}>.`,allowedMentions:NONE});
      } finally { locks.vouchTutorial.delete(key); }
    }

    // ============================================================
    // VOUCH REMINDERS
    // ============================================================

    const VOUCH_REMINDER_TYPES = Object.freeze({
      r: "market",
      rmarket: "market",
      rinv: "invite",
      rgive: "giveaway",
      rconv: "converter",
      rmm: "middleman",
      rall: "all"
    });

    function makeVouchReminder(type) { return whiteEmbed("Reminder to vouch", `You have a 2-day grace period to vouch for all sellers you have purchased from. If you fail to submit your vouches within 48 hours, a softban will be applied. Please review <#${VOUCH_TUTORIAL_CHANNEL_ID}> and make sure you have the client role.`); }

    // Staff-triggered ticket reminder; explicit recipient avoids guessing ticket ownership.
    const ticketReminderCooldowns = new Map();
    async function handleTicketReminder(message, raw) {
      const reply = content => message.reply({ content, allowedMentions: NONE });
      if (!isVerificationStaff(message.member) && !isTicketSupport(message.member)) {
        return reply("Only authorized staff can send ticket reminders.");
      }
      const match = raw.match(/^,(?:ticketremind|remind)\s+<@!?(\d{17,20})>(?:\s+([\s\S]+))?$/i);
      if (!match) return reply("Usage: `,ticketremind @user [optional message]`");
      const target = await message.guild.members.fetch(match[1]).catch(() => null);
      if (!target || target.user.bot) return reply("Please select a valid member.");
      const channel = message.channel;
      // Verify a ticket using the existing bot's ticket controls or verification helper.
      let ticket = await isOfficialVerificationTicket(channel).catch(() => false);
      if (!ticket && channel.messages?.fetch) {
        let before;
        for (let page = 0; page < 10 && !ticket; page++) {
          const messages = await channel.messages.fetch({ limit: 100, ...(before ? { before } : {}) }).catch(() => null);
          if (!messages?.size) break;
          ticket = messages.some(m => m.author.id === client.user.id && m.components.some(row => row.components.some(c => /^(?:chuppys_ticket_(?:claim|close)|chuppys_ticket:)/.test(c.customId || ""))));
          if (messages.size < 100) break;
          before = messages.last().id;
        }
      }
      if (!ticket) return reply("Please use this command inside a recognized ticket.");
      if (!channel.permissionsFor(target)?.has(PermissionFlagsBits.ViewChannel)) return reply("That member cannot view this ticket.");
      const key = `${channel.id}:${target.id}`;
      const now = Date.now();
      for (const [k, t] of ticketReminderCooldowns) if (now - t >= 60000) ticketReminderCooldowns.delete(k);
      if (ticketReminderCooldowns.has(key)) return reply("A reminder was just sent. Please wait one minute.");
      ticketReminderCooldowns.set(key, now);
      const note = match[2]?.trim() ? safeText(match[2].trim(), 1200) : "Please respond to your open ticket when you have a chance so our staff can assist you.";
      const embed = whiteEmbed("Ticket Reminder", `${note}\n\n[Return to your ticket](https://discord.com/channels/${message.guild.id}/${channel.id})\n\nThank you for your patience!`).setTimestamp();
      try {
        await channel.send({ content: `<@${target.id}>`, embeds: [embed], allowedMentions: { parse: [], users: [target.id] } });
      } catch (error) {
        ticketReminderCooldowns.delete(key);
        throw error;
      }
      cancelBuyerReminder(channel.id);
      try {
        await target.send({ embeds: [embed], allowedMentions: NONE });
      } catch (error) {
        console.warn("[TICKET REMINDER] DM failed:", error.code || error.message);
        return;
      }
      cancelBuyerReminder(channel.id);
      return;
    }


    // Two-way reminders. Discord history is the durable reminder ledger.
    const buyerReminderWait = 45 * 60 * 1000;
    const reminderRecoveryWindow = 24 * 60 * 60 * 1000;
    const reminderBusy = new Set();
    function cancelBuyerReminder(id) { /* Manual reminders are recorded in channel history. */ }
    function isPurchaseReminderChannel(channel) {
      return channel?.type === ChannelType.GuildText && (!GUILD_ID || channel.guild?.id === GUILD_ID) && /^(?:purchase|purchasing|cashout|cash-out|proxy|service|support|application|question|giveaway|partnership|verification|unblacklist|unsoftban)-\d+(?:-|$)/i.test(channel.name || '');
    }
    function reminderStaff(member, ticket, channel) {
      if (!member || member.id === ticket.ownerId || member.user?.bot) return false;
      if (!channel.permissionsFor(member)?.has([PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages])) return false;
      return member.roles.cache.has("1569700739289186396") || isVerificationStaff(member) || isTicketSupport(member) || member.id === ticket.claimedBy || member.id === ticket.sellerId || (ticket.panel === 'duo' && PERSONAL_SELLER_IDS.includes(member.id)) || (['purchase','cashout'].includes(ticket.type) && member.roles.cache.has(SELLER_ROLE_ID));
    }
    function reminderText(m) {
      const parts = [m.content, ...m.embeds.map(e => `${e.title || ''}\n${e.description || ''}`)];
      function walk(c) { if (c.content) parts.push(c.content); if (c.data?.content) parts.push(c.data.content); for (const x of c.components || []) walk(x); if(c.accessory) walk(c.accessory); }
      for (const c of m.components) walk(c);
      return parts.join('\n');
    }
    async function checkTicketReminder(channel) {
      if (reminderBusy.has(channel.id)) return;
      reminderBusy.add(channel.id);
      try {
        const ticket = await ticketModule.getVouchTicket(channel);
        if (!ticket || ticket.deleted || ticket.status !== 'open' || ticket.channelId !== channel.id) return;
        const buyer = await channel.guild.members.fetch(ticket.ownerId).catch(()=>null);
        if (!buyer || buyer.user.bot || !channel.permissionsFor(buyer)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages])) return;
        const recent = await channel.messages.fetch({limit:100,cache:false});
        const ordered = [...recent.values()].sort((a,b)=>BigInt(a.id)>BigInt(b.id)?-1:1);
        let side = null, anchor = null, boundary = recent.size < 100;
        for (const m of ordered) {
          if (m.author.bot) {
            if (m.author.id !== client.user.id) continue;
            const t = reminderText(m);
            if (/\b(?:ticket reminder|staff response reminder|ticket closed|ticket reopened)\b/i.test(t)) { boundary=true; break; }
            if (m.id === ticket.controlMessageId) { if (!side || side==='staff') {side='staff';anchor=m;} boundary=true;break; }
            continue;
          }
          if (/^[,!/]/.test(m.content.trim())) continue;
          const member = m.member || await channel.guild.members.fetch(m.author.id).catch(()=>null);
          const next = m.author.id === buyer.id ? 'staff' : reminderStaff(member,ticket,channel) ? 'client' : null;
          if (!next) continue;
          if (side && next !== side) {boundary=true;break;}
          side=next;anchor=m;
        }
        if (!boundary || !anchor || Date.now()-anchor.createdTimestamp < buyerReminderWait || Date.now()-anchor.createdTimestamp > reminderRecoveryWindow) return;
        const link=`https://discord.com/channels/${channel.guild.id}/${channel.id}`;
        const ids = side === 'client' ? [buyer.id] : [];
        // Seller notifications are restricted to explicitly commercial tickets.
        const marketReminder = /^(?:purchase|purchasing|cashout|cash-out|proxy)-\d+(?:-|$)/i.test(channel.name || '') && ['purchase','cashout','cash-out','purchasing','proxy'].includes(String(ticket.type || '').toLowerCase());
        const roleIds = side === 'staff' ? ['1569700739289186396', ...(marketReminder ? [SELLER_ROLE_ID] : [])] : [];
        // Recheck after member lookups to avoid sending against a new response or closed ticket.
        const current=await ticketModule.getVouchTicket(channel);
        if (!current || current.status!=='open' || current.deleted || current.claimedBy!==ticket.claimedBy || current.sellerId!==ticket.sellerId) return;
        const latest=await channel.messages.fetch({limit:1,cache:false});
        if (latest.first()?.id !== ordered[0]?.id) return;
        const title=side==='client'?'Ticket Reminder':'Staff Response Reminder';
        const note=side==='client'?'Please respond to your open ticket when you have a chance so our staff can assist you.':'A client has been waiting for a response for at least 45 minutes. Please assist them when available.';
        const embed=whiteEmbed(title,`${note}\n\n[Return to your ticket](${link})`).setTimestamp();
        await channel.send({content:side==='staff'?roleIds.map(id=>`<@&${id}>`).join(' '):ids.map(id=>`<@${id}>`).join(' '),embeds:[embed],allowedMentions:{parse:[],users:ids,roles:roleIds}});
        if(side==='client') await buyer.send({embeds:[embed],allowedMentions:NONE}).catch(e=>console.warn('[AUTO TICKET REMINDER] DM failed:',e.code||e.message));
      } catch(e) { console.warn('[AUTO TICKET REMINDER]',channel.id,e.message); }
      finally { reminderBusy.delete(channel.id); }
    }
    let reminderScanRunning=false;
    async function scanTicketReminders() {
      if(reminderScanRunning || !client.isReady() || !GUILD_ID) return;
      reminderScanRunning=true;
      try { const guild=await client.guilds.fetch(GUILD_ID);const channels=await guild.channels.fetch();for(const channel of channels.values()) if(isPurchaseReminderChannel(channel)) await checkTicketReminder(channel); }
      catch(e){console.warn('[AUTO TICKET REMINDER] Scan:',e.message);}
      finally{reminderScanRunning=false;}
    }
    client.once(Events.ClientReady,()=>{void scanTicketReminders();const timer=setInterval(()=>void scanTicketReminders(),60000);timer.unref?.();});

    async function sendVouchReminder(message, target, type) {
      await message.channel.send(panelFooterPayload({
        content: `<@${target.id}>`,

        embeds: [
          makeVouchReminder(type)
        ],

        allowedMentions: {
          parse: [],
          users: [target.id]
        }
      }));
    }

    // ============================================================
    // HELP EMBED
    // ============================================================

    function canUseHelp(interaction) {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID) return false;
      if (isVerificationStaff(interaction.member)) return true;
      // Optional additional staff roles, configured as comma-separated IDs in Render.
      const ids = (process.env.HELP_STAFF_ROLE_IDS || "").split(",").map(x => x.trim()).filter(Boolean);
      return ids.some(id => interaction.member?.roles?.cache?.has(id));
    }

    function makeHelpEmbeds(registered = []) {
      const groups = [
        ["General Commands", ["/help", "/question", "/request", "/vouch", "/bill", "/chuppy request", ",pay", ",dman", ",vynx", ",boom", ",afk [reason]", ",client1", ",verify"]],
        ["Giveaways", [",winner @user", "/giveaway start", "/giveaway end", "/giveaway reroll", "/giveaway cancel", "/giveaway list", "/giveaway refresh"]],
        ["Utilities", ["/timer create", "/timer list", "/timer cancel", "/calculator"]],
        ["Vouch Tutorial Commands", [",vouch", ...Object.keys(VOUCH_TUTORIAL_COMMANDS)]],
        ["Panel & Vouch Maintenance", [",proxy", ",divider", ",divider1", ",refreshall", ",fixemojis", ",refreshquestions", ",refreshwelcome", "/refreshvouches", ",clearvouchhearts", ",loyaltut"]],
        ["Vouch Reminder Commands", [",r @user r", ",r @user rmarket", ",r @user rinv", ",r @user rgive", ",r @user rconv", ",r @user rmm", ",r @user rall"]],
        ["Moderation & verification", [",r @user softban reason", ",r @user unsoftban", ",r @user c", ",appealpanel", ",softbanpanel", ",vclose", ",vcancel"]],
        ["Self Role Commands", [...Object.keys(ROLE_COMMANDS), ",refreshroles", ",fixroles", "!ranked"]],
        ["Booster perks", [...BOOSTER_PERKS_COMMANDS, ",testboost"]],
        ["Ticket Reminders", [",ticketremind @user [message]", ",remind @user [message]"]],
        ["Tickets (handled by tickets.js)", ["/ticketpanel", ",claim", ",forceclaim", ",close", ",reopen", ",delete", ",recoverlogs", ",savelog"]],
        ["Transactions", [",add @user amount", ",add @user amount purchase", ",add @user amount cashout", ",history @user", ",removep @user amount", ",removec @user amount"]],
        ["Support & applications", [",partner", ",mod", ",seller", ",sellerrules", ",rules", ",promoter", "/seller", ",r @user seller"]],
        ["Services", [",nitro", "!nitro", ",decor", "!decor", ",boosties", "!boosties", ",sellers", "!sellers", ",staff", "!staff", "!robuxcashout"]],
        ["Testing", ["!testwelcome", "!testgoodbye"]]
      ];
      // Discover slash commands, including module subcommands, from this bot only.
      const slash = new Set(["/vouch", "/help", "/question", "/request", "/bill", "/chuppy request", "/ticketpanel"]);
      const registeredDescriptions = {};
      function walk(prefix, options, description) {
        const children = (options || []).filter(o => o.type === 1 || o.type === 2);
        if (!children.length) { slash.add(prefix); registeredDescriptions[prefix] = description; return; }
        for (const child of children) walk(`${prefix} ${child.name}`, child.options, child.description);
      }
      for (const c of registered) if (c.type === 1) walk(`/${c.name}`, c.options, c.description);
      const listed = new Set(groups.flatMap(([, commands]) => commands));
      const extra = [...slash].filter(x => !listed.has(x)).sort();
      if (extra.length) groups.push(["Vouch & other registered slash commands", extra]);
      const descriptions = {
        ",refreshall": "Scan accessible bot history and refresh styling without rebuilding messages or resetting data",
        ",fixemojis": "Same as refreshall", ",refreshwelcome": "Fix welcome layout, remove duplicate footers and refresh channel links", ",refreshquestions": "Restyle existing questions without changing reply or ticket buttons", ",loyaltut": "Post or refresh Loyal Chuppy server tag tutorial",
        ",rules": "Refresh the original server rules embed in place",
        "/seller": "Add a seller or update their limit on the seller list", ",r @user seller": "Assign seller role and announce; add test to preview",
        ",sellerrules": "Post seller rules and strike policy", ",r @user unsoftban": "Remove softban and grant verified Chuppy role",
        "/giveaway start": "Start a giveaway", "/giveaway end": "End a giveaway early", "/giveaway reroll": "Replace one selected winner or reroll all", "/giveaway cancel": "Cancel a giveaway", "/giveaway list": "View active giveaways",
        "!ranked": "Post ranked roles", "!robuxcashout": "Post Robux cash-out information",
        "/help": "Command menu", "/question": "Ask a question", "/request": "Request stock",
        "/vouch": "Submit a vouch", "/bill": "Create a customer bill", "/chuppy request": "Request a custom payment without stock",
        ",pay": "Payment methods", ",dman": "Dman payment methods", ",vynx": "Vynx payment methods", ",boom": "Boom message",
        ",afk [reason]": "Set AFK", ",client1": "Client role panel", ",verify": "Verification welcome embed",
        "/timer create": "Create a reminder", "/timer list": "View your timers",
        "/timer cancel": "Cancel your timer", "/calculator": "Calculate a math expression",
        ",add @user amount": "Record spending", ",add @user amount purchase": "Record purchase",
        ",add @user amount cashout": "Record cash-out", ",history @user": "Transaction history",
        ",removep @user amount": "Remove purchase amount", ",removec @user amount": "Remove cash-out amount",
        "!vouchtut": "Update the combined tutorial", ",vouch": "Send quick vouch instructions",
        ",r @user r": "Market", ",r @user rmarket": "Market", ",r @user rinv": "Invite",
        ",r @user rgive": "Giveaway", ",r @user rconv": "Converter", ",r @user rmm": "Middleman", ",r @user rall": "All categories",
        ",r @user softban reason": "Softban member", ",r @user c": "Give Chuppy and remove Non Chuppy role",
        ",appealpanel": "Appeal panel", ",softbanpanel": "Unsoftban request panel",
        ",vclose": "Close verification ticket", ",vcancel": "Cancel verification ticket",
        ",refreshroles": "Refresh role panels", ",fixroles": "Repair role panels", "!ranked": "Ranked roles",
        ",winner @user": "Assign winner role",
        ",testboost": "Test boost message", "/ticketpanel": "Open ticket panel",
        ",ticketremind @user [message]": "Send ticket and DM reminder", ",remind @user [message]": "Send ticket and DM reminder",
        ",claim": "Claim ticket", ",forceclaim": "Force claim ticket", ",close": "Close ticket",
        ",reopen": "Reopen ticket", ",delete": "Delete ticket", ",recoverlogs": "Recover logs", ",savelog": "Save log",
        ",partner": "Partnership information", ",mod": "Moderator information", ",seller": "Seller information",
        ",promoter": "Promoter information", "!testwelcome": "Test welcome", "!testgoodbye": "Test goodbye"
      };
      const sections = [];
      for (const [name, commands] of groups) {
        let section = `**${name}**`;
        for (const command of [...new Set(commands)]) {
          const detail = descriptions[command] || registeredDescriptions[command] ||
            (ROLE_COMMANDS[command] ? `Post ${ROLE_COMMANDS[command]} role panel` :
              BOOSTER_PERKS_COMMANDS.includes(command) ? "Post booster perks" :
              /^[,!](nitro|decor|boosties|digital|sellers|staff)$/.test(command) ? `Post ${command.slice(1)} information` : "Run this command");
          const line = `\n\`${command}\` — ${String(detail).replace(/\n/g, " ")}`;
          if (section.length + line.length > 3400) {
            sections.push(section);
            section = `**${name} (continued)**`;
          }
          section += line;
        }
        sections.push(section);
      }
      const pages = [];
      const text = content => ({type:10, content});
      const separator = () => ({type:14, divider:true, spacing:1});
      let parts, length;
      function start() {
        const heading = pages.length ? "**.gg/chuppys Bot Commands (continued)**" : "**.gg/chuppys Bot Commands**\nHere is a list of available commands.";
        parts = [text(heading)]; length = heading.length;
      }
      function finish() { pages.push({components:[{type:17,components:parts}],flags:32768,allowedMentions:NONE}); }
      start();
      for (const section of sections) {
        if (length + section.length > 3800 || parts.length + 2 > 38) { finish(); start(); }
        parts.push(separator(), text(section)); length += section.length;
      }
      finish();
      return pages;
    }

    // ============================================================
    // PROMOTER EMBED
    // ============================================================

    function makePromoterEmbed() {
      return whiteEmbed(
        ".gg/chuppys promoter information",

        "**Interested in becoming a .gg/chuppys promoter?**\n\n" +

        "**Promoter Responsibilities**\n" +
        "• Actively advertise and promote .gg/chuppys.\n" +
        "• Help bring genuine new members into the server.\n" +
        "• Share the server with your audience.\n" +
        "• Help the community grow and attract customers.\n" +
        "• Represent Chuppys positively.\n" +
        "• Follow platform rules and avoid spam.\n\n" +

        "**Promoter Application Questions**\n\n" +

        "1. Do you have a following base? " +
        "How many followers and on which platform?\n\n" +

        "2. How many invites do you think you will gain monthly?\n\n" +

        "**Payment Information**\n\n" +

        "Promoters are paid **monthly**. " +
        "Details will be discussed with management."
      );
    }

    // ============================================================
    // PAYMENT METHODS
    // ============================================================

    function paymentMethods() {
      return [
        {
          name: "Cash App",
          details: "$twxnsrevenge",
          url: "https://cash.app/$twxnsrevenge"
        },

        {
          name: "PayPal",
          details: "PayPal.me/twxnsrevenge",
          url: "https://paypal.me/twxnsrevenge"
        },

        {
          name: "Venmo",
          details: "@chuppys",
          url: "https://venmo.com/u/chuppys"
        },

        {
          name: "Chime",
          details: "chuppysss",
          url:
            "https://app.chime.com/link/qr?u=chuppysss"
        },

        {
          name: "Apple Pay",
          details: "929-554-5969",
          url: ""
        },

        {
          name: "Zelle",
          details: "631-401-8951",
          url: ""
        },

        ...EXTRA_PAYMENT_METHODS.filter(
          method => method.name.trim()
        )
      ];
    }

    function validPaymentUrl(value) {
      try {
        return new URL(value).protocol === "https:";

      } catch {
        return false;
      }
    }

    const PRIVATE_PAY_PREFIX = "chuppys_privatepay:";
    function sellerPaymentMethods(seller) {
      if (seller === "dman") return [
        {name:"Cash App", details:"$WhosDman", url:"https://cash.app/$WhosDman"},
        {name:"PayPal", details:"PayPal.me/DennisBajao", url:"https://www.paypal.me/DennisBajao", note:"PayPal balance only. Use an accurate payment note and the appropriate purchase payment type."},
        {name:"Zelle", details:"cali4dj@gmail.com"}
      ];
      if (seller === "vynx") return [
        {name:"Apple Pay", details:"806-702-0248"},
        {name:"Cash App", details:"$MarcusScott77", url:"https://cash.app/$MarcusScott77"},
        {name:"Chime", details:"Skyler-Martinez-18"}
      ];
      return seller === "chuppy" ? paymentMethods() : [];
    }
    function privatePaymentRows(seller, methods, customer = "any", reveal = false) {
      const rows = [];
      for (let i=0;i<methods.length;i+=3) rows.push(new ActionRowBuilder().addComponents(
        methods.slice(i,i+3).map(method => new ButtonBuilder()
          .setCustomId(`${PRIVATE_PAY_PREFIX}${seller}:${customer}:${requestPaymentKey(method)}`)
          .setLabel((reveal ? "Reveal " : "") + method.name.slice(0,70)).setStyle(ButtonStyle.Secondary))));
      return rows;
    }
    function paymentRevealNote(method) {
      const name = String(method.name).toLowerCase().replace(/\s/g, "");
      if (name === "cashapp" || name === "zelle") return "Always use an accurate note describing your purchase.";
      if (name === "paypal") return "Use your PayPal balance only and select Friends and Family for purchases.";
      return method.note || "";
    }
    async function handlePrivatePayment(interaction) {
      const match = interaction.customId.match(/^chuppys_privatepay:(chuppy|dman|vynx):(any|\d{17,20}):([a-f0-9]{24})$/);
      if (!match || !interaction.inGuild() || interaction.guildId !== GUILD_ID || interaction.message?.author?.id !== client.user.id) return interaction.reply(ephemeral("Payment details unavailable."));
      const [,seller,customer,key] = match;
      if (customer !== "any" && customer !== interaction.user.id) return interaction.reply(ephemeral("Only the selected customer can reveal this bill's payment details."));
      const method = sellerPaymentMethods(seller).find(m => requestPaymentKey(m) === key);
      if (!method) return interaction.reply(ephemeral("Payment method unavailable. Ask the seller."));
      const embed = whiteEmbed(`${seller}'s ${method.name}`, `**Payment details**\n\`${String(method.details || "Ask staff").replace(/`/g, "").slice(0,1000)}\`\n\n${paymentRevealNote(method) ? paymentRevealNote(method) + "\n" : ""}Confirm the recipient before sending. Share your receipt with the seller.`).setThumbnail(bunny.url("bill")).setFooter(null);
      const components = validPaymentUrl(method.url) ? [new ActionRowBuilder().addComponents(new ButtonBuilder().setLabel("Open " + method.name.slice(0,70)).setStyle(ButtonStyle.Link).setURL(method.url))] : [];
      return interaction.reply({embeds:[embed],components,flags:EPHEMERAL,allowedMentions:NONE});
    }
    async function sendSellerPaymentMenu(channel, seller, nonce) {
      const methods = sellerPaymentMethods(seller);
      const embed = whiteEmbed(`${seller}'s payments`, "Please select a payment method below & show a screenshot after.").setThumbnail(CHUPPY_THUMBNAILS.seller).setFooter(null);
      return channel.send({embeds:[embed],components:privatePaymentRows(seller,methods),allowedMentions:NONE,...(nonce ? {nonce,enforceNonce:true}: {})});
    }
    async function sendSelectedBillPayment(channel, bill) {
      const method = paymentMethods().find(m => m.name === bill.payment);
      if (!method) throw Error("Selected payment method unavailable; reissue the bill.");
      const total = new Intl.NumberFormat("en-US", {style:"currency",currency:"USD"}).format(bill.total);
      const embed = whiteEmbed(`Chuppy's ${method.name} payment`, `**Total: ${total}**\n\n*Please follow seller instructions.*`).setThumbnail(bunny.url("bill")).setFooter(null);
      return channel.send({embeds:[embed],components:privatePaymentRows("chuppy",[method],bill.customerId,true),allowedMentions:NONE,nonce:"p"+bill.id,enforceNonce:true});
    }
    async function sendPaymentEmbed(channel, nonce) {
      return sendSellerPaymentMenu(channel,"chuppy",nonce);
    }
    async function sendDmanPaymentEmbed(channel) { return sendSellerPaymentMenu(channel,"dman"); }
    async function sendVynxPaymentEmbed(channel) { return sendSellerPaymentMenu(channel,"vynx"); }

    // ============================================================
    // SERVICE UPDATER
    // ============================================================

    async function updateServiceMessage(
      channel,
      embed,
      serviceName
    ) {
      if (!channel?.messages) {
        throw new Error(
          `${serviceName} channel unavailable.`
        );
      }

      return upsertBotMessage(
        channel,

        message =>
          message.embeds.some(existing => {
            const description = (existing.description || "").toLowerCase();
            const title = (existing.title || "").toLowerCase();
            const name = serviceName.toLowerCase();
            if (name === "decor") return title === "decors" || /# decor|jays digital shop\s*[• ]*\s*decors/.test(description);
            if (name === "nitro") return title === "nitro" || description.includes("nitro");
            return title === "boost" || description.includes("1 month boost") || description.includes("3 month boost");
          }),

        {
          content: "",
          embeds: [embed],
          components: [],
          allowedMentions: NONE
        },

        10
      );
    }

    // ============================================================
    // DECOR
    // ============================================================

    async function sendDecorServices(channel) {
      const embed = new EmbedBuilder()
        .setTitle("decors")
        .setFooter({ text: "CHUPPYS_SHOP_PANEL" } )
        .setDescription("original price / our price\n\n$4.99 — **$1.90**\n$5.99 — **$2.50**\n$6.99 — **$3.00**\n$8.99 — **$4.00**\n$9.99 — **$5.00**\n$10.99 — **$6.00**\n$11.99 — **$6.25**\n$12.99 — **$6.50**\n$15.99 — **$8.00**\n$17.99 — **$9.00**\n$21.99 — **$11.00**\n$22.99 — **$11.50**\n\n-# All legally purchased and sent the same day!");

      return updateServiceMessage(channel, embed, "DECOR");
    }

    // ============================================================
    // NITRO
    // ============================================================

    async function sendNitroServices(channel) {
      const embed = new EmbedBuilder()
        .setTitle("nitro")
        .setFooter({ text: "CHUPPYS_SHOP_PANEL" } )
        .setDescription("1 month + no war — **$6.00**\n\n1 month + war — **$8.00**");

      return updateServiceMessage(channel, embed, "Nitro");
    }

    // ============================================================
    // BOOSTIES
    // ============================================================

    async function sendBoostiesServices(channel) {
      const one = [
        [2, "$0.60"],
        [4, "$1.20"],
        [6, "$1.80"],
        [8, "$2.40"],
        [10, "$3.00"],
        [12, "$3.60"],
        [14, "$4.20"],
        [16, "$4.80"],
        [18, "$5.40"],
        [20, "$6.00"],
        [30, "$9.00"]
      ];

      const three = [
        [2, "$1.00"],
        [4, "$2.00"],
        [6, "$3.00"],
        [8, "$4.00"],
        [10, "$5.00"],
        [12, "$6.00"],
        [14, "$7.00"],
        [16, "$8.00"],
        [18, "$9.00"],
        [20, "$10.00"],
        [30, "$15.00"]
      ];

      const lines = list => list.map(([count, price]) => `${count} — ${price}`).join("\n");
      const embed = new EmbedBuilder()
        .setTitle("boost")
        .setFooter({ text: "CHUPPYS_SHOP_PANEL" } )
        .addFields(
          { name: "1 month", value: lines(one), inline: true },
          { name: "3 months", value: lines(three), inline: true }
        );

      return updateServiceMessage(channel, embed, "Boosties");
    }

    // ============================================================
    // JAYS DIGITAL SHOP
    // ============================================================

    async function sendDigitalShop(channel) {
      const sections = [
        ["max lifetime", ["max lifetime — $0.58", "max full access lifetime — $3.78"]],
        ["crunchyroll lifetime", ["mega fan member, full access — $7.40", "mega fan private slot — $1.64"]],
        ["dazn lifetime", ["random — $1.07", "fútbol es — $1.40", "motor es — $1.81", "total es — $5.12", "premium es — $3.70"]],
        ["disney + lifetime", ["only disney + — $0.15", "disney + & hulu — $0.25", "disney + & hulu & espn + — $1.07", "disney + premium — $7.66"]],
        ["youtube premium", ["youtube premium full access lifetime — $4.69", "youtube family owner — $7.40"]],
        ["capcut lifetime", ["capcut lifetime — $1.57", "capcut full access lifetime — $4.60"]],
        ["gemini plus link", ["gemini plus — 12 months — $11.49"]],
        ["spotify premium", ["spotify autopay, full access — $4.11", "spotify key, lifetime warranty — $9.85"]],
        ["additional services", ["apple tv — $4.11", "ufc lifetime — $1.40", "movistar+ es lifetime — $2.47", "uber eats discounts — $5.75", "steam lifetime — $0.09", "expressvpn lifetime — $0.15", "amc+ lifetime — $0.15", "atresplayer lifetime — $0.15", "fivem ready account full access — $0.42", "cyberghost vpn lifetime — $1.07", "canva pro — 3 years — $4.92", "lovable lite full access — 12 months — $13.14"]]
      ];

      const description = sections.map(([heading, items]) =>
        `**${heading}**\n${items.join("\n")}`
      ).join("\n\n");
      const embed = new EmbedBuilder()
        .setTitle("services")
        .setFooter({ text: "CHUPPYS_SHOP_PANEL" } )
        .setDescription(description);

      return upsertBotMessage(
        channel,
        message => message.embeds.some(
          existing => ["jays digital shop", "services"].includes((existing.title || "").toLowerCase())
        ),
        {
          content: "",
          embeds: [embed],
          components: [],
          allowedMentions: NONE
        },
        10
      );
    }

    async function openDigitalServiceTicket(interaction) {
      const guild = interaction.guild;
      if (!guild || !interaction.member) {
        return interaction.reply({ content: "Please open this from inside the server.", flags: EPHEMERAL });
      }
      await interaction.deferReply({ flags: EPHEMERAL });
      const categoryName = "chuppy services";
      await guild.channels.fetch();
      let category = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildCategory && channel.name.toLowerCase() === categoryName
      );
      if (!category) {
        category = await guild.channels.create({ name: categoryName, type: ChannelType.GuildCategory });
      }
      const existing = guild.channels.cache.find(channel =>
        channel.type === ChannelType.GuildText && channel.parentId === category.id &&
        channel.topic === `jays digital shop service ticket | ${interaction.user.id}`
      );
      if (existing) {
        return interaction.editReply({ content: `You already have an open service ticket: <#${existing.id}>` });
      }
      const safeName = interaction.user.username.toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").slice(0, 18) || "customer";
      const channel = await guild.channels.create({
        name: `service-${safeName}`.slice(0, 90),
        type: ChannelType.GuildText,
        parent: category.id,
        topic: `jays digital shop service ticket | ${interaction.user.id}`,
        permissionOverwrites: [
          { id: guild.roles.everyone.id, deny: [PermissionFlagsBits.ViewChannel] },
          { id: interaction.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.AttachFiles] },
          { id: client.user.id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory, PermissionFlagsBits.ManageChannels] },
          ...[...new Set([...VERIFICATION_STAFF_ROLE_IDS, SELLER_ROLE_ID])].filter(Boolean).map(id => ({ id, allow: [PermissionFlagsBits.ViewChannel, PermissionFlagsBits.SendMessages, PermissionFlagsBits.ReadMessageHistory] }))
        ]
      });
      const ticketEmbed = new EmbedBuilder()
        .setColor(WHITE)
        .setTitle("jays digital shop • service ticket")
        .setDescription(`Welcome <@${interaction.user.id}>!\n\nTell Jay which service you want to purchase and include any required details. Staff will assist you here.\n\n**Accepted payment methods**\nApple Pay • Venmo • Cash App • Chime • PayPal • Zelle`);
      await channel.send({ content: `<@${interaction.user.id}>`, embeds: [ticketEmbed], allowedMentions: { parse: [], users: [interaction.user.id] } });
      return interaction.editReply({ content: `Your service ticket is ready: <#${channel.id}>` });
    }

    // ============================================================
    // SELLERS EMBED
    // ============================================================

    const REMOVED_SELLER_ID = "1535956608335487046";
    const DEFAULT_SELLER_ROWS = [
        ["1490962480963260466", "seller", "no limit"],
        ["1530733554869473320", "seller", "no limit"],
        ["1079241163455873074", "seller", "no limit"],
        ["1398772218359451668", "seller", "no limit"],
        ["1473335012769267807", "seller", "$350"],
        ["607007033891225601", "seller", "$350"],
        ["780184708059234335", "seller", "$350"],
        ["1484688432470036628", "seller", "$200"],
        ["1318095981031719015", "seller", "$150"],
        ["1457452077918847199", "seller", "$75"],
        ["979242820093227089", "seller", "$20"]
    ];

    const SELLER_COMMAND = new SlashCommandBuilder()
      .setName("seller")
      .setDescription("Add a seller or update their limit on the seller list")
      .addUserOption(o => o.setName("user").setDescription("Seller to list").setRequired(true))
      .addStringOption(o => o.setName("limit").setDescription("Selling limit, for example $350 or no limit").setRequired(true).setMaxLength(40));
    const sellerRosterLocks = new Set();
    const sellerOnboardingLocks = new Set();
    // A failed announcement can be retried without granting the role again.
    const sellerAnnouncementPending = new Set();
    function canManageSellers(member) {
      return Boolean(member?.guild && (member.id === member.guild.ownerId ||
        [OWNER_ROLE_ID, ADMIN_ROLE_ID].some(id => member.roles.cache.has(id))));
    }
    function sellerRosterFile(guildId) {
      return path.join(process.env.SELLER_DATA_DIR || process.env.DATA_DIR || process.env.BLACKLIST_DATA_DIR || __dirname,
        "seller-roster-" + guildId + ".json");
    }
    function normalizeSellerLimit(value) {
      const v = String(value || "").trim();
      if (/^no limit$/i.test(v)) return "no limit";
      if (!/^\$?\d{1,12}(?:\.\d{1,2})?$/.test(v) || Number(v.replace("$", "")) <= 0) {
        throw Error("Enter a positive dollar limit, such as $350, or no limit.");
      }
      return "$" + v.replace(/^\$/, "");
    }
    function validateSellerRows(rows) {
      if (!Array.isArray(rows) || rows.some(row => !Array.isArray(row) || row.length !== 3 ||
        !/^\d{17,20}$/.test(row[0]) || row[1] !== "seller" || typeof row[2] !== "string") ||
        new Set(rows.map(row => row[0])).size !== rows.length) throw Error("Invalid seller roster data; restore the saved roster.");
      for (const row of rows) normalizeSellerLimit(row[2]);
      return rows;
    }
    function loadSellerRows(guildId) {
      const file = sellerRosterFile(guildId);
      const rows = fs.existsSync(file) ? validateSellerRows(JSON.parse(fs.readFileSync(file, "utf8"))) : DEFAULT_SELLER_ROWS.map(row => [...row]);
      const filtered = rows.filter(row => row[0] !== REMOVED_SELLER_ID);
      if (filtered.length !== rows.length) saveSellerRows(guildId, filtered);
      return filtered;
    }
    function saveSellerRows(guildId, rows) {
      validateSellerRows(rows);
      const file = sellerRosterFile(guildId), temp = file + ".tmp";
      fs.mkdirSync(path.dirname(file), { recursive: true });
      const fd = fs.openSync(temp, "w");
      try { fs.writeFileSync(fd, JSON.stringify(rows, null, 2)); fs.fsyncSync(fd); }
      finally { fs.closeSync(fd); }
      fs.renameSync(temp, file);
    }
    async function handleSellerListCommand(interaction) {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID || !canManageSellers(interaction.member)) {
        return interaction.reply(ephemeral("Only the owner and admins can manage the seller list."));
      }
      const guild = interaction.guild, key = guild.id;
      if (sellerRosterLocks.has(key)) return interaction.reply(ephemeral("A seller update is already processing."));
      sellerRosterLocks.add(key);
      try {
        await interaction.deferReply({ flags: EPHEMERAL });
        const actor = await guild.members.fetch({user:interaction.user.id,force:true});
        if (!canManageSellers(actor)) return interaction.editReply("You no longer have permission.");
        const user = interaction.options.getUser("user", true);
        if (user.id === REMOVED_SELLER_ID) return interaction.editReply("This seller has been removed.");
        const target = await guild.members.fetch({user:user.id,force:true}).catch(() => null);
        if (!target || user.bot || await isBlacklisted(target)) return interaction.editReply("Choose a current member who is not softbanned or a bot.");
        const limit = normalizeSellerLimit(interaction.options.getString("limit", true));
        const rows = loadSellerRows(guild.id);
        const existing = rows.find(row => row[0] === user.id);
        if (existing) existing[2] = limit;
        else rows.push([user.id, "seller", limit]);
        const embed = makeSellersEmbed(rows);
        if (embed.data.description.length > 4096) throw Error("The seller list is full. No change was saved.");
        saveSellerRows(guild.id, rows);
        try {
          await sendEmbedToChannel(guild, SELLERS_CHANNEL_ID, embed, "Sellers");
        } catch (error) {
          console.error("[SELLER LIST PANEL]", error);
          return interaction.editReply("Seller saved, but the panel could not be updated. Check channel permissions and run ,sellers to retry.");
        }
        return interaction.editReply({content:`${existing ? "Updated" : "Added"} <@${user.id}> on the seller list with limit **${limit}**.\n<#${SELLERS_CHANNEL_ID}>`,allowedMentions:NONE});
      } catch (error) {
        console.error("[SELLER LIST]",error);
        const response = {content:safeText(error.message || "Seller update failed."),allowedMentions:NONE};
        if (interaction.deferred) return interaction.editReply(response);
        return interaction.reply({...response,flags:EPHEMERAL});
      } finally { sellerRosterLocks.delete(key); }
    }
    function makeSellerWelcomePayload(target, preview = false) {
      const embed = new EmbedBuilder().setColor(WHITE).setTitle("New Chuppy Seller")
        .setDescription(`Thank you <@${target.id}> for choosing to sell at **${BRAND}**!`)
        .setThumbnail(bunny.url("seller")).setTimestamp();
      return announcementFooterPayload({content:preview ? "Seller announcement preview — no roles changed or pings sent." : `<@${target.id}>`,embeds:[embed],allowedMentions:preview ? {parse:[],repliedUser:false} : {parse:[],users:[target.id],repliedUser:false}});
    }
    async function handleSellerRoleCommand(message, targetId, preview = false) {
      const reply = content => message.reply({content,allowedMentions:NONE});
      const guild = message.guild;
      if (guild.id !== GUILD_ID || !canManageSellers(message.member)) return reply("Only the owner and admins can assign the seller role or preview announcements.");
      if (targetId === REMOVED_SELLER_ID) return reply("This seller has been removed.");
      const key = guild.id + ":" + targetId;
      if (sellerOnboardingLocks.has(key)) return reply("This seller is already being processed.");
      sellerOnboardingLocks.add(key);
      try {
        const actor = await guild.members.fetch({user:message.author.id,force:true});
        if (!canManageSellers(actor)) return reply("You no longer have permission to manage sellers.");
        const target = await guild.members.fetch({user:targetId,force:true}).catch(() => null);
        if (!target || target.user.bot) return reply("Choose a current server member, not a bot.");
        if (await isBlacklisted(target)) return reply("That member is softbanned. Unsoftban them first.");
        // Preview is safe for owners, admins, existing sellers and the caller.
        if (preview) return await message.channel.send(makeSellerWelcomePayload(target, true));
        const role = await guild.roles.fetch(SELLER_ROLE_ID).catch(() => null);
        if (!role || role.managed || role.id === guild.id) return reply("The configured seller role is missing or cannot be assigned.");
        const alreadySeller = target.roles.cache.has(role.id);
        if (alreadySeller && !sellerAnnouncementPending.has(key)) return reply("That member already has the seller role. To test the welcome embed, use `,r @user seller test`.");
        const bot = await guild.members.fetchMe();
        // Granting a role is not softban moderation. Check the role itself and
        // keep Discord's member hierarchy guard for real role changes only.
        if (!alreadySeller) {
          if (!bot.permissions.has(PermissionFlagsBits.ManageRoles)) return reply("I need the Manage Roles permission.");
          if (!role.editable) return reply("Move my highest bot role above the seller role in Server Settings > Roles.");
          if (!target.manageable) return reply("Discord's role hierarchy prevents me from managing that member. Test with `,r @user seller test` or use a regular member below my bot role.");
          if (actor.id !== guild.ownerId && actor.roles.highest.comparePositionTo(role) <= 0) return reply("Your highest role must be above the seller role.");
        }
        const channel = await guild.channels.fetch(SELLER_ANNOUNCEMENT_CHANNEL_ID).catch(() => null);
        if (!channel || channel.guildId !== guild.id || ![ChannelType.GuildText,ChannelType.GuildAnnouncement].includes(channel.type) ||
           !channel.permissionsFor(bot)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.EmbedLinks])) {
          return reply("I cannot post in the seller announcement channel. Check my channel permissions before assigning the role.");
        }
        if (!alreadySeller) {
          try { await target.roles.add(role, `Seller role assigned by ${actor.user.tag}`); }
          catch (error) { console.error("[SELLER ROLE]", error); return reply("Discord rejected the role assignment. Check Manage Roles and role hierarchy."); }
          sellerAnnouncementPending.add(key);
        }
        try {
          await channel.send(makeSellerWelcomePayload(target));
          sellerAnnouncementPending.delete(key);
        } catch (error) {
          console.error("[SELLER ANNOUNCEMENT]", error);
          return reply("Seller role assigned, but the announcement failed. Fix channel permissions and retry this command before restarting the bot.");
        }
        return reply(`Seller role assigned and announcement sent to <#${channel.id}>. Use /seller to add their limit to the seller list.`);
      } finally { sellerOnboardingLocks.delete(key); }
    }

    function makeSellersEmbed(sellers = loadSellerRows(GUILD_ID)) {
      const lines = [
        "# .gg/chuppys sellers",
        ""
      ];

      for (const [id, role, limit] of sellers) {
        lines.push(
          `**<@${id}>**`,
          `Role: ${role}`,
          `Limit: ${limit}`,
          `ID: ${id}`,
          ""
        );
      }

      lines.push(
        "-# my sellers are prohibited from dm’ing you, " +
        "if for whatever reason they do please open a support ticket."
      );

      return new EmbedBuilder()
        .setColor(WHITE)
        .setThumbnail(bunny.url("seller"))
        .setDescription(lines.join("\n"));
    }

    // ============================================================
    // STAFF EMBED
    // ============================================================

    function makeStaffEmbed() {
      const staff = [
        ["1530733554869473320", "owner | seller | staff", "no limit"],
        ["1490962480963260466", "owner | seller | staff", "no limit"],
        ["1381473377696350238", "senior admin | staff"],
        ["727673410737668107", "senior admin | staff"],
        ["1079241163455873074", "admin | staff"],
        ["1398772218359451668", "admin | staff"],
        ["941559349808091167", "senior mod | staff"],
        ["1225580455600853136", "senior mod | staff"],
        ["1494112860341670020", "mod | staff"]
      ];

      const lines = [
        "# .gg/chuppys staff",
        ""
      ];

      for (const [id, role, limit] of staff) {
        lines.push(
          `**<@${id}>**`,
          `Role: ${role}`
        );

        if (limit) {
          lines.push(
            `Limit: ${limit}`
          );
        }

        lines.push(
          `ID: ${id}`,
          ""
        );
      }

      return new EmbedBuilder()
        .setColor(WHITE)
        .setDescription(lines.join("\n"));
    }

    // ============================================================
    // MOD RESPONSIBILITIES
    // ============================================================

    function makeModEmbed() {
      return whiteEmbed(
        ".gg/chuppys moderator responsibilities",

        "**Server Moderation**\n" +
        "• Keep the server organized, safe and welcoming.\n" +
        "• Monitor chats and apply rules fairly.\n" +
        "• Prevent spam, harassment, scams and inappropriate behavior.\n\n" +

        "**Ticket Assistance**\n" +
        "• Respond promptly to member tickets.\n" +
        "• Escalate difficult situations to an owner.\n\n" +

        "**Member Assistance**\n" +
        "• Explain server systems and assist with verification.\n" +
        "• Treat members with respect.\n\n" +

        "**Seller & Transaction Safety**\n" +
        "• Help explain the vouch process.\n" +
        "• Take scam reports seriously.\n\n" +

        "**Staff Expectations**\n" +
        "• Remain active and professional.\n" +
        "• Do not abuse permissions or share private staff discussions.\n" +
        "• Avoid arguments and be fair.\n\n" +

        "**Important Rules**\n" +
        "• Never use staff status for personal benefit.\n" +
        "• Do not threaten members with permissions.\n" +
        "• Contact an owner when unsure.\n\n" +

        "-# Thank you for keeping .gg/chuppys safe."
      );
    }

    // ============================================================
    // DUPLICATE-SAFE EMBED SENDER
    // ============================================================

    async function sendEmbedToChannel(
      guild,
      id,
      embed,
      label
    ) {
      const channel =
        await guild.channels.fetch(id);

      if (!channel?.send || !channel?.messages) {
        throw new Error(
          `${label} channel unavailable.`
        );
      }

      const data =
        embed.toJSON();

      const firstLine =
        String(data.description || "")
          .split("\n")[0]
          .trim();

      const result =
        await upsertBotMessage(
          channel,

          message =>
            message.embeds.some(existing => {
              if (data.title) {
                return existing.title === data.title;
              }

              return (
                firstLine.length > 0 &&
                String(existing.description || "")
                  .split("\n")[0]
                  .trim() === firstLine
              );
            }),

          {
            content: "",
            embeds: [embed],
            components: [],
            allowedMentions: NONE
          },

          10
        );

      return result.message;
    }

    // ============================================================
    // ROBUX CASHOUT
    // ============================================================

    async function sendRobuxCashoutEmbed(channel) {
      if (!channel?.messages) {
        throw new Error(
          "Robux Cash Out channel unavailable."
        );
      }

      const embed =
        new EmbedBuilder()
          .setColor(WHITE)
          .setTitle("Cashing Out Robux")
          .setThumbnail(bunny.url("stock"))
          .setDescription(
            "RATES\n\n" +

            "**Below 10k**\n3/k\n\n" +

            "**Above 10k**\n3.5/k\n\n" +

            "-# make a cash out ticket now !! " +
            "make sure u ping me in tickets"
          )
          .setFooter({
            text: BRAND
          });

      return upsertBotMessage(
        channel,

        message =>
          message.embeds.some(
            existing =>
              (existing.title || "").startsWith(
                "Cashing Out Robux"
              ) ||
              (existing.title || "").startsWith(
                "Robux Cash out"
              )
          ),

        {
          content: "",
          embeds: [embed],
          allowedMentions: NONE
        },

        10
      );
    }

    // ============================================================
    // RANKED ROLES
    // ============================================================

    async function sendRankedRoles(guild) {
      const embed = whiteEmbed(
        ".gg/chuppys ranked roles",

        RANKED_ROLE_IDS.map(
          (id, index) =>
            `**${index + 1}.** <@&${id}>`
        ).join("\n\n")
      );

      return sendEmbedToChannel(
        guild,
        RANKED_ROLES_CHANNEL_ID,
        embed,
        "Ranked roles"
      );
    }

    // ============================================================
    // AFK
    // ============================================================

    async function handleAFK(message) {
      const key =
        `${message.guild.id}:${message.author.id}`;

      const match =
        message.content.trim().match(
          /^,afk(?:\s+([\s\S]*))?$/i
        );

      if (match) {
        const reason =
          (match[1] || "No reason provided.")
            .trim()
            .slice(0, 500) ||
          "No reason provided.";

        afkUsers.set(
          key,
          {
            reason,
            since: Date.now()
          }
        );

        await message.reply({
          embeds: [whiteEmbed("AFK", `${message.author}, you're now AFK!\n**Reason:** ${reason}`).setFooter(null)],

          allowedMentions: NONE
        });

        return true;
      }

      if (afkUsers.has(key)) {
        afkUsers.delete(key);

        await message.channel.send({
          embeds: [whiteEmbed("AFK Removed", `Welcome back, ${message.author}! Your AFK status has been removed.`).setFooter(null)],

          allowedMentions: NONE
        });
      }

      for (const [id, user] of message.mentions.users) {
        if (
          user.bot ||
          id === message.author.id
        ) {
          continue;
        }

        const info =
          afkUsers.get(
            `${message.guild.id}:${id}`
          );

        if (info) {
          await message.channel.send({
            embeds: [whiteEmbed("AFK Notice", `**${user.username} is currently AFK.**\n**Reason:** ${info.reason}`).setFooter(null)],

            allowedMentions: NONE
          });
        }
      }

      return false;
    }

    // ============================================================
    // READY
    // ============================================================

    client.once(
      Events.ClientReady,

      async readyClient => {
        console.log(
          `[READY] Logged in as ${readyClient.user.tag}`
        );

        console.log(
          `[READY] Process ID: ${process.pid}`
        );

        console.log(
          `[READY] Render instance: ${
            process.env.RENDER_INSTANCE_ID || "local"
          }`
        );

        readyClient.user.setActivity(
          BRAND,
          {
            type: ActivityType.Watching
          }
        );

        console.log(
          `[READY] TikTok module: ${
            tiktokModuleLoaded
              ? "Initialized"
              : "Unavailable"
          }`
        );

        const tasks = [
          registerQuestionCommand(),
          recountAllVouches(),
          sendOrUpdateVerificationMessage()
        ];

        const results =
          await Promise.allSettled(tasks);

        for (const result of results) {
          if (result.status === "rejected") {
            console.error(
              "[READY] Task failed:",
              result.reason
            );
          }
        }

        setInterval(() => {
          if (client.isReady()) {
            scheduleVouchCounterUpdate();
          }
        }, 5 * 60 * 1000);

        console.log(
          "[READY] Ticket module loaded."
        );

        console.log(
          "[READY] Vouch module loaded."
        );

        console.log(
          "[READY] Transactions module loaded."
        );

        console.log(
          "[READY] Fast ,verify command enabled."
        );

        console.log(
          `[READY] Rules channel: ${RULES_CHANNEL_ID}`
        );

        console.log(
          "[READY] Manual verification approval enabled."
        );

        console.log(
          "[READY] Verification creation handled by tickets.js."
        );

        console.log(
          "[READY] No automatic verification."
        );

        console.log(
          "[READY] Vouch tutorial commands enabled."
        );

        console.log(
          "[READY] Vouch reminders enabled."
        );

        console.log(
          "[READY] Vouch counters enabled."
        );

        console.log(
          "[READY] Scammer Ping self role enabled."
        );

        console.log(
          "[READY] Time zone roles enabled."
        );

        console.log(
          "[READY] Plain role dropdowns enabled."
        );

        console.log(
          "[READY] Beige panels and single decorative footers enabled."
        );

        console.log(
          "[READY] Booster perks command enabled."
        );

        console.log(
          "[READY] Duplicate message protection enabled."
        );

        console.log(
          "[READY] Duplicate interaction protection enabled."
        );

        console.log(
          "[READY] ,refreshroles command enabled."
        );

        console.log(
          `[READY] Automatic vouch routing: ${AUTO_ROUTE_VOUCHES}`
        );
      }
    );

    // ============================================================
    // PURCHASE BILL EMBEDS AND CUSTOMER CONFIRMATION
    // ============================================================

    function makeBillButtons(customerId, disabled = false) {
      return new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setCustomId(`${BILL_BUTTON_PREFIX}yes:${customerId}`)
          .setLabel("Yes")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled),
        new ButtonBuilder()
          .setCustomId(`${BILL_BUTTON_PREFIX}no:${customerId}`)
          .setLabel("No")
          .setStyle(ButtonStyle.Secondary)
          .setDisabled(disabled)
      );
    }

    // Request payment buttons reveal only the selected method in a private response.
    // Encode the customer and stable method key in each button so they survive restarts.
    const REQUEST_PAYMENT_PREFIX = "chuppys_requestpay:";

    function requestPaymentKey(method) {
      return createHash("sha256").update(String(method.name)).digest("hex").slice(0, 24);
    }

    function makeRequestPaymentButtons(customerId) {
      const methods = paymentMethods();
      const rows = [];
      for (let offset = 0; offset < methods.length; offset += 3) {
        rows.push(new ActionRowBuilder().addComponents(
          methods.slice(offset, offset + 3).map(method => new ButtonBuilder()
            .setCustomId(`${REQUEST_PAYMENT_PREFIX}${customerId}:${requestPaymentKey(method)}`)
            .setLabel(method.name.slice(0, 80))
            .setStyle(ButtonStyle.Secondary))
        ));
      }
      return rows;
    }

    async function handleRequestPaymentButton(interaction) {
      const match = interaction.customId.match(/^chuppys_requestpay:(\d{17,20}):([a-f0-9]{24})$/);
      if (!match || !interaction.inGuild() || interaction.guildId !== GUILD_ID ||
          interaction.message?.author?.id !== client.user.id) {
        return interaction.reply(ephemeral("This payment request is unavailable."));
      }
      const [, customerId, methodKey] = match;
      if (interaction.user.id !== customerId) {
        return interaction.reply(ephemeral("Only the customer this request was sent to can view the payment details."));
      }
      const method = paymentMethods().find(item => requestPaymentKey(item) === methodKey);
      if (!method) return interaction.reply(ephemeral("This payment method is no longer available. Please ask staff for a new request."));
      const details = String(method.details || "Ask staff").replace(/[`\r\n]/g, " ").slice(0, 1000);
      const embed = whiteEmbed(method.name.slice(0, 256),
        "**Payment details**\n" + `\`${details}\`\n\n` +
        (paymentRevealNote(method) ? paymentRevealNote(method) + "\n\n" : "") +
        "Send the amount shown in your payment request. Please confirm the recipient before sending and share a screenshot of your receipt in your ticket for staff to verify."
      ).setThumbnail(bunny.url("bill")).setFooter(null);
      const components = validPaymentUrl(method.url) ? [new ActionRowBuilder().addComponents(
        new ButtonBuilder().setLabel("Open " + method.name.slice(0, 75)).setStyle(ButtonStyle.Link).setURL(method.url)
      )] : [];
      return interaction.reply({embeds: [embed], components, flags: EPHEMERAL, allowedMentions: NONE});
    }

    // A custom payment request is informational only: no inventory, checkout,
    // spending history or payment verification is modified by this command.
    async function handleChuppyRequest(interaction) {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID) {
        return interaction.reply(ephemeral("This command only works in Chuppys."));
      }
      if (!isVerificationStaff(interaction.member) &&
          !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply(ephemeral("Only authorized staff can request payments."));
      }

      const customer = interaction.options.getUser("customer", true);
      const amount = interaction.options.getNumber("amount", true);
      const reason = (interaction.options.getString("reason") || "").trim();
      if (customer.bot || customer.id === interaction.user.id) {
        return interaction.reply(ephemeral("Select a real customer other than yourself."));
      }
      if (!Number.isFinite(amount) || amount < 0.01 || amount > 1000000 ||
          Math.abs(amount * 100 - Math.round(amount * 100)) > 0.000001) {
        return interaction.reply(ephemeral("Enter a positive USD amount with no more than two decimal places."));
      }

      await interaction.deferReply({ flags: EPHEMERAL });
      const member = await interaction.guild.members.fetch(customer.id).catch(() => null);
      const channel = interaction.channel;
      if (!member || !channel?.send || !channel.permissionsFor?.(member)?.has(PermissionFlagsBits.ViewChannel)) {
        return interaction.editReply("The selected customer must be able to see this channel.");
      }

      const price = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount);
      const embed = whiteEmbed(
        "chuppy request",
        `Payment requested from <@${customer.id}>.\n\n` +
        `**Amount due:** ${price} USD\n` +
        (reason ? `**For:** ${safeText(reason, 1000)}\n` : "") +
        "\nSelect a payment method below to privately view its payment details. " +
        "Please send a screenshot of your receipt after paying so staff can verify it."
      ).setThumbnail(bunny.url("bill")).setFooter(null);

      // Use a hosted footer if configured; no standalone attachment above the embed.
      if (/^https:\/\//i.test(PANEL_FOOTER_URL)) embed.setImage(PANEL_FOOTER_URL);
      const sent = await channel.send({
        content: `<@${customer.id}>`,
        embeds: [embed],
        components: makeRequestPaymentButtons(customer.id),
        allowedMentions: { parse: [], users: [customer.id], repliedUser: false }
      });
      return interaction.editReply(`Payment request sent: ${sent.url}`);
    }

    async function handleChuppyBill(interaction) {
      if (!interaction.inGuild() || interaction.guildId !== GUILD_ID) {
        return interaction.reply(ephemeral("This command only works in Chuppys."));
      }

      if (!isVerificationStaff(interaction.member) &&
          !interaction.memberPermissions?.has(PermissionFlagsBits.ManageGuild)) {
        return interaction.reply(ephemeral("Only authorized staff can create bills."));
      }

      const inventory = interaction.options.getString("inventory", true);
      const transaction = interaction.options.getString("transaction") || (inventory.startsWith("cashout") ? "cashout" : "purchase");
      if ((transaction === "cashout") !== inventory.startsWith("cashout")) return interaction.reply(ephemeral("Transaction and inventory category must match."));
      const customer = interaction.options.getUser("customer", true);
      const total = interaction.options.getNumber("total", true);
      const items = interaction.options.getString("items", true).trim();
      const payment = interaction.options.getString("payment", true);
      const roblox = interaction.options.getString("roblox", true).trim();

      if (customer.bot || customer.id === interaction.user.id) {
        return interaction.reply(ephemeral("Select a real customer other than yourself."));
      }

      if (!items || !/^[A-Za-z0-9_]{1,20}$/.test(roblox)) {
        return interaction.reply(ephemeral("Enter the items and a valid Roblox username."));
      }

      if (!Number.isFinite(total) || total < 0.01 || total > 1000000 ||
          Math.abs(total * 100 - Math.round(total * 100)) > 0.000001) {
        return interaction.reply(ephemeral("Enter a positive USD total with no more than two decimal places."));
      }

      await interaction.deferReply({ flags: EPHEMERAL });

      const member = await interaction.guild.members.fetch(customer.id).catch(() => null);
      if (!member || !interaction.channel?.permissionsFor(member)?.has(PermissionFlagsBits.ViewChannel)) {
        return interaction.editReply("The selected customer must be able to see this channel.");
      }

      const price = new Intl.NumberFormat("en-US", {
        style: "currency", currency: "USD"
      }).format(total);

      const embed = whiteEmbed(
        "chuppy bill",
        "Please review your transaction information below.\n\n" +
        "**Is all this information correct?**\nIf so, press **Yes**. Otherwise, press **No**."
      )
        .addFields(
          { name: "Customer", value: `<@${customer.id}>` },
          { name: "Roblox Username", value: `\`${roblox}\`` },
          { name: "Transaction", value: transaction === "cashout" ? "Cash-out" : "Purchase" },
          { name: "Items", value: safeText(items, 1000) },
          { name: "Total", value: price, inline: true },
          { name: "Payment Method", value: payment, inline: true },
          { name: "Status", value: "Awaiting customer confirmation" }
        )
        .setTimestamp();

      const billMessage = await interaction.channel.send({
        content: `<@${customer.id}>`,
        embeds: [embed],
        components: [makeBillButtons(customer.id)],
        allowedMentions: { parse: [], users: [customer.id], repliedUser: false }
      });

      await billFlow.register(billMessage, { sellerId: interaction.user.id, customerId: customer.id, total, items, transaction, payment, roblox, inventory });
      return interaction.editReply("Your bill was sent to the customer.");
    }

    async function handleBillResponse(interaction) {
      const match = interaction.customId.match(/^chuppys_bill:(yes|no):(\d{17,20})$/);

      if (!match || !interaction.inGuild() || interaction.guildId !== GUILD_ID ||
          interaction.message.author.id !== client.user.id) {
        return interaction.reply(ephemeral("Invalid bill."));
      }

      const [, answer, customerId] = match;

      if (interaction.user.id !== customerId) {
        return interaction.reply(ephemeral("Only the selected customer can answer this bill."));
      }

      const key = interaction.message.id;
      if (!lock(billResponseLocks, key)) {
        return interaction.reply(ephemeral("This bill is already being processed."));
      }

      try {
        await interaction.deferUpdate();

        // Fetch the current message so completed bills remain locked after a restart.
        const message = await interaction.channel.messages.fetch({
          message: key, force: true, cache: false
        });
        const original = message.embeds[0];
        const pending = original?.fields?.some(field =>
          field.name === "Status" && field.value === "Awaiting customer confirmation"
        );
        const activeButton = message.components.some(row => row.components.some(component =>
          component.customId === interaction.customId && !component.disabled
        ));

        if (!pending || !activeButton) {
          return interaction.followUp(ephemeral("This bill has already been answered."));
        }

        const confirmed = answer === "yes";
        const embed = restyleLegacyEmbed(original)
          .setFields(original.fields.map(field => field.name === "Status" ? {
            name: "Status",
            value: confirmed ? `Confirmed by <@${customerId}>` : `Correction requested by <@${customerId}>`
          } : field))
          .setDescription(confirmed
            ? "**All transaction information has been confirmed.**\nPlease send proof of payment. The seller will be asked to verify it in 60 seconds."
            : "**The customer says some information is incorrect.**\nPlease let staff know what needs to be changed. A new bill must be issued.");

        if (confirmed) await billFlow.accept(message);
        await message.edit({
          embeds: [embed],
          components: [makeBillButtons(customerId, true)],
          allowedMentions: NONE
        });

      } catch (error) {
        console.error("[BILL RESPONSE]", error);
        if (interaction.deferred || interaction.replied) {
          await interaction.followUp(ephemeral("Could not update the bill. Please contact staff or try again.")).catch(console.error);
        } else {
          await interaction.reply(ephemeral("Could not update the bill. Please try again.")).catch(console.error);
        }
      } finally {
        billResponseLocks.delete(key);
      }
    }

    // ============================================================
    // INTERACTION HANDLER
    // ============================================================

    client.on(
      Events.InteractionCreate,

      async interaction => {
        if(interaction.customId && /^chuppys_assist_(rate|open|submit):/.test(interaction.customId))return;
        if(interaction.isChatInputCommand() && (stickyCommands.some(c=>c.name===interaction.commandName)||["vouch","refreshvouches","assistvouch","completevouch"].includes(interaction.commandName)))return;

        // Jay's Digital Shop service-ticket button.
        if (interaction.isButton() && interaction.customId === "jays_digital_service_ticket") {
          try {
            return await ticketModule.openJay(interaction);
          } catch (error) {
            console.error("[DIGITAL SERVICE TICKET]", error);
            const payload = { content: "I couldn't create your service ticket. Please contact staff.", flags: EPHEMERAL };
            if (interaction.deferred || interaction.replied) return interaction.followUp(payload).catch(() => {});
            return interaction.reply(payload).catch(() => {});
          }
        }

        // Ticket module interactions.
        if (interaction.customId && /^chuppys_ticket_(route|kind|routedform):/.test(interaction.customId)) return;

        if (
          interaction.isButton() &&
          (
            interaction.customId.startsWith(
              "chuppys_ticket_"
            ) ||
            interaction.customId.startsWith(
              "chuppys_ticket:"
            ) ||
            interaction.customId ===
              VERIFY_TICKET_BUTTON_ID ||
            interaction.customId ===
              UNBLACKLIST_BUTTON_ID
          )
        ) {
          return;
        }

        if (
          interaction.isChatInputCommand() &&
          [
            "ticketpanel",
            "claim","unclaim","forceclaim","close","reopen","delete","savelog","recoverlogs",
            "vouch"
          ].includes(interaction.commandName)
        ) {
          return;
        }

        if (
          interaction.isStringSelectMenu() &&
          [
            "chuppys_ticket_select",
            "chuppys_ticket_category",
            "chuppys_tickets",
            "ticket_select",
            "ticket_category",
            "ticket_open",
            "ticket_create"
          ].includes(interaction.customId)
        ) {
          return;
        }

        if (
          interaction.isModalSubmit() &&
          (
            interaction.customId.startsWith(
              "chuppys_ticket_form:"
            ) ||
            interaction.customId.startsWith(
              "chuppys_ticket_close_modal:"
            )
          )
        ) {
          return;
        }

        // Prevent repeated handling of the same interaction.

        if (!rememberEvent(
          processedInteractions,
          interaction.id
        )) {
          return;
        }

        try {

          if (interaction.isChatInputCommand() && interaction.commandName === "seller") {
            return await handleSellerListCommand(interaction);
          }
          if ((interaction.isChatInputCommand() && interaction.commandName === "giveaway") || (interaction.isButton() && interaction.customId.startsWith("chuppys_giveaway:"))) {
            return await giveawayRuntime.handle(interaction);
          }
          if (interaction.isChatInputCommand() && interaction.commandName === "timer") {
            return await timerRuntime.handle(interaction);
          }
          if (interaction.isChatInputCommand() && interaction.commandName === "calculator") {
            return await calculatorModule.handle(interaction);
          }

          // Purchase bill command and buttons.
          if (interaction.isChatInputCommand() && interaction.commandName === "bill") return await handleChuppyBill(interaction);
          if (interaction.isChatInputCommand() && interaction.commandName === "chuppy") {
            if (interaction.options.getSubcommand() === "bill") {
              return await handleChuppyBill(interaction);
            }
            if (interaction.options.getSubcommand() === "request") {
              return await handleChuppyRequest(interaction);
            }
          }

          if (interaction.isButton() && interaction.customId.startsWith(PRIVATE_PAY_PREFIX)) {
            return await handlePrivatePayment(interaction);
          }
          if (interaction.isButton() && interaction.customId.startsWith(REQUEST_PAYMENT_PREFIX)) {
            return await handleRequestPaymentButton(interaction);
          }

          if (interaction.isButton() && interaction.customId.startsWith("chuppys_checkout:")) {
            return await billFlow.respond(interaction);
          }
          if (interaction.isButton() && interaction.customId.startsWith(BILL_BUTTON_PREFIX)) {
            return await handleBillResponse(interaction);
          }

          if (interaction.isButton() && [VERIFY_BUTTON_ID, VERIFY_SECURE_TICKET_BUTTON_ID].includes(interaction.customId)) {
            return await handleSelfVerification(interaction);
          }

          // Self role selection.

          if (interaction.isStringSelectMenu()) {
            const type =
              Object.keys(ROLE_MENU_CONFIG).find(
                key =>
                  ROLE_MENU_CONFIG[key].customId ===
                  interaction.customId
              );

            if (type) {
              return await handleRoleSelection(
                interaction,
                type
              );
            }
          }

          // /help

          if (
            interaction.isChatInputCommand() &&
            interaction.commandName === "help"
          ) {
            if (!canUseHelp(interaction)) {
              return interaction.reply(ephemeral("Only Chuppys staff and higher can use /help."));
            }
            await interaction.deferReply({ flags: EPHEMERAL });
            const [guildCommands, globalCommands] = await Promise.all([
              interaction.guild.commands.fetch().catch(() => new Map()),
              client.application.commands.fetch().catch(() => new Map())
            ]);
            const pages = makeHelpEmbeds([...guildCommands.values(), ...globalCommands.values()]);
            // One embed per private message avoids Discord's combined 6000-character limit.
            await interaction.editReply(pages[0]);
            for (const page of pages.slice(1)) {
              await interaction.followUp({ ...page, flags: 32768 | EPHEMERAL });
            }
            return;
          }

          // /request

          if (
            interaction.isChatInputCommand() &&
            interaction.commandName === "request"
          ) {
            if (
              interaction.channelId !==
              REQUEST_CHANNEL_ID
            ) {
              return interaction.reply(
                ephemeral(
                  `Please use /request in <#${REQUEST_CHANNEL_ID}>.`
                )
              );
            }

            const category =
              interaction.options.getString(
                "category",
                true
              );

            const items =
              interaction.options.getString(
                "items",
                true
              ).trim();

            if (!items) {
              return interaction.reply(
                ephemeral(
                  "Please enter the requested items."
                )
              );
            }

            await interaction.deferReply({
              flags: EPHEMERAL
            });

            const embed = whiteEmbed(
              `${category} Request`,

              `**Requested by:** <@${interaction.user.id}>\n\n` +
              `**Category:** ${category}\n\n` +

              "**What they'd like Chuppys to stock up on:**\n" +
              safeText(items)
            )
              .setTimestamp();

            const channel =
              await client.channels.fetch(
                REQUEST_CHANNEL_ID
              );

            await channel.send({
              embeds: [embed],
              allowedMentions: NONE
            });

            return interaction.editReply(
              `Your **${category}** request has been submitted!`
            );
          }

          // Client role button.

          if (
            interaction.isButton() &&
            interaction.customId === CLIENT_BUTTON_ID
          ) {
            if (!interaction.inGuild()) {
              return interaction.reply(
                ephemeral(
                  "This button only works in the server."
                )
              );
            }

            await interaction.deferReply({
              flags: EPHEMERAL
            });

            const key =
              `${interaction.guildId}:${interaction.user.id}`;

            if (!lock(locks.roleSelect, key)) {
              return interaction.editReply(
                "Your previous role selection is still processing."
              );
            }

            try {
              const member =
                await interaction.guild.members.fetch({
                  user: interaction.user.id,
                  force: true
                });

              if (await isBlacklisted(member)) {
                return interaction.editReply(
                  "You cannot claim the client role while softbanned."
                );
              }

              if (
                !member.roles.cache.has(
                  CHUPPYS_ROLE_ID
                )
              ) {
                return interaction.editReply(
                  "You must complete staff-approved verification " +
                  `in <#${VERIFY_CHANNEL_ID}> before claiming the client role.`
                );
              }

              if (
                member.roles.cache.has(
                  CLIENT_ROLE_ID
                )
              ) {
                return interaction.editReply(
                  "You already have the client role!"
                );
              }

              await member.roles.add(
                CLIENT_ROLE_ID,
                "Verified member claimed the Chuppys client role."
              );

              return interaction.editReply(
                `You've received the client role! ` +
                "You can now submit your vouch."
              );

            } finally {
              locks.roleSelect.delete(key);
            }
          }

          // /question

          if (
            interaction.isChatInputCommand() &&
            interaction.commandName === "question"
          ) {
            if (
              interaction.channelId !==
              QUESTION_CHANNEL_ID
            ) {
              return interaction.reply(
                ephemeral(
                  `Please use /question in <#${QUESTION_CHANNEL_ID}>.`
                )
              );
            }

            const questionText =
              interaction.options.getString(
                "question",
                true
              );

            const picture =
              interaction.options.getAttachment(
                "picture"
              );

            if (
              picture &&
              !picture.contentType?.startsWith("image/")
            ) {
              return interaction.reply(
                ephemeral(
                  "The picture must be an image."
                )
              );
            }

            await interaction.deferReply({
              flags: EPHEMERAL
            });

            const embed = whiteEmbed(
              `Question from ${interaction.user.username}`,

              `**Question**\n${safeText(questionText)}`
            )
              .setFooter({
                text:
                  `${BRAND} • Question User ID: ${interaction.user.id}`
              })
              .setTimestamp();

            if (picture) {
              embed.setImage(picture.url);
            }

            const buttons =
              new ActionRowBuilder().addComponents(
                new ButtonBuilder()
                  .setCustomId("question_ticket")
                  .setLabel("Make a Support Ticket")
                  .setStyle(ButtonStyle.Secondary),

                new ButtonBuilder()
                  .setCustomId("question_reply")
                  .setLabel("Reply to Question")
                  .setStyle(ButtonStyle.Secondary)
              );

            await interaction.channel.send({
              embeds: [embed],
              components: [buttons],
              allowedMentions: NONE
            });

            return interaction.editReply(
              "Your question has been submitted!"
            );
          }

          // Question ticket button.

          if (
            interaction.isButton() &&
            interaction.customId === "question_ticket"
          ) {
            const embed =
              new EmbedBuilder()
                .setColor(WHITE)
                .setDescription(
                  "This question requires a support ticket.\n\n" +

                  `Please make one in <#${QUESTION_TICKET_CHANNEL_ID}> ` +
                  "using the ticket dropdown menu.\n\n" +

                  `Our <@&${TICKET_SUPPORT_ROLE_ID}> team ` +
                  "will assist you there.\n\n" +

                  "Thank you!"
                )
                .setFooter({
                  text: BRAND
                });

            return interaction.reply({
              embeds: [embed],
              flags: EPHEMERAL,
              allowedMentions: NONE
            });
          }

          // Question reply button.

          if (
            interaction.isButton() &&
            interaction.customId.startsWith("question_reply")
          ) {
            if (!canReplyToQuestion(interaction)) {
              return interaction.reply(
                ephemeral(
                  "Only Ticket Support and moderators can reply."
                )
              );
            }

            const footer =
              interaction.message?.embeds?.[0]
                ?.footer?.text || "";

            const userId =
              footer.match(
                /Question User ID:\s*(\d{17,20})/
              )?.[1] ||
              interaction.customId.match(
                /^question_reply:(\d{17,20})$/
              )?.[1] ||
              null;

            const suffix =
              userId
                ? `${userId}:${interaction.message.id}`
                : interaction.message.id;

            const modal =
              new ModalBuilder()
                .setCustomId(
                  `question_reply_modal:${suffix}`
                )
                .setTitle("Reply to Question");

            const input =
              new TextInputBuilder()
                .setCustomId("question_reply_text")
                .setLabel("Your response")
                .setPlaceholder("Write your response...")
                .setStyle(TextInputStyle.Paragraph)
                .setRequired(true)
                .setMaxLength(2000);

            modal.addComponents(
              new ActionRowBuilder()
                .addComponents(input)
            );

            return interaction.showModal(modal);
          }

          // Question reply modal.

          if (
            interaction.isModalSubmit() &&
            interaction.customId.startsWith(
              "question_reply_modal:"
            )
          ) {
            if (!canReplyToQuestion(interaction)) {
              return interaction.reply(
                ephemeral(
                  "You cannot reply to questions."
                )
              );
            }

            await interaction.deferReply({
              flags: EPHEMERAL
            });

            const parts =
              interaction.customId.split(":");

            const messageId =
              parts.length === 3
                ? parts[2]
                : parts[1];

            const fallbackId =
              parts.length === 3
                ? parts[1]
                : null;

            const channel =
              await client.channels.fetch(
                QUESTION_CHANNEL_ID
              );

            const questionMessage =
              await channel?.messages?.fetch(
                messageId
              ).catch(() => null);

            if (!questionMessage) {
              return interaction.editReply(
                "Original question not found."
              );
            }

            const footer =
              questionMessage.embeds[0]?.footer?.text ||
              "";

            const userId =
              footer.match(
                /Question User ID:\s*(\d+)/
              )?.[1] ||
              fallbackId;

            if (!userId) {
              return interaction.editReply(
                "Couldn't identify the question author."
              );
            }

            const user =
              await client.users.fetch(
                userId
              ).catch(() => null);

            if (!user) {
              return interaction.editReply(
                "Couldn't find the user."
              );
            }

            const answer =
              interaction.fields.getTextInputValue(
                "question_reply_text"
              );

            const embed = whiteEmbed(
              "Response to Your Question",

              `**Replied by:** ` +
              `${interaction.user.username}\n\n` +
              `**Response:**\n${safeText(answer)}`
            )
              .setTimestamp();

            try {
              await user.send({
                embeds: [embed],
                allowedMentions: NONE
              });

            } catch {
              return interaction.editReply(
                "I couldn't DM the user. Their DMs may be disabled."
              );
            }

            return interaction.editReply(
              `Your response was sent privately to **${user.username}**.`
            );
          }

        } catch (error) {
          await interactionError(
            interaction,
            error
          );
        }
      }
    );

    // ============================================================
    // MESSAGE COMMANDS
    // ============================================================

    const BOOM_GIF_PATH = path.join(__dirname, "boom.gif");
    const BOOM_EMOJI = "<:chuppy:1579949406843838495>";
    const BOOM_PING_NAMES = Object.freeze({
      "1530733554869473320": "minitwxn",
      "1490962480963260466": "twxn"
    });
    const boomCooldowns = new Map();
    const processedBoomMessages = new Set();

    // Use the deployed attachment when available; otherwise use the GitHub GIF.
    const BOOM_GIF_URL = "https://raw.githubusercontent.com/twxnluvsbunnii/chuppys/main/boom.gif";

    async function sendBoom(message, names = []) {
      // Discord deduplicates sends with the same nonce, even across bot processes.
      const delivery = { nonce: message.id, enforceNonce: true, allowedMentions: NONE };
      if (names.length) {
        const content = names.map(name =>
          `-# ${name} will be right with you ! ${BOOM_EMOJI}`
        ).join("\n");
        return message.channel.send({ content, ...delivery });
      }

      // Manual ,boom sends the GIF itself, with no embed wrapper.
      if (fs.existsSync(BOOM_GIF_PATH)) {
        return message.channel.send({
          files: [{ attachment: BOOM_GIF_PATH, name: "boom.gif" }],
          ...delivery
        });
      }

      // Fallback: post the direct GIF URL as ordinary message content.
      return message.channel.send({ content: BOOM_GIF_URL, ...delivery });
    }

    async function handleBoom(message, raw) {
      if (message.guild.id !== GUILD_ID) return false;
      const manual = /^,boom$/i.test(raw);
      if (!manual && /^[,!/]/.test(raw)) return false;
      const ids = Object.keys(BOOM_PING_NAMES).filter(id =>
        id !== message.author.id && message.mentions.users.has(id) && new RegExp(`<@!?${id}>`).test(raw));
      if (!manual && !ids.length) return false;
      if (!rememberEvent(processedBoomMessages, message.id)) return manual;
      const key = `${message.channel.id}:${manual ? "manual" : "ping"}`;
      const now = Date.now();
      if (now - (boomCooldowns.get(key) || 0) < 10000) return manual;
      boomCooldowns.set(key, now);
      const timer = setTimeout(() => { if (boomCooldowns.get(key) === now) boomCooldowns.delete(key); }, 10000);
      timer.unref?.();
      console.log(`[BOOM] Handling ${message.id} in process ${process.pid}`);
      await sendBoom(message, manual ? [] : ids.map(id => BOOM_PING_NAMES[id]));
      return manual;
    }

    client.on(
      Events.MessageCreate,

      async message => {
        if (
          !message.guild ||
          message.author.bot
        ) {
          return;
        }

        const raw =
          message.content.trim();

        const cmd =
          raw.toLowerCase();

        // Ticket commands belong to tickets.js.

        if (
          /^,(?:claim|forceclaim|close|reopen|delete|recoverlogs|savelog)(?:\s|$)/i
            .test(raw)
        ) {
          return;
        }

        // Prevent duplicate handling of the same message.

        if (!rememberEvent(
          processedMessages,
          message.id
        )) {
          console.log(
            `[DUPLICATE COMMAND] Ignored ${message.id}`
          );

          return;
        }

        const reply =
          content =>
            message.reply({
              content,
              allowedMentions: NONE
            });

        try {
          if (/^,winner(?:\s|$)/i.test(raw)) {
            if (GUILD_ID && message.guild.id !== GUILD_ID) return;
            if (!isVerificationStaff(message.member)) return await reply("Only authorized staff can assign the winner role.");
            const match = raw.match(/^,winner\s+<@!?(\d{17,20})>$/i);
            if (!match) return await reply("Usage: `,winner @user`");
            const target = await message.guild.members.fetch(match[1]).catch(() => null);
            if (!target || target.user.bot) return await reply("Please mention a valid member.");
            const role = await message.guild.roles.fetch("1559346431935123567").catch(() => null);
            if (!role || !role.editable || role.managed || role.id === message.guild.id) return await reply("I cannot assign the winner role. Check my Manage Roles permission and role hierarchy.");
            if (target.roles.cache.has(role.id)) return await reply(`<@${target.id}> already has the winner role.`);
            try {
              await target.roles.add(role, `Winner role assigned by ${message.author.id}`);
              return await message.channel.send({ embeds: [new EmbedBuilder().setColor(WHITE).setTitle("Winner Role Added").setDescription(`**Member:** <@${target.id}>\n**Role:** <@&${role.id}>`).setFooter({ text: BRAND }).setTimestamp()], allowedMentions: NONE });
            } catch (error) {
              console.error("[WINNER ROLE]", error);
              return await reply("I couldn't assign the winner role. Check my permissions and role hierarchy.");
            }
          }
          if (/^,(?:ticketremind|remind)(?:\s|$)/i.test(raw)) return await handleTicketReminder(message, raw);
          if ([",loyaltut", ",loyaltutorial"].includes(cmd)) return await handleLoyalTutorial(message);
          if ([",refreshquestions", ",fixquestions"].includes(cmd)) return await handleRefreshQuestions(message);
          if ([",refreshwelcome", ",fixwelcome"].includes(cmd)) return await handleRefreshWelcome(message);
          if (cmd === ",proxy") {
            if (!canBlacklist(message.member)) return message.reply("Only Owner, Admin and Mod can post this panel.");
            const url = chuppysBanner('roles');
            if (!url) return message.reply('Upload roles.png to chuppys-banners first.');
            await message.channel.send({flags:32768,components:[{type:17,components:[bannerMedia(url),{type:10,content:'**baddies proxy selling**'},{type:14,divider:true,spacing:1},{type:10,content:'Sell your Baddies items through chuppy’s market for full selling price instead of cashing out for less.\n\n**how it works**\n\n- Open a ticket with the items you wish to sell.\n- We agree on a selling price.\n- We list your items and find buyers for you.\n- Once your items sell, you receive your agreed payout.\n\n**important information**\n\nProxy selling is not an instant cash out. You will receive your payout once your items have successfully sold. Selling times may vary depending on demand.'},{type:14,divider:true,spacing:1},{type:10,content:MARKET_FOOTER}]}],allowedMentions:NONE});
            await deleteCommandMessage(message); return;
          }
          if ([",divider", ",divider1"].includes(cmd)) {
            if (!canBlacklist(message.member)) return message.reply("Only Owner, Admin and Mod can post the divider.");
            const file=path.join(__dirname,'chuppys-banners','dividerclear.png');
            const url=chuppysBanner('divider');
            if(!url)return message.reply('Upload dividerclear.png to chuppys-banners first.');
            if (cmd === ',divider1') {
              await message.channel.send({flags:32768,components:[{type:17,components:[bannerMedia(url)]}],allowedMentions:NONE});
            } else {
              await message.channel.send(fs.existsSync(file)?{files:[{attachment:file,name:'dividerclear.png'}],allowedMentions:NONE}:{content:url,allowedMentions:NONE});
            }
            await deleteCommandMessage(message);return;
          }
          if (cmd === ",fixvouchdividers") {
            if (!canBlacklist(message.member)) return;
            let removed=0,failed=0;
            for(const id of [PERSONAL_VOUCH_CHANNEL_ID,VOUCH_CHANNEL_ID]){
              const ch=await client.channels.fetch(id);let before, newer=null;
              while(true){const page=await ch.messages.fetch({limit:100,cache:false,...(before?{before}:{})});if(!page.size)break;
                const ordered=[...page.values()].sort((a,b)=>b.id.length-a.id.length||b.id.localeCompare(a.id));
                for(const m of ordered){const divider=m.author.id===client.user.id&&isVouchDivider(m);if(divider&&newer){try{await newer.delete();removed++;}catch(e){failed++;console.warn('[VOUCH DIVIDER CLEANUP]',e.message);}}newer=divider?m:null;}
                before=ordered.at(-1).id;if(page.size<100)break;
              }
            }
            return message.reply({content:`Duplicate divider cleanup: ${removed} removed, ${failed} failed. Vouches untouched.`,allowedMentions:NONE});
          }
          if (cmd === ",refreshbids") return await repairBidMentions(message);
          if ([",refreshall", ",refresheverything", ",fixall", ",fixemojis"].includes(cmd)) return await handleRefreshAll(message);
          if (/^,(?:rules|refreshrules)(?:\s|$)/i.test(raw)) return await handleMainRulesRefresh(message, raw);
          if (cmd === ",sellerrules") return await handleSellerRules(message);

          // Dman seller payment methods.
          if (cmd === ",dman") {
            const key = `dman:${message.channel.id}`;
            if (!lock(locks.payment, key)) return;
            try {
              await sendDmanPaymentEmbed(message.channel);
            } catch (error) {
              console.error("[DMAN PAY]", error);
              await reply("I couldn't send Dman's payment methods. Please check my channel permissions.").catch(console.error);
            } finally {
              locks.payment.delete(key);
            }
            return;
          }

          // Vynx seller payment methods.
          if (cmd === ",vynx") {
            const key = `vynx:${message.channel.id}`;
            if (!lock(locks.payment, key)) return;
            try {
              await sendVynxPaymentEmbed(message.channel);
            } catch (error) {
              console.error("[VYNX PAY]", error);
              await reply("I couldn't send Vynx's payment methods. Please check my channel permissions.").catch(console.error);
            } finally {
              locks.payment.delete(key);
            }
            return;
          }

          // Pay.

          if (cmd === ",pay") {
            console.log(`[PAY] Command received in ${message.channel.id}`);

            if (!lock(
              locks.payment,
              message.channel.id
            )) {
              console.log(`[PAY] Another payment send is in progress in ${message.channel.id}`);
              return;
            }

            try {
              await sendPaymentEmbed(
                message.channel
              );

            } catch (error) {
              console.error(
                "[PAY] Error:",
                error
              );

              await reply(
                "I couldn't send the payment methods. Please check my channel permissions."
              ).catch(replyError => console.error("[PAY] Reply failed:", replyError));

            } finally {
              locks.payment.delete(
                message.channel.id
              );
            }

            return;
          }

          // Verification welcome command.
          if (cmd === ",verify") {
            console.log(`[VERIFY] Command received in ${message.channel.id}`);
            if (!isVerificationStaff(message.member) && !canManageServer(message.member)) return;
            return await sendOrUpdateVerificationMessage();
          }

          if (await handleBoom(message, raw)) return;

          // Old verification close commands.

          if (
            cmd === ",vclose" ||
            cmd === ",vcancel"
          ) {
            if (
              await isOfficialVerificationTicket(
                message.channel
              )
            ) {
              const hidden =
                await hideVerificationCommand(message);

              if (hidden) {
                await privateNotice(
                  message.author,
                  "Verification tickets now use the normal ticket controls."
                );
              }
            }

            return;
          }

          // Hidden manual verification.

          const verifyCommand =
            raw.match(
              /^,r\s+<@!?(\d{17,20})>\s+c\s*$/i
            );

          if (verifyCommand) {
            if (!isVerificationStaff(message.member)) {
              return;
            }

            const hidden =
              await hideVerificationCommand(message);

            if (!hidden) {
              return;
            }

            return await approveVerification(
              message,
              verifyCommand[1]
            );
          }

          if (cmd === ",migratevouches") return await migrateLegacyVouches(message);

          if (cmd === ",clearvouchhearts") return await clearBotWhiteHearts(message);

          // Refresh all role panels.

          if (
            cmd === ",refreshroles" ||
            cmd === ",fixroles"
          ) {
            return await handleRefreshRolesCommand(
              message
            );
          }

          // Individual role panels.

          if (
            Object.prototype.hasOwnProperty.call(
              ROLE_COMMANDS,
              cmd
            )
          ) {
            return await handleRolePanelCommand(
              message,
              ROLE_COMMANDS[cmd]
            );
          }

          // Test the actual booster announcement without assigning roles.
          if (cmd === ",testboost") {
            if (!canManageServer(message.member)) {
              return reply("You need Manage Server permission.");
            }
            if (message.guild.id !== GUILD_ID) return;
            await sendBoostThankYou(message.guild, message.author.id);
            await deleteCommandMessage(message);
            console.log(`[BOOST TEST] Sent for ${message.author.id}`);
            return;
          }

          // Booster perks.

          if (BOOSTER_PERKS_COMMANDS.includes(cmd)) {
            return await handleBoosterPerksCommand(
              message
            );
          }

          // Greeting.

          if (
            /^(?:hi+|hey+|hello+|heya+)[!.?,\s]*$/i
              .test(raw)
          ) {
            return reply(
              `Hi !`
            );
          }

          // AFK.

          if (await handleAFK(message)) {
            return;
          }

          // Appeal panel.

          if (
            [
              ",appealpanel",
              ",softbanpanel", ",unblacklistpanel"
            ].includes(cmd)
          ) {
            await handleUnblacklistPanelCommand(message);
            return;
          }

          // Client panel.

          if (cmd === ",client1") {
            if (!isVerificationStaff(message.member) && !isTicketSupport(message.member) && !message.member?.roles?.cache?.has(SELLER_ROLE_ID)) return reply("Only staff and sellers can send the client panel.");
            await sendBillClientEmbed(message.channel,'c'+message.id);return;
          }

          // Promoter.

          if (cmd === ",promoter") {
            if (!lock(
              locks.promoter,
              message.channel.id
            )) {
              return;
            }

            try {
              await upsertApplicationMessage(
                message.channel,
                "promoter",

                msg =>
                  msg.embeds.some(
                    embed =>
                      embed.title ===
                      ".gg/chuppys promoter information"
                  ),

                {
                  content: "",
                  embeds: [
                    makePromoterEmbed()
                  ],
                  components: [],
                  allowedMentions: NONE
                }
              );

            } finally {
              locks.promoter.delete(
                message.channel.id
              );
            }

            return;
          }

          if (cmd === ",vouch") {
            if (!isVerificationStaff(message.member) && !isTicketSupport(message.member) && !message.member?.roles?.cache?.has(SELLER_ROLE_ID)) return reply("Only staff and sellers can send vouch instructions.");
            const url=chuppysBanner('divider');
            if(!url)return reply('Upload dividerclear.png first.');
            if(!lock(locks.client,message.channel.id))return;
            try{
              await message.channel.send({flags:32768,components:[{type:17,components:[{type:10,content:'**How to vouch**'},{type:14,divider:true,spacing:1},{type:9,components:[{type:10,content:makeQuickVouchEmbed().data.description}],accessory:{type:11,media:{url:'https://cdn.discordapp.com/emojis/1586180412114341918.png'}}},{type:14,divider:true,spacing:1},{type:10,content:makeClientEmbed().data.description},makeClientButton().toJSON(),{type:14,divider:true,spacing:1},{type:10,content:MARKET_FOOTER}]}],allowedMentions:NONE,nonce:'v'+message.id,enforceNonce:true});
              await message.channel.send({flags:32768,components:[{type:17,components:[bannerMedia(url)]}],allowedMentions:NONE,nonce:'d'+message.id,enforceNonce:true});
            }finally{locks.client.delete(message.channel.id);}
            return;
          }

          // Vouch tutorials.

          if (
            Object.prototype.hasOwnProperty.call(
              VOUCH_TUTORIAL_COMMANDS,
              cmd
            )
          ) {
            await handleVouchTutorialCommand(
              message,
              VOUCH_TUTORIAL_COMMANDS[cmd]
            );

            return;
          }

          // Ranked roles.

          if (cmd === "!ranked") {
            if (!canManageServer(message.member)) {
              return reply(
                "You need Manage Server permission."
              );
            }

            await sendRankedRoles(message.guild);

            return reply(
              "The ranked roles embed has been updated!"
            );
          }

          // ,r @user commands.

          if (/^,r(?:\s|$)/i.test(raw)) {
            const match =
              raw.match(
                /^,r\s+<@!?(\d{17,20})>\s+(unsoftban|softban|ub|b|r|rmarket|rinv|rgive|rconv|rmm|rall|seller)(?:\s+([\s\S]*))?$/i
              );

            if (!match) {
              return reply(
                "**Chuppys Staff Commands**\n\n" +
                "`,r @user seller` — Assign seller role and announce\n" +
                "`,r @user seller test` — Preview without role changes or pings\n" +
                "`,r @user softban reason` — Softban\n" +
                "`,r @user unsoftban` — Unsoftban and grant verified Chuppy role\n" +

                "`,r @user r` — Market\n" +
                "`,r @user rmarket` — Market\n" +
                "`,r @user rinv` — Invite Challenge\n" +
                "`,r @user rgive` — Giveaway\n" +
                "`,r @user rconv` — Converter\n" +
                "`,r @user rmm` — Middleman\n" +
                "`,r @user rall` — All categories"
              );
            }

            const [
              ,
              targetId,
              actionRaw,
              reason = ""
            ] = match;

            const action =
              actionRaw.toLowerCase();

            if (action === "seller") {
              const mode = reason.trim().toLowerCase();
              if (mode && mode !== "test") return reply("Usage: `,r @user seller` or `,r @user seller test`");
              return await handleSellerRoleCommand(message, targetId, mode === "test");
            }
            if (["ub", "unsoftban"].includes(action)) return await handleUnblacklistCommand(message, targetId);

            if (["b", "softban"].includes(action)) {
              return await handleBlacklistCommand(
                message,
                targetId,
                reason
              );
            }

            if (!isVerificationStaff(message.member)) {
              return reply(
                "Only authorized staff can send vouch reminders."
              );
            }

            const target =
              await message.guild.members.fetch(
                targetId
              ).catch(() => null);

            if (!target) {
              return reply(
                "I couldn't find that member."
              );
            }

            const reminderType =
              VOUCH_REMINDER_TYPES[action];

            if (reminderType) {
              await sendVouchReminder(
                message,
                target,
                reminderType
              );

              return;
            }
          }

          // Partner.

          if (cmd === ",partner") {
            if (!isTicketSupport(message.member)) {
              return reply(
                "Only Ticket Support can use this command."
              );
            }

            const embed = whiteEmbed(
              ".gg/chuppys partnership",

              "Please make sure all questions from the " +
              ".gg/chuppys ticket bot are answered!\n\n" +

              "1. **How many vouches? Please show proof!**\n\n" +

              "2. **How many server members?**\n\n" +

              "After answering, copy and paste your server ad " +
              "in the ticket. Staff will post it in " +
              "<#1552387314049618041>.\n\n" +

              "Go to <#1552387259276329110> to copy " +
              "Chuppys' ad and send screenshot proof."
            );

            await upsertApplicationMessage(
                message.channel,
                "partner",

              msg =>
                msg.embeds.some(
                  existing =>
                    (existing.description || "").includes(
                      ".gg/chuppys partnership"
                    ) ||
                    existing.title ===
                      ".gg/chuppys partnership"
                ),

              {
                content: "",
                embeds: [embed],
                components: [],
                allowedMentions: NONE
              }
            );

            return;
          }

          // Mod.

          if (cmd === ",mod") {
            if (!isTicketSupport(message.member)) {
              return reply(
                "Only Ticket Support can use this command."
              );
            }

            await upsertApplicationMessage(
                message.channel,
                "mod",

              msg =>
                msg.embeds.some(
                  embed =>
                    embed.title ===
                    ".gg/chuppys moderator responsibilities"
                ),

              {
                content: "",
                embeds: [
                  makeModEmbed()
                ],
                components: [],
                allowedMentions: NONE
              }
            );

            return;
          }

          // Seller.

          if (cmd === ",seller") {
            if (!lock(
              locks.seller,
              message.channel.id
            )) {
              return;
            }

            try {
              const embed =
                new EmbedBuilder()
                  .setColor(WHITE)
                  .setDescription(
                    "**Interested in selling at .gg/chuppys**\n\n" +

                    "**Permanent fees**\n\n" +

                    "$10 - permanent fee with no personal commands\n\n" +

                    "$15 - permanent fee with personal commands\n\n" +

                    "Personal commands are commands we can create " +
                    "for you or insert your code for.\n\n" +

                    "Your limit is based primarily on your " +
                    "personal vouches. Server vouches from " +
                    "other sellers do not increase your limit.\n\n" +

                    "After your limit is determined, every " +
                    "2 vouches gained in .gg/chuppys increases " +
                    "your limit by $5.\n\n" +

                    `If you agree, please ping <@&${TICKET_SUPPORT_ROLE_ID}> ` +
                    "to assist you further. Thank you!"
                  )
                  .setFooter({
                    text: BRAND
                  });

              await upsertApplicationMessage(
                message.channel,
                "seller",

                msg =>
                  msg.embeds.some(
                    existing =>
                      (existing.description || "").includes(
                        "Interested in selling at .gg/chuppys"
                      )
                  ),

                {
                  content: "",
                  embeds: [embed],
                  components: [],
                  allowedMentions: NONE
                }
              );

            } finally {
              locks.seller.delete(
                message.channel.id
              );
            }

            return;
          }

          // Robux cashout.

          if (cmd === "!robuxcashout") {
            if (!canManageServer(message.member)) {
              return reply(
                "You need Manage Server permission."
              );
            }

            await sendRobuxCashoutEmbed(
              await client.channels.fetch(
                ROBUX_CASHOUT_CHANNEL_ID
              )
            );

            return reply(
              "Robux Cash Out message updated successfully!"
            );
          }

          // Admin service commands.

          const adminCommands = [
            "!nitro",
            ",nitro",
            "!decor",
            ",decor",
            "!boosties",
            ",boosties",
            ",digital",
            "!sellers",
            ",sellers",
            "!staff",
            ",staff"
          ];

          if (adminCommands.includes(cmd)) {
            if (!canManageServer(message.member)) {
              return reply(
                "You need Manage Server permission."
              );
            }

            if (
              ["!nitro", ",nitro"].includes(cmd)
            ) {
              await sendNitroServices(
                await client.channels.fetch(
                  NITRO_CHANNEL_ID
                )
              );

              return reply(
                "Nitro message updated successfully."
              );
            }

            if (
              ["!decor", ",decor"].includes(cmd)
            ) {
              await sendDecorServices(
                await client.channels.fetch(
                  DECOR_CHANNEL_ID
                )
              );

              return reply(
                "Decor message updated successfully."
              );
            }

            if (
              ["!boosties", ",boosties"].includes(cmd)
            ) {
              await sendBoostiesServices(
                await client.channels.fetch(
                  BOOSTIES_CHANNEL_ID
                )
              );

              return reply(
                "Boosties message updated successfully."
              );
            }

            if (cmd === ",digital") {
              await sendDigitalShop(message.channel);
              return reply("jays digital shop embed updated successfully.");
            }

            if (
              ["!sellers", ",sellers"].includes(cmd)
            ) {
              const key = message.guild.id;
              if (key !== GUILD_ID) return;
              if (sellerRosterLocks.has(key)) return reply("A seller update is already processing.");
              sellerRosterLocks.add(key);
              try {
                await sendEmbedToChannel(message.guild, SELLERS_CHANNEL_ID, makeSellersEmbed(loadSellerRows(key)), "Sellers");
                return reply("The sellers message was updated!");
              } finally { sellerRosterLocks.delete(key); }
            }

            if (
              ["!staff", ",staff"].includes(cmd)
            ) {
              await sendEmbedToChannel(
                message.guild,
                STAFF_CHANNEL_ID,
                makeStaffEmbed(),
                "Staff"
              );

              return reply(
                "The staff message was updated!"
              );
            }
          }

          // Test welcome.

          if (cmd === "!testwelcome") {
            const channel =
              await client.channels.fetch(
                WELCOME_CHANNEL_ID
              );

            const embed = makeMemberWelcomeEmbed(message.author.id, message.guild.name);

            await channel.send(welcomeFooterPayload({
              content: `<@${message.author.id}>`,
              embeds: [embed],

              allowedMentions: {
                parse: [],
                users: [
                  message.author.id
                ]
              }
            }));

            return;
          }

          // Test goodbye.

          if (cmd === "!testgoodbye") {
            const channel =
              await client.channels.fetch(
                GOODBYE_CHANNEL_ID
              );

            const embed = whiteEmbed(
              `Goodbye`,

              `**${message.author.username}** has left ` +
              `**${message.guild.name}**.\n\n` +

              "We hope to see you again!"
            )
              .setThumbnail(
                CHUPPY_THUMBNAILS.leave
              )
              .setFooter({
                text: message.guild.name
              });

            await channel.send(announcementFooterPayload({
              embeds: [embed],
              allowedMentions: NONE
            }));

            return;
          }

        } catch (error) {
          console.error(
            "[MESSAGE COMMAND] Error:",
            error
          );

          await reply(
            `Something went wrong: ${safeText(error.message)}`
          ).catch(() => {});
        }
      }
    );

    // ============================================================
    // INVITE BOT REACTIONS
    // ============================================================

    client.on(
      Events.MessageCreate,

      async message => {
        if (!message.guild) {
          return;
        }

        if (
          message.channel.id !== INVITE_CHANNEL_ID ||
          message.author.id !== INVITE_BOT_ID
        ) {
          return;
        }

        try {
          // Automatic decorative invite reactions disabled.
          return;

        } catch (error) {
          console.error(
            "[INVITE REACTION]",
            error
          );
        }
      }
    );

    // ============================================================
    // VOUCH REACTIONS / ROUTING / COUNTERS
    // ============================================================
    const vouchDividerPosted = new Set();
    const vouchDividerQueues = new Map();
    async function postSeparateVouchDivider(message) {
      if (!rememberEvent(vouchDividerPosted, message.id, 3600000)) return;
      const channel = message.channel;
      const previous = vouchDividerQueues.get(channel.id) || Promise.resolve();
      const task = previous.catch(()=>{}).then(async()=>{
        const recent=await channel.messages.fetch({after:message.id,limit:100,cache:false});
        const next=[...recent.values()].sort((a,b)=>a.id.length-b.id.length||a.id.localeCompare(b.id))[0];
        if(next && next.author.id===client.user.id && isVouchDivider(next)){ await reactToVouchDivider(next); return; }
        const live=await client.rest.get(Routes.channelMessage(channel.id,message.id));
        if(!JSON.stringify(live.components||[]).includes('NEW VOUCH') && !looksLikeVouch(message))return;
        const url = chuppysBanner('dividerclear');
        if (!url) throw Error('Missing dividerclear.png');
        const dividerMessage=await channel.send({flags:32768,components:[{type:17,components:[bannerMedia(url)]}],allowedMentions:NONE,nonce:"vd"+message.id,enforceNonce:true});
        await reactToVouchDivider(dividerMessage);
      });
      vouchDividerQueues.set(channel.id,task);
      try { await task; } catch(error) {vouchDividerPosted.delete(message.id);console.warn('[VOUCH DIVIDER]',message.id,error.message);}
      finally {if(vouchDividerQueues.get(channel.id)===task)vouchDividerQueues.delete(channel.id);}
    }

    client.on(
      Events.MessageCreate,

      async message => {
        if (
          !message.guild ||
          !VOUCH_SOURCE_CHANNEL_IDS.includes(
            message.channel.id
          )
        ) {
          return;
        }

        try {
          if (isVouchDivider(message)) return;

          const publicVouch = [PERSONAL_VOUCH_CHANNEL_ID,VOUCH_CHANNEL_ID].includes(message.channel.id);
          // Preserve forwarded vouches already in either public channel; never repost them.
          const moved = AUTO_ROUTE_VOUCHES && !publicVouch ? await routeVouch(message) : false;
          if (!moved && publicVouch && looksLikeVouch(message)) await postSeparateVouchDivider(message);

        } catch (error) {
          console.error(
            "[VOUCH MESSAGE] Error:",
            error
          );
        }

        scheduleVouchCounterUpdate();
      }
    );

    // ============================================================
    // VOUCH MESSAGE DELETE
    // ============================================================

    client.on(
      Events.MessageDelete,

      message => {
        if(VOUCH_SOURCE_CHANNEL_IDS.includes(message.channelId)) console.warn("[VOUCH CHANNEL DELETE]",message.channelId,message.id);
        if (
          message.channel &&
          VOUCH_SOURCE_CHANNEL_IDS.includes(
            message.channel.id
          )
        ) {
          scheduleVouchCounterUpdate();
        }
      }
    );

    // ============================================================
    // VOUCH BULK DELETE
    // ============================================================

    client.on(
      Events.MessageBulkDelete,

      messages => {
        if (
          messages.some(
            message =>
              message.channel &&
              VOUCH_SOURCE_CHANNEL_IDS.includes(
                message.channel.id
              )
          )
        ) {
          scheduleVouchCounterUpdate();
        }
      }
    );

    // ============================================================
    // VOUCH MESSAGE UPDATE
    // ============================================================

    client.on(
      Events.MessageUpdate,

      (oldMessage, newMessage) => {
        const channelId =
          newMessage.channelId ||
          oldMessage.channelId;

        if (
          VOUCH_SOURCE_CHANNEL_IDS.includes(
            channelId
          )
        ) {
          scheduleVouchCounterUpdate();
        }
      }
    );

    // ============================================================
    // AUTOMATIC BOOST THANK-YOU ANNOUNCEMENTS
    // ============================================================
    // Uses Discord's native boost system messages, including extra boosts.
    // Enable server boost notifications in Server Settings > Overview.

    const processedBoostMessages = new Set();
    const recentBoostSignals = new Map();
    const BOOST_SIGNAL_WINDOW = 30000;

    // Correlate the native message with the member-update fallback without
    // suppressing multiple separate native boost messages from the same user.
    async function announceBoostSignal(guild, userId, source) {
      const key = `${guild.id}:${userId}`;
      const previous = recentBoostSignals.get(key);
      if (previous && previous.source !== source && Date.now() - previous.at < BOOST_SIGNAL_WINDOW) {
        recentBoostSignals.delete(key);
        return;
      }
      const signal = { source, at: Date.now() };
      recentBoostSignals.set(key, signal);
      const timer = setTimeout(() => {
        if (recentBoostSignals.get(key) === signal) recentBoostSignals.delete(key);
      }, BOOST_SIGNAL_WINDOW);
      timer.unref?.();
      try { await sendBoostThankYou(guild, userId); }
      catch (error) {
        if (recentBoostSignals.get(key) === signal) recentBoostSignals.delete(key);
        throw error;
      }
    }

    async function sendBoostThankYou(guild, userId) {
      const channel = await guild.channels.fetch(BOOST_ANNOUNCEMENT_CHANNEL_ID);
      if (!channel?.send) throw new Error("Boost announcement channel unavailable.");

      return channel.send({...cleanRolePanel("Thank you for boosting .gg/chuppys!", `Thank you <@${userId}> for supporting our server!\n\nVisit <#${BOOSTER_PERKS_CHANNEL_ID}> to see what perks you have gained!`),allowedMentions:{parse:[],users:[userId]}});
    }

    client.on(Events.MessageCreate, async message => {
      if (!message.guild || message.guild.id !== GUILD_ID) return;

      // Stable API values work with old and new discord.js enum names.
      if (![8, 9, 10, 11].includes(message.type)) return;

      if (!rememberEvent(processedBoostMessages, message.id)) return;

      try {
        await announceBoostSignal(message.guild, message.author.id, "native");
        console.log(`[BOOST] Thank-you sent for ${message.author.id}`);
      } catch (error) {
        console.error("[BOOST] Announcement failed:", error);
      }
    });

    // First boost fallback when Discord system boost messages are disabled.
    client.on(Events.GuildMemberUpdate, async (oldMember, newMember) => {
      if (newMember.guild.id !== GUILD_ID || oldMember.premiumSinceTimestamp || !newMember.premiumSinceTimestamp) return;
      try { await announceBoostSignal(newMember.guild, newMember.id, "member"); }
      catch (error) { console.error("[BOOST FALLBACK]", error); }
    });

    // ============================================================
    // AUTOMATIC MEMBER WELCOME
    // ============================================================

    client.on(
      Events.GuildMemberAdd,

      async member => {
        try {
          // Assign the unverified role immediately, not the welcome ping role.
          if (!member.user.bot && (!GUILD_ID || member.guild.id === GUILD_ID)) {
            try {
              const role = await findNonChuppyRole(member.guild);
              await member.roles.add(role.id, "Automatic Non Chuppy role on join");
            } catch (error) {
              console.error("[WELCOME] Non Chuppy role:", error);
            }
          }

          const channel =
            await member.guild.channels.fetch(
              WELCOME_CHANNEL_ID
            );

          if (!channel?.send) {
            return;
          }

          const embed = makeMemberWelcomeEmbed(member.id, member.guild.name);

          await channel.send(welcomeFooterPayload({
            content: `${member}`,
            embeds: [embed],

            allowedMentions: {
              parse: [],
              users: [member.id]
            }
          }));

        } catch (error) {
          console.error(
            "[WELCOME] Error:",
            error
          );
        }
      }
    );

    // ============================================================
    // GOODBYE
    // ============================================================

    client.on(
      Events.GuildMemberRemove,

      async member => {
        try {
          const channel =
            await member.guild.channels.fetch(
              GOODBYE_CHANNEL_ID
            );

          if (!channel?.send) {
            return;
          }

          const embed = whiteEmbed(
            `Goodbye`,

            `**${member.user.username}** has left ` +
            `**${member.guild.name}**.\n\n` +

            "We hope to see you again!"
          )
            .setThumbnail(
              CHUPPY_THUMBNAILS.leave
            )
            .setFooter({
              text: member.guild.name
            });

          await channel.send(announcementFooterPayload({
            embeds: [embed],
            allowedMentions: NONE
          }));

        } catch (error) {
          console.error(
            "[GOODBYE] Error:",
            error
          );
        }
      }
    );

    // ============================================================
    // ERROR HANDLING
    // ============================================================

    client.on("error", error => {
      console.error(
        "[DISCORD CLIENT]",
        error
      );
    });

    process.on("unhandledRejection", error => {
      console.error(
        "[PROCESS] Unhandled rejection:",
        error
      );
    });

    // ============================================================
    // GRACEFUL SHUTDOWN
    // ============================================================

    let shuttingDown = false;

    async function shutdown(signal) {
      if (shuttingDown) {
        return;
      }

      shuttingDown = true;

      console.log(
        `[SHUTDOWN] Received ${signal}`
      );

      clearTimeout(vouchCounterTimer);

      try {
        await client.destroy();

      } catch (error) {
        console.error(
          "[SHUTDOWN]",
          error
        );

      } finally {
        process.exit(0);
      }
    }

    process.once(
      "SIGTERM",
      () => void shutdown("SIGTERM")
    );

    process.once(
      "SIGINT",
      () => void shutdown("SIGINT")
    );

    // ============================================================
    // LOGIN
    // ============================================================

    if (!TOKEN) {
      console.error(
        "[LOGIN] DISCORD_BOT_TOKEN is missing."
      );

    } else if (!GUILD_ID) {
      console.error(
        "[LOGIN] DISCORD_GUILD_ID is missing."
      );

    } else {
      client.login(TOKEN).catch(error => {
        console.error(
          "[LOGIN] Discord login failed:",
          error
        );
      });
    }

    // ============================================================
    // END OF CHUPPYS MAIN BOT INDEX.JS
    // ============================================================

