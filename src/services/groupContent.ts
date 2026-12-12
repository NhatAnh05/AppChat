/** Plain-text group extensions compatible with the teacher SEND_CHAT contract. */
export function groupPoll(question:string, options:string[]):string {
  const q=question.trim(); const rows=options.map(x=>x.trim()).filter(Boolean);
  if(!q||q.length>200||rows.length<2||rows.length>6||rows.some(x=>x.length>100)||new Set(rows.map(x=>x.toLowerCase())).size!==rows.length) throw new Error('Nhập câu hỏi và 2–6 lựa chọn khác nhau (tối đa 100 ký tự/lựa chọn).');
  return `📊 Bình chọn: ${q}\n${rows.map((x,i)=>`${i+1}. ${x}`).join('\n')}\nTrả lời tin nhắn này với số lựa chọn của bạn.`;
}
export function groupAnnouncement(value:string):string {
  const text=value.trim(); if(!text||text.length>1000)throw new Error('Thông báo phải có 1–1000 ký tự.');
  return `📢 Thông báo nhóm: ${text}`;
}
