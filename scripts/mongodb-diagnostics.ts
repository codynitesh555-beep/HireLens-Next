type UnknownRecord = Record<string, any>;
const safeCode=(value:unknown)=>typeof value==='string'&&/^[A-Z0-9_]{1,80}$/.test(value)?value:undefined;
const safeReason=(value:unknown)=>typeof value==='string'&&/^[a-zA-Z0-9 ._-]{1,120}$/.test(value)?value:undefined;
const safeIdentifier=(value:unknown)=>typeof value==='string'&&/^[A-Za-z][A-Za-z0-9_]{1,80}$/.test(value)?value:undefined;
function safeHost(value:unknown){const host=String(value||'').replace(/:\d+$/,'');return /^[a-z0-9.-]+\.mongodb\.net$/i.test(host)||['localhost','127.0.0.1','[::1]'].includes(host)?`${host}:27017`:'<redacted-host>:27017'}
export function printMongoFailure(error:unknown){
 const e=(error||{}) as UnknownRecord;
 console.error(`MongoDB check failed: ${safeIdentifier(e.name)||'connection error'}. No URI, credential, or raw error message was printed.`);
 const servers=e.reason?.servers;
 if(servers instanceof Map&&servers.size){
  for(const [address,server] of servers as Map<string,UnknownRecord>){
   const cause=server.error?.cause||server.error||{};
   const code=safeCode(cause.code)||safeCode(cause.name);
   const reason=safeReason(cause.reason);
   const details=[`type=${safeIdentifier(server.type)||'unknown'}`,`error=${safeIdentifier(server.error?.name)||'none'}`];
   if(code)details.push(`code=${code}`);
   if(reason)details.push(`reason=${reason}`);
   console.error(`  ${safeHost(address)} ${details.join(' ')}`);
  }
 }else{
  const code=safeCode(e.code);const reason=safeReason(e.reason);
  if(code||reason)console.error(`  ${[code&&`code=${code}`,reason&&`reason=${reason}`].filter(Boolean).join(' ')}`);
 }
}
