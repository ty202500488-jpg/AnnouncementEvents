import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import DashboardLayout from '../../assets/components/DashboardLayout';
import { performSecureLogout } from '../../assets/components/ProtectedRoute';
import { getInitials } from '../../assets/components/PortalShellElements';
import Following from './Following';
import '../styles/StudentDashboard.css';
import '../styles/Profile.css';
import '../styles/Settings.css';
import '../styles/MyPageSettings.css';

const STUDENT_NAV_GROUPS = [
  {
    group: 'Account',
    items: [
      {
        id: 'account',
        label: 'Account',
        sub: 'Verified student credentials',
        icon: 'fa-solid fa-user-graduate',
        keywords: 'account profile name student id email institutional verified',
      },
      {
        id: 'security',
        label: 'Password & Security',
        sub: 'Password, activity & recovery',
        icon: 'fa-solid fa-shield-halved',
        keywords: 'security password change login session recovery forgot',
      },
    ],
  },
  {
    group: 'Preferences',
    items: [
      {
        id: 'notifications',
        label: 'Notifications',
        sub: 'Announcements & event alerts',
        icon: 'fa-solid fa-bell',
        keywords: 'notifications alerts announcements college department events reminders registration followed',
      },
      {
        id: 'following',
        label: 'Following',
        sub: 'Followed campus & department pages',
        icon: 'fa-solid fa-building-columns',
        keywords: 'following pages department college organizations unfollow follow',
      },
    ],
  },
  {
    group: 'Help & control',
    items: [
      {
        id: 'about',
        label: 'Support & Status',
        sub: 'FAQs, helpdesk & account control',
        icon: 'fa-solid fa-circle-question',
        keywords: 'support help faq bug issue report about logout deactivate account control',
      },
    ],
  },
];

const STUDENT_NOTIFICATION_GROUPS = [
  {
    title: 'Announcements & Pages',
    subtitle: 'Choose which campus bulletins and followed pages notify you.',
    items: [
      {
        id: 'universityAnnouncements',
        icon: 'fa-solid fa-building-columns',
        crimson: true,
        title: 'University Announcements',
        desc: 'Newly published university-wide announcements',
      },
      {
        id: 'collegeAnnouncements',
        icon: 'fa-solid fa-graduation-cap',
        crimson: true,
        title: 'College Announcements',
        desc: 'Announcements relevant to your college',
      },
      {
        id: 'departmentAnnouncements',
        icon: 'fa-solid fa-sitemap',
        title: 'Department Announcements',
        desc: 'Department-specific circulars and updates',
      },
      {
        id: 'followedPages',
        icon: 'fa-solid fa-bookmark',
        title: 'Followed Pages',
        desc: 'New announcements and events from followed pages',
      },
    ],
  },
  {
    title: 'Events & Registrations',
    subtitle: 'Stay updated on campus events, schedules, and registration status.',
    items: [
      {
        id: 'upcomingEvents',
        icon: 'fa-solid fa-calendar-days',
        crimson: true,
        title: 'Upcoming Events',
        desc: 'Newly published campus events',
      },
      {
        id: 'eventReminders',
        icon: 'fa-solid fa-clock',
        title: 'Event Reminders',
        desc: 'Reminders for events you registered for',
      },
      {
        id: 'eventUpdates',
        icon: 'fa-solid fa-pen-to-square',
        title: 'Event Updates',
        desc: 'Changes to schedules, venues, or details of registered events',
      },
      {
        id: 'registrationUpdates',
        icon: 'fa-solid fa-ticket',
        title: 'Registration Updates',
        desc: 'Registration confirmations and status updates',
      },
    ],
  },
];

