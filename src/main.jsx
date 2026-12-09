import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './styles.css';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
const TOKEN_STORAGE_KEY = 'haven_session_token';
const API = '/api/complaints';
const categories = ['Maintenance', 'Cleaning', 'Food', 'Noise', 'Wi-Fi', 'Other'];
const categoryIcons = { Maintenance: '⌁', Cleaning: '✦', Food: '◉', Noise: '♫', 'Wi-Fi': '⌁', Other: '✳' };

function getStoredToken() {
  try { return window.localStorage.getItem(TOKEN_STORAGE_KEY) || ''; } catch { return ''; }
}

function setStoredToken(token) {
  try {
    if (token) window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    else window.localStorage.removeItem(TOKEN_STORAGE_KEY);
  } catch { /* ignore storage restrictions */ }
}

async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const headers = { ...(options.headers || {}) };
  if (token && !headers.Authorization) headers.Authorization = `Bearer ${token}`;
  let response;
  try { response = await fetch(`${API_BASE_URL}${path}`, { credentials: 'include', ...options, headers }); }
  catch { throw new Error('Could not reach the hostel server. Check that it is running and try again.'); }
  const result = await response.json().catch(() => ({}));
  if (response.status === 401) setStoredToken('');
  if (!response.ok) {
    const error = new Error(result.message || 'Something went wrong. Please try again.');
    error.status = response.status;
    throw error;
  }
  return result;
}

