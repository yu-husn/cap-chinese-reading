import {onRequest} from '../functions/_middleware.js';
import {tvetVisitorCount} from './tvet-visits.mjs';

function excludeFromSearch(response) {
  const page = new Response(response.body, response);
  page.headers.set('X-Robots-Tag', 'noindex, follow');
  return page;
}

export default {
  async fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (pathname === '/tvet/api/visitors') return tvetVisitorCount(request, env.DB);
    const serveAsset = () => env.ASSETS.fetch(request);
    if (pathname === '/' || pathname === '/index.html') return onRequest({request, env, next: serveAsset});
    if (pathname === '/bct-cap/' || pathname === '/bct-cap/index.html') {
      return excludeFromSearch(await onRequest({request, env, next: serveAsset, section: 'bct-cap'}));
    }
    if (pathname === '/tvet/' || pathname === '/tvet/index.html') {
      return excludeFromSearch(await serveAsset());
    }
    return serveAsset();
  }
};
