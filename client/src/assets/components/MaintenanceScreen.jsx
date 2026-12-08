import React from 'react';
import { useNavigate } from 'react-router-dom';
import { useSystemConfig } from '../../context/SystemConfigContext';
import { performSecureLogout } from './ProtectedRoute';
import defaultLogo from '../images/wmsu-logo.png';

const MaintenanceScreen = () => {
  const navigate = useNavigate();
  const { config, refreshSystemConfig } = useSystemConfig();
  const displayLogo = config.platform_logo || config.university_logo || defaultLogo;

  const handleAdminSignIn = async () => {
    await performSecureLogout();
    navigate('/auth', { replace: true });
  };

  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        background: 'linear-gradient(160deg, #f8f9fb 0%, #f1f5f9 100%)',
      }}
    >
      <div
        style={{
          maxWidth: '520px',
          width: '100%',
          background: '#ffffff',
          border: '1px solid #e2e8f0',
          borderTop: '4px solid #7B0D1E',
          borderRadius: '14px',
          padding: '36px 32px',
          textAlign: 'center',
          boxShadow: '0 12px 32px rgba(15, 23, 42, 0.08)',
        }}
      >
        <div
          style={{
            width: '68px',
            height: '68px',
            margin: '0 auto 18px',
            borderRadius: '16px',
            background: '#fff5f6',
            border: '1px solid #f1c6cd',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          <img
            src={displayLogo}
            alt={config.university_name || 'WMSU'}
            style={{ width: '48px', height: '48px', objectFit: 'contain' }}
          />
        </div>

        <span
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            background: '#fef3c7',
            color: '#92400e',
            border: '1px solid #fde68a',
            borderRadius: '999px',
            padding: '4px 12px',
            fontSize: '0.75rem',
            fontWeight: 700,
            letterSpacing: '0.04em',
            textTransform: 'uppercase',
            marginBottom: '14px',
          }}
        >
          <i className="fa-solid fa-screwdriver-wrench" /> Scheduled Maintenance
        </span>

        <h1 style={{ margin: '0 0 10px', fontSize: '1.4rem', fontWeight: 800, color: '#3D0610' }}>
          {config.system_name || 'WMSU Campus Portal'}
        </h1>

        <p style={{ margin: '0 0 24px', fontSize: '0.94rem', color: '#475569', lineHeight: 1.65 }}>
          {config.maintenance_message ||
            'The system is currently undergoing scheduled maintenance. Please check back shortly.'}
        </p>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', justifyContent: 'center' }}>
          <button
            type="button"
            onClick={() => refreshSystemConfig()}
            style={{
              background: '#7B0D1E',
              color: '#ffffff',
              border: 'none',
              borderRadius: '8px',
              padding: '10px 18px',
              fontWeight: 600,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            <i className="fa-solid fa-rotate-right" style={{ marginRight: '6px' }} />
            Check Status
          </button>

          <button
            type="button"
            onClick={handleAdminSignIn}
            style={{
              background: '#ffffff',
              color: '#334155',
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              padding: '10px 18px',
              fontWeight: 600,
              fontSize: '0.88rem',
              cursor: 'pointer',
            }}
          >
            Administrator Sign In
          </button>
        </div>

        <p style={{ margin: '24px 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
          {config.platform_footer_text || config.university_name}
        </p>
      </div>
    </div>
  );
};

export default MaintenanceScreen;
