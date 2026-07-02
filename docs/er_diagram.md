# Entity Relationship Diagram (ERD)

This document visualizes the relational database schema design used by the Distributed Job Scheduler and details the indexing strategy.

## Relational Schema Diagram

```mermaid
erDiagram
    USER ||--o{ PROJECT_USER : "belongs to"
    ORGANIZATION ||--|{ PROJECT : "owns"
    PROJECT ||--o{ PROJECT_USER : "has members"
    PROJECT ||--o{ QUEUE : "hosts"
    PROJECT ||--o{ JOB : "contains"
    QUEUE ||--o{ JOB : "enqueues"
    JOB ||--o{ JOB_EXECUTION : "records"
    JOB ||--o{ JOB_LOG : "generates"
    JOB ||--o{ DEAD_LETTER : "fails to"
    WORKER ||--o{ JOB_EXECUTION : "executes"

    USER {
        string id PK
        string email UK
        string passwordHash
        string name
        string role
        datetime createdAt
        datetime updatedAt
    }

    ORGANIZATION {
        string id PK
        string name
        datetime createdAt
    }

    PROJECT {
        string id PK
        string name
        string description
        string organizationId FK
        datetime createdAt
        datetime updatedAt
    }

    PROJECT_USER {
        string id PK
        string userId FK
        string projectId FK
        string role
        datetime createdAt
    }

    QUEUE {
        string id PK
        string name
        string projectId FK
        int priority
        int concurrencyLimit
        int retryMaxAttempts
        string retryStrategy
        int retryDelayMs
        boolean isPaused
        datetime createdAt
        datetime updatedAt
    }

    JOB {
        string id PK
        string projectId FK
        string queueId FK
        string status
        string payload
        int priority
        int retryCount
        int maxRetries
        string retryStrategy
        int retryDelayMs
        string cronSchema
        datetime nextRunAt
        datetime createdAt
        datetime updatedAt
    }

    JOB_EXECUTION {
        string id PK
        string jobId FK
        string workerId FK
        string status
        string error
        int durationMs
        datetime startedAt
        datetime finishedAt
    }

    WORKER {
        string id PK
        string name
        string status
        datetime lastHeartbeat
        datetime createdAt
    }

    JOB_LOG {
        string id PK
        string jobId FK
        string level
        string message
        datetime timestamp
    }

    DEAD_LETTER {
        string id PK
        string jobId FK "Unique"
        datetime failedAt
        string finalError
    }
```

---

## Performance Considerations & Indexing

To support high performance polling and claiming operations under load, the following indexes are automatically created by Prisma or explicitly planned:

1. **Unique Index on `Queue(projectId, name)`:**
   - Ensures queue names are unique within a project namespace.
2. **Implicit Index on Foreign Keys (`queueId`, `projectId`, `jobId`):**
   - Speeds up joint queries when retrieving lists of jobs belonging to specific queues, or looking up a job's executions.
3. **Compound Polling Index on `Job(status, nextRunAt)`:**
   - Crucial for worker polling speed. Workers query the database searching for jobs that are `QUEUED` and where `nextRunAt` is less than or equal to the current timestamp. This index avoids scanning the entire job table, reducing lookups to `O(log N)`.
