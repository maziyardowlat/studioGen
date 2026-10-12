// The build inlines the shared API handler and frontend assets into this Worker.
// Private Sites access is enforced by the hosting platform. Keep the Site owner-private.
export function createWorker(handleArtworkRequest, assets) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if(url.pathname.startsWith('/api/'))return handleArtworkRequest(request,env);
      const asset=assets[url.pathname==='/'?'/index.html':url.pathname];
      if(!asset)return new Response('Not found',{status:404});
      return new Response(asset.body,{headers:{'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
    }
  };
}
