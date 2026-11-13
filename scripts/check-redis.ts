import 'dotenv/config';
import Redis from 'ioredis';
import {Queue} from 'bullmq';
async function main(){const redis=new Redis(process.env.REDIS_URL||'redis://localhost:6379',{connectTimeout:5000,maxRetriesPerRequest:null});redis.on('error',()=>{});let queue:Queue|undefined;try{const result=await redis.ping();if(result!=='PONG')throw new Error('Unexpected Redis response');queue=new Queue('hirelens-integration-check',{connection:redis});const job=await queue.add('health-check',{synthetic:true},{removeOnComplete:true,removeOnFail:true});await job.remove();console.log('Redis PING and BullMQ enqueue/remove succeeded.')}catch(error){console.error(`Redis/BullMQ check failed: ${(error as Error).name}.`);process.exitCode=1}finally{await queue?.close().catch(()=>{});redis.disconnect()}}
main();
