import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdir,mkdtemp,copyFile,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {createServer} from 'node:net';

test('Hybrid dev runs Vite alone; opt-in legacy launcher still supports image, file, video and voice', {timeout:20000}, async t=>{
  const pkg=JSON.parse(await readFile(new URL('../package.json',import.meta.url),'utf8'));
  for(const name of ['dev','dev:media','dev:teacher','dev:full']) assert.equal(pkg.scripts[name],'vite');
  assert.equal(pkg.scripts['dev:legacy-media'],'node scripts/dev-full.mjs --local-media');
  const root=await mkdtemp(path.join(tmpdir(),'lyra-media-start-'));
  t.after(()=>rm(root,{recursive:true,force:true}));
  await mkdir(path.join(root,'scripts'),{recursive:true});
  await mkdir(path.join(root,'server'),{recursive:true});
  await mkdir(path.join(root,'node_modules/vite/bin'),{recursive:true});
  await copyFile(new URL('../scripts/dev-full.mjs',import.meta.url),path.join(root,'scripts/dev-full.mjs'));
  await copyFile(new URL('../server/media-server.mjs',import.meta.url),path.join(root,'server/media-server.mjs'));
  await copyFile(new URL('../package.json',import.meta.url),path.join(root,'package.json'));
  await writeFile(path.join(root,'node_modules/vite/package.json'),JSON.stringify({name:'vite',version:'0.0.0',type:'module'}));
  // A Vite entrypoint stub lets us exercise the real launcher and HTTP media server
  // without claiming to run Vite or its proxy in a dependency-free environment.
  await writeFile(path.join(root,'node_modules/vite/bin/vite.js'),`
    import assert from 'node:assert/strict';
    import {writeFileSync} from 'node:fs';
    const e=process.env, port=Number(e.MEDIA_PORT);
    assert.ok(port>0&&port<=65535);assert.equal(e.VITE_LYRA_LOCAL_MEDIA,'1');
    const base='http://127.0.0.1:'+port;
    const headers={'X-Lyra-Local-Gateway':e.LYRA_LOCAL_MEDIA_KEY};
    assert.equal((await fetch(base+'/api/media/local/health',{headers})).status,200);
    const route='/api/media/local/files/'+Buffer.from(JSON.stringify(['people','alice','bob'])).toString('base64url');
    const wav=Buffer.alloc(48);wav.write('RIFF');wav.writeUInt32LE(40,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(24000,24);wav.writeUInt32LE(48000,28);wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(4,40);wav.writeInt16LE(1000,44);wav.writeInt16LE(-1000,46);
    const fixtures=[['anh.jpg','image/jpeg',Buffer.from('ffd8ffe000104a4649460001ffd9','hex')],['tai-lieu.pdf','application/pdf',Buffer.from('%PDF-1.7\\n%%EOF')],['clip.mp4','video/mp4',Buffer.from('00000018667479706d703432000000006d70343269736f6d','hex')],['ghi-am.wav','audio/wav',wav]];
    const paths=[];
    for(const [name,mime,bytes] of fixtures){
      const upload=await fetch(base+route,{method:'POST',headers:{...headers,'Content-Type':mime,'X-File-Name':encodeURIComponent(name)},body:bytes});assert.equal(upload.status,201,await upload.clone().text());
      const {path:link}=await upload.json();paths.push(link);
      assert.equal((await fetch(base+link)).status,403);
      const download=await fetch(base+link,{headers});assert.equal(download.status,200);assert.equal(download.headers.get('content-type'),mime);assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
      if(mime.startsWith('video/')||mime.startsWith('audio/')){const ranged=await fetch(base+link,{headers:{...headers,Range:'bytes=0-7'}});assert.equal(ranged.status,206);assert.deepEqual(Buffer.from(await ranged.arrayBuffer()),bytes.subarray(0,8));}
    }
    // An album supports 20 files; local rate limit must not fail on file 11.
    for(let i=0;i<20;i++){const r=await fetch(base+route,{method:'POST',headers:{...headers,'Content-Type':'text/plain'},body:'album '+i});assert.equal(r.status,201);await r.arrayBuffer();}
    writeFileSync('result.json',JSON.stringify({port,paths}));
  `);
  const occupied=createServer();occupied.listen(8787,'127.0.0.1');
  try {await once(occupied,'listening');} catch { /* already occupied also exercises dynamic port */ }
  t.after(()=>{if(occupied.listening)occupied.close();});
  const env={...process.env,MEDIA_GATEWAY_SECRET:'',MEDIA_UPLOAD_DIR:path.join(root,'prod'),MEDIA_LOCAL_UPLOAD_DIR:path.join(root,'local')};
  delete env.MEDIA_PORT;
  const child=spawn(process.execPath,pkg.scripts['dev:legacy-media'].split(' ').slice(1),{cwd:root,env,stdio:['ignore','pipe','pipe']});
  let log='';child.stdout.on('data',b=>log+=b);child.stderr.on('data',b=>log+=b);
  t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill();});
  const [code]=await once(child,'close');assert.equal(code,0,log);
  const result=JSON.parse(await readFile(path.join(root,'result.json'),'utf8'));
  assert.notEqual(result.port,8787);assert.equal(result.paths.length,4);
});
