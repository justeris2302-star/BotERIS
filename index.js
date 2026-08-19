const express = require('express');
const app = express();
const PORT = process.env.PORT || 3000;

// Tạo một trang web đơn giản khi có ai truy cập link web trên Render
app.get('/', (req, res) => {
    res.send('🤖 Bot Discord Gacha đang hoạt động 24/7 bình thường!');
});

// Lắng nghe cổng mạng mà Render cung cấp
app.listen(PORT, () => {
    console.log(`🌐 Web server đang chạy trên cổng ${PORT}`);
});
const { Client, GatewayIntentBits, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, REST, Routes, ModalBuilder, TextInputBuilder, TextInputStyle } = require('discord.js');
const fs = require('fs');
const cron = require('node-cron');
const config = require('./config.json');
const cardsData = require('./cards.json');

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent,
        GatewayIntentBits.GuildMessageReactions
    ]
});

const DB_FILE = './database.json';

// Biến giả lập thời gian để test sự kiện Cuối tuần
let mockWeekendMode = false;

function loadDB() {
    if (!fs.existsSync(DB_FILE)) return { _GLOBAL_: { pendingRegisters: {}, stock: [], lastStockTime: 0, activeGuilds: ["1388055997205057536"], giftcodes: {} } };
    let db = JSON.parse(fs.readFileSync(DB_FILE, 'utf-8'));
    if (!db._GLOBAL_) db._GLOBAL_ = { pendingRegisters: {}, stock: [], lastStockTime: 0, activeGuilds: ["1388055997205057536"], giftcodes: {} };
    if (!db._GLOBAL_.activeGuilds) db._GLOBAL_.activeGuilds = ["1388055997205057536"];
    if (!db._GLOBAL_.activeGuilds.includes("1388055997205057536")) {
        db._GLOBAL_.activeGuilds.push("1388055997205057536");
    }
    if (!db._GLOBAL_.giftcodes) db._GLOBAL_.giftcodes = {}; 
    return db;
}
function saveDB(db) { fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2)); }

function isWeekend() {
    if (mockWeekendMode) return true;
    const vnTime = new Date(new Date().toLocaleString("en-US", { timeZone: "Asia/Ho_Chi_Minh" }));
    const day = vnTime.getDay();
    return day === 0 || day === 6; 
}

const packRates = {
    basic: { C: 80, R: 18, SR: 2, UR: 0, LSR: 0 },
    advanced: { C: 50, R: 35, SR: 12, UR: 3, LSR: 0 },
    premium: { C: 20, R: 45, SR: 25, UR: 9, LSR: 1 },
    master: { C: 0, R: 25, SR: 45, UR: 25, LSR: 5 },
    divine: { C: 0, R: 0, SR: 30, UR: 55, LSR: 15 }
};

const packImages = {
    basic: "https://media.discordapp.net/attachments/1388055998010232883/1539181375939158106/Pack_Common.png",
    advanced: "https://media.discordapp.net/attachments/1388055998010232883/1539181376455049226/Pack_Rare.png",
    premium: "https://media.discordapp.net/attachments/1388055998010232883/1539181377222610944/Pack_Premium.png",
    master: "https://media.discordapp.net/attachments/1388055998010232883/1539181377818206238/Pack_Master.png",
    divine: "https://media.discordapp.net/attachments/1388055998010232883/1539181375339626526/Pack_Divine.png"
};

const lockedImages = {
    C: "https://media.discordapp.net/attachments/1388055998010232883/1539181511226687549/The_Common_36.png",
    R: "https://media.discordapp.net/attachments/1388055998010232883/1539181512128339978/The_Rare_36.png",
    SR: "https://media.discordapp.net/attachments/1388055998010232883/1539181512673468426/The_SR_36.png",
    UR: "https://media.discordapp.net/attachments/1388055998010232883/1539181510769246268/The_UR_36.png",
    LSR: "https://media.discordapp.net/attachments/1388055998010232883/1539181511629078538/The_LSR_36.png",
    Couple: "https://media.discordapp.net/attachments/1538441429808980020/1539648071611453460/The_Couple_36.png", 
    Pawn: "https://media.discordapp.net/attachments/1538441429808980020/1539648070881517618/The_Pawn_36.png" 
};

const customEmojis = {
    C: "<:Common:1538897523769606247>",
    R: "<:Rare:1538897565456535574>",
    SR: "<:SuperRare:1538897578328981514>",
    UR: "<:UltraRare:1538897597425778698>",
    LSR: "<:LonSieuRare:1538897652622688266>"
};

// Cấu hình ghép thẻ Couple (ID 52 - 59)
const fusionRecipes = {
    "52": { req: ["13", "41"] },
    "53": { req: ["21", "22"] },
    "54": { req: ["14", "101"] },
    "55": { req: ["44", "45"] },
    "56": { req: ["24", "25"] },
    "57": { req: ["35", "37"] },
    "58": { req: ["42", "102"] },
    "59": { req: ["33", "103"] }
};

const cardBasePrices = { C: 150, R: 500, SR: 1500, UR: 4000, LSR: 10000, Pawn: 2000 };

let activeBuffs = { dropChance: 5, c: 60, r: 25, sr: 10, ur: 4.5, lsr: 0.5 };

const deckSessions = {};

const commands = [
    { name: 'register', description: 'Đăng ký tài khoản game Gacha' },
    { name: 'verify', description: 'Xác nhận mã bảo mật đăng ký', options: [{ type: 3, name: 'code', description: 'Mã xác nhận', required: true }] },
    { name: 'profile', description: 'Xem hồ sơ cá nhân', options: [{ type: 6, name: 'user', description: 'Người chơi khác', required: false }] },
    { name: 'edit_profile', description: 'Chỉnh sửa hồ sơ', options: [
        { type: 3, name: 'type', description: 'Loại cần sửa', required: true, choices: [{name:'Avatar', value:'avatar'}, {name:'Banner', value:'banner'}, {name:'Bio', value:'bio'}] },
        { type: 3, name: 'value', description: 'Nội dung mới', required: true }
    ]},
    { name: 'deck', description: 'Xem bộ sưu tập thẻ của bạn', options: [
        { type: 3, name: 'filter', description: 'Lọc độ hiếm', required: false, choices: [{name:'Tất cả', value:'all'}, {name:'C', value:'C'}, {name:'R', value:'R'}, {name:'SR', value:'SR'}, {name:'UR', value:'UR'}, {name:'LSR', value:'LSR'}, {name:'Couple', value:'Couple'}, {name:'Pawn', value:'Pawn'}] },
        { type: 3, name: 'search', description: 'Tìm theo ID hoặc Tên thẻ', required: false }
    ]},
    { name: 'flex', description: 'Trưng bày 1 thẻ lên hồ sơ', options: [{ type: 3, name: 'card_id', description: 'ID của thẻ muốn flex', required: true }] },
    { name: 'shop', description: 'Mở cửa hàng mua Pack thẻ' },
    { name: 'stock', description: 'Chợ trời săn Thẻ và Pack giảm giá số lượng có hạn' },
    { name: 'buy', description: 'Mua Pack hoặc hàng trong Chợ Trời', options: [{ type: 3, name: 'item', description: 'Tên pack hoặc số slot chợ trời (1, 2, 3...)', required: true }] },
    { name: 'open', description: 'Mở Pack thẻ trong kho', options: [{ type: 3, name: 'pack', description: 'Tên pack', required: true, choices: [{name:'Basic', value:'basic'}, {name:'Advanced', value:'advanced'}, {name:'Premium', value:'premium'}, {name:'Master', value:'master'}, {name:'Divine', value:'divine'}] }] },
    { name: 'daily', description: 'Nhận quà điểm danh hằng ngày' },
    
    { name: 'trade', description: 'Yêu cầu trao đổi thẻ với người chơi khác', options: [
        { type: 6, name: 'user', description: 'Người bạn muốn trao đổi cùng', required: true },
        { type: 3, name: 'my_card', description: 'ID Thẻ bạn muốn đưa đi', required: true },
        { type: 3, name: 'their_card', description: 'ID Thẻ bạn muốn nhận lại', required: true }
    ]},
    { name: 'giftcode', description: 'Tạo mã Code để tặng tài sản của bạn cho người khác', options: [
        { type: 3, name: 'type', description: 'Loại tài sản muốn tặng', required: true, choices: [{name:'Điểm', value:'points'}, {name:'Thẻ', value:'card'}, {name:'Pack', value:'pack'}] },
        { type: 4, name: 'amount', description: 'Số lượng Điểm / Thẻ / Pack', required: true },
        { type: 3, name: 'item_id', description: 'ID Thẻ hoặc Tên Pack (Bỏ qua nếu tặng điểm)', required: false }
    ]},
    { name: 'redeem', description: 'Nhập mã Code để nhận thưởng', options: [{ type: 3, name: 'code', description: 'Mã Code', required: true }] },
    
    // LỆNH ADMIN
    { name: 'admin_activate', description: '[ADMIN] Kích hoạt bot tại Server này', options: [{ type: 3, name: 'password', description: 'Mật khẩu', required: true }] },
    { name: 'admin_inspect', description: '[ADMIN] Giám sát tài khoản người chơi', options: [{ type: 6, name: 'user', description: 'Người chơi', required: true }] },
    { name: 'admin_unlock', description: '[ADMIN] Mở khóa toàn bộ thẻ cơ bản cho người chơi', options: [{ type: 6, name: 'user', description: 'Người chơi', required: false }] },
    { name: 'admin_reset', description: '[ADMIN] Xóa dữ liệu 1 người chơi', options: [{ type: 6, name: 'user', description: 'Người chơi', required: true }] },
    { name: 'admin_reset_all', description: '[ADMIN] Xóa trắng TOÀN BỘ dữ liệu game (CẢNH BÁO)' },
    { name: 'admin_add_points', description: '[ADMIN] Cộng điểm cho người chơi', options: [{ type: 6, name: 'user', description: 'Người chơi', required: true }, { type: 4, name: 'amount', description: 'Số điểm', required: true }] },
    { name: 'admin_giveaway', description: '[ADMIN] Tạo Giveaway phần thưởng', options: [
        { type: 3, name: 'type', description: 'Loại quà', required: true, choices: [{name:'Điểm', value:'points'}, {name:'Thẻ', value:'card'}, {name:'Pack', value:'pack'}] },
        { type: 4, name: 'amount', description: 'Số lượng phần thưởng', required: true },
        { type: 4, name: 'duration', description: 'Thời gian (phút)', required: true },
        { type: 3, name: 'item_id', description: 'ID thẻ hoặc tên pack (nếu là card/pack)', required: false }
    ]},
    { name: 'admin_giftcode', description: '[ADMIN] Tạo mã Giftcode từ hệ thống (Tất cả mọi người đều nhập được 1 lần)', options: [
        { type: 3, name: 'type', description: 'Loại quà', required: true, choices: [{name:'Điểm', value:'points'}, {name:'Thẻ', value:'card'}, {name:'Pack', value:'pack'}] },
        { type: 4, name: 'amount', description: 'Số lượng phần thưởng cho mỗi lượt', required: true },
        { type: 3, name: 'item_id', description: 'ID thẻ hoặc tên pack', required: false }
    ]},
    { name: 'admin_buff_rates', description: '[ADMIN] Tùy biến tỷ lệ rớt thẻ', options: [
        { type: 4, name: 'drop_chance', description: 'Tỷ lệ rớt (%)', required: true },
        { type: 4, name: 'c', description: 'Trọng số C', required: true },
        { type: 4, name: 'r', description: 'Trọng số R', required: true },
        { type: 4, name: 'sr', description: 'Trọng số SR', required: true },
        { type: 4, name: 'ur', description: 'Trọng số UR', required: true },
        { type: 4, name: 'lsr', description: 'Trọng số LSR', required: true }
    ]},
    { name: 'admin_clear_buff', description: '[ADMIN] Đưa tỷ lệ rớt thẻ về mặc định' },
    { name: 'admin_reset_stock', description: '[ADMIN] Làm mới lại toàn bộ hàng hóa trong Chợ Trời' },
    { name: 'admin_timetravel', description: '[ADMIN] Bật/Tắt chế độ giả lập Cuối Tuần Bùng Nổ', options: [{ type: 5, name: 'enable', description: 'Bật (True) / Tắt (False)', required: true }] }
];

