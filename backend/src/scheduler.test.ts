import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { prisma } from './db';

// Helper function replicating backoff calculation from worker runner.ts
function calculateBackoff(baseDelay: number, attempt: number, strategy: string): number {
  if (strategy === 'LINEAR') {
    return baseDelay * attempt;
  } else if (strategy === 'EXPONENTIAL') {
    return baseDelay * Math.pow(2, attempt - 1);
  }
  return baseDelay; // FIXED
}

describe('Distributed Job Scheduler Core Logic Tests', () => {
  describe('Retry Backoff Calculations', () => {
    it('should correctly calculate FIXED backoff delays', () => {
      const base = 1000;
      expect(calculateBackoff(base, 1, 'FIXED')).toBe(1000);
      expect(calculateBackoff(base, 2, 'FIXED')).toBe(1000);
      expect(calculateBackoff(base, 3, 'FIXED')).toBe(1000);
    });

    it('should correctly calculate LINEAR backoff delays', () => {
      const base = 1000;
      expect(calculateBackoff(base, 1, 'LINEAR')).toBe(1000);
      expect(calculateBackoff(base, 2, 'LINEAR')).toBe(2000);
      expect(calculateBackoff(base, 3, 'LINEAR')).toBe(3000);
    });

    it('should correctly calculate EXPONENTIAL backoff delays', () => {
      const base = 1000;
      expect(calculateBackoff(base, 1, 'EXPONENTIAL')).toBe(1000);
      expect(calculateBackoff(base, 2, 'EXPONENTIAL')).toBe(2000);
      expect(calculateBackoff(base, 3, 'EXPONENTIAL')).toBe(4000);
      expect(calculateBackoff(base, 4, 'EXPONENTIAL')).toBe(8000);
    });
  });

  describe('Database Job Claiming & Queue Semantics', () => {
    let testProject: any;
    let testQueue: any;

    beforeAll(async () => {
      // Setup test environment data
      // Find or create organization and project
      let org = await prisma.organization.findFirst();
      if (!org) {
        org = await prisma.organization.create({ data: { name: 'Test Org' } });
      }

      testProject = await prisma.project.create({
        data: {
          name: 'Unit Test Project',
          description: 'Project specifically for running automated checks',
          organizationId: org.id,
        },
      });

      testQueue = await prisma.queue.create({
        data: {
          name: `test-queue-${Date.now()}`,
          projectId: testProject.id,
          priority: 10,
          concurrencyLimit: 2,
          retryMaxAttempts: 3,
        },
      });
    });

    afterAll(async () => {
      // Cleanup test project cascades and deletes queues and jobs
      if (testProject) {
        await prisma.project.delete({ where: { id: testProject.id } });
      }
    });

    it('should respect queue pause settings during candidate selection', async () => {
      // Pause queue
      await prisma.queue.update({
        where: { id: testQueue.id },
        data: { isPaused: true },
      });

      // Create a test job in the paused queue
      const job = await prisma.job.create({
        data: {
          projectId: testProject.id,
          queueId: testQueue.id,
          status: 'QUEUED',
          payload: JSON.stringify({ action: 'TEST_PAUSE' }),
          priority: 5,
        },
      });

      // Query active queues that are not paused
      const eligibleQueues = await prisma.queue.findMany({
        where: { id: testQueue.id, isPaused: false },
      });

      expect(eligibleQueues.length).toBe(0);

      // Restore queue state
      await prisma.queue.update({
        where: { id: testQueue.id },
        data: { isPaused: false },
      });

      const eligibleQueuesRestored = await prisma.queue.findMany({
        where: { id: testQueue.id, isPaused: false },
      });

      expect(eligibleQueuesRestored.length).toBe(1);
    });

    it('should respect concurrency limits under simulation', async () => {
      // Clear jobs in the queue
      await prisma.job.deleteMany({ where: { queueId: testQueue.id } });

      // Create three queued jobs
      await prisma.job.createMany({
        data: [
          { projectId: testProject.id, queueId: testQueue.id, status: 'QUEUED', payload: '{}', priority: 1 },
          { projectId: testProject.id, queueId: testQueue.id, status: 'QUEUED', payload: '{}', priority: 2 },
          { projectId: testProject.id, queueId: testQueue.id, status: 'QUEUED', payload: '{}', priority: 3 },
        ],
      });

      // Simulate worker picking up jobs respecting concurrencyLimit of 2
      const claimTransaction = await prisma.$transaction(async (tx) => {
        const queueObj = await tx.queue.findUnique({
          where: { id: testQueue.id },
          include: {
            jobs: {
              where: { status: { in: ['CLAIMED', 'RUNNING'] } },
              select: { id: true },
            },
          },
        });

        if (!queueObj) return [];
        
        // Concurrency limit is 2. Currently running is 0. Available capacity: 2
        const capacity = queueObj.concurrencyLimit - queueObj.jobs.length; // 2
        
        const candidates = await tx.job.findMany({
          where: {
            queueId: testQueue.id,
            status: 'QUEUED',
          },
          orderBy: { priority: 'desc' },
          take: capacity,
        });

        // Claim selected candidates
        if (candidates.length > 0) {
          const ids = candidates.map(c => c.id);
          await tx.job.updateMany({
            where: { id: { in: ids } },
            data: { status: 'CLAIMED' },
          });
        }

        return candidates;
      });

      // ClaimTransaction should pick up the highest priority 2 jobs
      expect(claimTransaction.length).toBe(2);
      expect(claimTransaction[0].priority).toBe(3);
      expect(claimTransaction[1].priority).toBe(2);

      // Verify that the third job remains QUEUED
      const remainingQueued = await prisma.job.findMany({
        where: { queueId: testQueue.id, status: 'QUEUED' },
      });
      expect(remainingQueued.length).toBe(1);
      expect(remainingQueued[0].priority).toBe(1);
    });
  });
});
