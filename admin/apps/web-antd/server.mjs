import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';
import { handleAdminApi } from '../../../backend/admin-api.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const server=createServer(async(request,response)=>{
  if(await handleAdminApi(request,response))return;
  vite.middlewares(request,response);
});
const vite=await createViteServer({root,server:{middlewareMode:true,hmr:{server,clientPort:54321}},appType:'spa'});
server.listen(54320,'0.0.0.0',()=>console.log('77记账后台已启动：http://127.0.0.1:54321'));