client.once('ready', async () => {
    console.log(`Bot ${client.user.tag} đã online!`);
    const rest = new REST({ version: '10' }).setToken(config.token);
    try {
        await rest.put(Routes.applicationCommands(client.user.id), { body: commands });
        console.log('Đã đăng ký xong các lệnh (/)!');
    } catch (err) { console.error("Lỗi đăng ký lệnh:", err); }

    let db = loadDB();
    if (!db._GLOBAL_.stock || db._GLOBAL_.stock.length === 0) refreshStock();
});

cron.schedule('0 0,4,8,12,16,20 * * *', () => { refreshStock(); });

function refreshStock() {
    let db = loadDB();
    let newStock = [];
    const packList = ['basic', 'advanced', 'premium', 'master', 'divine'];
    const allCards = Object.values(cardsData);
    const basicCards = allCards.filter(c => parseInt(c.id) >= 1 && parseInt(c.id) <= 51);

    // 5 Slot thông thường
    for (let i = 0; i < 5; i++) {
        const isPack = Math.random() < 0.5;
        if (isPack) {
            const packName = packList[Math.floor(Math.random() * packList.length)];
            const basePrice = config.packPrices[packName] || 100;
            const discountPct = Math.floor(Math.random() * 16) + 10;
            const salePrice = Math.round(basePrice * (1 - discountPct / 100));
            const qty = Math.floor(Math.random() * 3) + 1;
            newStock.push({ type: 'pack', pack: packName, basePrice, salePrice, discountPct, qty, isS2Exclusive: false });
        } else {
            const rarityRoll = Math.random() * 100;
            let chosenRarity = 'C';
            if (rarityRoll < 50) chosenRarity = 'C';
            else if (rarityRoll < 80) chosenRarity = 'R';
            else if (rarityRoll < 95) chosenRarity = 'SR';
            else if (rarityRoll < 99.5) chosenRarity = 'UR';
            else chosenRarity = 'LSR';

            const cardsOfRarity = basicCards.filter(c => c.rarity === chosenRarity);
            const card = cardsOfRarity.length > 0 ? cardsOfRarity[Math.floor(Math.random() * cardsOfRarity.length)] : basicCards[0];
            const basePrice = cardBasePrices[card.rarity] || 200;
            const discountPct = Math.floor(Math.random() * 15) + 5;
            const salePrice = Math.round(basePrice * (1 - discountPct / 100));
            const qty = Math.floor(Math.random() * 2) + 1;
            newStock.push({ type: 'card', cardId: card.id, basePrice, salePrice, qty, isS2Exclusive: false });
        }
    }

    // Slot thứ 6 Độc quyền S2 (Thẻ Pawn)
    const pawnCards = allCards.filter(c => c.rarity === 'Pawn');
    if (pawnCards.length > 0) {
        const pCard = pawnCards[Math.floor(Math.random() * pawnCards.length)];
        const discountPct = Math.floor(Math.random() * 10) + 5;
        const salePrice = Math.round(cardBasePrices.Pawn * (1 - discountPct / 100));
        newStock.push({ type: 'card', cardId: pCard.id, basePrice: cardBasePrices.Pawn, salePrice: salePrice, qty: 3, isS2Exclusive: true });
    }

    db._GLOBAL_.stock = newStock;
    db._GLOBAL_.lastStockTime = Date.now();
    saveDB(db);
    console.log('📦 Chợ trời (Stock) đã tự động làm mới!');
}

function getNextDailyStamp() {
    const now = new Date();
    let next = new Date(now);
    if (now.getHours() < 12) {
        next.setHours(12, 0, 0, 0);
    } else {
        next.setDate(now.getDate() + 1);
        next.setHours(0, 0, 0, 0);
    }
    return Math.floor(next.getTime() / 1000);
}

function getNextStockStamp() {
    const now = new Date();
    const h = now.getHours();
    const nextH = (Math.floor(h / 4) + 1) * 4;
    let next = new Date(now);
    if (nextH >= 24) {
        next.setDate(now.getDate() + 1);
        next.setHours(0, 0, 0, 0);
    } else {
        next.setHours(nextH, 0, 0, 0);
    }
    return Math.floor(next.getTime() / 1000);
}

