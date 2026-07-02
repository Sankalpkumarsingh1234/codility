import React, { useState, useEffect } from 'react';
import { api } from './api';

type Tab = 'dashboard' | 'queues' | 'jobs' | 'workers' | 'create-job';

export default function App() {
  // Auth state
  const [token, setToken] = useState<string | null>(localStorage.getItem('token'));
  const [user, setUser] = useState<any>(null);
  const [projects, setProjects] = useState<any[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  
  // Auth Form inputs
  const [isLogin, setIsLogin] = useState(true);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authName, setAuthName] = useState('');
  const [authError, setAuthError] = useState('');

  // App routing/tab state
  const [activeTab, setActiveTab] = useState<Tab>('dashboard');
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Dashboard metrics state
  const [dashboardStats, setDashboardStats] = useState<any>(null);
  
  // Queues state
  const [queues, setQueues] = useState<any[]>([]);
  const [queueStatsMap, setQueueStatsMap] = useState<Record<string, any>>({});
  
  // Queue Form inputs
  const [newQueueName, setNewQueueName] = useState('');
  const [newQueuePriority, setNewQueuePriority] = useState(1);
  const [newQueueConcurrency, setNewQueueConcurrency] = useState(5);
  const [newQueueMaxAttempts, setNewQueueMaxAttempts] = useState(3);
  const [newQueueRetryStrategy, setNewQueueRetryStrategy] = useState('EXPONENTIAL');
  const [newQueueRetryDelay, setNewQueueRetryDelay] = useState(1000);
  const [showCreateQueue, setShowCreateQueue] = useState(false);

  // Jobs state
  const [jobs, setJobs] = useState<any[]>([]);
  const [jobsTotal, setJobsTotal] = useState(0);
  const [jobsPage, setJobsPage] = useState(1);
  const [jobsTotalPages, setJobsTotalPages] = useState(1);
  const [jobFilterQueue, setJobFilterQueue] = useState('');
  const [jobFilterStatus, setJobFilterStatus] = useState('');
  const [jobFilterSearch, setJobFilterSearch] = useState('');
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [selectedJobDetails, setSelectedJobDetails] = useState<any>(null);

  // Job Creation state
  const [createJobQueue, setCreateJobQueue] = useState('');
  const [createJobPayload, setCreateJobPayload] = useState('{\n  "type": "EMAIL",\n  "recipient": "user@example.com",\n  "subject": "Hello World"\n}');
  const [createJobPriority, setCreateJobPriority] = useState(1);
  const [createJobScheduleType, setCreateJobScheduleType] = useState<'immediate' | 'delayed' | 'scheduled' | 'cron'>('immediate');
  const [createJobDelayMs, setCreateJobDelayMs] = useState(5000);
  const [createJobScheduleAt, setCreateJobScheduleAt] = useState('');
  const [createJobCron, setCreateJobCron] = useState('*/5 * * * *');
  const [customRetry, setCustomRetry] = useState(false);
  const [createJobMaxRetries, setCreateJobMaxRetries] = useState(3);
  const [createJobRetryStrategy, setCreateJobRetryStrategy] = useState('EXPONENTIAL');
  const [createJobRetryDelay, setCreateJobRetryDelay] = useState(1000);

  // Workers state
  const [workers, setWorkers] = useState<any[]>([]);

  // Project Creation inputs
  const [newProjectName, setNewProjectName] = useState('');
  const [showCreateProject, setShowCreateProject] = useState(false);

  // Fetch profiles and projects on authentication load
  useEffect(() => {
    if (token) {
      api.getProfile()
        .then((res) => {
          setUser(res.user);
          setProjects(res.projects);
          if (res.projects.length > 0) {
            setActiveProjectId(res.projects[0].id);
          }
        })
        .catch((err) => {
          console.error(err);
          handleLogout();
        });
    }
  }, [token]);

  // Periodic polling for Dashboard metrics, Worker status, and Queues
  useEffect(() => {
    if (!token || !activeProjectId) return;

    const loadStatsAndWorkers = () => {
      // Load dashboard general stats
      api.getDashboardStats(activeProjectId)
        .then(setDashboardStats)
        .catch(console.error);

      // Load worker node statuses
      api.listWorkers()
        .then(setWorkers)
        .catch(console.error);

      // Load queue list
      api.listQueues(activeProjectId)
        .then((queueList) => {
          setQueues(queueList);
          // Query queue stats for each queue in parallel
          queueList.forEach((q) => {
            api.getQueueStats(q.id)
              .then((statsRes) => {
                setQueueStatsMap((prev) => ({
                  ...prev,
                  [q.id]: statsRes.stats,
                }));
              })
              .catch(console.error);
          });
        })
        .catch(console.error);
    };

    loadStatsAndWorkers();
    const interval = setInterval(loadStatsAndWorkers, 4000);

    return () => clearInterval(interval);
  }, [token, activeProjectId]);

  // Load Job details if a job is selected
  useEffect(() => {
    if (!selectedJobId) {
      setSelectedJobDetails(null);
      return;
    }

    const loadJobDetails = () => {
      api.getJobDetails(selectedJobId)
        .then(setSelectedJobDetails)
        .catch((err) => console.error('Failed to get job details:', err));
    };

    loadJobDetails();
    const interval = setInterval(loadJobDetails, 3000); // Polling logs of active job details
    return () => clearInterval(interval);
  }, [selectedJobId]);

  // Fetch jobs when filtering/paging parameters change
  useEffect(() => {
    if (!token || !activeProjectId) return;
    loadJobs();
  }, [token, activeProjectId, jobFilterQueue, jobFilterStatus, jobsPage]);

  const loadJobs = () => {
    api.listJobs({
      projectId: activeProjectId,
      queueId: jobFilterQueue,
      status: jobFilterStatus,
      search: jobFilterSearch,
      page: jobsPage,
      limit: 10,
    })
      .then((res) => {
        setJobs(res.jobs);
        setJobsTotal(res.total);
        setJobsTotalPages(res.totalPages);
      })
      .catch((err) => setErrorMsg(err.message));
  };

  // Auth Operations
  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError('');
    try {
      if (isLogin) {
        const data = await api.login(authEmail, authPassword);
        setToken(data.token);
      } else {
        const data = await api.register(authEmail, authPassword, authName);
        setToken(data.token);
      }
    } catch (err: any) {
      setAuthError(err.message || 'Authentication failed');
    }
  };

  const handleLogout = () => {
    api.logout();
    setToken(null);
    setUser(null);
    setProjects([]);
    setActiveProjectId('');
  };

  // Project Operations
  const handleCreateProjectSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    try {
      const proj = await api.createProject(newProjectName);
      setProjects([...projects, proj]);
      setActiveProjectId(proj.id);
      setNewProjectName('');
      setShowCreateProject(false);
      setSuccessMsg('Project created successfully');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // Queue Operations
  const handleCreateQueueSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newQueueName.trim()) return;
    try {
      await api.createQueue({
        projectId: activeProjectId,
        name: newQueueName,
        priority: newQueuePriority,
        concurrencyLimit: newQueueConcurrency,
        retryMaxAttempts: newQueueMaxAttempts,
        retryStrategy: newQueueRetryStrategy,
        retryDelayMs: newQueueRetryDelay,
      });
      setNewQueueName('');
      setShowCreateQueue(false);
      setSuccessMsg(`Queue "${newQueueName}" configured successfully.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleToggleQueuePause = async (queueId: string, currentPause: boolean) => {
    try {
      await api.updateQueue(queueId, { isPaused: !currentPause });
      setSuccessMsg(`Queue status updated.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleUpdateQueueConfig = async (queueId: string, concurrencyLimit: number, priority: number) => {
    try {
      await api.updateQueue(queueId, { concurrencyLimit, priority });
      setSuccessMsg(`Queue parameters updated successfully.`);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteQueue = async (queueId: string) => {
    if (!window.confirm('Are you sure you want to delete this queue? All pending and executed jobs in this queue will be purged.')) return;
    try {
      await api.deleteQueue(queueId);
      setSuccessMsg('Queue deleted successfully.');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  // Job Operations
  const handleCreateJobSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!createJobQueue) {
      setErrorMsg('Please select a queue');
      return;
    }

    let parsedPayload = {};
    try {
      parsedPayload = JSON.parse(createJobPayload);
    } catch (err) {
      setErrorMsg('Payload must be a valid JSON object');
      return;
    }

    try {
      const jobParams: any = {
        projectId: activeProjectId,
        queueId: createJobQueue,
        payload: JSON.stringify(parsedPayload),
        priority: createJobPriority,
      };

      if (createJobScheduleType === 'delayed') {
        jobParams.delayMs = createJobDelayMs;
      } else if (createJobScheduleType === 'scheduled') {
        jobParams.scheduleAt = new Date(createJobScheduleAt).toISOString();
      } else if (createJobScheduleType === 'cron') {
        jobParams.cronSchema = createJobCron;
      }

      if (customRetry) {
        jobParams.maxRetries = createJobMaxRetries;
        jobParams.retryStrategy = createJobRetryStrategy;
        jobParams.retryDelayMs = createJobRetryDelay;
      }

      await api.createJob(jobParams);
      setSuccessMsg('Job created successfully and enqueued.');
      setActiveTab('jobs');
      loadJobs();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleRetryJob = async (jobId: string) => {
    try {
      await api.retryJob(jobId);
      setSuccessMsg('Job manually enqueued back into status QUEUED.');
      // Refresh details
      if (selectedJobId === jobId) {
        api.getJobDetails(jobId).then(setSelectedJobDetails);
      }
      loadJobs();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const handleDeleteJob = async (jobId: string) => {
    if (!window.confirm('Delete this job?')) return;
    try {
      await api.deleteJob(jobId);
      setSelectedJobId(null);
      setSuccessMsg('Job deleted successfully.');
      loadJobs();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  };

  const getStatusBadgeClass = (status: string) => {
    switch (status.toUpperCase()) {
      case 'QUEUED': return 'badge badge-queued';
      case 'SCHEDULED': return 'badge badge-scheduled';
      case 'CLAIMED': return 'badge badge-claimed';
      case 'RUNNING': return 'badge badge-running';
      case 'COMPLETED': return 'badge badge-completed';
      case 'FAILED': return 'badge badge-failed';
      default: return 'badge';
    }
  };

  const formatDateTime = (dateStr: string) => {
    if (!dateStr) return '-';
    return new Date(dateStr).toLocaleString();
  };

  // Auth Screen Render
  if (!token) {
    return (
      <div className="auth-wrapper">
        <div className="auth-card">
          <div className="auth-logo">Distributed Job Scheduler</div>
          <div className="auth-subtitle">Distributed Reliable Background Job Runner</div>
          
          {authError && <div style={{ background: 'rgba(239, 68, 68, 0.15)', color: '#fecaca', padding: '12px', borderRadius: '8px', border: '1px solid rgba(239, 68, 68, 0.3)', marginBottom: '20px', fontSize: '0.85rem' }}>{authError}</div>}
          
          <form onSubmit={handleAuthSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            {!isLogin && (
              <div className="form-group" style={{ marginBottom: 0 }}>
                <label>Full Name</label>
                <input type="text" className="input-field" placeholder="John Doe" value={authName} onChange={(e) => setAuthName(e.target.value)} required />
              </div>
            )}
            
            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Email Address</label>
              <input type="email" className="input-field" placeholder="name@company.com" value={authEmail} onChange={(e) => setAuthEmail(e.target.value)} required />
            </div>

            <div className="form-group" style={{ marginBottom: 0 }}>
              <label>Password</label>
              <input type="password" className="input-field" placeholder="••••••••" value={authPassword} onChange={(e) => setAuthPassword(e.target.value)} required />
            </div>

            <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }}>
              {isLogin ? 'Sign In to Dashboard' : 'Create Organization Account'}
            </button>
          </form>

          <div style={{ marginTop: '24px', fontSize: '0.85rem', color: 'var(--text-muted)' }}>
            {isLogin ? "Don't have an account?" : "Already have an account?"} {' '}
            <span style={{ color: 'var(--color-primary)', cursor: 'pointer', fontWeight: 600 }} onClick={() => setIsLogin(!isLogin)}>
              {isLogin ? 'Sign Up' : 'Log In'}
            </span>
          </div>
        </div>
      </div>
    );
  }

  // Dashboard Frame Render
  return (
    <div className="app-container">
      {/* Toast Messages */}
      {successMsg && (
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 1000, background: 'rgba(16, 185, 129, 0.9)', color: 'white', padding: '12px 24px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.3)', animation: 'slideIn 0.3s ease-out', fontWeight: 600 }} onClick={() => setSuccessMsg('')}>
          ✓ {successMsg}
        </div>
      )}
      {errorMsg && (
        <div style={{ position: 'fixed', top: '20px', right: '20px', zIndex: 1000, background: 'rgba(239, 68, 68, 0.9)', color: 'white', padding: '12px 24px', borderRadius: '8px', boxShadow: '0 4px 12px rgba(0,0,0,0.3)', animation: 'slideIn 0.3s ease-out', fontWeight: 600 }} onClick={() => setErrorMsg('')}>
          ⚠ {errorMsg}
        </div>
      )}

      {/* Sidebar Navigation */}
      <aside className="sidebar">
        <div className="sidebar-header">
          <div className="user-avatar" style={{ width: '32px', height: '32px', fontSize: '1rem' }}>⏱</div>
          <div className="sidebar-logo">Dist. Scheduler</div>
        </div>

        {/* Project Picker */}
        <div className="project-select-container">
          <label className="project-select-label">Active Project</label>
          <div style={{ display: 'flex', gap: '8px' }}>
            <select className="select-field" value={activeProjectId} onChange={(e) => setActiveProjectId(e.target.value)} style={{ flexGrow: 1 }}>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <button className="btn btn-secondary btn-sm" style={{ padding: '0 10px', fontSize: '1.1rem' }} onClick={() => setShowCreateProject(!showCreateProject)}>+</button>
          </div>

          {showCreateProject && (
            <form onSubmit={handleCreateProjectSubmit} style={{ marginTop: '12px', background: 'rgba(0,0,0,0.2)', padding: '10px', borderRadius: '8px', border: '1px solid var(--border-glass)' }}>
              <input type="text" className="input-field" placeholder="Project Name" value={newProjectName} onChange={(e) => setNewProjectName(e.target.value)} style={{ padding: '6px 10px', fontSize: '0.8rem', marginBottom: '8px' }} required />
              <div style={{ display: 'flex', gap: '6px' }}>
                <button type="submit" className="btn btn-primary btn-sm" style={{ flexGrow: 1 }}>Create</button>
                <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowCreateProject(false)}>Cancel</button>
              </div>
            </form>
          )}
        </div>

        {/* Menu Navigation Links */}
        <ul className="sidebar-menu">
          <li>
            <div className={`menu-item ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>
              <span>📊</span> Dashboard
            </div>
          </li>
          <li>
            <div className={`menu-item ${activeTab === 'queues' ? 'active' : ''}`} onClick={() => setActiveTab('queues')}>
              <span>⚡</span> Queue Configs
            </div>
          </li>
          <li>
            <div className={`menu-item ${activeTab === 'jobs' ? 'active' : ''}`} onClick={() => setActiveTab('jobs')}>
              <span>🔍</span> Job Explorer
            </div>
          </li>
          <li>
            <div className={`menu-item ${activeTab === 'workers' ? 'active' : ''}`} onClick={() => { setActiveTab('workers'); }}>
              <span>⚙</span> Workers list
            </div>
          </li>
          <li>
            <div className={`menu-item ${activeTab === 'create-job' ? 'active' : ''}`} onClick={() => {
              setActiveTab('create-job');
              if (queues.length > 0) setCreateJobQueue(queues[0].id);
            }}>
              <span>➕</span> Schedule Job
            </div>
          </li>
        </ul>

        {/* User Footer Profile */}
        <div className="sidebar-footer">
          {user && (
            <div className="user-profile">
              <div className="user-avatar">
                {user.name.charAt(0).toUpperCase()}
              </div>
              <div className="user-details">
                <div className="user-name">{user.name}</div>
                <div className="user-email">{user.email}</div>
              </div>
            </div>
          )}
          <button className="btn-logout" onClick={handleLogout}>Log Out</button>
        </div>
      </aside>

      {/* Main Workspace Frame */}
      <main className="main-content">
        
        {/* TAB 1: DASHBOARD HOME */}
        {activeTab === 'dashboard' && (
          <>
            <header className="page-header">
              <div className="page-title-group">
                <h1>Overview</h1>
                <p>System metrics & recent job execution logs</p>
              </div>
            </header>

            {/* Metrics Counters Grid */}
            <div className="grid-stats">
              <div className="card metric-card">
                <div className="metric-icon-wrapper" style={{ color: 'var(--color-primary)', background: 'rgba(139, 92, 246, 0.15)' }}>⌛</div>
                <div className="metric-info">
                  <div className="metric-value">{dashboardStats?.statusCounts.QUEUED || 0}</div>
                  <div className="metric-label">Queued</div>
                </div>
              </div>

              <div className="card metric-card">
                <div className="metric-icon-wrapper" style={{ color: 'var(--color-running)', background: 'rgba(217, 70, 239, 0.15)' }}>⚡</div>
                <div className="metric-info">
                  <div className="metric-value">{dashboardStats?.statusCounts.RUNNING || 0}</div>
                  <div className="metric-label">Running</div>
                </div>
              </div>

              <div className="card metric-card">
                <div className="metric-icon-wrapper" style={{ color: 'var(--color-completed)', background: 'rgba(16, 185, 129, 0.15)' }}>✓</div>
                <div className="metric-info">
                  <div className="metric-value">{dashboardStats?.statusCounts.COMPLETED || 0}</div>
                  <div className="metric-label">Completed</div>
                </div>
              </div>

              <div className="card metric-card">
                <div className="metric-icon-wrapper" style={{ color: 'var(--color-failed)', background: 'rgba(239, 68, 68, 0.15)' }}>⚠</div>
                <div className="metric-info">
                  <div className="metric-value">{(dashboardStats?.statusCounts.FAILED || 0)}</div>
                  <div className="metric-label">Failed</div>
                </div>
              </div>
            </div>

            {/* Secondary Metrics Row */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '20px' }}>
              <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 30px' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Active Worker Nodes</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 700, fontFamily: 'var(--font-title)', marginTop: '4px' }}>{dashboardStats?.activeWorkers || 0} Nodes</div>
                </div>
                <div className="worker-dot worker-active pulse-anim" style={{ width: '16px', height: '16px' }}></div>
              </div>

              <div className="card" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '20px 30px' }}>
                <div>
                  <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>Throughput (Last 24 hours)</div>
                  <div style={{ fontSize: '1.8rem', fontWeight: 700, fontFamily: 'var(--font-title)', marginTop: '4px' }}>{dashboardStats?.throughput24h || 0} Jobs</div>
                </div>
                <div style={{ fontSize: '1.8rem' }}>📈</div>
              </div>
            </div>

            {/* Recent Executions Log Feed */}
            <div className="card">
              <div className="card-title">
                <span>Recent Job Executions</span>
                <span className="btn btn-secondary btn-sm" onClick={() => {
                  api.getDashboardStats(activeProjectId).then(setDashboardStats);
                  setSuccessMsg('Dashboard stats reloaded.');
                }}>Reload</span>
              </div>
              
              <div className="table-container">
                {dashboardStats?.recentExecutions.length === 0 ? (
                  <div style={{ padding: '30px', textAlign: 'center', color: 'var(--text-muted)' }}>No recent executions found. Enqueue some jobs to see history.</div>
                ) : (
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Job Queue</th>
                        <th>Payload Context</th>
                        <th>Duration</th>
                        <th>Finished At</th>
                        <th>Execution Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dashboardStats?.recentExecutions.map((exec: any) => (
                        <tr key={exec.id} style={{ cursor: 'pointer' }} onClick={() => {
                          setSelectedJobId(exec.jobId);
                          setActiveTab('jobs');
                        }}>
                          <td><strong style={{ color: 'var(--text-main)' }}>{exec.queue}</strong></td>
                          <td><code style={{ fontSize: '0.75rem', background: 'rgba(0,0,0,0.3)', color: '#a7f3d0' }}>{exec.payload.length > 50 ? exec.payload.slice(0, 50) + '...' : exec.payload}</code></td>
                          <td>{exec.durationMs ? `${exec.durationMs}ms` : 'pending'}</td>
                          <td>{formatDateTime(exec.finishedAt || exec.startedAt)}</td>
                          <td>
                            <span className={exec.status === 'SUCCESS' ? 'badge badge-completed' : 'badge badge-failed'}>
                              {exec.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        )}

        {/* TAB 2: QUEUE CONFIGS */}
        {activeTab === 'queues' && (
          <>
            <header className="page-header">
              <div className="page-title-group">
                <h1>Queue Configurations</h1>
                <p>Manage job priorities, concurrency limits, and custom retry policies</p>
              </div>
              <button className="btn btn-primary" onClick={() => setShowCreateQueue(!showCreateQueue)}>
                {showCreateQueue ? 'Hide Creator' : 'Configure New Queue'}
              </button>
            </header>

            {/* Create Queue Config Form */}
            {showCreateQueue && (
              <form className="card" onSubmit={handleCreateQueueSubmit} style={{ animation: 'slideIn 0.3s ease-out' }}>
                <div className="card-title">Configure New Job Queue</div>
                
                <div className="form-row">
                  <div className="form-group">
                    <label>Queue Name (System Identifier)</label>
                    <input type="text" className="input-field" placeholder="e.g. email-delivery" value={newQueueName} onChange={(e) => setNewQueueName(e.target.value)} required />
                  </div>
                  <div className="form-group">
                    <label>Queue Priority (Weighting)</label>
                    <input type="number" className="input-field" min="1" max="100" value={newQueuePriority} onChange={(e) => setNewQueuePriority(Number(e.target.value))} required />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Concurrency Limit (Max Parallel Executions)</label>
                    <input type="number" className="input-field" min="1" max="100" value={newQueueConcurrency} onChange={(e) => setNewQueueConcurrency(Number(e.target.value))} required />
                  </div>
                  <div className="form-group">
                    <label>Max Retry Attempts</label>
                    <input type="number" className="input-field" min="0" max="10" value={newQueueMaxAttempts} onChange={(e) => setNewQueueMaxAttempts(Number(e.target.value))} required />
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group">
                    <label>Retry Backoff Strategy</label>
                    <select className="select-field" value={newQueueRetryStrategy} onChange={(e) => setNewQueueRetryStrategy(e.target.value)}>
                      <option value="FIXED">FIXED (Constant delay)</option>
                      <option value="LINEAR">LINEAR (Linear delay multiplier)</option>
                      <option value="EXPONENTIAL">EXPONENTIAL (Exponential factor double)</option>
                    </select>
                  </div>
                  <div className="form-group">
                    <label>Base Retry Delay (Milliseconds)</label>
                    <input type="number" className="input-field" min="100" step="100" value={newQueueRetryDelay} onChange={(e) => setNewQueueRetryDelay(Number(e.target.value))} required />
                  </div>
                </div>

                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button type="submit" className="btn btn-primary">Initialize Queue</button>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowCreateQueue(false)}>Cancel</button>
                </div>
              </form>
            )}

            {/* Queues Grid */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
              {queues.length === 0 ? (
                <div className="card" style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>No queues found for this project. Use the configure button to create one.</div>
              ) : (
                queues.map((q) => {
                  const stats = queueStatsMap[q.id] || { total: 0, active: 0, utilizationPct: 0 };
                  return (
                    <div className="card" key={q.id} style={{ opacity: q.isPaused ? 0.75 : 1 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: '16px' }}>
                        <div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                            <h2 style={{ fontFamily: 'var(--font-title)', fontWeight: 700, margin: 0 }}>{q.name}</h2>
                            <span className={q.isPaused ? 'badge badge-queued' : 'badge badge-completed'}>
                              {q.isPaused ? 'Paused' : 'Active'}
                            </span>
                          </div>
                          <div style={{ display: 'flex', gap: '16px', color: 'var(--text-muted)', fontSize: '0.8rem', marginTop: '6px' }}>
                            <span>Priority Weight: <strong>{q.priority}</strong></span>
                            <span>Max Concurrency: <strong>{q.concurrencyLimit}</strong></span>
                            <span>Retries: <strong>{q.retryMaxAttempts} attempts ({q.retryStrategy})</strong></span>
                          </div>
                        </div>

                        {/* Inline Controls */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: '16px' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Pause Queue:</span>
                            <label className="switch">
                              <input type="checkbox" checked={q.isPaused} onChange={() => handleToggleQueuePause(q.id, q.isPaused)} />
                              <span className="slider"></span>
                            </label>
                          </div>

                          <div style={{ display: 'flex', gap: '8px' }}>
                            <button className="btn btn-secondary btn-sm" onClick={() => {
                              const newLimit = prompt('Enter new concurrency limit:', String(q.concurrencyLimit));
                              const newPrio = prompt('Enter new queue priority (weight):', String(q.priority));
                              if (newLimit !== null && newPrio !== null) {
                                handleUpdateQueueConfig(q.id, Number(newLimit), Number(newPrio));
                              }
                            }}>Edit Limits</button>
                            <button className="btn btn-danger btn-sm" onClick={() => handleDeleteQueue(q.id)}>Delete</button>
                          </div>
                        </div>
                      </div>

                      {/* Queue Concurrency Utilization Bar */}
                      <div style={{ marginTop: '24px' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.8rem' }}>
                          <span style={{ color: 'var(--text-muted)' }}>Concurrency Utilization: <strong>{stats.active}</strong> of <strong>{q.concurrencyLimit}</strong> concurrent jobs running</span>
                          <span>{stats.utilizationPct}% utilized</span>
                        </div>
                        <div className="progress-container">
                          <div className="progress-fill" style={{ width: `${Math.min(stats.utilizationPct, 100)}%`, backgroundColor: q.isPaused ? 'var(--color-queued)' : (stats.utilizationPct > 80 ? 'var(--color-failed)' : 'var(--color-secondary)') }}></div>
                        </div>
                      </div>

                      {/* Status Summaries inside queue */}
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: '10px', marginTop: '16px', fontSize: '0.75rem', textAlign: 'center' }}>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>QUEUED</span>
                          <strong style={{ fontSize: '0.95rem' }}>{stats.QUEUED || 0}</strong>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>SCHEDULED</span>
                          <strong style={{ fontSize: '0.95rem' }}>{stats.SCHEDULED || 0}</strong>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>CLAIMED</span>
                          <strong style={{ fontSize: '0.95rem' }}>{stats.CLAIMED || 0}</strong>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>RUNNING</span>
                          <strong style={{ fontSize: '0.95rem' }}>{stats.RUNNING || 0}</strong>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>COMPLETED</span>
                          <strong style={{ fontSize: '0.95rem', color: 'var(--color-completed)' }}>{stats.COMPLETED || 0}</strong>
                        </div>
                        <div style={{ background: 'rgba(255,255,255,0.02)', padding: '6px', borderRadius: '4px' }}>
                          <span style={{ color: 'var(--text-muted)', display: 'block' }}>FAILED</span>
                          <strong style={{ fontSize: '0.95rem', color: 'var(--color-failed)' }}>{stats.FAILED || 0}</strong>
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </>
        )}

        {/* TAB 3: JOB EXPLORER */}
        {activeTab === 'jobs' && (
          <>
            <header className="page-header">
              <div className="page-title-group">
                <h1>Job Explorer</h1>
                <p>Inspect backgrounds jobs, review errors, and retry failed pipeline runs</p>
              </div>
            </header>

            {/* Filters panel */}
            <div className="card" style={{ display: 'flex', gap: '16px', flexWrap: 'wrap', alignItems: 'flex-end', padding: '16px 24px' }}>
              <div className="form-group" style={{ marginBottom: 0, flexGrow: 1, minWidth: '150px' }}>
                <label>Filter by Queue</label>
                <select className="select-field" value={jobFilterQueue} onChange={(e) => { setJobFilterQueue(e.target.value); setJobsPage(1); }}>
                  <option value="">All Queues</option>
                  {queues.map((q) => (
                    <option key={q.id} value={q.id}>{q.name}</option>
                  ))}
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0, flexGrow: 1, minWidth: '150px' }}>
                <label>Filter by Status</label>
                <select className="select-field" value={jobFilterStatus} onChange={(e) => { setJobFilterStatus(e.target.value); setJobsPage(1); }}>
                  <option value="">All Statuses</option>
                  <option value="QUEUED">QUEUED</option>
                  <option value="SCHEDULED">SCHEDULED</option>
                  <option value="CLAIMED">CLAIMED</option>
                  <option value="RUNNING">RUNNING</option>
                  <option value="COMPLETED">COMPLETED</option>
                  <option value="FAILED">FAILED</option>
                </select>
              </div>

              <div className="form-group" style={{ marginBottom: 0, flexGrow: 2, minWidth: '220px' }}>
                <label>Search Payload Context</label>
                <div style={{ display: 'flex', gap: '8px' }}>
                  <input type="text" className="input-field" placeholder="Search substring..." value={jobFilterSearch} onChange={(e) => setJobFilterSearch(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { setJobsPage(1); loadJobs(); } }} />
                  <button className="btn btn-secondary" onClick={() => { setJobsPage(1); loadJobs(); }}>Search</button>
                </div>
              </div>
            </div>

            {/* Jobs List Table */}
            <div className="card">
              <div className="table-container">
                {jobs.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>No jobs enqueued matching criteria. Create some jobs to run.</div>
                ) : (
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Job ID</th>
                        <th>Queue</th>
                        <th>Attempts</th>
                        <th>Status</th>
                        <th>Created At</th>
                        <th>Next Run At</th>
                        <th>Actions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {jobs.map((job) => (
                        <tr key={job.id} className={selectedJobId === job.id ? 'active' : ''} style={{ background: selectedJobId === job.id ? 'rgba(255,255,255,0.03)' : '' }}>
                          <td style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{job.id.slice(0, 8)}...</td>
                          <td><strong>{job.queue.name}</strong></td>
                          <td>{job.retryCount} / {job.maxRetries}</td>
                          <td><span className={getStatusBadgeClass(job.status)}>{job.status}</span></td>
                          <td>{formatDateTime(job.createdAt)}</td>
                          <td>{formatDateTime(job.nextRunAt)}</td>
                          <td>
                            <div style={{ display: 'flex', gap: '8px' }}>
                              <button className="btn btn-secondary btn-sm" onClick={() => setSelectedJobId(job.id)}>Details</button>
                              {job.status === 'FAILED' && (
                                <button className="btn btn-primary btn-sm" onClick={() => handleRetryJob(job.id)}>Retry</button>
                              )}
                              <button className="btn btn-danger btn-sm" onClick={() => handleDeleteJob(job.id)}>Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                )}
              </div>

              {/* Pagination footer */}
              {jobsTotalPages > 1 && (
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '20px' }}>
                  <span style={{ fontSize: '0.85rem', color: 'var(--text-muted)' }}>Showing page <strong>{jobsPage}</strong> of <strong>{jobsTotalPages}</strong> (total {jobsTotal} jobs)</span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button className="btn btn-secondary btn-sm" disabled={jobsPage === 1} onClick={() => setJobsPage(jobsPage - 1)}>Previous</button>
                    <button className="btn btn-secondary btn-sm" disabled={jobsPage === jobsTotalPages} onClick={() => setJobsPage(jobsPage + 1)}>Next</button>
                  </div>
                </div>
              )}
            </div>

            {/* Sliding Details Drawer overlay */}
            {selectedJobId && selectedJobDetails && (
              <div className="drawer-backdrop" onClick={() => setSelectedJobId(null)}>
                <div className="drawer" onClick={(e) => e.stopPropagation()}>
                  <div className="drawer-header">
                    <div className="drawer-title">Job Execution Details</div>
                    <button className="drawer-close" onClick={() => setSelectedJobId(null)}>×</button>
                  </div>

                  <div className="drawer-body">
                    {/* Status info */}
                    <div className="card" style={{ padding: '16px', background: 'rgba(0,0,0,0.2)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>JOB STATUS</div>
                          <span className={getStatusBadgeClass(selectedJobDetails.status)} style={{ marginTop: '4px' }}>
                            {selectedJobDetails.status}
                          </span>
                        </div>
                        {selectedJobDetails.status === 'FAILED' && (
                          <button className="btn btn-primary btn-sm" onClick={() => handleRetryJob(selectedJobDetails.id)}>Enqueue (Retry) Now</button>
                        )}
                      </div>
                    </div>

                    {/* Metadata grids */}
                    <div>
                      <div className="drawer-section-title">Job Metadata</div>
                      <div className="metadata-grid">
                        <div className="metadata-item">
                          <span className="metadata-label">Job UUID</span>
                          <span className="metadata-value" style={{ fontFamily: 'var(--font-mono)', fontSize: '0.8rem' }}>{selectedJobDetails.id}</span>
                        </div>
                        <div className="metadata-item">
                          <span className="metadata-label">Queue</span>
                          <span className="metadata-value">{selectedJobDetails.queue.name}</span>
                        </div>
                        <div className="metadata-item">
                          <span className="metadata-label">Priority Weight</span>
                          <span className="metadata-value">{selectedJobDetails.priority}</span>
                        </div>
                        <div className="metadata-item">
                          <span className="metadata-label">Attempts</span>
                          <span className="metadata-value">{selectedJobDetails.retryCount} / {selectedJobDetails.maxRetries}</span>
                        </div>
                        <div className="metadata-item">
                          <span className="metadata-label">Retry Strategy</span>
                          <span className="metadata-value">{selectedJobDetails.retryStrategy} ({selectedJobDetails.retryDelayMs}ms delay)</span>
                        </div>
                        <div className="metadata-item">
                          <span className="metadata-label">Created At</span>
                          <span className="metadata-value">{formatDateTime(selectedJobDetails.createdAt)}</span>
                        </div>
                        {selectedJobDetails.cronSchema && (
                          <div className="metadata-item" style={{ gridColumn: 'span 2' }}>
                            <span className="metadata-label">Recurring Cron Expression</span>
                            <span className="metadata-value" style={{ fontFamily: 'var(--font-mono)' }}>{selectedJobDetails.cronSchema}</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* JSON Payload viewer */}
                    <div>
                      <div className="drawer-section-title">Input Payload</div>
                      <pre style={{ background: '#05060b', border: '1px solid var(--border-glass)', padding: '12px', borderRadius: '8px', overflowX: 'auto', fontFamily: 'var(--font-mono)', fontSize: '0.85rem', color: '#a7f3d0', textAlign: 'left' }}>
                        {JSON.stringify(JSON.parse(selectedJobDetails.payload), null, 2)}
                      </pre>
                    </div>

                    {/* DLQ Error details */}
                    {selectedJobDetails.dlqEntries?.length > 0 && (
                      <div style={{ background: 'rgba(239, 68, 68, 0.1)', border: '1px solid rgba(239, 68, 68, 0.3)', padding: '16px', borderRadius: '8px' }}>
                        <div className="drawer-section-title" style={{ color: 'var(--color-failed)', marginBottom: '8px' }}>Dead Letter Queue (DLQ) Entry</div>
                        <p style={{ fontSize: '0.85rem', color: '#fca5a5' }}>
                          <strong>Final Error Message:</strong><br />
                          {selectedJobDetails.dlqEntries[0].finalError || 'Unknown hardware crash or timeout.'}
                        </p>
                      </div>
                    )}

                    {/* Logs terminal */}
                    <div>
                      <div className="drawer-section-title">Real-Time Execution Logs</div>
                      <div className="log-terminal">
                        {selectedJobDetails.logs.length === 0 ? (
                          <div className="log-line" style={{ color: 'var(--text-muted)' }}>No logs compiled.</div>
                        ) : (
                          selectedJobDetails.logs.map((log: any) => (
                            <div className="log-line" key={log.id}>
                              <span className="log-time">{new Date(log.timestamp).toLocaleTimeString()}</span>
                              <span className={`log-level log-level-${log.level.toLowerCase()}`}>[{log.level}]</span>
                              <span>{log.message}</span>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 4: WORKERS MONITOR */}
        {activeTab === 'workers' && (
          <>
            <header className="page-header">
              <div className="page-title-group">
                <h1>Distributed Workers Status</h1>
                <p>Monitor cluster node registration, heartbeat latencies, and claims activity</p>
              </div>
            </header>

            <div className="card">
              <div className="table-container">
                {workers.length === 0 ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: 'var(--text-muted)' }}>No registered worker nodes enqueued. Start the worker process to bind a node.</div>
                ) : (
                  <table className="custom-table">
                    <thead>
                      <tr>
                        <th>Node Name</th>
                        <th>Connection Status</th>
                        <th>Heartbeat Health</th>
                        <th>Created At</th>
                        <th>Last Alive Timer</th>
                      </tr>
                    </thead>
                    <tbody>
                      {workers.map((w) => {
                        const isHealthy = new Date(w.lastHeartbeat).getTime() > Date.now() - 30 * 1000;
                        return (
                          <tr key={w.id}>
                            <td><strong style={{ color: 'var(--text-main)', fontFamily: 'var(--font-mono)', fontSize: '0.85rem' }}>{w.name}</strong></td>
                            <td>
                              <span className={w.status === 'ACTIVE' && isHealthy ? 'badge badge-completed' : 'badge badge-failed'}>
                                {w.status === 'ACTIVE' && isHealthy ? 'ONLINE' : 'OFFLINE'}
                              </span>
                            </td>
                            <td>
                              <span style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                <span className={isHealthy ? 'worker-dot worker-active pulse-anim' : 'worker-dot worker-inactive'}></span>
                                {isHealthy ? 'Healthy active heartbeats' : 'Heartbeat Timeout exceeded'}
                              </span>
                            </td>
                            <td>{formatDateTime(w.createdAt)}</td>
                            <td>{formatDateTime(w.lastHeartbeat)}</td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                )}
              </div>
            </div>
          </>
        )}

        {/* TAB 5: CREATE/SCHEDULE JOB FORM */}
        {activeTab === 'create-job' && (
          <>
            <header className="page-header">
              <div className="page-title-group">
                <h1>Schedule New Job</h1>
                <p>Enlist immediate execution runs, delayed triggers, or recurring cron policies</p>
              </div>
            </header>

            <form className="card" onSubmit={handleCreateJobSubmit} style={{ maxWidth: '800px', alignSelf: 'flex-start', width: '100%' }}>
              <div className="card-title">Job Customization parameters</div>
              
              <div className="form-group">
                <label>Select Target Queue Config</label>
                {queues.length === 0 ? (
                  <div style={{ color: 'var(--color-failed)', fontSize: '0.85rem', marginTop: '4px' }}>⚠ No queues available. Create a queue config tab first.</div>
                ) : (
                  <select className="select-field" value={createJobQueue} onChange={(e) => setCreateJobQueue(e.target.value)} required>
                    {queues.map((q) => (
                      <option key={q.id} value={q.id}>{q.name} (Priority {q.priority})</option>
                    ))}
                  </select>
                )}
              </div>

              <div className="form-group">
                <label>JSON Input Payload</label>
                <textarea className="input-field textarea-field" rows={6} value={createJobPayload} onChange={(e) => setCreateJobPayload(e.target.value)} required></textarea>
              </div>

              <div className="form-group">
                <label>Job Priority (Weight within queue: {createJobPriority})</label>
                <input type="range" min="1" max="100" value={createJobPriority} onChange={(e) => setCreateJobPriority(Number(e.target.value))} style={{ cursor: 'pointer', accentColor: 'var(--color-primary)' }} />
              </div>

              {/* Schedule Type Selection */}
              <div className="form-group">
                <label>Execution Trigger Schedule</label>
                <div style={{ display: 'flex', gap: '16px', marginTop: '4px' }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input type="radio" checked={createJobScheduleType === 'immediate'} onChange={() => setCreateJobScheduleType('immediate')} />
                    Immediate run
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input type="radio" checked={createJobScheduleType === 'delayed'} onChange={() => setCreateJobScheduleType('delayed')} />
                    Delayed
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input type="radio" checked={createJobScheduleType === 'scheduled'} onChange={() => setCreateJobScheduleType('scheduled')} />
                    Scheduled Date
                  </label>
                  <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '0.85rem', cursor: 'pointer' }}>
                    <input type="radio" checked={createJobScheduleType === 'cron'} onChange={() => setCreateJobScheduleType('cron')} />
                    Recurring Cron
                  </label>
                </div>
              </div>

              {/* Conditional Schedule Fields */}
              {createJobScheduleType === 'delayed' && (
                <div className="form-group" style={{ animation: 'slideIn 0.2s ease-out' }}>
                  <label>Delay Duration (Milliseconds)</label>
                  <input type="number" className="input-field" min="100" step="500" value={createJobDelayMs} onChange={(e) => setCreateJobDelayMs(Number(e.target.value))} required />
                </div>
              )}

              {createJobScheduleType === 'scheduled' && (
                <div className="form-group" style={{ animation: 'slideIn 0.2s ease-out' }}>
                  <label>Scheduled Execution Datetime</label>
                  <input type="datetime-local" className="input-field" value={createJobScheduleAt} onChange={(e) => setCreateJobScheduleAt(e.target.value)} required />
                </div>
              )}

              {createJobScheduleType === 'cron' && (
                <div className="form-group" style={{ animation: 'slideIn 0.2s ease-out' }}>
                  <label>Recurring Cron Schema (expression)</label>
                  <input type="text" className="input-field" placeholder="e.g. */5 * * * *" value={createJobCron} onChange={(e) => setCreateJobCron(e.target.value)} required />
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Syntax: <code>* * * * *</code> (minute, hour, day-of-month, month, day-of-week)</span>
                </div>
              )}

              {/* Custom Retry Strategy toggle */}
              <div style={{ margin: '20px 0 10px' }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-muted)' }}>
                  <input type="checkbox" checked={customRetry} onChange={() => setCustomRetry(!customRetry)} />
                  Customize Retry Backoff Strategy (Override Queue Defaults)
                </label>
              </div>

              {customRetry && (
                <div style={{ animation: 'slideIn 0.3s ease-out', border: '1px solid var(--border-glass)', padding: '16px', borderRadius: '8px', background: 'rgba(0,0,0,0.15)', display: 'flex', flexDirection: 'column', gap: '16px', marginBottom: '20px' }}>
                  <div className="form-row">
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Max Retry Attempts</label>
                      <input type="number" className="input-field" min="0" max="10" value={createJobMaxRetries} onChange={(e) => setCreateJobMaxRetries(Number(e.target.value))} required />
                    </div>
                    <div className="form-group" style={{ marginBottom: 0 }}>
                      <label>Retry Backoff Strategy</label>
                      <select className="select-field" value={createJobRetryStrategy} onChange={(e) => setCreateJobRetryStrategy(e.target.value)}>
                        <option value="FIXED">FIXED (Constant delay)</option>
                        <option value="LINEAR">LINEAR (Linear multiplier)</option>
                        <option value="EXPONENTIAL">EXPONENTIAL (Exponential double factor)</option>
                      </select>
                    </div>
                  </div>
                  <div className="form-group" style={{ marginBottom: 0 }}>
                    <label>Base Retry Delay (Milliseconds)</label>
                    <input type="number" className="input-field" min="100" step="100" value={createJobRetryDelay} onChange={(e) => setCreateJobRetryDelay(Number(e.target.value))} required />
                  </div>
                </div>
              )}

              <button type="submit" className="btn btn-primary" style={{ marginTop: '10px' }} disabled={queues.length === 0}>
                Schedule & Dispatch Job
              </button>
            </form>
          </>
        )}

      </main>
    </div>
  );
}
