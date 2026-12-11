import test from 'node:test';
import assert from 'node:assert/strict';
import { readLoginResponse } from '../src/services/loginProtocol.ts';

test('LOGIN response top-level được nhận dạng', () => {
  assert.deepEqual(readLoginResponse(JSON.stringify({
    event:'LOGIN', status:'success', data:{RE_LOGIN_CODE:'server-code'},
  })), {
    event:'LOGIN', status:'success', data:{RE_LOGIN_CODE:'server-code'}, mes:undefined,
  });
});

test('LOGIN response trong outer data được nhận dạng', () => {
  assert.deepEqual(readLoginResponse(JSON.stringify({
    action:'onchat', data:{event:'LOGIN', status:'success', data:{RE_LOGIN_CODE:'wrapped-code'}},
  })), {
    event:'LOGIN', status:'success', data:{RE_LOGIN_CODE:'wrapped-code'}, mes:undefined,
  });
});

test('Từ chối JSON sai, event không liên quan và response thiếu event LOGIN', () => {
  assert.equal(readLoginResponse('{'), null);
  assert.equal(readLoginResponse('[]'), null);
  assert.equal(readLoginResponse('{"event":"GET_USER_LIST","status":"success"}'), null);
  assert.equal(readLoginResponse('{"action":"onchat","data":{"status":"success"}}'), null);
});
