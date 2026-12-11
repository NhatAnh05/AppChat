import test from 'node:test';
import assert from 'node:assert/strict';
import {makeGroupPoll,groupAvatarKey} from '../src/services/groupExtras.ts';
test('poll text preserves question and choices',()=>assert.equal(makeGroupPoll(' Ăn gì? ',[' Cơm ','Phở']), 'BÌNH CHỌN: Ăn gì?\n1. Cơm\n2. Phở\nTrả lời tin nhắn này với số lựa chọn của bạn.'));
test('reject invalid poll choices',()=>{for(const options of [['A'],['A','a'],['A','B\nC']])assert.throws(()=>makeGroupPoll('Q',options));});
test('avatar keys scoped to account and room',()=>{assert.notEqual(groupAvatarKey('A','x'),groupAvatarKey('B','x'));assert.notEqual(groupAvatarKey('A','x'),groupAvatarKey('A','y'));});
