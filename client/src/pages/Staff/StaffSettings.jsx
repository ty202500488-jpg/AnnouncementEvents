import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import { performSecureLogout } from '../../assets/components/ProtectedRoute';
import { getInitials } from '../../assets/components/PortalShellElements';
import Following from '../Student/Following';
import '../styles/StaffDashboard.css';
import '../styles/Profile.css';
import '../styles/Settings.css';
import '../styles/MyPageSettings.css';

const STAFF_NAV_GROUPS = [
  {
    group: 'Account',
    items: [
      {
        id: 'account',
        label: 'Account',
        sub: 'Staff profile & department',
        icon: 'fa-solid fa-user-tie',
        keywords: 'account profile staff id department role email verified',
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
        sub: 'Alerts & departmental notices',
        icon: 'fa-solid fa-bell',
        keywords: 'notifications alerts university department page submissions events attendance moderation broadcasts',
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
        sub: 'Staff FAQs, bug report & control',
        icon: 'fa-solid fa-circle-question',
        keywords: 'support help faq bug issue report about logout deactivate account control',
      },
    ],
  },
];

const STAFF_NOTIFICATION_GROUPS = [
  {
    title: 'Campus & Page Updates',
    subtitle: 'Control circulars, followed pages, and administrative review alerts.',
    items: [
      {
        id: 'universityAnnouncements',
        icon: 'fa-solid fa-building-columns',
        crimson: true,
        title: 'University Announcements',
        desc: 'Newly published campus-wide circulars and directives',
      },
      {
        id: 'departmentAnnouncements',
        icon: 'fa-solid fa-sitemap',
        crimson: true,
        title: 'Department & Followed Pages',
        desc: 'Updates relevant to your department or pages you follow',
      },
      {
        id: 'pageSubmissions',
        icon: 'fa-solid fa-file-circle-check',
        title: 'Page Status Updates',
        desc: 'Status updates when your page request is reviewed by administrators',
      },
      {
        id: 'moderationAlerts',
        icon: 'fa-solid fa-gavel',
        title: 'Post Moderation Decisions',
        desc: 'Admin approval, rejection, or correction requests on your submitted posts',
      },
    ],
  },
  {
    title: 'Events, Attendance & System',
    subtitle: 'Event activity, QR check-in reports, and mandatory platform broadcasts.',
    items: [
      {
        id: 'eventApprovalAlerts',
        icon: 'fa-solid fa-calendar-check',
        crimson: true,
        title: 'Events & Registrations',
        desc: 'Updates for created events, schedules, and events you registered for',
      },
      {
        id: 'attendanceReports',
        icon: 'fa-solid fa-qrcode',
        title: 'Attendance & QR Check-in',
        desc: 'Alerts when attendance check-in opens/closes and session reports finish',
      },
      {
        id: 'systemBroadcasts',
        icon: 'fa-solid fa-tower-broadcast',
        title: 'System Operations Broadcasts',
        desc: 'Mandatory university directives and critical platform notices (Always On)',
        locked: true,
      },
    ],
  },
];

