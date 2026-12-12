import {queryWithTable} from './visits.mjs';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const schema = `
  CREATE TABLE IF NOT EXISTS tvet_site_visitors (
    visitor_hash TEXT PRIMARY KEY,
    first_seen TEXT NOT NULL DEFAULT (date('now', '+8 hours'))
  )
`;

function json(value, status = 200, extraHeaders = {}) {
  return Response.json(value, {status, headers: {
    'Cache-Control': 'private, no-store',
    'X-Content-Type-Options': 'nosniff',
    ...extraHeaders
  }});
}

export async function tvetVisitorCount(request, db) {
  const {method, headers} = request;
  if (method !== 'GET' && method !== 'POST') return json({error: 'Method not allowed'}, 405, {Allow: 'GET, POST'});
  if (!db) return json({error: 'Statistics unavailable'}, 503);

  let visitorHash;
  if (method === 'POST') {
    const origin = headers.get('Origin');
    if ((origin && origin !== new URL(request.url).origin) || headers.get('Sec-Fetch-Site') === 'cross-site') {
      return json({error: 'Forbidden'}, 403);
    }
    if (headers.get('Content-Type')?.split(';')[0].trim().toLowerCase() !== 'application/json') {
      return json({error: 'JSON required'}, 415);
    }
    if (Number(headers.get('Content-Length')) > 512) return json({error: 'Request too large'}, 413);
    let visitor;
    try {
      const body = await request.text();
      if (body.length > 512) return json({error: 'Request too large'}, 413);
      visitor = JSON.parse(body)?.visitorId;
    } catch {
      return json({error: 'Invalid visitor'}, 400);
    }
    if (typeof visitor !== 'string' || !uuid.test(visitor)) return json({error: 'Invalid visitor'}, 400);
    const bytes = new TextEncoder().encode(`cap-tvet:${visitor.toLowerCase()}`);
    const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    visitorHash = Array.from(digest, byte => byte.toString(16).padStart(2, '0')).join('');
  }

  try {
    const totals = db.prepare(`
      SELECT COUNT(*) AS total, COALESCE(MIN(first_seen), date('now','+8 hours')) AS startedOn
      FROM tvet_site_visitors
    `);
    const summary = await queryWithTable(db, 'tvet_site_visitors', schema, async () => {
      if (!visitorHash) return totals.first();
      const insert = db.prepare('INSERT OR IGNORE INTO tvet_site_visitors (visitor_hash) VALUES (?)').bind(visitorHash);
      const [, result] = await db.batch([insert, totals]);
      return result.results[0];
    });
    return json(summary);
  } catch {
    return json({error: 'Statistics unavailable'}, 503);
  }
}
