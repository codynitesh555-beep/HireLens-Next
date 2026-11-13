import {Queue} from 'bullmq';import IORedis from 'ioredis';import {env} from '../config/env';
export const connection=new IORedis(env.REDIS_URL,{maxRetriesPerRequest:null,lazyConnect:true});
export const resumeQueue=new Queue('resume-processing',{connection,prefix:env.BULLMQ_PREFIX});
export async function enqueueResume(candidateId:string){await resumeQueue.waitUntilReady();await resumeQueue.add('parse',{candidateId},{jobId:`resume-${candidateId}`,attempts:3,backoff:{type:'exponential',delay:2000},removeOnComplete:100,removeOnFail:500})}
