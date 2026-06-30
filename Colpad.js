require("./setting.js");
const crypto = require('crypto');
const chalk = require("chalk");
const fs = require("fs");
const path = require("path");
const util = require("util");
const os = require("os");
const { exec, spawn, execSync } = require('child_process');
const { generateWAMessageFromContent, prepareWAMessageMedia, downloadMediaMessage } = require("baileys");
const loadDb = require("./lib/load_database.js");
const { CatBox, uploadImageBuffer } = require("./lib/tourl.js");
const fakeQuoted = require("./lib/fakequoted.js");

// ===================== GLOBAL VARIABLES =====================
global.dbTransaksi = global.dbTransaksi ? global.dbTransaksi : {};
global.statusPushkontak = global.statusPushkontak || false;
global.db = global.db ? global.db : JSON.parse(fs.readFileSync("./database.json"));

const RefreshDb = async (dt) => {
    global.db = dt
    await fs.writeFileSync("./database.json", JSON.stringify(global.db, null, 2))
}

// ===================== KONFIGURASI PANEL =====================
const config = {
  domain: global.domain || "",
  apikey: global.apikey || "",
  nestid: global.nestid || "1",
  egg: global.egg || "8",
  loc: global.loc || "1",
  orderkuota: {
    apikey: global.apikeyRestAPI, 
    username: global.usernameOrderkuota,
    token: global.tokenOrderkuota,
  },
  pakasir: {
    slug: global.pakasirSlug,
    apiKey: global.pakasirApiKey,
  },
};

// ===================== FUNGSI PANEL =====================
async function createPanelAccount(usernam, ramKey) {
  const unic = randomUid()
  const username = usernam + unic
  const email = `${username}@gmail.com`;
  const name = capital(usernam)
  const password = username

  const resourceMap = {
    "1gb": { ram: "1000", disk: "1000", cpu: "40" },
    "2gb": { ram: "2000", disk: "1000", cpu: "60" },
    "3gb": { ram: "3000", disk: "2000", cpu: "80" },
    "4gb": { ram: "4000", disk: "2000", cpu: "100" },
    "5gb": { ram: "5000", disk: "3000", cpu: "120" },
    "6gb": { ram: "6000", disk: "3000", cpu: "140" },
    "7gb": { ram: "7000", disk: "4000", cpu: "160" },
    "8gb": { ram: "8000", disk: "4000", cpu: "180" },
    "9gb": { ram: "9000", disk: "5000", cpu: "200" },
    "10gb": { ram: "10000", disk: "5000", cpu: "220" },
    unlimited: { ram: "0", disk: "0", cpu: "0" },
    unli: { ram: "0", disk: "0", cpu: "0" },
  };

  const { ram, disk, cpu } = resourceMap[ramKey] || resourceMap["1gb"];

  try {
    const userRes = await fetch(`${config.domain}/api/application/users`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apikey}`,
      },
      body: JSON.stringify({
        email,
        username: username.toLowerCase(),
        first_name: name,
        last_name: unic,
        language: "en",
        password,
      }),
    });

    const userData = await userRes.json();
    if (userData.errors) {
      return {
        success: false,
        message: userData.errors[0]?.detail || "Gagal membuat user panel",
      };
    }

    const user = userData.attributes;

    const eggRes = await fetch(
      `${config.domain}/api/application/nests/${config.nestid}/eggs/${config.egg}`,
      {
        method: "GET",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${config.apikey}`,
        },
      }
    );

    const eggData = await eggRes.json();
    const startup = eggData.attributes?.startup || "npm start";

    const serverRes = await fetch(`${config.domain}/api/application/servers`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apikey}`,
      },
      body: JSON.stringify({
        name,
        description: tanggal(Date.now()),
        user: user.id,
        egg: parseInt(config.egg),
        docker_image: "ghcr.io/parkervcp/yolks:nodejs_20",
        startup,
        environment: {
          INST: "npm",
          USER_UPLOAD: "0",
          AUTO_UPDATE: "0",
          CMD_RUN: "npm start",
        },
        limits: { memory: ram, swap: 0, disk, io: 500, cpu },
        feature_limits: { databases: 5, backups: 5, allocations: 5 },
        deploy: {
          locations: [parseInt(config.loc)],
          dedicated_ip: false,
          port_range: [],
        },
      }),
    });

    const serverData = await serverRes.json();
    if (serverData.errors) {
      return {
        success: false,
        message: serverData.errors[0]?.detail || "Gagal membuat server panel",
      };
    }

    const server = serverData.attributes;
    const domainClean = (config.domain || "").replace(/https?:\/\//g, "");

    return {
      success: true,
      data: {
        username: user.username,
        email,
        password,
        serverId: server.id,
        serverName: server.name,
        panelUrl: `https://${domainClean}`,
        ram: ram === "0" ? "Unlimited" : `${parseInt(ram) / 1000}GB`,
        disk: disk === "0" ? "Unlimited" : `${parseInt(disk) / 1000}GB`,
        cpu: cpu === "0" ? "Unlimited" : `${cpu}%`,
      },
    };
  } catch (err) {
    return { success: false, message: err.message };
  }
}

// ===================== FUNGSI STOCK SCRIPT =====================
function getStockScript(id = null) {
  if (!global.db.stock) global.db.stock = { script: {} };
  if (id) return global.db.stock.script[id] || null;
  return global.db.stock.script;
}

function getAvailableStockScript() {
  if (!global.db.stock) global.db.stock = { script: {} };
  const available = {};
  for (const id in global.db.stock.script) {
    if (!global.db.stock.script[id].sold) available[id] = global.db.stock.script[id];
  }
  return available;
}

function addStockScript(name, price, fileName, desc) {
  if (!global.db.stock) global.db.stock = { script: {} };
  const id = `SC-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
  const scriptItem = {
    id,
    name,
    price: parseInt(price),
    desc: desc || "Tidak ada deskripsi",
    file: fileName,
    date: new Date().toISOString(),
    sold: false,
    soldDate: null
  };
  global.db.stock.script[id] = scriptItem;
  RefreshDb(global.db);
  return scriptItem;
}

function deleteStockScript(id) {
  if (!global.db.stock) global.db.stock = { script: {} };
  if (global.db.stock.script[id]) {
    const filePath = path.join(__dirname, 'scripts', global.db.stock.script[id].file);
    try {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
    } catch (e) {}
    delete global.db.stock.script[id];
    RefreshDb(global.db);
    return true;
  }
  return false;
}

function addTransaction(data) {
  if (!global.db.transactions) global.db.transactions = [];
  const transaction = {
    id: `TRX-${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
    ...data,
    date: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    status: data.status || "pending",
  };
  global.db.transactions.push(transaction);
  RefreshDb(global.db);
  return transaction;
}

function updateUserStats(userId, amount) {
  if (!global.db.users) global.db.users = {};
  if (!global.db.users[userId]) {
    global.db.users[userId] = {
      totalBeli: 0,
      totalSpent: 0,
      firstSeen: new Date().toISOString(),
    };
  }
  global.db.users[userId].totalBeli += 1;
  global.db.users[userId].totalSpent += parseInt(amount);
  global.db.users[userId].lastSeen = new Date().toISOString();
  RefreshDb(global.db);
}

function getBotStats() {
  if (!global.db.users) global.db.users = {};
  if (!global.db.transactions) global.db.transactions = [];
  const totalUsers = Object.keys(global.db.users).length;
  const successfulTransactions = global.db.transactions.filter(
    (t) => t.status === "success"
  );
  const totalTransactions = successfulTransactions.length;
  const totalMoney = successfulTransactions.reduce(
    (sum, t) => sum + (t.amount || 0),
    0
  );
  return { totalUsers, totalTransactions, totalMoney };
}

