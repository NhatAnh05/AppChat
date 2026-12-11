import { WebSocketServer, WebSocket } from 'ws';

const PORT = 8080;
const PAGE_SIZE = 50;
const wss = new WebSocketServer({ port: PORT });

function nowStr() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

function generateReLoginCode() {
    return `nlu_${Math.floor(1000000000 + Math.random() * 9000000000)}`;
}

function paginateMessages(list, page = 1) {
    const p = Math.max(1, Number(page) || 1);
    const start = Math.max(0, list.length - p * PAGE_SIZE);
    const end = Math.max(0, list.length - (p - 1) * PAGE_SIZE);
    return list.slice(start, end);
}

// --- DỮ LIỆU GIẢ LẬP TRONG BỘ NHỚ ---
let nextMessageId = 200;

// username -> { password, reLoginCode }
const users = new Map([
    ['long', { password: '123456', reLoginCode: 'nlu_2055829137' }],
    ['ti', { password: '123456', reLoginCode: 'nlu_1122334455' }],
    ['test', { password: '123456', reLoginCode: 'nlu_6677889900' }],
]);

// username -> Set<WebSocket>
const onlineSockets = new Map();

// roomName -> { name, owner, members: [{ id, name }], messages: [], lastActionTime }
const rooms = new Map([
    [
        'LONG-room',
        {
            name: 'LONG-room',
            owner: 'long',
            members: [
                { id: 1, name: 'long' },
                { id: 2, name: 'ti' },
            ],
            messages: [
                {
                    id: 101,
                    name: 'long',
                    to: 'LONG-room',
                    mes: 'Hello room! Chào mừng đến với phòng chat mẫu.',
                    createAt: '2026-11-02 10:00:00',
                    type: 1,
                },
            ],
            lastActionTime: '2026-11-02 10:00:00',
        },
    ],
    [
        'ABC',
        {
            name: 'ABC',
            owner: 'long',
            members: [{ id: 1, name: 'long' }],
            messages: [
                {
                    id: 102,
                    name: 'long',
                    to: 'ABC',
                    mes: 'Hello room ABC',
                    createAt: '2026-11-02 10:05:00',
                    type: 1,
                },
            ],
            lastActionTime: '2026-11-02 10:05:00',
        },
    ],
]);

// pairKey ("userA::userB" sorted) -> { messages: [], lastActionTime }
const directChats = new Map();

function getPairKey(u1, u2) {
    return [u1, u2].sort().join('::');
}

function ensureDefaultDataForUser(username) {
    // Đảm bảo user mới đăng nhập có sẵn 1 phòng và 1 cuộc trò chuyện 1-1 mẫu để test UI ngay
    const defaultRoom = rooms.get('LONG-room');
    if (defaultRoom && !defaultRoom.members.some((m) => m.name === username)) {
        defaultRoom.members.push({ id: defaultRoom.members.length + 1, name: username });
    }

    if (username !== 'ti') {
        const key = getPairKey(username, 'ti');
        if (!directChats.has(key)) {
            directChats.set(key, {
                lastActionTime: '2026-11-02 09:30:00',
                messages: [
                    {
                        id: 55,
                        name: 'ti',
                        to: username,
                        mes: 'Chào bạn nhé',
                        createAt: '2026-11-02 09:30:00',
                        type: 0,
                    },
                ],
            });
        }
    }
}

function sendToUser(username, payload) {
    const sockets = onlineSockets.get(username);
    if (!sockets) return;
    const serialized = JSON.stringify(payload);
    for (const client of sockets) {
        if (client.readyState === WebSocket.OPEN) {
            client.send(serialized);
        }
    }
}

console.log(`Mock WebSocket Server (Full API) đang chạy tại ws://localhost:${PORT}`);

