// Vercel Cron Serverless Function: Daily SEO/AEO Health, Sitemap & IndexNow Verification for PECK Fitness (peckfitness.ai)
// Scheduled via vercel.json at "0 4 * * *" (04:00 UTC / 12:00 PM PHT)

const SITE_URL = (process.env.SITE_URL || 'https://www.peckfitness.ai').replace(/\/+$/, '');

const HTML_ROUTES = [
  '/',
  '/train',
  '/assistant',
  '/blog',
  '/blog/dual-slant-board-vs-single-slant-board-foam-wedges',
  '/blog/slant-board-angles-guide-10-to-50-degrees',
  '/blog/heel-elevated-squats-slant-board-guide',
  '/blog/calf-and-ankle-mobility-slant-board-routine',
  '/blog/aluminum-slant-board-setup-safety-care-guide',
];

const CRAWLER_FILES = [
  '/sitemap.xml',
  '/robots.txt',
  '/llms.txt',
];

function inspectHtmlSeo(html) {
  const titleMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
  const descMatch = html.match(/<meta[^>]+name=["']description["'][^>]+content=["']([^"']+)["']/i);
  const canonicalMatch = html.match(/<link[^>]+rel=["']canonical["'][^>]+href=["']([^"']+)["']/i);
  const canonicalHref = canonicalMatch ? canonicalMatch[1].trim() : '';
  const h1Count = (html.match(/<h1[\s>]/gi) || []).length;
  const jsonLdBlocks = (html.match(/<script[^>]+type=["']application\/ld\+json["'][^>]*>/gi) || []).length;

  return {
    titleLength: titleMatch ? titleMatch[1].trim().length : 0,
    hasMetaDescription: Boolean(descMatch && descMatch[1].trim().length >= 50),
    hasCanonical: Boolean(canonicalHref),
    canonicalMatchesSiteUrl: Boolean(canonicalHref && canonicalHref.startsWith(SITE_URL)),
    h1Count,
    jsonLdBlocks,
  };
}

async function submitIndexNow(urls) {
  const key = process.env.INDEXNOW_KEY;
  if (!key) {
    return { skipped: true, reason: 'INDEXNOW_KEY not configured' };
  }

  try {
    const host = new URL(SITE_URL).host;
    const payload = {
      host,
      key,
      keyLocation: `${SITE_URL}/${key}.txt`,
      urlList: urls,
    };

    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify(payload),
    });

    return {
      submitted: res.ok,
      status: res.status,
      urlCount: urls.length,
    };
  } catch (err) {
    return {
      submitted: false,
      error: err?.message || 'IndexNow request failed',
    };
  }
}

module.exports = async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ error: 'Method Not Allowed' });
  }

  const authHeader = req.headers['authorization'];
  const cronSecret = process.env.CRON_SECRET;

  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: 'Unauthorized' });
  }

  try {
    const allRoutes = [...HTML_ROUTES, ...CRAWLER_FILES];

    const checks = await Promise.all(
      allRoutes.map(async (route) => {
        const url = `${SITE_URL}${route}`;
        const start = Date.now();
        try {
          const response = await fetch(url, {
            method: 'GET',
            headers: { 'User-Agent': 'PeckFitness-Daily-SEO-Cron/2.0' },
          });
          const body = await response.text();
          const result = {
            route,
            status: response.status,
            ok: response.ok,
            latencyMs: Date.now() - start,
            bytes: body.length,
          };

          if (HTML_ROUTES.includes(route) && response.ok) {
            result.seo = inspectHtmlSeo(body);
          }

          return result;
        } catch (err) {
          return {
            route,
            status: 0,
            ok: false,
            latencyMs: Date.now() - start,
            error: err?.message || 'Fetch error',
          };
        }
      })
    );

    const healthyCount = checks.filter((c) => c.ok).length;
    const indexNow = await submitIndexNow(HTML_ROUTES.map((r) => `${SITE_URL}${r}`));

    return res.status(200).json({
      success: healthyCount === checks.length,
      timestamp: new Date().toISOString(),
      siteUrl: SITE_URL,
      summary: {
        totalRoutes: checks.length,
        healthyRoutes: healthyCount,
        failingRoutes: checks.length - healthyCount,
      },
      indexNow,
      checks,
    });
  } catch (error) {
    return res.status(500).json({
      error: 'Daily SEO cron failed',
      details: error?.message || String(error),
    });
  }
};
