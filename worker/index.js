// The build inlines the shared API handler and frontend assets into this Worker.
// Sites access is enforced by the hosting platform. Painted pictures also need an invite code
// here, so the paid route stays shut if the Site is ever opened up.
export function createWorker(handleArtworkRequest, assets) {
  return {
    async fetch(request, env) {
      const url = new URL(request.url);
      if(url.pathname==='/api/arrange')return arrange(request,{...env,REQUIRE_INVITE:true});
      if(url.pathname==='/api/compose')return compose(request,{...env,REQUIRE_INVITE:true});
      if(url.pathname==='/api/producer')return produce(request,{...env,REQUIRE_INVITE:true});
      if(url.pathname.startsWith('/api/'))return handleArtworkRequest(request,{...env,REQUIRE_INVITE:true});
      const asset=assets[url.pathname==='/'?'/index.html':url.pathname];
      if(!asset)return new Response('Not found',{status:404});
      return new Response(asset.base64 ? Uint8Array.from(atob(asset.body), c => c.charCodeAt(0)) : asset.body,{headers:{'Content-Type':asset.type,'X-Content-Type-Options':'nosniff','Cache-Control':'no-cache'}});
    }
  };
}