async function handleCommand(ctx) {
    let db = loadDB();
    const userId = ctx.user.id;
    const command = ctx.commandName;

    if (command === 'admin_activate') {
        const pass = ctx.getString('password', 0);
        if (pass !== 'ERISPASSWORDVIPPRO123') return ctx.reply({ content: "❌ Mật khẩu không chính xác!", ephemeral: true });
        const gId = ctx.eventObj.guild?.id || ctx.eventObj.guildId;
        if (!gId) return ctx.reply("❌ Lệnh này chỉ dùng được bên trong Server!");
        if (!db._GLOBAL_.activeGuilds.includes(gId)) {
            db._GLOBAL_.activeGuilds.push(gId);
            saveDB(db);
            return ctx.reply("✅ **ĐÃ KÍCH HOẠT BOT THÀNH CÔNG TẠI SERVER NÀY!**");
        } else return ctx.reply("⚠️ Bot đã được kích hoạt tại server này từ trước rồi.");
    }

    const guildId = ctx.eventObj.guild?.id || ctx.eventObj.guildId;
    if (guildId && !db._GLOBAL_.activeGuilds.includes(guildId)) {
        if (ctx.isInteraction) return ctx.reply({ content: "⚠️ **BOT CHƯA ĐƯỢC KÍCH HOẠT TẠI SERVER NÀY!**\nHãy yêu cầu Admin sử dụng lệnh `/admin_activate`.", ephemeral: true });
        return;
    }

    if (command === 'register') {
        if (db[userId]) return ctx.reply({ content: "⚠️ Bạn đã đăng ký rồi!" });
        const code = Math.random().toString(36).substring(2, 8).toUpperCase();
        db._GLOBAL_.pendingRegisters[code] = userId;
        saveDB(db);
        
        try {
            await ctx.user.send(`🔑 Mã xác nhận đăng ký game Gacha của bạn là: \`${code}\`\nHãy quay lại server và dùng lệnh \`/verify code:${code}\` để hoàn tất!`);
            ctx.reply({ content: "✅ Đã gửi mã xác nhận vào tin nhắn riêng (DM) của bạn. Vui lòng kiểm tra hộp thư!", ephemeral: true });
        } catch (err) {
            ctx.reply({ content: `🔑 (Không thể gửi DM cho bạn) Mã xác nhận của bạn là: \`${code}\`\nHãy dùng lệnh \`/verify code:${code}\` để hoàn tất!`, ephemeral: true });
        }

        try {
            const owner = await client.users.fetch(config.ownerId);
            if (owner) await owner.send(`📝 **ĐĂNG KÝ MỚI:** Người dùng <@${userId}> vừa đăng ký! Mã xác nhận: \`${code}\``);
        } catch(e) {}
        return;
    }

    if (command === 'verify') {
        if (db[userId]) return ctx.reply({ content: "⚠️ Bạn đã có tài khoản!" });
        const inputCode = ctx.getString('code', 0);
        if (inputCode && db._GLOBAL_.pendingRegisters[inputCode] === userId) {
            db[userId] = {
                points: 0, packs: { basic: 0, advanced: 0, premium: 0, master: 0, divine: 0 },
                inventory: {}, profile: { name: ctx.user.username, avatar: ctx.user.displayAvatarURL(), banner: "", bio: "Tân binh ERIS", showcase: null },
                dailyStamp: 0, settings: { chatDropMsg: true, hideDup: false },
                season2: false
            };
            delete db._GLOBAL_.pendingRegisters[inputCode];
            saveDB(db);
            return ctx.reply("🎉 **XÁC NHẬN THÀNH CÔNG!**");
        } else return ctx.reply({ content: "❌ Mã không hợp lệ!" });
    }

    if (!db[userId]) return ctx.reply({ content: "⚠️ Bạn chưa đăng ký! Dùng lệnh `/register`." });

    if (command === 'profile') {
        const targetUser = ctx.getUser('user') || ctx.user;
        const tId = targetUser.id;
        if (!db[tId]) return ctx.reply("❌ Người chơi này chưa có tài khoản.");
        const tDB = db[tId];
        const totalCards = Object.keys(tDB.inventory).length;
        const bannerUrl = tDB.profile.banner || null;

        let embeds = [];
        if (bannerUrl) embeds.push(new EmbedBuilder().setColor('#2B2D31').setImage(bannerUrl));

        const showcaseText = tDB.profile.showcase && cardsData[tDB.profile.showcase] 
            ? `[#${tDB.profile.showcase}] **${cardsData[tDB.profile.showcase].name}** (${cardsData[tDB.profile.showcase].rarity})`
            : "Chưa trưng bày thẻ nào.";

        const s2Text = tDB.season2 ? "🌟 Người Chơi Mùa 2" : "🌱 Tân Binh Mùa 1";

        const profileEmbed = new EmbedBuilder()
            .setColor('#5865F2')
            .setAuthor({ name: `Hồ sơ của ${tDB.profile.name} [${s2Text}]`, iconURL: tDB.profile.avatar || targetUser.displayAvatarURL() })
            .setThumbnail(tDB.profile.avatar || targetUser.displayAvatarURL())
            .setDescription(`📝 **Tiểu sử:** ${tDB.profile.bio}\n\n💎 **Tài sản:** ${tDB.points} Điểm\n📚 **Bộ sưu tập:** Mở khóa ${totalCards} Thẻ các loại\n\n🏆 **Khu vực Flex**\n${showcaseText}`);
        embeds.push(profileEmbed);

        if (tDB.profile.showcase && cardsData[tDB.profile.showcase]) {
            const cardInfo = cardsData[tDB.profile.showcase];
            embeds.push(new EmbedBuilder().setColor('#FFD700').setImage(cardInfo.image).setTitle(`✨ Đang trưng bày: [${cardInfo.id}] ${cardInfo.name} [${cardInfo.rarity}]`));
        }
        return ctx.reply({ embeds: embeds });
    }

    if (command === 'edit_profile') {
        const type = ctx.getString('type', 0);
        const val = ctx.getString('value', 1);
        if ((type === 'avatar' || type === 'banner') && !val.startsWith('http')) {
            return ctx.reply({ content: "❌ Đường dẫn hình ảnh không hợp lệ! Vui lòng dùng link bắt đầu bằng http:// hoặc https://", ephemeral: true });
        }
        if (type === 'avatar') db[userId].profile.avatar = val;
        else if (type === 'banner') db[userId].profile.banner = val;
        else if (type === 'bio') db[userId].profile.bio = val;
        saveDB(db);
        return ctx.reply("✅ Đã cập nhật hồ sơ thành công!");
    }

    if (command === 'deck') {
        const filter = ctx.getString('filter', 0) || 'all';
        const search = ctx.isInteraction ? ctx.getString('search') : (ctx.getString('search', 1));
        
        let list = Object.keys(cardsData); 

        // Ẩn Pawn và Couple nếu người chơi chưa sở hữu ít nhất 1 thẻ thuộc loại đó
        list = list.filter(id => {
            const cardRarity = cardsData[id]?.rarity;
            if (cardRarity === 'Pawn' || cardRarity === 'Couple') {
                return (db[userId].inventory[id] || 0) > 0;
            }
            return true;
        });

        if (filter !== 'all') {
            list = list.filter(id => cardsData[id]?.rarity === filter);
        }

        if (search) {
            const lowerSearch = search.toLowerCase();
            list = list.filter(id => 
                id === lowerSearch || 
                (cardsData[id]?.name || "").toLowerCase().includes(lowerSearch)
            );
        }

        if (list.length === 0) return ctx.reply(`❌ Không tìm thấy thẻ nào phù hợp với bộ lọc / tìm kiếm của bạn.`);

        deckSessions[userId] = { list: list, index: 0, filter: filter };
        
        let cardId = list[0];
        let info = cardsData[cardId] || { id: cardId, name: `Thẻ ${cardId}`, rarity: 'C', description: 'Chưa có thông tin', image: 'https://via.placeholder.com/200x300.png' };
        let ownedCount = db[userId].inventory[cardId] || 0;
        let isOwned = ownedCount > 0;

        let embed = new EmbedBuilder()
            .setColor(isOwned ? '#2ECC71' : '#7F8C8D')
            .setTitle(`Bộ sưu tập của ${db[userId].profile.name} - 1/${list.length}`)
            .setDescription(
                isOwned
                    ? `[${info.id}] **${info.name}**\nĐộ hiếm: **${info.rarity}**\nSở hữu: **${ownedCount}** thẻ\n\n📝 **Mô tả:** ${info.description}`
                    : `[${info.id}] **??????**\nĐộ hiếm: **${info.rarity}**\nSở hữu: **0** thẻ\n\n📝 **Mô tả:** ??????`
            )
            .setImage(isOwned ? info.image : (lockedImages[info.rarity] || lockedImages['C']));

        const btnRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`deck_prev_${userId}`).setLabel('◀ Trước').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`deck_next_${userId}`).setLabel('Sau ▶').setStyle(ButtonStyle.Primary)
        );

        let hasAllBase = true;
        for (let i = 1; i <= 51; i++) {
            if (!db[userId].inventory[i.toString()] || db[userId].inventory[i.toString()] <= 0) {
                hasAllBase = false; break;
            }
        }
        if (hasAllBase) {
            btnRow.addComponents(
                new ButtonBuilder().setCustomId(`deck_reset_${userId}`).setLabel('🔥 RESET MÙA (Nhận Thưởng)').setStyle(ButtonStyle.Danger)
            );
        }

        return ctx.reply({ embeds: [embed], components: [btnRow] });
    }

    if (command === 'trade') {
        const targetUser = ctx.getUser('user');
        const myCard = ctx.getString('my_card', 1);
        const theirCard = ctx.getString('their_card', 2);

        if (!targetUser) return ctx.reply({ content: "❌ Không tìm thấy người chơi.", ephemeral: true });
        if (targetUser.id === userId) return ctx.reply({ content: "❌ Bạn không thể tự Trade với chính mình!", ephemeral: true });
        if (!db[targetUser.id]) return ctx.reply({ content: "❌ Người chơi này chưa đăng ký tài khoản bot.", ephemeral: true });
        
        if (!db[userId].inventory[myCard] || db[userId].inventory[myCard] <= 0) {
            return ctx.reply({ content: `❌ Bạn không có Thẻ ID **${myCard}** để đem đi trao đổi!`, ephemeral: true });
        }
        if (!db[targetUser.id].inventory[theirCard] || db[targetUser.id].inventory[theirCard] <= 0) {
            return ctx.reply({ content: `❌ <@${targetUser.id}> không sở hữu Thẻ ID **${theirCard}**!`, ephemeral: true });
        }

        const myCardInfo = cardsData[myCard] || { name: `Thẻ ${myCard}` };
        const theirCardInfo = cardsData[theirCard] || { name: `Thẻ ${theirCard}` };

        const embed = new EmbedBuilder()
            .setColor('#F39C12')
            .setTitle('🤝 YÊU CẦU GIAO DỊCH (TRADE)')
            .setDescription(`<@${targetUser.id}> ơi, <@${userId}> muốn trao đổi thẻ với bạn!\n\n👉 **${ctx.user.username} đưa:** [${myCard}] **${myCardInfo.name}**\n👈 **Để nhận lại:** [${theirCard}] **${theirCardInfo.name}**\n\nBạn có đồng ý giao dịch này không?`);

        const acceptId = `trdy_${userId}_${targetUser.id}_${myCard}_${theirCard}`;
        const declineId = `trdn_${userId}_${targetUser.id}`;

        const row = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(acceptId).setLabel('Đồng ý').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(declineId).setLabel('Từ chối').setStyle(ButtonStyle.Danger)
        );

        return ctx.reply({ content: `<@${targetUser.id}>`, embeds: [embed], components: [row] });
    }

    if (command === 'giftcode') {
        const type = ctx.getString('type', 0);
        const amount = ctx.getInteger('amount', 1);
        const itemId = ctx.getString('item_id', 2);

        if (amount <= 0) return ctx.reply({ content: "❌ Số lượng phải lớn hơn 0!", ephemeral: true });

        if (type === 'points') {
            if (db[userId].points < amount) return ctx.reply({ content: "❌ Bạn không đủ điểm để tạo mã!", ephemeral: true });
            db[userId].points -= amount;
        } else if (type === 'card') {
            if (!itemId) return ctx.reply({ content: "❌ Bạn phải nhập `item_id` (ID Thẻ)!", ephemeral: true });
            if (!db[userId].inventory[itemId] || db[userId].inventory[itemId] < amount) return ctx.reply({ content: `❌ Bạn không có đủ **${amount}** thẻ ID **${itemId}**!`, ephemeral: true });
            db[userId].inventory[itemId] -= amount;
            if (db[userId].inventory[itemId] <= 0) delete db[userId].inventory[itemId];
        } else if (type === 'pack') {
            if (!itemId) return ctx.reply({ content: "❌ Bạn phải nhập `item_id` (Tên Pack: basic, advanced...)!", ephemeral: true });
            if (!db[userId].packs[itemId.toLowerCase()] || db[userId].packs[itemId.toLowerCase()] < amount) return ctx.reply({ content: `❌ Bạn không có đủ **${amount}** Pack **${itemId}**!`, ephemeral: true });
            db[userId].packs[itemId.toLowerCase()] -= amount;
        }

        const code = Math.random().toString(36).substring(2, 10).toUpperCase();
        db._GLOBAL_.giftcodes[code] = { type, amount, itemId: itemId ? itemId.toLowerCase() : null, creator: userId, maxUses: 1, redeemedBy: [] };
        saveDB(db);

        try {
            await ctx.user.send(`🎁 **MÃ GIFTCODE BẠN VỪA TẠO LÀ:** \`${code}\`\n👉 Gửi mã này cho bạn bè để họ dùng lệnh \`/redeem code:${code}\`.`);
        } catch(e) {
            return ctx.reply({ content: `✅ Đã tạo mã thành công nhưng không thể gửi tin nhắn riêng cho bạn! Mã của bạn là: \`${code}\``, ephemeral: true });
        }

        return ctx.reply({ content: `✅ Đã tạo mã Giftcode thành công! (Tài sản đã được trừ khỏi túi của bạn). Vui lòng **kiểm tra Tin nhắn riêng (DM)** để lấy mã.`, ephemeral: true });
    }

    if (command === 'redeem') {
        const code = ctx.getString('code', 0).toUpperCase();
        const giftData = db._GLOBAL_.giftcodes[code];

        if (!giftData) return ctx.reply({ content: "❌ Mã Code không tồn tại, đã hết lượt hoặc đã bị thu hồi!", ephemeral: true });
        if (giftData.redeemedBy && giftData.redeemedBy.includes(userId)) return ctx.reply({ content: "❌ Bạn đã sử dụng mã Code này rồi!", ephemeral: true });

        let rewardText = "";
        if (giftData.type === 'points') {
            db[userId].points += giftData.amount;
            rewardText = `**${giftData.amount} Điểm**`;
        } else if (giftData.type === 'card') {
            const cId = giftData.itemId;
            db[userId].inventory[cId] = (db[userId].inventory[cId] || 0) + giftData.amount;
            const cInfo = cardsData[cId] || { name: `Thẻ ID ${cId}` };
            rewardText = `**${giftData.amount}x Thẻ [${cId}] ${cInfo.name}**`;
        } else if (giftData.type === 'pack') {
            const pId = giftData.itemId;
            db[userId].packs[pId] = (db[userId].packs[pId] || 0) + giftData.amount;
            rewardText = `**${giftData.amount}x Pack ${pId.toUpperCase()}**`;
        }

        if (!giftData.redeemedBy) giftData.redeemedBy = [];
        giftData.redeemedBy.push(userId);
        
        if (giftData.maxUses !== Infinity && giftData.redeemedBy.length >= giftData.maxUses) {
            delete db._GLOBAL_.giftcodes[code];
        }

        saveDB(db);

        return ctx.reply(`🎉 **ĐỔI MÃ THÀNH CÔNG!**\nBạn vừa nhận được: ${rewardText} từ mã code này!`);
    }

    if (command === 'flex') {
        const cardId = ctx.getString('card_id', 0);
        if (!cardsData[cardId] && !db[userId].inventory[cardId]) return ctx.reply("❌ ID thẻ không tồn tại.");
        if (!db[userId].inventory[cardId]) return ctx.reply("❌ Bạn chưa sở hữu thẻ này để có thể Flex!");
        db[userId].profile.showcase = cardId;
        saveDB(db);
        const name = cardsData[cardId] ? cardsData[cardId].name : `Thẻ ID ${cardId}`;
        return ctx.reply(`✨ Đã đặt thẻ [${cardId}] **${name}** lên khung Flex thành công!`);
    }

    if (command === 'shop') {
        let embeds = [];
        for (const [pk, price] of Object.entries(config.packPrices)) {
            embeds.push(new EmbedBuilder().setColor('#F1C40F').setTitle(`📦 CỬA HÀNG ERIS – ${pk.toUpperCase()} PACK`).setDescription(`💰 **Giá:** ${price} Điểm\n(Dùng \`/buy item:${pk}\` để mua)`).setThumbnail(packImages[pk] || null));
        }
        return ctx.reply({ embeds: embeds });
    }

    if (command === 'stock') {
        let embeds = [];
        const nextReset = getNextStockStamp();

        const headerEmbed = new EmbedBuilder()
            .setColor('#FF4500')
            .setTitle('🏪 CHỢ TRỜI ERIS')
            .setDescription(`Hàng cực phẩm ngẫu nhiên giảm giá!\n⏰ **Làm mới:** <t:${nextReset}:R>\n💳 **Bạn đang có:** **${db[userId].points} Điểm**`);
        
        embeds.push(headerEmbed);

        if (!db._GLOBAL_.stock || db._GLOBAL_.stock.length === 0) {
            headerEmbed.addFields({ name: 'Trạng thái', value: 'Chợ trời hiện đang trống. Hãy quay lại sau!' });
            return ctx.reply({ embeds: [headerEmbed] });
        } else {
            const row1 = new ActionRowBuilder();
            const row2 = new ActionRowBuilder();
            let addedButtons = 0;
            
            db._GLOBAL_.stock.forEach((item, index) => {
                if (item.isS2Exclusive && !db[userId].season2) return;

                const slotNum = index + 1;
                let color = item.isS2Exclusive ? '#9B59B6' : (item.type === 'pack' ? '#E91E63' : '#3498DB');
                let slotTitlePrefix = item.isS2Exclusive ? `[Slot ${slotNum} - S2 VIP]` : `[Slot ${slotNum}]`;

                if (item.type === 'pack') {
                    embeds.push(new EmbedBuilder()
                        .setColor(color)
                        .setTitle(`${slotTitlePrefix} 📦 Pack ${item.pack.toUpperCase()}`)
                        .setDescription(`📦 **Tồn kho:** **${item.qty} hộp**\n💰 **Giá Sale:** ~~${item.basePrice}~~ ➡️ **${item.salePrice} Điểm**`)
                        .setThumbnail(packImages[item.pack] || null));
                } else if (item.type === 'card') {
                    const cardInfo = cardsData[item.cardId] || { name: `Thẻ ${item.cardId}`, rarity: 'C', image: null };
                    embeds.push(new EmbedBuilder()
                        .setColor(color)
                        .setTitle(`${slotTitlePrefix} Thẻ ${cardInfo.name} [${cardInfo.rarity}]`)
                        .setDescription(`📦 **Tồn kho:** **${item.qty} chiếc**\n💰 **Giá:** ~~${item.basePrice}~~ ➡️ **${item.salePrice} Điểm**`)
                        .setThumbnail(cardInfo.image || lockedImages[cardInfo.rarity] || null));
                }
                
                const btn = new ButtonBuilder()
                    .setCustomId(`buystock_${index}`)
                    .setLabel(`Mua Slot ${slotNum}`)
                    .setStyle(item.isS2Exclusive ? ButtonStyle.Secondary : ButtonStyle.Success)
                    .setDisabled(item.qty <= 0);

                if (addedButtons < 5) {
                    row1.addComponents(btn);
                } else {
                    row2.addComponents(btn);
                }
                addedButtons++;
            });
            
            if (addedButtons === 0) {
                return ctx.reply({ embeds: [headerEmbed] });
            }

            const components = [];
            if (row1.components.length > 0) components.push(row1);
            if (row2.components.length > 0) components.push(row2);

            return ctx.reply({ embeds: embeds, components: components });
        }
    }

    if (command === 'buy') {
        const input = (ctx.getString('item', 0) || '').toLowerCase().trim();
        const slotIndex = parseInt(input.replace('slot', '').trim()) - 1;

        if (!isNaN(slotIndex) && slotIndex >= 0 && slotIndex < (db._GLOBAL_.stock || []).length) {
            const item = db._GLOBAL_.stock[slotIndex];
            
            if (item.isS2Exclusive && !db[userId].season2) return ctx.reply("❌ Bạn phải tiến hóa lên **Mùa 2** mới được mua mặt hàng đặc biệt này!");
            if (item.qty <= 0) return ctx.reply("❌ Mặt hàng này tại Chợ trời đã hết hàng!");
            if (db[userId].points < item.salePrice) return ctx.reply(`❌ Bạn không đủ điểm! Cần **${item.salePrice} Điểm**.`);

            db[userId].points -= item.salePrice;
            item.qty -= 1;
            saveDB(db);

            if (item.type === 'pack') {
                db[userId].packs[item.pack] = (db[userId].packs[item.pack] || 0) + 1;
                return ctx.reply(`🎉 Mua thành công **1x Pack ${item.pack.toUpperCase()}** từ Chợ trời với giá **${item.salePrice} Điểm**!`);
            } else if (item.type === 'card') {
                const card = cardsData[item.cardId] || { id: item.cardId, name: `Thẻ ${item.cardId}`, rarity: 'C' };
                db[userId].inventory[item.cardId] = (db[userId].inventory[item.cardId] || 0) + 1;
                return ctx.reply(`🎉 Mua thành công thẻ **[${card.id}] ${card.name} [${card.rarity}]** từ Chợ trời với giá **${item.salePrice} Điểm**!`);
            }
        } else if (config.packPrices[input]) {
            const packName = input;
            const price = config.packPrices[packName];
            if (db[userId].points < price) return ctx.reply(`❌ Bạn không đủ điểm! Cần **${price} Điểm**.`);

            db[userId].points -= price;
            db[userId].packs[packName] = (db[userId].packs[packName] || 0) + 1;
            saveDB(db);
            return ctx.reply(`🎉 Mua thành công **1x ${packName.toUpperCase()} Pack**! Kiểm tra túi đồ bằng lệnh \`/open pack:${packName}\`.`);
        } else {
            return ctx.reply("❌ Vật phẩm hoặc slot không hợp lệ! Vui lòng nhập tên pack (`basic`, `advanced`...) hoặc số slot Chợ trời (`1`, `2`, `3`...).");
        }
    }

    if (command === 'open') {
        const packName = ctx.getString('pack', 0);
        if ((db[userId].packs[packName] || 0) <= 0) return ctx.reply(`❌ Bạn không có **${packName.toUpperCase()} Pack** nào trong túi!`);
        
        db[userId].packs[packName] -= 1;
        const rates = packRates[packName];
        const rand = Math.random() * 100;
        let cumulative = 0;
        let chosenRarity = 'C';
        for (const [rarity, rate] of Object.entries(rates)) {
            cumulative += rate;
            if (rand <= cumulative) { chosenRarity = rarity; break; }
        }

        const availableCards = Object.values(cardsData).filter(c => c.rarity === chosenRarity && parseInt(c.id) >= 1 && parseInt(c.id) <= 51); 
        const card = availableCards.length > 0 ? availableCards[Math.floor(Math.random() * availableCards.length)] : { id: '1', name: 'Thẻ Mặc Định', rarity: 'C', image: null };
        
        const isNew = !db[userId].inventory[card.id];
        db[userId].inventory[card.id] = (db[userId].inventory[card.id] || 0) + 1;
        saveDB(db);

        const embed = new EmbedBuilder()
            .setColor(isNew ? '#E91E63' : '#2ECC71')
            .setTitle(`🎉 MỞ ${packName.toUpperCase()} PACK THÀNH CÔNG!`)
            .setDescription(`Bạn nhận được ${customEmojis[card.rarity] || ''} **[${card.id}] ${card.name}** [${card.rarity}]!\n${isNew ? '🌟 **THẺ MỚI ĐÃ ĐƯỢC THÊM VÀO BỘ SƯU TẬP!**' : '🔄 Thẻ trùng lặp đã được cất vào kho.'}`)
            .setImage(card.image || lockedImages[card.rarity]);

        return ctx.reply({ embeds: [embed] });
    }

    if (command === 'daily') {
        const now = new Date();
        const hour = now.getHours();
        const currentSlot = hour < 12 ? 'MORNING' : 'AFTERNOON';
        const slotKey = `${now.toDateString()}-${currentSlot}`;
        const nextReset = getNextDailyStamp();
        
        if (db[userId].lastDailySlot === slotKey) {
            return ctx.reply(`⚠️ Bạn đã nhận quà điểm danh của khung giờ này rồi!\nHãy quay lại điểm danh tiếp vào: <t:${nextReset}:R>`);
        }

        db[userId].lastDailySlot = slotKey;
        
        let pointReward = 200;
        let packReward = 1;
        let eventMsg = "";
        
        if (isWeekend()) {
            pointReward *= 2;
            packReward *= 2;
            eventMsg = "\n🔥 **CUỐI TUẦN BÙNG NỔ:** Phần thưởng điểm danh của bạn được **NHÂN ĐÔI**!";
        }

        db[userId].points += pointReward;
        db[userId].packs.basic = (db[userId].packs.basic || 0) + packReward;
        saveDB(db);

        return ctx.reply(`🎁 **ĐIỂM DANH THÀNH CÔNG!** Bạn nhận được **${pointReward} Điểm** và **${packReward}x Basic Pack**.${eventMsg}\n⏰ *Lần nhận quà tiếp theo:* <t:${nextReset}:R>`);
    }

    if (userId !== config.ownerId && command.startsWith('admin_')) return ctx.reply("⛔ Bạn không có quyền Admin!");

    if (command === 'admin_timetravel') {
        mockWeekendMode = ctx.eventObj.options ? ctx.eventObj.options.getBoolean('enable') : (ctx.getString('enable', 0) === 'true');
        return ctx.reply(`⏰ **TIME TRAVEL:** Đã ${mockWeekendMode ? 'BẬT 🟢' : 'TẮT 🔴'} chế độ giả lập Cuối Tuần Bùng Nổ!`);
    }

    if (command === 'admin_inspect') {
        const targetUser = ctx.getUser('user');
        const targetId = targetUser?.id;
        if (!targetId || !db[targetId]) return ctx.reply("❌ Không tìm thấy dữ liệu người chơi.");
        const tDB = db[targetId];

        const embed = new EmbedBuilder()
            .setColor('#E74C3C')
            .setTitle(`🕵️‍♂️ Giám sát: ${tDB.profile.name}`)
            .setDescription(`**ID:** \`${targetId}\`\n**Điểm:** ${tDB.points}\n**Thẻ sở hữu:** ${Object.keys(tDB.inventory).length}\n**Tiến trình:** ${tDB.season2 ? 'Mùa 2' : 'Mùa 1'}`)
            .addFields({ name: '📦 Kho Pack', value: `Basic: ${tDB.packs.basic} | Adv: ${tDB.packs.advanced} | Pre: ${tDB.packs.premium} | Mas: ${tDB.packs.master} | Div: ${tDB.packs.divine}` });

        const btnRow = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`insp_addpt_${targetId}`).setLabel('Thêm Điểm').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`insp_subpt_${targetId}`).setLabel('Trừ Điểm').setStyle(ButtonStyle.Danger),
            new ButtonBuilder().setCustomId(`insp_addcd_${targetId}`).setLabel('Thêm Thẻ').setStyle(ButtonStyle.Success),
            new ButtonBuilder().setCustomId(`insp_subcd_${targetId}`).setLabel('Trừ Thẻ').setStyle(ButtonStyle.Danger)
        );
        const btnRow2 = new ActionRowBuilder().addComponents(
            new ButtonBuilder().setCustomId(`insp_addpk_${targetId}`).setLabel('Thêm Pack').setStyle(ButtonStyle.Primary),
            new ButtonBuilder().setCustomId(`insp_subpk_${targetId}`).setLabel('Trừ Pack').setStyle(ButtonStyle.Secondary)
        );

        return ctx.reply({ embeds: [embed], components: [btnRow, btnRow2] });
    }

    if (command === 'admin_unlock') {
        const targetUser = ctx.getUser('user') || ctx.user;
        const targetId = targetUser.id;
        if (!db[targetId]) return ctx.reply("❌ Không tìm thấy người chơi.");
        
        // Mở khóa thẻ 1 - 51
        for (let i = 1; i <= 51; i++) {
            db[targetId].inventory[i.toString()] = 1;
        }

        let isS2 = db[targetId].season2;
        if (isS2) {
            // Mở khóa thêm thẻ Pawn (101 - 115) & Couple (52 - 59) nếu ở Mùa 2
            for (let i = 101; i <= 115; i++) {
                db[targetId].inventory[i.toString()] = 1;
            }
            for (let i = 52; i <= 59; i++) {
                db[targetId].inventory[i.toString()] = 1;
            }
        }

        saveDB(db);
        return ctx.reply(`🔓 Đã mở khóa toàn bộ thẻ cho <@${targetId}>! (${isS2 ? 'Bao gồm Thẻ Cơ Bản, Pawn & Couple Mùa 2' : 'Toàn bộ 51 Thẻ Cơ Bản'})`);
    }

    if (command === 'admin_reset') {
        const targetUser = ctx.getUser('user');
        const targetId = targetUser?.id;
        if (!targetId || !db[targetId]) return ctx.reply("❌ Người chơi không tồn tại.");
        delete db[targetId];
        saveDB(db);
        return ctx.reply(`🗑️ Đã xóa toàn bộ dữ liệu của <@${targetId}>.`);
    }

    if (command === 'admin_reset_all') {
        fs.writeFileSync(DB_FILE, JSON.stringify({ _GLOBAL_: { pendingRegisters: {}, stock: [], lastStockTime: 0, activeGuilds: db._GLOBAL_.activeGuilds, giftcodes: {} } }, null, 2));
        return ctx.reply("⚠️ **Đã xóa trắng toàn bộ dữ liệu người chơi trên Server!**");
    }

    if (command === 'admin_add_points') {
        const targetUser = ctx.getUser('user');
        const targetId = targetUser?.id;
        const amount = ctx.getInteger('amount', 1);
        if (!targetId || !db[targetId]) return ctx.reply("❌ Người chơi không tồn tại.");
        db[targetId].points += amount;
        saveDB(db);
        return ctx.reply(`✅ Đã cộng **${amount} điểm** cho <@${targetId}>!`);
    }

    if (command === 'admin_giveaway') {
        const type = ctx.getString('type', 0);
        const amount = parseInt(ctx.getInteger('amount', 1)) || 1;
        const duration = parseInt(ctx.getInteger('duration', 2)) || 1;
        const itemId = ctx.getString('item_id', 3);
        
        if ((type === 'card' || type === 'pack') && !itemId) return ctx.reply({ content: "❌ Bạn phải nhập `item_id`!", ephemeral: true });

        const embed = new EmbedBuilder()
            .setColor('#FFD700')
            .setTitle('🎉 SỰ KIỆN GIVEAWAY 🎉')
            .setDescription(`Phần thưởng: **${amount} ${type.toUpperCase()}** ${itemId ? `(ID/Pack: ${itemId})` : ''}\n⏳ Thời gian: **${duration} phút**\n👉 **Thả cảm xúc 🎉 vào tin nhắn này để tham gia!**`);

        const msg = await ctx.reply({ embeds: [embed], fetchReply: true });
        await msg.react('🎉');

        setTimeout(async () => {
            try {
                const fetchedMsg = await msg.channel.messages.fetch(msg.id);
                const reaction = fetchedMsg.reactions.cache.get('🎉');
                if (!reaction) return;
                const users = await reaction.users.fetch();
                const validUsers = users.filter(u => !u.bot);

                if (validUsers.size === 0) return msg.channel.send("❌ Giveaway kết thúc nhưng không có ai tham gia.");

                const winner = validUsers.random();
                let dbCheck = loadDB();
                if (!dbCheck[winner.id]) return msg.channel.send(`🎉 <@${winner.id}> đã trúng giveaway nhưng chưa đăng ký tài khoản!`);

                let prizeInfo = "";
                let winEmbed = new EmbedBuilder().setColor('#FFD700').setTitle(`🎉 CHÚC MỪNG TRÚNG GIVEAWAY!`);

                if (type === 'points') {
                    dbCheck[winner.id].points += amount;
                    prizeInfo = `**${amount} Điểm**`;
                    winEmbed.setDescription(`Chúc mừng <@${winner.id}> đã trúng ${prizeInfo}! Phần thưởng đã được nạp vào tài khoản.`);
                } else if (type === 'card') {
                    dbCheck[winner.id].inventory[itemId] = (dbCheck[winner.id].inventory[itemId] || 0) + amount;
                    const card = cardsData[itemId] || { name: `Thẻ ${itemId}`, rarity: 'C' };
                    prizeInfo = `**${amount} Thẻ ${card.name}** [${card.rarity}]`;
                    winEmbed.setDescription(`Chúc mừng <@${winner.id}> đã trúng Giveaway ${prizeInfo}!\nPhần thưởng đã được thêm vào túi đồ.`).setImage(card.image || lockedImages[card.rarity]);
                } else if (type === 'pack') {
                    dbCheck[winner.id].packs[itemId] = (dbCheck[winner.id].packs[itemId] || 0) + amount;
                    prizeInfo = `**${amount}x Pack ${itemId.toUpperCase()}**`;
                    winEmbed.setDescription(`Chúc mừng <@${winner.id}> đã trúng Giveaway ${prizeInfo}!\nPhần thưởng đã được thêm vào kho hàng.`).setImage(packImages[itemId] || null);
                }
                saveDB(dbCheck);
                return msg.channel.send({ content: `<@${winner.id}>`, embeds: [winEmbed] });
            } catch (err) { console.error(err); }
        }, duration * 60 * 1000);
        return;
    }

    if (command === 'admin_giftcode') {
        const type = ctx.getString('type', 0);
        const amount = ctx.getInteger('amount', 1);
        const itemId = ctx.getString('item_id', 2);

        if (amount <= 0) return ctx.reply({ content: "❌ Số lượng phải lớn hơn 0!", ephemeral: true });
        if ((type === 'card' || type === 'pack') && !itemId) return ctx.reply({ content: "❌ Bạn phải nhập `item_id` (ID Thẻ / Tên Pack)!", ephemeral: true });

        const code = Math.random().toString(36).substring(2, 10).toUpperCase();
        db._GLOBAL_.giftcodes[code] = { type, amount, itemId: itemId ? itemId.toLowerCase() : null, creator: 'ADMIN', maxUses: Infinity, redeemedBy: [] };
        saveDB(db);

        try {
            await ctx.user.send(`🛠️ **[ADMIN] MÃ GIFTCODE HỆ THỐNG MỚI:** \`${code}\`\nSố lượt nhập: **Không giới hạn (mỗi người 1 lần)**\nĐược tạo bởi: Bạn.`);
        } catch(e) {}

        return ctx.reply({ content: `✅ [ADMIN] Đã tạo mã Giftcode Server thành công!\nKiểm tra tin nhắn DM để lấy mã.`, ephemeral: true });
    }

    if (command === 'admin_buff_rates') {
        activeBuffs.dropChance = ctx.getInteger('drop_chance', 0);
        activeBuffs.c = ctx.getInteger('c', 1);
        activeBuffs.r = ctx.getInteger('r', 2);
        activeBuffs.sr = ctx.getInteger('sr', 3);
        activeBuffs.ur = ctx.getInteger('ur', 4);
        activeBuffs.lsr = ctx.getInteger('lsr', 5);
        return ctx.reply(`✅ Đã cập nhật tỷ lệ rớt thẻ tùy chỉnh thành công! (Tỷ lệ rớt: ${activeBuffs.dropChance}%)`);
    }

    if (command === 'admin_clear_buff') {
        activeBuffs = { dropChance: 5, c: 60, r: 25, sr: 10, ur: 4.5, lsr: 0.5 };
        return ctx.reply("✅ Đã khôi phục tỷ lệ rớt thẻ về mặc định! (Tỷ lệ rớt: 5%)");
    }

    if (command === 'admin_reset_stock') {
        refreshStock();
        return ctx.reply("✅ **Đã ép làm mới Chợ Trời (Stock) thành công!** Hãy dùng lệnh `/stock` để kiểm tra.");
    }
}

