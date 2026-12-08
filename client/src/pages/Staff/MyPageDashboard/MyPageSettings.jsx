import { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import MyPageDashboardLayout from '../../../assets/components/MyPageDashboardLayout';
import PageTurnoverPanel from '../../../assets/components/PageTurnoverPanel';
import { getInitials } from '../../../assets/components/PortalShellElements';
import Following from '../../Student/Following';
import '../../styles/MyPageDashboard.css';
import '../../styles/Settings.css';
import '../../styles/MyPageSettings.css';

const NAV_GROUPS = [
  {
    group: 'Page setup',
    items: [
      {
        id: 'page-info',
        label: 'Page Identity',
        sub: 'Name, category & description',
        icon: 'fa-solid fa-id-card',
        keywords: 'page name category description info identity bio general',
      },
      {
        id: 'ownership',
        label: 'Page Access',
        sub: 'Owner & assigned role',
        icon: 'fa-solid fa-user-shield',
        keywords: 'management access owner role permissions admin',
      },
      {
        id: 'turnover',
        label: 'Page Turnover',
        sub: 'Transfer page management',
        icon: 'fa-solid fa-right-left',
        keywords: 'turnover transfer handover officer academic year history',
      },
    ],
  },
  {
    group: 'Preferences',
    items: [
      {
        id: 'notifications',
        label: 'Notifications',
        sub: 'Alerts & audience controls',
        icon: 'fa-solid fa-bell',
        keywords: 'notifications alerts email followers comments registration publishing',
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
    group: 'Security & control',
    items: [
      {
        id: 'advanced',
        label: 'Advanced & Status',
        sub: 'Security link & page archiving',
        icon: 'fa-solid fa-sliders',
        keywords: 'advanced archive deactivate status danger zone password security',
      },
    ],
  },
];

const DEFAULT_SETTINGS = {
  name: 'College Of Computing Studies',
  category: 'Academic College',
  description:
    'Official page for the College of Computing Studies. Providing academic updates, department announcements, and event schedules for CS, IT, and IS students.',
  eventRegistrationAlerts: true,
  publicationStatusUpdates: true,
  emailNotifications: false,
  publicFollowersVisible: true,
  allowStudentComments: true,
};

export default function MyPageSettings({ onSwitchToStaffDashboard }) {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = useState('page-info');
  const [searchTerm, setSearchTerm] = useState('');
  const [feedback, setFeedback] = useState({ success: '', error: '' });
  const [loading, setLoading] = useState(false);

  // Page Identity & Settings State
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] = useState(DEFAULT_SETTINGS);

  // Current Page Manager Info (Read-only, hydrated from localStorage when available)
  const [managerInfo, setManagerInfo] = useState({
    name: 'Charm Lagare',
    email: 'charm.lagare@university.edu.ph',
    role: 'Primary Page Owner & Staff Admin',
    assignedDate: 'October 15, 2024',
  });

  // Deactivation Modal State
  const [showDeactivateModal, setShowDeactivateModal] = useState(false);
  const [deactivationReason, setDeactivationReason] = useState('');

  const showToast = (success, error = '') => {
    setFeedback({ success, error });
    setTimeout(() => setFeedback({ success: '', error: '' }), 4000);
  };

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        const fullName = [parsed.first_name || parsed.firstName, parsed.last_name || parsed.lastName]
          .filter(Boolean)
          .join(' ')
          .trim();
        if (fullName || parsed.email) {
          setManagerInfo((prev) => ({
            ...prev,
            name: fullName || prev.name,
            email: parsed.email || prev.email,
          }));
        }
      } catch (err) {
        console.warn('Failed to parse user info for Page Access:', err);
      }
    }

    const fetchSettings = async () => {
      const token = localStorage.getItem('token');
      if (!token) return;
      try {
        const res = await fetch('/api/my-page/settings', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json();
        if (res.ok && data.settings) {
          setSettings((prev) => {
            const merged = { ...prev, ...data.settings };
            setSavedSettings(merged);
            return merged;
          });
        }
      } catch (err) {
        console.warn('Failed to fetch page settings:', err);
      }
    };
    fetchSettings();
  }, []);

  const filteredNavGroups = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return NAV_GROUPS;
    return NAV_GROUPS.map((g) => ({
      ...g,
      items: g.items.filter(
        (item) =>
          item.label.toLowerCase().includes(q) ||
          item.sub.toLowerCase().includes(q) ||
          item.keywords.includes(q)
      ),
    })).filter((g) => g.items.length > 0);
  }, [searchTerm]);

  const isIdentityDirty =
    settings.name !== savedSettings.name ||
    settings.category !== savedSettings.category ||
    settings.description !== savedSettings.description;

  const isPrefsDirty =
    settings.eventRegistrationAlerts !== savedSettings.eventRegistrationAlerts ||
    settings.publicationStatusUpdates !== savedSettings.publicationStatusUpdates ||
    settings.emailNotifications !== savedSettings.emailNotifications ||
    settings.publicFollowersVisible !== savedSettings.publicFollowersVisible ||
    settings.allowStudentComments !== savedSettings.allowStudentComments;

  const handleInputChange = (e) => {
    const { name, value } = e.target;
    setSettings((prev) => ({ ...prev, [name]: value }));
  };

  const handleToggle = (key) => {
    setSettings((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handleResetIdentity = () => {
    setSettings((prev) => ({
      ...prev,
      name: savedSettings.name,
      category: savedSettings.category,
      description: savedSettings.description,
    }));
  };

  const handleSaveSettings = async (e) => {
    if (e) e.preventDefault();
    const token = localStorage.getItem('token');
    if (!token) {
      showToast('', 'Please sign in again to save page settings.');
      return;
    }
    setLoading(true);

    try {
      const res = await fetch('/api/my-page/settings', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ settings }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save page settings.');
      }
      const nextSettings = data.settings ? { ...settings, ...data.settings } : { ...settings };
      setSettings(nextSettings);
      setSavedSettings(nextSettings);
      showToast('Page settings saved successfully!');
    } catch (err) {
      showToast('', err.message || 'Unable to save page settings.');
    } finally {
      setLoading(false);
    }
  };

  const handleDeactivateSubmit = async (e) => {
    e.preventDefault();
    if (!deactivationReason.trim()) {
      showToast('', 'Please provide a reason for the archiving request.');
      return;
    }
    const token = localStorage.getItem('token');
    try {
      const res = await fetch('/api/my-page/deactivation-request', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({ reason: deactivationReason.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        showToast('', data.message || 'Failed to submit page deactivation request.');
        return;
      }
      setShowDeactivateModal(false);
      setDeactivationReason('');
      showToast(data.message || 'Page deactivation request sent to administration.');
    } catch {
      showToast('', 'Network error submitting deactivation request.');
    }
  };

  const pageInitials = getInitials(settings.name, 'MP');

  return (
    <MyPageDashboardLayout
      activeTab="settings"
      onSwitchToStaffDashboard={onSwitchToStaffDashboard}
      hideRightSidebar
      hideLeftSidebar
    >
      <div className="fb-settings-page">
        {/* ==================== LEFT FACEBOOK-STYLE SETTINGS RAIL ==================== */}
        <aside className="fb-settings-rail" aria-label="Page settings navigation">
          <div className="fb-settings-rail-header">
            <button
              type="button"
              className="fb-settings-back-btn"
              onClick={() => navigate('/staff/mypage/dashboard')}
              aria-label="Back to page dashboard"
              title="Back to Page Dashboard"
            >
              <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
            </button>
            <h2 className="fb-settings-rail-title">Settings &amp; privacy</h2>
          </div>

          {/* Inline Settings Search */}
          <div className="fb-settings-search">
            <i className="fa-solid fa-magnifying-glass fb-settings-search-icon" aria-hidden="true"></i>
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search settings"
              aria-label="Search page settings"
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

          {/* Active Page Summary Card (Accounts Center Style) */}
          <button
            type="button"
            className="fb-settings-page-card"
            onClick={() => setActiveTab('page-info')}
          >
            <span className="fb-settings-page-avatar" aria-hidden="true">
              {pageInitials}
            </span>
            <span className="fb-settings-page-meta">
              <span className="fb-settings-page-name">{settings.name}</span>
              <span className="fb-settings-page-cat">{settings.category}</span>
            </span>
          </button>

          {/* Grouped Navigation Menu */}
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
            {/* Feedback Toasts */}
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

            {/* TAB 1: PAGE IDENTITY */}
            {activeTab === 'page-info' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Page Identity</h1>
                  <p>Manage the official name, category, and bio displayed across the university portal.</p>
                </header>

                <form onSubmit={handleSaveSettings} className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>General Page Settings</h2>
                    <p>Changes appear on your public Page profile, posts, and event listings.</p>
                  </div>

                  <div className="fb-settings-form-rows">
                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="name">Page Name</label>
                        <span>Official unit or organization title.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <input
                          type="text"
                          id="name"
                          name="name"
                          value={settings.name}
                          onChange={handleInputChange}
                          placeholder="e.g. College of Computing Studies"
                          required
                        />
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="category">Page Category</label>
                        <span>Helps students find and filter your page.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <select
                          id="category"
                          name="category"
                          value={settings.category}
                          onChange={handleInputChange}
                        >
                          <option value="Academic College">Academic College</option>
                          <option value="Academic Department">Academic Department</option>
                          <option value="Student Council">Student Council</option>
                          <option value="Student Organization">Student Organization</option>
                          <option value="Administrative Office">Administrative Office</option>
                        </select>
                      </div>
                    </div>

                    <div className="fb-settings-form-row">
                      <div className="fb-settings-row-label">
                        <label htmlFor="description">Page Description</label>
                        <span>Short overview shown in your Page bio and search results.</span>
                      </div>
                      <div className="fb-settings-row-control">
                        <textarea
                          id="description"
                          name="description"
                          rows={4}
                          value={settings.description}
                          onChange={handleInputChange}
                          placeholder="Provide a short description of this page..."
                          style={{ resize: 'vertical' }}
                        />
                        <span className="fb-settings-char-hint">
                          {(settings.description || '').length} characters
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="fb-settings-card-footer">
                    <span className={`fb-settings-dirty-note ${isIdentityDirty ? 'is-dirty' : ''}`}>
                      <i
                        className={
                          isIdentityDirty
                            ? 'fa-solid fa-circle-dot'
                            : 'fa-solid fa-circle-check'
                        }
                      ></i>
                      {isIdentityDirty ? 'You have unsaved changes' : 'All changes saved'}
                    </span>
                    <div className="fb-settings-footer-actions">
                      {isIdentityDirty && (
                        <button
                          type="button"
                          className="fb-btn-secondary"
                          onClick={handleResetIdentity}
                          disabled={loading}
                        >
                          Discard
                        </button>
                      )}
                      <button type="submit" className="fb-btn-primary" disabled={loading}>
                        {loading ? 'Saving...' : 'Save Changes'}
                      </button>
                    </div>
                  </div>
                </form>
              </>
            )}

            {/* TAB: FOLLOWING */}
            {activeTab === 'following' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Following</h1>
                  <p>Manage the campus, college, and organization pages you follow.</p>
                </header>
                <Following role="mypage" embedded />
              </>
            )}

            {/* TAB 2: NOTIFICATIONS & AUDIENCE */}
            {activeTab === 'notifications' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Notifications</h1>
                  <p>Choose which page activities trigger alerts and how students can interact with your page.</p>
                </header>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Activity &amp; Status Alerts</h2>
                    <p>Stay informed about registrations, approvals, and moderation decisions.</p>
                  </div>
                  <div className="fb-settings-list">
                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                          <i className="fa-solid fa-calendar-check"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Event Registration Alerts</h3>
                          <p>Receive notifications when students register for events hosted by this page.</p>
                        </div>
                      </div>
                      <label className="lp-toggle-switch">
                        <input
                          type="checkbox"
                          checked={settings.eventRegistrationAlerts}
                          onChange={() => handleToggle('eventRegistrationAlerts')}
                        />
                        <span className="lp-toggle-slider"></span>
                      </label>
                    </div>

                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                          <i className="fa-solid fa-bullhorn"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Publishing Status Results</h3>
                          <p>Alerts when proposed announcements or events receive administrator approval.</p>
                        </div>
                      </div>
                      <label className="lp-toggle-switch">
                        <input
                          type="checkbox"
                          checked={settings.publicationStatusUpdates}
                          onChange={() => handleToggle('publicationStatusUpdates')}
                        />
                        <span className="lp-toggle-slider"></span>
                      </label>
                    </div>

                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon" aria-hidden="true">
                          <i className="fa-solid fa-envelope"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Email Alerts for Moderation &amp; Status</h3>
                          <p>Receive institutional email alerts for post moderation &amp; page status decisions when system email is active.</p>
                        </div>
                      </div>
                      <label className="lp-toggle-switch">
                        <input
                          type="checkbox"
                          checked={settings.emailNotifications}
                          onChange={() => handleToggle('emailNotifications')}
                        />
                        <span className="lp-toggle-slider"></span>
                      </label>
                    </div>
                  </div>
                </div>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Audience &amp; Interaction</h2>
                    <p>Control visibility and engagement permissions on your public page.</p>
                  </div>
                  <div className="fb-settings-list">
                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon" aria-hidden="true">
                          <i className="fa-solid fa-users"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Public Follower List</h3>
                          <p>Allow enrolled students to see the list of members following this page.</p>
                        </div>
                      </div>
                      <label className="lp-toggle-switch">
                        <input
                          type="checkbox"
                          checked={settings.publicFollowersVisible}
                          onChange={() => handleToggle('publicFollowersVisible')}
                        />
                        <span className="lp-toggle-slider"></span>
                      </label>
                    </div>

                    <div className="fb-settings-list-row">
                      <div className="fb-settings-list-left">
                        <span className="fb-settings-row-icon" aria-hidden="true">
                          <i className="fa-solid fa-comments"></i>
                        </span>
                        <div className="fb-settings-row-text">
                          <h3>Student Comments on Announcements</h3>
                          <p>Allow authenticated students to post feedback on published bulletins.</p>
                        </div>
                      </div>
                      <label className="lp-toggle-switch">
                        <input
                          type="checkbox"
                          checked={settings.allowStudentComments}
                          onChange={() => handleToggle('allowStudentComments')}
                        />
                        <span className="lp-toggle-slider"></span>
                      </label>
                    </div>
                  </div>

                  <div className="fb-settings-card-footer">
                    <span className={`fb-settings-dirty-note ${isPrefsDirty ? 'is-dirty' : ''}`}>
                      <i
                        className={
                          isPrefsDirty ? 'fa-solid fa-circle-dot' : 'fa-solid fa-circle-check'
                        }
                      ></i>
                      {isPrefsDirty ? 'You have unsaved preference changes' : 'Preferences up to date'}
                    </span>
                    <div className="fb-settings-footer-actions">
                      <button
                        type="button"
                        className="fb-btn-primary"
                        onClick={handleSaveSettings}
                        disabled={loading}
                      >
                        {loading ? 'Saving...' : 'Save Preferences'}
                      </button>
                    </div>
                  </div>
                </div>
              </>
            )}

            {/* TAB 3: PAGE ACCESS & OWNERSHIP */}
            {activeTab === 'ownership' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Page Access</h1>
                  <p>View who currently manages this official university page and their assigned role.</p>
                </header>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>People with Page Access</h2>
                    <p>Read-only record of the active page manager assigned by administration.</p>
                  </div>

                  <div className="fb-settings-owner-row">
                    <div className="fb-settings-owner-avatar" aria-hidden="true">
                      <i className="fa-solid fa-user-shield"></i>
                    </div>
                    <div className="fb-settings-owner-meta">
                      <div className="fb-settings-owner-name-row">
                        <h3>{managerInfo.name}</h3>
                        <span className="fb-settings-status-pill">Active Owner</span>
                      </div>
                      <p>{managerInfo.email}</p>
                    </div>
                  </div>

                  <div className="fb-settings-meta-grid">
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Assigned Permission Role</span>
                      <span className="fb-settings-meta-value">{managerInfo.role}</span>
                    </div>
                    <div className="fb-settings-meta-cell">
                      <span className="fb-settings-meta-label">Owner Since</span>
                      <span className="fb-settings-meta-value">{managerInfo.assignedDate}</span>
                    </div>
                  </div>
                </div>

                <div className="fb-settings-card">
                  <button
                    type="button"
                    className="fb-settings-list-row fb-settings-list-row--clickable"
                    onClick={() => setActiveTab('turnover')}
                  >
                    <div className="fb-settings-list-left">
                      <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                        <i className="fa-solid fa-right-left"></i>
                      </span>
                      <div className="fb-settings-row-text">
                        <h3>Transfer Page Management</h3>
                        <p>Initiate a Page Turnover to hand over this page to an incoming verified officer.</p>
                      </div>
                    </div>
                    <i className="fa-solid fa-chevron-right fb-settings-chevron" aria-hidden="true"></i>
                  </button>
                </div>
              </>
            )}

            {/* TAB 4: PAGE TURNOVER */}
            {activeTab === 'turnover' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Page Turnover</h1>
                  <p>Transfer page stewardship to an incoming officer while preserving followers, posts, and event history.</p>
                </header>

                <div className="fb-settings-turnover-wrap">
                  <PageTurnoverPanel onToast={showToast} />
                </div>
              </>
            )}

            {/* TAB 5: ADVANCED & STATUS */}
            {activeTab === 'advanced' && (
              <>
                <header className="fb-settings-section-head">
                  <h1>Advanced &amp; Status</h1>
                  <p>Review institutional governance policies, personal security settings, and page archiving controls.</p>
                </header>

                <div className="fb-settings-callout">
                  <span className="fb-settings-row-icon fb-settings-row-icon--crimson" aria-hidden="true">
                    <i className="fa-solid fa-building-columns"></i>
                  </span>
                  <div>
                    <span className="fb-settings-callout-badge">Management Directive</span>
                    <h3>Department Page Operations</h3>
                    <p>
                      Pages represent official units of Western Mindanao State University. Modifications to page titles
                      and departmental records undergo institutional review.
                    </p>
                  </div>
                </div>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Security &amp; Credentials</h2>
                    <p>Personal login and password controls are managed in your Staff Profile.</p>
                  </div>
                  <a
                    href="/staff/profile"
                    className="fb-settings-list-row fb-settings-list-row--clickable"
                  >
                    <div className="fb-settings-list-left">
                      <span className="fb-settings-row-icon" aria-hidden="true">
                        <i className="fa-solid fa-lock"></i>
                      </span>
                      <div className="fb-settings-row-text">
                        <h3>Staff Profile Security</h3>
                        <p>Update your personal account password and review security preferences.</p>
                      </div>
                    </div>
                    <i className="fa-solid fa-arrow-up-right-from-square fb-settings-chevron" aria-hidden="true"></i>
                  </a>
                </div>

                <div className="fb-settings-card">
                  <div className="fb-settings-card-header">
                    <h2>Access &amp; Control</h2>
                    <p>Page: {settings.name} &bull; {settings.category}</p>
                  </div>
                  <div className="fb-settings-list-row">
                    <div className="fb-settings-list-left">
                      <span className="fb-settings-row-icon fb-settings-row-icon--danger" aria-hidden="true">
                        <i className="fa-solid fa-box-archive"></i>
                      </span>
                      <div className="fb-settings-row-text">
                        <h3>Deactivate or Archive Page</h3>
                        <p>
                          Archiving or deactivating this page will hide all published bulletins and future event
                          registrations from students pending administrative review.
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      className="fb-btn-danger"
                      onClick={() => setShowDeactivateModal(true)}
                    >
                      <i className="fa-solid fa-box-archive"></i>
                      <span>Deactivate Page</span>
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        </main>

        {/* DEACTIVATION MODAL */}
        {showDeactivateModal && (
          <div className="lp-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="deactivate-modal-title">
            <div className="lp-modal-sheet">
              <div className="lp-modal-top">
                <h3 id="deactivate-modal-title">Request Page Archiving</h3>
                <button
                  type="button"
                  onClick={() => setShowDeactivateModal(false)}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <p className="lp-modal-caution">
                Institutional pages cannot be deleted immediately to preserve historical student activity and attendance logs. An administrative review is required.
              </p>
              <form onSubmit={handleDeactivateSubmit} className="lp-form-layout">
                <div className="lp-field-group">
                  <label htmlFor="deactivationReason">Reason for Deactivation</label>
                  <textarea
                    id="deactivationReason"
                    rows={3}
                    value={deactivationReason}
                    onChange={(e) => setDeactivationReason(e.target.value)}
                    placeholder="Specify why this page is being archived or deactivated..."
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
                  <button type="submit" className="fb-btn-danger">
                    Confirm Deactivation Request
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </MyPageDashboardLayout>
  );
}
