/* POST /api/ask — body {question, asker?, lang?, page?}
   Saves the question as "pending" and emails the owner. Rate limit:
   max 10 questions per IP per hour (IP is stored hashed only). */
import { json, cleanText, sha256Hex, sendEmail, preflight } from '../_lib.js';

export function onRequestOptions() { return preflight(); }

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'Database not configured yet.' }, 503);

  let body;
  try { body = await request.json(); } catch (err) { return json({ ok: false, error: 'Invalid JSON.' }, 400); }

  const question = cleanText(body.question, 1000);
  if (question.length < 2) return json({ ok: false, error: 'Question is empty.' }, 400);
  const asker = cleanText(body.asker, 60);
  const lang = cleanText(body.lang, 10) || 'en';
  const page = cleanText(body.page, 300);

  let ipHash = '';
  try { ipHash = await sha256Hex(request.headers.get('cf-connecting-ip') || 'unknown'); } catch (err) {}
  if (ipHash) {
    const row = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM questions WHERE ip_hash = ? AND created_at > datetime('now','-1 hour')"
    ).bind(ipHash).first();
    if (row && row.n >= 10) return json({ ok: false, error: 'Too many questions — try again later.' }, 429);
  }

  const id = Math.random().toString(36).slice(2, 10);
  await env.DB.prepare(
    "INSERT INTO questions (id, question, asker, lang, page, status, ip_hash) VALUES (?, ?, ?, ?, ?, 'pending', ?)"
  ).bind(id, question, asker, lang, page, ipHash).run();

  await sendEmail(env, 'سؤال جديد في «اسألني»', [
    `سؤال جديد (${lang}):`,
    '',
    question,
    asker ? `من: ${asker}` : 'زائر مجهول',
    '',
    page || '—',
    '',
    'رد عليه من الموقع (زر Answer تحت السؤال) وهيتنشر على X ويختفي من السايت.',
  ].join('\n'));

  return json({ ok: true, item: { id, question, asker, lang, status: 'pending', createdAt: Date.now() } });
}
