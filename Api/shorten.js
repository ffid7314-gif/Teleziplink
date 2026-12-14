import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';

const SUPABASE_URL = process.env.SUPABASE_URL || 'https://njajimfxgeeqottqtfps.supabase.co';
const SUPABASE_KEY = process.env.SUPABASE_KEY;
const MINI_APP_BASE = 'https://t.me/Teleziplink_bot/httpsteleziplinkninevercel';

export default async function handler(req, res) {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

    if (req.method === 'OPTIONS') {
        return res.status(200).end();
    }

    if (req.method !== 'GET' && req.method !== 'POST') {
        return res.status(405).json({ status: 'error', message: 'Method not allowed' });
    }

    if (!SUPABASE_KEY) {
        return res.status(500).json({ status: 'error', message: 'SUPABASE_KEY is missing on server.' });
    }

    try {
        const body = req.method === 'POST'
            ? (typeof req.body === 'string' ? JSON.parse(req.body) : (req.body || {}))
            : {};

        const apiKey = (req.query?.api || req.query?.api_key || body.api || body.api_key || '').trim();
        let longUrl = (req.query?.url || body.url || '').trim();
        const customAlias = (req.query?.alias || body.alias || '').trim();
        const format = (req.query?.format || body.format || 'json').toLowerCase();

        if (!apiKey) {
            return res.status(401).json({ status: 'error', message: 'API key is required.' });
        }

        if (!longUrl) {
            return res.status(400).json({ status: 'error', message: 'Destination URL is required.' });
        }

        if (!/^https?:\/\//i.test(longUrl)) {
            if (/^[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/.test(longUrl)) {
                longUrl = `https://${longUrl}`;
            } else {
                return res.status(400).json({ status: 'error', message: 'Valid destination URL is required.' });
            }
        }

        const supabase = createClient(SUPABASE_URL, SUPABASE_KEY);

        const { data: user, error: userErr } = await supabase
            .from('users')
            .select('id, is_blocked')
            .eq('api_key', apiKey)
            .single();

        if (userErr || !user) {
            return res.status(401).json({ status: 'error', message: 'Invalid API key.' });
        }

        if (user.is_blocked) {
            return res.status(403).json({ status: 'error', message: 'Account is blocked.' });
        }

        let shortId;
        if (customAlias) {
            if (!/^[a-zA-Z0-9_-]{3,32}$/.test(customAlias)) {
                return res.status(400).json({
                    status: 'error',
                    message: 'Alias must be 3-32 characters (letters, numbers, - or _).'
                });
            }

            const { data: existingAlias } = await supabase
                .from('links')
                .select('id')
                .eq('short_id', customAlias)
                .limit(1);

            if (existingAlias && existingAlias.length > 0) {
                return res.status(409).json({ status: 'error', message: 'Custom alias is already taken.' });
            }

            shortId = customAlias;
        } else {
            shortId = crypto.randomBytes(4).toString('hex').slice(0, 6);
        }

        const { error: insertErr } = await supabase
            .from('links')
            .insert([{ original_url: longUrl, short_id: shortId, user_id: user.id }]);

        if (insertErr) {
            throw insertErr;
        }

        const shortenedUrl = `${MINI_APP_BASE}?startapp=link_${shortId}`;

        if (format === 'text') {
            res.setHeader('Content-Type', 'text/plain');
            return res.status(200).send(shortenedUrl);
        }

        return res.status(200).json({
            status: 'success',
            shortenedUrl,
            short_id: shortId
        });
    } catch (error) {
        return res.status(500).json({ status: 'error', message: error.message });
    }
}
