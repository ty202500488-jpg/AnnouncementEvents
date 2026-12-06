import { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { normalizeEventRequirements } from './PortalShellElements';

const WMSU_COURSES = [
  'BS Laws',
  'BS Agriculture',
  'BS Food Technology',
  'BS Agribusiness',
  'Bachelor of Agricultural Technology',
  'BS Accountancy',
  'BA History',
  'BA English',
  'BA Political Science',
  'BA Mass Communication – Journalism',
  'BA Mass Communication – Broadcasting',
  'BS Economics',
  'BS Psychology',
  'BS Architecture',
  'BS Nursing',
  'Asian and Islamic Studies',
  'BS Computer Science (BSCS)',
  'BS Information Technology (BSIT)',
  'ACT AD',
  'ACT NT',
  'BS Forestry',
  'BS Agroforestry',
  'BS Environmental Science',
  'Criminal Justice Education',
  'BS Home Economics',
  'BS Nutrition & Dietetics',
  'BS Hospitality Management',
  'Agricultural and Biosystems Engineering',
  'BS Civil Engineering',
  'BS Computer Engineering',
  'BS Electrical Engineering',
  'BS Electronics Engineering',
  'BS Environmental Engineering',
  'BS Geodetic Engineering',
  'BS Industrial Engineering',
  'BS Mechanical Engineering',
  'BS Sanitary Engineering',
  'Doctor of Medicine',
  'BS Public Administration',
  'BS Physical Education',
  'BS Exercise & Sports Sciences',
  'BS Biology',
  'BS Chemistry',
  'BS Mathematics',
  'BS Statistics',
  'BS Physics',
  'BS Social Work',
  'BS Community Development',
  'Bachelor of Culture and Arts Education',
  'Bachelor of Early Childhood Education',
  'Bachelor of Elementary Education',
  'Bachelor of Secondary Education – English',
  'Bachelor of Secondary Education – Filipino',
  'Bachelor of Secondary Education – Mathematics',
  'Bachelor of Secondary Education – Sciences',
  'Bachelor of Secondary Education – Social Studies',
  'Bachelor of Secondary Education – Values Education',
  'Bachelor of Special Needs Education',
];

const YEAR_LEVELS = [
  '1st Year',
  '2nd Year',
  '3rd Year',
  '4th Year',
  '5th Year',
];

function SearchableDropdownField({ label, value, options, placeholder, autoFilled = false, onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    const onOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutsideClick);
    return () => document.removeEventListener('mousedown', onOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter((opt) => opt.toLowerCase().includes(q));
  }, [options, query]);

  return (
    <div ref={containerRef} style={{ position: 'relative' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem', gap: '0.5rem' }}>
        <label style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>
          {label} <span style={{ color: '#e11d48' }}>*</span>
        </label>
        {autoFilled && (
          <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#047857', whiteSpace: 'nowrap' }}>
            <i className="fa-solid fa-check-circle" style={{ marginRight: '0.25rem' }}></i>
            Auto-filled from profile
          </span>
        )}
      </div>
      <div style={{ position: 'relative' }}>
        <input
          type="text"
          value={isOpen ? query : value}
          placeholder={value || placeholder}
          onFocus={() => {
            setQuery('');
            setIsOpen(true);
          }}
          onChange={(e) => {
            setQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          style={{
            width: '100%',
            padding: '0.6rem 2rem 0.6rem 0.75rem',
            borderRadius: '0.5rem',
            border: isOpen ? '1px solid #881337' : '1px solid #cbd5e1',
            backgroundColor: '#ffffff',
            color: '#0f172a',
            fontSize: '0.875rem',
            boxSizing: 'border-box',
            outline: 'none',
          }}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label={`Toggle ${label} dropdown`}
          onClick={() => {
            setQuery('');
            setIsOpen((prev) => !prev);
          }}
          style={{
            position: 'absolute',
            right: '0.5rem',
            top: '50%',
            transform: 'translateY(-50%)',
            background: 'none',
            border: 'none',
            color: '#64748b',
            cursor: 'pointer',
            padding: '0.2rem',
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <i className={`fa-solid fa-chevron-${isOpen ? 'up' : 'down'}`} style={{ fontSize: '0.75rem' }} aria-hidden="true"></i>
        </button>
      </div>

      {isOpen && (
        <div
          role="listbox"
          aria-label={label}
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            maxHeight: '210px',
            overflowY: 'auto',
            backgroundColor: '#ffffff',
            border: '1px solid #cbd5e1',
            borderRadius: '0.625rem',
            boxShadow: '0 14px 28px rgba(15, 23, 42, 0.14)',
            zIndex: 50,
            padding: '0.25rem',
          }}
        >
          {filteredOptions.length === 0 ? (
            <div style={{ padding: '0.6rem 0.75rem', fontSize: '0.8rem', color: '#64748b', textAlign: 'center' }}>
              No matches found
            </div>
          ) : (
            filteredOptions.map((opt) => {
              const isSelected = opt === value;
              return (
                <button
                  key={opt}
                  type="button"
                  role="option"
                  aria-selected={isSelected}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    onChange(opt);
                    setQuery('');
                    setIsOpen(false);
                  }}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '0.45rem',
                    border: 'none',
                    backgroundColor: isSelected ? '#fff1f2' : 'transparent',
                    color: isSelected ? '#881337' : '#0f172a',
                    fontWeight: isSelected ? 700 : 500,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '0.5rem',
                  }}
                >
                  <span>{opt}</span>
                  {isSelected && <i className="fa-solid fa-check" style={{ fontSize: '0.72rem' }} aria-hidden="true"></i>}
                </button>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}

function compressImageFile(file, maxWidth = 1280, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.onload = () => {
      const dataUrl = reader.result;
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        if (img.width <= maxWidth && file.size <= 900 * 1024) {
          resolve(dataUrl);
          return;
        }
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.round(img.width * scale);
        canvas.height = Math.round(img.height * scale);
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export default function EventRegistrationModal({ event, onClose, onSuccess }) {
  const eventId = event?.id || event?.post_id || event?.event_id;
  const rawRequirements = event?.registration_requirements;
  const requirements = useMemo(
    () => normalizeEventRequirements(rawRequirements),
    [rawRequirements]
  );
  const registrationMode =
    String(event?.registration_mode || 'first_come').toLowerCase() === 'manual_approval'
      ? 'manual_approval'
      : 'first_come';
  const capacity = event?.max_capacity || event?.capacity;
  const registeredCount = event?.registered_count ?? event?.current_registered ?? 0;

  const [prefill, setPrefill] = useState(null);
  const [loadingPrefill, setLoadingPrefill] = useState(() => Boolean(localStorage.getItem('token') && eventId));
  const [values, setValues] = useState({});
  const [autoFilledFields, setAutoFilledFields] = useState({ course: false, year_level: false });
  const [useProfileImage, setUseProfileImage] = useState({ student_id: false, cor: false });
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!eventId || !token) return;
    let active = true;

    (async () => {
      try {
        const res = await fetch(`/api/users/events/${eventId}/registration-prefill`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const data = await res.json().catch(() => ({}));
        if (!active) return;
        const pf = data.prefill || {};
        setPrefill(pf);

        const initialValues = {};
        const initialProfileToggles = { student_id: false, cor: false };
        const initialAutoFilled = {
          full_name: false,
          school_email: false,
          course: false,
          year_level: false,
        };

        for (const req of requirements) {
          let storedUser = {};
          try {
            storedUser = JSON.parse(localStorage.getItem('user') || '{}');
          } catch (_) {}

          if (req.id === 'full_name') {
            const fallbackName = [storedUser.first_name, storedUser.middle_initial, storedUser.last_name]
              .map((p) => String(p || '').trim())
              .filter(Boolean)
              .join(' ');
            const resolvedName = pf.full_name || fallbackName || '';
            initialValues[req.id] = resolvedName;
            initialAutoFilled.full_name = Boolean(resolvedName);
          } else if (req.id === 'school_email') {
            const resolvedEmail = pf.email || storedUser.email || '';
            initialValues[req.id] = resolvedEmail;
            initialAutoFilled.school_email = Boolean(resolvedEmail);
          } else if (req.id === 'course_and_year') {
            let resolvedCourse = '';
            let resolvedYear = '';
            const rawCourseAndYear = pf.course_and_year && pf.course_and_year !== 'Staff / Campus Member'
              ? pf.course_and_year
              : '';

            if (rawCourseAndYear) {
              const parts = rawCourseAndYear.split('•').map((p) => p.trim()).filter(Boolean);
              resolvedCourse = parts[0] || '';
              resolvedYear = parts[1] || '';
            }

            const userRole = String(pf.role_name || storedUser.role_name || storedUser.role || '').toLowerCase();
            const isNonStudentUser = userRole === 'staff' || userRole === 'admin' || Number(storedUser.role_id) === 2 || Number(storedUser.role_id) === 1;

            if (!resolvedCourse) {
              resolvedCourse =
                storedUser.program_name ||
                storedUser.course ||
                storedUser.program ||
                pf.department_name ||
                storedUser.department_name ||
                (isNonStudentUser ? 'Staff / Campus Member' : '');
            }
            if (!resolvedYear) {
              resolvedYear = storedUser.year_level || '';
            }

            initialValues.course = resolvedCourse;
            initialValues.year_level = resolvedYear;
            initialValues.course_and_year = [resolvedCourse, resolvedYear].filter(Boolean).join(' • ');
            initialAutoFilled.course = Boolean(resolvedCourse) && !isNonStudentUser;
            initialAutoFilled.year_level = Boolean(resolvedYear) && !isNonStudentUser;
          } else if (req.id === 'student_id' && pf.has_saved_student_id_image) {
            initialProfileToggles.student_id = true;
          } else if (req.id === 'cor' && pf.has_saved_cor_image) {
            initialProfileToggles.cor = true;
          }
        }
        setAutoFilledFields(initialAutoFilled);
        setValues(initialValues);
        setUseProfileImage(initialProfileToggles);
      } catch (err) {
        console.error('Failed to load prefill:', err);
      } finally {
        if (active) setLoadingPrefill(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [eventId, requirements]);

  if (!event) return null;

  const handleImageUpload = async (reqId, file) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, WEBP).');
      return;
    }
    if (file.size > 8 * 1024 * 1024) {
      setErrorMsg('Image must be 8MB or smaller.');
      return;
    }
    setErrorMsg('');
    try {
      const compressed = await compressImageFile(file);
      setValues((prev) => ({ ...prev, [reqId]: compressed }));
      if (reqId === 'student_id' || reqId === 'cor') {
        setUseProfileImage((prev) => ({ ...prev, [reqId]: false }));
      }
    } catch {
      setErrorMsg('Could not process selected image.');
    }
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setErrorMsg('');

    const token = localStorage.getItem('token');
    if (!token) {
      setErrorMsg('Please sign in to register.');
      return;
    }

    const submissionData = {};
    for (const req of requirements) {
      if (req.fieldType === 'image') {
        if ((req.id === 'student_id' || req.id === 'cor') && useProfileImage[req.id]) {
          submissionData[req.id] = { useProfileImage: true };
        } else if (values[req.id]) {
          submissionData[req.id] = values[req.id];
        } else {
          setErrorMsg(`Please provide: ${req.label}.`);
          return;
        }
      } else if (req.id === 'course_and_year') {
        let storedRole = '';
        try {
          const su = JSON.parse(localStorage.getItem('user') || '{}');
          storedRole = String(prefill?.role_name || su.role_name || su.role || '').toLowerCase();
        } catch (_) {}
        const isNonStudentUser = storedRole === 'staff' || storedRole === 'admin';
        const courseVal = String(values.course || '').trim();
        const yearVal = String(values.year_level || '').trim();
        if (!courseVal) {
          setErrorMsg(isNonStudentUser ? 'Please enter or select your Department / Course.' : 'Please select your Course.');
          return;
        }
        if (!isNonStudentUser && !yearVal) {
          setErrorMsg('Please select your Year Level.');
          return;
        }
        submissionData.course = courseVal;
        if (yearVal) submissionData.year_level = yearVal;
        submissionData.course_and_year = [courseVal, yearVal].filter(Boolean).join(' • ');
      } else {
        const val = String(values[req.id] || '').trim();
        if (!val) {
          setErrorMsg(`Please complete: ${req.label}.`);
          return;
        }
        submissionData[req.id] = val;
      }
    }

    setSubmitting(true);
    try {
      const res = await fetch(`/api/users/events/${eventId}/register`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ submission_data: submissionData }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setErrorMsg(data.message || 'Failed to submit registration.');
        return;
      }
      onSuccess?.(data, eventId);
    } catch {
      setErrorMsg('Network error while submitting registration.');
    } finally {
      setSubmitting(false);
    }
  };

  return createPortal(
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.6)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1300,
        padding: '1rem',
      }}
      onClick={() => !submitting && onClose?.()}
    >
      <div
        role="dialog"
        aria-modal="true"
        style={{
          backgroundColor: '#ffffff',
          borderRadius: '1.125rem',
          width: '100%',
          maxWidth: '640px',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 28px 60px rgba(15, 23, 42, 0.28)',
          border: '1px solid #e2e8f0',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1rem 1.35rem',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.75rem',
            backgroundColor: '#ffffff',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
            <span
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '11px',
                backgroundColor: '#ffe4e6',
                color: '#881337',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.05rem',
                flexShrink: 0,
              }}
              aria-hidden="true"
            >
              <i className="fa-solid fa-clipboard-check"></i>
            </span>
            <div style={{ minWidth: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                  {event.title || event.event_title}
                </h3>
                <span style={{ fontSize: '0.66rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.05em', padding: '0.14rem 0.5rem', borderRadius: '9999px', backgroundColor: '#ffe4e6', color: '#881337', flexShrink: 0 }}>
                  Registration
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap', marginTop: '0.18rem', fontSize: '0.75rem', color: '#64748b' }}>
                <span style={{ fontWeight: 600, color: '#881337' }}>
                  {registrationMode === 'manual_approval' ? 'Requires Organizer Approval' : 'Instant Registration'}
                </span>
                <span>•</span>
                <span>
                  {capacity ? `${registeredCount} / ${capacity} Slots` : `${registeredCount} Registered`}
                </span>
              </div>
            </div>
          </div>
          <button
            type="button"
            disabled={submitting}
            onClick={onClose}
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
            aria-label="Close registration modal"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Form Body + Pinned Footer */}
        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', flex: 1, minHeight: 0 }}>
          <div style={{ overflowY: 'auto', flex: 1, padding: '1.25rem 1.35rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
          {event.registration_status === 'Rejected' && event.rejection_reason && (
            <div style={{ padding: '0.75rem 0.875rem', borderRadius: '0.625rem', backgroundColor: '#fff1f2', border: '1px solid #fecdd3', color: '#9f1239', fontSize: '0.8125rem' }}>
              <strong>Previous Decline Reason:</strong> {event.rejection_reason}
            </div>
          )}

          {errorMsg && (
            <div style={{ padding: '0.7rem 0.875rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8125rem', fontWeight: 600 }}>
              <i className="fa-solid fa-circle-exclamation" style={{ marginRight: '0.4rem' }}></i>
              {errorMsg}
            </div>
          )}

          {loadingPrefill ? (
            <div style={{ padding: '2rem 1rem', textAlign: 'center', color: '#64748b', fontSize: '0.875rem' }}>
              <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#881337', marginRight: '0.5rem' }}></i>
              Loading your account details...
            </div>
          ) : requirements.length === 0 ? (
            <div style={{ padding: '0.875rem 1rem', borderRadius: '0.625rem', backgroundColor: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.875rem', color: '#334155', lineHeight: 1.5 }}>
              {registrationMode === 'manual_approval'
                ? 'No extra documents are required. Click Submit Request below to send your registration for organizer approval.'
                : 'No extra documents are required. Click Confirm Registration below to reserve your slot immediately.'}
            </div>
          ) : (
            requirements.map((req) => {
              if (req.fieldType === 'image') {
                const canUseSaved =
                  (req.id === 'student_id' && prefill?.has_saved_student_id_image) ||
                  (req.id === 'cor' && prefill?.has_saved_cor_image);
                const savedUrl =
                  req.id === 'student_id' ? prefill?.student_id_image_url : prefill?.cor_image_url;
                const usingSaved = Boolean(useProfileImage[req.id]);
                const previewUrl = usingSaved ? savedUrl : values[req.id];

                return (
                  <div key={req.id} style={{ border: '1px solid #e2e8f0', borderRadius: '0.75rem', padding: '0.875rem', backgroundColor: '#f8fafc' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', flexWrap: 'wrap', marginBottom: '0.5rem' }}>
                      <label style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>
                        {req.label} <span style={{ color: '#e11d48' }}>*</span>
                      </label>
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#64748b', backgroundColor: '#ffffff', border: '1px solid #e2e8f0', padding: '0.12rem 0.5rem', borderRadius: '9999px' }}>
                        Image Upload
                      </span>
                    </div>

                    {canUseSaved && (
                      <label style={{ display: 'inline-flex', alignItems: 'center', gap: '0.45rem', fontSize: '0.8125rem', fontWeight: 600, color: '#881337', cursor: 'pointer', marginBottom: '0.625rem' }}>
                        <input
                          type="checkbox"
                          checked={usingSaved}
                          onChange={(e) => setUseProfileImage((prev) => ({ ...prev, [req.id]: e.target.checked }))}
                          style={{ accentColor: '#881337' }}
                        />
                        <span>Use saved {req.id === 'cor' ? 'COR' : 'Student ID'} from my profile</span>
                      </label>
                    )}

                    {!usingSaved && (
                      <div>
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleImageUpload(req.id, e.target.files?.[0])}
                          style={{ fontSize: '0.8125rem', color: '#334155', width: '100%' }}
                        />
                      </div>
                    )}

                    {previewUrl && (
                      <div style={{ marginTop: '0.625rem', borderRadius: '0.5rem', overflow: 'hidden', border: '1px solid #cbd5e1', maxHeight: '160px', backgroundColor: '#ffffff', display: 'flex', justifyContent: 'center' }}>
                        <img src={previewUrl} alt={req.label} style={{ maxHeight: '160px', width: 'auto', objectFit: 'contain' }} />
                      </div>
                    )}
                  </div>
                );
              }

              if (req.id === 'course_and_year') {
                return (
                  <div
                    key={req.id}
                    style={{
                      display: 'grid',
                      gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                      gap: '0.75rem',
                    }}
                  >
                    <SearchableDropdownField
                      label="Course"
                      value={values.course || ''}
                      options={WMSU_COURSES}
                      placeholder="Search course..."
                      autoFilled={autoFilledFields.course}
                      onChange={(selectedCourse) =>
                        setValues((prev) => ({
                          ...prev,
                          course: selectedCourse,
                          course_and_year: [selectedCourse, prev.year_level].filter(Boolean).join(' • '),
                        }))
                      }
                    />
                    <SearchableDropdownField
                      label="Year Level"
                      value={values.year_level || ''}
                      options={YEAR_LEVELS}
                      placeholder="Select year..."
                      autoFilled={autoFilledFields.year_level}
                      onChange={(selectedYear) =>
                        setValues((prev) => ({
                          ...prev,
                          year_level: selectedYear,
                          course_and_year: [prev.course, selectedYear].filter(Boolean).join(' • '),
                        }))
                      }
                    />
                  </div>
                );
              }

              const isAutoFilledField = Boolean(autoFilledFields[req.id]);
              const isLocked = Boolean(req.locked) || isAutoFilledField;
              return (
                <div key={req.id}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.35rem' }}>
                    <label style={{ fontSize: '0.8125rem', fontWeight: 700, color: '#0f172a' }}>
                      {req.label} <span style={{ color: '#e11d48' }}>*</span>
                    </label>
                    {isLocked && (
                      <span style={{ fontSize: '0.7rem', fontWeight: 600, color: '#047857' }}>
                        <i className="fa-solid fa-lock" style={{ marginRight: '0.25rem' }}></i>
                        Auto-filled from profile
                      </span>
                    )}
                  </div>
                  <input
                    type={req.id === 'school_email' ? 'email' : 'text'}
                    value={values[req.id] || ''}
                    readOnly={isLocked}
                    required
                    placeholder={`Enter ${req.label.toLowerCase()}...`}
                    onChange={(e) => {
                      if (isLocked) return;
                      setValues((prev) => ({ ...prev, [req.id]: e.target.value }));
                    }}
                    style={{
                      width: '100%',
                      padding: '0.6rem 0.75rem',
                      borderRadius: '0.5rem',
                      border: '1px solid #cbd5e1',
                      backgroundColor: isLocked ? '#f1f5f9' : '#ffffff',
                      color: isLocked ? '#475569' : '#0f172a',
                      fontSize: '0.875rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              );
            })
          )}

          </div>

          {/* Pinned Footer Buttons */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'flex-end',
              alignItems: 'center',
              gap: '0.65rem',
              padding: '0.9rem 1.35rem',
              borderTop: '1px solid #e2e8f0',
              backgroundColor: '#f8fafc',
              flexShrink: 0,
            }}
          >
            <button
              type="button"
              disabled={submitting}
              onClick={onClose}
              style={{
                padding: '0.55rem 1.05rem',
                borderRadius: '0.55rem',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#334155',
                fontWeight: 600,
                fontSize: '0.8125rem',
                cursor: 'pointer',
              }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || loadingPrefill}
              style={{
                padding: '0.55rem 1.3rem',
                borderRadius: '0.55rem',
                border: 'none',
                background: 'linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)',
                color: '#ffffff',
                fontWeight: 700,
                fontSize: '0.8125rem',
                cursor: submitting || loadingPrefill ? 'not-allowed' : 'pointer',
                opacity: submitting || loadingPrefill ? 0.65 : 1,
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.45rem',
                boxShadow: '0 4px 10px rgba(123, 13, 30, 0.22)',
              }}
            >
              <i className={`fa-solid ${submitting ? 'fa-spinner fa-spin' : 'fa-check'}`} aria-hidden="true"></i>
              <span>
                {submitting
                  ? 'Submitting...'
                  : registrationMode === 'manual_approval'
                    ? 'Submit for Approval'
                    : 'Confirm Registration'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
}
