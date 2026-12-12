export type CallRecord={id:string;peer:string;mode:'voice'|'video';at:number;seconds:number;result:string};
export function readCalls(user:string):CallRecord[]{try{return JSON.parse(localStorage.getItem('lyra:calls:'+user)||'[]')}catch{return []}}
export function saveCall(user:string,row:CallRecord){try{localStorage.setItem('lyra:calls:'+user,JSON.stringify([row,...readCalls(user).filter(x=>x.id!==row.id)].slice(0,200)));window.dispatchEvent(new Event('lyra:call-history'))}catch{/* storage unavailable */}}
