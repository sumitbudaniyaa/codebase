import 'dotenv/config';
import path from 'path';

export const PORT = process.env.PORT || 3001;
export const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/codebase-assistant';
export const JWT_SECRET = process.env.JWT_SECRET || 'fallback-secret-change-in-prod';
export const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || '7d';
export const AI_SERVICE_URL = process.env.AI_SERVICE_URL || 'http://localhost:8000';
export const UPLOAD_DIR = path.resolve(process.env.UPLOAD_DIR || './uploads');
export const MAX_FILE_SIZE = parseInt(process.env.MAX_FILE_SIZE || '524288000');
export const NODE_ENV = process.env.NODE_ENV || 'development';
export const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';
