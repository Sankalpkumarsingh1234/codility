# Distributed Job Scheduler

A production-inspired distributed job scheduling platform capable of reliably executing asynchronous background jobs across multiple workers.

## Tech Stack

| Layer | Technology |
|---|---|
| Backend API | Node.js, Express, TypeScript, Prisma ORM |
| Database | SQLite (WAL mode) |
| Worker Service | Node.js, TypeScript |
| Frontend | Vite, React, TypeScript, Vanilla CSS |
| Testing | Vitest |

## Features

- **Authentication & Project Management** – JWT-based auth; each account auto-creates an organization, project, and default queue
- **Queue Configuration** – Named queues with priority weights, concurrency limits, pause/resume, and configurable retry policies
- **Flexible Job Scheduling** – Immediate, delayed (ms), scheduled (datetime), and recurring (cron) jobs via REST API
- **Atomic Job Claiming** – Database transactions prevent duplicate execution across concurrent workers
- **Retry Backoffs** – FIXED, LINEAR, and EXPONENTIAL backoff strategies with Dead Letter Queue (DLQ) on max retries
- **Worker Heartbeats & Graceful Shutdown** – Workers refresh heartbeats every 10s; SIGINT/SIGTERM drains active jobs cleanly
- **Live Dashboard** – Glassmorphic dark-themed React dashboard with real-time metrics, log terminal, job explorer, and worker health monitor

## Project Structure

```
codility/
├── backend/          # Express REST API + Prisma ORM
│   ├── prisma/       # Schema, migrations, seed
│   └── src/          # Controllers, middlewares, routes, tests
├── worker/           # Distributed job execution worker
│   └── src/          # Polling, atomic claiming, retry runner
├── frontend/         # Vite + React dashboard
│   └── src/          # App, API client, Glassmorphic CSS
└── docs/             # Architecture, ER diagram, API docs
```

## Getting Started

### Prerequisites
- Node.js v18+
- npm v9+

### Installation

```bash
git clone https://github.com/Sankalpkumarsingh1234/codility.git
cd codility
npm install
```

### Database Setup

```bash
# Generate Prisma client
npm run db:generate --workspace=backend

# Run migrations (creates dev.db)
npm run db:migrate --workspace=backend

# Optional: Seed sample data
npm run db:seed --workspace=backend
```

### Running Locally

```bash
# Start all services (backend + worker + frontend)
npm run dev
```

| Service | URL |
|---|---|
| Web Dashboard | http://localhost:5173 |
| REST API | http://localhost:3001 |

### Running Tests

```bash
npm run test --workspace=backend
```

## API Overview

| Method | Endpoint | Description |
|---|---|---|
| POST | `/api/auth/register` | Create account + default project |
| POST | `/api/auth/login` | Authenticate and receive JWT |
| GET | `/api/queues?projectId=` | List project queues |
| POST | `/api/queues` | Create/configure a queue |
| PUT | `/api/queues/:id` | Update queue (pause, concurrency, etc.) |
| POST | `/api/jobs` | Dispatch a job (immediate/delayed/cron) |
| GET | `/api/jobs?projectId=` | List jobs with filters |
| GET | `/api/jobs/:id` | Get job details + execution logs |
| POST | `/api/jobs/:id/retry` | Manually retry a failed/DLQ job |
| GET | `/api/jobs/stats/dashboard` | Aggregate metrics for dashboard |
| GET | `/api/workers` | List registered worker nodes |

## Documentation

- [System Architecture & Design Decisions](docs/architecture.md)
- [Entity Relationship Diagram](docs/er_diagram.md)
- [REST API Reference](docs/api_docs.md)

## Evaluation Criteria Coverage

| Criterion | Implementation |
|---|---|
| System Architecture | Monorepo, separated backend/worker/frontend services |
| Database Design | Normalized relational schema (9 models) with indexes, foreign keys, cascade deletes |
| Backend Engineering | Clean REST APIs, JWT auth, validation, centralized error handling |
| Reliability & Concurrency | Atomic DB transactions for claiming, queue concurrency limits, DLQ |
| Frontend & UX | Glassmorphic dark dashboard, live polling, log terminal drawer |
| API Design | RESTful endpoints with pagination, filtering, structured error responses |
| Documentation | Architecture, ER diagram, API docs |
| Testing | Vitest integration tests for atomic claiming and backoff strategies |
