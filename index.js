/**
 * ======================================================
 * IMPORTS DAN KONFIGURASI AWAL
 * ======================================================
 */

require("./lib/function.js");
require("./setting.js");

const {
  default: makeWASocket,
  useMultiFileAuthState,
  fetchLatestBaileysVersion,
  Browsers,
  DisconnectReason,
  jidDecode,
  downloadContentFromMessage,
  makeInMemoryStore
} = require("baileys");

const chalk = require("chalk");
const Pino = require("pino");
const fs = require("fs");
const path = require("path");
const readline = require("readline");

const DataBase = require("./lib/database.js");
const database = new DataBase();
global.groupMetadataCache = new Map();

const serialize = require("./lib/serialize");

// ==================== MAKE STORE (Opsional untuk debugging) ====================
const store = makeInMemoryStore({ logger: Pino({ level: "silent" }) });

// ==================== FUNGSI loadDb ====================
const loadDb = async () => {
  try {
    const load = (await database.read()) || {};
    global.db = {
      users: load.users || {},
      groups: load.groups || {},
      settings: load.settings || {},
      stock: load.stock || { script: {} },
      transactions: load.transactions || [],
      pendingTransactions: load.pendingTransactions || [],
      config: load.config || {
        lastBackup: Date.now(),
        createdAt: new Date().toISOString(),
        version: global.versionBot || "1.0.0",
        totalCommands: 0
      },
      welcome: load.welcome !== undefined ? load.welcome : true,
      antilink: load.antilink || [],
      autopromosi: load.autopromosi || { status: false, text: "", image: "" },
      grouponly: load.grouponly || false,
      pconly: load.pconly || false,
      list: load.list || {}
    };
    await database.write(global.db);
    
    // Auto save setiap 5 detik
    if (global.dbInterval) clearInterval(global.dbInterval);
    global.dbInterval = setInterval(async () => {
      if (global.db) {
        await database.write(global.db);
      }
    }, 5000);
    
    console.log(chalk.green("✅ Database loaded successfully!"));
  } catch (err) {
    console.error(chalk.red("❌ Database load error:"), err);
  }
};

// Panggil fungsi loadDb untuk inisialisasi database
loadDb();

// ==================== FUNGSI pairingCode (untuk input manual) ====================
const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const question = (text) => new Promise((resolve) => rl.question(text, resolve));

