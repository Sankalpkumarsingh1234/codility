# REST API Documentation

This document describes the REST API endpoints exposed by the Distributed Job Scheduler. All request bodies and responses are in JSON format.

---

## Authentication & Profiles

### 1. Register Account
* **Endpoint:** `POST /api/auth/register`
* **Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword",
  "name": "Alex Admin"
}
```
* **Success Response (201 Created):**
```json
{
  "token": "eyJhbGciOi...",
  "user": {
    "id": "user-uuid",
    "email": "user@example.com",
    "name": "Alex Admin",
    "role": "USER"
  },
  "project": {
    "id": "project-uuid",
    "name": "My First Project"
  }
}
```

### 2. User Login
* **Endpoint:** `POST /api/auth/login`
* **Request Body:**
```json
{
  "email": "user@example.com",
  "password": "securepassword"
}
```
* **Success Response (200 OK):**
```json
{
  "token": "eyJhbGciOi...",
  "user": { ... },
  "project": { ... }
}
```

---

## Queues Management (Authenticated)
*Note: All Queue requests require `Authorization: Bearer <token>` header.*

### 1. List Queues
* **Endpoint:** `GET /api/queues?projectId=<project-id>`
* **Response (200 OK):**
```json
[
  {
    "id": "queue-uuid",
    "name": "default",
    "projectId": "project-uuid",
    "priority": 1,
    "concurrencyLimit": 5,
    "retryMaxAttempts": 3,
    "retryStrategy": "EXPONENTIAL",
    "retryDelayMs": 1000,
    "isPaused": false
  }
]
```

### 2. Configure New Queue
* **Endpoint:** `POST /api/queues`
* **Request Body:**
```json
{
  "name": "reports-generation",
  "projectId": "project-uuid",
  "priority": 10,
  "concurrencyLimit": 3,
  "retryMaxAttempts": 5,
  "retryStrategy": "LINEAR",
  "retryDelayMs": 2000
}
```

### 3. Update Queue Configuration (Pause/Limits)
* **Endpoint:** `PUT /api/queues/:id`
* **Request Body (All parameters optional):**
```json
{
  "priority": 8,
  "concurrencyLimit": 4,
  "isPaused": true
}
```

---

## Job Management (Authenticated)

### 1. Dispatch & Schedule Job
* **Endpoint:** `POST /api/jobs`
* **Request Body:**
```json
{
  "projectId": "project-uuid",
  "queueId": "queue-uuid",
  "payload": {
    "type": "SYNC_CRM",
    "userId": "123"
  },
  "priority": 10,
  "delayMs": 5000,          // (Optional) Run in 5 seconds
  "cronSchema": "*/5 * * * *" // (Optional) Run every 5 minutes
}
```

### 2. List Jobs
* **Endpoint:** `GET /api/jobs?projectId=<project-id>&queueId=<queue-id>&status=<status>&search=<payload-search>&page=1&limit=10`
* **Response (200 OK):**
```json
{
  "jobs": [
    {
      "id": "job-uuid",
      "status": "QUEUED",
      "payload": "{\"type\":\"SYNC_CRM\"}",
      "priority": 10,
      "nextRunAt": "2026-07-02T13:00:00.000Z",
      "queue": { "name": "default" }
    }
  ],
  "total": 1,
  "page": 1,
  "totalPages": 1
}
```

### 3. Retrieve Job Details & Logs
* **Endpoint:** `GET /api/jobs/:id`
* **Response (200 OK):**
```json
{
  "id": "job-uuid",
  "status": "FAILED",
  "payload": "...",
  "executions": [
    {
      "id": "execution-uuid",
      "workerId": "worker-uuid",
      "status": "FAILED",
      "error": "CRM Sync Timeout",
      "durationMs": 1500,
      "startedAt": "...",
      "finishedAt": "..."
    }
  ],
  "logs": [
    {
      "level": "INFO",
      "message": "Executing task of type: SYNC_CRM",
      "timestamp": "..."
    }
  ]
}
```

### 4. Retry Failed Job
* **Endpoint:** `POST /api/jobs/:id/retry`
* **Description:** Removes the job from the Dead Letter Queue (DLQ) if present, resets `retryCount` to 0, updates the status back to `QUEUED`, and schedules it for immediate execution.
