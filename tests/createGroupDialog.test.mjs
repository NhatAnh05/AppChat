import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');

test('Create-group dialog has a user-facing title, defined name rules and an explicit CREATE_ROOM wait state', () => {
  assert.match(app, /"Tạo nhóm mới"/);
  assert.doesNotMatch(app, /Tạo nhóm mới \(API 6\)/);
  assert.match(app, /MAX_ROOM_NAME_LENGTH/);
  assert.match(app, /Đang gửi CREATE_ROOM và chờ máy chủ xác nhận/);
  assert.match(app, /Đang chờ CREATE_ROOM/);
});
