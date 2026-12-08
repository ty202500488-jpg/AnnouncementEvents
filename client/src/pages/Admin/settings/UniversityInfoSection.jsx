import React, { useState } from 'react';
import defaultLogo from '../../../assets/images/wmsu-logo.png';

const ALLOWED_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
const MAX_SIZE_BYTES = 2 * 1024 * 1024; // 2 MB

const UniversityInfoSection = ({ settings, errors, onChange }) => {
  const [uploadErrors, setUploadErrors] = useState({});

  const handleImageFile = (field, file) => {
    if (!file) return;
    if (!ALLOWED_TYPES.includes(file.type)) {
      setUploadErrors((prev) => ({
        ...prev,
        [field]: 'Unsupported image format. Please select a PNG, JPG, WEBP, or SVG file.',
      }));
      return;
    }
    if (file.size > MAX_SIZE_BYTES) {
      setUploadErrors((prev) => ({
        ...prev,
        [field]: 'Image file exceeds the 2 MB maximum size limit.',
      }));
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setUploadErrors((prev) => ({ ...prev, [field]: null }));
        onChange(field, reader.result);
      }
    };
    reader.onerror = () => {
      setUploadErrors((prev) => ({ ...prev, [field]: 'Failed to read the selected image file.' }));
    };
    reader.readAsDataURL(file);
  };

  return (
    <div className="settings-section-stack">
      {/* Official University Details */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-building-columns" />
          </div>
          <div>
            <h3>Official University Information</h3>
            <p>
              Institutional identity displayed across official notices, footers, and public pages.
              Leave optional fields blank if not yet published.
            </p>
          </div>
        </div>

        <div className="settings-form-grid">
          <div className="form-group span-2">
            <label htmlFor="university_name">University Name *</label>
            <input
              id="university_name"
              type="text"
              value={settings.university_name || ''}
              onChange={(e) => onChange('university_name', e.target.value)}
              className={errors.university_name ? 'input-error' : ''}
              placeholder="Western Mindanao State University"
            />
            {errors.university_name && <span className="error-text">{errors.university_name}</span>}
          </div>

          <div className="form-group span-2">
            <label htmlFor="university_address">University Address</label>
            <input
              id="university_address"
              type="text"
              value={settings.university_address || ''}
              onChange={(e) => onChange('university_address', e.target.value)}
              placeholder="Enter official campus address..."
            />
            {errors.university_address && (
              <span className="error-text">{errors.university_address}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="official_website">Official Website</label>
            <input
              id="official_website"
              type="url"
              value={settings.official_website || ''}
              onChange={(e) => onChange('official_website', e.target.value)}
              className={errors.official_website ? 'input-error' : ''}
              placeholder="https://..."
            />
            {errors.official_website && (
              <span className="error-text">{errors.official_website}</span>
            )}
          </div>

          <div className="form-group">
            <label htmlFor="official_contact_email">Official Contact Email</label>
            <input
              id="official_contact_email"
              type="email"
              value={settings.official_contact_email || ''}
              onChange={(e) => onChange('official_contact_email', e.target.value)}
              className={errors.official_contact_email ? 'input-error' : ''}
              placeholder="Enter official MISTO / university email..."
            />
            {errors.official_contact_email && (
              <span className="error-text">{errors.official_contact_email}</span>
            )}
          </div>

          <div className="form-group span-2">
            <label htmlFor="university_description">University Description</label>
            <textarea
              id="university_description"
              rows={3}
              value={settings.university_description || ''}
              onChange={(e) => onChange('university_description', e.target.value)}
              placeholder="Brief institutional profile or campus mission..."
            />
            {errors.university_description && (
              <span className="error-text">{errors.university_description}</span>
            )}
          </div>
        </div>
      </div>

      {/* Logos & Official Branding */}
      <div className="settings-card">
        <div className="card-header">
          <div className="card-header-icon">
            <i className="fa-solid fa-palette" />
          </div>
          <div>
            <h3>Official University Branding &amp; Logos</h3>
            <p>
              Preview uploaded logos before saving. Accepted formats: PNG, JPG, WEBP, SVG (max 2 MB).
            </p>
          </div>
        </div>

        <div className="settings-logo-grid">
          {/* University Logo */}
          <div className="settings-logo-box">
            <div className="settings-logo-preview">
              <img
                src={settings.university_logo || defaultLogo}
                alt="University Logo Preview"
              />
            </div>
            <div className="settings-logo-controls">
              <strong>University Logo / Seal</strong>
              <p>Used on official headers, maintenance screens, and institutional notices.</p>
              <div className="settings-logo-actions">
                <label className="btn-secondary-outline" style={{ cursor: 'pointer' }}>
                  <i className="fa-solid fa-upload" /> Upload Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImageFile('university_logo', e.target.files?.[0])}
                  />
                </label>
                {settings.university_logo && (
                  <button
                    type="button"
                    className="btn-link-muted"
                    onClick={() => onChange('university_logo', '')}
                  >
                    Reset to Default
                  </button>
                )}
              </div>
              {(uploadErrors.university_logo || errors.university_logo) && (
                <span className="error-text">
                  {uploadErrors.university_logo || errors.university_logo}
                </span>
              )}
            </div>
          </div>

          {/* Platform Logo */}
          <div className="settings-logo-box">
            <div className="settings-logo-preview">
              <img
                src={settings.platform_logo || defaultLogo}
                alt="Platform Logo Preview"
              />
            </div>
            <div className="settings-logo-controls">
              <strong>Platform Logo</strong>
              <p>Displayed in navigation sidebars and portal authentication headers.</p>
              <div className="settings-logo-actions">
                <label className="btn-secondary-outline" style={{ cursor: 'pointer' }}>
                  <i className="fa-solid fa-upload" /> Upload Logo
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp,image/svg+xml"
                    style={{ display: 'none' }}
                    onChange={(e) => handleImageFile('platform_logo', e.target.files?.[0])}
                  />
                </label>
                {settings.platform_logo && (
                  <button
                    type="button"
                    className="btn-link-muted"
                    onClick={() => onChange('platform_logo', '')}
                  >
                    Reset to Default
                  </button>
                )}
              </div>
              {(uploadErrors.platform_logo || errors.platform_logo) && (
                <span className="error-text">
                  {uploadErrors.platform_logo || errors.platform_logo}
                </span>
              )}
            </div>
          </div>
        </div>

        <div className="settings-form-grid" style={{ marginTop: '1.25rem' }}>
          <div className="form-group">
            <label htmlFor="official_branding_tagline">Official Branding Tagline</label>
            <input
              id="official_branding_tagline"
              type="text"
              value={settings.official_branding_tagline || ''}
              onChange={(e) => onChange('official_branding_tagline', e.target.value)}
              placeholder="Official Campus Announcements & Events Portal"
            />
          </div>

          <div className="form-group">
            <label htmlFor="platform_footer_text">Platform Footer Text</label>
            <input
              id="platform_footer_text"
              type="text"
              value={settings.platform_footer_text || ''}
              onChange={(e) => onChange('platform_footer_text', e.target.value)}
              placeholder="Western Mindanao State University — Campus Announcements & Events Management System"
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default UniversityInfoSection;
