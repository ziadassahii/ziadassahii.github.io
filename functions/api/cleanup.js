/* Weekly maintenance — call once a week (e.g. cron-job.org):
   GET|POST /api/cleanup with header "x-cron-secret: $CRON_SECRET"
   (or ?secret=$CRON_SECRET). It:
     1. emails a weekly digest of still-pending questions (if Resend is set)
     2. deletes pending questions older than 7 days (weekly filter)
     3. deletes posted questions older than 90 days (keeps the DB lean) */
import { json, sendEmail } from '../_lib.js';

async function handle(context) {
  const { request, env } = context;
  if (!env.DB) return json({ ok: false, error: 'Database not configured yet.' }, 503);
  if (!env.CRON_SECRET) return json({ ok: false, error: 'CRON_SECRET is not configured.' }, 503);
  const url = new URL(request.url);
  const got = request.headers.get('x-cron-secret')
    || (request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '')
    || url.searchParams.get('secret') || '';
  if (got !== env.CRON_SECRET) return json({ ok: false, error: 'Unauthorized.' }, 401);

  const pending = await env.DB.prepare(
    "SELECT question, asker, created_at FROM questions WHERE status = 'pending' ORDER BY created_at ASC LIMIT 100"
  ).bind().all();

  let digestSent = false;
  const items = pending.results || [];
  if (items.length) {
    digestSent = await sendEmail(env, `ملخص أسبوعي: ${items.length} سؤال مستني ردّك`, items.map((q, i) =>
      `${i + 1}. ${q.question}${q.asker ? ' — ' + q.asker : ''} (${q.created_at})`
    ).join('\n'));
  }

  const expired = await env.DB.prepare(
    "DELETE FROM questions WHERE status = 'pending' AND created_at < datetime('now','-7 days')"
  ).run();
  const pruned = await env.DB.prepare(
    "DELETE FROM questions WHERE status = 'posted' AND answered_at IS NOT NULL AND answered_at < datetime('now','-90 days')"
  ).run();

  return json({
    ok: true,
    pending: items.length,
    digestSent,
    deletedExpired: (expired.meta && expired.meta.changes) || 0,
    deletedOldPosted: (pruned.meta && pruned.meta.changes) || 0,
  });
}

export const onRequestGet = handle;
export const onRequestPost = handle;