export default function Settings() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState(() => {
    const tabParam = new URLSearchParams(window.location.search).get('tab');
    if (tabParam === 'support' || tabParam === 'about') return 'about';
    return ['account', 'notifications', 'security'].includes(tabParam) ? tabParam : 'account';
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState({ success: '', error: '' });

  // Read-only student profile
  const [profile, setProfile] = useState({
    firstName: 'AL',
    middleName: 'M.',
    lastName: 'Kamlon',
    studentId: '2023-01458',
    email: 'ty202501626@wmsu.edu.ph',
    accountStatus: 'Active',
    lastLogin: 'Oct 30, 2026, 09:15 AM',
  });

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setProfile((prev) => ({
          ...prev,
          firstName: parsed.first_name || parsed.firstName || prev.firstName,
          middleName: parsed.middle_name ?? parsed.middleName ?? '',
          lastName: parsed.last_name || parsed.lastName || prev.lastName,
          email: parsed.email || prev.email,
          studentId: parsed.student_id || prev.studentId,
        }));
      } catch (err) {
        console.error('Failed to parse user profile', err);
      }
    }
  }, []);

  // 8 Required Student Notification Channels
  const [notifications, setNotifications] = useState({
    universityAnnouncements: true,
    collegeAnnouncements: true,
    departmentAnnouncements: true,
    followedPages: true,
    upcomingEvents: true,
    eventReminders: true,
    eventUpdates: true,
    registrationUpdates: true,
  });
  const [savedNotifications, setSavedNotifications] = useState(null);
  const [loadingPreferences, setLoadingPreferences] = useState(true);
  const [isSavingNotifications, setIsSavingNotifications] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) {
      setLoadingPreferences(false);
      return;
    }

    let cancelled = false;
    fetch('/api/users/notifications/preferences', {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(async (res) => {
        const data = await res.json();
        if (!cancelled && res.ok && data.preferences) {
          setNotifications((prev) => {
            const merged = { ...prev, ...data.preferences };
            setSavedNotifications(merged);
            return merged;
          });
        }
      })
      .catch((err) => console.warn('Failed to fetch notification preferences:', err))
      .finally(() => {
        if (!cancelled) setLoadingPreferences(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Security Form State
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: '',
  });
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  // Support State
  const [expandedFaq, setExpandedFaq] = useState(null);
  const [supportForm, setSupportForm] = useState({
    category: 'Technical Bug',
    subject: '',
    description: '',
  });
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);

  // Deactivation Modal
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState('');
  const [isSubmittingDeactivation, setIsSubmittingDeactivation] = useState(false);

  const showToast = (success, error = '') => {
    setFeedback({ success, error });
    setTimeout(() => setFeedback({ success: '', error: '' }), 4000);
  };

  const filteredNavGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return STUDENT_NAV_GROUPS;
    return STUDENT_NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q) ||
          item.keywords.includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [searchTerm]);

  const isNotificationsDirty =
    savedNotifications !== null &&
    JSON.stringify(notifications) !== JSON.stringify(savedNotifications);

  const handleToggle = (key) => {
    setNotifications((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleSaveNotifications = async () => {
    const token = localStorage.getItem('token');
    if (!token) {
      showToast('', 'Please sign in again to save notification preferences.');
      return;
    }
    setIsSavingNotifications(true);
    try {
      const res = await fetch('/api/users/notifications/preferences', {
        method: 'PUT',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ preferences: notifications }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save notification preferences.');
      }
      const nextPrefs = data.preferences ? { ...notifications, ...data.preferences } : { ...notifications };
      setNotifications(nextPrefs);
      setSavedNotifications(nextPrefs);
      showToast('Notification preferences saved successfully!');
    } catch (err) {
      showToast('', err.message || 'Unable to save notification preferences.');
    } finally {
      setIsSavingNotifications(false);
    }
  };

  const handlePasswordSubmit = async (e) => {
    e.preventDefault();
    if (!passwordForm.currentPassword) {
      showToast('', 'Current password is required.');
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      showToast('', 'New password and confirmation do not match.');
      return;
    }
    if (passwordForm.newPassword.length < 8) {
      showToast('', 'Password must be at least 8 characters long.');
      return;
    }

    const token = localStorage.getItem('token');
    if (!token) {
      showToast('', 'Please sign in again to change your password.');
      return;
    }

    setIsChangingPassword(true);
    try {
      const res = await fetch('/api/users/change-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          currentPassword: passwordForm.currentPassword,
          newPassword: passwordForm.newPassword,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to change password.');
      }
      if (data.token) {
        localStorage.setItem('token', data.token);
      }
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      showToast(data.message || 'Password changed successfully.');
    } catch (err) {
      showToast('', err.message || 'Unable to change password.');
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleSupportSubmit = async (e) => {
    e.preventDefault();
    if (!supportForm.subject.trim() || !supportForm.description.trim()) {
      showToast('', 'Please complete all required fields.');
      return;
    }
    setIsSubmittingSupport(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/users/support-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          category: supportForm.category,
          description: `[${supportForm.subject.trim()}] ${supportForm.description.trim()}`,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('', data.message || 'Failed to submit technical issue.');
        return;
      }
      setSupportForm({ category: 'Technical Bug', subject: '', description: '' });
      showToast(data.message || 'Technical issue submitted. Campus IT will review your ticket.');
    } catch {
      showToast('', 'Network error submitting technical issue.');
    } finally {
      setIsSubmittingSupport(false);
    }
  };

  const handleLogout = async () => {
    if (window.confirm('Are you sure you want to log out of your session?')) {
      await performSecureLogout();
      window.location.href = '/auth';
    }
  };

  const handleDeactivateSubmit = async (e) => {
    e.preventDefault();
    if (!deactivationReason.trim()) {
      showToast('', 'Please state a reason for deactivation.');
      return;
    }
    setIsSubmittingDeactivation(true);
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/users/deactivation-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reason: deactivationReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('', data.message || 'Failed to submit deactivation request.');
        return;
      }
      setShowDeactivateModal(false);
      setDeactivationReason('');
      showToast(data.message || 'Deactivation request submitted for administrative review.');
    } catch {
      showToast('', 'Network error submitting deactivation request.');
    } finally {
      setIsSubmittingDeactivation(false);
    }
  };

  const faqs = [
    {
      q: 'How do I change my password?',
      a: 'Go to Password & Security, enter your current password, and type a new password with at least 8 characters.',
    },
    {
      q: 'Why are official student details read-only?',
      a: 'Your name, student ID, and WMSU email are verified institutional records managed by university administrators.',
    },
    {
      q: 'Why can I not turn off emergency announcements?',
      a: 'Mandatory university safety directives and emergency alerts cannot be disabled.',
    },
    {
      q: 'How do I register for events?',
      a: 'Open the Events tab on the sidebar, choose an event, and submit registration. Confirmations appear in Registration Updates.',
    },
  ];

  const fullName = [profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(' ');
  const userInitials = getInitials(`${profile.firstName} ${profile.lastName}`, 'ST');

  return (
    <DashboardLayout activePage="settings" hideRightSidebar hideLeftSidebar>
      <div className="fb-settings-page">
        {/* ==================== LEFT FACEBOOK-STYLE SETTINGS RAIL ==================== */}
        <aside className="fb-settings-rail" aria-label="Student settings navigation">
          <div className="fb-settings-rail-header">
            <button
              type="button"
              className="fb-settings-back-btn"
              onClick={() => navigate('/student/dashboard')}
              aria-label="Back to student dashboard"
              title="Back to Home"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            </button>
            <h2 className="fb-settings-rail-title">Settings &amp; privacy</h2>
          </div>

          <div className="fb-settings-search">
            <i className="fa-solid fa-magnifying-glass fb-settings-search-icon" aria-hidden="true"></i>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search settings"
              aria-label="Search student settings"
            />
            {searchTerm && (
              <button
                type="button"
                className="fb-settings-search-clear"
                onClick={() => setSearchTerm('')}
                aria-label="Clear settings search"
              >
                <i className="fa-solid fa-xmark"></i>
              </button>
            )}
          </div>

          <button
            type="button"
            className="fb-settings-page-card"
            onClick={() => setActiveTab('account')}
          >
            <span className="fb-settings-page-avatar" aria-hidden="true">
              {userInitials}
            </span>
            <span className="fb-settings-page-meta">
              <span className="fb-settings-page-name">{fullName}</span>
              <span className="fb-settings-page-cat">Student &bull; {profile.studentId}</span>
            </span>
          </button>

          <nav className="fb-settings-nav-groups">
            {filteredNavGroups.length === 0 ? (
              <div className="fb-settings-empty-search">
                No settings match &ldquo;{searchTerm}&rdquo;.
              </div>
            ) : (
              filteredNavGroups.map((group) => (
                <div key={group.group} className="fb-settings-nav-group">
                  <span className="fb-settings-group-label">{group.group}</span>
                  {group.items.map((item) => {
                    const isActive = activeTab === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        className={`fb-settings-nav-item ${isActive ? 'active' : ''}`}
                        onClick={() => setActiveTab(item.id)}
                        aria-current={isActive ? 'page' : undefined}
                      >
                        <span className="fb-settings-nav-icon" aria-hidden="true">
                          <i className={item.icon}></i>
                        </span>
                        <span className="fb-settings-nav-copy">
                          <span className="fb-settings-nav-label">{item.label}</span>
                          <span className="fb-settings-nav-sub">{item.sub}</span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ))
            )}
          </nav>
        </aside>

        {/* ==================== RIGHT SETTINGS DETAIL WORKSPACE ==================== */}
        <main className="fb-settings-main">
          <div className="fb-settings-content">
            {feedback.success && (
              <div className="fb-settings-toast fb-settings-toast--success" role="status">
                <i className="fa-solid fa-circle-check"></i>
                <span>{feedback.success}</span>
              </div>
            )}
            {feedback.error && (
              <div className="fb-settings-toast fb-settings-toast--error" role="alert">
                <i className="fa-solid fa-circle-exclamation"></i>
                <span>{feedback.error}</span>
              </div>
            )}

            {/* TAB 1: ACCOUNT */}
            {activeTab === 'account' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Account</h1>
                  <p>View your official registered student credentials managed by Western Mindanao State University.</p>
                </header>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Personal Details</h2>
                    <p>Official institutional records are verified and read-only.</p>
                  </div>

                  <div className="fb-settings-owner-row">
                    <div className="fb-settings-owner-avatar" aria-hidden="true">
                      <i className="fa-solid fa-user-graduate"></i>
                    </div>
                    <div className="fb-settings-owner-meta">
                      <div className="fb-settings-owner-name-row">
                        <h3>{fullName}</h3>
                        <span className="fb-settings-status-pill">Verified Record</span>
                      </div>
                      <p>{profile.email}</p>
                    </div>
                  </div>

                  <div className="fb-settings-meta-grid fb-settings-meta-grid--bordered">
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">First Name</span>
                      <span className="fb-settings-meta-value">{profile.firstName}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Middle Name</span>
                      <span className="fb-settings-meta-value">{profile.middleName}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Last Name</span>
                      <span className="fb-settings-meta-value">{profile.lastName}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Student ID</span>
                      <span className="fb-settings-meta-value is-mono">{profile.studentId}</span>
                    </div>
                    <div className="fb-settings-meta-cell is-full">
                      <span className="fb-settings-meta-label">WMSU Institutional Email</span>
                      <span className="fb-settings-meta-value">{profile.email}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 2B: FOLLOWING */}
            {activeTab === 'following' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Following</h1>
                  <p>Manage the campus, college, and organization pages you follow.</p>
                </header>
                <Following role="student" embedded />
              </>
            )}

            {/* TAB 2: NOTIFICATIONS */}
            {activeTab === 'notifications' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Notifications</h1>
                  <p>Manage how you receive announcements, event updates, and campus alerts.</p>
                </header>

                {STUDENT_NOTIFICATION_GROUPS.map((group, idx) => (
                  <div key={group.title} className="fb-settings-card">
                    <div className="fb-settings-card-header">
                      <h2>{group.title}</h2>
                      <p>{group.subtitle}</p>
                    </div>
                    <div className="fb-settings-list">
                      {group.items.map((item) => (
                        <div key={item.id} className="fb-settings-list-row">
                          <div className="fb-settings-list-left">
                            <span
                              className={`fb-settings-row-icon ${item.crimson ? 'fb-settings-row-icon--crimson' : ''}`}
                              aria-hidden="true"
                            >
                              <i className={item.icon}></i>
                            </span>
                            <div className="fb-settings-row-text">
                              <h3>{item.title}</h3>
                              <p>{item.desc}</p>
                            </div>
                          </div>
                          <label className="lp-toggle-switch">
                            <input
                              type="checkbox"
                              checked={notifications[item.id]}
                              onChange={() => handleToggle(item.id)}
                            />
                            <span className="lp-toggle-slider"></span>
                          </label>
                        </div>
                      ))}
                    </div>

                    {idx === STUDENT_NOTIFICATION_GROUPS.length - 1 && (
                      <div className="fb-settings-card-footer">
                        <span className={`fb-settings-dirty-note ${isNotificationsDirty ? 'is-dirty' : ''}`}>
                          <i
                            className={
                              isNotificationsDirty ? 'fa-solid fa-circle-dot' : 'fa-solid fa-circle-check'
                            }
                          ></i>
                          {isNotificationsDirty ? 'You have unsaved preference changes' : 'Preferences up to date'}
                        </span>
                        <div className="fb-settings-footer-actions">
                          <button
                            type="button"
                            className="fb-btn-primary"
                            onClick={handleSaveNotifications}
                            disabled={isSavingNotifications || loadingPreferences}
                          >
                            {isSavingNotifications
                              ? 'Saving...'
                              : loadingPreferences
                                ? 'Loading...'
                                : 'Save Preferences'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </>
            )}

            {/* TAB 3: PASSWORD & SECURITY */}
            {activeTab === 'security' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Password &amp; Security</h1>
                  <p>Update your account password, review session status, and manage account recovery.</p>
                </header>

                <form onSubmit={handlePasswordSubmit} className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Change Password</h2>
                    <p>Use a strong password with at least 8 characters to keep your student account secure.</p>
                  </div>

                  <div className="fb-settings-form-rows">
                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-current-pw">Current Password</label>
                        <span>Verify your existing password.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <div className="fb-settings-password-wrap">
                          <input
                            id="student-current-pw"
                            type={showCurrentPassword ? 'text' : 'password'}
                            value={passwordForm.currentPassword}
                            onChange={(e) =>
                              setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                            }
                            placeholder="Enter current password"
                            required
                          />
                          <button
                            type="button"
                            className="fb-settings-eye-btn"
                            onClick={() => setShowCurrentPassword(!showCurrentPassword)}
                            aria-label="Toggle current password visibility"
                          >
                            <i className={`fa-solid ${showCurrentPassword ? 'fa-eye' : 'fa-eye-slash'}`}></i>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-new-pw">New Password</label>
                        <span>Minimum of 8 characters.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <div className="fb-settings-password-wrap">
                          <input
                            id="student-new-pw"
                            type={showNewPassword ? 'text' : 'password'}
                            value={passwordForm.newPassword}
                            onChange={(e) =>
                              setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                            }
                            placeholder="At least 8 characters"
                            required
                          />
                          <button
                            type="button"
                            className="fb-settings-eye-btn"
                            onClick={() => setShowNewPassword(!showNewPassword)}
                            aria-label="Toggle new password visibility"
                          >
                            <i className={`fa-solid ${showNewPassword ? 'fa-eye' : 'fa-eye-slash'}`}></i>
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-confirm-pw">Confirm New Password</label>
                        <span>Re-enter your new password to confirm.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <input
                          id="student-confirm-pw"
                          type="password"
                          value={passwordForm.confirmPassword}
                          onChange={(e) =>
                            setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                          }
                          placeholder="Repeat new password"
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="fb-settings-card-footer">
                    <span className="fb-settings-dirty-note">
                      <i className="fa-solid fa-lock"></i>
                      Your session token refreshes automatically after update.
                    </span>
                    <div className="fb-settings-footer-actions">
                      <button type="submit" className="fb-btn-primary" disabled={isChangingPassword}>
                        {isChangingPassword ? 'Saving...' : 'Save Password'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Account Activity &amp; Recovery</h2>
                    <p>Current login status and password recovery options.</p>
                  </div>
                  <div className="fb-settings-meta-grid">
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Account Status</span>
                      <div>
                        <span className="fb-settings-status-pill">{profile.accountStatus}</span>
                      </div>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Last Session Login</span>
                      <span className="fb-settings-meta-value">{profile.lastLogin}</span>
                    </div>
                  </div>
                  <div style={{ borderTop: '1px solid #f1f5f9' }}>
                    <button
                      type="button"
                      className="fb-settings-list-row fb-settings-list-row--clickable"
                      onClick={async () => {
                        if (window.confirm('Sign out and open the Forgot Password recovery screen?')) {
                          await performSecureLogout();
                          window.location.href = '/auth';
                        }
                      }}
                    >
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                          <i className="fa-solid fa-key"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Forgot Password Recovery</h3>
                          <p>Sign out and open the institutional password reset screen.</p>
                        </div>
                      </div>
                      <i className="fa-solid fa-arrow-up-right-from-square fb-settings-chevron" aria-hidden="true"></i>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* TAB 4: SUPPORT & STATUS */}
            {activeTab === 'about' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Support &amp; Status</h1>
                  <p>System documentation, frequently asked questions, IT helpdesk, and account controls.</p>
                </header>

                <div className="fb-settings-callout">
                  <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                    <i className="fa-solid fa-building-columns"></i>
                  </span>
                  <div>
                    <span className="fb-settings-callout-badge">WMSU System</span>
                    <h3>Campus Announcements &amp; Events Management</h3>
                    <p>The official digital communications platform for Western Mindanao State University.</p>
                  </div>
                </div>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Frequently Asked Questions</h2>
                    <p>Quick answers about student accounts, notifications, and event registration.</p>
                  </div>
                  <div className="fb-settings-faq-list">
                    {faqs.map((faq, index) => (
                      <div key={index} className="fb-settings-faq-item">
                        <button
                          type="button"
                          className="fb-settings-faq-trigger"
                          onClick={() => setExpandedFaq(expandedFaq === index ? null : index)}
                        >
                          <span>{faq.q}</span>
                          <i className={`fa-solid ${expandedFaq === index ? 'fa-chevron-up' : 'fa-chevron-down'}`}></i>
                        </button>
                        {expandedFaq === index && (
                          <div className="fb-settings-faq-answer">{faq.a}</div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <form onSubmit={handleSupportSubmit} className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Report a Technical Issue</h2>
                    <p>Encountering bugs or issues? Submit a ticket directly to Campus IT support.</p>
                  </div>

                  <div className="fb-settings-form-rows">
                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-issue-cat">Issue Category</label>
                        <span>Helps route your ticket faster.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <select
                          id="student-issue-cat"
                          value={supportForm.category}
                          onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                        >
                          <option value="Technical Bug">Technical Bug</option>
                          <option value="Event Registration Issue">Event Registration Issue</option>
                          <option value="Notification Issue">Notification Issue</option>
                          <option value="Account Access Problem">Account Access Problem</option>
                        </select>
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-issue-subject">Subject</label>
                        <span>Brief summary of the issue.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <input
                          id="student-issue-subject"
                          type="text"
                          value={supportForm.subject}
                          onChange={(e) => setSupportForm({ ...supportForm, subject: e.target.value })}
                          placeholder="Brief summary of the issue"
                          required
                        />
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="student-issue-desc">Description</label>
                        <span>Include steps to reproduce if possible.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <textarea
                          id="student-issue-desc"
                          rows={3}
                          value={supportForm.description}
                          onChange={(e) => setSupportForm({ ...supportForm, description: e.target.value })}
                          placeholder="Steps to reproduce..."
                          required
                        />
                      </div>
                    </div>
                  </div>

                  <div className="fb-settings-card-footer">
                    <span className="fb-settings-dirty-note">
                      <i className="fa-solid fa-headset"></i>
                      Reviewed by Campus IT Operations
                    </span>
                    <div className="fb-settings-footer-actions">
                      <button type="submit" className="fb-btn-primary" disabled={isSubmittingSupport}>
                        {isSubmittingSupport ? 'Submitting...' : 'Submit Issue'}
                      </button>
                    </div>
                  </div>
                </form>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Account Session &amp; Control</h2>
                    <p>End your active session or request student account deactivation.</p>
                  </div>
                  <div className="fb-settings-list">
                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon" aria-hidden="true">
                          <i className="fa-solid fa-arrow-right-from-bracket"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Log Out of Session</h3>
                          <p>Sign out securely from this device.</p>
                        </div>
                      </div>
                      <button type="button" onClick={handleLogout} className="fb-btn-secondary">
                        <i className="fa-solid fa-arrow-right-from-bracket"></i>
                        <span>Log Out</span>
                      </button>
                    </div>

                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon fb-settings-row-icon--danger" aria-hidden="true">
                          <i className="fa-solid fa-user-xmark"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Request Account Deactivation</h3>
                          <p>Submit a deactivation request for administrative review to preserve academic records.</p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowDeactivateModal(true)}
                        className="fb-btn-danger"
                      >
                        <i className="fa-solid fa-user-xmark"></i>
                        <span>Request Deactivation</span>
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>

        {/* DEACTIVATION MODAL */}
        {showDeactivateModal && (
          <div className="lp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="student-deactivate-title">
            <div className="lp-modal-sheet">
              <div className="lp-modal-top">
                <h3 id="student-deactivate-title">Request Account Deactivation</h3>
                <button
                  type="button"
                  onClick={() => setShowDeactivateModal(false)}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <p className="lp-modal-caution">
                Institutional policies require administrative review to preserve academic records. Accounts are not deleted immediately.
              </p>
              <form onSubmit={handleDeactivateSubmit} className="lp-form-layout">
                <div className="lp-field-group">
                  <label htmlFor="studentDeactivationReason">Reason for Request</label>
                  <textarea
                    id="studentDeactivationReason"
                    rows={3}
                    value={deactivationReason}
                    onChange={(e) => setDeactivationReason(e.target.value)}
                    placeholder="Please specify why you are requesting deactivation..."
                    required
                  />
                </div>
                <div className="lp-modal-footer">
                  <button
                    type="button"
                    className="fb-btn-secondary"
                    onClick={() => setShowDeactivateModal(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="fb-btn-danger" disabled={isSubmittingDeactivation}>
                    {isSubmittingDeactivation ? 'Submitting...' : 'Confirm Request'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </DashboardLayout>
  );
}