export default function StaffSettings() {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('notifications');
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState({ success: '', error: '' });

  // Read-only Staff Profile details
  const [profile, setProfile] = useState({
    firstName: 'Maria',
    middleName: 'L.',
    lastName: 'Santos',
    staffId: '2024-STAFF01',
    email: 'msantos@wmsu.edu.ph',
    department: 'College of Computing Studies',
    role: 'Department Staff / Moderator',
    accountStatus: 'Active',
    lastLogin: 'Oct 30, 2026, 08:45 AM',
  });

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    const storedStaffId = localStorage.getItem('staff_id');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setProfile((prev) => ({
          ...prev,
          firstName: parsed.first_name || parsed.firstName || prev.firstName,
          middleName: parsed.middle_name ?? parsed.middleName ?? '',
          lastName: parsed.last_name || parsed.lastName || prev.lastName,
          email: parsed.email || prev.email,
          staffId: storedStaffId || parsed.staff_id || parsed.employee_id || prev.staffId,
          department: parsed.department_name || parsed.department || prev.department,
        }));
      } catch (err) {
        console.error('Failed to parse staff profile:', err);
      }
    }
  }, []);

  // Staff-specific notification channels
  const [notifications, setNotifications] = useState({
    universityAnnouncements: true,
    departmentAnnouncements: true,
    pageSubmissions: true,
    eventApprovalAlerts: true,
    attendanceReports: true,
    moderationAlerts: true,
    systemBroadcasts: true,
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
          const { studentInquiries: _removed, ...cleanPrefs } = data.preferences;
          setNotifications((prev) => {
            const merged = { ...prev, ...cleanPrefs, systemBroadcasts: true };
            setSavedNotifications(merged);
            return merged;
          });
        }
      })
      .catch((err) => console.warn('Failed to fetch staff preferences:', err))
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

  // Support / Technical Report State
  const [expandedFaq, setExpandedFaq] = useState(null);
  const [supportForm, setSupportForm] = useState({
    category: 'System Bug',
    subject: '',
    description: '',
  });
  const [isSubmittingSupport, setIsSubmittingSupport] = useState(false);

  // Deactivation Modal State
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState('');
  const [isSubmittingDeactivation, setIsSubmittingDeactivation] = useState(false);

  const showToast = (success, error = '') => {
    setFeedback({ success, error });
    setTimeout(() => setFeedback({ success: '', error: '' }), 4000);
  };

  const filteredNavGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return STAFF_NAV_GROUPS;
    return STAFF_NAV_GROUPS.map((g) => ({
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
    if (key === 'systemBroadcasts') return;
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
        body: JSON.stringify({ preferences: { ...notifications, systemBroadcasts: true } }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save notification preferences.');
      }
      const nextPrefs = data.preferences
        ? { ...notifications, ...data.preferences, systemBroadcasts: true }
        : { ...notifications, systemBroadcasts: true };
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
      showToast(data.message || 'Staff credentials updated successfully.');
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
        showToast('', data.message || 'Failed to submit technical report.');
        return;
      }
      setSupportForm({ category: 'System Bug', subject: '', description: '' });
      showToast(data.message || 'Technical report logged. IT Operations has been notified.');
    } catch {
      showToast('', 'Network error submitting technical report.');
    } finally {
      setIsSubmittingSupport(false);
    }
  };

  const handleLogout = async () => {
    if (window.confirm('Are you sure you want to log out of your staff account?')) {
      await performSecureLogout();
      localStorage.removeItem('staff_id');
      window.location.href = '/auth';
    }
  };

  const handleDeactivateSubmit = async (e) => {
    e.preventDefault();
    if (!deactivationReason.trim()) {
      showToast('', 'Please state a reason for the deactivation request.');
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

  const staffFaqs = [
    {
      q: 'How do I manage departmental announcements?',
      a: 'Authorized staff can draft and publish bulletins from the Announcements tab or through your department page workspace.',
    },
    {
      q: 'Why are staff profile credentials read-only?',
      a: 'Official institutional identities, employee IDs, and assigned department units are centrally verified by campus HR and IT administrators.',
    },
    {
      q: 'Can staff mute emergency university broadcasts?',
      a: 'Urgent university-wide bulletins and emergency safety alerts cannot be muted in accordance with institutional policy.',
    },
    {
      q: 'How do I review student event registration requests?',
      a: 'Navigate to the Events module on your staff dashboard to monitor attendee capacity, track QR codes, and generate attendance manifests.',
    },
  ];

  const fullName = [profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(' ');
  const staffInitials = getInitials(`${profile.firstName} ${profile.lastName}`, 'ST');

  return (
    <StaffDashboardLayout activePage="settings" hideRightSidebar hideLeftSidebar>
      <div className="fb-settings-page">
        {/* ==================== LEFT FACEBOOK-STYLE SETTINGS RAIL ==================== */}
        <aside className="fb-settings-rail" aria-label="Staff settings navigation">
          <div className="fb-settings-rail-header">
            <button
              type="button"
              className="fb-settings-back-btn"
              onClick={() => navigate('/staff/dashboard')}
              aria-label="Back to staff dashboard"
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
              aria-label="Search staff settings"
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
              {staffInitials}
            </span>
            <span className="fb-settings-page-meta">
              <span className="fb-settings-page-name">{fullName}</span>
              <span className="fb-settings-page-cat">{profile.department}</span>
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

            {/* TAB: FOLLOWING */}
            {activeTab === 'following' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Following</h1>
                  <p>Manage the campus, college, and organization pages you follow.</p>
                </header>
                <Following role="staff" embedded />
              </>
            )}

            {/* TAB 1: NOTIFICATIONS */}
            {activeTab === 'notifications' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Notifications</h1>
                  <p>Manage how you receive departmental notices, moderation decisions, and event alerts.</p>
                </header>

                {STAFF_NOTIFICATION_GROUPS.map((group, idx) => (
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
                              <h3>
                                {item.title}
                                {item.locked && <span className="fb-settings-always-on">Always On</span>}
                              </h3>
                              <p>{item.desc}</p>
                            </div>
                          </div>
                          <label
                            className="lp-toggle-switch"
                            style={item.locked ? { opacity: 0.65, cursor: 'not-allowed' } : undefined}
                          >
                            <input
                              type="checkbox"
                              checked={notifications[item.id]}
                              disabled={Boolean(item.locked)}
                              onChange={() => handleToggle(item.id)}
                            />
                            <span className="lp-toggle-slider"></span>
                          </label>
                        </div>
                      ))}
                    </div>

                    {idx === STAFF_NOTIFICATION_GROUPS.length - 1 && (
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

            {/* TAB 2: STAFF ACCOUNT INFORMATION */}
            {activeTab === 'account' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Account</h1>
                  <p>View your official institutional staff profile, assigned department, and access role.</p>
                </header>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Staff Profile Details</h2>
                    <p>Centrally verified institutional records managed by campus HR and IT.</p>
                  </div>

                  <div className="fb-settings-owner-row">
                    <div className="fb-settings-owner-avatar" aria-hidden="true">
                      <i className="fa-solid fa-user-tie"></i>
                    </div>
                    <div className="fb-settings-owner-meta">
                      <div className="fb-settings-owner-name-row">
                        <h3>{fullName}</h3>
                        <span className="fb-settings-status-pill">Verified Staff</span>
                      </div>
                      <p>
                        {profile.department} &bull; {profile.email}
                      </p>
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
                      <span className="fb-settings-meta-label">Staff ID</span>
                      <span className="fb-settings-meta-value is-mono">{profile.staffId}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Assigned Department</span>
                      <span className="fb-settings-meta-value">{profile.department}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Access Role</span>
                      <span className="fb-settings-meta-value">{profile.role}</span>
                    </div>
                    <div className="fb-settings-meta-cell is-full">
                      <span className="fb-settings-meta-label">WMSU Institutional Email</span>
                      <span className="fb-settings-meta-value">{profile.email}</span>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: PASSWORD & SECURITY */}
            {activeTab === 'security' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Password &amp; Security</h1>
                  <p>Manage your staff account password, session activity, and institutional recovery.</p>
                </header>

                <form onSubmit={handlePasswordSubmit} className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Change Password</h2>
                    <p>Use at least 8 characters to protect your staff account and publishing access.</p>
                  </div>

                  <div className="fb-settings-form-rows">
                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="staff-current-pw">Current Password</label>
                        <span>Verify your existing password.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <div className="fb-settings-password-wrap">
                          <input
                            id="staff-current-pw"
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
                        <label htmlFor="staff-new-pw">New Password</label>
                        <span>Minimum of 8 characters.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <div className="fb-settings-password-wrap">
                          <input
                            id="staff-new-pw"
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
                        <label htmlFor="staff-confirm-pw">Confirm New Password</label>
                        <span>Re-enter your new password to confirm.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <input
                          id="staff-confirm-pw"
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
                    <h2>Staff Account Activity &amp; Recovery</h2>
                    <p>Current session status and institutional password reset.</p>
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
                          localStorage.removeItem('staff_id');
                          window.location.href = '/auth';
                        }
                      }}
                    >
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                          <i className="fa-solid fa-key"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Institutional Password Recovery</h3>
                          <p>Sign out and open the password reset workflow.</p>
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
                  <p>System documentation, staff FAQs, technical bug reporting, and account controls.</p>
                </header>

                <div className="fb-settings-callout">
                  <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                    <i className="fa-solid fa-building-columns"></i>
                  </span>
                  <div>
                    <span className="fb-settings-callout-badge">WMSU Staff Portal</span>
                    <h3>Campus Announcements &amp; Events Management System</h3>
                    <p>Administrative interface for departmental communications and event coordination.</p>
                  </div>
                </div>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Frequently Asked Questions</h2>
                    <p>Guidance on departmental publishing, credentials, and event management.</p>
                  </div>
                  <div className="fb-settings-faq-list">
                    {staffFaqs.map((faq, index) => (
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
                    <h2>Report a System Issue</h2>
                    <p>Encountering permission glitches or server errors? Submit a report directly to IT operations.</p>
                  </div>

                  <div className="fb-settings-form-rows">
                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="staff-issue-cat">Issue Category</label>
                        <span>Helps route your report to the right team.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <select
                          id="staff-issue-cat"
                          value={supportForm.category}
                          onChange={(e) => setSupportForm({ ...supportForm, category: e.target.value })}
                        >
                          <option value="System Bug">System Bug</option>
                          <option value="Event Approval Error">Event Approval Error</option>
                          <option value="Announcement Publishing Issue">Announcement Publishing Issue</option>
                          <option value="Staff Role & Permissions">Staff Role &amp; Permissions</option>
                        </select>
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="staff-issue-subject">Subject</label>
                        <span>Brief summary of the issue.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <input
                          id="staff-issue-subject"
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
                        <label htmlFor="staff-issue-desc">Description</label>
                        <span>Include steps to reproduce if possible.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <textarea
                          id="staff-issue-desc"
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
                      Routed directly to IT Operations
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
                    <p>End your staff session or submit an account deactivation review.</p>
                  </div>
                  <div className="fb-settings-list">
                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon" aria-hidden="true">
                          <i className="fa-solid fa-arrow-right-from-bracket"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Log Out of Session</h3>
                          <p>Sign out securely from your staff account on this device.</p>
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
                          <p>Staff accounts require HR and campus administrator approval before revocation.</p>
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
          <div className="lp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="staff-deactivate-title">
            <div className="lp-modal-sheet">
              <div className="lp-modal-top">
                <h3 id="staff-deactivate-title">Request Account Deactivation</h3>
                <button
                  type="button"
                  onClick={() => setShowDeactivateModal(false)}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <p className="lp-modal-caution">
                Staff accounts require HR and campus administrator approval before revocation to preserve institutional records.
              </p>
              <form onSubmit={handleDeactivateSubmit} className="lp-form-layout">
                <div className="lp-field-group">
                  <label htmlFor="staffDeactivationReason">Reason for Request</label>
                  <textarea
                    id="staffDeactivationReason"
                    rows={3}
                    value={deactivationReason}
                    onChange={(e) => setDeactivationReason(e.target.value)}
                    placeholder="Please specify why you are requesting staff account deactivation..."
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
    </StaffDashboardLayout>
  );
}
