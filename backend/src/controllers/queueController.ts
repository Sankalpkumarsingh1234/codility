import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth';
import { prisma } from '../db';

export async function listQueues(req: AuthenticatedRequest, res: Response) {
  const { projectId } = req.query;
  if (!projectId) {
    return res.status(400).json({ error: 'projectId is required' });
  }

  try {
    const queues = await prisma.queue.findMany({
      where: { projectId: String(projectId) },
      orderBy: { name: 'asc' },
    });
    return res.json(queues);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to list queues' });
  }
}

export async function createQueue(req: AuthenticatedRequest, res: Response) {
  const { name, projectId, priority, concurrencyLimit, retryMaxAttempts, retryStrategy, retryDelayMs } = req.body;

  if (!name || !projectId) {
    return res.status(400).json({ error: 'Queue name and projectId are required' });
  }

  try {
    const queue = await prisma.queue.create({
      data: {
        name,
        projectId,
        priority: priority ? Number(priority) : 1,
        concurrencyLimit: concurrencyLimit ? Number(concurrencyLimit) : 5,
        retryMaxAttempts: retryMaxAttempts ? Number(retryMaxAttempts) : 3,
        retryStrategy: retryStrategy || 'EXPONENTIAL',
        retryDelayMs: retryDelayMs ? Number(retryDelayMs) : 1000,
      },
    });

    return res.status(201).json(queue);
  } catch (error: any) {
    if (error.code === 'P2002') {
      return res.status(400).json({ error: 'Queue name must be unique within a project' });
    }
    return res.status(500).json({ error: 'Failed to create queue' });
  }
}

export async function updateQueue(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;
  const { priority, concurrencyLimit, retryMaxAttempts, retryStrategy, retryDelayMs, isPaused } = req.body;

  try {
    const queue = await prisma.queue.update({
      where: { id },
      data: {
        priority: priority !== undefined ? Number(priority) : undefined,
        concurrencyLimit: concurrencyLimit !== undefined ? Number(concurrencyLimit) : undefined,
        retryMaxAttempts: retryMaxAttempts !== undefined ? Number(retryMaxAttempts) : undefined,
        retryStrategy: retryStrategy || undefined,
        retryDelayMs: retryDelayMs !== undefined ? Number(retryDelayMs) : undefined,
        isPaused: isPaused !== undefined ? Boolean(isPaused) : undefined,
      },
    });

    return res.json(queue);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to update queue' });
  }
}

export async function deleteQueue(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;

  try {
    // Delete queue. SQLite with Prisma CASCADE will take care of related jobs
    await prisma.queue.delete({ where: { id } });
    return res.json({ message: 'Queue deleted successfully' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to delete queue' });
  }
}

export async function getQueueStats(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;

  try {
    const queue = await prisma.queue.findUnique({
      where: { id },
      include: {
        jobs: {
          select: {
            status: true,
          },
        },
      },
    });

    if (!queue) {
      return res.status(404).json({ error: 'Queue not found' });
    }

    const counts = {
      QUEUED: 0,
      SCHEDULED: 0,
      CLAIMED: 0,
      RUNNING: 0,
      COMPLETED: 0,
      FAILED: 0,
    };

    queue.jobs.forEach((job) => {
      if (job.status in counts) {
        counts[job.status as keyof typeof counts]++;
      }
    });

    // Concurrency utilization: how many claimed or running jobs in this queue right now?
    const activeJobsCount = counts.CLAIMED + counts.RUNNING;
    const utilizationPct = queue.concurrencyLimit > 0
      ? (activeJobsCount / queue.concurrencyLimit) * 100
      : 0;

    return res.json({
      queueId: queue.id,
      name: queue.name,
      concurrencyLimit: queue.concurrencyLimit,
      isPaused: queue.isPaused,
      stats: {
        total: queue.jobs.length,
        ...counts,
        active: activeJobsCount,
        utilizationPct: parseFloat(utilizationPct.toFixed(1)),
      },
    });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to get queue statistics' });
  }
}
