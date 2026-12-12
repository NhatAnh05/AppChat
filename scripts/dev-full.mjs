import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const local=process.argv.includes('--local-media');
const viteArgs=process.argv.slice(2).filter(arg=>!['--teacher','--local-media'].includes(arg));
if(viteArgs.includes('--local-demo') || (local && viteArgs.some(arg=>arg==='--host'||arg.startsWith('--host=')))) {
  console.error('Không hỗ trợ Local Demo hoặc --host trong chế độ media localhost. Dùng npm run dev:media.');
  process.exit(1);
}
const childEnv={...process.env,LYRA_LOCAL_MEDIA_MODE:local?'1':'0',LYRA_LOCAL_MEDIA_KEY:local?randomBytes(32).toString('hex'):'',VITE_LYRA_LOCAL_MEDIA:local?'1':'0'};
if(local) { childEnv.MEDIA_HOST='127.0.0.1'; childEnv.MEDIA_PORT=process.env.MEDIA_PORT || '0'; console.log('Media sandbox: chỉ localhost, dùng tài khoản test. Không dùng cho triển khai công khai.'); }
const children=new Set();
let stopping=false;
let forceTimer;
let startupTimer;
function stop(code=0){
  if(stopping)return;
  stopping=true;process.exitCode=code;clearTimeout(startupTimer);
  for(const child of children)if(child.exitCode===null&&!child.killed)child.kill();
  if(children.size){forceTimer=setTimeout(()=>{for(const child of children)if(child.exitCode===null)child.kill('SIGKILL');},3000);forceTimer.unref();}
}
function launch(label,entry,args=[],ipc=false){
  const child=spawn(process.execPath,[entry,...args],{cwd:root,env:childEnv,stdio:ipc?['inherit','inherit','inherit','ipc']:'inherit',shell:false});
  children.add(child);
  child.on('error',error=>{console.error(`[${label}] ${error.message}`);children.delete(child);stop(1);});
  child.on('exit',(code,signal)=>{
    children.delete(child);
    if(!stopping){console.error(`[${label}] Dừng (code=${code}, signal=${signal??'none'}). Dọn các tiến trình AppChat.`);stop(code??1);}
    if(!children.size&&forceTimer)clearTimeout(forceTimer);
  });
  return child;
}
process.once('SIGINT',()=>stop(130));
process.once('SIGTERM',()=>stop(143));
try {
  const viteEntry=path.join(path.dirname(require.resolve('vite/package.json')),'bin','vite.js');
  const media=launch('media',path.join(root,'server','media-server.mjs'),[],true);
  startupTimer=setTimeout(()=>{console.error('Media Server không khởi động được trong 15 giây.');stop(1);},15000);
  media.on('message',message=>{
    if(stopping||message?.type!=='media-ready')return;
    clearTimeout(startupTimer);
    const port=message.port;
    if(!Number.isInteger(port)||port<1||port>65535){console.error('Media Server trả về cổng không hợp lệ.');stop(1);return;}
    childEnv.MEDIA_PORT=String(port);
    console.log(`[media] Đã sẵn sàng tại 127.0.0.1:${port}. Khởi động Vite...`);
    media.disconnect();launch('vite',viteEntry,viteArgs);
  });
}catch(error){console.error(`Không khởi động được AppChat: ${error.message}. Hãy chạy npm ci.`);stop(1);}
