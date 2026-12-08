import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseUserExistResponse, USER_EXIST_REQUEST_EVENT, USER_EXIST_RESPONSE_EVENT, USER_EXIST_LEGACY_REQUEST_EVENT, userExistRequestEventCandidates, userOnlineRequestEventCandidates } from '../src/services/userExistProtocol.ts';

test('CHECK_USER_EXIST ưu tiên đúng event trong Excel, giữ API 16 làm fallback', () => {
  assert.equal(USER_EXIST_REQUEST_EVENT, 'CHECK_USER_EXIST');
  assert.equal(USER_EXIST_RESPONSE_EVENT, 'CHECK_USER_EXIST');
  assert.equal(USER_EXIST_LEGACY_REQUEST_EVENT, 'CHAT_CHECK_USER_EXIST');
  assert.deepEqual(userExistRequestEventCandidates(true), ['CHECK_USER_EXIST', 'CHAT_CHECK_USER_EXIST']);
  assert.deepEqual(userExistRequestEventCandidates(false), ['CHAT_CHECK_USER_EXIST', 'CHECK_USER_EXIST']);
});

test('CHECK_USER_ONLINE ưu tiên event trong Excel và giữ alias cũ làm fallback', () => {
  assert.deepEqual(userOnlineRequestEventCandidates(true), ['CHECK_USER_ONLINE', 'CHAT_CHECK_USER_ONLINE']);
  assert.deepEqual(userOnlineRequestEventCandidates(false), ['CHAT_CHECK_USER_ONLINE', 'CHECK_USER_ONLINE']);
});

test('API 16 phân biệt tài khoản có và không tồn tại theo data.status', () => {
  assert.equal(parseUserExistResponse({ status: true }), true);
  assert.equal(parseUserExistResponse({ status: false }), false);
  assert.equal(parseUserExistResponse({ status: 'true' }), null);
  assert.equal(parseUserExistResponse({ exists: true }), null);
  assert.equal(parseUserExistResponse(undefined), null);
});

test('Màn hình tìm người dùng sử dụng API 16 chung, không gửi CHECK_USER_EXIST trực tiếp', () => {
  const source = readFileSync(new URL('../src/components/UserSearchDialog.tsx', import.meta.url), 'utf8');
  assert.match(source, /userService\.checkUserExist\(username\.trim\(\)\)/);
  assert.doesNotMatch(source, /websocketService\.send\(['"]CHECK_USER_EXIST['"]/);
});
