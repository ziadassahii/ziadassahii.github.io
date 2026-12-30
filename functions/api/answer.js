/* POST /api/answer — owner only (header X-Admin-Password === ADMIN_PASSWORD).
   Body {id, answer, mode: 'reply'|'quote'|'post', tweetId?, question?}
   Publishes the answer on X when X_ACCESS_TOKEN is configured; otherwise
   returns a compose-intent URL so the owner finishes posting in one click.
   Either way the question is marked "posted" and leaves the public site. */
import { json, cleanText, ownerAuthorized, preflight } from '../_lib.js';

export function onRequestOptions() { return preflight(); }

export async function onRequestPost(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'Database not configured yet.' }, 503);
  if (!env.ADMIN_PASSWORD) return json({ ok: false, error: 'Owner password is not configured on the server.' }, 503);
  if (!ownerAuthorized(request, env)) return json({ ok: false, error: 'Unauthorized.' }, 401);

  let body;
  try { body = await request.json(); } catch (err) { return json({ ok: false, error: 'Invalid JSON.' }, 400); }

  const id = cleanText(body.id, 40);
  const answer = cleanText(body.answer, 280);
  const mode = ['reply', 'quote', 'post'].includes(body.mode) ? body.mode : 'reply';
  if (!id) return json({ ok: false, error: 'Missing question id.' }, 400);
  if (!answer) return json({ ok: false, error: 'Answer is empty.' }, 400);

  const row = await env.DB.prepare(
    'SELECT id, question, tweet_id FROM questions WHERE id = ? AND status = ?'
  ).bind(id, 'pending').first();
  if (!row) return json({ ok: false, error: 'Question not found (already answered or expired).' }, 404);

  const handle = String(env.X_HANDLE || 'ziadassahi').replace(/^@/, '');
  let url = '';

  if (env.X_ACCESS_TOKEN) {
    const payload = { text: answer };
    if (row.tweet_id && mode === 'quote') payload.quote_tweet_id = String(row.tweet_id);
    else if (row.tweet_id && mode === 'reply') payload.reply = { in_reply_to_tweet_id: String(row.tweet_id) };
    const res = await fetch('https://api.x.com/2/tweets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${env.X_ACCESS_TOKEN}` },
      body: JSON.stringify(payload),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      return json({ ok: false, error: (data && (data.detail || data.title)) || 'X rejected the post.' }, 502);
    }
    const tweetId = data && data.data && data.data.id;
    url = tweetId ? `https://x.com/${handle}/status/${tweetId}` : '';
  } else {
    const text = row.tweet_id && mode !== 'post'
      ? answer
      : `@${handle} ${row.question}\n\n${answer}`;
    url = 'https://x.com/intent/post?text=' + encodeURIComponent(text);
  }

  await env.DB.prepare(
    "UPDATE questions SET status = 'posted', answer = ?, answer_url = ?, answered_at = datetime('now') WHERE id = ?"
  ).bind(answer, url, id).run();

  return json({ ok: true, url, itemId: id });
}
