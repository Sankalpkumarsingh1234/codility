import { PrismaClient } from '@prisma/client';
import * as path from 'path';

// Resolve the absolute path to the database file in the backend
const dbPath = path.resolve(__dirname, '../../backend/prisma/dev.db');
process.env.DATABASE_URL = `file:${dbPath}`;

export const prisma = new PrismaClient();
export { dbPath };