client.on('messageCreate', async (message) => {
    if (message.author.bot) return;

    let db = loadDB();
    const userId = message.author.id;

    if (db[userId]) {
        if (message.guild && (!db._GLOBAL_.activeGuilds || !db._GLOBAL_.activeGuilds.includes(message.guild.id))) return;

        const now = Date.now();
        const cdMs = 60 * 1000;
        if (!db[userId].lastChatTime) db[userId].lastChatTime = 0;

        if (now - db[userId].lastChatTime >= cdMs) {
            db[userId].lastChatTime = now;
            
            let currentDropChance = activeBuffs.dropChance;
            if (isWeekend()) currentDropChance *= 2; 

            const isCardDrop = (Math.random() * 100) < currentDropChance;

            if (isCardDrop) { 
                const pawnRate = activeBuffs.sr;
                const totalRate = activeBuffs.c + activeBuffs.r + activeBuffs.sr + activeBuffs.ur + activeBuffs.lsr + pawnRate;
                const roll = Math.random() * totalRate;
                let cur = 0;
                let chosenRarity = 'C';
                if (roll <= (cur += activeBuffs.c)) chosenRarity = 'C';
                else if (roll <= (cur += activeBuffs.r)) chosenRarity = 'R';
                else if (roll <= (cur += activeBuffs.sr)) chosenRarity = 'SR';
                else if (roll <= (cur += activeBuffs.ur)) chosenRarity = 'UR';
                else if (roll <= (cur += activeBuffs.lsr)) chosenRarity = 'LSR';
                else chosenRarity = 'Pawn'; 

                let list;
                if (chosenRarity === 'Pawn') {
                    list = Object.values(cardsData).filter(c => c.rarity === 'Pawn');
                } else {
                    list = Object.values(cardsData).filter(c => c.rarity === chosenRarity && parseInt(c.id) >= 1 && parseInt(c.id) <= 51);
                }
                
                const card = list.length > 0 ? list[Math.floor(Math.random() * list.length)] : { id: '1', name: 'Thẻ Mặc Định', rarity: 'C', image: null };
                
                const isNew = !db[userId].inventory[card.id];
                db[userId].inventory[card.id] = (db[userId].inventory[card.id] || 0) + 1;
                saveDB(db);

                try { message.react(customEmojis[card.rarity] || '🃏').catch(()=>{}); } catch(e){}

                const dropEmbed = new EmbedBuilder()
                    .setColor(isNew ? '#E91E63' : '#2ECC71')
                    .setDescription(`🎉 <@${userId}> vừa nhặt được ${customEmojis[card.rarity] || ''} **[${card.id}] ${card.name}** [${card.rarity}] dưới đất!\n${isNew ? '🌟 *Thẻ mới đã được thêm vào bộ sưu tập!*' : '🔄 *Thẻ trùng lặp đã được cất vào kho.*'}`)
                    .setThumbnail(card.image || lockedImages[card.rarity]);

                message.channel.send({ embeds: [dropEmbed] }).catch(()=>{});
            } else {
                db[userId].points += 5;
                saveDB(db);
            }
        }
    }

    if (!message.content.startsWith(config.prefix)) return;

    const args = message.content.slice(config.prefix.length).trim().split(/ +/);
    const cmd = args.shift().toLowerCase();

    const fakeCtx = {
        user: message.author,
        commandName: cmd,
        eventObj: message,
        isInteraction: false,
        reply: async (content) => message.reply(content),
        getString: (name, idx) => args[idx],
        getInteger: (name, idx) => parseInt(args[idx])
    };
    try { await handleCommand(fakeCtx); } catch (err) { console.error(err); }
});

