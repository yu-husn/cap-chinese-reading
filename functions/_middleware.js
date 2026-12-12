import {recordPageVisit} from '../cloudflare/visits.mjs';

const visitCountFormat = new Intl.NumberFormat('zh-TW');

export async function onRequest({request, env, next, section}) {
  const response = await next();
  if (request.method !== 'GET' || response.status !== 200 ||
      !response.headers.get('content-type')?.startsWith('text/html') || !env.DB) {
    return response;
  }

  const page = new Response(response.body, response);
  page.headers.set('cache-control', 'no-store');
  for (const key of ['content-length', 'etag', 'last-modified']) page.headers.delete(key);

  try {
    const total = await recordPageVisit(env.DB, section);
    return new HTMLRewriter()
      .on('#visit-count', {element: element => element.removeAttribute('hidden')})
      .on('#visit-total', {element: element => element.setInnerContent(visitCountFormat.format(total))})
      .transform(page);
  } catch (error) {
    console.error('Could not update the page view count', error);
    return page;
  }
}
