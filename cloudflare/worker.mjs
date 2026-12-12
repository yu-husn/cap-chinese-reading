import {onRequest} from '../functions/_middleware.js';

export default {
  fetch(request, env) {
    const {pathname} = new URL(request.url);
    const serveAsset = () => env.ASSETS.fetch(request);
    if (pathname !== '/' && pathname !== '/index.html') return serveAsset();
    return onRequest({request, env, next: serveAsset});
  }
};
