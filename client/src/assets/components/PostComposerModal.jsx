import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { EventRequirementsPicker, PostPageAvatar, PortalToast } from './PortalShellElements';

function getLocalDateTimeValue(hoursAhead = 0) {
  const d = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function PostComposerModal({
  isOpen,
  onClose,
  onCreated,
  pageId,
  pageName = 'Organization Page',
  pageCode = 'WMSU',
  pageAvatarUrl = '',
  initialType = 'announcement',
}) {
  const [postType, setPostType] = useState(initialType);
  const [audience, setAudience] = useState('All Campus');
  const [categoryId, setCategoryId] = useState('');
  const [categories, setCategories] = useState([]);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [capacity, setCapacity] = useState('');
  const [requiresRegistration, setRequiresRegistration] = useState(true);
  const [registrationMode, setRegistrationMode] = useState('first_come');
  const [registrationRequirements, setRegistrationRequirements] = useState([]);
  const [imagePreview, setImagePreview] = useState(null);
  const [isUniversityWide, setIsUniversityWide] = useState(false);
  const [spotlightExpiresAt, setSpotlightExpiresAt] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [modalPickerView, setModalPickerView] = useState(null);
  const [toast, setToast] = useState(null);
  const fileInputRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    const token = localStorage.getItem('token');
    fetch('/api/categories', {
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.categories) setCategories(data.categories);
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const resetAndClose = () => {
    setTitle('');
    setBody('');
    setEventDate('');
    setLocation('');
    setCapacity('');
    setRequiresRegistration(true);
    setRegistrationMode('first_come');
    setRegistrationRequirements([]);
    setCategoryId('');
    setImagePreview(null);
    setIsUniversityWide(false);
    setSpotlightExpiresAt('');
    onClose?.();
  };

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setToast({ title: 'File Too Large', message: 'Selected image exceeds 10MB limit.', type: 'warning' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = reader.result;
      if (file.type === 'image/gif') {
        setImagePreview(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => setImagePreview(rawDataUrl);
      img.onload = () => {
        const maxDim = 1600;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setImagePreview(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        setImagePreview(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!title.trim() || !body.trim() || submitting) return;

    if (isUniversityWide) {
      const expMs = spotlightExpiresAt ? new Date(spotlightExpiresAt).getTime() : NaN;
      if (!spotlightExpiresAt || Number.isNaN(expMs) || expMs <= Date.now()) {
        setToast({ title: 'Invalid Schedule', message: 'Please choose a valid future "Active Until" date and time for Spotlight.', type: 'warning' });
        return;
      }
    }

    const token = localStorage.getItem('token');
    const spotlightPayload = {
      is_university_wide: isUniversityWide,
      expires_at: isUniversityWide && spotlightExpiresAt ? new Date(spotlightExpiresAt).toISOString() : null,
      require_approval: isUniversityWide,
    };

    setSubmitting(true);
    try {
      const endpoint =
        postType === 'event'
          ? '/api/events'
          : '/api/announcements';

      const payload =
        postType === 'event'
          ? {
              pageId,
              event_title: title.trim(),
              event_description: body.trim(),
              event_date: eventDate || new Date().toISOString().split('T')[0],
              location: location.trim() || 'TBD',
              capacity: capacity ? parseInt(capacity, 10) : null,
              category_id: categoryId ? parseInt(categoryId, 10) : null,
              audience,
              image_data: imagePreview || null,
              requires_registration: requiresRegistration,
              registration_mode: registrationMode,
              registration_requirements: requiresRegistration ? registrationRequirements : [],
              ...spotlightPayload,
            }
          : {
              pageId,
              title: title.trim(),
              content: body.trim(),
              description: body.trim(),
              category_id: categoryId ? parseInt(categoryId, 10) : null,
              audience,
              image_data: imagePreview || null,
              ...spotlightPayload,
            };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast({ title: 'Publish Failed', message: data.message || 'Failed to publish post.', type: 'error' });
        return;
      }

      const modStatus = data.announcement?.moderation_status || data.event?.moderation_status;
      window.dispatchEvent(new Event('spotlight:refresh'));
      onCreated?.(data, modStatus);
      resetAndClose();
    } catch {
      setToast({ title: 'Network Error', message: 'Network error while publishing post.', type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <>
      <PortalToast toast={toast} onClose={() => setToast(null)} />
      <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(6px)',
        zIndex: 1200,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={() => !submitting && resetAndClose()}
    >
      <div
        className="campus-staff-post-composer"
        style={{
          backgroundColor: '#ffffff',
          width: '100%',
          maxWidth: postType === 'event' ? '680px' : '580px',
          borderRadius: '1.125rem',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid #e2e8f0',
          boxShadow: '0 28px 60px rgba(15, 23, 42, 0.28)',
          transition: 'max-width 0.2s ease',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.35rem',
            borderBottom: '1px solid #fecdd3',
            background: 'linear-gradient(135deg, #fff1f2 0%, #ffffff 100%)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            flexShrink: 0,
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            {modalPickerView ? (
              <button
                type="button"
                onClick={() => setModalPickerView(null)}
                aria-label="Back to Create Post"
                style={{
                  width: '34px',
                  height: '34px',
                  borderRadius: '9999px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  color: '#334155',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
                }}
              >
                <i className="fa-solid fa-arrow-left" style={{ fontSize: '0.85rem' }}></i>
              </button>
            ) : (
              <PostPageAvatar avatarUrl={pageAvatarUrl} label={pageName} fallbackCode={pageCode} size="2.45rem" />
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', lineHeight: 1.25 }}>
                  {modalPickerView === 'postType'
                    ? 'Select Post Type'
                    : modalPickerView === 'category'
                      ? 'Select Category'
                      : modalPickerView === 'audience'
                        ? 'Select Audience'
                        : 'Create Post'}
                </h3>
                {!modalPickerView && (
                  <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', padding: '0.14rem 0.5rem', borderRadius: '9999px', backgroundColor: '#ffe4e6', color: '#881337' }}>
                    {postType === 'event' ? 'Event' : 'Announcement'}
                  </span>
                )}
              </div>
              <div style={{ fontSize: '0.76rem', color: '#64748b', marginTop: '0.12rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                {modalPickerView ? 'Choose an option below' : `Posting as ${pageName}`}
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={submitting}
            onClick={() => { setModalPickerView(null); resetAndClose(); }}
            style={{
              width: '34px',
              height: '34px',
              borderRadius: '9999px',
              border: '1px solid #e2e8f0',
              backgroundColor: '#ffffff',
              color: '#475569',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexShrink: 0,
              boxShadow: '0 1px 2px rgba(15, 23, 42, 0.06)',
            }}
            aria-label="Close"
          >
            <i className="fa-solid fa-xmark" style={{ fontSize: '0.95rem' }}></i>
          </button>
        </div>

        {modalPickerView ? (
          <div className="campus-staff-post-picker">
            {(modalPickerView === 'postType'
              ? [
                  { value: 'announcement', label: 'Announcement', desc: 'Share campus news, updates, or reminders.', icon: 'fa-solid fa-bullhorn' },
                  { value: 'event', label: 'Event', desc: 'Host an event with date, venue, and registration.', icon: 'fa-solid fa-calendar-days' },
                ]
              : modalPickerView === 'audience'
                ? [
                    { value: 'All Campus', label: 'Public', desc: 'Anyone on or off the portal can see this post.', icon: 'fa-solid fa-earth-americas' },
                    { value: 'University-Wide', label: 'Spotlight', desc: 'Rotates in the Student & Staff Spotlight after Admin approval.', icon: 'fa-solid fa-bullhorn' },
                    { value: 'Followers Only', label: 'Followers', desc: 'Only users who follow your page can see this post.', icon: 'fa-solid fa-user-group' },
                    { value: 'Private', label: 'Private', desc: 'Only page admins and members can see this post.', icon: 'fa-solid fa-lock' },
                  ]
                : [
                    { value: '', label: 'General', desc: 'No specific category', icon: 'fa-solid fa-tag' },
                    ...categories.map((cat) => ({
                      value: String(cat.category_id),
                      label: cat.category_name,
                      desc: 'Announcement category',
                      icon: 'fa-solid fa-folder-open',
                    })),
                  ]
            ).map((opt) => {
              const currentVal =
                modalPickerView === 'postType'
                  ? postType
                  : modalPickerView === 'audience'
                    ? (isUniversityWide ? 'University-Wide' : audience)
                    : String(categoryId || '');
              const isSelected = currentVal === opt.value;
              return (
                <button
                  key={opt.value || 'general'}
                  type="button"
                  className="campus-staff-post-picker-option"
                  onClick={() => {
                    if (modalPickerView === 'postType') {
                      setPostType(opt.value);
                    } else if (modalPickerView === 'audience') {
                      if (opt.value === 'University-Wide') {
                        setIsUniversityWide(true);
                        setAudience('All Campus');
                        if (!spotlightExpiresAt) setSpotlightExpiresAt(getLocalDateTimeValue(24 * 7));
                      } else {
                        setIsUniversityWide(false);
                        setAudience(opt.value);
                      }
                    } else {
                      setCategoryId(opt.value);
                    }
                    setModalPickerView(null);
                  }}
                  style={{
                    justifyContent: 'space-between',
                    width: '100%',
                    borderRadius: '0.75rem',
                    border: `1.5px solid ${isSelected ? '#881337' : '#e2e8f0'}`,
                    backgroundColor: isSelected ? '#fff1f2' : '#ffffff',
                    cursor: 'pointer',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                    <span style={{ width: '36px', height: '36px', borderRadius: '50%', backgroundColor: isSelected ? '#881337' : '#f1f5f9', color: isSelected ? '#ffffff' : '#475569', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                      <i className={opt.icon}></i>
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div className="campus-staff-post-picker-label" style={{ fontWeight: 700, fontSize: '0.875rem', color: '#0f172a' }}>{opt.label}</div>
                      <div className="campus-staff-post-picker-description" style={{ fontSize: '0.75rem', color: '#64748b' }}>{opt.desc}</div>
                    </div>
                  </div>
                  {isSelected && <i className="fa-solid fa-circle-check" style={{ color: '#881337', fontSize: '1rem', flexShrink: 0 }}></i>}
                </button>
              );
            })}
          </div>
        ) : (
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          {/* Scrollable Body */}
          <div style={{ overflowY: 'auto', flex: 1, minHeight: 0, padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
            {/* 1. Post Type / Category / Audience Controls */}
            <div className="campus-staff-post-composer-controls" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'nowrap' }}>
              <button
                type="button"
                onClick={() => setModalPickerView('postType')}
                className="campus-staff-post-composer-control"
                style={{
                  backgroundColor: '#fff1f2',
                  border: '1px solid #fecdd3',
                  borderRadius: '0.5rem',
                  padding: '0.42rem 0.75rem',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  color: '#881337',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <i className={postType === 'event' ? 'fa-solid fa-calendar-days' : 'fa-solid fa-bullhorn'}></i>
                <span>{postType === 'event' ? 'Event' : 'Announcement'}</span>
                <i className="fa-solid fa-chevron-down" style={{ fontSize: '0.65rem', opacity: 0.75 }}></i>
              </button>

              {postType === 'announcement' && (
                <button
                  type="button"
                  onClick={() => setModalPickerView('category')}
                  className="campus-staff-post-composer-control"
                  style={{
                    backgroundColor: '#f8fafc',
                    border: '1px solid #cbd5e1',
                    borderRadius: '0.5rem',
                    padding: '0.42rem 0.75rem',
                    fontSize: '0.8rem',
                    fontWeight: 600,
                    color: '#334155',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.4rem',
                  }}
                >
                  <i className="fa-solid fa-tag" style={{ color: '#64748b' }}></i>
                  <span>{categories.find((c) => String(c.category_id) === String(categoryId))?.category_name || 'General'}</span>
                  <i className="fa-solid fa-chevron-down" style={{ fontSize: '0.65rem', color: '#64748b' }}></i>
                </button>
              )}

              <button
                type="button"
                onClick={() => setModalPickerView('audience')}
                className="campus-staff-post-composer-control"
                style={{
                  backgroundColor: isUniversityWide ? '#fff1f2' : '#f8fafc',
                  border: `1px solid ${isUniversityWide ? '#fecdd3' : '#cbd5e1'}`,
                  borderRadius: '0.5rem',
                  padding: '0.42rem 0.75rem',
                  fontSize: '0.8rem',
                  fontWeight: 600,
                  color: isUniversityWide ? '#881337' : '#334155',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                }}
              >
                <i className={isUniversityWide ? 'fa-solid fa-bullhorn' : audience === 'Followers Only' ? 'fa-solid fa-user-group' : audience === 'Private' ? 'fa-solid fa-lock' : 'fa-solid fa-earth-americas'} style={{ color: isUniversityWide ? '#881337' : '#64748b' }}></i>
                <span>{isUniversityWide ? 'Spotlight' : audience === 'Followers Only' ? 'Followers' : audience === 'Private' ? 'Private' : 'Public'}</span>
                <i className="fa-solid fa-chevron-down" style={{ fontSize: '0.65rem', opacity: 0.7 }}></i>
              </button>
            </div>

            {/* 2. Core Post Content (Title + Description + Photo) */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569', marginBottom: '0.35rem' }}>
                  {postType === 'event' ? 'Event Title' : 'Announcement Title'} <span style={{ color: '#be123c' }}>*</span>
                </label>
                <input
                  type="text"
                  placeholder={postType === 'event' ? 'Enter a clear event title...' : 'Enter announcement headline...'}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.65rem 0.875rem', borderRadius: '0.6rem', border: '1px solid #cbd5e1', fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: '#475569', marginBottom: '0.35rem' }}>
                  Description <span style={{ color: '#be123c' }}>*</span>
                </label>
                <textarea
                  rows="3"
                  placeholder="Write post details, schedule notes, or instructions..."
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  required
                  style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: '0.6rem', padding: '0.7rem 0.875rem', fontSize: '0.875rem', color: '#1e293b', lineHeight: 1.55, resize: 'vertical', fontFamily: 'inherit', backgroundColor: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              <input type="file" accept="image/*" ref={fileInputRef} onChange={handleImageSelect} style={{ display: 'none' }} />

              {imagePreview ? (
                <div style={{ position: 'relative', width: '100%', borderRadius: '0.75rem', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <img src={imagePreview} alt="Upload preview" style={{ maxWidth: '100%', maxHeight: '240px', width: 'auto', height: 'auto', objectFit: 'contain', display: 'block' }} />
                  <button
                    type="button"
                    onClick={() => {
                      setImagePreview(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    style={{ position: 'absolute', top: '0.5rem', right: '0.5rem', backgroundColor: 'rgba(15, 23, 42, 0.78)', color: '#ffffff', border: 'none', borderRadius: '9999px', width: '28px', height: '28px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    aria-label="Remove image"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>
              ) : (
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 0.9rem', border: '1px dashed #cbd5e1', borderRadius: '0.6rem', backgroundColor: '#f8fafc' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8rem', color: '#475569' }}>
                    <i className="fa-regular fa-image" style={{ marginRight: '0.45rem', color: '#64748b' }}></i>
                    Attach a cover photo or poster (optional)
                  </span>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    style={{ background: '#ffffff', border: '1px solid #cbd5e1', borderRadius: '0.45rem', padding: '0.38rem 0.75rem', cursor: 'pointer', color: '#15803d', fontSize: '0.8rem', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}
                  >
                    <i className="fa-solid fa-image"></i> Add Photo
                  </button>
                </div>
              )}
            </div>

            {/* 3. Event Schedule, Venue & Capacity */}
            {postType === 'event' && (
              <>
                <div style={{ background: '#f8fafc', padding: '0.95rem 1rem', borderRadius: '0.75rem', border: '1px solid #e2e8f0', display: 'flex', flexDirection: 'column', gap: '0.7rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.72rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', color: '#881337' }}>
                    <i className="fa-solid fa-calendar-check" aria-hidden="true"></i>
                    <span>Event Schedule &amp; Details</span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: '0.75rem' }}>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.3rem' }}>
                        Event Date <span style={{ color: '#be123c' }}>*</span>
                      </label>
                      <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.3rem' }}>
                        Location / Venue
                      </label>
                      <input type="text" placeholder="e.g. CCS Gym" value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }} />
                    </div>
                    <div>
                      <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.3rem' }}>
                        Capacity
                      </label>
                      <input type="number" min="1" placeholder="Max slots" value={capacity} onChange={(e) => setCapacity(e.target.value)} style={{ width: '100%', padding: '0.5rem 0.65rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }} />
                    </div>
                  </div>
                </div>

                {/* 4. Event Registration Settings */}
                <EventRequirementsPicker
                  requiresRegistration={requiresRegistration}
                  onChangeRequiresRegistration={setRequiresRegistration}
                  registrationMode={registrationMode}
                  onChangeRegistrationMode={setRegistrationMode}
                  requirements={registrationRequirements}
                  onChangeRequirements={setRegistrationRequirements}
                />
              </>
            )}

            {/* 5. Spotlight Expiration */}
            {isUniversityWide && (
              <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '0.75rem', padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#881337', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Spotlight Active Until (Required) *
                </label>
                <input
                  type="datetime-local"
                  value={spotlightExpiresAt}
                  min={getLocalDateTimeValue(0)}
                  onChange={(e) => setSpotlightExpiresAt(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.5rem 0.7rem', borderRadius: '0.5rem', border: '1px solid #fda4af', backgroundColor: '#ffffff', fontSize: '0.8125rem', boxSizing: 'border-box' }}
                />
              </div>
            )}
          </div>

          {/* Pinned Footer */}
          <div
            style={{
              padding: '0.9rem 1.35rem',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '0.65rem',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={() => { setModalPickerView(null); resetAndClose(); }}
              style={{
                padding: '0.55rem 1.05rem',
                borderRadius: '0.55rem',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontSize: '0.8125rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              style={{
                padding: '0.55rem 1.3rem',
                borderRadius: '0.55rem',
                border: 'none',
                background: 'linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.8125rem',
                cursor: submitting ? 'not-allowed' : 'pointer',
                opacity: submitting ? 0.65 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                boxShadow: '0 4px 10px rgba(123, 13, 30, 0.22)',
              }}
            >
              <i className={`fa-solid ${submitting ? 'fa-spinner fa-spin' : 'fa-paper-plane'}`} aria-hidden="true"></i>
              <span>
                {submitting
                  ? 'Publishing...'
                  : isUniversityWide
                    ? 'Submit Spotlight Request'
                    : !['Followers Only', 'Private'].includes(audience)
                      ? 'Submit for Approval'
                      : 'Publish Post'}
              </span>
            </button>
          </div>
        </form>
        )}
      </div>
    </div>
    </>,
    document.body
  );
}
