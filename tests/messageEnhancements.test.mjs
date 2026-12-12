import test from 'node:test';import assert from 'node:assert/strict';
import {makeExpiring,parseInteraction,visibleMessageContent} from '../src/services/messageInteractions.ts';
import {isExpired,linkHost} from '../src/services/messageEnhancements.ts';
test('expiry round trip and boundary',()=>{const v=makeExpiring('Xin chào',30);assert.equal(visibleMessageContent(v),'Xin chào');assert.equal(parseInteraction(v).seconds,30);assert.equal(isExpired(v,1000,30999),false);assert.equal(isExpired(v,1000,31000),true);});
test('reject invalid expiry',()=>{assert.throws(()=>makeExpiring('x',1));assert.throws(()=>makeExpiring('',30));assert.equal(isExpired('plain',1000,99999),false);});
test('link host',()=>{assert.equal(linkHost('https://example.com/a'),'example.com');assert.equal(linkHost('javascript:alert(1)'),'Liên kết');});
