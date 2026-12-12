import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateMediaFile} from '../src/services/mediaUpload.ts';
test('accept supported image and document',()=>{validateMediaFile({name:'a.png',type:'image/png',size:100},'image');validateMediaFile({name:'a.pdf',type:'application/pdf',size:100},'file');});
test('reject unsupported, empty, oversized and wrong kind',()=>{for(const [name,type,size,kind] of [['a.exe','application/octet-stream',1,'file'],['a.png','image/png',0,'image'],['a.png','image/png',26214401,'image'],['a.pdf','application/pdf',1,'video']])assert.throws(()=>validateMediaFile({name,type,size},kind));});
