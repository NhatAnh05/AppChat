/** Text-only group tools, compatible with the existing SEND_CHAT contract. */
export function makeGroupPoll(question:string, options:string[]):string {
  const q=question.trim(); const choices=options.map(v=>v.trim()).filter(Boolean);
  if(!q || q.length>200 || /[\r\n]/.test(q) || choices.length<2 || choices.length>6 || choices.some(v=>v.length>100||/[\r\n]/.test(v)) || new Set(choices.map(v=>v.toLowerCase())).size!==choices.length) throw new Error('Nhập câu hỏi và 2–6 lựa chọn khác nhau (tối đa 100 ký tự mỗi lựa chọn).');
  return ['BÌNH CHỌN: '+q,...choices.map((v,i)=>`${i+1}. ${v}`),'Trả lời tin nhắn này với số lựa chọn của bạn.'].join('\n');
}
export function groupAvatarKey(user:string,room:string):string {return 'lyra-group-avatar-v1:'+JSON.stringify([user.trim().toLowerCase(),room.trim().toLowerCase()]);}
export function readGroupAvatar(user:string,room:string):string {try {const v=localStorage.getItem(groupAvatarKey(user,room))??'';return /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(v)?v:'';}catch{return '';}}
