import dotenv from 'dotenv';
import path from 'path';
import mongoose from 'mongoose';
import {getMongoConnectionSettings} from '../server/src/config/mongo';
import {printMongoFailure} from './mongodb-diagnostics';
dotenv.config({path:path.resolve(__dirname,'../.env')});
async function main(){
 const settings=getMongoConnectionSettings();
 if(settings.mode!=='development_fallback'){console.error('Development database check blocked: explicitly set MONGODB_DEV_FALLBACK=true first.');process.exitCode=2;return}
 try{await mongoose.connect(settings.uri!,{dbName:settings.dbName,serverSelectionTimeoutMS:5000});await mongoose.connection.db!.admin().ping();console.log('Loopback development MongoDB ping succeeded for hirelens_dev. Atlas was not contacted.')}catch(error){printMongoFailure(error);process.exitCode=1}finally{await mongoose.disconnect()}
}
main();
