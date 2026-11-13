import mongoose from 'mongoose';
import Redis from 'ioredis';
import {Queue} from 'bullmq';
import fs from 'fs/promises';
import path from 'path';
import {randomBytes,randomUUID} from 'crypto';
import {User,Organization,Job,Candidate,Assessment,InterviewQuestion} from '../server/src/models';
import {env} from '../server/src/config/env';

const base=process.env.HIRELENS_TEST_API||'http://127.0.0.1:5501/api/v1';
const runId=randomUUID();
const email=`worker-${runId}@example.test`;
const password=randomBytes(18).toString('base64url');
let orgId:string|undefined;
const candidateIds:string[]=[];
let resumeFiles:string[]=[];
let stage='database-connect';

function syntheticPdf(lines:string[]){
 const ops=['BT /F1 12 Tf 50 750 Td'];
 lines.forEach((line,index)=>{
  ops.push(`(${line.replace(/\\/g,'\\\\').replace(/\(/g,'\\(').replace(/\)/g,'\\)')}) Tj`);
  if(index<lines.length-1)ops.push('0 -18 Td');
 });
 ops.push('ET');
 const stream=ops.join('\n');
 const objects=[
  '<< /Type /Catalog /Pages 2 0 R >>',
  '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
  '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>',
  '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  `<< /Length ${Buffer.byteLength(stream)} >>\nstream\n${stream}\nendstream`
 ];
 let pdf='%PDF-1.4\n';
 const offsets=[0];
 objects.forEach((object,index)=>{offsets.push(Buffer.byteLength(pdf));pdf+=`${index+1} 0 obj\n${object}\nendobj\n`});
 const xref=Buffer.byteLength(pdf);
 pdf+=`xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
 for(const offset of offsets.slice(1))pdf+=`${String(offset).padStart(10,'0')} 00000 n \n`;
 pdf+=`trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
 return Buffer.from(pdf);
}

async function request(url:string,method='GET',body?:unknown,cookie?:string){
 const response=await fetch(base+url,{
  method,
  headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},
  body:body?JSON.stringify(body):undefined,
  signal:AbortSignal.timeout(15000)
 });
 const text=await response.text();
 let data: any=null;
 try{data=JSON.parse(text)}catch{}
 return {status:response.status,data,cookie:response.headers.getSetCookie?.().map(item=>item.split(';')[0]).join(';')||''};
}

