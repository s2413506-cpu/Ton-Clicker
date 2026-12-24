const functions = require('firebase-functions');
const admin = require('firebase-admin');
const crypto = require('crypto');

admin.initializeApp();
const db = admin.firestore();

// ⚠️ ЗАМЕНИ НА СВОЙ ТОКЕН ИЗ @BotFather
const BOT_TOKEN = '9118340641:AAE7KPF_gVwi5n02qOsIWnHf05Qkc5zz_S0';

function verifyInitData(initData) {
  try {
    const urlParams = new URLSearchParams(initData);
    const hash = urlParams.get('hash');
    if (!hash) return null;
    urlParams.delete('hash');

    const dataCheckString = [...urlParams.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([k, v]) => `${k}=${v}`)
      .join('\n');

    const secretKey = crypto.createHmac('sha256', 'WebAppData').update(BOT_TOKEN).digest();
    const calculatedHash = crypto.createHmac('sha256', secretKey).update(dataCheckString).digest('hex');

    if (calculatedHash !== hash) return null;

    const user = JSON.parse(urlParams.get('user'));
    return user.id;
  } catch (e) {
    return null;
  }
}

exports.telegramWebhook = functions.https.onRequest(async (req, res) => {
  const update = req.body;
  console.log('Webhook update:', JSON.stringify(update));

  if (update.pre_checkout_query) {
    const q = update.pre_checkout_query;
    try {
      await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/answerPreCheckoutQuery`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pre_checkout_query_id: q.id, ok: true }),
      });
    } catch (e) { console.error('answerPreCheckoutQuery error:', e); }
    return res.status(200).send('ok');
  }

  if (update.message && update.message.successful_payment) {
    const payment = update.message.successful_payment;
    const telegramId = update.message.from.id;
    const payload = payment.invoice_payload;
    const totalAmount = payment.total_amount;

    console.log(`💰 Payment from ${telegramId}: payload=${payload}, amount=${totalAmount}`);

    const match = payload && payload.match(/^stars_pack_(\d+)$/);
    if (!match) {
      console.error('Unknown payload:', payload);
      return res.status(200).send('ok');
    }

    const starsToAdd = parseInt(match[1], 10);
    const playerId = 'tg_' + telegramId;
    const playerRef = db.collection('players').doc(playerId);

    try {
      await db.runTransaction(async (t) => {
        const doc = await t.get(playerRef);
        if (!doc.exists) {
          t.set(playerRef, {
            starsBalance: starsToAdd,
            myId: 'TON-' + Math.random().toString(36).substr(2, 4).toUpperCase(),
            balance: 0, perClickLevel: 0, autoLevel: 0,
            bonusPerClick: 0, bonusPerSecond: 0, totalClicks: 0,
            ownedGifts: {}, ownedNFTs: {}, ownedDailyNfts: [],
            dailyStreak: 0, totalDailyClaims: 0, lastClaimTime: 0,
            lastPlayedTime: Date.now(), accountValue: 0, friends: [],
            nickname: '', dailyNftPurchaseDate: '', lastDailyNftOpenedDate: '',
            rebirthCount: 0, rebirthNFTs: [], totalEarned: 0, fixVersion: 3,
            warningDismissed: false, boostForever: false,
            boostExpiresAt: 0, boostType: ''
          });
        } else {
          const current = doc.data().starsBalance || 0;
          t.update(playerRef, { starsBalance: current + starsToAdd });
        }
      });
      console.log(`✅ Начислено ${starsToAdd} звёзд игроку ${telegramId}`);
    } catch (e) { console.error('Ошибка начисления:', e); }
    return res.status(200).send('ok');
  }

  res.status(200).send('ok');
});
