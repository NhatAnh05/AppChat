import { parseChatTime } from '../utils/chatTime.ts';
import { currentSessionSignal, assertCurrentSession } from './sessionScope.ts';
import { websocketService } from './websocket.ts';
import { ensureCorrelatedConnection, quarantineResponse, enqueueAuthenticatedRequest } from './requestCorrelation.ts';

export type UserListItem = {name: string; type: 0 | 1; actionTime: string};

export function parseUserList(payload: unknown): UserListItem[] | null {
    if (!Array.isArray(payload)) return null;
    const result = new Map<string,UserListItem>();
    for (const item of payload) {
        if (!item || typeof item !== 'object' || Array.isArray(item)) return null;
        const row = item as Record<string, unknown>;
        if (typeof row.name !== 'string' || !row.name.trim() || (row.type !== 0 && row.type !== 1)) return null;
        const name=row.name.trim(), actionTime=typeof row.actionTime==='string'?row.actionTime:'';
        const key=`${row.type}:${name.toLowerCase()}`;
        const previous=result.get(key);
        if(!previous)result.set(key,{name,type:row.type,actionTime});
        else if((parseChatTime(actionTime)||0)>(parseChatTime(previous.actionTime)||0))result.set(key,{...previous,actionTime});
    }
    return [...result.values()];
}

/** The live transport may wrap the list or encode numeric type as a string.
 * Validate the entire snapshot before applying it: a malformed row must not
 * silently remove a previously confirmed membership. */
export function parseUserListResponse(payload: unknown): UserListItem[] | null {
    let rows=payload;
    if (rows && typeof rows==='object' && !Array.isArray(rows)) {
        const obj=rows as Record<string,unknown>;
        const candidates=['list','userList','data'].filter(key=>Array.isArray(obj[key]));
        if(candidates.length!==1)return null;
        rows=obj[candidates[0]];
    }
    if(!Array.isArray(rows))return null;
    return parseUserList(rows.map(item=>{
        if(!item||typeof item!=='object'||Array.isArray(item))return item;
        const row=item as Record<string,unknown>;
        return {...row,type:row.type==='0'?0:row.type==='1'?1:row.type};
    }));
}

let pendingList: Promise<UserListItem[]> | null = null;
let pendingSession: AbortSignal | undefined;
async function requestList(): Promise<UserListItem[]> {
    const session=currentSessionSignal();
    await ensureCorrelatedConnection(session,'contacts');
    assertCurrentSession(session);
    const socket=websocketService.getSocket();
    return new Promise<UserListItem[]>((resolve, reject) => {
        let finished = false;
        const cleanup = () => { clearTimeout(timeout); offMessage(); offStatus(); session.removeEventListener('abort',abort); };
        const finish = (error?: Error, data?: UserListItem[]) => {
            if (finished) return;
            finished = true; cleanup();
            if (error) reject(error); else resolve(data ?? []);
        };
        const offMessage = websocketService.on('GET_USER_LIST', message => {
            if (message.status === 'error') { finish(new Error(message.mes || 'GET_USER_LIST bị từ chối.')); return; }
            if(websocketService.getSocket()!==socket || !websocketService.isAuthenticated()) {
                finish(new Error('Kết nối đã thay đổi khi đồng bộ danh sách.'));return;
            }
            const list = parseUserListResponse(message.data);
            if (!list) { finish(new Error('Dữ liệu GET_USER_LIST không hợp lệ.')); return; }
            finish(undefined, list);
        });
        const offStatus = websocketService.onStatus(status => {
            if (status === 'DISCONNECTED' || status === 'ERROR') {quarantineResponse(socket,'contacts');finish(new Error('Mất kết nối khi tải danh bạ.'));}
        });
        const abort=()=>finish(new Error('Phiên đăng nhập đã thay đổi.'));
        session.addEventListener('abort',abort,{once:true});
        const timeout = setTimeout(() => {quarantineResponse(socket,'contacts');finish(new Error('Hết thời gian chờ GET_USER_LIST.'));}, 10000);
        try { websocketService.send('GET_USER_LIST'); }
        catch(error) { finish(error instanceof Error ? error : new Error('Không thể gửi GET_USER_LIST.')); }
    });
}

export const contactService = {
    getUserList(options: {fresh?:boolean} = {}): Promise<UserListItem[]> {
        const session=currentSessionSignal();
        if (!options.fresh && pendingList && pendingSession===session) return pendingList;
        pendingSession=session;
        const task = enqueueAuthenticatedRequest(() => requestList());
        pendingList = task;
        void task.finally(() => { if (pendingList === task) pendingList = null; }).catch(() => undefined);
        return task;
    },
    async getFriends() { return (await this.getUserList()).filter(item => item.type === 0); },
    async getGroups() { return (await this.getUserList()).filter(item => item.type === 1); },
};
