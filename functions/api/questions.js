/* GET /api/questions — public list for the site feed.
   Only pending questions are listed: once a question is answered and
   posted, it leaves the site (status "posted") and disappears here.
   Pending questions older than 7 days are expired on read (weekly filter). */
import { json, preflight } from '../_lib.js';

export function onRequestOptions() { return preflight(); }

export async function onRequestGet(context) {
  const { env } = context;
  if (!env.DB) return json({ ok: false, error: 'Database not configured yet.' }, 503);

  await env.DB.prepare(
    "UPDATE questions SET status = 'expired' WHERE status = 'pending' AND created_at < datetime('now','-7 days')"
  ).run();

  const { results } = await env.DB.prepare(
    `SELECT id, question, asker, lang, status, answer, answer_url AS answerUrl,
            tweet_id AS tweetId, created_at AS createdAt
       FROM questions
      WHERE status = 'pending'
      ORDER BY created_at DESC
      LIMIT 100`
  ).bind().all();
  return json({ items: results || [] });
}
