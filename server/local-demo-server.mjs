import http from 'node:http';
import { createHash, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PORT = Number(process.env.LYRA_DEMO_PORT || 3001);
const serverDir = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(serverDir, { recursive: true });
const dbPath = path.join(serverDir, 'lyra-demo.sqlite');
const db = new DatabaseSync(dbPath);
db.exec(`PRAGMA journal_mode=WAL;
CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE COLLATE NOCASE, salt TEXT NOT NULL, password_hash TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS sessions(code TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, recipient TEXT NOT NULL, body TEXT NOT NULL, type INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS rooms(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE COLLATE NOCASE, owner TEXT NOT NULL, created_at TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS room_members(room_id INTEGER NOT NULL, username TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member', UNIQUE(room_id, username));`);
const peers = new Set();
const socketsByUser = new Map();
const now = () => new Date().toISOString();
const hash = (password, salt) => scryptSync(password, salt, 64).toString('hex');
// Two disposable demo accounts are created on first run only.
for (const [username, password] of [['TuanAnh', '123456'], ['TuyetMinh', '123456']]) {
  if (!db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(username)) {
    const salt = `lyra-demo-${username.toLowerCase()}`;
    db.prepare('INSERT INTO users(username,salt,password_hash,created_at) VALUES(?,?,?,?)').run(username, salt, hash(password, salt), now());
  }
}
function packet(event,status,data,mes){return JSON.stringify({event,status,data,...(mes?{mes}:{})});}
function send(peer,event,status,data,mes){if(!peer.closed) peer.writeText(packet(event,status,data,mes));}
function addPeerUser(peer, username){peer.username=username;let set=socketsByUser.get(username.toLowerCase());if(!set){set=new Set();socketsByUser.set(username.toLowerCase(),set);}set.add(peer);}
function removePeer(peer){peer.closed=true;peers.delete(peer);if(peer.username){const set=socketsByUser.get(peer.username.toLowerCase());set?.delete(peer);if(!set?.size)socketsByUser.delete(peer.username.toLowerCase());}}
function memberRows(roomId){return db.prepare('SELECT u.id,u.username AS name FROM room_members rm JOIN users u ON u.username=rm.username WHERE rm.room_id=? ORDER BY u.id').all(roomId);}
function roomPayload(room){const users=memberRows(room.id);const chatMess=db.prepare("SELECT id,name,[to],mes,createAt,type FROM (SELECT id,sender AS name,recipient AS [to],body AS mes,created_at AS createAt,type FROM messages WHERE type=1 AND recipient=? ORDER BY id DESC LIMIT 100) ORDER BY id").all(room.name);return {name:room.name,user:users,own:room.owner,chatMess};}
function dispatch(peer,raw){let outer;try{outer=JSON.parse(raw)}catch{return;}const frame=outer?.data;if(outer?.action!=='onchat'||!frame?.event)return;const event=frame.event;const data=frame.data||{};const user=peer.username;
  try{
    if(event==='REGISTER'){
      const username=String(data.user||'').trim(),pass=String(data.pass||'');if(!/^[A-Za-z0-9_]{3,24}$/.test(username)||pass.length<6)return send(peer,event,'error',null,'Tên tài khoản 3–24 ký tự; mật khẩu tối thiểu 6 ký tự.');
      const salt=randomUUID();try{db.prepare('INSERT INTO users(username,salt,password_hash,created_at) VALUES(?,?,?,?)').run(username,salt,hash(pass,salt),now());send(peer,event,'success','Creating account successful');}catch{send(peer,event,'error',null,'Tài khoản đã tồn tại.');}return;
    }
    if(event==='LOGIN'){
      const row=db.prepare('SELECT * FROM users WHERE username=? COLLATE NOCASE').get(String(data.user||''));if(!row||!timingSafeEqual(Buffer.from(row.password_hash,'hex'),Buffer.from(hash(String(data.pass||''),row.salt),'hex')))return send(peer,event,'error',null,'Sai tài khoản hoặc mật khẩu.');
      const code=randomUUID();db.prepare('INSERT INTO sessions(code,user_id,created_at) VALUES(?,?,?)').run(code,row.id,now());addPeerUser(peer,row.username);send(peer,event,'success',{RE_LOGIN_CODE:code});return;
    }
    if(event==='RE_LOGIN'){
      const row=db.prepare('SELECT u.username FROM sessions s JOIN users u ON u.id=s.user_id WHERE s.code=? AND u.username=? COLLATE NOCASE').get(String(data.code||''),String(data.user||''));if(!row)return send(peer,event,'error',null,'Phiên đăng nhập không hợp lệ.');const code=randomUUID();db.prepare('DELETE FROM sessions WHERE code=?').run(String(data.code));db.prepare('INSERT INTO sessions(code,user_id,created_at) SELECT ?,id,? FROM users WHERE username=? COLLATE NOCASE').run(code,now(),row.username);addPeerUser(peer,row.username);send(peer,event,'success',{RE_LOGIN_CODE:code});return;
    }
    if(event==='LOGOUT'){if(user)db.prepare('DELETE FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=? COLLATE NOCASE)').run(user);send(peer,event,'success',{mes:'Logout successful'});removePeer(peer);return;}
    if(!user)return send(peer,event,'error',null,'Vui lòng đăng nhập.');
    if(['CHECK_USER_EXIST','CHAT_CHECK_USER_EXIST','CHECK_USER_ONLINE','CHAT_CHECK_USER_ONLINE'].includes(event)){const online=event.endsWith('ONLINE');const name=String(data.user||'');const status=online?!!socketsByUser.get(name.toLowerCase())?.size:!!db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(name);send(peer,online?'CHECK_USER_ONLINE':'CHECK_USER_EXIST','success',{status,user:name});return;}
    if(event==='GET_USER_LIST'){const users=db.prepare('SELECT username AS name,0 AS type,created_at AS actionTime FROM users WHERE username<>? COLLATE NOCASE ORDER BY username').all(user);const rooms=db.prepare('SELECT r.name,1 AS type,r.created_at AS actionTime FROM rooms r JOIN room_members m ON m.room_id=r.id WHERE m.username=?').all(user);send(peer,event,'success',[...users,...rooms]);return;}
    if(event==='SEND_CHAT'){
      const type=Number(data.type)||0,to=String(data.to||''),mes=String(data.mes||'');if(!to||!mes)return send(peer,event,'error',null,'Thiếu người nhận hoặc nội dung.');if(type===0&&!db.prepare('SELECT 1 FROM users WHERE username=? COLLATE NOCASE').get(to))return send(peer,event,'error',null,'Không tìm thấy người nhận.');if(type===1&&!db.prepare('SELECT 1 FROM room_members rm JOIN rooms r ON r.id=rm.room_id WHERE r.name=? COLLATE NOCASE AND rm.username=? COLLATE NOCASE').get(to,user))return send(peer,event,'error',null,'Bạn không thuộc nhóm này.');
      const result=db.prepare('INSERT INTO messages(sender,recipient,body,type,created_at) VALUES(?,?,?,?,?)').run(user,to,mes,type,now());const msg={id:Number(result.lastInsertRowid),name:user,to,mes,createAt:now(),type};
      const recipients=type===1?memberRows(db.prepare('SELECT id FROM rooms WHERE name=? COLLATE NOCASE').get(to).id).map(x=>x.name):[user,to];for(const name of new Set(recipients)){for(const p of socketsByUser.get(name.toLowerCase())||[])send(p,event,'success',msg);}return;
    }
    if(event==='CHAT_PEOPLE_GET_MES'||event==='GET_PEOPLE_CHAT_MES'||event==='GET_ROOM_CHAT_MES'){
      const name=String(data.name||'');const isRoom=event==='GET_ROOM_CHAT_MES'||(event==='CHAT_PEOPLE_GET_MES'&&!!db.prepare('SELECT 1 FROM rooms WHERE name=? COLLATE NOCASE').get(name));const offset=(Math.max(1,Math.min(100000,Math.floor(Number(data.page)||1)))-1)*100;let rows;if(isRoom){const room=db.prepare('SELECT * FROM rooms WHERE name=? COLLATE NOCASE').get(name);if(!room)return send(peer,event,'error',null,'Không tìm thấy nhóm.');if(!db.prepare('SELECT 1 FROM room_members WHERE room_id=? AND username=? COLLATE NOCASE').get(room.id,user))return send(peer,event,'error',null,'Bạn không thuộc nhóm này.');rows=db.prepare('SELECT id,sender AS name,recipient AS [to],body AS mes,created_at AS createAt,type FROM messages WHERE type=1 AND recipient=? ORDER BY id DESC LIMIT 100 OFFSET ?').all(room.name,offset).reverse();send(peer,event,'success',{...roomPayload(room),chatMess:rows});}else{rows=db.prepare('SELECT id,sender AS name,recipient AS [to],body AS mes,created_at AS createAt,type FROM messages WHERE type=0 AND ((sender=? COLLATE NOCASE AND recipient=? COLLATE NOCASE) OR (sender=? COLLATE NOCASE AND recipient=? COLLATE NOCASE)) ORDER BY id DESC LIMIT 100 OFFSET ?').all(user,name,name,user,offset).reverse();send(peer,event,'success',rows);}return;
    }
    if(event==='CREATE_ROOM'){const name=String(data.name||'').trim();if(!name)return send(peer,event,'error',null,'Tên nhóm không hợp lệ.');try{const result=db.prepare('INSERT INTO rooms(name,owner,created_at) VALUES(?,?,?)').run(name,user,now());db.prepare('INSERT INTO room_members(room_id,username,role) VALUES(?,?,?)').run(Number(result.lastInsertRowid),user,'owner');const room=db.prepare('SELECT * FROM rooms WHERE id=?').get(Number(result.lastInsertRowid));send(peer,event,'success',roomPayload(room));}catch{send(peer,event,'error',null,'Tên nhóm đã tồn tại.');}return;}
    if(event==='JOIN_ROOM'){const room=db.prepare('SELECT * FROM rooms WHERE name=? COLLATE NOCASE').get(String(data.name||''));if(!room)return send(peer,event,'error',null,'Không tìm thấy nhóm.');db.prepare('INSERT OR IGNORE INTO room_members(room_id,username) VALUES(?,?)').run(room.id,user);send(peer,event,'success',roomPayload(room));return;}
    if(event==='OUT_ROOM'){const room=db.prepare('SELECT * FROM rooms WHERE name=? COLLATE NOCASE').get(String(data.name||''));if(!room)return send(peer,event,'error',null,'Không tìm thấy nhóm.');db.prepare('DELETE FROM room_members WHERE room_id=? AND username=? COLLATE NOCASE').run(room.id,user);send(peer,event,'success',{mes:'Đã rời nhóm'});return;}
    send(peer,event,'error',null,`Chức năng ${event} chưa được mô phỏng trong Local Demo.`);
  }catch(error){console.error('[local-demo]',event,error.message);send(peer,event,'error',null,'Lỗi xử lý dữ liệu Local Demo.');}
}
function encodeFrame(text){const payload=Buffer.from(text);let header;if(payload.length<126){header=Buffer.from([0x81,payload.length]);}else if(payload.length<65536){header=Buffer.alloc(4);header[0]=0x81;header[1]=126;header.writeUInt16BE(payload.length,2);}else{header=Buffer.alloc(10);header[0]=0x81;header[1]=127;header.writeBigUInt64BE(BigInt(payload.length),2);}return Buffer.concat([header,payload]);}
function attachSocket(socket){let buffer=Buffer.alloc(0);const peer={socket,closed:false,username:null,writeText(text){if(!this.closed)socket.write(encodeFrame(text));}};peers.add(peer);socket.on('data',chunk=>{buffer=Buffer.concat([buffer,chunk]);while(buffer.length>=2){const first=buffer[0],second=buffer[1];let len=second&127,offset=2;if(len===126){if(buffer.length<4)return;len=buffer.readUInt16BE(2);offset=4;}else if(len===127){if(buffer.length<10)return;len=Number(buffer.readBigUInt64BE(2));offset=10;}const masked=!!(second&128);if(masked)offset+=4;if(buffer.length<offset+len)return;let payload=buffer.subarray(offset,offset+len);if(masked){const mask=buffer.subarray(offset-4,offset);payload=Buffer.from(payload);for(let i=0;i<payload.length;i++)payload[i]^=mask[i%4];}buffer=buffer.subarray(offset+len);if((first&15)===8){socket.end();removePeer(peer);return;}if((first&15)===1)dispatch(peer,payload.toString('utf8'));}});socket.on('close',()=>removePeer(peer));socket.on('error',()=>removePeer(peer));}
const server=http.createServer((req,res)=>{if(req.url==='/health'){res.writeHead(200,{'content-type':'application/json'});res.end(JSON.stringify({ok:true,mode:'LOCAL_DEMO',database:'SQLite'}));return;}res.writeHead(404);res.end('Not found');});
server.on('upgrade',(req,socket)=>{if(req.url!=='/chat'||(req.headers.origin&&!['http://127.0.0.1:5174','http://localhost:5174'].includes(req.headers.origin))){socket.destroy();return;}const key=req.headers['sec-websocket-key'];if(!key){socket.destroy();return;}const accept=createHash('sha1').update(key+'258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: '+accept+'\r\n\r\n');attachSocket(socket);});
server.listen(PORT,'127.0.0.1',()=>console.log(`LyraChat Local Demo: ws://127.0.0.1:${PORT}/chat | SQLite: server/lyra-demo.sqlite`));
process.on('SIGINT',()=>{server.close();db.close();process.exit(0);});
