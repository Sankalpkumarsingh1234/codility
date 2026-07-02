# System Architecture: Distributed Job Scheduler

This document details the system design, worker mechanics, and architectural trade-offs chosen for the Distributed Job Scheduler.

## Overview

The system consists of three main components running independently but communicating through a shared relational SQLite database:

1. **REST API Server (Backend):** Serves request validation, authentication, CRUD operations for projects/queues/jobs, and collects stats for the dashboard.
2. **Distributed Workers (Worker Cluster):** Independent Node.js processes polling the database concurrently to claim and execute eligible jobs.
3. **Web Dashboard (Frontend):** Responsive glassmorphic React app allowing visual queue tuning, real-time log tailing, and manual execution triggers.

```mermaid
graph TD
    UI[React Web Dashboard] -->|REST HTTP| API[Express API Server]
    API -->|Read/Write| DB[(SQLite Database)]
    Worker1[Worker Node 1] -->|Heartbeats & Claims| DB
    Worker2[Worker Node 2] -->|Heartbeats & Claims| DB
    WorkerN[Worker Node N] -->|Heartbeats & Claims| DB
```

---

## Distributed Worker Lifecycle

Workers are designed to be entirely stateless and self-healing.

### 1. Registration & Active Heartbeats
Upon starting, each worker registers itself in the `Worker` table with a unique ID based on its hostname and PID.
- **Heartbeat Loop:** Every 10 seconds, the worker issues an update to refresh its `lastHeartbeat` timestamp.
- **Worker Recovery Check:** The backend and other active workers check for nodes that haven't sent heartbeats in over 30 seconds. Jobs assigned to those dead workers are automatically rescheduled (moved from `RUNNING`/`CLAIMED` back to `QUEUED`) so they can be picked up by healthy workers.

### 2. Atomic Job Claiming (Concurrency Protection)
To ensure that multiple workers do not execute the same job concurrently, the polling and claiming sequence runs in a database transaction (`prisma.$transaction`):
1. **Locking & Filtering:** Fetch eligible queues (not paused, and active count < concurrencyLimit).
2. **Candidate Selection:** Query queued jobs whose scheduled start time `nextRunAt <= NOW`, ordered by queue priority and job priority.
3. **Status Update:** Update job status to `CLAIMED` and assign the worker ID.
4. **Execution:** Hand over the job to the concurrent execution runners.

### 3. Graceful Shutdown
Upon receiving OS termination signals (`SIGINT` or `SIGTERM`), the worker:
1. Stops the polling interval immediately.
2. Changes its database status to `INACTIVE`.
3. Waits for currently running threads to finish execution.
4. If threads do not complete within a hard timeout (10 seconds), the process terminates with exit code 1 to prevent hanging containers.

---

## Design Trade-offs & Decisions

### 1. SQLite in Write-Ahead Logging (WAL) Mode vs PostgreSQL
- **Pros:** Zero setup required for local development. SQLite WAL mode supports parallel reads and writes with single-writer serialization, which is fast and lightweight.
- **Cons:** SQLite locks the entire database file during writes, which limits high throughput write-heavy production workloads. 
- **Recommendation:** For true multi-node horizontal production clusters, transition SQLite to PostgreSQL with row-level locking (`SELECT ... FOR UPDATE SKIP LOCKED`) to optimize concurrency.

### 2. Relational Database Polling vs Redis/BullMQ
- **Pros:** Using a relational database (SQL) allows complex priority queues, immediate ad-hoc query aggregations for dashboard metrics, and simple historical audit logs in one schema.
- **Cons:** DB polling creates constant read load.
- **Mitigation:** Workers poll every 1 second, and the schema utilizes indexes on `(status, nextRunAt)` to ensure queries are resolved in O(log N) complexity.
