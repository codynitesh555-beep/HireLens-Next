import mongoose from 'mongoose';
import {randomBytes,randomUUID} from 'crypto';
import {User,Organization,Job,Candidate,Assessment,InterviewQuestion} from '../server/src/models';
const base=process.env.HIRELENS_TEST_API||'http://127.0.0.1:5501/api/v1';
const runId=randomUUID();const emails=[`smoke-a-${runId}@example.test`,`smoke-b-${runId}@example.test`];const password=randomBytes(18).toString('base64url');const orgIds:string[]=[];
async function request(path:string,method='GET',body?:unknown,cookie?:string){const r=await fetch(`${base}${path}`,{method,headers:{...(body?{'content-type':'application/json'}:{}),...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(10000)});return {status:r.status,data:await r.json(),cookie:r.headers.getSetCookie?.().map(x=>x.split(';')[0]).join(';')||''}}
async function main(){
 try{
  const first=await request('/auth/register','POST',{name:'Synthetic Reviewer A',email:emails[0],password,organizationName:`Synthetic Org A ${runId.slice(0,8)}`});if(first.status!==201||!first.cookie)throw new Error(`synthetic registration A returned ${first.status}`);
  const me=await request('/auth/me','GET',undefined,first.cookie);if(me.status!==200||me.data.email!==emails[0])throw new Error('authenticated current-user check failed');
  const login=await request('/auth/login','POST',{email:emails[0],password});if(login.status!==200||!login.cookie)throw new Error(`synthetic login returned ${login.status}`);
  const loggedIn=await request('/auth/me','GET',undefined,login.cookie);if(loggedIn.status!==200||loggedIn.data.email!==emails[0])throw new Error('login session validation failed');
  const job=await request('/jobs','POST',{title:'Synthetic API Engineer',description:'Build internal APIs using Python and React for test purposes.',requiredSkills:['Python'],organizationId:'000000000000000000000000'},first.cookie);if(job.status!==201||job.data.organizationId==='000000000000000000000000')throw new Error('tenant-scoped job creation failed');
  const listed=await request('/jobs','GET',undefined,first.cookie);if(listed.status!==200||listed.data.total!==1)throw new Error('job list read-after-write failed');
  const second=await request('/auth/register','POST',{name:'Synthetic Reviewer B',email:emails[1],password,organizationName:`Synthetic Org B ${runId.slice(0,8)}`});if(second.status!==201||!second.cookie)throw new Error(`synthetic registration B returned ${second.status}`);
  const isolated=await request(`/jobs/${job.data._id}`,'GET',undefined,second.cookie);if(isolated.status!==404)throw new Error('cross-organization job access was not isolated');
  console.log('Local MongoDB/API integration passed: registration, login/session auth, job write/read, and tenant isolation.');
 }finally{
  await mongoose.connect('mongodb://127.0.0.1:27018/hirelens_dev?directConnection=true',{dbName:'hirelens_dev',serverSelectionTimeoutMS:5000});
  const users=await User.find({email:{$in:emails}}).select('_id organizationId');for(const user of users)orgIds.push(String(user.organizationId));
  if(orgIds.length){await Promise.all([Job.deleteMany({organizationId:{$in:orgIds}}),Candidate.deleteMany({organizationId:{$in:orgIds}}),Assessment.deleteMany({organizationId:{$in:orgIds}}),InterviewQuestion.deleteMany({organizationId:{$in:orgIds}})]);await Organization.deleteMany({_id:{$in:orgIds}})}
  await User.deleteMany({email:{$in:emails}});await mongoose.disconnect();
 }
}
main().catch(error=>{console.error(`Local MongoDB/API integration failed: ${error.name||'Error'}. Synthetic records were cleaned up when possible.`);process.exitCode=1});
