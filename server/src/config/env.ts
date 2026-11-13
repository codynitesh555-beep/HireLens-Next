import dotenv from 'dotenv';
import path from 'path';
import { z } from 'zod';
// Workspace scripts run with the server package as cwd; always load the root secret file.
dotenv.config({path:path.resolve(__dirname,'../../../.env')});
const schema=z.object({MONGODB_URI:z.string().optional(),GEMINI_API_KEY:z.string().optional(),GEMINI_MODEL:z.string().default('gemini-2.5-flash'),JWT_ACCESS_SECRET:z.string().min(32).default('local-development-access-secret-change-me'),JWT_REFRESH_SECRET:z.string().min(32).default('local-development-refresh-secret-change-me'),REDIS_URL:z.string().default('redis://localhost:6379'),BULLMQ_PREFIX:z.string().regex(/^[a-zA-Z0-9_-]{1,40}$/).default('hirelens-next'),AI_SERVICE_URL:z.string().default('http://localhost:8000'),CLIENT_URL:z.string().default('http://localhost:5173'),SERVER_PORT:z.coerce.number().default(5000)});
export const env=schema.parse(process.env);
