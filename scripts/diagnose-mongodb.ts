import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import {printMongoFailure} from './mongodb-diagnostics';
dotenv.config({path:path.resolve(__dirname,'../.env')});
async function main(){
 const uri=process.env.MONGODB_URI;
 if(!uri){console.error('MongoDB diagnostic blocked: MONGODB_URI is not configured.');process.exitCode=2;return}
 try{
  await mongoose.connect(uri,{dbName:'hirelens_dev',serverSelectionTimeoutMS:10000,connectTimeoutMS:8000});
  await mongoose.connection.db!.admin().ping();
  console.log('Atlas TLS, MongoDB handshake, authentication, and hirelens_dev ping succeeded.');
 }catch(error){printMongoFailure(error);process.exitCode=1}
 finally{await mongoose.disconnect()}
}
main();
