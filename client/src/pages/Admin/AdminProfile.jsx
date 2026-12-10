import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminPostCard from '../../assets/components/AdminPostCard';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import AvatarCropField from '../../assets/components/AvatarCropField';
import { getInitials } from '../../assets/components/PortalShellElements';
import '../styles/PageView.css';
import '../styles/ContentFeed.css';

export default function AdminProfile() {
  const navigate = useNavigate();

  const [user, setUser] = useState({
    pageName: 'Western Mindanao State University',
    dept: 'System Administration',
    email: 'admin@wmsu.edu.ph',
    employeeId: 'ADMIN-001',
    avatarUrl: '',
    bio: 'Official university page managing campus-wide announcements, events, and institutional updates.',
  });

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'announcements' | 'events' | 'about'
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({ ...user });
  const [saveMessage, setSaveMessage] = useState('');

  const [posts, setPosts] = useState([]);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [officialPageMeta, setOfficialPageMeta] = useState({ pageId: null, followersCount: 0, status: 'Approved' });
  const [activePostMenuKey, setActivePostMenuKey] = useState(null);
  const [failedImages, setFailedImages] = useState({});
  const [confirmAction, setConfirmAction] = useState(null); // { action: 'archive' | 'takedown', item }
  const [submittingAction, setSubmittingAction] = useState(false);

  const markImageFailed = useCallback((key) => {
    setFailedImages((prev) => (prev[key] ? prev : { ...prev, [key]: true }));
  }, []);

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        const initialData = {
          pageName: parsed.page_name || 'Western Mindanao State University',
          dept: parsed.department || parsed.dept || 'System Administration',
          email: parsed.email || 'admin@wmsu.edu.ph',
          employeeId: parsed.employee_id || parsed.student_id || 'ADMIN-001',
          bio: parsed.bio || 'Official university page managing campus-wide announcements, events, and institutional updates.',
          avatarUrl: parsed.avatar_url || '',
        };
        setUser(initialData);
        setFormData(initialData);
      } catch (err) {
        console.error('Failed to parse admin user:', err);
      }
    }

    const fetchOfficialPageAndPosts = async () => {
      const token = localStorage.getItem('token');
      if (!token) {
        setLoadingPosts(false);
        return;
      }
      try {
        const pageRes = await fetch('/api/admin/official-page', {
          headers: { Authorization: `Bearer ${token}` },
        });
        const pageData = await pageRes.json();
        const resolvedPageId = pageData?.pageId || pageData?.page?.page_id || null;

        if (pageRes.ok && pageData?.page) {
          setOfficialPageMeta({
            pageId: resolvedPageId,
            followersCount: pageData.page.followers_count || 0,
            status: pageData.page.status || 'Approved',
          });
          setUser((prev) => {
            const next = {
              ...prev,
              pageName: pageData.page.page_name || prev.pageName,
              avatarUrl: pageData.page.avatar_url || prev.avatarUrl || '',
              coverUrl: pageData.page.cover_url || prev.coverUrl || '',
              bio: pageData.page.page_description || prev.bio,
            };
            setFormData(next);
            return next;
          });
        }

        if (resolvedPageId) {
          const res = await fetch(`/api/admin/content-feed?tab=all&status=approved&pageId=${resolvedPageId}&limit=100`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          const data = await res.json();
          if (res.ok && Array.isArray(data.items)) {
            setPosts(data.items);
          }
        } else {
          setPosts([]);
        }
      } catch (err) {
        console.warn('Failed to fetch admin official page posts:', err);
      } finally {
        setLoadingPosts(false);
      }
    };

    fetchOfficialPageAndPosts();

    const handleClickOutside = (e) => {
      if (!e.target.closest('.csf-post-menu-wrap')) {
        setActivePostMenuKey(null);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    const token = localStorage.getItem('token');
    if (token) {
      try {
        const res = await fetch('/api/admin/official-page', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            page_name: formData.pageName,
            page_description: formData.bio,
            avatar_url: formData.avatarUrl || '',
            cover_url: formData.coverUrl || '',
          }),
        });
        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          setSaveMessage({ type: 'error', text: errData.message || 'Failed to update official page profile.' });
          setTimeout(() => setSaveMessage(''), 4000);
          return;
        }
      } catch (err) {
        console.warn('Failed to update official page on server:', err);
        setSaveMessage({ type: 'error', text: 'Network error updating official page profile.' });
        setTimeout(() => setSaveMessage(''), 4000);
        return;
      }
    }

    setUser(formData);
    setIsEditing(false);

    try {
      const storedUser = JSON.parse(localStorage.getItem('user') || '{}');
      const updatedUser = {
        ...storedUser,
        page_name: formData.pageName,
        department: formData.dept,
        email: formData.email,
        employee_id: formData.employeeId,
        bio: formData.bio,
        avatar_url: formData.avatarUrl || '',
      };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      window.dispatchEvent(new Event('storage'));
      setSaveMessage('Official page profile updated successfully.');
      setTimeout(() => setSaveMessage(''), 3000);
    } catch (err) {
      console.error('Failed to save admin profile:', err);
    }
  };

  const handleExecutePostWorkflow = async (reasonText) => {
    if (!confirmAction?.item) return;
    setSubmittingAction(true);
    const token = localStorage.getItem('token');
    try {
      const res = await fetch(`/api/admin/content-feed/${confirmAction.item.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: token ? `Bearer ${token}` : '',
        },
        body: JSON.stringify({
          type: confirmAction.item.type,
          action: confirmAction.action,
          reason: reasonText,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        setPosts((prev) => prev.filter((p) => !(p.id === confirmAction.item.id && p.type === confirmAction.item.type)));
        setSaveMessage(confirmAction.action === 'takedown' ? 'Post taken down and archived.' : 'Post archived.');
        setTimeout(() => setSaveMessage(''), 3000);
        setConfirmAction(null);
      } else {
        setSaveMessage({ type: 'error', text: data.message || 'Failed to update post status.' });
        setTimeout(() => setSaveMessage(''), 4000);
        setConfirmAction(null);
      }
    } catch (err) {
      console.error('AdminProfile post action error:', err);
    } finally {
      setSubmittingAction(false);
    }
  };

  const fullName = user.pageName || 'Western Mindanao State University';
  const avatarFallback = getInitials(fullName, 'WM');

  const announcementsList = posts.filter((p) => p.type !== 'event');
  const eventsList = posts.filter((p) => p.type === 'event');

  let filteredPosts = posts;
  if (activeTab === 'announcements') filteredPosts = announcementsList;
  else if (activeTab === 'events') filteredPosts = eventsList;

  return (
    <AdminLayout fullBleed showFloatingAccountActions>
      <div className="pageview-wrapper" style={{ height: '100%', overflowY: 'auto' }}>
        {saveMessage && (() => {
          const isError = typeof saveMessage === 'object' && saveMessage.type === 'error';
          const text = typeof saveMessage === 'object' ? saveMessage.text : saveMessage;
          return (
            <div
              role={isError ? 'alert' : 'status'}
              style={{
                maxWidth: '1060px',
                width: '100%',
                margin: '0.75rem auto 0',
                padding: '0.75rem 1rem',
                borderRadius: '0.75rem',
                backgroundColor: isError ? '#fef2f2' : '#ecfdf5',
                border: `1px solid ${isError ? '#fecaca' : '#a7f3d0'}`,
                color: isError ? '#991b1b' : '#047857',
                fontSize: '0.85rem',
                fontWeight: 600,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
              }}
            >
              <span>
                <i className={`fa-solid ${isError ? 'fa-circle-exclamation' : 'fa-circle-check'}`} style={{ marginRight: '0.5rem' }}></i>
                {text}
              </span>
              <button type="button" onClick={() => setSaveMessage('')} style={{ background: 'none', border: 'none', color: isError ? '#991b1b' : '#047857', cursor: 'pointer' }}>
                <i className="fa-solid fa-xmark"></i>
              </button>
            </div>
          );
        })()}

        {/* PAGEVIEW HERO COVER & PROFILE SECTION (Matched to Staff MyPageProfile) */}
        <section className="fb-cover-container">
          <div className="fb-cover-inner">
            <div className="fb-cover-banner">
              {user.coverUrl ? (
                <img src={user.coverUrl} alt={`${fullName} Cover`} />
              ) : (
                <div className="fb-cover-overlay">
                  <div className="fb-cover-watermark">WMSU</div>
                </div>
              )}
            </div>

            <div className="fb-header-content">
              <div className="fb-profile-block">
                <div className="fb-avatar-box">
                  {user.avatarUrl ? (
                    <img src={user.avatarUrl} alt={fullName} />
                  ) : (
                    <div className="fb-avatar-fallback">{avatarFallback}</div>
                  )}
                </div>

                <div className="fb-name-meta">
                  <h1 className="fb-page-title">{fullName}</h1>
                  <div className="fb-page-subtitle">
                    <span className="fb-badge-pill">
                      <i className="fa-solid fa-certificate"></i>
                      Official Page
                    </span>
                    <span>•</span>
                    <span><strong>{officialPageMeta.followersCount || 0}</strong> followers</span>
                    <span>•</span>
                    <span><strong>{posts.length}</strong> posts</span>
                  </div>
                  {user.bio?.trim() && (
                    <p className="fb-page-bio">
                      {user.bio.trim().length > 44
                        ? `${user.bio.trim().slice(0, 44).trimEnd()}…`
                        : user.bio.trim()}
                    </p>
                  )}
                </div>
              </div>

              <div className="fb-actions-group">
                <button
                  type="button"
                  onClick={() => {
                    setFormData({ ...user });
                    setIsEditing(true);
                  }}
                  className="btn-fb btn-fb-primary"
                >
                  <i className="fa-solid fa-pen-to-square"></i>
                  <span>Edit Profile</span>
                </button>
                <button
                  type="button"
                  onClick={() => navigate('/admin/content-feed')}
                  className="btn-fb btn-fb-secondary"
                >
                  <i className="fa-solid fa-newspaper"></i>
                  <span>Campus Feed</span>
                </button>
              </div>
            </div>

            <div className="fb-tabs-divider"></div>

            <nav className="fb-tabs-nav" aria-label="Profile navigation tabs">
              <button
                type="button"
                className={`fb-tab-item ${activeTab === 'all' ? 'active' : ''}`}
                onClick={() => setActiveTab('all')}
              >
                <span>All Posts</span>
                <span className="fb-tab-count">{posts.length}</span>
              </button>

              <button
                type="button"
                className={`fb-tab-item ${activeTab === 'announcements' ? 'active' : ''}`}
                onClick={() => setActiveTab('announcements')}
              >
                <span>Announcements</span>
                <span className="fb-tab-count">{announcementsList.length}</span>
              </button>

              <button
                type="button"
                className={`fb-tab-item ${activeTab === 'events' ? 'active' : ''}`}
                onClick={() => setActiveTab('events')}
              >
                <span>Events</span>
                <span className="fb-tab-count">{eventsList.length}</span>
              </button>

              <button
                type="button"
                className={`fb-tab-item ${activeTab === 'about' ? 'active' : ''}`}
                onClick={() => setActiveTab('about')}
              >
                <span>About</span>
              </button>
            </nav>
          </div>
        </section>

        {/* SINGLE-COLUMN CENTERED BODY (Matched to PageView & MyPageProfile) */}
        <main className="fb-main-container fb-embedded-main">
          <div className="fb-body-grid fb-single-col-grid">
            <div className="fb-feed-col">
              {activeTab === 'about' ? (
                <article className="fb-card">
                  <h3 className="fb-card-title">
                    <i className="fa-solid fa-building-columns"></i>
                    Administrator Information &amp; Details
                  </h3>
                  <p className="fb-about-description">{user.bio}</p>
                  <ul className="fb-about-list">
                    <li className="fb-about-item">
                      <i className="fa-solid fa-certificate"></i>
                      <div>
                        <span className="fb-about-label">Page Type</span>
                        <span>Official Page</span>
                      </div>
                    </li>
                    <li className="fb-about-item">
                      <i className="fa-solid fa-shield-halved"></i>
                      <div>
                        <span className="fb-about-label">Visibility</span>
                        <span>Public Verified Campus Page</span>
                      </div>
                    </li>
                  </ul>
                </article>
              ) : loadingPosts ? (
                <div className="fb-card" style={{ textAlign: 'center', padding: '3rem 1.5rem', color: '#64748b' }}>
                  <i className="fa-solid fa-spinner fa-spin" style={{ marginRight: '0.5rem', color: '#881337' }}></i>
                  Loading posts...
                </div>
              ) : filteredPosts.length === 0 ? (
                <div className="fb-card" style={{ textAlign: 'center', padding: '3.5rem 1.5rem', color: '#64748b' }}>
                  <i className="fa-solid fa-folder-open" style={{ fontSize: '2.5rem', color: '#cbd5e1', marginBottom: '0.75rem' }}></i>
                  <h3 style={{ margin: '0 0 0.25rem 0', color: '#334155', fontSize: '1.05rem' }}>No posts yet</h3>
                  <p style={{ margin: 0, fontSize: '0.875rem' }}>
                    {activeTab === 'events'
                      ? 'There are no events published yet.'
                      : activeTab === 'announcements'
                        ? 'There are no announcements published yet.'
                        : 'No announcements or events published yet.'}
                  </p>
                </div>
              ) : (
                <div className="content-feed-container">
                  <div className="csf-main" style={{ gridTemplateColumns: '1fr' }}>
                    {filteredPosts.map((item, idx) => {
                      const postKey = `${item.type}-${item.id || idx}`;
                      return (
                        <AdminPostCard
                          key={postKey}
                          item={item}
                          isMenuOpen={activePostMenuKey === postKey}
                          onToggleMenu={() => setActivePostMenuKey((prev) => (prev === postKey ? null : postKey))}
                          onCloseMenu={() => setActivePostMenuKey(null)}
                          onViewDetails={() => navigate('/admin/content-feed', { state: { openPostId: item.id, openAction: 'details' } })}
                          onEdit={() => navigate('/admin/content-feed', { state: { openPostId: item.id, openAction: 'edit' } })}
                          onArchive={(target) => setConfirmAction({ action: 'archive', item: target })}
                          onTakeDown={(target) => setConfirmAction({ action: 'takedown', item: target })}
                          failedImages={failedImages}
                          onImageError={markImageFailed}
                        />
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

          </div>
        </main>

        {/* Edit Page Profile Modal (Matched to Staff MyPageProfile) */}
        {isEditing && (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.6)',
              backdropFilter: 'blur(4px)',
              WebkitBackdropFilter: 'blur(4px)',
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
            onClick={() => setIsEditing(false)}
          >
            <div
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '1rem',
                padding: '1.5rem',
                maxWidth: '500px',
                width: '100%',
                maxHeight: '90dvh',
                overflowY: 'auto',
                boxShadow: '0 10px 25px rgba(0, 0, 0, 0.15)',
                border: '1px solid #e2e8f0',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
                <h3 style={{ fontSize: '1.25rem', fontWeight: 800, color: '#0f172a', margin: 0 }}>
                  Edit Page Profile
                </h3>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  aria-label="Close modal"
                  style={{ background: 'none', border: 'none', fontSize: '1.25rem', cursor: 'pointer', color: '#64748b' }}
                >
                  ×
                </button>
              </div>

              <form onSubmit={handleSaveProfile}>
                <div style={{ marginBottom: '1rem' }}>
                  <label htmlFor="admin-page-name" style={{ display: 'block', fontSize: '0.75rem', fontWeight: 700, color: '#334155', marginBottom: '0.25rem' }}>
                    Page Name
                  </label>
                  <input
                    id="admin-page-name"
                    type="text"
                    name="pageName"
                    value={formData.pageName}
                    onChange={handleChange}
                    required
                    style={{ width: '100%', padding: '0.625rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>

                <AvatarCropField
                  label="Profile Photo"
                  value={formData.avatarUrl || ''}
                  fallbackText={getInitials(formData.pageName || 'WMSU', 'WM')}
                  onChange={(nextUrl) => setFormData((prev) => ({ ...prev, avatarUrl: nextUrl }))}
                />

                <AvatarCropField
                  variant="banner"
                  label="Cover Banner"
                  value={formData.coverUrl || ''}
                  onChange={(nextUrl) => setFormData((prev) => ({ ...prev, coverUrl: nextUrl }))}
                />

                <div style={{ marginBottom: '1rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.25rem' }}>
                    <label htmlFor="admin-bio" style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155' }}>
                      Description
                    </label>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: (formData.bio || '').length >= 44 ? '#9f1239' : '#64748b' }}>
                      {(formData.bio || '').length}/44
                    </span>
                  </div>
                  <textarea
                    id="admin-bio"
                    name="bio"
                    rows="3"
                    maxLength={44}
                    value={formData.bio}
                    onChange={(e) => setFormData((prev) => ({ ...prev, bio: e.target.value.slice(0, 44) }))}
                    style={{ width: '100%', padding: '0.625rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', color: '#0f172a', backgroundColor: '#ffffff', fontFamily: 'inherit', resize: 'vertical', boxSizing: 'border-box' }}
                  />
                </div>

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '1.25rem' }}>
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="btn-fb btn-fb-secondary"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="btn-fb btn-fb-primary"
                  >
                    Save Changes
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        <ConfirmationModal
          isOpen={Boolean(confirmAction)}
          onCancel={() => setConfirmAction(null)}
          onConfirm={handleExecutePostWorkflow}
          title={confirmAction?.action === 'takedown' ? 'Take Down & Archive Post' : 'Archive Post'}
          message={
            confirmAction?.action === 'takedown'
              ? `Taking down "${confirmAction?.item?.title}" will remove it from active feeds, archive it, record your reason in Audit Logs, and notify the creator.`
              : `Archiving "${confirmAction?.item?.title}" will remove it from active feeds and move it to Archives.`
          }
          confirmText={confirmAction?.action === 'takedown' ? 'Take Down Post' : 'Archive Post'}
          variant={confirmAction?.action === 'takedown' ? 'danger' : 'warning'}
          requireReason={true}
          reasonLabel="Moderation Reason"
          reasonPlaceholder="Provide a reason for this action..."
          loading={submittingAction}
        />
      </div>
    </AdminLayout>
  );
}
