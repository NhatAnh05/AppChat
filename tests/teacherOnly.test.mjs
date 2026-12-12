import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {CHAT_WS_URL} from '../src/services/websocket.ts';
test('Teacher-only endpoint and no demo launcher',()=>{
 assert.equal(CHAT_WS_URL,'wss://chat.longapp.io.vn/chat/chat');
 const pkg=JSON.parse(readFileSync(new URL('../package.json',import.meta.url),'utf8'));
 assert.equal(pkg.scripts['dev:demo'],undefined);
 assert.equal(existsSync(new URL('../server/local-demo-server.mjs',import.meta.url)),false);
});
