/** Atlas remains the default. The memory fallback is opt-in, development-only, and loopback-only. */
const LOCAL_MONGO_URI='mongodb://127.0.0.1:27018/hirelens_dev?directConnection=true';
export function getMongoConnectionSettings(){
 if(process.env.MONGODB_DEV_FALLBACK==='true'){
  if(process.env.NODE_ENV==='production')throw new Error('MONGODB_DEV_FALLBACK is forbidden in production');
  const uri=process.env.MONGODB_DEV_URI||LOCAL_MONGO_URI;
  let parsed:URL;
  try{parsed=new URL(uri)}catch{throw new Error('MONGODB_DEV_URI is not a valid MongoDB URI')}
  if(parsed.protocol!=='mongodb:'||!['localhost','127.0.0.1','::1','[::1]'].includes(parsed.hostname)||parsed.port!=='27018'||parsed.pathname!=='/hirelens_dev'){
   throw new Error('MONGODB_DEV_URI must target localhost:27018/hirelens_dev; remote development fallbacks are not allowed');
  }
  return {uri,mode:'development_fallback' as const,dbName:'hirelens_dev'};
 }
 return {uri:process.env.MONGODB_URI||undefined,mode:'atlas' as const,dbName:'hirelens_dev'};
}
