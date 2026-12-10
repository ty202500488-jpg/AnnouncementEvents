import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { EventRequirementsPicker, PostPageAvatar, PortalToast } from './PortalShellElements';
import EventGeofenceField from './EventGeofenceField';
import { normalizeEventGeofenceValue } from '../../utils/attendanceUtils';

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
  const [geofence, setGeofence] = useState(() => normalizeEventGeofenceValue(null));
  const [capacity, setCapacity] = useState('');
  const [requiresRegistration, setRequiresRegistration] = useState(true);
  const [registrationMode, setRegistrationMode] = useState('first_come');
  const [registrationRequirements, setRegistrationRequirements] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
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
    setGeofence(normalizeEventGeofenceValue(null));
    setCapacity('');
    setRequiresRegistration(true);
    setRegistrationMode('first_come');
    setRegistrationRequirements([]);
    setCategoryId('');
    setImagePreviews([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
    setIsUniversityWide(false);
    setSpotlightExpiresAt('');
    onClose?.();
  };

  const MAX_COMPOSER_IMAGES = 10;

  const readFileAsScaledDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const rawDataUrl = reader.result;
      if (file.type === 'image/gif') {
        resolve(rawDataUrl);
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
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
          resolve(rawDataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });

  const handleImageSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = MAX_COMPOSER_IMAGES - imagePreviews.length;
    if (remainingSlots <= 0) {
      setToast({ title: 'Photo Limit Reached', message: `You can attach up to ${MAX_COMPOSER_IMAGES} photos per post.`, type: 'warning' });
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      setToast({ title: 'Photo Limit', message: `Only the first ${remainingSlots} photo(s) were added (max ${MAX_COMPOSER_IMAGES} per post).`, type: 'info' });
    }

    const newUrls = [];
    for (const file of filesToProcess) {
      if (file.size > 10 * 1024 * 1024) {
        setToast({ title: 'File Too Large', message: `"${file.name}" exceeds the 10MB limit and was skipped.`, type: 'warning' });
        continue;
      }
      try {
        const dataUrl = await readFileAsScaledDataUrl(file);
        newUrls.push(dataUrl);
      } catch (err) {
        console.error('Failed to read image:', err);
      }
    }

    if (newUrls.length > 0) {
      setImagePreviews((prev) => [...prev, ...newUrls].slice(0, MAX_COMPOSER_IMAGES));
    } else {
      setToast({ title: 'Image Error', message: 'Could not load the selected image(s).', type: 'error' });
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveImageAt = (indexToRemove) => {
    setImagePreviews((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClearAllImages = () => {
    setImagePreviews([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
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

    if (postType === 'event' && String(capacity ?? '').trim() !== '') {
      const parsedCap = Number(capacity);
      if (!Number.isInteger(parsedCap) || parsedCap < 1) {
        setToast({ title: 'Invalid Capacity', message: 'Event capacity must be a positive whole number (at least 1).', type: 'warning' });
        return;
      }
    }

    if (
      postType === 'event' &&
      (geofence.geofence_mode === 'current_location' || geofence.geofence_mode === 'custom_pin') &&
      (geofence.geofence_lat === null || geofence.geofence_lng === null)
    ) {
      setToast({
        title: 'Set Attendance Location',
        message: 'Please capture your current GPS location or drop a pin on the map before publishing.',
        type: 'warning',
      });
      return;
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
              geofence_mode: geofence.geofence_mode,
              geofence_lat: geofence.geofence_lat,
              geofence_lng: geofence.geofence_lng,
              geofence_radius_meters: geofence.geofence_radius_meters,
              geofence_label: geofence.geofence_label || (location.trim() || null),
              capacity: capacity ? parseInt(capacity, 10) : null,
              category_id: categoryId ? parseInt(categoryId, 10) : null,
              audience,
              images: imagePreviews,
              image_data: imagePreviews[0] || null,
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
              images: imagePreviews,
              image_data: imagePreviews[0] || null,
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
          maxWidth: '520px',
          borderRadius: '1rem',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          border: '1px solid #e2e8f0',
          boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.25rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            flexShrink: 0,
            backgroundColor: '#ffffff',
          }}
        >
          {modalPickerView && (
            <button
              type="button"
              onClick={() => setModalPickerView(null)}
              aria-label="Back to Create Post"
              style={{
                position: 'absolute',
                left: '1rem',
                top: '50%',
                transform: 'translateY(-50%)',
                width: '32px',
                height: '32px',
                borderRadius: '50%',
                backgroundColor: '#f1f5f9',
                border: 'none',
                color: '#475569',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <i className="fa-solid fa-arrow-left" style={{ fontSize: '0.875rem' }}></i>
            </button>
          )}
          <h3 style={{ margin: 0, fontSize: '1.125rem', fontWeight: 800, color: '#0f172a' }}>
            {modalPickerView === 'postType'
              ? 'Select Post Type'
              : modalPickerView === 'category'
                ? 'Select Category'
                : modalPickerView === 'audience'
                  ? 'Select Audience'
                  : 'Create Post'}
          </h3>
          <button
            type="button"
            disabled={submitting}
            onClick={() => { setModalPickerView(null); resetAndClose(); }}
            style={{
              position: 'absolute',
              right: '1rem',
              top: '50%',
              transform: 'translateY(-50%)',
              width: '32px',
              height: '32px',
              borderRadius: '50%',
              border: 'none',
              backgroundColor: '#f1f5f9',
              color: '#64748b',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}
            aria-label="Close"
          >
            <i className="fa-solid fa-xmark" style={{ fontSize: '1rem' }}></i>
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
        <form onSubmit={handleSubmit} style={{ padding: '1rem 1.25rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto', flex: 1, minHeight: 0 }}>
          {/* Page Author Row + Post Type / Category / Audience Controls */}
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <PostPageAvatar avatarUrl={pageAvatarUrl} label={pageName} fallbackCode={pageCode} size="2.5rem" />
            <div style={{ minWidth: 0, flex: 1 }}>
              <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#0f172a', marginBottom: '0.25rem' }}>{pageName}</div>
              <div className="campus-staff-post-composer-controls" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <button
                  type="button"
                  onClick={() => setModalPickerView('postType')}
                  className="campus-staff-post-composer-control"
                  style={{
                    backgroundColor: '#f1f5f9',
                    border: '1px solid #e2e8f0',
                    borderRadius: '0.5rem',
                    padding: '0.32rem 0.65rem',
                    fontSize: '0.78rem',
                    fontWeight: 700,
                    color: '#881337',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <i className={postType === 'event' ? 'fa-solid fa-calendar-days' : 'fa-solid fa-bullhorn'}></i>
                  <span>{postType === 'event' ? 'Event' : 'Announcement'}</span>
                  <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                </button>

                {postType === 'announcement' && (
                  <button
                    type="button"
                    onClick={() => setModalPickerView('category')}
                    className="campus-staff-post-composer-control"
                    style={{
                      backgroundColor: '#f1f5f9',
                      border: '1px solid #e2e8f0',
                      borderRadius: '0.5rem',
                      padding: '0.32rem 0.65rem',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      color: '#334155',
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '0.35rem',
                    }}
                  >
                    <i className="fa-solid fa-tag" style={{ color: '#64748b' }}></i>
                    <span>{categories.find((c) => String(c.category_id) === String(categoryId))?.category_name || 'Category'}</span>
                    <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem', color: '#475569' }}></i>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => setModalPickerView('audience')}
                  className="campus-staff-post-composer-control"
                  style={{
                    backgroundColor: isUniversityWide ? '#fff1f2' : '#f1f5f9',
                    border: `1px solid ${isUniversityWide ? '#fecdd3' : '#e2e8f0'}`,
                    borderRadius: '0.5rem',
                    padding: '0.32rem 0.65rem',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    color: isUniversityWide ? '#881337' : '#334155',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.35rem',
                  }}
                >
                  <i className={isUniversityWide ? 'fa-solid fa-bullhorn' : audience === 'Followers Only' ? 'fa-solid fa-user-group' : audience === 'Private' ? 'fa-solid fa-lock' : 'fa-solid fa-earth-americas'} style={{ color: isUniversityWide ? '#881337' : '#64748b' }}></i>
                  <span>{isUniversityWide ? 'Spotlight' : audience === 'Followers Only' ? 'Followers' : audience === 'Private' ? 'Private' : 'Public'}</span>
                  <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                </button>
              </div>
            </div>
          </div>

          {/* Title Input */}
          <input
            type="text"
            placeholder={postType === 'event' ? 'Event Title...' : 'Announcement Title...'}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            required
            style={{ width: '100%', padding: '0.625rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.9375rem', fontWeight: 600, color: '#0f172a', backgroundColor: '#ffffff', boxSizing: 'border-box', outline: 'none' }}
          />

          {/* Description Textarea */}
          <textarea
            rows="4"
            placeholder="Write post description..."
            value={body}
            onChange={(e) => setBody(e.target.value)}
            required
            style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', fontSize: '0.9375rem', color: '#0f172a', resize: 'none', fontFamily: 'inherit', backgroundColor: '#ffffff', minHeight: '110px', boxSizing: 'border-box', outline: 'none' }}
          />

          {/* Event Schedule & Registration */}
          {postType === 'event' && (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                <div>
                  <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>Event Date *</label>
                  <input type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} required style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>Location</label>
                  <input type="text" placeholder="e.g. CCS Gym" value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }} />
                </div>
                <div>
                  <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.25rem' }}>Capacity</label>
                  <input
                    type="number"
                    min="1"
                    step="1"
                    inputMode="numeric"
                    placeholder="Max slots"
                    value={capacity}
                    onKeyDown={(e) => {
                      if (['-', '+', 'e', 'E', '.'].includes(e.key)) e.preventDefault();
                    }}
                    onChange={(e) => setCapacity(e.target.value.replace(/[^0-9]/g, ''))}
                    style={{ width: '100%', padding: '0.45rem 0.6rem', borderRadius: '0.4rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.8125rem', color: '#0f172a', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #e2e8f0' }}>
                <label style={{ fontSize: '0.7rem', fontWeight: 700, color: '#475569', display: 'block', marginBottom: '0.35rem' }}>
                  Attendance Location Check
                </label>
                <EventGeofenceField
                  value={geofence}
                  venueName={location}
                  onChange={setGeofence}
                  disabled={submitting}
                />
              </div>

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

          {/* Hidden File Input + Image Preview */}
          <input type="file" accept="image/*" multiple ref={fileInputRef} onChange={handleImageSelect} style={{ display: 'none' }} />

          {imagePreviews.length > 0 && (
            <div style={{ width: '100%', borderRadius: '0.625rem', border: '1px solid #e2e8f0', backgroundColor: '#f8fafc', padding: '0.65rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                  {imagePreviews.length} / {MAX_COMPOSER_IMAGES} {imagePreviews.length === 1 ? 'photo' : 'photos'} selected
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                  {imagePreviews.length < MAX_COMPOSER_IMAGES && (
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      style={{ fontSize: '0.75rem', fontWeight: 700, color: '#881337', background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '0.4rem', padding: '0.22rem 0.55rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '0.3rem' }}
                    >
                      <i className="fa-solid fa-plus" style={{ fontSize: '0.68rem' }}></i>
                      <span>Add Photos</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleClearAllImages}
                    style={{ fontSize: '0.75rem', fontWeight: 600, color: '#64748b', background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.22rem 0.5rem', cursor: 'pointer' }}
                  >
                    Clear all
                  </button>
                </div>
              </div>

              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns:
                    imagePreviews.length === 1
                      ? '1fr'
                      : imagePreviews.length === 2
                        ? 'repeat(2, minmax(0, 1fr))'
                        : 'repeat(3, minmax(0, 1fr))',
                  gap: '0.35rem',
                  maxHeight: '240px',
                  overflowY: 'auto',
                }}
              >
                {imagePreviews.map((src, idx) => (
                  <div
                    key={idx}
                    style={{
                      position: 'relative',
                      height: imagePreviews.length === 1 ? '190px' : '110px',
                      borderRadius: '0.45rem',
                      overflow: 'hidden',
                      backgroundColor: '#0f172a',
                      border: '1px solid #e2e8f0',
                    }}
                  >
                    <img
                      src={src}
                      alt={`Upload preview ${idx + 1}`}
                      style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                    />
                    <button
                      type="button"
                      onClick={() => handleRemoveImageAt(idx)}
                      title="Remove photo"
                      aria-label={`Remove photo ${idx + 1}`}
                      style={{ position: 'absolute', top: '0.35rem', right: '0.35rem', backgroundColor: 'rgba(15, 23, 42, 0.78)', color: '#ffffff', border: 'none', borderRadius: '50%', width: '24px', height: '24px', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                    >
                      <i className="fa-solid fa-xmark" style={{ fontSize: '12px' }}></i>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Add to your post Bar */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', backgroundColor: '#f8fafc' }}>
            <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Add to your post</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Add Photos (up to 10)"
                aria-label="Add Photos"
                style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#15803d', fontSize: '1.05rem' }}
              >
                <i className="fa-solid fa-images"></i>
              </button>
              <button
                type="button"
                onClick={() => setPostType((prev) => (prev === 'event' ? 'announcement' : 'event'))}
                title="Toggle Event"
                aria-label="Toggle Event"
                style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#b45309', fontSize: '1.05rem' }}
              >
                <i className="fa-solid fa-calendar-days"></i>
              </button>
            </div>
          </div>

          {/* Spotlight Expiration */}
          {isUniversityWide && (
            <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '0.625rem', padding: '0.75rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.4rem' }}>
                <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#881337', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  Spotlight Active Until (Required) *
                </label>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexWrap: 'wrap' }}>
                  {[
                    { label: '24h', hours: 24 },
                    { label: '3 Days', hours: 72 },
                    { label: '7 Days', hours: 168 },
                    { label: '14 Days', hours: 336 },
                  ].map((preset) => (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => setSpotlightExpiresAt(getLocalDateTimeValue(preset.hours))}
                      style={{
                        padding: '0.2rem 0.5rem',
                        borderRadius: '999px',
                        border: '1px solid #fda4af',
                        backgroundColor: '#ffffff',
                        color: '#881337',
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {preset.label}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="datetime-local"
                value={spotlightExpiresAt}
                min={getLocalDateTimeValue(0)}
                onChange={(e) => setSpotlightExpiresAt(e.target.value)}
                required
                style={{ width: '100%', padding: '0.45rem 0.65rem', borderRadius: '0.4rem', border: '1px solid #fda4af', backgroundColor: '#ffffff', color: '#0f172a', fontSize: '0.8125rem', fontWeight: 600, boxSizing: 'border-box' }}
              />
            </div>
          )}

          {/* Submit Button */}
          <button
            type="submit"
            disabled={submitting}
            style={{
              width: '100%',
              padding: '0.625rem',
              borderRadius: '0.5rem',
              backgroundColor: '#881337',
              color: '#ffffff',
              fontWeight: 700,
              fontSize: '0.875rem',
              border: 'none',
              cursor: submitting ? 'not-allowed' : 'pointer',
              opacity: submitting ? 0.7 : 1,
            }}
          >
            {submitting ? 'Posting...' : 'Post'}
          </button>
        </form>
        )}
      </div>
    </div>
    </>,
    document.body
  );
}
