import { Response } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth';
import { prisma } from '../db';
import parser from 'cron-parser';

export async function createJob(req: AuthenticatedRequest, res: Response) {
  const { projectId, queueId, payload, priority, maxRetries, retryStrategy, retryDelayMs, delayMs, scheduleAt, cronSchema } = req.body;

  if (!projectId || !queueId || !payload) {
    return res.status(400).json({ error: 'projectId, queueId, and payload are required' });
  }

  try {
    // Validate project & queue exist
    const queue = await prisma.queue.findFirst({
      where: { id: queueId, projectId },
    });

    if (!queue) {
      return res.status(404).json({ error: 'Queue not found in this project' });
    }

    let nextRunAt = new Date();
    let status = 'QUEUED';

    // 1. Cron/Recurring Jobs
    if (cronSchema) {
      try {
        const interval = parser.parseExpression(cronSchema);
        nextRunAt = interval.next().toDate();
        status = 'SCHEDULED';
      } catch (err) {
        return res.status(400).json({ error: 'Invalid cron schema' });
      }
    }
    // 2. Scheduled Jobs
    else if (scheduleAt) {
      nextRunAt = new Date(scheduleAt);
      if (isNaN(nextRunAt.getTime())) {
        return res.status(400).json({ error: 'Invalid schedule date' });
      }
      status = 'SCHEDULED';
    }
    // 3. Delayed Jobs
    else if (delayMs) {
      nextRunAt = new Date(Date.now() + Number(delayMs));
    }

    // Create Job
    const job = await prisma.job.create({
      data: {
        projectId,
        queueId,
        status,
        payload: typeof payload === 'string' ? payload : JSON.stringify(payload),
        priority: priority !== undefined ? Number(priority) : queue.priority,
        maxRetries: maxRetries !== undefined ? Number(maxRetries) : queue.retryMaxAttempts,
        retryStrategy: retryStrategy || queue.retryStrategy,
        retryDelayMs: retryDelayMs !== undefined ? Number(retryDelayMs) : queue.retryDelayMs,
        cronSchema: cronSchema || null,
        nextRunAt,
      },
    });

    // Write initial log
    await prisma.jobLog.create({
      data: {
        jobId: job.id,
        level: 'INFO',
        message: `Job initialized in queue: ${queue.name}. Status: ${status}. Next execution: ${nextRunAt.toISOString()}`,
      },
    });

    return res.status(201).json(job);
  } catch (error) {
    console.error('Create job error:', error);
    return res.status(500).json({ error: 'Failed to create job' });
  }
}

export async function listJobs(req: AuthenticatedRequest, res: Response) {
  const { projectId, queueId, status, search, page = 1, limit = 20 } = req.query;

  if (!projectId) {
    return res.status(400).json({ error: 'projectId is required' });
  }

  const pg = Number(page);
  const lim = Number(limit);
  const skip = (pg - 1) * lim;

  try {
    const where: any = { projectId: String(projectId) };

    if (queueId) where.queueId = String(queueId);
    if (status) where.status = String(status);
    if (search) {
      where.payload = { contains: String(search) };
    }

    const [jobs, total] = await prisma.$transaction([
      prisma.job.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip,
        take: lim,
        include: {
          queue: { select: { name: true } },
          dlqEntries: { select: { id: true, finalError: true } },
        },
      }),
      prisma.job.count({ where }),
    ]);

    return res.json({
      jobs,
      total,
      page: pg,
      totalPages: Math.ceil(total / lim),
    });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to list jobs' });
  }
}

export async function getJobDetails(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;

  try {
    const job = await prisma.job.findUnique({
      where: { id },
      include: {
        queue: { select: { name: true } },
        executions: {
          orderBy: { startedAt: 'desc' },
        },
        logs: {
          orderBy: { timestamp: 'asc' },
        },
        dlqEntries: true,
      },
    });

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    return res.json(job);
  } catch (error) {
    return res.status(500).json({ error: 'Failed to retrieve job details' });
  }
}

export async function retryJob(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;

  try {
    const job = await prisma.job.findUnique({
      where: { id },
      include: { dlqEntries: true },
    });

    if (!job) {
      return res.status(404).json({ error: 'Job not found' });
    }

    if (job.status !== 'FAILED') {
      return res.status(400).json({ error: 'Only failed jobs can be manually retried' });
    }

    const updatedJob = await prisma.$transaction(async (tx) => {
      // Remove from DLQ if exists
      if (job.dlqEntries.length > 0) {
        await tx.deadLetter.delete({ where: { jobId: id } });
      }

      const updated = await tx.job.update({
        where: { id },
        data: {
          status: 'QUEUED',
          retryCount: 0,
          nextRunAt: new Date(),
        },
      });

      await tx.jobLog.create({
        data: {
          jobId: id,
          level: 'INFO',
          message: 'Job manually retried. Status reset to QUEUED.',
        },
      });

      return updated;
    });

    return res.json(updatedJob);
  } catch (error) {
    console.error('Retry job error:', error);
    return res.status(500).json({ error: 'Failed to retry job' });
  }
}

export async function deleteJob(req: AuthenticatedRequest, res: Response) {
  const { id } = req.params;

  try {
    await prisma.job.delete({ where: { id } });
    return res.json({ message: 'Job deleted successfully' });
  } catch (error) {
    return res.status(500).json({ error: 'Failed to delete job' });
  }
}

export async function getDashboardStats(req: AuthenticatedRequest, res: Response) {
  const { projectId } = req.query;

  if (!projectId) {
    return res.status(400).json({ error: 'projectId is required' });
  }

  try {
    const counts = await prisma.job.groupBy({
      by: ['status'],
      where: { projectId: String(projectId) },
      _count: { id: true },
    });

    const statusCounts = {
      QUEUED: 0,
      SCHEDULED: 0,
      CLAIMED: 0,
      RUNNING: 0,
      COMPLETED: 0,
      FAILED: 0,
    };

    counts.forEach((c) => {
      if (c.status in statusCounts) {
        statusCounts[c.status as keyof typeof statusCounts] = c._count.id;
      }
    });

    const activeWorkers = await prisma.worker.count({
      where: {
        status: 'ACTIVE',
        lastHeartbeat: {
          gte: new Date(Date.now() - 30 * 1000), // Active heartbeats in last 30s
        },
      },
    });

    // Throughput: jobs completed in the last 24 hours
    const completed24h = await prisma.jobExecution.count({
      where: {
        status: 'SUCCESS',
        finishedAt: {
          gte: new Date(Date.now() - 24 * 60 * 60 * 1000),
        },
        job: { projectId: String(projectId) },
      },
    });

    // Recent throughput items (last 10 executions)
    const recentExecutions = await prisma.jobExecution.findMany({
      where: {
        job: { projectId: String(projectId) },
      },
      take: 10,
      orderBy: { startedAt: 'desc' },
      include: {
        job: {
          select: {
            payload: true,
            queue: { select: { name: true } },
          },
        },
      },
    });

    return res.json({
      statusCounts,
      activeWorkers,
      throughput24h: completed24h,
      recentExecutions: recentExecutions.map((e) => ({
        id: e.id,
        jobId: e.jobId,
        queue: e.job.queue.name,
        payload: e.job.payload,
        status: e.status,
        durationMs: e.durationMs,
        startedAt: e.startedAt,
        finishedAt: e.finishedAt,
        error: e.error,
      })),
    });
  } catch (error) {
    console.error('Stats error:', error);
    return res.status(500).json({ error: 'Failed to retrieve stats' });
  }
}