client.on('interactionCreate', async (interaction) => {
    if (interaction.isButton()) {
        
        // --- XỬ LÝ NÚT PHẢN HỒI GIAO DỊCH TRADE ---
        if (interaction.customId.startsWith('trdy_') || interaction.customId.startsWith('trdn_')) {
            const parts = interaction.customId.split('_');
            const action = parts[0];
            const userA = parts[1];
            const userB = parts[2];
            
            if (interaction.user.id !== userB) return interaction.reply({ content: "❌ Bạn không phải là người được mời giao dịch!", ephemeral: true });

            if (action === 'trdn') { // Từ chối
                return interaction.update({ content: `❌ <@${userB}> đã **từ chối** giao dịch với <@${userA}>.`, embeds: [], components: [] });
            }

            if (action === 'trdy') { // Đồng ý
                const cardA = parts[3];
                const cardB = parts[4];
                let db = loadDB();

                if (!db[userA].inventory[cardA] || db[userA].inventory[cardA] <= 0 || !db[userB].inventory[cardB] || db[userB].inventory[cardB] <= 0) {
                    return interaction.update({ content: "❌ Giao dịch thất bại! Một trong hai người không còn giữ đủ thẻ.", embeds: [], components: [] });
                }

                // Kiểm tra công thức Thẻ Đôi (Couple ID 52 - 59)
                let recipeId = null;
                for (const [rId, rData] of Object.entries(fusionRecipes)) {
                    if ((rData.req.includes(cardA) && rData.req.includes(cardB)) && cardA !== cardB) {
                        recipeId = rId;
                        break;
                    }
                }

                if (recipeId) {
                    // Đúng cặp thẻ => Thiêu rụi nguyên liệu, phát thẻ Couple cho cả 2 người
                    db[userA].inventory[cardA]--; if (db[userA].inventory[cardA] <= 0) delete db[userA].inventory[cardA];
                    db[userB].inventory[cardB]--; if (db[userB].inventory[cardB] <= 0) delete db[userB].inventory[cardB];
                    
                    db[userA].inventory[recipeId] = (db[userA].inventory[recipeId] || 0) + 1;
                    db[userB].inventory[recipeId] = (db[userB].inventory[recipeId] || 0) + 1;
                    saveDB(db);

                    const cpCard = cardsData[recipeId];
                    await interaction.update({ content: `💞 **PHÉP MÀU XẢY RA!** 💞\n<@${userA}> và <@${userB}> vừa trao đổi đúng cặp thẻ định mệnh **[${cardA}]** và **[${cardB}]**!\nHai thẻ nguyên liệu đã dung hợp. **Cả 2 người** đều nhận được thẻ **[${recipeId}] ${cpCard ? cpCard.name : 'Couple'}**!`, embeds: [], components: [] });
                } else {
                    // Trade bình thường
                    db[userA].inventory[cardA]--; if (db[userA].inventory[cardA] <= 0) delete db[userA].inventory[cardA];
                    db[userB].inventory[cardB]--; if (db[userB].inventory[cardB] <= 0) delete db[userB].inventory[cardB];

                    db[userA].inventory[cardB] = (db[userA].inventory[cardB] || 0) + 1;
                    db[userB].inventory[cardA] = (db[userB].inventory[cardA] || 0) + 1;
                    saveDB(db);

                    await interaction.update({ content: `✅ **GIAO DỊCH THÀNH CÔNG!**\n<@${userA}> và <@${userB}> đã trao đổi thẻ thành công!`, embeds: [], components: [] });
                }

                try {
                    const owner = await client.users.fetch(config.ownerId);
                    if (owner) await owner.send(`💱 **TRADE LOG:** User <@${userA}> vừa đổi thẻ **[${cardA}]** lấy thẻ **[${cardB}]** của User <@${userB}>. (Tạo Couple: ${recipeId ? 'CÓ' : 'KHÔNG'})`);
                } catch(e) {}
                return;
            }
        }

        // --- XỬ LÝ NÚT TIẾN HÓA MÙA 2 (RESET SEASON) ---
        if (interaction.customId.startsWith('deck_reset_')) {
            const uid = interaction.customId.split('_')[2];
            if (interaction.user.id !== uid) return interaction.reply({ content: "❌ Chỉ chủ tài khoản mới được thao tác!", ephemeral: true });
            
            const confirmRow = new ActionRowBuilder().addComponents(
                new ButtonBuilder().setCustomId(`deck_doreset_${uid}`).setLabel('XÁC NHẬN RESET').setStyle(ButtonStyle.Danger),
                new ButtonBuilder().setCustomId(`deck_cancelreset_${uid}`).setLabel('Hủy Bỏ').setStyle(ButtonStyle.Secondary)
            );
            return interaction.reply({ 
                content: "⚠️ **CẢNH BÁO TIẾN HÓA MÙA MỚI:**\n\nBạn đã thu thập đủ 51 Thẻ Cơ Bản! Nếu chọn Reset Mùa:\n- Toàn bộ **Thẻ ID 1-51** của bạn sẽ biến mất.\n- Toàn bộ **Điểm (Points)** và **Các Pack đang có** sẽ mất trắng.\n- Bù lại, bạn nhận được 1 thẻ **LSR Giới Hạn** ngẫu nhiên (ID 367 hoặc 369) và **Quyền truy cập khu vực Pawn trong Chợ Trời**.\n- Các thẻ đặc biệt (Couple, Pawn) vẫn sẽ được giữ lại.\n\nBạn có chắc chắn muốn Reset không?", 
                components: [confirmRow], 
                ephemeral: true 
            });
        }

        if (interaction.customId.startsWith('deck_cancelreset_')) {
            return interaction.update({ content: "Đã hủy thao tác Reset Mùa.", components: [] });
        }

        if (interaction.customId.startsWith('deck_doreset_')) {
            const uid = interaction.customId.split('_')[2];
            let db = loadDB();

            let hasAllBase = true;
            for (let i = 1; i <= 51; i++) {
                if (!db[uid].inventory[i.toString()] || db[uid].inventory[i.toString()] <= 0) {
                    hasAllBase = false; break;
                }
            }
            if (!hasAllBase) return interaction.update({ content: "❌ Bạn không còn đủ 51 thẻ cơ bản để thực hiện Reset!", components: [] });

            Object.keys(db[uid].inventory).forEach(id => {
                const numId = parseInt(id);
                if (numId >= 1 && numId <= 51) delete db[uid].inventory[id]; 
            });
            db[uid].points = 0;
            db[uid].packs = { basic: 0, advanced: 0, premium: 0, master: 0, divine: 0 };
            db[uid].season2 = true; 
            
            const rewardId = Math.random() < 0.5 ? '367' : '369';
            db[uid].inventory[rewardId] = (db[uid].inventory[rewardId] || 0) + 1;
            saveDB(db);

            return interaction.update({ content: `🎉 **CHÚC MỪNG BẠN ĐÃ TIẾN HÓA MÙA THÀNH CÔNG!** 🎉\nKho đồ của bạn đã được thanh tẩy. Chào mừng đến với Mùa 2!\nPhần thưởng đền bù của bạn là: **Thẻ Giới Hạn [${rewardId}] (LSR)**! Đặc quyền Mùa 2 đã mở trong \`/stock\`.`, components: [] });
        }

        if (interaction.customId.startsWith('deck_prev_') || interaction.customId.startsWith('deck_next_')) {
            const parts = interaction.customId.split('_');
            const action = parts[1];
            const authorId = parts[2];

            if (interaction.user.id !== authorId) return interaction.reply({ content: "❌ Bạn không thể điều khiển kho đồ của người khác!", ephemeral: true });

            let session = deckSessions[authorId];
            if (!session) return interaction.reply({ content: "❌ Phiên xem thẻ đã hết hạn. Vui lòng dùng lệnh `/deck` lại.", ephemeral: true });

            if (action === 'prev') {
                session.index = (session.index - 1 + session.list.length) % session.list.length;
            } else if (action === 'next') {
                session.index = (session.index + 1) % session.list.length;
            }

            let db = loadDB();
            let cardId = session.list[session.index];
            let info = cardsData[cardId] || { id: cardId, name: `Thẻ ${cardId}`, rarity: 'C', description: 'Chưa có thông tin', image: 'https://via.placeholder.com/200x300.png' };
            let ownedCount = db[authorId].inventory[cardId] || 0;
            let isOwned = ownedCount > 0;

            let embed = new EmbedBuilder()
                .setColor(isOwned ? '#2ECC71' : '#7F8C8D')
                .setTitle(`Bộ sưu tập của ${db[authorId].profile.name} - ${session.index + 1}/${session.list.length}`)
                .setDescription(
                    isOwned
                        ? `[${info.id}] **${info.name}**\nĐộ hiếm: **${info.rarity}**\nSở hữu: **${ownedCount}** thẻ\n\n📝 **Mô tả:** ${info.description}`
                        : `[${info.id}] **??????**\nĐộ hiếm: **${info.rarity}**\nSở hữu: **0** thẻ\n\n📝 **Mô tả:** ??????`
                )
                .setImage(isOwned ? info.image : (lockedImages[info.rarity] || lockedImages['C']));

            return interaction.update({ embeds: [embed] });
        }

        // --- XỬ LÝ NÚT MUA HÀNG CHỢ TRỜI (TỰ ĐỘNG CHIA NHIỀU ActionRow TRÁNH LỖI OVERFLOW > 5 NÚT) ---
        if (interaction.customId.startsWith('buystock_')) {
            let db = loadDB();
            const userId = interaction.user.id;
            if (!db[userId]) return interaction.reply({ content: "⚠️ Bạn chưa đăng ký tài khoản!", ephemeral: true });

            const slotIndex = parseInt(interaction.customId.split('_')[1]);
            const item = db._GLOBAL_.stock[slotIndex];
            
            if (!item) return interaction.reply({ content: "❌ Mặt hàng này tại Chợ trời không tồn tại hoặc chợ đã reset!", ephemeral: true });
            if (item.isS2Exclusive && !db[userId].season2) return interaction.reply({ content: "❌ Bạn phải Tiến hóa Mùa 2 mới có quyền mua slot này!", ephemeral: true });
            if (item.qty <= 0) return interaction.reply({ content: "❌ Mặt hàng này tại Chợ trời đã hết hàng!", ephemeral: true });
            if (db[userId].points < item.salePrice) return interaction.reply({ content: `❌ Bạn không đủ điểm! Cần **${item.salePrice} Điểm**.`, ephemeral: true });

            db[userId].points -= item.salePrice;
            item.qty -= 1;
            
            let replyMsg = "";
            if (item.type === 'pack') {
                db[userId].packs[item.pack] = (db[userId].packs[item.pack] || 0) + 1;
                replyMsg = `🎉 Mua thành công **1x Pack ${item.pack.toUpperCase()}** từ Chợ trời với giá **${item.salePrice} Điểm**!`;
            } else if (item.type === 'card') {
                const card = cardsData[item.cardId] || { id: item.cardId, name: `Thẻ ${item.cardId}`, rarity: 'C' };
                db[userId].inventory[item.cardId] = (db[userId].inventory[item.cardId] || 0) + 1;
                replyMsg = `🎉 Mua thành công thẻ **[${card.id}] ${card.name} [${card.rarity}]** từ Chợ trời với giá **${item.salePrice} Điểm**!`;
            }
            
            saveDB(db);
            
            const row1 = new ActionRowBuilder();
            const row2 = new ActionRowBuilder();
            let addedCount = 0;

            db._GLOBAL_.stock.forEach((stk, idx) => {
                if (stk.isS2Exclusive && !db[userId].season2) return; 
                const btn = new ButtonBuilder()
                    .setCustomId(`buystock_${idx}`)
                    .setLabel(`Mua Slot ${idx + 1}`)
                    .setStyle(stk.isS2Exclusive ? ButtonStyle.Secondary : ButtonStyle.Success)
                    .setDisabled(stk.qty <= 0);

                if (addedCount < 5) {
                    row1.addComponents(btn);
                } else {
                    row2.addComponents(btn);
                }
                addedCount++;
            });

            const comps = [];
            if (row1.components.length > 0) comps.push(row1);
            if (row2.components.length > 0) comps.push(row2);

            await interaction.message.edit({ components: comps });
            return interaction.reply({ content: replyMsg, ephemeral: true });
        }
    }

    if (interaction.isButton() && interaction.customId.startsWith('insp_')) {
        if (interaction.user.id !== config.ownerId) return interaction.reply({content: "⛔ Bạn không có quyền Admin!", ephemeral: true});
        const parts = interaction.customId.split('_');
        const action = parts[1]; 
        const targetId = parts[2];
        
        let title = 'Thao tác';
        if (action === 'addpt') title = 'Thêm Điểm';
        else if (action === 'subpt') title = 'Trừ Điểm';
        else if (action === 'addcd') title = 'Thêm Thẻ';
        else if (action === 'subcd') title = 'Trừ Thẻ';
        else if (action === 'addpk') title = 'Thêm Pack';
        else if (action === 'subpk') title = 'Trừ Pack';

        const modal = new ModalBuilder()
            .setCustomId(`modalinsp_${action}_${targetId}`)
            .setTitle(title);
        
        if (action === 'addpt' || action === 'subpt') {
            const amountInput = new TextInputBuilder().setCustomId('amount').setLabel('Số lượng điểm:').setStyle(TextInputStyle.Short).setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(amountInput));
        } else if (action === 'addcd' || action === 'subcd') {
            const cardInput = new TextInputBuilder().setCustomId('card_id').setLabel('ID Thẻ (VD: 1, 5, 23):').setStyle(TextInputStyle.Short).setRequired(true);
            const amountInput = new TextInputBuilder().setCustomId('amount').setLabel('Số lượng:').setStyle(TextInputStyle.Short).setValue("1").setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(cardInput), new ActionRowBuilder().addComponents(amountInput));
        } else if (action === 'addpk' || action === 'subpk') {
            const packInput = new TextInputBuilder().setCustomId('pack_id').setLabel('Tên Pack (basic, advanced...):').setStyle(TextInputStyle.Short).setRequired(true);
            const amountInput = new TextInputBuilder().setCustomId('amount').setLabel('Số lượng:').setStyle(TextInputStyle.Short).setValue("1").setRequired(true);
            modal.addComponents(new ActionRowBuilder().addComponents(packInput), new ActionRowBuilder().addComponents(amountInput));
        }
        return await interaction.showModal(modal);
    }

    if (interaction.isModalSubmit() && interaction.customId.startsWith('modalinsp_')) {
        const parts = interaction.customId.split('_');
        const action = parts[1];
        const targetId = parts[2];
        
        let db = loadDB();
        if (!db[targetId]) return interaction.reply({ content: "❌ Người chơi không tồn tại.", ephemeral: true });
        
        if (action === 'addpt' || action === 'subpt') {
            const amt = parseInt(interaction.fields.getTextInputValue('amount'));
            if (isNaN(amt) || amt <= 0) return interaction.reply({ content: "❌ Số lượng không hợp lệ.", ephemeral: true });
            
            if (action === 'addpt') db[targetId].points += amt;
            else db[targetId].points = Math.max(0, db[targetId].points - amt);
            
            saveDB(db);
            return interaction.reply({ content: `✅ Đã **${action === 'addpt' ? 'CỘNG' : 'TRỪ'} ${amt} Điểm** cho <@${targetId}>.\n💰 Số dư mới: **${db[targetId].points}**`, ephemeral: true });
        }
        
        if (action === 'addcd' || action === 'subcd') {
            const cId = interaction.fields.getTextInputValue('card_id');
            const amt = parseInt(interaction.fields.getTextInputValue('amount'));
            if (!cardsData[cId]) return interaction.reply({ content: `❌ Thẻ mang ID **${cId}** không tồn tại trong data.`, ephemeral: true });
            if (isNaN(amt) || amt <= 0) return interaction.reply({ content: "❌ Số lượng không hợp lệ.", ephemeral: true });
            
            if (action === 'addcd') {
                db[targetId].inventory[cId] = (db[targetId].inventory[cId] || 0) + amt;
            } else {
                if (!db[targetId].inventory[cId] || db[targetId].inventory[cId] < amt) {
                    return interaction.reply({ content: `❌ Không đủ thẻ! Người này chỉ có **${db[targetId].inventory[cId] || 0}** thẻ này.`, ephemeral: true });
                }
                db[targetId].inventory[cId] -= amt;
                if (db[targetId].inventory[cId] === 0) delete db[targetId].inventory[cId];
            }
            saveDB(db);
            return interaction.reply({ content: `✅ Đã **${action === 'addcd' ? 'THÊM' : 'TRỪ'} ${amt} thẻ** [${cId}] ${cardsData[cId].name} cho <@${targetId}>.`, ephemeral: true });
        }

        if (action === 'addpk' || action === 'subpk') {
            const pId = interaction.fields.getTextInputValue('pack_id').toLowerCase().trim();
            const amt = parseInt(interaction.fields.getTextInputValue('amount'));
            if (!packRates[pId]) return interaction.reply({ content: `❌ Pack mang tên **${pId}** không tồn tại. (basic, advanced, premium, master, divine)`, ephemeral: true });
            if (isNaN(amt) || amt <= 0) return interaction.reply({ content: "❌ Số lượng không hợp lệ.", ephemeral: true });
            
            if (action === 'addpk') {
                db[targetId].packs[pId] = (db[targetId].packs[pId] || 0) + amt;
            } else {
                if (!db[targetId].packs[pId] || db[targetId].packs[pId] < amt) {
                    return interaction.reply({ content: `❌ Không đủ Pack! Người này chỉ có **${db[targetId].packs[pId] || 0}** Pack này.`, ephemeral: true });
                }
                db[targetId].packs[pId] -= amt;
            }
            saveDB(db);
            return interaction.reply({ content: `✅ Đã **${action === 'addpk' ? 'THÊM' : 'TRỪ'} ${amt} Pack ${pId.toUpperCase()}** cho <@${targetId}>.`, ephemeral: true });
        }
    }

    if (!interaction.isChatInputCommand()) return;
    await interaction.deferReply(); 

    const ctx = {
        user: interaction.user,
        commandName: interaction.commandName,
        eventObj: interaction,
        isInteraction: true,
        reply: async (content) => interaction.editReply(content),
        getString: (name, idx) => interaction.options.getString(name),
        getInteger: (name, idx) => interaction.options.getInteger(name),
        getUser: (name) => interaction.options.getUser(name)
    };

    try {
        await handleCommand(ctx);
    } catch (err) {
        console.error(err);
        await interaction.editReply({ content: "⚠️ Đã xảy ra lỗi khi thực thi lệnh!" }).catch(()=>{});
    }
});

client.login(config.token);
