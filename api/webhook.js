export default async function handler(req, res) {
  if (req.method === 'GET') {
    return res.status(200).json({ ok: true, status: 'Telezip webhook active' });
  }

  if (req.method !== 'POST') {
    return res.status(200).json({ ok: true });
  }

  const BOT_TOKEN = process.env.BOT_TOKEN;
  const MINI_APP_URL = 'https://teleziplink-nine.vercel.app';

  if (!BOT_TOKEN) {
    return res.status(500).json({ ok: false, error: 'BOT_TOKEN is missing in Vercel env' });
  }

  try {
    const update = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
    const message = update.message;

    if (message && message.chat && typeof message.text === 'string') {
      const text = message.text.trim();

      if (text.startsWith('/start')) {
        const rawName = message.from?.first_name || 'there';
        const safeName = rawName
          .replace(/&/g, '&amp;')
          .replace(/</g, '&lt;')
          .replace(/>/g, '&gt;');

        const welcomeText = [
          `⚡ <b>Welcome to Telezip, ${safeName}!</b>`,
          '',
          '🔗 Shorten any link, share it with your audience, and earn rewards on every valid view.',
          '',
          '👇 Tap below to open your dashboard:'
        ].join('\n');

        await fetch(`https://api.telegram.org/bot${BOT_TOKEN}/sendMessage`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            chat_id: message.chat.id,
            text: welcomeText,
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  {
                    text: '🚀 Open Telezip',
                    web_app: { url: MINI_APP_URL }
                  }
                ]
              ]
            }
          })
        });
      }
    }
  } catch (err) {
    console.error('Webhook error:', err);
  }

  return res.status(200).json({ ok: true });
}