wss.on('connection', (ws) => {
    let currentUser = null;

    const bindUserSocket = (username) => {
        if (currentUser && currentUser !== username) {
            unbindUserSocket();
        }
        currentUser = username;
        if (!onlineSockets.has(username)) {
            onlineSockets.set(username, new Set());
        }
        onlineSockets.get(username).add(ws);
        ensureDefaultDataForUser(username);
    };

    const unbindUserSocket = () => {
        if (!currentUser) return;
        const set = onlineSockets.get(currentUser);
        if (set) {
            set.delete(ws);
            if (set.size === 0) onlineSockets.delete(currentUser);
        }
        currentUser = null;
    };

    const reply = (res) => {
        if (ws.readyState === WebSocket.OPEN) {
            ws.send(JSON.stringify(res));
            console.log(`[<-] ${currentUser ?? 'guest'} | ${res.event} (${res.status})`);
        }
    };

    ws.on('message', (raw) => {
        let parsed;
        try {
            parsed = JSON.parse(raw.toString());
        } catch {
            return;
        }

        const event = parsed?.data?.event;
        const payload = parsed?.data?.data ?? {};
        if (!event) return;

        console.log(`[->] ${currentUser ?? 'guest'} | ${event}`, payload);

        switch (event) {
            // 1. REGISTER
            case 'REGISTER': {
                const user = String(payload.user ?? '').trim();
                const pass = String(payload.pass ?? '');
                if (!/^[a-zA-Z0-9_]+$/.test(user) || !pass) {
                    reply({
                        status: 'error',
                        event: 'REGISTER',
                        mes: 'Invalid username or password',
                    });
                    break;
                }
                if (users.has(user)) {
                    reply({
                        status: 'error',
                        event: 'REGISTER',
                        mes: 'User already exists!',
                    });
                    break;
                }
                users.set(user, { password: pass, reLoginCode: generateReLoginCode() });
                reply({
                    status: 'success',
                    event: 'REGISTER',
                    data: 'Creating account successful',
                });
                break;
            }

            // 2. LOGIN
            case 'LOGIN': {
                const user = String(payload.user ?? '').trim();
                const pass = String(payload.pass ?? '');
                if (!user || !pass) {
                    reply({
                        status: 'error',
                        event: 'LOGIN',
                        mes: 'Login error, Wrong Username or Password',
                    });
                    break;
                }
                const existing = users.get(user);
                if (existing && existing.password !== pass) {
                    reply({
                        status: 'error',
                        event: 'LOGIN',
                        mes: 'Login error, Wrong Username or Password',
                    });
                    break;
                }
                const code = generateReLoginCode();
                users.set(user, { password: pass, reLoginCode: code });
                bindUserSocket(user);
                reply({
                    status: 'success',
                    event: 'LOGIN',
                    data: { RE_LOGIN_CODE: code },
                });
                break;
            }

            // 3. RE_LOGIN
            case 'RE_LOGIN': {
                const user = String(payload.user ?? '').trim();
                const code = String(payload.code ?? '').trim();
                const existing = users.get(user);
                const validCode =
                    user &&
                    code &&
                    ((existing && existing.reLoginCode === code) || (!existing && code.startsWith('nlu_')));

                if (!validCode) {
                    reply({
                        status: 'error',
                        event: 'RE_LOGIN',
                        mes: 'Re-Login error, session expired!',
                    });
                    break;
                }
                const newCode = generateReLoginCode();
                users.set(user, { password: existing?.password ?? '123456', reLoginCode: newCode });
                bindUserSocket(user);
                reply({
                    status: 'success',
                    event: 'RE_LOGIN',
                    data: { RE_LOGIN_CODE: newCode },
                });
                break;
            }

            // 4. LOGOUT
            case 'LOGOUT': {
                if (currentUser && users.has(currentUser)) {
                    users.get(currentUser).reLoginCode = null;
                }
                unbindUserSocket();
                reply({
                    status: 'success',
                    event: 'LOGOUT',
                    data: 'You are Logout!',
                });
                break;
            }

            // 5. GET_USER_LIST
            case 'GET_USER_LIST': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'GET_USER_LIST', mes: 'Unauthorized' });
                    break;
                }
                const list = [];

                for (const room of rooms.values()) {
                    if (room.members.some((m) => m.name === currentUser)) {
                        list.push({
                            name: room.name,
                            type: 1,
                            actionTime: room.lastActionTime,
                        });
                    }
                }

                for (const [key, conv] of directChats.entries()) {
                    const [u1, u2] = key.split('::');
                    if (u1 === currentUser || u2 === currentUser) {
                        const peer = u1 === currentUser ? u2 : u1;
                        list.push({
                            name: peer,
                            type: 0,
                            actionTime: conv.lastActionTime,
                        });
                    }
                }

                list.sort((a, b) => b.actionTime.localeCompare(a.actionTime));
                reply({
                    status: 'success',
                    event: 'GET_USER_LIST',
                    data: list,
                });
                break;
            }

            // 6. CREATE_ROOM
            case 'CREATE_ROOM': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'CREATE_ROOM', mes: 'Unauthorized' });
                    break;
                }
                const name = String(payload.name ?? '').trim();
                if (!name || rooms.has(name)) {
                    reply({
                        status: 'error',
                        event: 'CREATE_ROOM',
                        mes: 'Room Exist or Error',
                    });
                    break;
                }
                const newRoom = {
                    name,
                    owner: currentUser,
                    members: [{ id: 1, name: currentUser }],
                    messages: [],
                    lastActionTime: nowStr(),
                };
                rooms.set(name, newRoom);
                reply({
                    status: 'success',
                    event: 'CREATE_ROOM',
                    data: {
                        name: newRoom.name,
                        user: newRoom.members,
                        chatMess: [],
                    },
                });
                break;
            }

            // 7. JOIN_ROOM
            case 'JOIN_ROOM': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'JOIN_ROOM', mes: 'Unauthorized' });
                    break;
                }
                const name = String(payload.name ?? '').trim();
                const room = rooms.get(name);
                if (!room) {
                    reply({
                        status: 'error',
                        event: 'JOIN_ROOM',
                        mes: 'Room not found',
                    });
                    break;
                }
                if (!room.members.some((m) => m.name === currentUser)) {
                    const nextId = room.members.reduce((max, m) => Math.max(max, m.id), 0) + 1;
                    room.members.push({ id: nextId, name: currentUser });
                }
                reply({
                    status: 'success',
                    event: 'JOIN_ROOM',
                    data: {
                        name: room.name,
                        user: room.members,
                        chatMess: paginateMessages(room.messages, 1),
                    },
                });
                break;
            }

            // 8. OUT_ROOM
            case 'OUT_ROOM': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'OUT_ROOM', mes: 'Unauthorized' });
                    break;
                }
                const name = String(payload.name ?? '').trim();
                const room = rooms.get(name);
                const isMember = room?.members.some((m) => m.name === currentUser);
                if (!room || !isMember || room.owner === currentUser) {
                    reply({
                        status: 'error',
                        event: 'OUT_ROOM',
                        mes: 'Room not found, or you are not a member (or you are the room owner)',
                    });
                    break;
                }
                room.members = room.members.filter((m) => m.name !== currentUser);
                reply({
                    status: 'success',
                    event: 'OUT_ROOM',
                    data: {
                        mes: 'You left the room successfully!',
                    },
                });
                break;
            }

            // 9. GET_ROOM_CHAT_MES
            case 'GET_ROOM_CHAT_MES': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'GET_ROOM_CHAT_MES', mes: 'Unauthorized' });
                    break;
                }
                const name = String(payload.name ?? '').trim();
                const page = payload.page ?? 1;
                const room = rooms.get(name);
                const isMember = room?.members.some((m) => m.name === currentUser);
                if (!room || !isMember) {
                    reply({
                        status: 'error',
                        event: 'GET_ROOM_CHAT_MES',
                        mes: 'Room not found or You not in room',
                    });
                    break;
                }
                reply({
                    status: 'success',
                    event: 'GET_ROOM_CHAT_MES',
                    data: {
                        name: room.name,
                        user: room.members,
                        chatMess: paginateMessages(room.messages, page),
                    },
                });
                break;
            }

            // 10. GET_PEOPLE_CHAT_MES (và alias cũ CHAT_PEOPLE_GET_MES)
            case 'GET_PEOPLE_CHAT_MES':
            case 'CHAT_PEOPLE_GET_MES': {
                if (!currentUser) {
                    reply({ status: 'error', event, mes: 'Unauthorized' });
                    break;
                }
                const peer = String(payload.name ?? '').trim();
                const page = payload.page ?? 1;
                const key = getPairKey(currentUser, peer);
                const conv = directChats.get(key);
                reply({
                    status: 'success',
                    event,
                    data: conv ? paginateMessages(conv.messages, page) : [],
                });
                break;
            }

            // 11 & 12. SEND_CHAT (Room & People)
            case 'SEND_CHAT': {
                if (!currentUser) {
                    reply({ status: 'error', event: 'SEND_CHAT', mes: 'Unauthorized' });
                    break;
                }
                const chatType = String(payload.type ?? '').trim();
                const to = String(payload.to ?? '').trim();
                const mes = String(payload.mes ?? '');
                const timestamp = nowStr();

                if (chatType === 'room') {
                    const room = rooms.get(to);
                    const isMember = room?.members.some((m) => m.name === currentUser);
                    if (!room || !isMember) {
                        reply({
                            status: 'error',
                            event: 'SEND_CHAT',
                            mes: 'You are not in this room!',
                        });
                        break;
                    }

                    const storedMsg = {
                        id: nextMessageId++,
                        name: currentUser,
                        to,
                        mes,
                        createAt: timestamp,
                        type: 1,
                    };
                    room.messages.push(storedMsg);
                    room.lastActionTime = timestamp;

                    const outbound = {
                        status: 'success',
                        event: 'SEND_CHAT',
                        data: {
                            name: currentUser,
                            to,
                            mes,
                            type: 1,
                        },
                    };

                    for (const member of room.members) {
                        sendToUser(member.name, outbound);
                    }
                } else {
                    const key = getPairKey(currentUser, to);
                    if (!directChats.has(key)) {
                        directChats.set(key, { messages: [], lastActionTime: timestamp });
                    }
                    const conv = directChats.get(key);
                    conv.messages.push({
                        id: nextMessageId++,
                        name: currentUser,
                        to,
                        mes,
                        createAt: timestamp,
                        type: 0,
                    });
                    conv.lastActionTime = timestamp;

                    const outbound = {
                        status: 'success',
                        event: 'SEND_CHAT',
                        data: {
                            name: currentUser,
                            to,
                            mes,
                            type: 0,
                        },
                    };

                    // Trả ACK cho người gửi + forward trực tiếp cho người nhận nếu đang online
                    reply(outbound);
                    if (to !== currentUser) {
                        sendToUser(to, outbound);
                    }
                }
                break;
            }

            // 13. CHECK_USER_ONLINE (và alias cũ CHAT_CHECK_USER_ONLINE)
            case 'CHECK_USER_ONLINE':
            case 'CHAT_CHECK_USER_ONLINE': {
                const target = String(payload.user ?? '').trim();
                const isOnline = target === 'ti' || (onlineSockets.get(target)?.size ?? 0) > 0;
                reply({
                    status: 'success',
                    event,
                    data: { status: isOnline },
                });
                break;
            }

            // 14. CHECK_USER_EXIST (và alias cũ CHAT_CHECK_USER_EXIST)
            case 'CHECK_USER_EXIST':
            case 'CHAT_CHECK_USER_EXIST': {
                const target = String(payload.user ?? '').trim();
                const exists = users.has(target) || (onlineSockets.get(target)?.size ?? 0) > 0;
                reply({
                    status: 'success',
                    event,
                    data: { status: exists },
                });
                break;
            }

            default:
                reply({
                    status: 'error',
                    event,
                    mes: `Unknown event: ${event}`,
                });
                break;
        }
    });

    ws.on('close', () => {
        console.log(`[-] Ngắt kết nối: ${currentUser ?? 'guest'}`);
        unbindUserSocket();
    });
});