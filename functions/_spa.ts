// Serves a sub-app's index.html for its deep links (/console/login, /my/book/<clinic>).
// _redirects cannot: Pages ignores "/console/* /console/index.html 200" as a loop, and serves the clinic app instead.
interface Context {
  request: Request;
  env: { ASSETS: { fetch: (request: Request) => Promise<Response> } };
  next: () => Promise<Response>;
}

export function spaShell(base: '/console/' | '/my/') {
  return ({ request, env, next }: Context): Response | Promise<Response> => {
    const url = new URL(request.url);
    if (`${url.pathname}/` === base) return Response.redirect(`${url.origin}${base}${url.search}`, 301);
    // Real files (scripts, icons, service worker) are served as they are.
    if (/\.\w+$/.test(url.pathname)) return next();
    return env.ASSETS.fetch(new Request(new URL(base, url), request));
  };
}
