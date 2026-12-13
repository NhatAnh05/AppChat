import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const store = new Map();
globalThis.localStorage = {
  getItem: key => store.get(key) ?? null,
  setItem: (key, value) => store.set(key, value),
};
globalThis.window = new EventTarget();
globalThis.document = { hidden: true };
const desktop = [];
globalThis.Notification = class {
  static permission = 'granted';
  constructor(title, options) { desktop.push({ title, options }); }
  close() {}
};
const { addMembershipNotice, addNotice, messageNotice } = await import('../src/services/notificationCenter.ts');

test('Joining a group creates a desktop notification when enabled and app is in background', () => {
  addMembershipNotice('alice', 'Bạn đã tham gia nhóm “Legacy”.', 'room:Legacy');
  assert.equal(desktop.length, 1);
  assert.equal(desktop[0].title, 'Bạn đã tham gia nhóm “Legacy”.');
});

test('A new group message is categorized as a group notice and wired to the notice center', () => {
  const row = {
    id: 'm-1', chatId: 'room:Legacy', senderId: 'bob', senderName: 'bob',
    recipientId: 'Legacy', recipientName: 'Legacy', content: 'Hello', createdAt: new Date().toISOString(), type: 1,
  };
  const notice = messageNotice('alice', row, [], true);
  assert.equal(notice.kind, 'group');
  addNotice('alice', notice);
  assert.equal(desktop.at(-1).title, 'bob gửi tin nhắn nhóm');
  const app = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(app, /messageNotice\(currentUserId,message,before,true\)/);
  assert.match(app, /addNotice\(currentUserId,notice,muted\)/);
  assert.match(app, /setGroupNotice\(notice\.title\)/);
  assert.match(app, /setGroupNotice\(`\$\{joinedNames\.join/);
});
