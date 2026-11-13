import {Worker, Job as QueueJob} from 'bullmq';
import fs from 'fs/promises';
import path from 'path';
import mongoose from 'mongoose';
import {connection} from '../services/queue';
import {env} from '../config/env';
import {getMongoConnectionSettings} from '../config/mongo';
import {Candidate,Assessment,Job} from '../models';
import {assessWithSemantic} from '../services/matching';

async function processResume(job:QueueJob<{candidateId:string}>){
 const c=await Candidate.findById(job.data?.candidateId);
 if(!c)throw new Error('Resume task references a missing candidate');
 try{
  c.processingStatus='processing';
  await c.save();
  if(!c.resumeFile)throw new Error('Resume file reference is missing');
  const filePath=path.resolve(__dirname,'../../uploads',c.resumeFile);
  const data=await fs.readFile(filePath);
  const form=new FormData();
  form.append('file',new Blob([data],{type:'application/pdf'}),path.basename(c.resumeFile));
  const response=await fetch(`${env.AI_SERVICE_URL}/api/v1/parse-resume`,{method:'POST',body:form,signal:AbortSignal.timeout(120000)});
  if(!response.ok)throw new Error(`AI service responded ${response.status}`);
  const parsed=await response.json() as any;
  if(!parsed.profile||typeof parsed.extractedText!=='string')throw new Error('AI service returned an invalid parse result');
  c.extractedResumeText=parsed.extractedText;
  c.parsedProfile=parsed.profile;
  c.name=parsed.profile.name||'Unknown candidate';
  c.email=parsed.profile.email||undefined;
  c.phone=parsed.profile.phone||undefined;
  await c.save();
  const jobs=await Job.find({organizationId:c.organizationId,status:'open'});
  for(const j of jobs){
   const result=await assessWithSemantic(j,c.parsedProfile,c.extractedResumeText||'');
   await Assessment.findOneAndUpdate(
    {organizationId:c.organizationId,jobId:j._id,candidateId:c._id},
    {$set:{...result,organizationId:c.organizationId,jobId:j._id,candidateId:c._id}},
    {upsert:true,new:true}
   );
  }
  c.processingStatus='completed';
  await c.save();
 }catch(error){
  c.processingStatus='failed';
  await c.save();
  throw error;
 }
}

async function main(){
 const mongo=getMongoConnectionSettings();
 if(!mongo.uri)throw new Error('Set MONGODB_URI before starting the worker');
 await mongoose.connect(mongo.uri,{dbName:mongo.dbName});
 const worker=new Worker('resume-processing',processResume,{connection,concurrency:3,prefix:env.BULLMQ_PREFIX});
 worker.on('active',()=>console.log('Resume task picked up'));
 worker.on('completed',()=>console.log('Resume task completed'));
 worker.on('failed',(_job,error)=>console.error(`Resume task failed: ${error.name}`));
 worker.on('error',error=>console.error(`Resume worker connection error: ${error.name}`));
 await worker.waitUntilReady();
 console.log(`Resume worker ready (MongoDB: ${mongo.mode})`);
 const shutdown=async()=>{
  await worker.close();
  await mongoose.disconnect();
  if(connection.status!=='end')await connection.quit().catch(()=>{});
  process.exit(0);
 };
 process.once('SIGINT',()=>void shutdown());
 process.once('SIGTERM',()=>void shutdown());
}

main().catch(error=>{
 const e=error as Error;
 console.error(`Worker startup failed: ${e.name}`);
 process.exitCode=1;
});
