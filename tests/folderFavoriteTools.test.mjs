import {test} from 'node:test';
import assert from 'node:assert/strict';
import {collectLoadedLinks,normalizeSearch} from '../src/services/messageWorkspace.ts';
import {filterMessages,emptyFilters} from '../src/services/p4MessageTools.ts';
const msg=(id,senderId,content)=>({id,chatId:'room:x',senderId,content,createdAt:'2026-12-12T00:00:00Z'});
test('Vietnamese search ignores accents',()=>assert.equal(normalizeSearch('Đồ án Nhóm'),'do an nhom'));
test('links preserve source message and exclude credentials',()=>assert.deepEqual(collectLoadedLinks([msg('1','An','https://example.com/a, https://example.com/a, https://u:p@example.com')]).map(x=>[x.messageId,x.url]),[['1','https://example.com/a']]));
test('sender filter matches complete sender ID',()=>assert.deepEqual(filterMessages([msg('1','An','hello'),msg('2','Anh','hello')],'',{...emptyFilters(),sender:'An'}).map(x=>x.id),['1']));
