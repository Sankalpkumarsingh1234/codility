import { Request, Response } from 'express';
import { prisma } from '../db';

export async function registerWorker(req: Request, res: Response) {
  const { name } = req.body;

  try {
    const worker = await prisma.worker.create({
      data: {
        name: name || `worker-${Math.random().toString(36).substr(2, 9)}`,
        status: 'ACTIVE',
        lastHeartbeat: new Date(),
      },
    });

    return res.status(201).json(worker);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to register worker' });
  }
}

export async function heartbeatWorker(req: Request, res: Response) {
  const { id } = req.params;

  try {
    const worker = await prisma.worker.update({
      where: { id },
      data: {
        lastHeartbeat: new Date(),
        status: 'ACTIVE',
      },
    });

    // Proactively clean stale workers and reschedule their claimed/running jobs
    // Stale = last heartbeat older than 30 seconds
    const staleLimit = new Date(Date.now() - 30 * 1000);
    const staleWorkers = await prisma.worker.findMany({
      where: {
        status: 'ACTIVE',
        lastHeartbeat: { lt: staleLimit },
      },
    });

    if (staleWorkers.length > 0) {
      const staleIds = staleWorkers.map((w) => w.id);
      await prisma.$transaction(async (tx) => {
        // Mark workers as INACTIVE
        await tx.worker.updateMany({
          where: { id: { in: staleIds } },
          data: { status: 'INACTIVE' },
        });

        // Re-queue claimed or running jobs assigned to these workers
        const interruptedJobs = await tx.job.findMany({
          where: {
            status: { in: ['CLAIMED', 'RUNNING'] },
            executions: {
              some: {
                workerId: { in: staleIds },
                finishedAt: null,
              },
            },
          },
        });

        for (const job of interruptedJobs) {
          // Check if retry count exceeded
          if (job.retryCount >= job.maxRetries) {
            await tx.job.update({
              where: { id: job.id },
              data: { status: 'FAILED' },
            });
            await tx.deadLetter.create({
              data: {
                jobId: job.id,
                finalError: 'Worker disconnected and maximum retries exceeded',
              },
            });
            await tx.jobLog.create({
              data: {
                jobId: job.id,
                level: 'ERROR',
                message: 'Worker disconnected. Maximum retry attempts exceeded. Job moved to DLQ.',
              },
            });
          } else {
            // Calculate retry delay backoff
            let delayMs = job.retryDelayMs;
            if (job.retryStrategy === 'LINEAR') {
              delayMs = job.retryDelayMs * (job.retryCount + 1);
            } else if (job.retryStrategy === 'EXPONENTIAL') {
              delayMs = job.retryDelayMs * Math.pow(2, job.retryCount);
            }

            await tx.job.update({
              where: { id: job.id },
              data: {
                status: 'QUEUED',
                retryCount: { increment: 1 },
                nextRunAt: new Date(Date.now() + delayMs),
              },
            });

            await tx.jobLog.create({
              data: {
                jobId: job.id,
                level: 'WARN',
                message: `Worker disconnected. Job rescheduled for retry. Attempt ${job.retryCount + 1}/${job.maxRetries}`,
              },
            });
          }
        }
      });
    }

    return res.json({ status: 'OK', workerStatus: worker.status });
  } catch (error) {
    console.error('Heartbeat error:', error);
    return res.status(500).json({ error: 'Failed to record worker heartbeat' });
  }
}

export async function listWorkers(req: Request, res: Response) {
  try {
    const workers = await prisma.worker.findMany({
      orderBy: { lastHeartbeat: 'desc' },
    });
    return res.json(workers);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to list workers' });
  }
}
