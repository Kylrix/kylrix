/**
 * Kylrix scheduler cron worker.
 * Fires every minute and asks the app to lease and execute due scheduled jobs.
 * The app endpoint is authenticated with KYLRIX_INTERNAL_JOBS_SECRET; this worker
 * only holds the secret and never exposes job data.
 */
export default {
  async scheduled(_event, env, ctx) {
    ctx.waitUntil(tick(env));
  },

  async fetch() {
    return new Response('kylrix-scheduler-cron', {
      status: 200,
      headers: { 'content-type': 'text/plain', 'cache-control': 'no-store' },
    });
  },
};

async function tick(env) {
  const appUrl = String(env.KYLRIX_APP_URL || '').replace(/\/+$/, '');
  const secret = String(env.KYLRIX_JOBS_SECRET || '');
  if (!appUrl || !secret) {
    console.warn('[scheduler-cron] missing KYLRIX_APP_URL or KYLRIX_JOBS_SECRET');
    return;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);
  try {
    const response = await fetch(`${appUrl}/api/internal/runtime-functions`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-kylrix-jobs-secret': secret,
        'user-agent': 'kylrix-scheduler-cron/1.0',
      },
      body: JSON.stringify({ job: 'run_scheduled_jobs', payload: { batchSize: 8 } }),
      signal: controller.signal,
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.warn(`[scheduler-cron] tick failed ${response.status} ${text.slice(0, 200)}`);
      return;
    }
    const body = await response.json().catch(() => null);
    const result = body?.result || {};
    if ((result.leased || 0) > 0) {
      console.log(`[scheduler-cron] leased=${result.leased} executed=${result.executed} failed=${result.failed} released=${result.released}`);
    }
  } catch (error) {
    console.warn('[scheduler-cron] tick error:', error?.message || error);
  } finally {
    clearTimeout(timer);
  }
}
