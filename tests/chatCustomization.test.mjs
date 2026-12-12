import test from 'node:test';
import assert from 'node:assert/strict';
import {readCustomizations,saveCustomizations,updateCustomization,afterClear} from '../src/services/chatCustomization.ts';
const data=new Map();globalThis.localStorage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};
test('preferences merge independently by conversation',()=>{const a=updateCustomization({},'a',{pinned:true});const b=updateCustomization(a,'a',{muted:true});assert.deepEqual(b.a,{pinned:true,muted:true});assert.equal(a.a.muted,undefined);});
test('account isolation and persistence',()=>{saveCustomizations('alice',{a:{nickname:'Friend'}});assert.equal(readCustomizations('alice').a.nickname,'Friend');assert.deepEqual(readCustomizations('bob'),{});});
test('local clear excludes old history and permits new messages',()=>{assert.equal(afterClear(10,10),false);assert.equal(afterClear(9,10),false);assert.equal(afterClear(11,10),true);assert.equal(afterClear(0),true);});
