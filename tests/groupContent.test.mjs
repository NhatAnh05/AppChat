import test from 'node:test';
import assert from 'node:assert/strict';
import {groupPoll,groupAnnouncement} from '../src/services/groupContent.ts';
test('poll is readable plain text',()=>assert.match(groupPoll('Ăn gì?',['Cơm','Phở']),/2\. Phở/));
test('invalid polls rejected',()=>{assert.throws(()=>groupPoll('Q',['A','a']));assert.throws(()=>groupPoll('', ['A','B']));});
test('announcement validation',()=>{assert.equal(groupAnnouncement(' Họp '),'📢 Thông báo nhóm: Họp');assert.throws(()=>groupAnnouncement(' '));});
