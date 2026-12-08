import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { getInitials } from './PortalShellElements';
import '../../pages/styles/PageView.css';
import '../../pages/styles/Profile.css';

function formatShortDate(dateValue) {
  if (!dateValue) return { month: 'TBD', day: '--' };
  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) return { month: 'TBD', day: '--' };
  return {
    month: parsed.toLocaleString('en-US', { month: 'short' }).toUpperCase(),
    day: String(parsed.getDate()).padStart(2, '0'),
  };
}

export default function UserProfileView({ role = 'student' }) {
  const navigate = useNavigate();
  const isStaff = role === 'staff';
  const basePath = isStaff ? '/staff' : '/student';

  const [user, setUser] = useState({
    id: null,
    firstName: 'Alex',
    lastName: 'Rivera',
    program: 'BS Computer Science',
    email: 'alex.rivera@wmsu.edu.ph',
    idNumber: '2025-01428',
    roleLabel: isStaff ? 'Campus Staff' : 'Student',
  });

  const [activeTab, setActiveTab] = useState('overview'); // 'overview' | 'about' | 'events' | 'following'
  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({ firstName: '', lastName: '' });
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  const [followedPages, setFollowedPages] = useState([]);
  const [loadingPages, setLoadingPages] = useState(true);
  const [myEvents, setMyEvents] = useState([]);
  const [loadingEvents, setLoadingEvents] = useState(true);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    let parsedUser = {};
    if (storedUser) {
      try {
        parsedUser = JSON.parse(storedUser);
        const initialData = {
          id: parsedUser.id || parsedUser.staff_id || parsedUser.student_id || null,
          firstName: parsedUser.first_name || parsedUser.firstName || 'Alex',
          lastName: parsedUser.last_name || parsedUser.lastName || 'Rivera',
          program: parsedUser.program_name || parsedUser.course || parsedUser.program || parsedUser.department || 'BS Computer Science',
          email: parsedUser.email || 'alex.rivera@wmsu.edu.ph',
          idNumber: isStaff
            ? (parsedUser.employee_id || parsedUser.student_id || '2025-01428')
            : (parsedUser.student_id || '2025-01428'),
          roleLabel: isStaff ? 'Campus Staff' : 'Student',
        };
        setUser(initialData);
        setFormData({ firstName: initialData.firstName, lastName: initialData.lastName });
      } catch (err) {
        console.error('Failed to parse user from localStorage', err);
      }
    }

    const token = localStorage.getItem('token');
    const authHeaders = token ? { Authorization: `Bearer ${token}` } : {};

    // Fetch followed campus pages
    const fetchFollowedPages = async () => {
      try {
        const res = await fetch('/api/approved-pages', { headers: authHeaders });
        const data = await res.json();
        if (res.ok && Array.isArray(data.pages)) {
          let resolved = data.pages;
          const hasFollowState = resolved.some((p) => typeof p.is_followed === 'boolean');
          if (!hasFollowState && resolved.length > 0 && token) {
            resolved = await Promise.all(
              resolved.map(async (page) => {
                try {
                  const detailRes = await fetch(`/api/pages/${page.id}`, { headers: authHeaders });
                  if (!detailRes.ok) return page;
                  const detailData = await detailRes.json();
                  const detail = detailData.page || detailData;
                  return {
                    ...page,
                    is_followed: Boolean(detail.is_followed),
                    followers_count: detail.followers_count ?? page.followers_count ?? 0,
                  };
                } catch {
                  return page;
                }
              })
            );
          }
          setFollowedPages(resolved.filter((p) => Boolean(p.is_followed)));
        }
      } catch (err) {
        console.warn('Failed to fetch followed pages for profile:', err);
      } finally {
        setLoadingPages(false);
      }
    };

    // Fetch registered events
    const fetchMyEvents = async () => {
      try {
        const userId = isStaff
          ? (parsedUser.id || parsedUser.staff_id)
          : (parsedUser.id || parsedUser.student_id);
        if (!userId) {
          setLoadingEvents(false);
          return;
        }
        const queryParam = isStaff ? `staff_id=${userId}` : `student_id=${userId}`;
        const res = await fetch(`/users/my-events?${queryParam}`, {
          headers: {
            'Content-Type': 'application/json',
            ...authHeaders,
          },
        });
        const data = await res.json();
        if (res.ok && Array.isArray(data.events)) {
          setMyEvents(data.events);
        }
      } catch (err) {
        console.warn('Failed to fetch registered events for profile:', err);
      } finally {
        setLoadingEvents(false);
      }
    };

    fetchFollowedPages();
    fetchMyEvents();
  }, [isStaff]);

  const handleOpenEdit = () => {
    setErrorMessage('');
    setFormData({ firstName: user.firstName, lastName: user.lastName });
    setIsEditing(true);
  };

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setErrorMessage('');
    const trimmedFirst = String(formData.firstName || '').trim();
    const trimmedLast = String(formData.lastName || '').trim();
    if (!trimmedFirst || !trimmedLast) {
      setErrorMessage('First name and last name are required.');
      return;
    }

    const token = localStorage.getItem('token');
    setIsSaving(true);
    try {
      if (token) {
        const res = await fetch('/api/users/me/profile', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            firstName: trimmedFirst,
            lastName: trimmedLast,
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          setErrorMessage(data.message || 'Failed to update profile.');
          return;
        }
      }

      const nextUser = {
        ...user,
        firstName: trimmedFirst,
        lastName: trimmedLast,
      };
      setUser(nextUser);
      setIsEditing(false);

      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      const updatedUser = {
        ...storedUser,
        first_name: nextUser.firstName,
        last_name: nextUser.lastName,
      };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('storage'));

      setSaveMessage('Profile successfully updated!');
      setTimeout(() => setSaveMessage(''), 3500);
    } catch (err) {
      console.error('Failed to save user profile', err);
      setErrorMessage('Network error while updating profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const fullName = `${user.firstName} ${user.lastName}`.trim();
  const initials = useMemo(() => getInitials(fullName, isStaff ? 'CS' : 'WM'), [fullName, isStaff]);
  const idLabel = 'ID Number';

  return (
    <div className="fb-user-profile-page">
      {/* Feedback Toast Banner */}
      {saveMessage && (
        <div className="fb-profile-feedback-wrap">
          <div className="alert-success">
            <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
            <span>{saveMessage}</span>
            <button
              type="button"
              className="fb-alert-close"
              onClick={() => setSaveMessage('')}
              aria-label="Dismiss notification"
            >
              <i className="fa-solid fa-xmark" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      )}

      {/* 1. FACEBOOK-STYLE FULL-WIDTH HEADER (COVER + AVATAR + NAME + ACTIONS + TABS) */}
      <section className="fb-cover-container fb-embedded-cover fb-user-cover-section">
        <div className="fb-cover-inner">
          <div className="fb-cover-banner fb-user-cover-banner">
            <div className="fb-cover-overlay">
              <div className="fb-cover-watermark">WMSU</div>
            </div>
          </div>

          <div className="fb-header-content fb-user-header-content">
            <div className="fb-profile-block fb-user-profile-block">
              <div className="fb-avatar-box fb-user-avatar-box">
                <div className="fb-avatar-fallback">{initials}</div>
                <span className="fb-avatar-verified-dot" title="Verified WMSU Account">
                  <i className="fa-solid fa-check" aria-hidden="true"></i>
                </span>
              </div>

              <div className="fb-name-meta fb-user-name-meta">
                <div className="fb-user-title-row">
                  <h1 className="fb-page-title">{fullName}</h1>
                  <span className="fb-badge-pill">
                    <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>
                    Verified
                  </span>
                </div>

                <p className="fb-user-program-line">
                  {user.program} · Western Mindanao State University
                </p>

                <div className="fb-page-subtitle fb-user-stats-line">
                  <button
                    type="button"
                    className="fb-inline-stat-link"
                    onClick={() => setActiveTab('following')}
                  >
                    <strong>{followedPages.length}</strong> Following
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    className="fb-inline-stat-link"
                    onClick={() => setActiveTab('events')}
                  >
                    <strong>{myEvents.length}</strong> {myEvents.length === 1 ? 'Event' : 'Events'}
                  </button>
                  <span>•</span>
                  <span>{user.roleLabel}</span>
                </div>
              </div>
            </div>

            <div className="fb-actions-group fb-user-actions-group">
              <button
                type="button"
                onClick={handleOpenEdit}
                className="btn-fb btn-fb-primary"
              >
                <i className="fa-solid fa-pen" aria-hidden="true"></i>
                <span>Edit Profile</span>
              </button>
              <button
                type="button"
                onClick={() => navigate(`${basePath}/settings`)}
                className="btn-fb btn-fb-secondary"
              >
                <i className="fa-solid fa-gear" aria-hidden="true"></i>
                <span>Settings</span>
              </button>
            </div>
          </div>

          <div className="fb-tabs-divider"></div>

          <nav className="fb-tabs-nav" aria-label="Profile navigation tabs">
            <button
              type="button"
              className={`fb-tab-item ${activeTab === 'overview' ? 'active' : ''}`}
              onClick={() => setActiveTab('overview')}
            >
              <span>Overview</span>
            </button>
            <button
              type="button"
              className={`fb-tab-item ${activeTab === 'about' ? 'active' : ''}`}
              onClick={() => setActiveTab('about')}
            >
              <span>About</span>
            </button>
            <button
              type="button"
              className={`fb-tab-item ${activeTab === 'events' ? 'active' : ''}`}
              onClick={() => setActiveTab('events')}
            >
              <span>My Events</span>
              <span className="fb-tab-count">{myEvents.length}</span>
            </button>
            <button
              type="button"
              className={`fb-tab-item ${activeTab === 'following' ? 'active' : ''}`}
              onClick={() => setActiveTab('following')}
            >
              <span>Following</span>
              <span className="fb-tab-count">{followedPages.length}</span>
            </button>
          </nav>
        </div>
      </section>

      {/* 2. FACEBOOK-STYLE BODY CONTENT */}
      <main className="fb-main-container fb-embedded-main fb-user-main">
        {activeTab === 'overview' && (
          <div className="fb-user-two-col">
            {/* LEFT COLUMN: INTRO & FOLLOWING PREVIEW (CLASSIC FB PROFILE SIDEBAR) */}
            <aside className="fb-user-left-col">
              <article className="fb-card fb-intro-card">
                <h2 className="fb-card-title">Intro</h2>
                <p className="fb-intro-bio">
                  {isStaff
                    ? `Campus staff member affiliated with ${user.program} at Western Mindanao State University.`
                    : `Student enrolled in ${user.program} at Western Mindanao State University.`}
                </p>

                <ul className="fb-intro-list">
                  <li className="fb-intro-item">
                    <i className="fa-solid fa-graduation-cap" aria-hidden="true"></i>
                    <span>
                      {isStaff ? 'Department ' : 'Studies '}
                      <strong>{user.program}</strong>
                    </span>
                  </li>
                  <li className="fb-intro-item">
                    <i className="fa-solid fa-building-columns" aria-hidden="true"></i>
                    <span>
                      At <strong>Western Mindanao State University</strong>
                    </span>
                  </li>
                  <li className="fb-intro-item">
                    <i className="fa-regular fa-id-badge" aria-hidden="true"></i>
                    <span>
                      {idLabel}: <strong>{user.idNumber}</strong>
                    </span>
                  </li>
                  <li className="fb-intro-item">
                    <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                    <span className="fb-break-word">{user.email}</span>
                  </li>
                </ul>

                <button
                  type="button"
                  onClick={handleOpenEdit}
                  className="btn-fb btn-fb-secondary fb-intro-edit-btn"
                >
                  Edit Details
                </button>
              </article>

              {/* FOLLOWING MINI-GRID (LIKE FB FRIENDS CARD) */}
              <article className="fb-card fb-following-preview-card">
                <div className="fb-card-header-row">
                  <div>
                    <h2 className="fb-card-title" style={{ marginBottom: '0.15rem' }}>Following</h2>
                    <span className="fb-card-subcount">
                      {followedPages.length} {followedPages.length === 1 ? 'campus page' : 'campus pages'}
                    </span>
                  </div>
                  <button
                    type="button"
                    className="fb-see-all-link"
                    onClick={() => setActiveTab('following')}
                  >
                    See all
                  </button>
                </div>

                {loadingPages ? (
                  <p className="fb-muted-note">Loading followed pages...</p>
                ) : followedPages.length === 0 ? (
                  <div className="fb-mini-empty">
                    <p>You aren&apos;t following any campus pages yet.</p>
                    <button
                      type="button"
                      className="btn-fb btn-fb-secondary fb-btn-sm"
                      onClick={() => navigate(`${basePath}/following`)}
                    >
                      Discover Pages
                    </button>
                  </div>
                ) : (
                  <div className="fb-mini-following-grid">
                    {followedPages.slice(0, 6).map((page) => {
                      const pName = page.page_name || page.name || 'Campus Page';
                      const pImg = page.profile_image || page.avatar_url || page.logo || '';
                      return (
                        <button
                          key={page.id || page.page_id}
                          type="button"
                          className="fb-mini-page-tile"
                          onClick={() => navigate(`${basePath}/page/${page.id || page.page_id}`)}
                        >
                          <div className="fb-mini-page-thumb">
                            {pImg ? (
                              <img src={pImg} alt={pName} />
                            ) : (
                              <span>{getInitials(pName, 'WM')}</span>
                            )}
                          </div>
                          <span className="fb-mini-page-name">{pName}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </article>
            </aside>

            {/* RIGHT COLUMN: PERSONAL INFO + MY EVENTS PREVIEW */}
            <div className="fb-user-right-col">
              <article className="fb-card">
                <div className="fb-card-header-row">
                  <h2 className="fb-card-title" style={{ marginBottom: 0 }}>
                    <i className="fa-regular fa-address-card" aria-hidden="true"></i>
                    Personal Information
                  </h2>
                  <button
                    type="button"
                    className="fb-see-all-link"
                    onClick={handleOpenEdit}
                  >
                    Edit
                  </button>
                </div>

                <div className="fb-info-rows">
                  <div className="fb-info-row">
                    <div className="fb-info-icon">
                      <i className="fa-regular fa-user" aria-hidden="true"></i>
                    </div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{fullName}</span>
                      <span className="fb-info-label">Full Name</span>
                    </div>
                  </div>

                  <div className="fb-info-row">
                    <div className="fb-info-icon">
                      <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                    </div>
                    <div className="fb-info-text">
                      <span className="fb-info-value fb-break-word">{user.email}</span>
                      <span className="fb-info-label">Email Address</span>
                    </div>
                  </div>

                  <div className="fb-info-row">
                    <div className="fb-info-icon">
                      <i className="fa-regular fa-id-badge" aria-hidden="true"></i>
                    </div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{user.idNumber}</span>
                      <span className="fb-info-label">{idLabel}</span>
                    </div>
                  </div>

                  <div className="fb-info-row">
                    <div className="fb-info-icon">
                      <i className="fa-solid fa-building-columns" aria-hidden="true"></i>
                    </div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{user.program}</span>
                      <span className="fb-info-label">Program / Department</span>
                    </div>
                  </div>

                  <div className="fb-info-row">
                    <div className="fb-info-icon">
                      <i className="fa-solid fa-shield-halved" aria-hidden="true"></i>
                    </div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">Verified {user.roleLabel}</span>
                      <span className="fb-info-label">Account Status · Western Mindanao State University</span>
                    </div>
                  </div>
                </div>
              </article>

              {/* REGISTERED EVENTS PREVIEW */}
              <article className="fb-card">
                <div className="fb-card-header-row">
                  <h2 className="fb-card-title" style={{ marginBottom: 0 }}>
                    <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>
                    Registered Events
                  </h2>
                  <button
                    type="button"
                    className="fb-see-all-link"
                    onClick={() => navigate(`${basePath}/my-events`)}
                  >
                    Manage all
                  </button>
                </div>

                {loadingEvents ? (
                  <p className="fb-muted-note">Loading your events...</p>
                ) : myEvents.length === 0 ? (
                  <div className="fb-mini-empty">
                    <p>You haven&apos;t registered for any campus events yet.</p>
                    <button
                      type="button"
                      className="btn-fb btn-fb-secondary fb-btn-sm"
                      onClick={() => navigate(`${basePath}/events`)}
                    >
                      Browse Events
                    </button>
                  </div>
                ) : (
                  <div className="fb-mini-events-list" style={{ marginTop: '0.85rem' }}>
                    {myEvents.slice(0, 3).map((ev, idx) => {
                      const dateObj = formatShortDate(ev.event_date || ev.date || ev.start_date);
                      return (
                        <div key={ev.id || ev.event_id || idx} className="fb-mini-event-item">
                          <div className="fb-mini-event-datebox">
                            <span className="fb-mini-event-month">{dateObj.month}</span>
                            <span className="fb-mini-event-day">{dateObj.day}</span>
                          </div>
                          <div className="fb-mini-event-details">
                            <p className="fb-mini-event-title">{ev.title || ev.event_title || 'Campus Event'}</p>
                            <p className="fb-mini-event-sub">
                              {ev.location || ev.venue || 'WMSU Campus'}
                              {ev.page_name ? ` · ${ev.page_name}` : ''}
                            </p>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </article>
            </div>
          </div>
        )}

        {activeTab === 'about' && (
          <div className="fb-user-single-col">
            <article className="fb-card fb-about-full-card">
              <div className="fb-card-header-row">
                <h2 className="fb-card-title" style={{ marginBottom: 0 }}>
                  <i className="fa-solid fa-circle-info" aria-hidden="true"></i>
                  About {fullName}
                </h2>
                <button type="button" className="btn-fb btn-fb-secondary fb-btn-sm" onClick={handleOpenEdit}>
                  <i className="fa-solid fa-pen" aria-hidden="true"></i>
                  <span>Edit Name</span>
                </button>
              </div>

              <div className="fb-about-section-group">
                <h3 className="fb-about-group-heading">Contact &amp; Basic Info</h3>
                <div className="fb-info-rows">
                  <div className="fb-info-row">
                    <div className="fb-info-icon"><i className="fa-regular fa-user" aria-hidden="true"></i></div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{fullName}</span>
                      <span className="fb-info-label">Display Name</span>
                    </div>
                  </div>
                  <div className="fb-info-row">
                    <div className="fb-info-icon"><i className="fa-regular fa-envelope" aria-hidden="true"></i></div>
                    <div className="fb-info-text">
                      <span className="fb-info-value fb-break-word">{user.email}</span>
                      <span className="fb-info-label">Institutional Email</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="fb-about-section-group">
                <h3 className="fb-about-group-heading">University Affiliation</h3>
                <div className="fb-info-rows">
                  <div className="fb-info-row">
                    <div className="fb-info-icon"><i className="fa-solid fa-building-columns" aria-hidden="true"></i></div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">Western Mindanao State University</span>
                      <span className="fb-info-label">Institution</span>
                    </div>
                  </div>
                  <div className="fb-info-row">
                    <div className="fb-info-icon"><i className="fa-solid fa-graduation-cap" aria-hidden="true"></i></div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{user.program}</span>
                      <span className="fb-info-label">Program / Department</span>
                    </div>
                  </div>
                  <div className="fb-info-row">
                    <div className="fb-info-icon"><i className="fa-regular fa-id-badge" aria-hidden="true"></i></div>
                    <div className="fb-info-text">
                      <span className="fb-info-value">{user.idNumber}</span>
                      <span className="fb-info-label">{idLabel}</span>
                    </div>
                  </div>
                </div>
              </div>
            </article>
          </div>
        )}

        {activeTab === 'events' && (
          <div className="fb-user-single-col">
            <article className="fb-card">
              <div className="fb-card-header-row">
                <h2 className="fb-card-title" style={{ marginBottom: 0 }}>
                  <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>
                  My Registered Events ({myEvents.length})
                </h2>
                <button
                  type="button"
                  className="btn-fb btn-fb-secondary fb-btn-sm"
                  onClick={() => navigate(`${basePath}/my-events`)}
                >
                  Open My Events
                </button>
              </div>

              {loadingEvents ? (
                <p className="fb-muted-note">Loading your events...</p>
              ) : myEvents.length === 0 ? (
                <div className="fb-empty-feed" style={{ border: 'none', padding: '2.25rem 1rem' }}>
                  <i className="fa-regular fa-calendar-xmark fb-empty-icon" aria-hidden="true"></i>
                  <h4>No registered events yet</h4>
                  <p>Explore upcoming campus activities and register to see them here.</p>
                  <button
                    type="button"
                    className="btn-fb btn-fb-primary"
                    style={{ marginTop: '1rem' }}
                    onClick={() => navigate(`${basePath}/events`)}
                  >
                    Browse Events
                  </button>
                </div>
              ) : (
                <div className="fb-mini-events-list" style={{ marginTop: '1rem' }}>
                  {myEvents.map((ev, idx) => {
                    const dateObj = formatShortDate(ev.event_date || ev.date || ev.start_date);
                    return (
                      <div key={ev.id || ev.event_id || idx} className="fb-mini-event-item">
                        <div className="fb-mini-event-datebox">
                          <span className="fb-mini-event-month">{dateObj.month}</span>
                          <span className="fb-mini-event-day">{dateObj.day}</span>
                        </div>
                        <div className="fb-mini-event-details">
                          <p className="fb-mini-event-title">{ev.title || ev.event_title || 'Campus Event'}</p>
                          <p className="fb-mini-event-sub">
                            {ev.location || ev.venue || 'WMSU Campus'}
                            {ev.page_name ? ` · ${ev.page_name}` : ''}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          </div>
        )}

        {activeTab === 'following' && (
          <div className="fb-user-single-col">
            <article className="fb-card">
              <div className="fb-card-header-row">
                <h2 className="fb-card-title" style={{ marginBottom: 0 }}>
                  <i className="fa-solid fa-building-columns" aria-hidden="true"></i>
                  Following ({followedPages.length})
                </h2>
                <button
                  type="button"
                  className="btn-fb btn-fb-secondary fb-btn-sm"
                  onClick={() => navigate(`${basePath}/following`)}
                >
                  Manage Following
                </button>
              </div>

              {loadingPages ? (
                <p className="fb-muted-note">Loading followed pages...</p>
              ) : followedPages.length === 0 ? (
                <div className="fb-empty-feed" style={{ border: 'none', padding: '2.25rem 1rem' }}>
                  <i className="fa-solid fa-building-columns fb-empty-icon" aria-hidden="true"></i>
                  <h4>Not following any pages yet</h4>
                  <p>Follow departments and organizations to stay updated on campus news.</p>
                  <button
                    type="button"
                    className="btn-fb btn-fb-primary"
                    style={{ marginTop: '1rem' }}
                    onClick={() => navigate(`${basePath}/following`)}
                  >
                    Discover Pages
                  </button>
                </div>
              ) : (
                <div className="fb-following-full-grid">
                  {followedPages.map((page) => {
                    const pName = page.page_name || page.name || 'Campus Page';
                    const pCat = page.category || 'Campus Page';
                    const pImg = page.profile_image || page.avatar_url || page.logo || '';
                    return (
                      <div key={page.id || page.page_id} className="fb-following-card-row">
                        <div className="fb-following-row-avatar">
                          {pImg ? (
                            <img src={pImg} alt={pName} />
                          ) : (
                            <span>{getInitials(pName, 'WM')}</span>
                          )}
                        </div>
                        <div className="fb-following-row-meta">
                          <h4>{pName}</h4>
                          <p>{pCat}</p>
                        </div>
                        <button
                          type="button"
                          className="btn-fb btn-fb-secondary fb-btn-sm"
                          onClick={() => navigate(`${basePath}/page/${page.id || page.page_id}`)}
                        >
                          View Page
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </article>
          </div>
        )}
      </main>

      {/* 3. FACEBOOK-STYLE EDIT PROFILE MODAL */}
      {isEditing && (
        <div
          className="fb-profile-modal-backdrop"
          onClick={() => {
            if (!isSaving) setIsEditing(false);
          }}
        >
          <div
            className="fb-profile-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="fb-edit-profile-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="fb-profile-modal-header">
              <h3 id="fb-edit-profile-title">Edit Profile</h3>
              <button
                type="button"
                className="fb-modal-close-btn"
                onClick={() => setIsEditing(false)}
                disabled={isSaving}
                aria-label="Close modal"
              >
                <i className="fa-solid fa-xmark" aria-hidden="true"></i>
              </button>
            </div>

            <div className="fb-profile-modal-body">
              <div className="fb-modal-avatar-preview">
                <div className="fb-modal-avatar-circle">{initials}</div>
                <div>
                  <p className="fb-modal-preview-name">{fullName}</p>
                  <p className="fb-modal-preview-sub">{user.program}</p>
                </div>
              </div>

              {errorMessage && (
                <div className="alert-error" style={{ marginBottom: '1rem' }}>
                  <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                  <span>{errorMessage}</span>
                </div>
              )}

              <form onSubmit={handleSave} className="profile-form">
                <div className="form-grid">
                  <div className="form-group">
                    <label htmlFor="profile-first-name">
                      <i className="fa-regular fa-user" aria-hidden="true"></i>
                      First Name
                    </label>
                    <input
                      id="profile-first-name"
                      type="text"
                      name="firstName"
                      value={formData.firstName}
                      onChange={handleChange}
                      className="form-input"
                      autoFocus
                      required
                    />
                  </div>

                  <div className="form-group">
                    <label htmlFor="profile-last-name">
                      <i className="fa-regular fa-user" aria-hidden="true"></i>
                      Last Name
                    </label>
                    <input
                      id="profile-last-name"
                      type="text"
                      name="lastName"
                      value={formData.lastName}
                      onChange={handleChange}
                      className="form-input"
                      required
                    />
                  </div>
                </div>

                <p className="fb-modal-readonly-note">
                  <i className="fa-solid fa-lock" aria-hidden="true"></i>
                  Email, ID number, and program are managed by your university account administrator.
                </p>

                <div className="profile-form-actions">
                  <button
                    type="button"
                    onClick={() => {
                      setErrorMessage('');
                      setIsEditing(false);
                    }}
                    className="btn-fb btn-fb-secondary"
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-fb btn-fb-primary"
                    disabled={isSaving}
                  >
                    {isSaving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin" aria-hidden="true"></i>
                        <span>Saving...</span>
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-check" aria-hidden="true"></i>
                        <span>Save Changes</span>
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
