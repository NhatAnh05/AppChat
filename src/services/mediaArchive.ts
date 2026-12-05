/** ZIP32 STORE (no compression), UTF-8 filenames, bounded memory. No dependency. */
export const MAX_ARCHIVE_BYTES=100*1024*1024;
export function crc32(data:Uint8Array):number{let crc=0xffffffff;for(const byte of data){crc^=byte;for(let bit=0;bit<8;bit++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return (crc^0xffffffff)>>>0;}
export function archiveName(name:string,index:number):string{return `${index+1}-${Array.from(name.replace(/[\\/:*?"<>|]/g,'_'),c=>c.charCodeAt(0)<32?'_':c).join('').slice(0,160)||'tep'}`;}
export function makeStoredZip(entries:{name:string;data:Uint8Array<ArrayBuffer>}[]):Blob{
 if(!entries.length||entries.length>20||entries.reduce((n,e)=>n+e.data.length,0)>MAX_ARCHIVE_BYTES)throw new Error('ZIP tối đa 20 tệp và 100 MiB.');
 const parts:BlobPart[]=[];const central:BlobPart[]=[];let offset=0,centralSize=0;
 entries.forEach((entry,i)=>{const name=new TextEncoder().encode(archiveName(entry.name,i));const crc=crc32(entry.data),size=entry.data.length;
 const local=new Uint8Array(30),l=new DataView(local.buffer);l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);l.setUint16(12,0x21,true);l.setUint32(14,crc,true);l.setUint32(18,size,true);l.setUint32(22,size,true);l.setUint16(26,name.length,true);
 const c=new Uint8Array(46),v=new DataView(c.buffer);v.setUint32(0,0x02014b50,true);v.setUint16(4,20,true);v.setUint16(6,20,true);v.setUint16(8,0x800,true);v.setUint16(14,0x21,true);v.setUint32(16,crc,true);v.setUint32(20,size,true);v.setUint32(24,size,true);v.setUint16(28,name.length,true);v.setUint32(42,offset,true);
 parts.push(local,name,entry.data);central.push(c,name);offset+=30+name.length+size;centralSize+=46+name.length;});
 const end=new Uint8Array(22),e=new DataView(end.buffer);e.setUint32(0,0x06054b50,true);e.setUint16(8,entries.length,true);e.setUint16(10,entries.length,true);e.setUint32(12,centralSize,true);e.setUint32(16,offset,true);return new Blob([...parts,...central,end],{type:'application/zip'});
}
export async function readBounded(response:Response,max:number):Promise<Uint8Array<ArrayBuffer>>{
 if(!response.ok||/^(text\/html|application\/json)/i.test(response.headers.get('content-type')||''))throw new Error(`Không đọc được tệp (HTTP ${response.status}).`);
 if(Number(response.headers.get('content-length'))>max)throw new Error('Tệp vượt giới hạn xem/tải.');
 const reader=response.body?.getReader();if(!reader)throw new Error('Không có dữ liệu tệp.');const chunks:Uint8Array[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>max)throw new Error('Tệp vượt giới hạn xem/tải.');chunks.push(value);}}finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
 const bytes=new Uint8Array(size);let at=0;for(const c of chunks){bytes.set(c,at);at+=c.length;}return bytes;
}
export function audioPeaks(channels:Float32Array[],bins=64):number[]{const length=channels[0]?.length??0;if(!length||bins<1||bins>256)return [];return Array.from({length:bins},(_,i)=>{let peak=0;for(const channel of channels)for(let j=Math.floor(i*length/bins);j<Math.max(Math.floor(i*length/bins)+1,Math.floor((i+1)*length/bins))&&j<channel.length;j++)peak=Math.max(peak,Math.abs(channel[j]));return Math.min(1,peak);});}
