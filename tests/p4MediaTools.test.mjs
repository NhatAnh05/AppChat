import test from 'node:test';
import assert from 'node:assert/strict';
import {crc32,archiveName,makeStoredZip,readBounded,audioPeaks,MAX_ARCHIVE_BYTES} from '../src/services/mediaArchive.ts';
import {uploadRequest,prepareImage} from '../src/services/mediaTransfer.ts';
import {encodeMediaCollection,parseMediaCollection} from '../src/services/mediaMessage.ts';
import {encodeChatContent,decodeChatContent} from '../src/services/chatContentCodec.ts';

test('P4 media: album with caption and 20 items round trips through existing codec',()=>{
 const items=Array.from({length:20},(_,i)=>({kind:'image',url:`https://example.test/${i}.jpg`,name:`Ảnh ${i}.jpg`,size:100}));
 const content=encodeMediaCollection(items,'Cuối tuần ❤️');
 const decoded=parseMediaCollection(decodeChatContent(encodeChatContent(content)));
 assert.deepEqual(decoded.items,items);assert.equal(decoded.caption,'Cuối tuần ❤️');
 assert.throws(()=>encodeMediaCollection([...items,items[0]]));
});
test('P4 media: CRC32, safe unique ZIP names and directory offsets',async()=>{
 const bytes=new TextEncoder().encode('123456789');assert.equal(crc32(bytes),0xcbf43926);
 assert.equal(archiveName('../a.txt',0),'1-.._a.txt');assert.notEqual(archiveName('a.txt',0),archiveName('a.txt',1));
 const zip=makeStoredZip([{name:'a.txt',data:bytes},{name:'Ảnh.txt',data:bytes}]);const v=new DataView(await zip.arrayBuffer());
 assert.equal(v.getUint32(0,true),0x04034b50);const end=v.byteLength-22;assert.equal(v.getUint32(end,true),0x06054b50);assert.equal(v.getUint16(end+10,true),2);assert.equal(v.getUint32(v.getUint32(end+16,true),true),0x02014b50);assert.throws(()=>makeStoredZip([]));assert.equal(MAX_ARCHIVE_BYTES,104857600);
});
test('P4 media: bounded download rejects errors, HTML and oversized bytes',async()=>{
 assert.deepEqual([...await readBounded(new Response(Uint8Array.of(1,2,3)),3)],[1,2,3]);
 await assert.rejects(readBounded(new Response('abcd'),3));await assert.rejects(readBounded(new Response('x',{status:403}),10));await assert.rejects(readBounded(new Response('<html>',{headers:{'content-type':'text/html'}}),100));await assert.rejects(readBounded(new Response('x',{headers:{'content-length':'100'}}),10));
});
test('P4 media: waveform uses actual amplitudes, including silence and multiple channels',()=>{
 assert.deepEqual(audioPeaks([Float32Array.of(0,0,0,0)],2),[0,0]);assert.deepEqual(audioPeaks([Float32Array.of(.5,0,0,0),Float32Array.of(0,0,1,0)],2),[.5,1]);assert.deepEqual(audioPeaks([],2),[]);
});
test('P4 media: HD and animated GIF preserve original bytes without canvas',async()=>{
 const gif=new File(['gif'],'a.gif',{type:'image/gif'}),jpg=new File(['jpg'],'a.jpg',{type:'image/jpeg'});assert.equal(await prepareImage(gif,'standard'),gif);assert.equal(await prepareImage(jpg,'hd'),jpg);
});
test('P4 media: XHR reports real progress and respects cancellation',async()=>{
 const previous=globalThis.XMLHttpRequest;let request;
 class FakeXHR{upload={};headers={};status=200;responseText='{"path":"/api/media/files/x"}';open(method,url){this.method=method;this.url=url;}setRequestHeader(k,v){this.headers[k]=v;}send(file){this.file=file;request=this;}abort(){this.onabort();}}
 globalThis.XMLHttpRequest=FakeXHR;
 try{const signal=new AbortController();const file=new File(['abc'],'a.txt',{type:'text/plain'});const values=[];const pending=uploadRequest('/api/media/files/x',file,file.type,signal.signal,n=>values.push(n));request.upload.onprogress({lengthComputable:true,loaded:2,total:3});request.upload.onprogress({lengthComputable:true,loaded:3,total:3});request.onload();assert.equal((await pending).status,200);assert.deepEqual(values,[66,99]);assert.equal(request.headers['X-File-Name'],'a.txt');const c=new AbortController();const canceled=uploadRequest('/api/media/files/x',file,file.type,c.signal,()=>{});c.abort();await assert.rejects(canceled,{name:'AbortError'});await assert.rejects(uploadRequest('/api/media/files/x',file,file.type,c.signal,()=>{}),{name:'AbortError'});}finally{globalThis.XMLHttpRequest=previous;}
});
