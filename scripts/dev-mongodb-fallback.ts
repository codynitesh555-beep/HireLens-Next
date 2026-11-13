import dotenv from 'dotenv';
import path from 'path';
import fs from 'fs/promises';
import {MongoMemoryServer} from 'mongodb-memory-server';
dotenv.config({path:path.resolve(__dirname,'../.env')});
async function main(){
 const binaryDir=path.resolve(__dirname,'../server/.mongodb-binaries');
 const dataDir=path.resolve(__dirname,'../server/.mongodb-data');
 await fs.mkdir(binaryDir,{recursive:true});
 await fs.mkdir(dataDir,{recursive:true});
 const server=await MongoMemoryServer.create({binary:{downloadDir:binaryDir},instance:{ip:'127.0.0.1',port:27018,dbPath:dataDir,storageEngine:'wiredTiger'}});
 console.log('Ephemeral development MongoDB is listening on 127.0.0.1:27018. It is isolated from Atlas and bound to loopback only.');
 console.log('Set MONGODB_DEV_FALLBACK=true to opt the API and worker into this local database.');
 const stop=async()=>{await server.stop();process.exit(0)};
 process.once('SIGINT',()=>void stop());process.once('SIGTERM',()=>void stop());
}
main().catch(error=>{const e=error as Error;console.error(`Development MongoDB could not start: ${e.name}. Atlas configuration was not changed.`);process.exitCode=1});
