const fs = require("fs");

// ==================== SETTING INFORMASI BOT ====================
global.linkOwner = "https://wa.me/6285189915001"
global.owner = "6285189915001"  // NOMOR OWNER (WAJIB DIISI)
global.ownerName = "Lexzy WhatsApp"
global.namaOwner = "Lexzy"      // Untuk stiker
global.versionBot = "1.0.0"
global.prefix = "."
global.botName = "Lexzy"
global.botname2 = "Lexzy-MD"    // Nama bot versi 2
global.pairingNumber = "6285189915001"  // GANTI DENGAN NOMOR WHATSAPP ANDA
global.thumbnail = "https://b.top4top.io/p_3279htla70.jpg"

// ==================== NEWSLETTER ====================
// Cara dapatkan ID Newsletter: 
// 1. Buka newsletter yang ingin diikuti
// 2. Klik info/deskripsi
// 3. Lihat di URL atau gunakan .getid [link_newsletter]
global.idNewsletter = "120363422571077531@newsletter"  // ID Newsletter
global.namaNewsletter = "Lexzy Information"             // Nama Newsletter
global.linkNewsletter = "https://whatsapp.com/channel/0029VbB2wFrI1rcovTbVQw16"  // Link Newsletter

// ==================== CHANNEL WHATSAPP (CH) ====================
// Cara dapatkan ID Channel:
// 1. Buka channel WhatsApp yang ingin diikuti
// 2. Klik info channel
// 3. ID biasanya format: 120363xxxxx@newsletter
global.idChannel = "120363422571077531@newsletter"      // ID Channel (sama dengan newsletter)
global.namaChannel = "Lexzy Channel"                    // Nama Channel
global.linkChannel = "https://whatsapp.com/channel/0029VbB2wFrI1rcovTbVQw16"  // Link Channel
global.linkSaluran = "https://whatsapp.com/channel/0029VbB2wFrI1rcovTbVQw16"  // Link alternatif

// ==================== MODE BOT ====================
global.selfMode = false  // false = Public (semua bisa pakai), true = Self (hanya owner)

// ==================== PANEL V1 CONFIGURATION ====================
global.egg = "15";          // Isi id egg
global.nestid = "5";        // Isi id nest
global.loc = "1";           // Isi id location
global.domain = "https://mypanel.lexzymarket.web.id";
global.apikey = "ptla_l1Mxkn5XlLHVWorR7EPfsyMtrCAvvZpDWtw1nVP61";   // API PTLA
global.capikey = "ptlc_DGziipsIHGlvFVgZ0OoL0nPFlUErL8kEvKKEyQH9";  // API PTLC

// ==================== PANEL V2 CONFIGURATION ====================
global.domainV2 = "https://panel2.lexzymarket.web.id";  // Ganti dengan domain V2 anda
global.apikeyV2 = "ptla_xxxxx";                         // Ganti dengan apikey V2 anda
global.nestidV2 = "1";
global.eggV2 = "8";
global.locV2 = "1";

// ==================== PAYMENT CONFIGURATION ====================
global.apikeyRestAPI = "";           // Untuk orderkuota
global.usernameOrderkuota = "";      // Username orderkuota
global.tokenOrderkuota = "";         // Token orderkuota
global.pakasirSlug = "";             // Slug pakasir
global.pakasirApiKey = "";           // API Key pakasir

// ==================== MESSAGES ====================
global.mess = {
    owner: "❌ Fitur ini hanya bisa digunakan oleh *Owner Bot*.",
    premium: "❌ Fitur ini hanya bisa digunakan oleh *User Premium*.",
    group: "❌ Fitur ini hanya dapat digunakan di dalam grup.",
    private: "❌ Fitur ini hanya dapat digunakan di private chat.",
    admin: "❌ Fitur ini hanya bisa digunakan oleh admin grup.",
    botadmin: "❌ Fitur ini hanya dapat digunakan jika bot adalah admin grup.",
};

// ==================== WATCH FILE ====================
let file = require.resolve(__filename) 
fs.watchFile(file, () => {
    fs.unwatchFile(file)
    delete require.cache[file]
    console.log("✅ setting.js telah diupdate!")
    require(file)
})