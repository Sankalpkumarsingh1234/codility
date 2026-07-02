import { Router } from 'express';
import { authenticateJWT } from '../middlewares/auth';
import { register, login, getProfile } from '../controllers/authController';
import { listProjects, createProject } from '../controllers/projectController';
import { listQueues, createQueue, updateQueue, deleteQueue, getQueueStats } from '../controllers/queueController';
import { createJob, listJobs, getJobDetails, retryJob, deleteJob, getDashboardStats } from '../controllers/jobController';
import { registerWorker, heartbeatWorker, listWorkers } from '../controllers/workerController';

const router = Router();

// Auth Routes
router.post('/auth/register', register);
router.post('/auth/login', login);
router.get('/auth/profile', authenticateJWT as any, getProfile as any);

// Project Routes
router.get('/projects', authenticateJWT as any, listProjects as any);
router.post('/projects', authenticateJWT as any, createProject as any);

// Queue Routes
router.get('/queues', authenticateJWT as any, listQueues as any);
router.post('/queues', authenticateJWT as any, createQueue as any);
router.put('/queues/:id', authenticateJWT as any, updateQueue as any);
router.delete('/queues/:id', authenticateJWT as any, deleteQueue as any);
router.get('/queues/:id/stats', authenticateJWT as any, getQueueStats as any);

// Job Routes
router.post('/jobs', authenticateJWT as any, createJob as any);
router.get('/jobs', authenticateJWT as any, listJobs as any);
router.get('/jobs/stats/dashboard', authenticateJWT as any, getDashboardStats as any);
router.get('/jobs/:id', authenticateJWT as any, getJobDetails as any);
router.post('/jobs/:id/retry', authenticateJWT as any, retryJob as any);
router.delete('/jobs/:id', authenticateJWT as any, deleteJob as any);

// Worker Routes
router.post('/workers/register', registerWorker);
router.post('/workers/:id/heartbeat', heartbeatWorker);
router.get('/workers', listWorkers);

export default router;
