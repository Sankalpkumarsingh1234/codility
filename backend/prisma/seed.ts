import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';
import parser from 'cron-parser';

const prisma = new PrismaClient();

async function main() {
  // Clean database
  await prisma.deadLetter.deleteMany({});
  await prisma.jobLog.deleteMany({});
  await prisma.jobExecution.deleteMany({});
  await prisma.job.deleteMany({});
  await prisma.queue.deleteMany({});
  await prisma.projectUser.deleteMany({});
  await prisma.project.deleteMany({});
  await prisma.organization.deleteMany({});
  await prisma.worker.deleteMany({});
  await prisma.user.deleteMany({});

  console.log('Cleared database.');

  // Create admin user
  const passwordHash = await bcrypt.hash('password123', 10);
  const admin = await prisma.user.create({
    data: {
      email: 'admin@scheduler.com',
      passwordHash,
      name: 'Admin User',
      role: 'ADMIN',
    },
  });

  // Create Organization
  const org = await prisma.organization.create({
    data: {
      name: 'Acme Corp',
    },
  });

  // Create Project
  const project = await prisma.project.create({
    data: {
      name: 'Data Processing',
      description: 'Core pipelines for ETL and indexing jobs',
      organizationId: org.id,
    },
  });

  // Link User and Project
  await prisma.projectUser.create({
    data: {
      userId: admin.id,
      projectId: project.id,
      role: 'ADMIN',
    },
  });

  // Create Queues
  const defaultQueue = await prisma.queue.create({
    data: {
      name: 'default',
      projectId: project.id,
      priority: 1,
      concurrencyLimit: 3,
      retryMaxAttempts: 3,
      retryStrategy: 'EXPONENTIAL',
      retryDelayMs: 2000,
    },
  });

  const highPriorityQueue = await prisma.queue.create({
    data: {
      name: 'high-priority',
      projectId: project.id,
      priority: 10,
      concurrencyLimit: 5,
      retryMaxAttempts: 5,
      retryStrategy: 'LINEAR',
      retryDelayMs: 1000,
    },
  });

  console.log('Created queues.');

  // Create sample jobs
  // 1. Immediate job
  await prisma.job.create({
    data: {
      projectId: project.id,
      queueId: defaultQueue.id,
      status: 'QUEUED',
      payload: JSON.stringify({ type: 'EMAIL', to: 'user@example.com', body: 'Welcome to our service!' }),
      priority: 2,
      maxRetries: 3,
      retryStrategy: 'EXPONENTIAL',
      retryDelayMs: 2000,
      nextRunAt: new Date(),
    },
  });

  // 2. Delayed job
  const nextHour = new Date();
  nextHour.setHours(nextHour.getHours() + 1);
  await prisma.job.create({
    data: {
      projectId: project.id,
      queueId: defaultQueue.id,
      status: 'QUEUED',
      payload: JSON.stringify({ type: 'CLEANUP', olderThanDays: 30 }),
      priority: 1,
      maxRetries: 3,
      retryStrategy: 'EXPONENTIAL',
      retryDelayMs: 5000,
      nextRunAt: nextHour,
    },
  });

  // 3. Cron Job
  const cronExpression = '*/5 * * * *'; // Every 5 minutes
  const interval = parser.parseExpression(cronExpression);
  await prisma.job.create({
    data: {
      projectId: project.id,
      queueId: highPriorityQueue.id,
      status: 'SCHEDULED',
      payload: JSON.stringify({ type: 'REPORT_GEN', reportId: 'weekly-sales' }),
      priority: 5,
      maxRetries: 2,
      retryStrategy: 'FIXED',
      retryDelayMs: 1000,
      cronSchema: cronExpression,
      nextRunAt: interval.next().toDate(),
    },
  });

  // 4. Failed job which is in DLQ
  const failedJob = await prisma.job.create({
    data: {
      projectId: project.id,
      queueId: defaultQueue.id,
      status: 'FAILED',
      payload: JSON.stringify({ type: 'SYNC_CRM', userId: 'usr_992' }),
      priority: 1,
      retryCount: 3,
      maxRetries: 3,
      retryStrategy: 'EXPONENTIAL',
      retryDelayMs: 1000,
      nextRunAt: new Date(),
    },
  });

  await prisma.deadLetter.create({
    data: {
      jobId: failedJob.id,
      finalError: 'CRM endpoint returned 503 Service Unavailable after 3 attempts',
    },
  });

  console.log('Seeded database successfully.');
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