// ==================== FUNGSI StartBot ====================
async function StartBot() {
  const { state, saveCreds } = await useMultiFileAuthState("./session");
  const { version } = await fetchLatestBaileysVersion();

  // Buat koneksi WhatsApp socket
  const sock = makeWASocket({
    logger: Pino({ level: "silent" }),
    browser: Browsers.macOS("Safari"),
    auth: state,
    printQRInTerminal: false,
    defaultQueryTimeoutMs: undefined,
    keepAliveIntervalMs: 30000,
    emitOwnEvents: true,
    fireInitQueries: true,
    generateHighQualityLinkPreview: true,
    syncFullHistory: false,
    markOnlineOnConnect: true,
    cachedGroupMetadata: async (jid) => {
      if (!global.groupMetadataCache.has(jid)) {
        const metadata = await sock.groupMetadata(jid).catch((err) => {});
        global.groupMetadataCache.set(jid, metadata);
        return metadata;
      }
      return global.groupMetadataCache.get(jid);
    }
  });

  // Bind store (opsional)
  store?.bind(sock.ev);

  // ==================== PAIRING CODE ====================
  if (!sock.authState.creds.registered) {
    console.log(chalk.yellow("🔑 Mode Pairing Code"));
    
    let phoneNumber = global.pairingNumber;
    if (!phoneNumber || phoneNumber === "isi_no_lu_628XXXX") {
      console.log(chalk.red("❌ Nomor tidak valid! Masukkan nomor WhatsApp Anda:"));
      phoneNumber = await question(chalk.cyan("📱 Masukkan nomor (contoh: 6285194593615): "));
      rl.close();
    }
    
    if (phoneNumber) {
      setTimeout(async () => {
        try {
          const code = await sock.requestPairingCode(phoneNumber.trim());
          console.log(chalk.green(`\n✅ KODE PAIRING: ${code}`));
          console.log(chalk.yellow("📝 Masukkan kode di WhatsApp Anda untuk menghubungkan bot!\n"));
        } catch (err) {
          console.log(chalk.red("❌ Gagal mendapatkan kode pairing:"), err);
        }
      }, 3000);
    }
  }

  // Update kredensial saat berubah
  sock.ev.on("creds.update", saveCreds);

  /**
   * ======================================================
   * EVENT : messages.upsert - Menangani pesan masuk
   * ======================================================
   */
  sock.ev.on("messages.upsert", async ({ messages, type }) => {
    const msg = messages[0];
    if (!msg.message) return;
    
    const m = await serialize(sock, msg);
    if (m.isBaileys) return;
    
    // Cek mode self/public
    if (global.selfMode && !m.isOwner && !["owner", "ping", "menu"].includes(m.command)) return;
    
    try {
      await require("./Colpad.js")(sock, m);
    } catch (err) {
      console.error(chalk.red("❌ Error in Colpad.js:"), err);
      await m.reply("⚠️ Terjadi kesalahan saat memproses perintah.");
    }
  });

  /**
   * ======================================================
   * EVENT : connection.update - Menangani perubahan koneksi
   * ======================================================
   */
  sock.ev.on("connection.update", async ({ connection, lastDisconnect, qr }) => {
    if (qr) {
      console.log(chalk.yellow("📱 Scan QR Code dengan WhatsApp Anda!"));
    }
    
    if (connection === "close") {
      const reason = lastDisconnect?.error?.output?.statusCode;
      const shouldReconnect = reason !== DisconnectReason.loggedOut;
      
      if (shouldReconnect) {
        console.log(chalk.yellow("🔄 Koneksi terputus, mencoba reconnect dalam 5 detik..."));
        setTimeout(() => {
          StartBot();
        }, 5000);
      } else {
        console.log(chalk.red("❌ Bot logged out! Silakan hapus folder session dan jalankan ulang."));
      }
    }
    
    if (connection === "open") {
      console.log(chalk.green("✅ Bot online!"));
      console.log(chalk.cyan(`📱 Bot Name: ${global.botName || "Yalena"}`));
      console.log(chalk.cyan(`👤 Owner: ${global.ownerName || global.owner || "-"}`));
      console.log(chalk.cyan(`🔄 Mode: ${global.selfMode ? "Self" : "Public"}`));
      
      // Kirim notifikasi ke owner
      if (global.owner && !global.selfMode) {
        setTimeout(async () => {
          try {
            const ownerJid = await sock.toLid(global.owner + "@s.whatsapp.net");
            await sock.sendMessage(ownerJid, {
              text: `🤖 *BOT AKTIF!*\n\n⏰ Waktu: ${new Date().toLocaleString('id-ID')}\n📊 Mode: ${global.selfMode ? 'Self' : 'Public'}\n💻 Version: ${global.versionBot || "1.0.0"}`,
              contextInfo: {
                forwardingScore: 999,
                isForwarded: true
              }
            });
          } catch (err) {
            console.log(chalk.yellow("⚠️ Tidak bisa mengirim notifikasi ke owner"));
          }
        }, 3000);
      }
    }
  });

  /**
   * ======================================================
   * EVENT : group-participants.update - Update cache metadata grup
   * ======================================================
   */
  sock.ev.on("group-participants.update", async (update) => {
    const { id, participants, action, author } = update;
    try {
      const groupMetadata = await sock.groupMetadata(id);
      global.groupMetadataCache.set(id, groupMetadata);
      
      // Trigger welcome/leave jika ada
      if (global.db.welcome) {
        const welcomeModule = require("./Colpad.js");
        if (welcomeModule.welcome) {
          for (const participant of participants) {
            await welcomeModule.welcome(sock, { chat: id, participants: [participant] }, action);
          }
        }
      }
    } catch (err) {
      console.error("Group participants update error:", err);
    }
  });

  /**
   * ======================================================
   * EVENT : messaging-history.set - Untuk sync history
   * ======================================================
   */
  sock.ev.on("messaging-history.set", ({ chats, contacts, messages }) => {
    console.log(chalk.green(`✅ Synced ${messages.length} messages`));
  });

  /**
   * ======================================================
   * FUNGSI TAMBAHAN : downloadMediaMessage
   * ======================================================
   */
  sock.downloadMediaMessage = async (m, type, filename = "") => {
    if (!m || !(m.url || m.directPath)) return Buffer.alloc(0);
    try {
      const stream = await downloadContentFromMessage(m, type);
      let buffer = Buffer.from([]);
      for await (const chunk of stream) {
        buffer = Buffer.concat([buffer, chunk]);
      }
      if (filename) {
        const dir = path.dirname(filename);
        if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
        await fs.promises.writeFile(filename, buffer);
        return filename;
      }
      return buffer;
    } catch (err) {
      console.error("Download media error:", err);
      return Buffer.alloc(0);
    }
  };

  /**
   * ======================================================
   * FUNGSI TAMBAHAN : decodeJid
   * ======================================================
   */
  sock.decodeJid = (jid) => {
    if (!jid) return jid;
    if (/:\d+@/gi.test(jid)) {
      const decode = jidDecode(jid) || {};
      return decode.user && decode.server ? `${decode.user}@${decode.server}` : jid;
    }
    return jid;
  };

  /**
   * ======================================================
   * FUNGSI TAMBAHAN : toLid (convert ke @lid)
   * ======================================================
   */
  sock.toLid = async (jid) => {
    if (!jid) return jid;
    if (jid.includes("@lid")) return jid;
    if (jid.includes("@s.whatsapp.net")) {
      const num = jid.split("@")[0];
      return `${num}@lid`;
    }
    return jid;
  };

  return sock;
}

// ==================== ERROR HANDLER GLOBAL ====================
process.on("uncaughtException", (err) => {
  console.error(chalk.red("❌ Uncaught Exception:"), err);
});

process.on("unhandledRejection", (err) => {
  console.error(chalk.red("❌ Unhandled Rejection:"), err);
});

// ==================== JALANKAN BOT ====================
StartBot().catch((err) => {
  console.error(chalk.red("❌ Failed to start bot:"), err);
});
