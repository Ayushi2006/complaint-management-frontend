import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '')
  .trim()
  .replace(/\/+$/, '');

const TOKEN_KEY = 'haven_session_token';
const API = '/api/complaints';

const CATEGORIES = [
  'Maintenance',
  'Cleaning',
  'Food',
  'Noise',
  'Wi-Fi',
  'Other',
];

const ICONS = {
  Maintenance: '⌁',
  Cleaning: '✦',
  Food: '◉',
  Noise: '♫',
  'Wi-Fi': '⌁',
  Other: '✳',
};

const STATUSES = ['Pending', 'In Progress', 'Resolved'];

function tokenGet() {
  try {
    return localStorage.getItem(TOKEN_KEY) || '';
  } catch {
    return '';
  }
}

function tokenSet(value) {
  try {
    if (value) {
      localStorage.setItem(TOKEN_KEY, value);
    } else {
      localStorage.removeItem(TOKEN_KEY);
    }
  } catch {
    // Ignore storage restrictions.
  }
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  const token = tokenGet();

  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let response;

  try {
    response = await fetch(`${API_BASE_URL}${path}`, {
      credentials: 'include',
      ...options,
      headers,
    });
  } catch {
    throw new Error(
      'Cannot reach the server. Make sure the backend is running.'
    );
  }

  const data = await response.json().catch(() => ({}));

  if (!response.ok) {
    const error = new Error(
      data.message || 'Request failed. Please try again.'
    );

    error.status = response.status;
    throw error;
  }

  return data;
}

const json = (method, body) => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

