import { useEffect } from 'react';
import { X, ShieldCheck, FileText } from 'lucide-react';

export default function LegalModal({ activeDoc, onChangeDoc, onClose }) {
  useEffect(() => {
    if (!activeDoc) return undefined;
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeDoc, onClose]);

  if (!activeDoc) return null;

  const isTerms = activeDoc === 'terms';

  return (
    <div
      className="auth-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="legal-modal-title"
      onClick={onClose}
    >
      <div className="auth-modal-card auth-legal-modal" onClick={(e) => e.stopPropagation()}>
        <div className="auth-legal-modal-header">
          <div className="auth-legal-modal-title-wrap">
            <span className="auth-legal-modal-icon" aria-hidden="true">
              {isTerms ? <FileText size={18} /> : <ShieldCheck size={18} />}
            </span>
            <div>
              <h3 id="legal-modal-title" className="auth-legal-modal-title">
                {isTerms ? 'Terms of Service' : 'Privacy Policy'}
              </h3>
              <p className="auth-legal-modal-meta">
                CRIMSON &middot; WMSU Campus Portal &middot; Effective 2026
              </p>
            </div>
          </div>

          <button
            type="button"
            className="auth-legal-close-btn"
            onClick={onClose}
            aria-label="Close legal dialog"
          >
            <X size={18} />
          </button>
        </div>

        <div className="auth-legal-tabs" role="tablist" aria-label="Legal documents">
          <button
            type="button"
            role="tab"
            aria-selected={isTerms}
            className={`auth-legal-tab ${isTerms ? 'is-active' : ''}`}
            onClick={() => onChangeDoc('terms')}
          >
            Terms of Service
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={!isTerms}
            className={`auth-legal-tab ${!isTerms ? 'is-active' : ''}`}
            onClick={() => onChangeDoc('privacy')}
          >
            Privacy Policy
          </button>
        </div>

        <div className="auth-legal-body">
          {isTerms ? (
            <>
              <p className="auth-legal-intro">
                Welcome to <strong>CRIMSON</strong>, the official campus announcements and events portal for{' '}
                <strong>Western Mindanao State University (WMSU)</strong>. By accessing or signing in to this
                platform, you agree to be bound by the following terms.
              </p>

              <section className="auth-legal-section">
                <h4>1. Eligibility &amp; Institutional Accounts</h4>
                <p>
                  Access to CRIMSON is intended for bonafide WMSU students, faculty, staff, and authorized
                  campus organizations. You must register using a valid <code>@wmsu.edu.ph</code> email address
                  and provide accurate personal and academic details, including live verification photos of your
                  Certificate of Registration (COR) and WMSU Student ID when required.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>2. Account Security &amp; Responsibility</h4>
                <p>
                  You are responsible for maintaining the confidentiality of your login credentials and one-time
                  passcodes (OTPs). Any activity performed under your account—including event registrations, QR
                  attendance check-ins, and official page postings—is your responsibility. Notify system
                  administrators immediately if you suspect unauthorized access.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>3. Acceptable Use &amp; Campus Conduct</h4>
                <p>
                  You agree to use CRIMSON strictly for legitimate academic, co-curricular, and university
                  communication purposes. You must not impersonate another student or office, submit falsified
                  verification documents, manipulate QR attendance records, or publish misleading, offensive,
                  or unauthorized content.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>4. Announcements, Events &amp; Moderation</h4>
                <p>
                  University and college announcements, event schedules, and registration slots are managed by
                  authorized WMSU administrators and staff page managers. Administrators reserve the right to
                  review, approve, archive, or remove posts and suspend accounts that violate university
                  policies.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>5. Updates to These Terms</h4>
                <p>
                  WMSU may update these Terms of Service to reflect operational, security, or policy changes.
                  Continued use of the portal after updates constitutes acceptance of the revised terms.
                </p>
              </section>
            </>
          ) : (
            <>
              <p className="auth-legal-intro">
                <strong>CRIMSON</strong> is committed to safeguarding the personal data of Western Mindanao
                State University students, faculty, and staff in accordance with the{' '}
                <strong>Philippine Data Privacy Act of 2012 (Republic Act No. 10173)</strong>.
              </p>

              <section className="auth-legal-section">
                <h4>1. Information We Collect</h4>
                <ul>
                  <li>
                    <strong>Identity &amp; Academic Profile:</strong> Student ID, full name, college/department,
                    program/course, year level, and institutional <code>@wmsu.edu.ph</code> email address.
                  </li>
                  <li>
                    <strong>Verification Documents:</strong> Live-captured photos of your Certificate of
                    Registration (COR) and WMSU Student ID submitted during student onboarding or re-verification.
                  </li>
                  <li>
                    <strong>Portal Activity:</strong> Event registrations, QR check-in attendance logs, followed
                    campus pages, and notification preferences.
                  </li>
                </ul>
              </section>

              <section className="auth-legal-section">
                <h4>2. How We Use Your Data</h4>
                <p>
                  Your information is used exclusively to verify your WMSU affiliation, deliver targeted
                  university and college announcements, process event registrations and attendance reports,
                  send account security OTPs, and maintain system integrity through audit logs.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>3. Access Control &amp; Data Security</h4>
                <p>
                  Verification documents and attendance records are accessible only to authorized WMSU
                  administrators and event organizers on a strict need-to-know basis. Passwords are stored
                  using secure cryptographic hashing, and we do not sell or share personal data with third-party
                  advertisers.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>4. Data Retention</h4>
                <p>
                  Account and event records are retained while your institutional account remains active or as
                  required for official university reporting and compliance purposes.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>5. Your Privacy Rights</h4>
                <p>
                  You have the right to access, update, or request correction of your personal information
                  through your portal profile settings or by contacting the WMSU System Administration / Data
                  Protection Office.
                </p>
              </section>
            </>
          )}
        </div>

        <div className="auth-legal-modal-footer">
          <button type="button" className="btn-auth-submit auth-legal-accept-btn" onClick={onClose}>
            I Understand
          </button>
        </div>
      </div>
    </div>
  );
}