function App() {
  const [complaints, setComplaints] = useState([]);
  const [filter, setFilter] = useState('All');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState({ message: '', success: false });
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({ studentName: '', roomNumber: '', category: '', description: '' });
  const [authenticated, setAuthenticated] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [authMode, setAuthMode] = useState('login');

  useEffect(() => {
    apiRequest('/api/auth/me')
      .then(({ user }) => { setCurrentUser(user); setForm((current) => ({ ...current, studentName: user.name })); setAuthenticated(true); return apiRequest(API); })
      .then((items) => setComplaints(items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt))))
      .catch((reason) => { if (!reason.message.toLowerCase().includes('log in') && !reason.message.toLowerCase().includes('session')) setError(reason.message); })
      .finally(() => setLoading(false));
  }, []);

  const visibleComplaints = useMemo(
    () => complaints.filter((item) => filter === 'All' || item.status === filter),
    [complaints, filter],
  );
  const counts = useMemo(() => ({
    total: complaints.length,
    pending: complaints.filter((item) => item.status === 'Pending').length,
    progress: complaints.filter((item) => item.status === 'In Progress').length,
    resolved: complaints.filter((item) => item.status === 'Resolved').length,
  }), [complaints]);

  async function changeStatus(id, status) {
    try {
      const updated = await apiRequest(`${API}/${encodeURIComponent(id)}/status`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }),
      });
      setComplaints((items) => items.map((item) => item.id === id ? updated : item));
    } catch (reason) { setFeedback({ message: reason.message, success: false }); }
  }

  async function deleteComplaint(id) {
    if (!window.confirm('Delete this complaint?')) return;
    try {
      await apiRequest(`${API}/${encodeURIComponent(id)}`, { method: 'DELETE' });
      setComplaints((items) => items.filter((item) => item.id !== id));
    } catch (reason) { setFeedback({ message: reason.message, success: false }); }
  }

  async function submitComplaint(event) {
    event.preventDefault();
    setSubmitting(true);
    setFeedback({ message: '', success: false });
    try {
      const created = await apiRequest(API, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
      });
      setComplaints((items) => [created, ...items]);
      setForm({ studentName: '', roomNumber: '', category: '', description: '' });
      setFilter('All');
      setFeedback({ message: 'Your request has been sent. Thank you!', success: true });
    } catch (reason) { setFeedback({ message: reason.message, success: false }); }
    finally { setSubmitting(false); }
  }

  function updateField(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function completeAuth(mode, credentials) {
    const { user, token } = await apiRequest(`/api/auth/${mode}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(credentials),
    });
    if (token) setStoredToken(token);
    setCurrentUser(user);
    setForm((current) => ({ ...current, studentName: user.name }));
    setAuthenticated(true);
    setLoading(true);
    setError('');
    try {
      const items = await apiRequest(API);
      setComplaints(items.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)));
    } catch (reason) { setError(reason.message); }
    finally { setLoading(false); }
  }

  async function logOut() {
    try { await apiRequest('/api/auth/logout', { method: 'POST' }); } catch { /* still return to the login screen */ }
    setStoredToken('');
    setAuthenticated(false);
    setCurrentUser(null);
    setAuthMode('login');
  }

  const date = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' }).format(new Date());

  if (!authenticated) {
    return <AuthScreen mode={authMode} onModeChange={setAuthMode} onComplete={completeAuth} />;
  }

  return <div className="app-shell">
    <aside className="sidebar">
      <a className="brand" href="#top" aria-label="Haven home"><span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 15.5 16 7l10 8.5v10H6z" /><path d="M13 25v-7h6v7M4 15l12-10 12 10" /></svg></span><span>haven<span className="brand-dot">.</span></span></a>
      <div className="side-label">YOUR SPACE</div>
      <nav aria-label="Main navigation">
        <a className="nav-link active" href="#dashboard"><span className="nav-icon">◫</span>Overview</a>
        <a className="nav-link" href="#complaints"><span className="nav-icon">▤</span>My requests <span className="nav-count">{counts.total}</span></a>
        <a className="nav-link" href="#new-complaint"><span className="nav-icon">＋</span>New request</a>
      </nav>
      <div className="sidebar-bottom">
        <div className="help-card"><span className="help-icon">✳</span><strong>A little better, together.</strong><p>Your comfort matters. Let us know if something needs attention.</p><a href="#new-complaint">Share a concern <span>↗</span></a></div>
        <div className="profile"><div className="avatar">{currentUser?.name?.[0]?.toUpperCase() || 'S'}</div><div><strong>{currentUser?.name || 'Student portal'}</strong><span>Resident access</span></div><button className="profile-logout" type="button" aria-label="Log out" onClick={logOut}>↗</button></div>
      </div>
    </aside>

    <main id="top" className="main-content">
      <header className="topbar"><div className="breadcrumbs"><span>My space</span><span className="crumb-slash">/</span><strong>Overview</strong></div><div className="topbar-right"><span className="today">{date}</span><div className="top-avatar">{currentUser?.name?.[0]?.toUpperCase() || 'S'}</div><button className="logout-button" type="button" onClick={logOut}>Log out <span>↗</span></button></div></header>

      <section className="welcome-banner" id="dashboard">
        <div className="welcome-copy"><div className="eyebrow"><span className="live-dot" /> YOUR RESIDENT SPACE</div><h1>A better stay<br />starts with being heard.</h1><p>Little things matter. Tell us what could make your hostel feel more like home.</p><a className="button button-primary" href="#new-complaint"><span>＋</span> Share a concern</a></div>
        <FeedbackIllustration />
        <span className="banner-sparkle sparkle-one">✦</span><span className="banner-sparkle sparkle-two">✳</span>
      </section>

      <section className="stats-grid" aria-label="Complaint summary">
        <StatCard icon="▤" tone="total" caption="YOUR JOURNEY" value={counts.total} label="Requests made" foot="Every note helps" />
        <StatCard icon="◷" tone="pending" caption="ON OUR RADAR" value={counts.pending} label="Awaiting review" foot="We’ve got it" />
        <StatCard icon="↗" tone="progress" caption="IN THE WORKS" value={counts.progress} label="In progress" foot="Moving along" />
        <StatCard icon="✓" tone="resolved" caption="ALL SORTED" value={counts.resolved} label="Resolved" foot="One less thing" />
      </section>

      <section className="content-grid">
        <section className="panel complaints-panel" id="complaints"><div className="panel-heading"><div><div className="section-kicker">A LITTLE PEACE OF MIND</div><h2>Your recent requests</h2></div><label className="filter-wrap"><span>⌄</span><select value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Filter complaints"><option value="All">Everything</option><option>Pending</option><option>In Progress</option><option>Resolved</option></select></label></div>
          <div className="complaint-list" aria-live="polite">
            {loading ? <div className="loading-state">Gathering your requests…</div> : error ? <EmptyState title="We couldn’t load your requests" message={error} /> : visibleComplaints.length ? visibleComplaints.map((item, index) => <ComplaintRow key={item.id} item={item} tone={`tone-${index % 5}`} onStatus={changeStatus} onDelete={deleteComplaint} />) : <EmptyState title={filter === 'All' ? 'A fresh start.' : `No ${filter.toLowerCase()} requests`} message={filter === 'All' ? 'When you reach out, your requests will find a home here.' : 'Try another filter to see your requests.'} />}
          </div>
        </section>
        <aside className="panel new-panel" id="new-complaint">
          <div className="form-heading"><span className="form-icon">&#10022;</span><div><div className="section-kicker">WE ARE ALL EARS</div><h2>Tell us what is up</h2></div></div>
          <p className="form-intro">A quick note is all it takes. Our team will take it from here.</p>
          <form onSubmit={submitComplaint}>
            <div className="form-section"><div className="form-section-heading"><span className="form-section-number">01</span><strong>Your details</strong></div><div className="field-row"><div><label htmlFor="studentName">Your name</label><input id="studentName" name="studentName" autoComplete="name" placeholder="e.g. Alex Morgan" required maxLength="80" value={form.studentName} onChange={updateField} /></div><div><label htmlFor="roomNumber">Room number</label><input id="roomNumber" name="roomNumber" placeholder="e.g. 204" required maxLength="30" value={form.roomNumber} onChange={updateField} /></div></div></div>
            <div className="form-section"><div className="form-section-heading"><span className="form-section-number">02</span><strong>What needs attention?</strong></div><label htmlFor="category">Choose a category</label><select id="category" name="category" required value={form.category} onChange={updateField}><option value="" disabled>Select a topic</option>{categories.map((category) => <option key={category}>{category}</option>)}</select><label htmlFor="description">Tell us a few details</label><textarea id="description" name="description" placeholder="What happened, and where?" rows="4" required maxLength="1000" value={form.description} onChange={updateField} /><div className="form-hint" aria-live="polite">{form.description.length} / 1000 characters</div></div>
            <button className="button button-submit" type="submit" disabled={submitting}>{submitting ? 'Sending...' : <>Send request <span>&#8594;</span></>}</button><div className={'form-feedback' + (feedback.success ? ' success' : '')} role="status">{feedback.message}</div>
          </form>
          <div className="privacy-note"><span>&#128274;</span> Your details are only shared with hostel staff.</div>
        </aside>
      </section>
      <footer>Here’s to feeling at home <span>✳</span></footer>
    </main>
  </div>;
}

function FeedbackIllustration() {
  return <div className="hero-illustration" aria-hidden="true">
    <div className="rating-card"><div className="rating-stars">★★★★★</div><div className="rating-lines"><i /><i /><i /></div><span className="rating-face">☺</span></div>
    <div className="illustration-person person-left"><i className="person-hair"/><i className="person-head"/><i className="person-body"/><i className="person-arm"/><i className="person-leg leg-one"/><i className="person-leg leg-two"/><i className="person-shoe shoe-one"/><i className="person-shoe shoe-two"/></div>
    <div className="illustration-person person-right"><i className="person-hair"/><i className="person-head"/><i className="person-body"/><i className="person-arm"/><i className="person-leg leg-one"/><i className="person-leg leg-two"/><i className="person-shoe shoe-one"/><i className="person-shoe shoe-two"/></div>
    <div className="floating-star star-a">★</div><div className="floating-star star-b">★</div><div className="floating-heart">✦</div><div className="illustration-ground" />
  </div>;
}

function AuthScreen({ mode, onModeChange, onComplete }) {
  const isSignup = mode === 'signup';
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <main className="auth-page">
    <a className="brand auth-brand" href="#top"><span className="brand-mark"><svg viewBox="0 0 32 32" aria-hidden="true"><path d="M6 15.5 16 7l10 8.5v10H6z" /><path d="M13 25v-7h6v7M4 15l12-10 12 10" /></svg></span><span>haven<span className="brand-dot">.</span></span></a>
    <div className="auth-layout"><section className="auth-art"><span className="auth-art-label">A PLACE TO FEEL AT HOME</span><h1>Good things start<br />with being heard.</h1><p>Share what matters. We’ll help make hostel life a little brighter.</p><GeometricArtwork /></section>
      <section className="auth-card"><div className="section-kicker">YOUR RESIDENT SPACE</div><h2>{isSignup ? 'Make yourself at home.' : 'Welcome back.'}</h2><p className="auth-intro">{isSignup ? 'Create your resident account to get started.' : 'Sign in to keep up with your requests.'}</p>
        <div className="auth-tabs" role="tablist" aria-label="Account access"><button type="button" className={!isSignup ? 'selected' : ''} onClick={() => onModeChange('login')}>Log in</button><button type="button" className={isSignup ? 'selected' : ''} onClick={() => onModeChange('signup')}>Sign up</button></div>
        <form onSubmit={async (event) => { event.preventDefault(); setBusy(true); setError(''); try { await onComplete(mode, { name, email, password }); } catch (reason) { setError(reason.message); if (reason.status === 409) onModeChange('login'); } finally { setBusy(false); } }}>
          {isSignup && <><label htmlFor="auth-name">Your name</label><input id="auth-name" autoComplete="name" placeholder="e.g. Alex Morgan" value={name} onChange={(event) => setName(event.target.value)} required /></>}
          <label htmlFor="auth-email">Email address</label><input id="auth-email" type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
          <label htmlFor="auth-password">Password</label><input id="auth-password" type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder="At least 8 characters" minLength="8" value={password} onChange={(event) => setPassword(event.target.value)} required />
          <div className="auth-error" role="alert">{error}</div><button className="button button-submit" type="submit" disabled={busy}>{busy ? 'One moment…' : isSignup ? 'Create account' : 'Log in'} <span>→</span></button>
        </form><p className="auth-note">Your resident details stay private and are only shared with hostel staff.</p>
      </section>
    </div><footer>Here’s to feeling at home <span>✳</span></footer>
  </main>;
}

function GeometricArtwork() {
  return <div className="auth-artwork" aria-hidden="true"><div className="art-shape art-circle"/><div className="art-shape art-diamond"/><div className="art-shape art-sun">✳</div><div className="art-note"><span>✦</span><strong>We’re listening</strong><i/><i/><i/></div><div className="art-pill">A better stay, together</div></div>;
}

function StatCard({ icon, tone, caption, value, label, foot }) {
  return <article className="stat-card"><div className="stat-top"><span className={`stat-icon icon-${tone}`}>{icon}</span><span className="stat-caption">{caption}</span></div><div className="stat-value">{value}</div><div className="stat-label">{label}</div><div className="stat-foot">{foot}</div></article>;
}

function EmptyState({ title, message }) {
  return <div className="empty-state"><div className="empty-icon">✦</div><strong>{title}</strong><p>{message}</p></div>;
}

function ComplaintRow({ item, tone, onStatus, onDelete }) {
  const date = item.createdAt ? new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(new Date(item.createdAt)) : 'Recently';
  const nextStatus = item.status === 'Pending' ? 'In Progress' : 'Resolved';
  return <article className={`complaint-item ${tone}`}><div className="complaint-art" aria-hidden="true"><i/><i/><i/></div><div className="complaint-card-top"><div className="category-icon">{categoryIcons[item.category] || '✳'}</div><span className={`status-pill status-${item.status.toLowerCase().replaceAll(' ', '-')}`}>{item.status}</span></div><div className="item-main"><div className="item-title-line"><span className="item-title">{item.category}</span></div><p className="item-description">{item.description}</p></div><div className="complaint-card-bottom"><div className="item-meta"><span>Room {item.roomNumber}</span><span>{date}</span></div><div className="item-actions">{item.status !== 'Resolved' && <button type="button" title={`Mark as ${nextStatus.toLowerCase()}`} onClick={() => onStatus(item.id, nextStatus)}>{item.status === 'Pending' ? 'Update' : 'Resolve'}</button>}<button type="button" title="Delete complaint" aria-label={`Delete ${item.category} complaint`} onClick={() => onDelete(item.id)}>×</button></div></div></article>;
}

createRoot(document.getElementById('root')).render(<React.StrictMode><App /></React.StrictMode>);