function App() {
  const [user, setUser] = useState(null);
  const [authMode, setAuthMode] = useState('student');
  const [authAction, setAuthAction] = useState('login');

  const [complaints, setComplaints] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  async function loadComplaints() {
    setLoading(true);
    setError('');

    try {
      const data = await api(API);
      setComplaints(Array.isArray(data) ? data : []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    let active = true;

    if (!tokenGet()) {
      setLoading(false);
      return () => {
        active = false;
      };
    }

    api('/api/auth/me')
      .then(({ user: current }) => {
        if (!active) return;

        setUser(current);
        return api(API);
      })
      .then((items) => {
        if (active && Array.isArray(items)) {
          setComplaints(items);
        }
      })
      .catch(() => {
        tokenSet('');

        if (active) {
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function authenticate(action, role, values) {
    const result = await api(
      `/api/auth/${action}`,
      json('POST', values)
    );

    if (result.user.role !== role) {
      tokenSet('');

      throw new Error(
        role === 'admin'
          ? 'This account is not an administrator account.'
          : 'Please use Admin Login for this account.'
      );
    }

    tokenSet(result.token);
    setUser(result.user);
    setNotice('');

    setLoading(true);

    try {
      const items = await api(API);
      setComplaints(Array.isArray(items) ? items : []);
    } finally {
      setLoading(false);
    }
  }

  async function logout() {
    try {
      await api('/api/auth/logout', {
        method: 'POST',
      });
    } catch {
      // Still clear the local session.
    }

    tokenSet('');
    setUser(null);
    setComplaints([]);
    setNotice('');
    setError('');
  }

  async function createComplaint(values) {
    const item = await api(API, json('POST', values));

    setComplaints((old) => [item, ...old]);
    setNotice('Your complaint has been submitted.');
  }

  async function editComplaint(id, values) {
    const item = await api(
      `${API}/${encodeURIComponent(id)}`,
      json('PUT', values)
    );

    setComplaints((old) =>
      old.map((complaint) =>
        complaint.id === id ? item : complaint
      )
    );

    setNotice('Complaint updated successfully.');
  }

  async function deleteComplaint(id) {
    if (!window.confirm('Are you sure you want to delete this complaint?')) {
      return;
    }

    await api(`${API}/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });

    setComplaints((old) =>
      old.filter((complaint) => complaint.id !== id)
    );

    setNotice('Complaint deleted.');
  }

  async function updateStatus(id, status) {
    const item = await api(
      `${API}/${encodeURIComponent(id)}/status`,
      json('PATCH', { status })
    );

    setComplaints((old) =>
      old.map((complaint) =>
        complaint.id === id ? item : complaint
      )
    );

    setNotice('Complaint status updated.');
  }

  async function sendReply(id, message) {
    const item = await api(
      `${API}/${encodeURIComponent(id)}/replies`,
      json('POST', { message })
    );

    setComplaints((old) =>
      old.map((complaint) =>
        complaint.id === id ? item : complaint
      )
    );

    setNotice('Reply sent to the student.');
  }

  if (!user) {
    return (
      <AuthScreen
        role={authMode}
        setRole={setAuthMode}
        action={authAction}
        setAction={setAuthAction}
        onSubmit={authenticate}
      />
    );
  }

  if (user.role === 'admin') {
    return (
      <AdminDashboard
        user={user}
        complaints={complaints}
        loading={loading}
        error={error}
        notice={notice}
        onRefresh={loadComplaints}
        onLogout={logout}
        onStatus={updateStatus}
        onDelete={deleteComplaint}
        onReply={sendReply}
      />
    );
  }

  return (
    <StudentDashboard
      user={user}
      complaints={complaints}
      loading={loading}
      error={error}
      notice={notice}
      onRefresh={loadComplaints}
      onLogout={logout}
      onCreate={createComplaint}
      onEdit={editComplaint}
      onDelete={deleteComplaint}
    />
  );
}

function Brand() {
  return (
    <a className="brand" href="#top" aria-label="Haven home">
      <span className="brand-mark">
        <svg viewBox="0 0 32 32" aria-hidden="true">
          <path d="M6 15.5 16 7l10 8.5v10H6z" />
          <path d="M13 25v-7h6v7M4 15l12-10 12 10" />
        </svg>
      </span>
      <span>
        haven<span className="brand-dot">.</span>
      </span>
    </a>
  );
}

function AuthScreen({
  role,
  setRole,
  action,
  setAction,
  onSubmit,
}) {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const isSignup = action === 'signup';

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');

    try {
      await onSubmit(
        isSignup ? 'signup' : 'login',
        role,
        {
          ...(isSignup ? { name } : {}),
          email,
          password,
        }
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-page">
      <Brand />

      <div className="auth-layout">
        <section className="auth-art">
          <span className="auth-art-label">
            A PLACE TO FEEL AT HOME
          </span>

          <h1>
            Good things start
            <br />
            with being heard.
          </h1>

          <p>
            Share what matters. We’ll help make hostel life a little brighter.
          </p>

          <GeometricArtwork />
        </section>

        <section className="auth-card">
          <div className="section-kicker">
            HOSTEL COMPLAINT PORTAL
          </div>

          <h2>
            {role === 'admin'
              ? 'Administrator access.'
              : isSignup
                ? 'Make yourself at home.'
                : 'Welcome back.'}
          </h2>

          <p className="auth-intro">
            {role === 'admin'
              ? 'Sign in to manage student complaints.'
              : isSignup
                ? 'Create your student account to get started.'
                : 'Sign in to keep up with your requests.'}
          </p>

          <div className="auth-tabs" aria-label="Choose account type">
            <button
              type="button"
              className={role === 'student' ? 'selected' : ''}
              onClick={() => {
                setRole('student');
                setAction('login');
                setError('');
              }}
            >
              Student Login
            </button>

            <button
              type="button"
              className={role === 'admin' ? 'selected' : ''}
              onClick={() => {
                setRole('admin');
                setAction('login');
                setError('');
              }}
            >
              Admin Login
            </button>
          </div>

          {role === 'student' && (
            <div className="auth-switch">
              <button
                type="button"
                className={!isSignup ? 'active' : ''}
                onClick={() => setAction('login')}
              >
                Log in
              </button>

              <button
                type="button"
                className={isSignup ? 'active' : ''}
                onClick={() => setAction('signup')}
              >
                Sign up
              </button>
            </div>
          )}

          <form onSubmit={submit}>
            {isSignup && role === 'student' && (
              <>
                <label htmlFor="auth-name">Your name</label>
                <input
                  id="auth-name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  autoComplete="name"
                  maxLength="80"
                  required
                  placeholder="Your full name"
                />
              </>
            )}

            <label htmlFor="auth-email">Email address</label>
            <input
              id="auth-email"
              type="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              autoComplete="email"
              required
              placeholder="you@example.com"
            />

            <label htmlFor="auth-password">Password</label>
            <input
              id="auth-password"
              type="password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              autoComplete={isSignup ? 'new-password' : 'current-password'}
              minLength="8"
              required
              placeholder="At least 8 characters"
            />

            <div className="auth-error" role="alert">
              {error}
            </div>

            <button
              className="button button-submit"
              type="submit"
              disabled={busy}
            >
              {busy
                ? 'Please wait…'
                : isSignup
                  ? 'Create student account'
                  : 'Sign in'}
              <span>→</span>
            </button>
          </form>

          <p className="auth-note">
            {role === 'admin'
              ? 'Admin accounts are configured by the system administrator.'
              : 'Your resident details stay private and are only shared with hostel staff.'}
          </p>
        </section>
      </div>

      <footer>
        Here’s to feeling at home <span>✳</span>
      </footer>
    </main>
  );
}

function GeometricArtwork() {
  return (
    <div className="auth-artwork" aria-hidden="true">
      <div className="art-shape art-circle" />
      <div className="art-shape art-diamond" />
      <div className="art-shape art-sun">✳</div>

      <div className="art-note">
        <span>✦</span>
        <strong>We’re listening</strong>
        <i />
        <i />
        <i />
      </div>

      <div className="art-pill">
        A better stay, together
      </div>
    </div>
  );
}

function Shell({
  user,
  admin,
  onLogout,
  children,
}) {
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <Brand />

        <div className="side-label">
          {admin ? 'ADMINISTRATION' : 'YOUR SPACE'}
        </div>

        <nav aria-label="Main navigation">
          <a className="nav-link active" href="#dashboard">
            <span className="nav-icon">◫</span>
            {admin ? 'Overview' : 'My dashboard'}
          </a>

          <a className="nav-link" href="#complaints">
            <span className="nav-icon">▤</span>
            {admin ? 'All complaints' : 'My complaints'}
          </a>

          {!admin && (
            <a className="nav-link" href="#new-complaint">
              <span className="nav-icon">＋</span>
              New complaint
            </a>
          )}
        </nav>

        <div className="sidebar-bottom">
          <div className="help-card">
            <span className="help-icon">✳</span>

            <strong>
              {admin ? 'Here to help.' : 'A little better, together.'}
            </strong>

            <p>
              {admin
                ? 'Review and resolve student concerns.'
                : 'Your comfort matters. Let us know if something needs attention.'}
            </p>
          </div>

          <div className="profile">
            <div className="avatar">
              {user.name?.[0]?.toUpperCase() || 'H'}
            </div>

            <div>
              <strong>{user.name}</strong>
              <span>
                {admin ? 'Administrator' : 'Student account'}
              </span>
            </div>

            <button
              className="profile-logout"
              onClick={onLogout}
              aria-label="Log out"
            >
              ↗
            </button>
          </div>
        </div>
      </aside>

      <main id="top" className="main-content">
        <header className="topbar">
          <div className="breadcrumbs">
            <span>Haven</span>
            <span className="crumb-slash">/</span>
            <strong>
              {admin ? 'Admin dashboard' : 'My dashboard'}
            </strong>
          </div>

          <div className="topbar-right">
            <span className="today">
              {new Intl.DateTimeFormat(undefined, {
                weekday: 'short',
                month: 'short',
                day: 'numeric',
              }).format(new Date())}
            </span>

            <div className="top-avatar">
              {user.name?.[0]?.toUpperCase() || 'H'}
            </div>

            <button className="logout-button" onClick={onLogout}>
              Log out <span>↗</span>
            </button>
          </div>
        </header>

        {children}

        <footer>
          Here’s to feeling at home <span>✳</span>
        </footer>
      </main>
    </div>
  );
}

function Stats({ complaints, admin }) {
  const counts = {
    total: complaints.length,
    pending: complaints.filter((item) => item.status === 'Pending').length,
    progress: complaints.filter((item) => item.status === 'In Progress').length,
    resolved: complaints.filter((item) => item.status === 'Resolved').length,
  };

  return (
    <section className="stats-grid" aria-label="Complaint summary">
      <StatCard
        icon="▤"
        tone="total"
        caption={admin ? 'ALL RECORDS' : 'YOUR JOURNEY'}
        value={counts.total}
        label={admin ? 'Total complaints' : 'Requests made'}
        foot={admin ? 'Across all residents' : 'Every note helps'}
      />

      <StatCard
        icon="◷"
        tone="pending"
        caption="NEEDS ATTENTION"
        value={counts.pending}
        label="Pending"
        foot="Awaiting review"
      />

      <StatCard
        icon="↗"
        tone="progress"
        caption="IN THE WORKS"
        value={counts.progress}
        label="In progress"
        foot="Moving along"
      />

      <StatCard
        icon="✓"
        tone="resolved"
        caption="ALL SORTED"
        value={counts.resolved}
        label="Resolved"
        foot="Completed requests"
      />
    </section>
  );
}

function StatCard({
  icon,
  tone,
  caption,
  value,
  label,
  foot,
}) {
  return (
    <article className="stat-card">
      <div className="stat-top">
        <span className={`stat-icon icon-${tone}`}>
          {icon}
        </span>

        <span className="stat-caption">
          {caption}
        </span>
      </div>

      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
      <div className="stat-foot">{foot}</div>
    </article>
  );
}

function Welcome({ admin, user }) {
  return (
    <section className="welcome-banner" id="dashboard">
      <div className="welcome-copy">
        <div className="eyebrow">
          <span className="live-dot" />
          {admin ? 'HOSTEL MANAGEMENT' : 'YOUR RESIDENT SPACE'}
        </div>

        <h1>
          {admin ? (
            <>
              A better hostel
              <br />
              starts with listening.
            </>
          ) : (
            <>
              A better stay
              <br />
              starts with being heard.
            </>
          )}
        </h1>

        <p>
          {admin
            ? 'Review student concerns, share updates and help resolve issues.'
            : `Welcome, ${user.name}. Keep track of your hostel requests and updates.`}
        </p>
      </div>

      <span className="banner-sparkle sparkle-one">✦</span>
      <span className="banner-sparkle sparkle-two">✳</span>
    </section>
  );
}

function Feedback({ notice, error }) {
  if (!notice && !error) return null;

  return (
    <div
      className={`global-feedback ${error ? 'error' : 'success'}`}
      role="status"
    >
      {error || notice}
    </div>
  );
}

function StudentDashboard({
  user,
  complaints,
  loading,
  error,
  notice,
  onLogout,
  onCreate,
  onEdit,
  onDelete,
}) {
  const [filter, setFilter] = useState('All');
  const [editing, setEditing] = useState(null);

  const [form, setForm] = useState({
    roomNumber: '',
    category: '',
    description: '',
  });

  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const visible = useMemo(
    () =>
      complaints.filter(
        (item) =>
          filter === 'All' || item.status === filter
      ),
    [complaints, filter]
  );

  function startEdit(item) {
    setEditing(item.id);

    setForm({
      roomNumber: item.roomNumber,
      category: item.category,
      description: item.description,
    });

    setActionError('');
  }

  async function submit(event) {
    event.preventDefault();

    setBusy(true);
    setActionError('');
    setActionNotice('');

    try {
      if (editing) {
        await onEdit(editing, form);
        setEditing(null);
        setActionNotice('Complaint updated.');
      } else {
        await onCreate(form);

        setForm({
          roomNumber: '',
          category: '',
          description: '',
        });

        setActionNotice('Complaint submitted.');
      }
    } catch (err) {
      setActionError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(id) {
    try {
      await onDelete(id);
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <Shell user={user} onLogout={onLogout}>
      <Welcome user={user} />

      <Stats complaints={complaints} />

      <Feedback
        notice={actionNotice || notice}
        error={actionError || error}
      />

      <section className="content-grid student-grid">
        <section className="panel complaints-panel" id="complaints">
          <div className="panel-heading">
            <div>
              <div className="section-kicker">
                YOUR HOSTEL REQUESTS
              </div>

              <h2>Your complaints</h2>
            </div>

            <label className="filter-wrap">
              <span>⌄</span>

              <select
                value={filter}
                onChange={(event) => setFilter(event.target.value)}
              >
                <option>All</option>
                {STATUSES.map((status) => (
                  <option key={status}>{status}</option>
                ))}
              </select>
            </label>
          </div>

          <div className="complaint-list">
            {loading ? (
              <div className="loading-state">
                Loading complaints…
              </div>
            ) : error ? (
              <Empty
                title="Could not load complaints"
                message={error}
              />
            ) : visible.length ? (
              visible.map((item, index) => (
                <StudentComplaint
                  key={item.id}
                  item={item}
                  tone={`tone-${index % 5}`}
                  onEdit={startEdit}
                  onDelete={remove}
                />
              ))
            ) : (
              <Empty
                title="Nothing here yet."
                message="Your complaints and their latest updates will appear here."
              />
            )}
          </div>
        </section>

        <aside className="panel new-panel" id="new-complaint">
          <div className="form-heading">
            <span className="form-icon">✦</span>

            <div>
              <div className="section-kicker">
                {editing ? 'UPDATE YOUR REQUEST' : 'WE ARE ALL EARS'}
              </div>

              <h2>
                {editing ? 'Edit complaint' : 'Raise a complaint'}
              </h2>
            </div>
          </div>

          <p className="form-intro">
            {editing
              ? 'Update the details of your complaint below.'
              : 'Tell the hostel team what needs attention.'}
          </p>

          <form onSubmit={submit}>
            <div className="form-section">
              <div className="form-section-heading">
                <span className="form-section-number">01</span>
                <strong>Your room</strong>
              </div>

              <label htmlFor="roomNumber">Room number</label>

              <input
                id="roomNumber"
                value={form.roomNumber}
                maxLength="30"
                required
                placeholder="e.g. 204"
                onChange={(event) =>
                  setForm({
                    ...form,
                    roomNumber: event.target.value,
                  })
                }
              />
            </div>

            <div className="form-section">
              <div className="form-section-heading">
                <span className="form-section-number">02</span>
                <strong>What needs attention?</strong>
              </div>

              <label htmlFor="category">Category</label>

              <select
                id="category"
                required
                value={form.category}
                onChange={(event) =>
                  setForm({
                    ...form,
                    category: event.target.value,
                  })
                }
              >
                <option value="">Choose a category</option>

                {CATEGORIES.map((category) => (
                  <option key={category}>{category}</option>
                ))}
              </select>

              <label htmlFor="description">Description</label>

              <textarea
                id="description"
                required
                maxLength="1000"
                rows="4"
                value={form.description}
                placeholder="Describe the issue…"
                onChange={(event) =>
                  setForm({
                    ...form,
                    description: event.target.value,
                  })
                }
              />

              <div className="form-hint">
                {form.description.length}/1000 characters
              </div>
            </div>

            <button
              className="button button-submit"
              disabled={busy}
            >
              {busy
                ? 'Saving…'
                : editing
                  ? 'Save changes →'
                  : 'Submit complaint →'}
            </button>

            {editing && (
              <button
                type="button"
                className="secondary-button"
                onClick={() => {
                  setEditing(null);
                  setForm({
                    roomNumber: '',
                    category: '',
                    description: '',
                  });
                }}
              >
                Cancel edit
              </button>
            )}

            <div className="form-feedback" role="alert">
              {actionError}
            </div>
          </form>

          <div className="privacy-note">
            🔒 Only hostel staff can view your complaint.
          </div>
        </aside>
      </section>
    </Shell>
  );
}

function StudentComplaint({
  item,
  tone,
  onEdit,
  onDelete,
}) {
  return (
    <article className={`complaint-item ${tone}`}>
      <div className="complaint-card-top">
        <div className="category-icon">
          {ICONS[item.category] || '✳'}
        </div>

        <Status status={item.status} />
      </div>

      <div className="item-main">
        <div className="item-title-line">
          <span className="item-title">{item.category}</span>
        </div>

        <p className="item-description">
          {item.description}
        </p>
      </div>

      <div className="complaint-card-bottom">
        <div className="item-meta">
          <span>Room {item.roomNumber}</span>
          <span>{formatDate(item.createdAt)}</span>
        </div>

        <div className="item-actions">
          <button onClick={() => onEdit(item)}>
            Edit
          </button>

          <button
            onClick={() => onDelete(item.id)}
            aria-label="Delete complaint"
          >
            Delete
          </button>
        </div>
      </div>

      {(item.replies || []).length > 0 && (
        <div className="reply-list">
          <strong>Admin replies</strong>

          {item.replies.map((reply, index) => (
            <p key={index}>
              <b>{reply.adminName || 'Hostel admin'}:</b>{' '}
              {reply.message}

              <small>{formatDate(reply.createdAt)}</small>
            </p>
          ))}
        </div>
      )}
    </article>
  );
}

function AdminDashboard({
  user,
  complaints,
  loading,
  error,
  notice,
  onLogout,
  onStatus,
  onDelete,
  onReply,
}) {
  const [filter, setFilter] = useState('All');
  const [search, setSearch] = useState('');

  const [replyFor, setReplyFor] = useState('');
  const [replyText, setReplyText] = useState('');

  const [actionError, setActionError] = useState('');
  const [actionNotice, setActionNotice] = useState('');

  const visible = useMemo(
    () =>
      complaints.filter((item) => {
        const matchesStatus =
          filter === 'All' || item.status === filter;

        const searchText = [
          item.studentName,
          item.roomNumber,
          item.category,
          item.description,
        ]
          .join(' ')
          .toLowerCase();

        return (
          matchesStatus &&
          searchText.includes(search.toLowerCase())
        );
      }),
    [complaints, filter, search]
  );

  async function status(id, value) {
    try {
      await onStatus(id, value);
      setActionNotice('Complaint status updated.');
      setActionError('');
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function remove(id) {
    if (!window.confirm('Delete this complaint permanently?')) {
      return;
    }

    try {
      await onDelete(id);
      setActionNotice('Complaint deleted.');
      setActionError('');
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function reply(id) {
    if (!replyText.trim()) return;

    try {
      await onReply(id, replyText);

      setReplyFor('');
      setReplyText('');
      setActionNotice('Reply sent.');
      setActionError('');
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <Shell user={user} admin onLogout={onLogout}>
      <Welcome admin user={user} />

      <Stats complaints={complaints} admin />

      <Feedback
        notice={actionNotice || notice}
        error={actionError || error}
      />

      <section className="panel admin-panel" id="complaints">
        <div className="panel-heading admin-heading">
          <div>
            <div className="section-kicker">
              HOSTEL OPERATIONS
            </div>

            <h2>All student complaints</h2>

            <p className="form-intro">
              Review submissions from every registered student account.
            </p>
          </div>

          <label className="filter-wrap">
            <span>⌄</span>

            <select
              value={filter}
              onChange={(event) => setFilter(event.target.value)}
            >
              <option>All</option>

              {STATUSES.map((status) => (
                <option key={status}>{status}</option>
              ))}
            </select>
          </label>
        </div>

        <div className="admin-tools">
          <input
            aria-label="Search complaints"
            placeholder="Search student, room or category…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <span>{visible.length} result(s)</span>
        </div>

        {loading ? (
          <div className="loading-state">
            Loading all complaints…
          </div>
        ) : error ? (
          <Empty
            title="Could not load complaints"
            message={error}
          />
        ) : visible.length ? (
          <div className="admin-complaint-list">
            {visible.map((item) => (
              <article className="admin-complaint" key={item.id}>
                <div className="admin-complaint-head">
                  <div>
                    <div className="section-kicker">
                      {item.category.toUpperCase()}
                    </div>

                    <h3>{item.studentName}</h3>

                    <p>
                      Room {item.roomNumber} ·{' '}
                      {formatDate(item.createdAt)}
                    </p>
                  </div>

                  <Status status={item.status} />
                </div>

                <p className="admin-description">
                  {item.description}
                </p>

                <div className="admin-controls">
                  <label>
                    Status

                    <select
                      value={item.status}
                      onChange={(event) =>
                        status(item.id, event.target.value)
                      }
                    >
                      {STATUSES.map((value) => (
                        <option key={value}>{value}</option>
                      ))}
                    </select>
                  </label>

                  <button
                    className="danger-button"
                    onClick={() => remove(item.id)}
                  >
                    Delete
                  </button>
                </div>

                <div className="admin-replies">
                  <strong>
                    Replies ({(item.replies || []).length})
                  </strong>

                  {(item.replies || []).map((reply, index) => (
                    <p key={index}>
                      {reply.message}

                      <small>
                        {reply.adminName} · {formatDate(reply.createdAt)}
                      </small>
                    </p>
                  ))}

                  {replyFor === item.id ? (
                    <div className="reply-compose">
                      <textarea
                        rows="2"
                        maxLength="1000"
                        value={replyText}
                        onChange={(event) =>
                          setReplyText(event.target.value)
                        }
                        placeholder="Write a reply to the student…"
                      />

                      <div>
                        <button
                          className="button button-submit"
                          onClick={() => reply(item.id)}
                        >
                          Send reply
                        </button>

                        <button
                          className="secondary-button"
                          onClick={() => {
                            setReplyFor('');
                            setReplyText('');
                          }}
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      className="reply-button"
                      onClick={() => {
                        setReplyFor(item.id);
                        setReplyText('');
                      }}
                    >
                      ＋ Reply to student
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title="No complaints found"
            message="New student complaints will appear here."
          />
        )}
      </section>
    </Shell>
  );
}

function Status({ status }) {
  const safeStatus = status || 'Pending';

  return (
    <span
      className={`status-pill status-${safeStatus
        .toLowerCase()
        .replaceAll(' ', '-')}`}
    >
      {safeStatus}
    </span>
  );
}

function Empty({ title, message }) {
  return (
    <div className="empty-state">
      <div className="empty-icon">✦</div>
      <strong>{title}</strong>
      <p>{message}</p>
    </div>
  );
}

function formatDate(value) {
  if (!value) return 'Recently';

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return 'Recently';
  }

  return new Intl.DateTimeFormat(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(date);
}

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);