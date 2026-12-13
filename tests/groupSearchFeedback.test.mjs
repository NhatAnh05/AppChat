import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { matchingGroupNames } from '../src/services/groupManagement.ts';
const src = readFileSync(new URL('../src/components/ChatList.tsx', import.meta.url), 'utf8');

test('Search candidates are accent-insensitive, deduplicated and exclude groups already joined', () => {
  assert.deepEqual(matchingGroupNames(['Đồ Án 2026', 'Do an 2026', 'Nhóm A'], 'do an', ['Đồ Án 2026']), []);
  assert.deepEqual(matchingGroupNames(['Đồ Án 2026', 'Do an 2026', 'Đồ Án 2026'], 'do an'), ['Đồ Án 2026']);
});

test('Group chat search shows a result count, a no-result state and a clear retry-by-name action', () => {
  assert.match(src, /Tìm thấy \$\{/);
  assert.match(src, /Không tìm thấy nhóm phù hợp với/);
  assert.match(src, /aria-live=\"polite\"/);
  assert.match(src, /Thử tham gia theo tên/);
});
