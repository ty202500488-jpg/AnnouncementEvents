import { useState, useEffect } from 'react';
import StaffDashboardLayout from '../../assets/components/StaffDashboardLayout';
import '../styles/StaffDashboard.css';
import '../styles/Profile.css';

export default function StaffProfile() {
  const [user, setUser] = useState({
    firstName: 'Alex',
    lastName: 'Rivera',
    program: 'BS Computer Science',
    email: 'alex.rivera@wmsu.edu.ph',
    studentId: '2025-01428',
  });

  const [isEditing, setIsEditing] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [formData, setFormData] = useState({ ...user });
  const [saveMessage, setSaveMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        const initialData = {
          firstName: parsed.first_name || 'Alex',
          lastName: parsed.last_name || 'Rivera',
          program: parsed.program_name || parsed.course || 'BS Computer Science',
          email: parsed.email || 'alex.rivera@wmsu.edu.ph',
          studentId: parsed.student_id || parsed.employee_id || '2025-01428',
        };
        setUser(initialData);
        setFormData(initialData);
      } catch (err) {
        console.error('Failed to parse user from localStorage', err);
      }
    }
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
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
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify({
            firstName: trimmedFirst,
            lastName: trimmedLast
          })
        });
        const data = await res.json();
        if (!res.ok) {
          setErrorMessage(data.message || 'Failed to update profile.');
          return;
        }
      }

      const nextUser = {
        ...user,
        firstName: trimmedFirst,
        lastName: trimmedLast
      };
      setUser(nextUser);
      setFormData(nextUser);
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
      setTimeout(() => setSaveMessage(''), 3000);
    } catch (err) {
      console.error('Failed to save user profile', err);
      setErrorMessage('Network error while updating profile. Please try again.');
    } finally {
      setIsSaving(false);
    }
  };

  const initials = `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.toUpperCase() || 'WM';

  return (
    <StaffDashboardLayout activePage="profile">
      {/* ==================== CENTER MAIN CONTENT (PROFILE MANAGEMENT) ==================== */}
      <main className="lg-col-6 space-y-6 profile-page-main">
        {saveMessage && (
          <div className="alert-success">
            <i className="fa-solid fa-circle-check"></i>
            <span>{saveMessage}</span>
          </div>
        )}

        {errorMessage && (
          <div className="alert-error">
            <i className="fa-solid fa-circle-exclamation"></i>
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Unified Single-Container Profile Card */}
        <section className="card profile-banner-card">
          <div className="profile-cover-frame">
            <div className="profile-cover-bg">
              {!isEditing ? (
                <button
                  type="button"
                  onClick={() => { setErrorMessage(''); setIsEditing(true); }}
                  className="profile-cover-action-btn"
                >
                  <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                  <span>Edit Profile</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => { setErrorMessage(''); setIsEditing(false); setFormData(user); }}
                  className="profile-cover-action-btn is-editing"
                >
                  <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                  <span>Cancel</span>
                </button>
              )}
            </div>
          </div>

          <div className="profile-identity-row">
            <div className="profile-initials-avatar" aria-hidden="true">
              {initials}
            </div>

            <div className="profile-verified-wrap">
              <span className="profile-status-chip">
                <i className={`fa-solid ${isEditing ? 'fa-pen' : 'fa-shield-halved'}`} aria-hidden="true"></i>
                <span>{isEditing ? 'Editing' : 'Verified'}</span>
              </span>
            </div>
          </div>

          <div className="profile-identity-body">
            <h2>{user.firstName} {user.lastName}</h2>
            <p className="profile-program-tag">{user.program}</p>
            <p className="profile-institution">Western Mindanao State University</p>
          </div>

          {/* Details / Edit Form Section (Inside Same Container) */}
          <div className="profile-details-section">
            {!isEditing ? (
              <div className="profile-details-grid">
                <div className="detail-item">
                  <span className="detail-label">
                    <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                    Email Address
                  </span>
                  <span className="detail-value">{user.email}</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">
                    <i className="fa-regular fa-id-badge" aria-hidden="true"></i>
                    Student ID
                  </span>
                  <span className="detail-value">{user.studentId}</span>
                </div>
                <div className="detail-item">
                  <span className="detail-label">
                    <i className="fa-solid fa-building-columns" aria-hidden="true"></i>
                    Program / Department
                  </span>
                  <span className="detail-value">{user.program}</span>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSave} className="profile-form">
                <div className="form-grid">
                  <div className="form-group">
                    <label>
                      <i className="fa-regular fa-user" aria-hidden="true"></i>
                      First Name
                    </label>
                    <input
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
                    <label>
                      <i className="fa-regular fa-user" aria-hidden="true"></i>
                      Last Name
                    </label>
                    <input
                      type="text"
                      name="lastName"
                      value={formData.lastName}
                      onChange={handleChange}
                      className="form-input"
                      required
                    />
                  </div>
                </div>
                <div className="profile-form-actions">
                  <button
                    type="button"
                    onClick={() => { setErrorMessage(''); setIsEditing(false); setFormData(user); }}
                    className="cancel-profile-btn"
                    disabled={isSaving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="save-profile-btn" disabled={isSaving}>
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
            )}
          </div>
        </section>
      </main>
    </StaffDashboardLayout>
  );
}
