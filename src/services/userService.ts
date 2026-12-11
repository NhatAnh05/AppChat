import { sessionQueue, currentSessionSignal, assertCurrentSession } from './sessionScope.ts';
import { ensureCorrelatedConnection, quarantineResponse } from './requestCorrelation.ts';
import { preferExcelApi } from './apiCompatibility.ts';
import { websocketService, type WebSocketMessage } from "./websocket.ts";
import { withApiProbeGate } from "./apiProbeGate.ts";
import { USER_EXIST_REQUEST_EVENT, USER_EXIST_RESPONSE_EVENT, userExistRequestEventCandidates, userOnlineRequestEventCandidates } from './userExistProtocol.ts';


type UserCheckResponse = { status?: unknown; user?:unknown; username?:unknown; data?:unknown };
export function parseUserCheck(data: unknown, username: string): {kind:'other'|'invalid'} | {kind:'value';value:boolean} {
    if (!data || typeof data !== 'object' || Array.isArray(data)) return {kind:'invalid'};
    const outer=data as UserCheckResponse;
    const nested=outer.data && typeof outer.data==='object' && !Array.isArray(outer.data) ? outer.data as UserCheckResponse : undefined;
    for (const identity of [outer.user,outer.username,nested?.user,nested?.username]) {
        if (identity!==undefined && (typeof identity!=='string'||identity.trim().toLowerCase()!==username.trim().toLowerCase())) return {kind:'other'};
    }
    if (typeof outer.status==='boolean' && typeof nested?.status==='boolean' && outer.status!==nested.status) return {kind:'invalid'};
    const value=typeof outer.status==='boolean'?outer.status:nested?.status;
    return typeof value==='boolean'?{kind:'value',value}:{kind:'invalid'};
}

// Phản hồi kiểm tra online không có requestId/username: chỉ gửi một yêu cầu mỗi lần.
const pendingCheck = sessionQueue();
// Runtime API evidence: CHECK_USER_ONLINE succeeds while
// CHAT_CHECK_USER_ONLINE produces ACTION_NOT_EXIT on this deployment.
let onlineProtocol: 'documented' | 'alternate' | 'unsupported' = 'alternate';
let checkedSocket: WebSocket | null = null;
const UNSUPPORTED_MESSAGE = 'Máy chủ hiện không hỗ trợ API kiểm tra Online/Offline (ACTION_NOT_EXIT).';

function serializedCheck<T>(operation: () => Promise<T>): Promise<T> {
    return pendingCheck(session => withApiProbeGate(() => {assertCurrentSession(session);return operation();}));
}

