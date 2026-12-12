import {onRequest} from '../functions/_middleware.js';
import {tvetVisitorCount} from './tvet-visits.mjs';

export default {
  fetch(request, env) {
    const {pathname} = new URL(request.url);
    if (pathname === '/tvet/api/visitors') return tvetVisitorCount(request, env.DB);
    const serveAsset = () => env.ASSETS.fetch(request);
    if (pathname === '/' || pathname === '/index.html') return onRequest({request, env, next: serveAsset});
    if (pathname === '/bct-cap/' || pathname === '/bct-cap/index.html') {
      return onRequest({request, env, next: serveAsset, section: 'bct-cap'});
    }
    return serveAsset();
  }
};
