// Cloudflare Worker (Free): по расписанию дергает workflow_dispatch
// для .github/workflows/update-liquidity.yml в репозитории kkhlestunov-ka/reports
// (scheduled-запуски GitHub Actions задерживаются на часы, dispatch — почти сразу).
//
// Секреты воркера (Settings -> Variables and Secrets):
//   GITHUB_TOKEN  — fine-grained PAT: доступ к репозиторию kkhlestunov-ka/reports,
//                   Repository permissions -> Actions: Read and write
//   DISPATCH_KEY  — необязательный секрет для ручной проверки:
//                   GET https://<worker>.workers.dev/?key=<DISPATCH_KEY>
//
// Триггер (Settings -> Triggers -> Cron triggers): 0 * * * 1-5 (UTC, каждый час в :00 по будням)

const REPO = 'kkhlestunov-ka/reports';
const WORKFLOW = 'update-liquidity.yml';
const REF = 'main';

async function dispatchWorkflow(env) {
  const res = await fetch(
    `https://api.github.com/repos/${REPO}/actions/workflows/${WORKFLOW}/dispatches`,
    {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${env.GITHUB_TOKEN}`,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
        'User-Agent': 'reports-liquidity-cloudflare-worker',
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ ref: REF })
    }
  );
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

export default {
  async scheduled(event, env, ctx) {
    const r = await dispatchWorkflow(env);
    if (r.ok) {
      console.log('workflow_dispatch: ok', r.status);
    } else {
      console.error('workflow_dispatch: ошибка', r.status, r.text.slice(0, 300));
      throw new Error(`GitHub API ответил ${r.status}`);
    }
  },

  async fetch(request, env) {
    const url = new URL(request.url);
    const key = url.searchParams.get('key');
    if (env.DISPATCH_KEY && key === env.DISPATCH_KEY) {
      const r = await dispatchWorkflow(env);
      return new Response(JSON.stringify({ ok: r.ok, status: r.status }), {
        status: r.ok ? 200 : 502,
        headers: { 'content-type': 'application/json' }
      });
    }
    return new Response('ok', { status: 200 });
  }
};
