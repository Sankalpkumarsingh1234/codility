const API_BASE = 'http://localhost:3001/api';

function getHeaders() {
  const token = localStorage.getItem('token');
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function request<T>(path: string, options: RequestInit = {}): Promise<T> {
  const url = `${API_BASE}${path}`;
  const response = await fetch(url, {
    ...options,
    headers: {
      ...getHeaders(),
      ...options.headers,
    },
  });

  if (!response.ok) {
    const errorData = await response.json().catch(() => ({}));
    throw new Error(errorData.error || `HTTP error! status: ${response.status}`);
  }

  return response.json();
}

export const api = {
  // Auth API
  async login(email: string, password: string) {
    const data = await request<{
      token: string;
      user: { id: string; email: string; name: string; role: string };
      project: { id: string; name: string } | null;
    }>('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    localStorage.setItem('token', data.token);
    return data;
  },

  async register(email: string, password: string, name: string) {
    const data = await request<{
      token: string;
      user: { id: string; email: string; name: string; role: string };
      project: { id: string; name: string };
    }>('/auth/register', {
      method: 'POST',
      body: JSON.stringify({ email, password, name }),
    });
    localStorage.setItem('token', data.token);
    return data;
  },

  async getProfile() {
    return request<{
      user: { id: string; email: string; name: string; role: string };
      projects: Array<{ id: string; name: string; description?: string }>;
    }>('/auth/profile');
  },

  logout() {
    localStorage.removeItem('token');
  },

  // Projects API
  async listProjects() {
    return request<Array<{ id: string; name: string; description?: string }>>('/projects');
  },

  async createProject(name: string, description?: string) {
    return request<{ id: string; name: string; description?: string }>('/projects', {
      method: 'POST',
      body: JSON.stringify({ name, description }),
    });
  },

  // Queues API
  async listQueues(projectId: string) {
    return request<Array<{
      id: string;
      name: string;
      priority: number;
      concurrencyLimit: number;
      retryMaxAttempts: number;
      retryStrategy: string;
      retryDelayMs: number;
      isPaused: boolean;
    }>>(`/queues?projectId=${projectId}`);
  },

  async createQueue(payload: {
    projectId: string;
    name: string;
    priority: number;
    concurrencyLimit: number;
    retryMaxAttempts: number;
    retryStrategy: string;
    retryDelayMs: number;
  }) {
    return request('/queues', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateQueue(queueId: string, payload: {
    priority?: number;
    concurrencyLimit?: number;
    retryMaxAttempts?: number;
    retryStrategy?: string;
    retryDelayMs?: number;
    isPaused?: boolean;
  }) {
    return request(`/queues/${queueId}`, {
      method: 'PUT',
      body: JSON.stringify(payload),
    });
  },

  async deleteQueue(queueId: string) {
    return request(`/queues/${queueId}`, {
      method: 'DELETE',
    });
  },

  async getQueueStats(queueId: string) {
    return request<{
      queueId: string;
      name: string;
      concurrencyLimit: number;
      isPaused: boolean;
      stats: {
        total: number;
        QUEUED: number;
        SCHEDULED: number;
        CLAIMED: number;
        RUNNING: number;
        COMPLETED: number;
        FAILED: number;
        active: number;
        utilizationPct: number;
      };
    }>(`/queues/${queueId}/stats`);
  },

  // Jobs API
  async createJob(payload: {
    projectId: string;
    queueId: string;
    payload: string; // JSON string or text
    priority: number;
    maxRetries?: number;
    retryStrategy?: string;
    retryDelayMs?: number;
    delayMs?: number;
    scheduleAt?: string;
    cronSchema?: string;
  }) {
    return request('/jobs', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async listJobs(params: {
    projectId: string;
    queueId?: string;
    status?: string;
    search?: string;
    page?: number;
    limit?: number;
  }) {
    const query = new URLSearchParams();
    Object.entries(params).forEach(([key, val]) => {
      if (val !== undefined && val !== '') {
        query.append(key, String(val));
      }
    });
    return request<{
      jobs: Array<{
        id: string;
        projectId: string;
        queueId: string;
        status: string;
        payload: string;
        priority: number;
        retryCount: number;
        maxRetries: number;
        retryStrategy: string;
        retryDelayMs: number;
        cronSchema: string | null;
        nextRunAt: string;
        createdAt: string;
        queue: { name: string };
        dlqEntries?: Array<{ id: string; finalError: string }>;
      }>;
      total: number;
      page: number;
      totalPages: number;
    }>(`/jobs?${query.toString()}`);
  },

  async getJobDetails(jobId: string) {
    return request<{
      id: string;
      projectId: string;
      queueId: string;
      status: string;
      payload: string;
      priority: number;
      retryCount: number;
      maxRetries: number;
      retryStrategy: string;
      retryDelayMs: number;
      cronSchema: string | null;
      nextRunAt: string;
      createdAt: string;
      queue: { name: string };
      executions: Array<{
        id: string;
        workerId: string;
        status: string;
        error: string | null;
        durationMs: number | null;
        startedAt: string;
        finishedAt: string | null;
      }>;
      logs: Array<{
        id: string;
        level: string;
        message: string;
        timestamp: string;
      }>;
      dlqEntries: Array<{
        id: string;
        failedAt: string;
        finalError: string | null;
      }>;
    }>(`/jobs/${jobId}`);
  },

  async retryJob(jobId: string) {
    return request(`/jobs/${jobId}/retry`, {
      method: 'POST',
    });
  },

  async deleteJob(jobId: string) {
    return request(`/jobs/${jobId}`, {
      method: 'DELETE',
    });
  },

  async getDashboardStats(projectId: string) {
    return request<{
      statusCounts: {
        QUEUED: number;
        SCHEDULED: number;
        CLAIMED: number;
        RUNNING: number;
        COMPLETED: number;
        FAILED: number;
      };
      activeWorkers: number;
      throughput24h: number;
      recentExecutions: Array<{
        id: string;
        jobId: string;
        queue: string;
        payload: string;
        status: string;
        durationMs: number | null;
        startedAt: string;
        finishedAt: string | null;
        error: string | null;
      }>;
    }>(`/jobs/stats/dashboard?projectId=${projectId}`);
  },

  // Workers API
  async listWorkers() {
    return request<Array<{
      id: string;
      name: string;
      status: string;
      lastHeartbeat: string;
      createdAt: string;
    }>>('/workers');
  }
};
