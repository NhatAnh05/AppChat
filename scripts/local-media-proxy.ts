import { request, type IncomingMessage, type ServerResponse } from 'node:http';
import { localMediaRequestAllowed } from './local-media-policy.ts';

/** The same loopback proxy is used by Vite and by the real HTTP regression test. */
export function createLocalMediaProxy(port:number,key:string) {
  if(!Number.isInteger(port)||port<1||port>65535||!/^[a-f0-9]{64}$/.test(key))throw new Error('Cấu hình media localhost không hợp lệ.');
  return (req:IncomingMessage,res:ServerResponse,next:()=>void) => {
    if(!req.url?.startsWith('/api/media/local/'))return next();
    const error=(status:number,message:string)=>{
      if(res.destroyed||res.writableEnded)return;
      if(res.headersSent){res.destroy();return;}
      res.writeHead(status,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});
      res.end(JSON.stringify({error:message}));
    };
    if(!localMediaRequestAllowed(true,req.socket.remoteAddress,req.headers.host,req.method,req.headers.origin,
      typeof req.headers['sec-fetch-site']==='string'?req.headers['sec-fetch-site']:undefined)){
      req.resume();error(403,'Media thử nghiệm chỉ dành cho localhost.');return;
    }
    // Forward only file-transfer headers. Never forward a browser-supplied key,
    // gateway claim, cookies, authorization, or proxy destination.
    const headers:Record<string,string>={'x-lyra-local-gateway':key};
    for(const name of ['content-type','content-length','x-file-name','range','if-range']){
      const value=req.headers[name];if(typeof value==='string')headers[name]=value;
    }
    const upstream=request({hostname:'127.0.0.1',port,path:req.url,method:req.method,headers},response=>{
      if(res.destroyed){response.destroy();return;}
      res.writeHead(response.statusCode??502,response.headers);
      response.on('error',()=>res.destroy());response.pipe(res);
    });
    upstream.setTimeout(180000,()=>upstream.destroy(new Error('Media timeout')));
    upstream.on('error',()=>{req.resume();error(502,'Không kết nối được media server. Dừng phiên chạy cũ và chạy npm run dev.');});
    req.on('aborted',()=>upstream.destroy());
    res.on('close',()=>{if(!res.writableFinished)upstream.destroy();});
    req.pipe(upstream);
  };
}