async function main(){
 let dbConnected=false;
 try{
  await mongoose.connect('mongodb://127.0.0.1:27018/hirelens_dev?directConnection=true',{dbName:'hirelens_dev',serverSelectionTimeoutMS:5000});
  dbConnected=true;

  stage='register';
  const registered=await request('/auth/register','POST',{name:'Synthetic Worker Test',email,password,organizationName:`Synthetic Worker ${runId.slice(0,8)}`});
  if(registered.status!==201||!registered.cookie)throw new Error(`registration returned ${registered.status}`);
  const cookie=registered.cookie;
  const user=await User.findOne({email}).select('organizationId');
  orgId=String(user?.organizationId);
  if(!orgId)throw new Error('synthetic tenant missing');

  stage='create-job';
  const createdJob=await request('/jobs','POST',{title:'Synthetic Python Engineer',description:'Build Python APIs. Assess only documented skills and experience.',requiredSkills:['Python'],preferredSkills:['FastAPI']},cookie);
  if(createdJob.status!==201)throw new Error(`job creation returned ${createdJob.status}`);
  const jobId=createdJob.data._id as string;

  stage='upload-pdfs';
  const form=new FormData();
  const resumeA=syntheticPdf(['Sam Test','sam@example.test','Experience','Software Engineer at Example Labs','2022 - Present','- Built Python APIs','Projects','- Candidate intake service']);
  const resumeB=syntheticPdf(['Taylor Sample','taylor@example.test','Experience','Backend Developer at Sample Works','2021 - Present','- Built Python services','Skills','- Python - FastAPI']);
  form.append('resumes',new Blob([resumeA],{type:'application/pdf'}),'synthetic-worker-a.pdf');
  form.append('resumes',new Blob([resumeB],{type:'application/pdf'}),'synthetic-worker-b.pdf');
  const uploaded=await fetch(`${base}/candidates/upload`,{method:'POST',headers:{cookie},body:form,signal:AbortSignal.timeout(15000)});
  const uploadText=await uploaded.text();
  let uploadData:any=null;
  try{uploadData=JSON.parse(uploadText)}catch{}
  if(uploaded.status!==202||uploadData?.items?.length!==2)throw new Error(`multi-resume upload returned HTTP ${uploaded.status}`);
  candidateIds.push(...uploadData.items.map((item:any)=>item.id));

  stage='wait-for-worker';
  const deadline=Date.now()+90000;
  let profiles:any[]=[];
  while(Date.now()<deadline){
   profiles=await Promise.all(candidateIds.map(async id=>{
    const state=await request(`/candidates/${id}`,'GET',undefined,cookie);
    if(state.status!==200)throw new Error(`candidate lookup returned ${state.status}`);
    return state.data;
   }));
   if(profiles.some(profile=>profile.candidate.processingStatus==='failed'))throw new Error('resume worker reported failed');
   if(profiles.every(profile=>profile.candidate.processingStatus==='completed'&&profile.assessments.length>0))break;
   await new Promise(resolve=>setTimeout(resolve,500));
  }
  if(profiles.length!==2||profiles.some(profile=>profile.candidate.processingStatus!=='completed'||!profile.assessments.length))throw new Error('resume worker or assessment did not complete before timeout');
  if(profiles.some(profile=>!profile.candidate.parsedProfile?.skills?.includes('python')))throw new Error('parsed profile lacks synthetic Python evidence');

  stage='verify-candidate-list';
  const list=await request('/candidates','GET',undefined,cookie);
  if(list.status!==200||!candidateIds.every(id=>list.data.items.some((item:any)=>item._id===id)))throw new Error('completed candidates missing from recruiter list');

  stage='verify-job-assessments';
  const job=await request(`/jobs/${jobId}`,'GET',undefined,cookie);
  if(job.status!==200||candidateIds.some(id=>!job.data.assessments.some((assessment:any)=>String(assessment.candidateId?._id||assessment.candidateId)===id)))throw new Error('job assessment list is incomplete');

  stage='verify-comparison';
  const comparison=await request(`/compare?ids=${candidateIds.join(',')}`,'GET',undefined,cookie);
  if(comparison.status!==200||comparison.data.candidates?.length!==2)throw new Error('comparison endpoint did not return both synthetic candidates');

  stage='verify-dashboard';
  const dashboard=await request('/dashboard','GET',undefined,cookie);
  if(dashboard.status!==200||dashboard.data.stats?.candidates<2||dashboard.data.stats?.assessments<2||dashboard.data.stats?.jobs<1)throw new Error('dashboard did not reflect synthetic records');

  resumeFiles=await Candidate.find({_id:{$in:candidateIds}}).distinct('resumeFile');
  console.log('Local workflow passed: recruiter registration, job creation, multi-PDF upload, BullMQ processing, FastAPI parsing, persisted assessments, completed profiles, candidate list, job results, comparison, and dashboard.');
 }finally{
  const redis=new Redis(env.REDIS_URL,{maxRetriesPerRequest:null});
  redis.on('error',()=>{});
  const queue=new Queue('resume-processing',{connection:redis,prefix:env.BULLMQ_PREFIX});
  try{
   for(const id of candidateIds){
    const task=await queue.getJob(`resume-${id}`);
    if(task&&['completed','failed'].includes(await task.getState()))await task.remove();
   }
  }catch{}finally{await queue.close().catch(()=>{});redis.disconnect()}
  if(dbConnected&&!orgId){const user=await User.findOne({email}).select('organizationId').catch(()=>null);if(user)orgId=String(user.organizationId)}
  if(dbConnected&&orgId){
   const storedFiles=await Candidate.find({organizationId:orgId}).distinct('resumeFile').catch(()=>[] as string[]);
   resumeFiles=[...new Set([...resumeFiles,...storedFiles])];
   await Promise.all([Job.deleteMany({organizationId:orgId}),Candidate.deleteMany({organizationId:orgId}),Assessment.deleteMany({organizationId:orgId}),InterviewQuestion.deleteMany({organizationId:orgId})]);
   await Organization.deleteMany({_id:orgId});
   await User.deleteMany({email});
  }
  for(const file of resumeFiles)await fs.unlink(path.join(process.cwd(),'server/uploads',file)).catch(()=>{});
  if(dbConnected)await mongoose.disconnect().catch(()=>{});
 }
}

main().catch(error=>{
 const rawName=(error as any)?.name;
 const name=typeof rawName==='string'&&/^[A-Za-z][A-Za-z0-9_]{1,60}$/.test(rawName)?rawName:'Error';
 const rawMessage=(error as any)?.message;
 const detail=typeof rawMessage==='string'&&/^[A-Za-z0-9 _:-]{1,120}$/.test(rawMessage)?` (${rawMessage})`:'';
 console.error(`Resume worker integration failed during ${stage}: ${name}${detail}. Synthetic records and uploaded files were cleaned up when possible.`);
 process.exitCode=1;
});
