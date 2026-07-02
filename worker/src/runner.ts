import { prisma } from './db';
import parser from 'cron-parser';

// Simulates executing the actual business logic of a job
async function runTask(payloadStr: string, jobId: string) {
  let payload: any = {};
  try {
    payload = JSON.parse(payloadStr);
  } catch (e) {
    payload = { type: 'UNKNOWN' };
  }

  const type = payload.type || 'DEFAULT';

  // Add initial start log
  await prisma.jobLog.create({
    data: {
      jobId,
      level: 'INFO',
      message: `Executing task of type: ${type}`,
    },
  });

  // Simulate work (random delay between 500ms and 2500ms)
  const duration = Math.floor(Math.random() * 2000) + 500;
  await new Promise((resolve) => setTimeout(resolve, duration));

  // Determine success/failure based on task type or payload
  if (type === 'SYNC_CRM') {
    // 50% chance of failing to demonstrate retries and DLQ
    if (Math.random() > 0.5) {
      throw new Error('CRM Sync Timeout: Remote host unreachable');
    }
  } else if (type === 'REPORT_GEN') {
    // 15% chance of failing
    if (Math.random() > 0.85) {
      throw new Error('Database connection reset during query execution');
    }
  } else if (type === 'EMAIL') {
    // 10% chance of failing
    if (Math.random() > 0.9) {
      throw new Error('SMTP Error: 554 Transaction failed');
    }
  }

  // Record details in job logs
  await prisma.jobLog.create({
    data: {
      jobId,
      level: 'INFO',
      message: `Successfully completed task ${type}. Processed in ${duration}ms.`,
    },
  });

  return { success: true, message: `Task ${type} finished successfully`, durationMs: duration };
}

export async function executeJob(jobId: string, workerId: string) {
  // Create job execution record
  const execution = await prisma.jobExecution.create({
    data: {
      jobId,
      workerId,
      status: 'RUNNING',
      startedAt: new Date(),
    },
  });

  // Mark job as RUNNING in db
  const job = await prisma.job.update({
    where: { id: jobId },
    data: { status: 'RUNNING' },
  });

  const startTime = Date.now();

  try {
    const result = await runTask(job.payload, jobId);
    const endTime = Date.now();
    const durationMs = endTime - startTime;

    // Determine next run if recurring/cron
    if (job.cronSchema) {
      const interval = parser.parseExpression(job.cronSchema);
      const nextRunAt = interval.next().toDate();

      await prisma.$transaction([
        prisma.job.update({
          where: { id: jobId },
          data: {
            status: 'SCHEDULED',
            nextRunAt,
            retryCount: 0, // Reset retries on successful execution
          },
        }),
        prisma.jobExecution.update({
          where: { id: execution.id },
          data: {
            status: 'SUCCESS',
            durationMs,
            finishedAt: new Date(),
          },
        }),
        prisma.jobLog.create({
          data: {
            jobId,
            level: 'INFO',
            message: `Cron job completed. Scheduled next run for ${nextRunAt.toISOString()}`,
          },
        }),
      ]);
    } else {
      // One-off Job Completed
      await prisma.$transaction([
        prisma.job.update({
          where: { id: jobId },
          data: {
            status: 'COMPLETED',
          },
        }),
        prisma.jobExecution.update({
          where: { id: execution.id },
          data: {
            status: 'SUCCESS',
            durationMs,
            finishedAt: new Date(),
          },
        }),
      ]);
    }
  } catch (error: any) {
    const endTime = Date.now();
    const durationMs = endTime - startTime;
    const errorMessage = error.message || 'Unknown execution error';

    await prisma.$transaction(async (tx) => {
      // Update execution details
      await tx.jobExecution.update({
        where: { id: execution.id },
        data: {
          status: 'FAILED',
          error: errorMessage,
          durationMs,
          finishedAt: new Date(),
        },
      });

      const nextRetryCount = job.retryCount + 1;

      if (nextRetryCount <= job.maxRetries) {
        // Calculate retry delay backoff
        let delayMs = job.retryDelayMs;
        if (job.retryStrategy === 'LINEAR') {
          delayMs = job.retryDelayMs * nextRetryCount;
        } else if (job.retryStrategy === 'EXPONENTIAL') {
          delayMs = job.retryDelayMs * Math.pow(2, nextRetryCount - 1);
        }

        const nextRunAt = new Date(Date.now() + delayMs);

        await tx.job.update({
          where: { id: jobId },
          data: {
            status: 'QUEUED',
            retryCount: nextRetryCount,
            nextRunAt,
          },
        });

        await tx.jobLog.create({
          data: {
            jobId,
            level: 'WARN',
            message: `Execution failed: ${errorMessage}. Rescheduling job (Attempt ${nextRetryCount}/${job.maxRetries}) in ${delayMs}ms.`,
          },
        });
      } else {
        // Permanent failure -> Move to DLQ
        await tx.job.update({
          where: { id: jobId },
          data: {
            status: 'FAILED',
          },
        });

        await tx.deadLetter.create({
          data: {
            jobId,
            finalError: errorMessage,
          },
        });

        await tx.jobLog.create({
          data: {
            jobId,
            level: 'ERROR',
            message: `Execution failed: ${errorMessage}. Max retries exceeded. Job moved to Dead Letter Queue (DLQ).`,
          },
        });
      }
    });
  }
}
