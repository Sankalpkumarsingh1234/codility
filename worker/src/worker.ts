import { prisma } from './db';
import { executeJob } from './runner';
import * as os from 'os';

const WORKER_NAME = `worker-${os.hostname()}-${process.pid}`;
let workerId = '';
let isShuttingDown = false;
const activeJobs = new Set<string>();
const CONCURRENCY_LIMIT = 5; // Maximum jobs this worker will run concurrently

async function register() {
  console.log(`Registering worker: ${WORKER_NAME}`);
  const worker = await prisma.worker.create({
    data: {
      name: WORKER_NAME,
      status: 'ACTIVE',
      lastHeartbeat: new Date(),
    },
  });
  workerId = worker.id;
  console.log(`Worker registered with ID: ${workerId}`);
}

async function heartbeat() {
  if (isShuttingDown || !workerId) return;

  try {
    await prisma.worker.update({
      where: { id: workerId },
      data: {
        lastHeartbeat: new Date(),
        status: 'ACTIVE',
      },
    });
  } catch (error) {
    console.error('Failed to send heartbeat:', error);
  }
}

async function pollAndClaim() {
  if (isShuttingDown) return;
  if (activeJobs.size >= CONCURRENCY_LIMIT) return;

  const capacity = CONCURRENCY_LIMIT - activeJobs.size;

  try {
    // Perform claiming inside a transaction to ensure atomicity
    const claimedJobs = await prisma.$transaction(async (tx) => {
      // 1. Get all active queues and their current running/claimed job count
      const queues = await tx.queue.findMany({
        where: { isPaused: false },
        include: {
          jobs: {
            where: { status: { in: ['CLAIMED', 'RUNNING'] } },
            select: { id: true },
          },
        },
      });

      // Filter queues that haven't hit their concurrency limit
      const eligibleQueues = queues.filter((q) => q.jobs.length < q.concurrencyLimit);
      if (eligibleQueues.length === 0) return [];

      const eligibleQueueIds = eligibleQueues.map((q) => q.id);

      // 2. Fetch the top candidates: jobs that are QUEUED and nextRunAt <= now
      // Order by: queue priority (highest first), job priority (highest first), nextRunAt (earliest first)
      const candidates = await tx.job.findMany({
        where: {
          status: 'QUEUED',
          queueId: { in: eligibleQueueIds },
          nextRunAt: { lte: new Date() },
        },
        orderBy: [
          { queue: { priority: 'desc' } },
          { priority: 'desc' },
          { nextRunAt: 'asc' },
        ],
        take: capacity * 2, // Take a bit extra to filter limits in memory
        include: { queue: true },
      });

      if (candidates.length === 0) return [];

      // 3. Select which candidates to claim, respecting each queue's remaining capacity
      const jobsToClaim: typeof candidates = [];
      const queueUsageMap = new Map<string, number>();

      // Populate queue usage map from current active counts
      eligibleQueues.forEach((q) => {
        queueUsageMap.set(q.id, q.jobs.length);
      });

      for (const job of candidates) {
        if (jobsToClaim.length >= capacity) break;

        const currentActive = queueUsageMap.get(job.queueId) || 0;
        if (currentActive < job.queue.concurrencyLimit) {
          jobsToClaim.push(job);
          queueUsageMap.set(job.queueId, currentActive + 1);
        }
      }

      if (jobsToClaim.length === 0) return [];

      // 4. Atomically claim the selected jobs
      const jobIds = jobsToClaim.map((j) => j.id);
      await tx.job.updateMany({
        where: { id: { in: jobIds } },
        data: { status: 'CLAIMED' },
      });

      // Log the claim in JobLog
      for (const job of jobsToClaim) {
        await tx.jobLog.create({
          data: {
            jobId: job.id,
            level: 'INFO',
            message: `Job claimed by worker: ${WORKER_NAME}`,
          },
        });
      }

      return jobsToClaim;
    });

    // 5. Execute claimed jobs asynchronously
    for (const job of claimedJobs) {
      activeJobs.add(job.id);
      executeJob(job.id, workerId)
        .catch((err) => console.error(`Error executing job ${job.id}:`, err))
        .finally(() => {
          activeJobs.delete(job.id);
        });
    }
  } catch (error) {
    console.error('Error during polling and claiming:', error);
  }
}

async function shutdown() {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log('Shutting down worker gracefully...');

  // Set worker status to SHUTTING_DOWN
  if (workerId) {
    try {
      await prisma.worker.update({
        where: { id: workerId },
        data: { status: 'INACTIVE' }, // Set status to INACTIVE so scheduler doesn't think we are alive
      });
    } catch (err) {
      console.error('Error updating worker status on shutdown:', err);
    }
  }

  // Stop polling and wait for active jobs to finish
  const checkInterval = setInterval(() => {
    if (activeJobs.size === 0) {
      clearInterval(checkInterval);
      console.log('All active jobs finished. Exiting worker.');
      process.exit(0);
    } else {
      console.log(`Waiting for ${activeJobs.size} running jobs to complete...`);
    }
  }, 1000);

  // Hard timeout of 10s to force exit if jobs hang
  setTimeout(() => {
    console.log('Shutdown timeout reached. Forcing exit.');
    process.exit(1);
  }, 10000);
}

async function main() {
  await register();

  // Polling loop (every 1 second)
  const pollInterval = setInterval(pollAndClaim, 1000);

  // Heartbeat loop (every 10 seconds)
  const heartbeatInterval = setInterval(heartbeat, 10000);

  // Handle termination signals
  process.on('SIGINT', () => {
    clearInterval(pollInterval);
    clearInterval(heartbeatInterval);
    shutdown();
  });

  process.on('SIGTERM', () => {
    clearInterval(pollInterval);
    clearInterval(heartbeatInterval);
    shutdown();
  });
}

main().catch((err) => {
  console.error('Failed to start worker:', err);
  process.exit(1);
});
