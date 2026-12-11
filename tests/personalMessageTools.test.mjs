import test from 'node:test';
import assert from 'node:assert/strict';
import { stickerContent, PERSONAL_STICKERS, extractWebLinks, canRetryPersonal } from '../src/services/personalMessageTools.ts';
import { parseMediaMessage } from '../src/services/mediaMessages.ts';
test('all preset stickers round trip in existing media protocol',()=>{for(const sticker of PERSONAL_STICKERS)assert.deepEqual(parseMediaMessage(stickerContent(sticker)).items,[{kind:'sticker',sticker}]);assert.throws(()=>stickerContent('invalid'));});
test('safe URL cards deduplicate, exclude credentials and non-web protocols',()=>{assert.deepEqual(extractWebLinks('https://example.com/path. https://example.com/path javascript:alert(1) https://user:pass@example.net'),[{href:'https://example.com/path',host:'example.com',label:'/path'}]);});
test('retry only owned failed personal local message, never uncertain or backup',()=>{const m={id:'local:1',chatId:'B',senderId:'A',type:0,content:'Hi',sendStatus:'failed'};assert.equal(canRetryPersonal(m,'a','B'),true);for(const patch of [{sendStatus:'unconfirmed'},{sendStatus:'pending'},{senderId:'C'},{chatId:'C'},{type:1},{historyMatchId:'5'},{backupOriginalId:'5'},{id:'5'}])assert.equal(canRetryPersonal({...m,...patch},'A','B'),false);});
