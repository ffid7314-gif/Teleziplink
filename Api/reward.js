import { createClient } from '@supabase/supabase-js';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://njajimfxgeeqottqtfps.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY;

export default async function handler(req, res) {
    if (req.method !== 'POST') {
        return res.status(405).json({ error: 'Method not allowed' });
    }

    if (!SUPABASE_KEY) {
        return res.status(500).json({ error: 'SUPABASE_KEY is missing on server.' });
    }

    try {
        const body = typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {});
        const { short_id, clicker_tg_id } = body;

        if (!short_id) {
            return res.status(400).json({ error: 'short_id is required.' });
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);
        const clickerId = Number(clicker_tg_id) || 0;

        // 1. Fetch the short link
        const { data: link, error: linkErr } = await supabase
            .from('links')
            .select('id, user_id, clicks, earnings')
            .eq('short_id', short_id)
            .single();

        if (linkErr || !link) {
            return res.status(404).json({ error: 'Link not found.' });
        }

        // 2. Fetch the link owner
        const { data: owner, error: ownerErr } = await supabase
            .from('users')
            .select('id, telegram_id, balance, today_earnings, total_clicks, is_blocked')
            .eq('id', link.user_id)
            .single();

        if (ownerErr || !owner) {
            return res.status(404).json({ error: 'Link owner not found.' });
        }

        if (owner.is_blocked) {
            return res.status(200).json({ skipped: true, reason: 'owner_blocked' });
        }

        // 3. Server-side anti-cheat: block self-clicks & duplicate views
        if (clickerId && Number(owner.telegram_id) === clickerId) {
            return res.status(200).json({ skipped: true, reason: 'self_click' });
        }

        if (clickerId) {
            const { data: existingLogs } = await supabase
                .from('click_logs')
                .select('id')
                .eq('link_id', link.id)
                .eq('clicker_tg_id', clickerId)
                .limit(1);

            if (existingLogs && existingLogs.length > 0) {
                return res.status(200).json({ skipped: true, reason: 'duplicate' });
            }
        }

        // 4. Load CPM & referral % from settings
        const { data: settings } = await supabase
            .from('settings')
            .select('cpm, refer_percent')
            .limit(1)
            .single();

        const cpm = parseFloat(settings?.cpm ?? 2) || 0;
        const referPercent = parseFloat(settings?.refer_percent ?? 10) || 0;
        const earning = cpm / 1000;

        // 5. Log click
        await supabase.from('click_logs').insert([
            { link_id: link.id, clicker_tg_id: clickerId }
        ]);

        // 6. Update link stats
        await supabase
            .from('links')
            .update({
                clicks: (link.clicks || 0) + 1,
                earnings: parseFloat(link.earnings || 0) + earning
            })
            .eq('id', link.id);

        // 7. Credit link owner
        await supabase
            .from('users')
            .update({
                balance: parseFloat(owner.balance || 0) + earning,
                today_earnings: parseFloat(owner.today_earnings || 0) + earning,
                total_clicks: (owner.total_clicks || 0) + 1
            })
            .eq('id', owner.id);

        // 8. Credit referrer commission (if referred)
        if (referPercent > 0 && owner.telegram_id) {
            const { data: referral } = await supabase
                .from('referrals')
                .select('id, referrer_tg_id, status')
                .eq('referred_tg_id', owner.telegram_id)
                .limit(1)
                .single();

            if (referral?.referrer_tg_id) {
                const commission = earning * (referPercent / 100);
                const { data: referrer } = await supabase
                    .from('users')
                    .select('id, balance')
                    .eq('telegram_id', referral.referrer_tg_id)
                    .single();

                if (referrer) {
                    await supabase
                        .from('users')
                        .update({
                            balance: parseFloat(referrer.balance || 0) + commission
                        })
                        .eq('id', referrer.id);

                    if (referral.status === 'pending') {
                        await supabase
                            .from('referrals')
                            .update({ status: 'active' })
                            .eq('id', referral.id);
                    }
                }
            }
        }

        return res.status(200).json({ success: true, earned: earning });
    } catch (error) {
        return res.status(500).json({ error: error.message });
    }
}
