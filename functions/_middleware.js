const visitCountFormat = new Intl.NumberFormat('zh-TW');

async function recordVisit(db) {
  const increment = db.prepare(`
    INSERT INTO site_visits (id, total) VALUES (1, 1)
    ON CONFLICT (id) DO UPDATE SET total = total + 1
    RETURNING total
  `);
  try {
    return await increment.first('total');
  } catch (error) {
    if (!/no such table: (?:main\.)?site_visits\b/i.test(String(error))) throw error;
    await db.prepare(`
      CREATE TABLE IF NOT EXISTS site_visits (
        id INTEGER PRIMARY KEY CHECK (id = 1),
        total INTEGER NOT NULL CHECK (total >= 0)
      )
    `).run();
    return increment.first('total');
  }
}

export async function onRequest({request, env, next}) {
  const response = await next();
  if (request.method !== 'GET' || response.status !== 200 ||
      !response.headers.get('content-type')?.startsWith('text/html') || !env.DB) {
    return response;
  }

  const page = new Response(response.body, response);
  page.headers.set('cache-control', 'no-store');
  for (const key of ['content-length', 'etag', 'last-modified']) page.headers.delete(key);

  try {
    const total = await recordVisit(env.DB);
    return new HTMLRewriter()
      .on('#visit-count', {element: element => element.removeAttribute('hidden')})
      .on('#visit-total', {element: element => element.setInnerContent(visitCountFormat.format(total))})
      .transform(page);
  } catch (error) {
    console.error('Could not update the page view count', error);
    return page;
  }
}