// ===================== MODULE UTAMA =====================
module.exports = async (sock, m) => {
  await loadDb(sock, m);

  // ===================== PARSING PESAN =====================
  const isCmd = m?.body?.startsWith(prefix);
  const args = m?.body?.trim().split(/ +/).slice(1) || [];
  const text = args.join(" ");
  const command = isCmd
    ? m.body.slice(prefix.length).trim().split(" ").shift().toLowerCase()
    : "";
  const quoted = m.quoted ? m.quoted : m;
  const mime = quoted?.msg?.mimetype || quoted?.mimetype || null;
  const cmd = prefix + command;
  const isOwner = m.isOwner;
  const metadata = m.isGroup
    ? (await global.groupMetadataCache.get(m.chat)) || {}
    : {};
  const admins = metadata?.participants
    ? metadata.participants.filter((p) => p.admin !== null).map((p) => p.id)
    : [];
  m.isAdmin = m.isGroup && admins.includes(m.sender);
  m.isBotAdmin = m.isGroup && admins.includes(m.botNumber);
  m.metadata = metadata;
  
  function reply(text, quotedMsg = m) {
    return sock.sendMessage(m.chat, { text }, { quoted: quotedMsg });
  }

  // ===================== DEFAULT DATABASE =====================
  if (!global.db.welcome) global.db.welcome = true;
  if (!global.db.antilink) global.db.antilink = [];
  if (!global.db.autopromosi) global.db.autopromosi = { status: false, text: "", image: "" };
  if (!global.db.grouponly) global.db.grouponly = false;
  if (!global.db.pconly) global.db.pconly = false;
  if (!global.db.list) global.db.list = {};
  if (!global.db.settings) global.db.settings = {};
  if (!global.db.settings.bljpm) global.db.settings.bljpm = [];
  if (!global.db.stock) global.db.stock = { script: {} };
  if (!global.db.transactions) global.db.transactions = [];
  if (!global.db.users) global.db.users = {};

  // ===================== ANTILINK =====================
  if (global.db.antilink.includes(m.chat) && m.isGroup && !isOwner && !m.isAdmin && m.isBotAdmin) {
    try {
      const textMessage = m.text || "";
      const groupInviteLinkRegex = /(https?:\/\/)?(www\.)?chat\.whatsapp\.com\/[A-Za-z0-9]+(\?[^\s]*)?/gi;
      const links = textMessage.match(groupInviteLinkRegex);
      if (links) {
        await sock.sendMessage(m.chat, {
          delete: {
            remoteJid: m.chat,
            fromMe: false,
            id: m.key.id,
            participant: m.sender
          }
        });
        await reply("⚠️ *Link grup terdeteksi!*\nPesan telah dihapus.");
      }
    } catch (er) {}
  }

  // ===================== AUTOPROMOSI =====================
  if (global.db.autopromosi?.status && m.isGroup && !isOwner) {
    try {
      await sleep(4000);
      const promoText = global.db.autopromosi?.text || "";
      const promoImage = global.db.autopromosi?.image || "";
      if (promoImage) {
        await sock.sendMessage(m.chat, {
          image: { url: promoImage },
          caption: promoText
        });
      } else if (promoText) {
        await sock.sendMessage(m.chat, { text: promoText });
      }
    } catch (er) {}
  }

  // ===================== LIST CUSTOM RESPONSE =====================
  if (global.db.list && global.db.list[m?.text?.toLowerCase()]) {
    const data = global.db.list[m.text.toLowerCase()];
    const respon = data.response || "";
    if (data.image) {
      return sock.sendMessage(m.chat, { 
        image: { url: data.image }, 
        caption: respon 
      }, { quoted: m });
    } else {
      return reply(respon);
    }
  }

  // ===================== GROUP ONLY / PC ONLY =====================
  if (m.isGroup && global.db.pconly && !isOwner) return;
  if (!m.isGroup && global.db.grouponly && !isOwner) return;

  // ===================== LOG COMMAND =====================
  if (isCmd) {
    console.log(
      chalk.white("▢ Sender:"),
      chalk.blue(m.sender.split("@")[0]),
      "\n" + chalk.white("▢ Chat:"),
      chalk.blue(m.isGroup ? metadata.subject : (m?.pushName || "Private")),
      "\n" + chalk.white("▢ Command:"),
      chalk.blue(cmd),
      "\n"
    );
  }

  // ===================== ROWS MENU =====================
  const rowsMenu = [
    { title: "⭐ ALL MENU", id: ".allmenu", description: "Menampilkan semua list menu" },
    { title: "🌀 MAIN MENU", id: ".mainmenu", description: "Menu utama bot" },
    { title: "🛍️ STORE MENU", id: ".storemenu", description: "Menu store & payment" },
    { title: "🕊️ PUSH MENU", id: ".pushmenu", description: "Menu push kontak & broadcast" },
    { title: "⚙️ OWNER MENU", id: ".ownermenu", description: "Menu khusus owner" },
    { title: "👥 GROUP MENU", id: ".groupmenu", description: "Menu pengaturan grup" },
    { title: "🔧 TOOLS MENU", id: ".toolsmenu", description: "Menu tools & downloader" },
    { title: "📦 CPANEL V1", id: ".cpanelv1", description: "Menu panel versi 1" },
    { title: "📡 CPANEL V2", id: ".cpanelv2", description: "Menu panel versi 2" }
  ];

  // ===================== SWITCH COMMAND =====================
  switch (command) {
    // ===================== MENU UTAMA =====================
    case "menu":
    case "allmenu":
    case "mainmenu":
    case "storemenu":
    case "pushmenu":
    case "ownermenu":
    case "groupmenu":
    case "toolsmenu":
    case "cpanelv1":
    case "cpanelv2":
    case "setmenu": {
      const start = process.hrtime.bigint();
      await sleep(1);
      const end = process.hrtime.bigint();
      const speed = Number(end - start) / 1e6;
      const used = (process.memoryUsage().rss / 1024 / 1024 / 1024).toFixed(2);
      const total = (os.totalmem() / 1024 / 1024 / 1024).toFixed(2);
      
      const botStats = getBotStats();

      let teks = `✨ *${global.botName}* ✨
Hai @${m.sender.split("@")[0]} 👋

are you okey? oke teu nanaon.
btw nginjem gocap🕊

⚡ *Info Server*
▢ Speed: ${speed}ms
▢ Runtime: ${runtime(process.uptime())}
▢ RAM: ${used}GB / ${total}GB
▢ Framework: Baileys 

📈 *Statistik Bot*
▢ Total User: ${botStats.totalUsers}
▢ Transaksi: ${botStats.totalTransactions}
▢ Pemasukan: Rp${toRupiah(botStats.totalMoney)}
`;

      let teksMain = `🌀 *MAIN MENU* 🌀
────────────────
▢ tourl - Upload gambar ke URL
▢ sticker - Buat stiker
▢ ttdl - Download TikTok
▢ igdl - Download Instagram
▢ ping - Cek latency bot
────────────────`;

      let teksStore = `🛍️ *STORE MENU* 🛍️
────────────────
▢ beliscript - Beli script
▢ belipanel - Beli panel
▢ payment - Info pembayaran
▢ proses - Proses transaksi
▢ tunda - Tunda transaksi
▢ batal - Batalkan transaksi
▢ done - Selesaikan transaksi
────────────────`;

      let teksPush = `🕊️ *PUSH MENU* 🕊️
────────────────
▢ jpm / jasher - Blast ke semua grup
▢ bljpm - Blacklist grup JPM
▢ delbljpm - Hapus blacklist
▢ pushkontak - Push ke member grup
▢ setjedapush - Atur jeda push
▢ stoppush - Hentikan push
▢ jpmch - Blast ke channel
▢ savekontak - Simpan kontak grup
▢ savenomor - Simpan nomor
────────────────`;

      let teksOwner = `👑 *OWNER MENU* 👑
────────────────
▢ backup - Backup script bot
▢ resetdb - Reset database
▢ setthumbnail - Ganti thumbnail
▢ welcome on/off - Pesan welcome
▢ antilink on/off - Anti link grup
▢ autopromosi on/off - Auto promosi
▢ setpromosi - Set teks promosi
▢ resetpromosi - Reset promosi
▢ gconly on/off - Mode grup only
▢ pconly on/off - Mode PC only
▢ addlist - Tambah custom reply
▢ dellist - Hapus custom reply
▢ list - Lihat custom reply
▢ buatch - Buat channel WA
▢ listch - Lihat channel
▢ cekidch - Cek ID channel
────────────────`;

      let teksGroup = `👥 *GROUP MENU* 👥
────────────────
▢ kick - Keluarkan member
▢ add - Tambah member
▢ promote - Jadikan admin
▢ demote - Turunkan admin
▢ tagall - Tag semua member
▢ hidetag - Kirim hidden tag
▢ linkgc - Ambil link grup
▢ resetlinkgc - Reset link grup
▢ close - Tutup grup
▢ open - Buka grup
▢ leave - Keluar dari grup
────────────────`;

      let teksTools = `🔧 *TOOLS MENU* 🔧
────────────────
▢ tourl - Upload ke URL
▢ sticker - Buat stiker
▢ tiktok - Download TikTok
▢ igdl - Download IG
▢ ytmp3 - Download audio YT
▢ ytmp4 - Download video YT
▢ play - Play musik
▢ ai - Chat dengan AI
▢ rvo - Lihat view once
▢ aws - Upload ke AWS
────────────────`;

      let teksCpanelV1 = `📦 *CPANEL V1 (SELLER)* 📦
────────────────
▢ 1gb - Panel 1GB RAM
▢ 2gb - Panel 2GB RAM
▢ 3gb - Panel 3GB RAM
▢ 4gb - Panel 4GB RAM
▢ 5gb - Panel 5GB RAM
▢ 6gb - Panel 6GB RAM
▢ 7gb - Panel 7GB RAM
▢ 8gb - Panel 8GB RAM
▢ 9gb - Panel 9GB RAM
▢ 10gb - Panel 10GB RAM
▢ unlimited - Panel Unlimited
▢ listpanel - Lihat semua panel
▢ delpanel - Hapus panel
────────────────`;

      let teksCpanelV2 = `📡 *CPANEL V2 (OWNER)* 📡
────────────────
▢ 1gb-v2 - Panel 1GB RAM
▢ 2gb-v2 - Panel 2GB RAM
▢ 3gb-v2 - Panel 3GB RAM
▢ 4gb-v2 - Panel 4GB RAM
▢ 5gb-v2 - Panel 5GB RAM
▢ 6gb-v2 - Panel 6GB RAM
▢ 7gb-v2 - Panel 7GB RAM
▢ 8gb-v2 - Panel 8GB RAM
▢ 9gb-v2 - Panel 9GB RAM
▢ 10gb-v2 - Panel 10GB RAM
▢ unlimited-v2 - Panel Unlimited
▢ listpanel-v2 - Lihat semua panel
▢ delpanel-v2 - Hapus panel
▢ cadmin-v2 - Buat admin panel
▢ listadmin-v2 - List admin panel
▢ deladmin-v2 - Hapus admin panel
────────────────`;

      if (command == "mainmenu") teks = teksMain;
      else if (command == "storemenu") teks = teksStore;
      else if (command == "pushmenu") teks = teksPush;
      else if (command == "ownermenu") teks = teksOwner;
      else if (command == "groupmenu") teks = teksGroup;
      else if (command == "toolsmenu") teks = teksTools;
      else if (command == "cpanelv1") teks = teksCpanelV1;
      else if (command == "cpanelv2") teks = teksCpanelV2;
      else if (command == "allmenu") teks = teks + "\n" + teksMain + "\n\n" + teksStore + "\n\n" + teksPush + "\n\n" + teksGroup + "\n\n" + teksTools + "\n\n" + teksOwner + "\n\n" + teksCpanelV1 + "\n\n" + teksCpanelV2;
      
      global.imageMenu = global.imageMenu ? global.imageMenu : await prepareWAMessageMedia({ image: { url: global.thumbnail } }, { upload: sock.waUploadToServer });
      
      let msg = await generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              header: {
                ...global.imageMenu,
                hasMediaAttachment: true
              },
              body: { text: teks },
              footer: {
                text: `© ${global.ownerName} - ${global.botName}`
              },
              nativeFlowMessage: {
                buttons: [
                  {
                    name: "single_select",
                    buttonParamsJson: JSON.stringify({
                      title: "📋 LIST MENU",
                      sections: [{ title: `© Powered By ${global.ownerName}`, highlight_label: "PILIH MENU", rows: rowsMenu }]
                    })
                  },
                  {
                    name: 'cta_url',
                    buttonParamsJson: JSON.stringify({
                      display_text: "📞 CONTACT DEV",
                      url: global.linkOwner,
                      merchant_url: global.linkOwner
                    })
                  }
                ],
                messageParamsJson: JSON.stringify({
                  limited_time_offer: {
                    text: `${global.botName} - ${global.versionBot}`,
                    url: global.linkOwner,
                    copy_code: "1",
                    expiration_time: 0
                  }
                })
              },
              contextInfo: { 
                mentionedJid: [m.sender],
                forwardingScore: 999,
                isForwarded: true
              }
            }
          }
        }
      }, { userJid: m.sender, quoted: fakeQuoted.ai });

      await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      break;
    }

    // ===================== PING =====================
    case "ping": {
      const start = process.hrtime.bigint();
      const end = process.hrtime.bigint();
      const latency = Number(end - start) / 1e6;
      const uptime = runtime(process.uptime());
      const memUsed = (process.memoryUsage().rss / 1024 / 1024).toFixed(2);
      
      const teks = `🏓 *Pong!*\n\n▢ Latency: ${latency.toFixed(2)} ms\n▢ Uptime: ${uptime}\n▢ Memory: ${memUsed} MB`;
      
      let msg = await generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              body: { text: teks },
              nativeFlowMessage: {
                buttons: [
                  { 
                    name: "cta_copy",
                    buttonParamsJson: `{"display_text":"Copy Latency","copy_code":"${latency.toFixed(2)} ms"}`
                  }
                ]
              }
            }
          }
        }
      }, { userJid: m.sender, quoted: m });
      
      await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      break;
    }

    // ===================== WELCOME =====================
    case "welcome": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} on/off\n\nUntuk mengaktifkan/mematikan pesan welcome join/leave di grup.`);
      
      if (/on/i.test(text)) {
        global.db.welcome = true;
        await RefreshDb(global.db);
        return reply(`✅ *Welcome message* berhasil diaktifkan.\nBot akan mengirim pesan saat ada member join/leave.`);
      }
      if (/off/i.test(text)) {
        global.db.welcome = false;
        await RefreshDb(global.db);
        return reply(`❌ *Welcome message* berhasil dimatikan.`);
      }
      return reply(`📝 *Contoh:* ${cmd} on/off`);
    }

    // ===================== ANTILINK =====================
    case "antilink": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!m.isGroup) return reply("❌ Perintah ini hanya bisa digunakan di grup.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} on/off\n\nUntuk mengaktifkan/mematikan proteksi link invite WhatsApp di grup.`);
      
      if (/on/i.test(text)) {
        if (global.db.antilink.includes(m.chat)) return reply(`⚠️ Antilink sudah aktif di grup *${metadata.subject}*.`);
        global.db.antilink.push(m.chat);
        await RefreshDb(global.db);
        return reply(`✅ *Antilink* berhasil diaktifkan di grup *${metadata.subject}*.\nLink invite WhatsApp akan otomatis dihapus.`);
      }
      if (/off/i.test(text)) {
        if (!global.db.antilink.includes(m.chat)) return reply(`⚠️ Antilink tidak aktif di grup *${metadata.subject}*.`);
        let ind = global.db.antilink.indexOf(m.chat);
        global.db.antilink.splice(ind, 1);
        await RefreshDb(global.db);
        return reply(`❌ *Antilink* berhasil dimatikan di grup *${metadata.subject}*.`);
      }
      return reply(`📝 *Contoh:* ${cmd} on/off`);
    }

    // ===================== AUTOPROMOSI =====================
    case "autopromosi": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} on/off\n\nUntuk mengaktifkan/mematikan auto promosi di grup.`);
      
      if (/on/i.test(text)) {
        if (global.db.autopromosi?.status) return reply("⚠️ Autopromosi sudah aktif sebelumnya.");
        global.db.autopromosi.status = true;
        await RefreshDb(global.db);
        return reply(`✅ *Autopromosi* berhasil diaktifkan.\nBot akan mengirim pesan promosi di setiap grup.`);
      }
      if (/off/i.test(text)) {
        if (!global.db.autopromosi?.status) return reply("⚠️ Autopromosi belum aktif.");
        global.db.autopromosi.status = false;
        await RefreshDb(global.db);
        return reply(`❌ *Autopromosi* berhasil dimatikan.`);
      }
      return reply(`📝 *Contoh:* ${cmd} on/off`);
    }

    // ===================== SET PROMOSI =====================
    case "setpromosi": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text && !mime) return reply(`📝 *Contoh:* ${cmd} Teks promosi\nAtau reply foto dengan caption teks promosi.`);
      
      let imgPath = null;
      if (/image/.test(mime)) {
        const buffer = m.quoted ? await m.quoted.download() : await m.download();
        const url = await uploadImageBuffer(buffer);
        if (url) global.db.autopromosi.image = url;
      }
      
      global.db.autopromosi.text = text;
      await RefreshDb(global.db);
      
      return reply(`✅ *Promosi berhasil disimpan*\n\nTeks: ${text}\n${imgPath ? "Foto: Tersimpan" : ""}\n\nGunakan *.autopromosi on* untuk mengaktifkan.`);
    }

    // ===================== RESET PROMOSI =====================
    case "resetpromosi": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      global.db.autopromosi = { status: false, text: "", image: "" };
      await RefreshDb(global.db);
      return reply(`✅ *Reset promosi berhasil*\nSemua data promosi telah dihapus dan autopromosi dinonaktifkan.`);
    }

    // ===================== GROUP ONLY =====================
    case "grouponly":
    case "gconly": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} on/off\n\nMode grouponly: Bot hanya akan merespon di grup.`);
      
      if (/on/i.test(text)) {
        global.db.grouponly = true;
        await RefreshDb(global.db);
        return reply(`✅ *Group Only* berhasil diaktifkan.\nBot hanya akan merespon perintah di dalam grup.`);
      }
      if (/off/i.test(text)) {
        global.db.grouponly = false;
        await RefreshDb(global.db);
        return reply(`❌ *Group Only* berhasil dimatikan.\nBot akan merespon di semua chat.`);
      }
      return reply(`📝 *Contoh:* ${cmd} on/off`);
    }

    // ===================== PC ONLY =====================
    case "pconly": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} on/off\n\nMode pconly: Bot hanya akan merespon di private chat.`);
      
      if (/on/i.test(text)) {
        global.db.pconly = true;
        await RefreshDb(global.db);
        return reply(`✅ *PC Only* berhasil diaktifkan.\nBot hanya akan merespon perintah di private chat.`);
      }
      if (/off/i.test(text)) {
        global.db.pconly = false;
        await RefreshDb(global.db);
        return reply(`❌ *PC Only* berhasil dimatikan.\nBot akan merespon di semua chat.`);
      }
      return reply(`📝 *Contoh:* ${cmd} on/off`);
    }

    // ===================== STATUS BOT =====================
    case "statusbot":
    case "botstatus":
    case "status": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      const status = (val) => val ? "✅ Aktif" : "❌ Nonaktif";
      
      let teks = `📊 *STATUS BOT* 📊
