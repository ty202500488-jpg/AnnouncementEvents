import { useEffect } from 'react';
import { X, ShieldCheck, FileText } from 'lucide-react';

export default function LegalModal({ activeDoc, onChangeDoc, onClose, onAcceptTerms }) {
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
                {isTerms ? 'Terms & Conditions' : 'Privacy Policy'}
              </h3>
              <p className="auth-legal-modal-meta">
                CRIMSON &middot; WMSU Campus Announcements &amp; Events Portal &middot; Effective 2026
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
            Terms &amp; Conditions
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
                Welcome to <strong>CRIMSON</strong>, the official Campus Announcements &amp; Events Portal of{' '}
                <strong>Western Mindanao State University (WMSU)</strong>. By creating an account or accessing
                this system, you agree to comply with the following Terms &amp; Conditions.
              </p>

              <section className="auth-legal-section">
                <h4>1. Eligibility, Registration &amp; Verification</h4>
                <p>
                  CRIMSON is exclusively for bonafide WMSU students, faculty, staff, and authorized university
                  offices and organizations. Student registration requires a valid <code>@wmsu.edu.ph</code>{' '}
                  institutional email, email confirmation, accurate academic details (Student ID, college,
                  program, and year level), and live-captured verification photos of your Certificate of
                  Registration (COR) and WMSU Student ID. Accounts remain subject to administrator verification
                  and correction resubmission when required.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>2. Account Security &amp; Responsibility</h4>
                <p>
                  You are responsible for safeguarding your password and one-time passcodes (OTPs) used for
                  account recovery. All actions performed under your account—including event registrations, QR
                  attendance check-ins, page management, and post submissions—are recorded in system audit logs
                  and are your responsibility. Report suspected unauthorized access to WMSU administrators
                  immediately.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>3. Events, Registrations &amp; QR Attendance</h4>
                <p>
                  Event slots may be subject to capacity limits, registration deadlines, and organizer approval.
                  Attendance check-ins use time-limited QR credentials and active attendance windows managed by
                  event staff. You must only check in for yourself when physically present; sharing, forging, or
                  manipulating QR attendance records is strictly prohibited.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>4. Campus Pages, Posts &amp; Admin Moderation</h4>
                <p>
                  Campus pages, announcements, and events submitted by staff or page managers are subject to
                  administrative review before appearing on the campus feed or enabling registration and
                  attendance activities. WMSU administrators reserve the right to approve, request corrections,
                  decline, archive, or take down any post and suspend accounts that violate university policies.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>5. Acceptable Use &amp; Campus Conduct</h4>
                <p>
                  You agree to use CRIMSON strictly for legitimate academic, co-curricular, and official
                  university communication. You must not impersonate another student, staff member, or office,
                  submit falsified COR/ID documents, bypass security controls, or publish misleading, offensive,
                  or unauthorized content.
                </p>
              </section>

              <section className="auth-legal-section">
                <h4>6. Data Privacy &amp; Policy Updates</h4>
                <p>
                  Personal information and verification documents are handled in accordance with the{' '}
                  <strong>Philippine Data Privacy Act of 2012 (RA 10173)</strong> as detailed in our Privacy
                  Policy. WMSU may update these Terms &amp; Conditions to reflect operational, security, or
                  university policy changes; continued use of the portal constitutes acceptance of the updated
                  terms.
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

        <div className="auth-legal-modal-footer" style={{ gap: '0.6rem' }}>
          {onAcceptTerms ? (
            <>
              <button
                type="button"
                className="btn-auth-secondary"
                onClick={onClose}
                style={{ height: '40px', padding: '0 1.2rem', fontSize: '0.86rem' }}
              >
                Close
              </button>
              <button
                type="button"
                className="btn-auth-submit auth-legal-accept-btn"
                onClick={onAcceptTerms}
              >
                I Agree
              </button>
            </>
          ) : (
            <button type="button" className="btn-auth-submit auth-legal-accept-btn" onClick={onClose}>
              I Understand
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
