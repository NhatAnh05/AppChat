import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const require=createRequire(import.meta.url);
const vite=path.join(path.dirname(require.resolve('vite/package.json')),'bin','vite.js');
const env={...process.env,VITE_CHAT_WS_URL:'ws://127.0.0.1:3001/chat',VITE_LYRACHAT_MODE:'local-demo'};
const children=[spawn(process.execPath,['server/local-demo-server.mjs'],{cwd:root,env,stdio:'inherit'}),spawn(process.execPath,[vite,'--host','127.0.0.1'],{cwd:root,env,stdio:'inherit'})];
let stopping=false;function stop(){if(stopping)return;stopping=true;for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');}
process.on('SIGINT',stop);process.on('SIGTERM',stop);for(const child of children)child.on('exit',code=>{if(!stopping&&code!==0){console.error('Một tiến trình Local Demo đã dừng.');stop();}});