─────────────────
▢ Welcome: ${status(global.db.welcome)}
▢ Antilink: ${status(global.db.antilink.length > 0)}
▢ Autopromosi: ${status(global.db.autopromosi?.status)}
▢ Group Only: ${status(global.db.grouponly)}
▢ PC Only: ${status(global.db.pconly)}
─────────────────
📝 *Custom List:* ${Object.keys(global.db.list || {}).length} terdaftar
🚫 *Blacklist JPM:* ${global.db.settings?.bljpm?.length || 0} grup
💰 *Total Script:* ${Object.keys(global.db.stock?.script || {}).length}
💳 *Transaksi:* ${global.db.transactions?.length || 0}
─────────────────`;
      
      return reply(teks);
    }

    // ===================== RESET DATABASE =====================
    case "resetdb": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      global.db = {
        welcome: true,
        antilink: [],
        autopromosi: { status: false, text: "", image: "" },
        grouponly: false,
        pconly: false,
        list: {},
        settings: { bljpm: [] },
        stock: { script: {} },
        transactions: [],
        users: {}
      };
      
      await RefreshDb(global.db);
      return reply(`✅ *Database berhasil direset ke default*\nSemua pengaturan telah dikembalikan ke awal.`);
    }

    // ===================== SET THUMBNAIL =====================
    case "setthumb":
    case "setimg":
    case "setthumbnail": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!/image/.test(mime)) return reply(`📝 Kirim atau reply foto dengan perintah ${cmd}`);
      
      const buffer = m.quoted ? await m.quoted.download() : await m.download();
      const media = await prepareWAMessageMedia({ image: buffer }, { upload: sock.waUploadToServer });
      global.imageMenu = media;
      await fs.writeFileSync("./thumbnail.json", JSON.stringify(media, null, 2));
      
      return reply(`✅ *Thumbnail menu berhasil diganti*`);
    }

    // ===================== ADD LIST =====================
    case "addlist": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      let key, list;
      if (text.includes("@")) {
        const split = text.split("@");
        key = split[0];
        list = split[1];
      } else {
        key = text;
        list = m.quoted?.text || "";
      }
      
      if (!key || !list) {
        return reply(`📝 *Format:* ${cmd} key@response\nAtau reply teks lalu ketik: ${cmd} key\n\n*Contoh:* ${cmd} hello@Halo juga!`);
      }
      
      key = key.toLowerCase();
      global.db.list[key] = {};
      
      let buffer = null;
      if (/image/.test(mime)) {
        buffer = m.quoted ? await m.quoted.download() : await m.download();
      }
      
      if (buffer) {
        const url = await uploadImageBuffer(buffer);
        if (url) global.db.list[key].image = url;
      }
      
      global.db.list[key].response = list;
      await RefreshDb(global.db);
      
      return reply(`✅ *Berhasil menambah custom reply*\nKey: ${key}\nResponse: ${list}\n${buffer ? "Dengan foto ✅" : ""}`);
    }

    // ===================== DELETE LIST =====================
    case "dellist": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Format:* ${cmd} key\n\n*Contoh:* ${cmd} hello\nAtau ${cmd} all untuk hapus semua.`);
      
      const key = text.toLowerCase();
      if (key == "all") {
        global.db.list = {};
        await RefreshDb(global.db);
        return reply(`✅ *Berhasil menghapus semua* custom reply (${Object.keys(global.db.list).length} terhapus).`);
      }
      
      if (!global.db.list || !global.db.list[key]) return reply(`❌ Key *${key}* tidak ditemukan.`);
      
      delete global.db.list[key];
      await RefreshDb(global.db);
      return reply(`✅ *Berhasil menghapus* custom reply dengan key: ${key}`);
    }

    // ===================== LIST SEMUA =====================
    case "list": {
      if (!global.db.list || Object.keys(global.db.list).length === 0) {
        return reply("📭 *Belum ada custom reply yang tersimpan*\n\nGunakan *.addlist* untuk menambahkan.");
      }
      
      const teks = Object.keys(global.db.list)
        .map((v, i) => `${i + 1}. ${v} -> ${global.db.list[v].response.substring(0, 30)}${global.db.list[v].response.length > 30 ? "..." : ""}`)
        .join("\n");
      
      let msg = await generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              body: { text: `📋 *DAFTAR CUSTOM REPLY*\n────────────────\n${teks}\n────────────────\nTotal: ${Object.keys(global.db.list).length} list` },
              nativeFlowMessage: {
                buttons: [
                  { 
                    name: "cta_copy",
                    buttonParamsJson: `{"display_text":"Copy List","copy_code":"${teks}"}`
                  }
                ]
              }
            }
          }
        }
      }, { userJid: m.sender, quoted: m });
      
      await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      break;
    }

    // ===================== SAVE NOMOR =====================
    case "savenomor": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      let nomor, nama;
      
      if (m.isGroup) {
        if (!text) return reply(`📝 *Contoh penggunaan di grup:*\n${cmd} @tag|nama\nAtau reply target dengan: ${cmd} nama`);
        
        if (m.mentionedJid?.[0]) {
          nomor = m.mentionedJid[0];
          nama = text.split("|")[1]?.trim();
          if (!nama) return reply(`📝 Harap tulis nama setelah "|"\n*Contoh:* ${cmd} @tag|nama`);
        } else if (m.quoted) {
          nomor = m.quoted.sender;
          nama = text.trim();
        } else if (/^\d+$/.test(text.split("|")[0])) {
          nomor = text.split("|")[0].replace(/[^0-9]/g, "") + "@s.whatsapp.net";
          nama = text.split("|")[1]?.trim();
          if (!nama) return reply(`📝 Harap tulis nama setelah "|"\n*Contoh:* ${cmd} 628xxxx|nama`);
        } else {
          return reply(`📝 *Contoh penggunaan di grup:*\n${cmd} @tag|nama\nAtau reply target dengan: ${cmd} nama`);
        }
      } else {
        if (!text) return reply(`📝 *Contoh penggunaan di private:*\n${cmd} nama`);
        nomor = m.chat;
        nama = text.trim();
      }
      
      const contactAction = {
        "fullName": nama,
        "lidJid": nomor,
        "saveOnPrimaryAddressbook": true
      };
      
      await sock.addOrEditContact(nomor, contactAction);
      return reply(`✅ *Berhasil menyimpan kontak*\n\n▢ Nomor: ${nomor.split("@")[0]}\n▢ Nama: ${nama}`);
    }

    // ===================== SAVE KONTAK GRUP =====================
    case "savekontak": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} NamaKontak\n\nNama akan digunakan untuk semua kontak yang disimpan.`);
      
      global.namakontak = text;
      const a = await sock.groupFetchAllParticipating();
      
      if (Object.keys(a).length < 1) return reply("❌ Tidak ada grup chat.");
      
      const rows = Object.values(a).map(grup => ({
        title: grup.subject || "Unknown",
        description: `👥 Total Member: ${grup.participants.length}`,
        id: `.savekontak-response ${grup.id}`
      }));
      
      await sock.sendMessage(m.chat, {
        buttons: [{
          buttonId: 'action',
          buttonText: { displayText: 'Pilih Grup' },
          type: 4,
          nativeFlowInfo: {
            name: 'single_select',
            paramsJson: JSON.stringify({
              title: '📁 Pilih Grup',
              sections: [{ title: `© Powered By ${global.ownerName}`, rows: rows }]
            })
          }
        }],
        headerType: 1,
        viewOnce: true,
        text: `📁 *Pilih Target Grup*\nNama kontak: *${text}*\n\nPilih grup untuk menyimpan semua member ke file VCF.`
      }, { quoted: m });
      break;
    }

    case "savekontak-response": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!global.namakontak) return reply("❌ Data nama tidak ditemukan! Silahkan ketik *.savekontak* namakontak terlebih dahulu.");
      
      try {
        const storageDir = path.join(__dirname, '../storage');
        if (!fs.existsSync(storageDir)) fs.mkdirSync(storageDir, { recursive: true });
        
        const res = await sock.groupMetadata(text);
        const members = res.participants
          .map(v => v.id || v.jid)
          .filter(id => id && id !== m.botNumber && id.split("@")[0] !== global.owner);
        
        if (!members.length) return reply("❌ Tidak ada kontak yang bisa disimpan.");
        
        const vcardContent = members.map(contact => {
          const phone = contact.split("@")[0];
          return [
            "BEGIN:VCARD",
            "VERSION:3.0",
            `FN:${global.namakontak} - ${phone}`,
            `TEL;type=CELL;type=VOICE;waid=${phone}:+${phone}`,
            "END:VCARD",
            ""
          ].join("\n");
        }).join("");
        
        const vcfPath = path.join(storageDir, `contacts_${Date.now()}.vcf`);
        fs.writeFileSync(vcfPath, vcardContent, "utf8");
        
        if (m.chat !== m.sender) {
          await reply(`✅ Berhasil membuat file kontak dari grup *${res.subject}*\nTotal ${members.length} kontak\n\nFile VCF telah dikirim ke private chat.`);
        }
        
        await sock.sendMessage(m.sender, {
          document: fs.readFileSync(vcfPath),
          fileName: `kontak_${res.subject}.vcf`,
          caption: `📁 *File Kontak Grup*\n\nGrup: ${res.subject}\nTotal: ${members.length} kontak\nNama: ${global.namakontak}\n\n_Dibuat pada: ${tanggal(Date.now())}_`,
          mimetype: "text/vcard",
        }, { quoted: fakeQuoted.ai });
        
        fs.unlinkSync(vcfPath);
        delete global.namakontak;
        
      } catch (err) {
        console.error(err);
        reply("❌ Terjadi kesalahan saat menyimpan kontak:\n" + err.toString());
      }
      break;
    }

    // ===================== KICK / KIK =====================
    case "kick":
    case "kik": {
      if (!m.isGroup) return reply("❌ Perintah ini hanya bisa digunakan di grup.");
      if (!isOwner && !m.isAdmin) return reply("❌ Perintah ini hanya untuk admin grup.");
      if (!m.isBotAdmin) return reply("❌ Bot harus menjadi admin grup terlebih dahulu.");
      
      let target;
      if (m.mentionedJid?.[0]) {
        target = m.mentionedJid[0];
      } else if (m.quoted?.sender) {
        target = m.quoted.sender;
      } else if (text) {
        const cleaned = text.replace(/[^0-9]/g, "");
        if (cleaned) target = cleaned + "@s.whatsapp.net";
      }
      
      if (!target) return reply(`📝 *Contoh:* ${cmd} @tag\nAtau reply pesan target dengan ${cmd}`);
      if (target === m.botNumber) return reply("❌ Tidak bisa mengeluarkan bot sendiri.");
      if (target === m.sender && !isOwner) return reply("❌ Tidak bisa mengeluarkan diri sendiri.");
      
      try {
        await sock.groupParticipantsUpdate(m.chat, [target], "remove");
        return reply(`✅ *Berhasil mengeluarkan anggota*`);
      } catch (err) {
        console.error("Kick error:", err);
        return reply("❌ Gagal mengeluarkan anggota. Cek hak akses bot.");
      }
    }

    // ===================== CREATE CHANNEL =====================
    case "buatch":
    case "createch": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} Nama Channel\n\nMembuat channel WhatsApp baru.`);
      
      try {
        const { id, invite, name } = await sock.newsletterCreate(text);
        const result = `✅ *Channel WhatsApp Berhasil Dibuat*\n\n📌 ID: ${id}\n📌 Nama: ${name}\n🔗 Link: https://whatsapp.com/channel/${invite}`;
        
        let msg = await generateWAMessageFromContent(m.chat, {
          viewOnceMessage: {
            message: {
              interactiveMessage: {
                body: { text: result },
                nativeFlowMessage: {
                  buttons: [
                    { 
                      name: "cta_copy",
                      buttonParamsJson: `{"display_text":"Copy Channel ID","copy_code":"${id}"}`
                    },
                    { 
                      name: "cta_url",
                      buttonParamsJson: `{"display_text":"Buka Channel","url":"https://whatsapp.com/channel/${invite}"}`
                    }
                  ]
                }
              }
            }
          }
        }, { userJid: m.sender, quoted: m });
        
        await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      } catch (err) {
        console.error(err);
        reply("❌ Gagal membuat channel.");
      }
      break;
    }

    // ===================== LIST CHANNEL =====================
    case "listch":
    case "listchannel": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      const channels = await sock.newsletterFetchAllParticipating();
      const channelList = Object.values(channels);
      
      if (channelList.length === 0) return reply("📭 *Tidak ada channel yang diikuti.*");
      
      let teks = `📡 *DAFTAR CHANNEL WHATSAPP*\n────────────────\nTotal: ${channelList.length} channel\n`;
      for (const ch of channelList) {
        teks += `\n📌 *${ch.name}*\n▢ ID: ${ch.id}\n▢ Pengikut: ${toRupiah(ch.subscribers)}\n▢ Link: whatsapp.com/channel/${ch.invite}\n────────────────\n`;
      }
      
      let msg = await generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              body: { text: teks.substring(0, 2000) },
              nativeFlowMessage: {
                buttons: [
                  { 
                    name: "cta_copy",
                    buttonParamsJson: `{"display_text":"Copy List","copy_code":"${teks}"}`
                  }
                ]
              }
            }
          }
        }
      }, { userJid: m.sender, quoted: m });
      
      await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      break;
    }

    // ===================== CEK ID CHANNEL =====================
    case "cekidch":
    case "idch":
    case "stalkch": {
      if (!text) return reply(`📝 *Contoh:* ${cmd} https://whatsapp.com/channel/xxx`);
      if (!text.includes("https://whatsapp.com/channel/") && !text.includes("@newsletter")) {
        return reply("❌ Link channel tidak valid.");
      }
      
      let result = text.trim();
      let opsi = "jid";
      if (text.includes("https://whatsapp.com/channel/")) {
        result = text.split("https://whatsapp.com/channel/")[1];
        opsi = "invite";
      }
      
      try {
        const res = await sock.newsletterMetadata(opsi, result);
        const teks = `📡 *INFORMASI CHANNEL*\n────────────────\n📌 Nama: ${res.name}\n👥 Pengikut: ${toRupiah(res.subscribers)}\n🆔 ID: ${res.id}\n🔗 Link: https://whatsapp.com/channel/${res.invite}`;
        
        let msg = await generateWAMessageFromContent(m.chat, {
          viewOnceMessage: {
            message: {
              interactiveMessage: {
                body: { text: teks },
                nativeFlowMessage: {
                  buttons: [
                    { 
                      name: "cta_copy",
                      buttonParamsJson: `{"display_text":"Copy Channel ID","copy_code":"${res.id}"}`
                    },
                    { 
                      name: "cta_url",
                      buttonParamsJson: `{"display_text":"Buka Channel","url":"https://whatsapp.com/channel/${res.invite}"}`
                    }
                  ]
                }
              }
            }
          }
        }, { userJid: m.sender, quoted: m });
        
        await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      } catch (err) {
        console.error(err);
        reply("❌ Gagal mengambil informasi channel.");
      }
      break;
    }

    // ===================== JPM CHANNEL =====================
    case "jpmch":
    case "blastch": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text && !mime) return reply(`📝 *Contoh:* ${cmd} pesan yang ingin dikirim\nBisa dengan foto juga.`);
      
      let mediaPath = null;
      if (/image/.test(mime)) {
        mediaPath = m.quoted ? await m.quoted.download() : await m.download();
      }
      
      const channels = await sock.newsletterFetchAllParticipating();
      const channelList = Object.keys(channels);
      
      if (channelList.length === 0) return reply("📭 *Tidak ada channel yang diikuti.*");
      
      await reply(`🚀 *Memproses JPM Channel*\nTotal Channel: ${channelList.length}\nTipe: ${mediaPath ? "Teks & Foto" : "Teks"}`);
      
      let success = 0;
      for (const chId of channelList) {
        try {
          if (mediaPath) {
            await sock.sendMessage(chId, {
              image: mediaPath,
              caption: text
            });
          } else {
            await sock.sendMessage(chId, { text });
          }
          success++;
        } catch (err) {
          console.error(`Gagal kirim ke channel ${chId}:`, err);
        }
        await sleep(3000);
      }
      
      await reply(`✅ *JPM Channel Selesai*\n\n📊 Statistik:\n▢ Berhasil: ${success}\n▢ Gagal: ${channelList.length - success}\n▢ Total: ${channelList.length}`);
      break;
    }

    // ===================== TOURL =====================
    case "url":
    case "tourl": {
      if (!/image/.test(mime)) return reply(`📝 Kirim atau reply foto dengan ketik *${cmd}*`);
      
      try {
        const buffer = m.quoted ? await m.quoted.download() : await m.download();
        const directLink = await uploadImageBuffer(buffer);
        
        let msg = await generateWAMessageFromContent(m.chat, {
          viewOnceMessage: {
            message: {
              interactiveMessage: {
                body: { text: `✅ *Upload Berhasil*\n\n🔗 URL: ${directLink}` },
                nativeFlowMessage: {
                  buttons: [
                    { 
                      name: "cta_copy",
                      buttonParamsJson: `{"display_text":"Copy URL","copy_code":"${directLink}"}`
                    }
                  ]
                }
              }
            }
          }
        }, { userJid: m.sender, quoted: m });
        
        await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
      } catch (err) {
        console.error("Tourl Error:", err);
        reply("❌ Terjadi kesalahan saat mengubah media menjadi URL.");
      }
      break;
    }

    // ===================== STICKER =====================
    case "sticker":
    case "stiker":
    case "sgif":
    case "s": {
      if (!/image|video/.test(mime)) return reply(`📝 *Contoh:* ${cmd} dengan kirim atau reply image/video`);
      if (/video/.test(mime) && (quoted?.seconds || 0) > 15) return reply("❌ Durasi video maksimal 15 detik!");
      
      try {
        const media = m.quoted ? await m.quoted.download() : await m.download();
        await sock.sendSticker(m.chat, media, m, { packname: global.namaOwner });
      } catch (err) {
        console.log(err);
        reply("❌ Gagal convert gambar ke stiker.");
      }
      break;
    }

    // ===================== TIKTOK DOWNLOADER =====================
    case "tt":
    case "tiktok":
    case "ttdl": {
      if (!text) return reply(`📝 *Contoh:* ${cmd} https://vt.tiktok.com/xxx/`);
      if (!text.startsWith("https://")) return reply(`📝 *Contoh:* ${cmd} https://vt.tiktok.com/xxx/`);
      
      await reply("⏳ *Mendownload data TikTok...*");
      
      try {
        const res = await global.tiktok(text);
        if (!res.data) return reply("❌ Error! Data result tidak ditemukan.");
        
        if (res.data.images && res.data.images.length !== 0) {
          let album = [];
          for (let i of res.data.images) {
            album.push({ image: { url: i }, caption: "📱 TikTok Slide Downloader ✅" });
          }
          await sock.sendMessage(m.chat, { album: album }, { quoted: m });
        } else {
          await sock.sendMessage(m.chat, { 
            video: { url: res.data.hdplay || res.data.play }, 
            caption: "📱 TikTok Downloader ✅" 
          }, { quoted: m });
        }
        
        if (res.data.music) {
          await sock.sendMessage(m.chat, { 
            audio: { url: res.data.music }, 
            mimetype: "audio/mpeg", 
            ptt: false 
          }, { quoted: m });
        }
      } catch (err) {
        console.error(err);
        reply("❌ Terjadi kesalahan saat mendownload TikTok.");
      }
      break;
    }

    // ===================== INSTAGRAM DOWNLOADER =====================
    case "igdl":
    case "instagram":
    case "ig": {
      if (!text) return reply(`📝 *Contoh:* ${cmd} https://www.instagram.com/reel/xxx`);
      if (!/instagram\.com/.test(text)) return reply(`📝 *Contoh:* ${cmd} https://www.instagram.com/reel/xxx`);
      
      await reply("⏳ *Mendownload Instagram...*");
      
      try {
        const data = await fetchJson(`https://skyzopedia-api.vercel.app/download/instagram?apikey=skyy&url=${text}`).then(res => res.result);
        
        if (!data[0]?.url_download) return reply("❌ Error! Data Instagram tidak ditemukan.");
        
        const album = [];
        for (let i of data) {
          if (/Video/.test(i.kualitas)) {
            await sock.sendMessage(m.chat, {
              video: { url: i.url_download },
              caption: "📷 Instagram Downloader ✅",
              mimetype: "video/mp4"
            }, { quoted: m });
          } else {
            album.push({ image: { url: i.url_download }, caption: "📷 Instagram Downloader ✅" });
          }
        }
        
        if (album.length > 0) await sock.sendAlbum(m.chat, { albumMessage: album }, m);
      } catch (err) {
        console.log(err);
        reply("❌ Terjadi kesalahan saat mengambil video Instagram.");
      }
      break;
    }

    // ===================== PUSH KONTAK =====================
    case "pushkontak":
    case "puskontak": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} pesan yang ingin dikirim\n\nContoh: ${cmd} Halo semua, ada promo menarik nih!`);
      
      global.textpushkontak = text;
      const a = await sock.groupFetchAllParticipating();
      if (!a || !Object.keys(a).length) return reply("❌ Tidak ada grup yang terdaftar.");
      
      global.dataAllGrup = a;
      const rows = Object.values(a).map(grup => ({
        title: grup.subject || "Unknown Group",
        description: `👥 Total Member: ${grup.participants.length} orang`,
        id: `.pushkontak-response ${grup.id}`
      }));
      
      return sock.sendMessage(m.chat, {
        text: `📢 *PUSH KONTAK BROADCAST*\n\nPilih target grup untuk mengirim pesan:\n\n📝 *Pesan:* ${text.substring(0, 50)}${text.length > 50 ? '...' : ''}`,
        buttons: [{
          buttonId: "select_push_group",
          buttonText: { displayText: "📤 Pilih Target Grup" },
          type: 4,
          nativeFlowInfo: {
            name: "single_select",
            paramsJson: JSON.stringify({
              title: "📢 Pilih Target Grup",
              sections: [{ rows }]
            })
          }
        }],
        headerType: 1,
        viewOnce: true,
        contextInfo: { mentionedJid: [m.sender], isForwarded: true }
      }, { quoted: m });
    }

    case "pushkontak-response": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!global.textpushkontak || !global.dataAllGrup) {
        return reply("❌ Data pushkontak tidak ditemukan!\nSilahkan ketik *.pushkontak* [pesan] terlebih dahulu.");
      }
      
      const groupId = text;
      const grupData = global.dataAllGrup[groupId];
      if (!grupData) return reply("❌ Grup tidak ditemukan!");
      
      const pesan = global.textpushkontak;
      const members = grupData.participants.map(p => p.jid || p.id).filter(id => id !== m.botNumber);
      
      if (members.length === 0) return reply("❌ Tidak ada member yang bisa dikirimi pesan.");
      
      global.statusPushkontak = true;
      await reply(`🚀 *Memulai push kontak*\nTarget: ${grupData.subject}\nTotal: ${members.length} member\n\n_Proses mengirim pesan..._`);
      
      const msg = await generateWAMessageFromContent(m.sender, {
        extendedTextMessage: {
          text: pesan,
          contextInfo: {
            mentionedJid: [m.sender],
            isForwarded: true,
            forwardingScore: 999,
            externalAdReply: {
              title: global.botName || "Bot WhatsApp",
              body: "Pesan Broadcast",
              thumbnailUrl: global.thumbnail || "",
              sourceUrl: "",
              mediaType: 1,
              renderLargerThumbnail: true
            }
          }
        }
      }, { userJid: m.sender });
      
      let success = 0;
      let failed = 0;
      const jeda = global.jedaPushkontak || 2000;
      
      for (const member of members) {
        if (!global.statusPushkontak) break;
        try {
          await sock.relayMessage(member, msg.message, { messageId: msg.key.id });
          success++;
          if (success % 10 === 0) await reply(`📤 Progress: ${success}/${members.length} terkirim...`);
          await sleep(jeda);
        } catch (err) {
          failed++;
          console.error(`Gagal kirim ke ${member}:`, err.message);
        }
      }
      
      delete global.textpushkontak;
      delete global.dataAllGrup;
      global.statusPushkontak = false;
      
      const resultMsg = `✅ *PUSH KONTAK SELESAI!*\n\n📊 *Statistik*\n▢ Target: ${grupData.subject}\n▢ Total: ${members.length}\n▢ Berhasil: ${success} ✅\n▢ Gagal: ${failed} ❌\n▢ Waktu: ${tanggal(Date.now())}`;
      return reply(resultMsg);
    }

    // ===================== STOP PUSH =====================
    case "stoppush": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!global.statusPushkontak) return reply("⚠️ Tidak ada pushkontak yang sedang berjalan!");
      global.statusPushkontak = false;
      return reply(`✅ *Pushkontak berhasil dihentikan*`);
    }

    // ===================== SET JEDA PUSH =====================
    case "setjedapush": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return reply(`📝 *Contoh:* ${cmd} 3000\n\nJeda dalam miliseconds (default: 2000ms)`);
      
      const jeda = parseInt(text);
      if (isNaN(jeda) || jeda < 1000) return reply("❌ Jeda minimal 1000ms (1 detik) untuk menghindari spam!");
      
      global.jedaPushkontak = jeda;
      return reply(`✅ *Jeda push kontak* diatur ke *${jeda}ms* (${jeda/1000} detik)`);
    }

    // ===================== BLACKLIST JPM =====================
    case "bljpm":
    case "bl": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      if (!text) {
        const a = await sock.groupFetchAllParticipating();
        if (Object.keys(a).length < 1) return reply("❌ Tidak ada grup chat.");
        
        const rows = Object.values(a).map(grup => ({
          title: grup.subject || "Unknown",
          description: `ID - ${grup.id}`,
          id: `.bljpm ${grup.id}|${grup.subject}`
        }));
        
        return sock.sendMessage(m.chat, {
          buttons: [{
            buttonId: 'action',
            buttonText: { displayText: 'Pilih Grup' },
            type: 4,
            nativeFlowInfo: {
              name: 'single_select',
              paramsJson: JSON.stringify({
                title: '🚫 Blacklist JPM',
                sections: [{ title: `Pilih Grup Untuk Diblacklist`, rows: rows }]
              })
            }
          }],
          headerType: 1,
          viewOnce: true,
          text: `\n🚫 *Pilih Grup Untuk Diblacklist*\nGrup yang diblacklist tidak akan menerima JPM.`
        }, { quoted: m });
      }
      
      let [id, name] = text.split("|");
      if (!id || !name) return;
      if (!global.db.settings.bljpm) global.db.settings.bljpm = [];
      if (global.db.settings.bljpm.includes(id)) return reply(`⚠️ Grup *${name}* sudah terdaftar dalam Blacklist JPM!`);
      
      global.db.settings.bljpm.push(id);
      await RefreshDb(global.db);
      return reply(`✅ *${name}* berhasil ditambahkan ke Blacklist JPM.\nGrup ini tidak akan menerima pesan JPM.`);
    }

    // ===================== DELETE BLACKLIST JPM =====================
    case "delbl":
    case "delbljpm": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!global.db.settings.bljpm || global.db.settings.bljpm.length < 1) return reply("📭 Tidak ada data blacklist grup.");
      
      const groups = await sock.groupFetchAllParticipating();
      let rows = [{ title: "🗑️ Hapus Semua", description: "Hapus semua grup dari blacklist", id: `.delbl-response all` }];
      
      for (let id of global.db.settings.bljpm) {
        let name = "Unknown";
        let grup = Object.values(groups).find(g => g.id === id);
        if (grup) name = grup.subject || "Unknown";
        rows.push({ title: name, description: `ID - ${id}`, id: `.delbl-response ${id}|${name}` });
      }
      
      let msg = await generateWAMessageFromContent(m.chat, {
        viewOnceMessage: {
          message: {
            interactiveMessage: {
              body: { text: `🗑️ *HAPUS BLACKLIST JPM*\n\nTotal Blacklist: ${global.db.settings.bljpm.length}\nPilih grup untuk dihapus dari blacklist.` },
              nativeFlowMessage: {
                buttons: [{
                  name: "single_select",
                  buttonParamsJson: JSON.stringify({
                    title: "Daftar Blacklist Grup",
                    sections: [{ title: "Blacklist Terdaftar", rows: rows }]
                  })
                }]
              }
            }
          }
        }
      }, { userJid: m.sender, quoted: m });
      
      await sock.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
    }

    case "delbl-response": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text) return;
      
      if (text === "all") {
        global.db.settings.bljpm = [];
        await RefreshDb(global.db);
        return reply("✅ *Semua data blacklist grup berhasil dihapus.*");
      }
      
      if (text.includes("|")) {
        const [id, grupName] = text.split("|");
        if (!global.db.settings.bljpm.includes(id)) return reply(`⚠️ Grup *${grupName}* tidak ada dalam blacklist.`);
        
        global.db.settings.bljpm = global.db.settings.bljpm.filter(g => g !== id);
        await RefreshDb(global.db);
        return reply(`✅ *${grupName}* berhasil dihapus dari blacklist.`);
      }
    }

    // ===================== JPM (JABLAY PM) =====================
    case "jasher":
    case "jpm":
    case "jaser": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text && !mime) return reply(`📝 *Contoh:* ${cmd} pesan yang ingin dikirim\nBisa dengan foto juga.`);
      
      let mediaPath = null;
      if (/image/.test(mime)) {
        mediaPath = m.quoted ? await m.quoted.download() : await m.download();
      }
      
      const allGroups = await sock.groupFetchAllParticipating();
      const groupIds = Object.keys(allGroups);
      let success = 0, fail = 0, bl = 0;
      
      await reply(`🚀 *Memproses JPM*\nTipe: ${mediaPath ? "Teks & Foto" : "Teks"}\nTotal Grup: ${groupIds.length}\nJeda: 4 detik/grup`);
      
      for (const id of groupIds) {
        if (global.db.settings.bljpm && global.db.settings.bljpm.includes(id)) {
          bl++;
          continue;
        }
        try {
          if (mediaPath) {
            await sock.sendMessage(id, { image: mediaPath, caption: text });
          } else {
            await sock.sendMessage(id, { text }, { quoted: fakeQuoted.ai });
          }
          success++;
        } catch (e) {
          fail++;
          console.error(`Gagal kirim ke ${id}:`, e);
        }
        await sleep(4000);
      }
      
      await sock.sendMessage(m.chat, {
        text: `✅ *JPM SELESAI*\n\n📊 Statistik:\n▢ Berhasil: ${success}\n▢ Gagal: ${fail}\n▢ Blacklist: ${bl}\n▢ Total Grup: ${groupIds.length}`
      }, { quoted: m });
    }

    // ===================== ADD SCRIPT (OWNER) =====================
    case "addscript": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      if (!text && !m.quoted) return reply(`📝 *Format:* nama|harga|desc\n\n*Contoh:* ${cmd} Bot|2000|Script bot WhatsApp\nDengan Reply file ZIP.`);
      
      let scriptName, price, desc;
      if (text.includes("|")) {
        [scriptName, price, desc] = text.split("|");
      } else if (m.quoted && m.quoted.text) {
        if (!m.quoted.text.includes("|")) return reply(`📝 *Format:* nama|harga|desc\n\n*Contoh:* ${cmd} Bot|2000|Script bot WhatsApp`);
        [scriptName, price, desc] = m.quoted.text.split("|");
      }
      
      if (!scriptName || !price || !desc) return reply(`📝 *Format:* nama|harga|desc\n\n*Contoh:* ${cmd} Bot|2000|Script bot WhatsApp`);
      if (!mime || !mime.includes("zip")) return reply("❌ Format file wajib ZIP!");
      
      try {
        const buffer = await m.quoted.download();
        const fileName = `${scriptName.trim().replace(/\s+/g, '_')}_${Date.now()}.zip`;
        const scriptsDir = path.join(__dirname, 'scripts');
        if (!fs.existsSync(scriptsDir)) fs.mkdirSync(scriptsDir, { recursive: true });
        
        fs.writeFileSync(path.join(scriptsDir, fileName), buffer);
        const scriptItem = addStockScript(scriptName.trim(), parseInt(price), fileName, desc);
        
        return reply(`✅ *Script berhasil ditambahkan!*\n\n📜 Nama: ${scriptItem.name}\n💰 Harga: Rp${toRupiah(scriptItem.price)}\n🆔 ID: ${scriptItem.id}\n📝 Deskripsi: ${desc}`);
      } catch (err) {
        console.error(err);
        return reply("❌ Gagal menambahkan script.");
      }
    }

    // ===================== GET SCRIPT (OWNER) =====================
    case "getscript": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      const scripts = getStockScript();
      const scriptList = Object.values(scripts);
      if (scriptList.length === 0) return reply("📭 Belum ada script.");
      
      const rows = scriptList.map(script => ({
        title: `📜 ${script.name}`,
        description: `Rp${toRupiah(script.price)} | ${script.sold ? 'Terjual' : 'Tersedia'}`,
        id: `.getscript-detail ${script.id}`
      }));
      
      return sock.sendMessage(m.chat, {
        text: `📦 *DAFTAR SCRIPT*\nTotal: ${scriptList.length} script\nPilih untuk melihat detail:`,
        buttons: [{
          buttonId: "select_script_view",
          buttonText: { displayText: "Pilih Script" },
          type: 4,
          nativeFlowInfo: {
            name: "single_select",
            paramsJson: JSON.stringify({
              title: "Lihat Script",
              sections: [{ rows }]
            })
          }
        }],
        headerType: 1,
        viewOnce: true
      }, { quoted: m });
    }

    case "getscript-detail": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      const script = getStockScript(text);
      if (!script) return reply("❌ Script tidak ditemukan.");
      
      let msg = `📜 *DETAIL SCRIPT*\n────────────────\n🆔 ID: ${script.id}\n📌 Nama: ${script.name}\n💰 Harga: Rp${toRupiah(script.price)}\n📁 File: ${script.file}\n📝 Deskripsi: ${script.desc}\n────────────────\n📊 Status: ${script.sold ? 'Terjual' : 'Tersedia'}\n📅 Ditambahkan: ${new Date(script.date).toLocaleString()}`;
      if (script.soldDate) msg += `\n📅 Terjual: ${new Date(script.soldDate).toLocaleString()}`;
      
      return reply(msg);
    }

    // ===================== DELETE SCRIPT (OWNER) =====================
    case "delscript": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      const scripts = getAvailableStockScript();
      const scriptList = Object.values(scripts);
      if (scriptList.length === 0) return reply("📭 Tidak ada script tersedia untuk dihapus.");
      
      const rows = scriptList.map(script => ({
        title: `📜 ${script.name}`,
        description: `Rp${toRupiah(script.price)}`,
        id: `.delscript-confirm ${script.id}`
      }));
      
      return sock.sendMessage(m.chat, {
        text: `🗑️ *HAPUS SCRIPT*\nPilih script yang akan dihapus:`,
        buttons: [{
          buttonId: "select_del_script",
          buttonText: { displayText: "Hapus Script" },
          type: 4,
          nativeFlowInfo: {
            name: "single_select",
            paramsJson: JSON.stringify({
              title: "Hapus Script",
              sections: [{ rows }]
            })
          }
        }],
        headerType: 1,
        viewOnce: true
      }, { quoted: m });
    }

    case "delscript-confirm": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      const success = deleteStockScript(text);
      return reply(success ? "✅ Script berhasil dihapus." : "❌ Gagal menghapus script.");
    }

    // ===================== BUY SCRIPT =====================
    case "buyscript":
    case "beliscript": {
      if (dbTransaksi[m.sender]) return reply("⏳ Masih ada transaksi aktif.\nKetik *.batalbeli* untuk membatalkan.");
      
      const scripts = getAvailableStockScript();
      const scriptList = Object.values(scripts);
      if (scriptList.length === 0) return reply("📭 Maaf, stock script sedang kosong.");
      
      const rows = scriptList.map(script => ({
        title: `📜 ${script.name}`,
        description: `Rp${toRupiah(script.price)}`,
        id: `.buyscript-confirm ${script.id}`
      }));
      
      return sock.sendMessage(m.chat, {
        text: `📦 *BELI SCRIPT*\nSilakan pilih script yang ingin dibeli:`,
        buttons: [{
          buttonId: "select_script",
          buttonText: { displayText: "Pilih Script" },
          type: 4,
          nativeFlowInfo: {
            name: "single_select",
            paramsJson: JSON.stringify({
              title: "Pilih Script",
              sections: [{ rows }]
            })
          }
        }],
        headerType: 1,
        viewOnce: true
      }, { quoted: m });
    }

    case "buyscript-confirm": {
      if (dbTransaksi[m.sender]) return reply("⏳ Masih ada transaksi aktif.");
      
      const script = getStockScript(text);
      if (!script || script.sold) return reply("❌ Script tidak ditemukan atau sudah terjual.");
      
      try {
        const paymentType = global.paymentMode || "orderkuota";
        const price = script.price + (global.generateRandomNumber ? global.generateRandomNumber(110, 250) : 150);
        const payment = await paymentGateway.createPayment(paymentType, price, config);
        
        const infoMsg = `🧾 *INFORMASI PEMBAYARAN*\n────────────────\n🆔 ID Transaksi: ${payment.orderId}\n💰 Total: Rp${toRupiah(payment.amount)}\n⏰ Expired: 10 menit\n\n📦 *PRODUK*\n📜 Script: ${script.name}\n📝 Deskripsi: ${script.desc}\n────────────────\n⚠️ *PENTING*\nScan QRIS sebelum expired!\nPembayaran tidak dapat direfund.`;
        
        let msgQr;
        if (payment.qris.startsWith("http")) {
          msgQr = await sock.sendMessage(m.chat, {
            image: { url: payment.qris },
            caption: infoMsg,
            buttons: [{ buttonId: ".batalbeli", buttonText: { displayText: "Batalkan" }, type: 1 }],
            headerType: 4,
            viewOnce: true
          }, { quoted: null });
        } else {
          msgQr = await sock.sendMessage(m.chat, {
            image: fs.readFileSync(payment.qris),
            caption: infoMsg,
            buttons: [{ buttonId: ".batalbeli", buttonText: { displayText: "Batalkan" }, type: 1 }],
            headerType: 4,
            viewOnce: true
          }, { quoted: m });
          if (fs.existsSync(payment.qris)) fs.unlinkSync(payment.qris);
        }
        
        dbTransaksi[m.sender] = {
          msg: msgQr, chat: m.sender, chatId: m.chat, orderId: payment.orderId,
          amount: payment.amount.toString(), paymentType, scriptId: script.id,
          scriptData: script, type: "script", status: true,
          exp: setTimeout(async () => {
            if (dbTransaksi[m.sender]?.status) {
              await sock.sendMessage(dbTransaksi[m.sender].chatId, { text: "⌛ QRIS expired. Transaksi dibatalkan." });
              await sock.sendMessage(dbTransaksi[m.sender].chatId, { delete: dbTransaksi[m.sender].msg.key });
              delete dbTransaksi[m.sender];
            }
          }, 600000)
        };
        
        while (dbTransaksi[m.sender]?.status) {
          await sleep(12000);
          if (!dbTransaksi[m.sender]) break;
          
          const paid = await paymentGateway.cekPaid(paymentType, {
            orderId: dbTransaksi[m.sender]?.orderId,
            amount: dbTransaksi[m.sender]?.amount
          }, config);
          
          if (paid) {
            dbTransaksi[m.sender].status = false;
            clearTimeout(dbTransaksi[m.sender].exp);
            
            addTransaction({ type: "script", stockId: script.id, userId: m.sender, amount: script.price, paymentId: dbTransaksi[m.sender].orderId, status: "success", description: script.name });
            updateUserStats(m.sender, script.price);
            
            await sock.sendMessage(dbTransaksi[m.sender].chat, { text: `✅ *PEMBAYARAN BERHASIL*\n\n📜 Script: ${script.name}\n💰 Harga: Rp${toRupiah(script.price)}\n⏰ Waktu: ${tanggal(Date.now())}\n\n_File akan segera dikirim..._` });
            
            const filePath = path.join(__dirname, "scripts", script.file);
            if (!fs.existsSync(filePath)) {
              await sock.sendMessage(dbTransaksi[m.sender].chat, { text: `❌ File tidak ditemukan! Hubungi owner: ${global.owner}` });
            } else {
              await sock.sendMessage(dbTransaksi[m.sender].chat, {
                document: fs.readFileSync(filePath),
                fileName: script.file,
                caption: `📜 *${script.name}*\n💰 Harga: Rp${toRupiah(script.price)}\n\n📝 Deskripsi:\n${script.desc}`,
                mimetype: "application/zip"
              });
            }
            
            await sock.sendMessage(dbTransaksi[m.sender].chatId, { delete: dbTransaksi[m.sender].msg.key });
            delete dbTransaksi[m.sender];
          }
        }
      } catch (err) {
        console.error(err);
      }
      break;
    }

    // ===================== BUY PANEL =====================
    case "buypanel":
    case "belipanel": {
      if (dbTransaksi[m.sender]) return reply("⏳ Masih ada transaksi aktif.\nKetik *.batalbeli* untuk membatalkan.");
      if (!text) return reply("📝 *Contoh:* `.buypanel namauser`");
      
      if (!text.includes("|")) {
        const usn = text.toLowerCase();
        const rows = Object.entries(settingPanel).map(([key, val]) => ({
          title: `💾 RAM ${val.ram} | CPU ${val.cpu} | Disk ${val.disk}`,
          description: `Rp${toRupiah(val.price)}`,
          id: `.buypanel ${key}|${usn}`
        }));
        
        return sock.sendMessage(m.chat, {
          text: `📡 *PILIH SPESIFIKASI PANEL*\nUsername: *${usn}*`,
          buttons: [{
            buttonId: "select_ram",
            buttonText: { displayText: "Pilih RAM" },
            type: 4,
            nativeFlowInfo: {
              name: "single_select",
              paramsJson: JSON.stringify({
                title: "Pilih RAM Panel",
                sections: [{ rows }]
              })
            }
          }],
          headerType: 1,
          viewOnce: true
        }, { quoted: null });
      }
      
      const [ramKey, username] = text.split("|");
      const panel = settingPanel[ramKey.toLowerCase()];
      if (!panel) return reply("❌ Pilihan paket tidak valid.");
      
      const isUnlimited = ramKey === "unlimited" || ramKey === "unli";
      const order = {
        username,
        ram: isUnlimited ? "0" : String(parseInt(panel.ram) * 1000),
        disk: isUnlimited ? "0" : String(parseInt(panel.disk) * 1000),
        cpu: isUnlimited ? "0" : panel.cpu.replace("%", ""),
        harga: panel.price + (global.generateRandomNumber ? global.generateRandomNumber(110, 250) : 150)
      };
      
      try {
        const paymentType = global.paymentMode || "orderkuota";
        const payment = await paymentGateway.createPayment(paymentType, order.harga, config);
        
        const infoMsg = `🧾 *INFORMASI PEMBAYARAN*\n────────────────\n🆔 ID: ${payment.orderId}\n💰 Total: Rp${toRupiah(payment.amount)}\n⏰ Expired: 10 menit\n\n📦 *PRODUK*\n💾 Paket: ${isUnlimited ? "Unlimited" : panel.ram} RAM\n👤 Username: ${username}\n📅 Masa Aktif: 1 Bulan\n────────────────\n⚠️ Scan QRIS sebelum expired!`;
        
        let msgQr;
        if (payment.qris.startsWith("http")) {
          msgQr = await sock.sendMessage(m.chat, {
            image: { url: payment.qris },
            caption: infoMsg,
            buttons: [{ buttonId: ".batalbeli", buttonText: { displayText: "Batalkan" }, type: 1 }],
            headerType: 4,
            viewOnce: true
          }, { quoted: null });
        } else {
          msgQr = await sock.sendMessage(m.chat, {
            image: fs.readFileSync(payment.qris),
            caption: infoMsg,
            buttons: [{ buttonId: ".batalbeli", buttonText: { displayText: "Batalkan" }, type: 1 }],
            headerType: 4,
            viewOnce: true
          }, { quoted: m });
          if (fs.existsSync(payment.qris)) fs.unlinkSync(payment.qris);
        }
        
        dbTransaksi[m.sender] = {
          msg: msgQr, chat: m.sender, chatId: m.chat, orderId: payment.orderId,
          amount: payment.amount.toString(), paymentType, panelData: order,
          ramKey: ramKey, type: "panel", status: true,
          exp: setTimeout(async () => {
            if (dbTransaksi[m.sender]?.status) {
              await sock.sendMessage(dbTransaksi[m.sender].chatId, { text: "⌛ QRIS expired. Transaksi dibatalkan." });
              await sock.sendMessage(dbTransaksi[m.sender].chatId, { delete: dbTransaksi[m.sender].msg.key });
              delete dbTransaksi[m.sender];
            }
          }, 600000)
        };
        
        while (dbTransaksi[m.sender]?.status) {
          await sleep(12000);
          if (!dbTransaksi[m.sender]) break;
          
          const paid = await paymentGateway.cekPaid(paymentType, {
            orderId: dbTransaksi[m.sender]?.orderId,
            amount: dbTransaksi[m.sender]?.amount
          }, config);
          
          if (paid) {
            dbTransaksi[m.sender].status = false;
            clearTimeout(dbTransaksi[m.sender].exp);
            
            await sock.sendMessage(dbTransaksi[m.sender].chat, { text: `✅ *PEMBAYARAN BERHASIL*\n\n💾 Panel: ${isUnlimited ? "Unlimited" : panel.ram} RAM\n💰 Harga: Rp${toRupiah(order.harga)}\n⏰ Waktu: ${tanggal(Date.now())}\n\n_Data panel akan segera dikirim..._` });
            
            const result = await createPanelAccount(username, ramKey);
            if (result.success) {
              const p = result.data;
              const detail = `✅ *PANEL BERHASIL DIBUAT*\n────────────────\n🆔 Server ID: ${p.serverId}\n👤 Username: ${p.username}\n🔑 Password: ${p.password}\n📧 Email: ${p.email}\n📅 Aktivasi: ${tanggal(Date.now())}\n────────────────\n⚙️ *SPESIFIKASI*\n💾 RAM: ${p.ram}\n💿 DISK: ${p.disk}\n⚡ CPU: ${p.cpu}\n🌐 Panel: ${p.panelUrl}\n────────────────\n📌 *Catatan*\n- Masa aktif 30 hari\n- Garansi 25 hari\n- Simpan data ini dengan baik!`;
              
              const msg = await generateWAMessageFromContent(dbTransaksi[m.sender].chat, {
                viewOnceMessage: {
                  message: {
                    interactiveMessage: {
                      body: { text: detail },
                      nativeFlowMessage: {
                        buttons: [
                          { name: "cta_copy", buttonParamsJson: `{"display_text":"Copy Username","copy_code":"${p.username}"}` },
                          { name: "cta_copy", buttonParamsJson: `{"display_text":"Copy Password","copy_code":"${p.password}"}` },
                          { name: "cta_url", buttonParamsJson: `{"display_text":"Login Panel","url":"${p.panelUrl}"}` }
                        ]
                      }
                    }
                  }
                }
              }, {});
              
              await sock.relayMessage(dbTransaksi[m.sender].chat, msg.message, { messageId: msg.key.id });
              addTransaction({ type: "panel", userId: m.sender, amount: order.harga, paymentId: dbTransaksi[m.sender].orderId, status: "success", description: `Panel ${p.ram} ${p.username}` });
              updateUserStats(m.sender, order.harga);
            } else {
              await sock.sendMessage(dbTransaksi[m.sender].chat, { text: `❌ *GAGAL MEMBUAT PANEL*\nPesan: ${result.message}\nHubungi owner: ${global.owner}` });
              addTransaction({ type: "panel", userId: m.sender, amount: order.harga, paymentId: dbTransaksi[m.sender].orderId, status: "failed", description: `Panel ${ramKey} ${username}` });
            }
            
            await sock.sendMessage(dbTransaksi[m.sender].chatId, { delete: dbTransaksi[m.sender].msg.key });
            delete dbTransaksi[m.sender];
          }
        }
      } catch (err) {
        console.error(err);
      }
      break;
    }

    // ===================== BATAL BELI =====================
    case "batalbeli": {
      if (dbTransaksi[m.sender]) {
        clearTimeout(dbTransaksi[m.sender].exp);
        try {
          await sock.sendMessage(dbTransaksi[m.sender].chatId, { delete: dbTransaksi[m.sender].msg.key });
        } catch {}
        delete dbTransaksi[m.sender];
        return reply("✅ Transaksi berhasil dibatalkan.");
      }
      return reply("❌ Tidak ada transaksi aktif.");
    }

    // ===================== BACKUP SCRIPT =====================
    case "backupsc":
    case "bck":
    case "backup": {
      if (!isOwner) return reply("❌ Perintah ini hanya untuk owner.");
      
      try {
        await reply("⏳ *Backup Script Bot...*");
        const name = `${global.botName}-${global.versionBot || "v1"}`;
        const exclude = ["node_modules", "session", "package-lock.json", "yarn.lock", ".npm", ".cache", "sampah"];
        
        const filesToZip = fs.readdirSync(".").filter(item => !exclude.includes(item) && !item.startsWith("."));
        const excludeArgs = exclude.map(e => `-x "${e}/*"`).join(" ");
        execSync(`zip -r ${name}.zip ${filesToZip.join(" ")} ${excludeArgs}`);
        
        await sock.sendMessage(m.sender, {
          document: fs.readFileSync(`./${name}.zip`),
          fileName: `${name}.zip`,
          mimetype: "application/zip"
        }, { quoted: m });
        
        fs.unlinkSync(`./${name}.zip`);
        if (m.chat !== m.sender) reply("✅ Backup berhasil dikirim ke Private Chat.");
      } catch (err) {
        console.error("Backup Error:", err);
        reply("❌ Terjadi kesalahan saat backup.");
      }
    }

    // ===================== EVAL & EXEC (OWNER) =====================
    default:
      if (m.body.toLowerCase().startsWith("xx ")) {
        if (!isOwner) return;
        try {
          const r = await eval(`(async()=>{${text}})()`);
          sock.sendMessage(m.chat, { text: util.format(typeof r === "string" ? r : util.inspect(r)) }, { quoted: m });
        } catch (e) {
          sock.sendMessage(m.chat, { text: util.format(e) }, { quoted: m });
        }
      }

      if (m.body.toLowerCase().startsWith("x ")) {
        if (!isOwner) return;
        try {
          let r = await eval(text);
          sock.sendMessage(m.chat, { text: util.format(typeof r === "string" ? r : util.inspect(r)) }, { quoted: m });
        } catch (e) {
          sock.sendMessage(m.chat, { text: util.format(e) }, { quoted: m });
        }
      }

      if (m.body.startsWith('$ ')) {
        if (!isOwner) return;
        exec(m.body.slice(2), (e, out) =>
          sock.sendMessage(m.chat, { text: util.format(e ? e : out) }, { quoted: m })
        );
      }
  }
};

process.on("uncaughtException", (err) => {
  console.error("Caught exception:", err);
});

// ===================== EVENT WELCOME & LEAVE =====================
module.exports.welcome = async (sock, m, type) => {
  if (!global.db.welcome) return;
  
  const metadata = await sock.groupMetadata(m.chat);
  const subject = metadata.subject;
  const member = m.participants[0] || m;
  const name = member.pushName || member.split("@")[0];
  
  let text = "";
  if (type === "add") {
    text = `👋 *WELCOME TO ${subject.toUpperCase()}* 👋\n\nHalo @${member.split("@")[0]}!\nSelamat datang di grup *${subject}*\n\n📌 Baca rules dengan ketik *.rules*\n📌 Perkenalkan diri dulu ya!\n\n_Semoga betah disini_ ✨`;
  } else if (type === "remove") {
    text = `👋 *GOODBYE* 👋\n\n@${member.split("@")[0]} telah keluar dari grup *${subject}*\n\n_Semoga sukses di tempat lain_ 🌟`;
  }
  
  await sock.sendMessage(m.chat, { text, mentions: [member] });
};

// ===================== WATCH FILE =====================
let file = require.resolve(__filename);
fs.watchFile(file, () => {
  fs.unwatchFile(file);
  delete require.cache[file];
  require(file);
});
