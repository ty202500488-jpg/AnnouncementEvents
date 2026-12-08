import React, { createContext, useContext, useState, useEffect, useCallback } from 'react';

const DEFAULT_PUBLIC_CONFIG = {
  system_name: 'WMSU Campus Announcements & Events System',
  system_abbreviation: 'CRIMSON',
  system_description: 'Official announcements and event management portal for Western Mindanao State University.',
  default_language: 'en',
  default_timezone: 'Asia/Manila',
  date_format: 'YYYY-MM-DD',
  time_format: '12h',
  maintenance_mode: false,
  maintenance_message:
    'The WMSU Campus Announcements & Events Portal is currently undergoing scheduled maintenance. Please check back shortly.',
  display_system_announcements: true,
  university_name: 'Western Mindanao State University',
  university_logo: '',
  university_address: '',
  official_website: '',
  official_contact_email: '',
  university_description: '',
  platform_logo: '',
  platform_footer_text: 'Western Mindanao State University — Campus Announcements & Events Management System',
  official_branding_tagline: 'Official Campus Announcements & Events Portal',
  registration_open: true,
  require_student_id_cor_verification: true,
  require_wmsu_email: true,
  permitted_email_domain: 'wmsu.edu.ph',
  active_academic_year: null,
};

const SystemConfigContext = createContext({
  config: DEFAULT_PUBLIC_CONFIG,
  loading: false,
  refreshSystemConfig: async () => {},
});

export function SystemConfigProvider({ children }) {
  const [config, setConfig] = useState(DEFAULT_PUBLIC_CONFIG);
  const [loading, setLoading] = useState(true);

  const refreshSystemConfig = useCallback(async () => {
    try {
      const res = await fetch('/api/system/public-config');
      if (res.ok) {
        const data = await res.json();
        if (data?.config && typeof data.config === 'object') {
          setConfig((prev) => ({ ...prev, ...data.config }));
        }
      }
    } catch (_) {
      // Keep default/last known config silently
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshSystemConfig();
    const onUpdated = () => refreshSystemConfig();
    window.addEventListener('system-config-updated', onUpdated);
    return () => window.removeEventListener('system-config-updated', onUpdated);
  }, [refreshSystemConfig]);

  useEffect(() => {
    if (config.system_name) {
      document.title = config.system_abbreviation
        ? `${config.system_abbreviation} | ${config.system_name}`
        : config.system_name;
    }
  }, [config.system_name, config.system_abbreviation]);

  return (
    <SystemConfigContext.Provider value={{ config, loading, refreshSystemConfig }}>
      {children}
    </SystemConfigContext.Provider>
  );
}

export function useSystemConfig() {
  return useContext(SystemConfigContext);
}

export default SystemConfigContext;