function checkResponse(requestEvent: string, responseEvent: string, username: string): Promise<boolean> {
    const session=currentSessionSignal();
    const socket = websocketService.getSocket();
    return new Promise<boolean>((resolve, reject) => {
        let settled = false;
        const cleanups: Array<() => void> = [];
        const finish = (error?: Error, result?: boolean) => {
            if (settled) return;
            settled = true;
            cleanups.forEach(cleanup => cleanup());
            if (error) reject(error);
            else resolve(result === true);
        };
        const onResponse = (message: WebSocketMessage) => {
            if (websocketService.getSocket() !== socket || session.aborted) return;
            const result = parseUserCheck(message.data,username);
            const diagnosticEvent = responseEvent==='CHECK_USER_ONLINE'?'CHECK_USER_ONLINE':'CHECK_USER_EXIST';
            if (result.kind==='other') { websocketService.diagnostic(diagnosticEvent,'probe-other-user'); return; }
            if (message.status === 'error') {
                finish(new Error(message.mes || `${responseEvent} thất bại.`));
                return;
            }
            if (result.kind !== 'value') {
                websocketService.diagnostic(diagnosticEvent,'probe-invalid');
                quarantineResponse(socket,'probe');
                finish(new Error(`Phản hồi ${responseEvent} không hợp lệ.`));
                return;
            }
            if (diagnosticEvent==='CHECK_USER_ONLINE') websocketService.diagnostic(diagnosticEvent,result.value?'presence-true':'presence-false');
            finish(undefined, result.value);
        };
        cleanups.push(websocketService.on(responseEvent, onResponse));
        if (requestEvent !== responseEvent) cleanups.push(websocketService.on(requestEvent, onResponse));
        // ACTION_NOT_EXIT là phản hồi từ chối ngay của server, không phải timeout.
        cleanups.push(websocketService.on('ACTION_NOT_EXIT', () => {
            finish(new Error('ACTION_NOT_EXIT'));
        }));
        cleanups.push(websocketService.onStatus(status => {
            if (status === 'DISCONNECTED' || status === 'ERROR') {
                quarantineResponse(socket,'probe');
                finish(new Error('Mất kết nối khi kiểm tra trạng thái người dùng.'));
            }
        }));
        const abort=()=>finish(new Error('Phiên đăng nhập đã thay đổi.'));
        session.addEventListener('abort',abort,{once:true});
        cleanups.push(()=>session.removeEventListener('abort',abort));
        const timer = setTimeout(() => { quarantineResponse(socket,'probe'); websocketService.diagnostic(responseEvent==='CHECK_USER_ONLINE'?'CHECK_USER_ONLINE':'CHECK_USER_EXIST','probe-timeout'); finish(new Error(`Máy chủ không phản hồi ${responseEvent}.`)); }, 4000);
        cleanups.push(() => clearTimeout(timer));
        try { websocketService.send(requestEvent, { user: username }); }
        catch (error) { finish(error instanceof Error ? error : new Error('Không gửi được yêu cầu.')); }
    });
}

async function checkUserOnline(username: string): Promise<boolean> {
    if (onlineProtocol === 'unsupported' && checkedSocket === websocketService.getSocket()) {
        throw new Error(UNSUPPORTED_MESSAGE);
    }
    return serializedCheck(async () => {
        const session=currentSessionSignal();
        await ensureCorrelatedConnection(session,'probe');
        assertCurrentSession(session);
        const socket = websocketService.getSocket();
        if (checkedSocket !== socket) {
            checkedSocket = socket;
            onlineProtocol = preferExcelApi() ? 'documented' : 'alternate';
        }
        if (onlineProtocol === 'unsupported') throw new Error(UNSUPPORTED_MESSAGE);

        const candidates = userOnlineRequestEventCandidates(onlineProtocol === 'documented');
        for (const requestEvent of candidates) {
            assertCurrentSession(session);
            try {
                const result = await checkResponse(requestEvent, 'CHECK_USER_ONLINE', username);
                onlineProtocol = requestEvent === 'CHECK_USER_ONLINE' ? 'documented' : 'alternate';
                return result;
            } catch (error) {
                if (!(error instanceof Error) || error.message !== 'ACTION_NOT_EXIT') throw error;
            }
        }
        onlineProtocol = 'unsupported';
        throw new Error(UNSUPPORTED_MESSAGE);
    });
}

export const userService = {
    checkUserExist(username: string): Promise<boolean> {
        return serializedCheck(async () => {
            const session=currentSessionSignal();
            await ensureCorrelatedConnection(session,'probe');
            assertCurrentSession(session);
            const candidates = userExistRequestEventCandidates(preferExcelApi());
            for (const requestEvent of candidates) {
                assertCurrentSession(session);
                try {
                    return await checkResponse(requestEvent, USER_EXIST_RESPONSE_EVENT, username);
                } catch (error) {
                    if (!(error instanceof Error) || error.message !== 'ACTION_NOT_EXIT') throw error;
                }
            }
            throw new Error(`${USER_EXIST_REQUEST_EVENT} không được máy chủ hỗ trợ.`);
        });
    },
    checkUserOnline,
    isOnlineCheckUnsupported(): boolean {
        return onlineProtocol === 'unsupported' && checkedSocket === websocketService.getSocket();
    },
};
