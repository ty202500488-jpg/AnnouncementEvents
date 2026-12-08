import React, { useState, useEffect, useCallback, useMemo } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminAccountActions from '../../assets/components/AdminAccountActions';
import Pagination from '../../assets/components/Pagination';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import AdminSchoolYearTurnoverSection from '../../assets/components/AdminSchoolYearTurnoverSection';
import { SidebarCollapseToggle, SidebarTooltip } from '../../assets/components/CollapsibleSidebarPrimitives';
import { useSidebar } from '../../context/SidebarContext';
import { useSystemConfig } from '../../context/SystemConfigContext';
import logo from '../../assets/images/wmsu-logo.png';
import SettingsOverview from './settings/SettingsOverview';
import GeneralSettingsSection from './settings/GeneralSettingsSection';
import UniversityInfoSection from './settings/UniversityInfoSection';
import ContentPoliciesSection from './settings/ContentPoliciesSection';
import UserAccessSection from './settings/UserAccessSection';
import NotificationSettingsSection from './settings/NotificationSettingsSection';
import SecuritySettingsSection from './settings/SecuritySettingsSection';
import DataManagementSection from './settings/DataManagementSection';
import '../styles/SystemSettings.css';
import '../styles/MyPageSettings.css';

const DEFAULT_SETTINGS = {
  // General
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

  // University Information
  university_name: 'Western Mindanao State University',
  university_logo: '',
  university_address: '',
  official_website: '',
  official_contact_email: '',
  university_description: '',
  platform_logo: '',
  platform_footer_text: 'Western Mindanao State University — Campus Announcements & Events Management System',
  official_branding_tagline: 'Official Campus Announcements & Events Portal',

  // Content & Approval Policies
  require_approval_public_announcements: true,
  require_approval_campus_wide: true,
  permitted_announcement_audiences: ['Public', 'Followers', 'Private'],
  allow_staff_edit_announcements: true,
  allow_staff_delete_announcements: true,
  enable_pinned_posts: true,
  enable_admin_moderation: true,
  default_announcement_category: 'General',
  default_expiration_days: 14,
  max_pinned_announcements: 5,
  allow_urgent_announcements: true,

  // Event Policies
  enable_event_registration_default: true,
  enable_qr_attendance: true,
  require_approval_events: true,
  allow_staff_manage_events: true,
  allow_staff_correct_attendance: true,
  auto_mark_absent_on_session_close: true,
  qr_refresh_interval_seconds: 30,
  allow_event_cancellation_with_reason: true,
  default_event_visibility: 'campus-only',
  default_registration_capacity: 100,
  registration_closing_lead_hours: 2,

  // Page Policies
  require_admin_validation_pages: true,
  allow_page_suspension: true,
  allow_page_archiving: true,
  enable_ownership_transfer_requests: true,
  require_reason_page_moderation: true,
  page_creation_permission: 'verified_staff',

  // User & Access Management
  registration_open: true,
  require_student_id_cor_verification: true,
  require_wmsu_email: true,
  permitted_email_domain: 'wmsu.edu.ph',
  require_email_activation: true,
  allow_admin_account_suspension: true,
  pending_verification_expire_days: 7,

  // Notifications
  enable_in_app_notifications: true,
  notify_new_registration: true,
  notify_student_verification: true,
  notify_pending_approval: true,
  notify_approval_decision: true,
  notify_page_validation: true,
  notify_ownership_transfer: true,
  notify_event_registration: true,
  notify_event_cancellation: true,
  notify_university_announcements: true,
  enable_email_notifications: false,
  email_sender_name: 'CRIMSON — WMSU',
  email_template_footer: 'Western Mindanao State University. Automated System Notification — Please do not reply.',
  email_notify_verification: true,
  email_notify_approval_decision: true,
  email_notify_event_updates: false,

  // Security
  min_password_length: 8,
  max_login_attempts: 5,
  lockout_duration_minutes: 15,
  session_timeout_minutes: 30,
  enable_rate_limiting: true,
  enforce_strong_admin_auth: true,

  // Data Management
  retention_audit_logs_days: 365,
  retention_archived_posts_days: 1095,
  retention_notifications_days: 180,
  backup_include_audit_logs: true,
};

const SENSITIVE_KEYS = new Set([
  'maintenance_mode',
  'registration_open',
  'require_student_id_cor_verification',
  'require_wmsu_email',
  'require_email_activation',
  'require_approval_public_announcements',
  'require_approval_campus_wide',
  'require_approval_events',
  'require_admin_validation_pages',
  'enable_admin_moderation',
  'min_password_length',
  'max_login_attempts',
  'lockout_duration_minutes',
  'session_timeout_minutes',
  'enable_rate_limiting',
  'enforce_strong_admin_auth',
]);

const DEFAULT_ACADEMIC_YEAR = {
  id: null,
  start_year: 2026,
  end_year: 2027,
  semester: '1st Semester',
  start_date: '2026-08-01',
  end_date: '2027-05-31',
  status: 'Active',
  is_active: true,
};

const SystemSettings = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const { isCollapsed, toggleCollapsed } = useSidebar();
  const { refreshSystemConfig } = useSystemConfig();

  const [activeTab, setActiveTab] = useState('overview');
  const [navSearch, setNavSearch] = useState('');
  const [settings, setSettings] = useState(DEFAULT_SETTINGS);
  const [savedSettings, setSavedSettings] = useState(DEFAULT_SETTINGS);
  const [overview, setOverview] = useState(null);
  const [sensitiveConfirm, setSensitiveConfirm] = useState({
    isOpen: false,
    title: '',
    message: '',
    changedKeys: [],
    pendingOverride: null,
    reason: '',
  });

  // Active School Year & History State
  const [activeSchoolYear, setActiveSchoolYear] = useState(DEFAULT_ACADEMIC_YEAR);
  const [academicHistory, setAcademicHistory] = useState([]);

  // School Year Form State (Create)
  const [createYearModalOpen, setCreateYearModalOpen] = useState(false);
  const [syForm, setSyForm] = useState({
    start_year: 2027,
    end_year: 2028,
    semester: '1st Semester',
    start_date: '2027-08-01',
    end_date: '2028-05-31',
    status: 'Upcoming',
    set_active: false,
  });
  const [editYearModal, setEditYearModal] = useState({
    isOpen: false,
    id: null,
    start_year: 2027,
    end_year: 2028,
    semester: '1st Semester',
    start_date: '',
    end_date: '',
    status: 'Upcoming',
    saving: false,
    errors: {},
  });

  // School Year & Grouped Section Sub-Tabs
  const [sySubTab, setSySubTab] = useState('years'); // 'years' | 'turnover'
  const [generalSubTab, setGeneralSubTab] = useState('general'); // 'general' | 'university'
  const [usersSubTab, setUsersSubTab] = useState('users'); // 'users' | 'notifications'
  const [securitySubTab, setSecuritySubTab] = useState('security'); // 'security' | 'data'
  const [sySearch, setSySearch] = useState('');
  const [syStatusFilter, setSyStatusFilter] = useState('all');
  const [syPage, setSyPage] = useState(1);
  const [syPageSize, setSyPageSize] = useState(10);

  // School Year Switching Confirmation Modal State
  const [switchModalOpen, setSwitchModalOpen] = useState(false);
  const [targetSwitchYear, setTargetSwitchYear] = useState(null); // either existing row or 'from_form'
  const [switchingLoading, setSwitchingLoading] = useState(false);
  const [activationPreview, setActivationPreview] = useState(null);
  const [activationPreviewLoading, setActivationPreviewLoading] = useState(false);

  // School Year History Details Modal (Read-only Inspector)
  const [yearDetailsModal, setYearDetailsModal] = useState({
    isOpen: false,
    loading: false,
    data: null,
    error: '',
  });

  // Categories & Colleges/Departments State (Part 16)
  const [categories, setCategories] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [catPage, setCatPage] = useState(1);
  const [catPageSize, setCatPageSize] = useState(10);
  const [deptPage, setDeptPage] = useState(1);
  const [deptPageSize, setDeptPageSize] = useState(10);
  const [catForm, setCatForm] = useState({ id: null, name: '', description: '' });
  const [deptForm, setDeptForm] = useState({ id: null, code: '', name: '', status: 'Active' });
  const [editCatModal, setEditCatModal] = useState({ isOpen: false, id: null, name: '', description: '', saving: false });
  const [editDeptModal, setEditDeptModal] = useState({ isOpen: false, id: null, code: '', name: '', status: 'Active', saving: false });
  const [createCatModalOpen, setCreateCatModalOpen] = useState(false);
  const [createDeptModalOpen, setCreateDeptModalOpen] = useState(false);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [metadata, setMetadata] = useState({ updatedAt: null, updatedBy: null, emailConfigured: true });
  const [errors, setErrors] = useState({});
  const [toast, setToast] = useState(null);
  const [showResetConfirmModal, setShowResetConfirmModal] = useState(false);

  // Sync URL query param ?tab=academic-year etc.
  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const tabParam = params.get('tab');
    if (tabParam === 'academic-year' || tabParam === 'academic_year' || tabParam === 'school-year') {
      setActiveTab('academic_year');
    } else if (tabParam === 'university') {
      setActiveTab('general');
      setGeneralSubTab('university');
    } else if (tabParam === 'announcements' || tabParam === 'events' || tabParam === 'pages') {
      setActiveTab('content');
    } else if (tabParam === 'registration') {
      setActiveTab('users');
      setUsersSubTab('users');
    } else if (tabParam === 'notifications') {
      setActiveTab('users');
      setUsersSubTab('notifications');
    } else if (tabParam === 'data') {
      setActiveTab('security');
      setSecuritySubTab('data');
    } else if (
      tabParam &&
      ['overview', 'general', 'content', 'taxonomy', 'users', 'security'].includes(tabParam)
    ) {
      setActiveTab(tabParam);
    }
  }, [location.search]);

  const changedKeys = useMemo(() => {
    return Object.keys(DEFAULT_SETTINGS).filter(
      (k) => JSON.stringify(settings[k]) !== JSON.stringify(savedSettings[k])
    );
  }, [settings, savedSettings]);

  const isSettingsDirty = changedKeys.length > 0;
  const isDirty = isSettingsDirty;

  const showNotification = (type, message) => {
    setToast({ type, message });
    setTimeout(() => {
      setToast(null);
    }, 4500);
  };

  const getHeaders = () => {
    const token = localStorage.getItem('token');
    return {
      'Content-Type': 'application/json',
      Authorization: token ? `Bearer ${token}` : '',
    };
  };

  // Fetch Settings, School Years, Categories, and Departments
  const fetchSettings = useCallback(async () => {
    setLoading(true);
    try {
      const headers = getHeaders();

      const [settingsRes, ayRes, catRes, deptRes] = await Promise.all([
        fetch('/api/admin/settings', { headers }),
        fetch('/api/admin/academic-years?limit=100', { headers }),
        fetch('/api/admin/categories', { headers }),
        fetch('/api/admin/departments', { headers })
      ]);

      if (settingsRes.ok) {
        const data = await settingsRes.json();
        if (data.settings) {
          const merged = { ...DEFAULT_SETTINGS, ...data.settings };
          setSettings(merged);
          setSavedSettings(merged);
          setOverview(data.overview || null);
          setMetadata({
            updatedAt: data.metadata?.updatedAt || data.updatedAt || null,
            updatedBy: data.metadata?.updatedBy || data.updatedBy || 'System Administrator',
            emailConfigured: data.metadata?.emailConfigured ?? false,
            emailTransport: data.metadata?.emailTransport || {},
          });
        }
      }

      if (ayRes.ok) {
        const ayData = await ayRes.json();
        const activeSource = ayData.activePeriod || ayData.current;
        if (activeSource) {
          const fmtStart = activeSource.start_date
            ? String(activeSource.start_date).slice(0, 10)
            : `${activeSource.start_year}-08-01`;
          const fmtEnd = activeSource.end_date
            ? String(activeSource.end_date).slice(0, 10)
            : `${activeSource.end_year}-05-31`;

          const activeAY = {
            id: activeSource.id || activeSource.academic_year_id,
            start_year: activeSource.start_year,
            end_year: activeSource.end_year,
            semester: activeSource.semester,
            start_date: fmtStart,
            end_date: fmtEnd,
            status: activeSource.status || (activeSource.is_active ? 'Active' : 'Archived'),
            is_active: Boolean(activeSource.is_active),
          };
          setActiveSchoolYear(activeAY);

          // Suggest next upcoming school year in Create form
          const nextStart = Number(activeSource.start_year) + 1;
          setSyForm((prev) => ({
            ...prev,
            start_year: nextStart,
            end_year: nextStart + 1,
            start_date: `${nextStart}-08-01`,
            end_date: `${nextStart + 1}-05-31`,
          }));
        }
        if (Array.isArray(ayData.history)) {
          setAcademicHistory(ayData.history);
        }
      }

      if (catRes.ok) {
        const catData = await catRes.json();
        setCategories(catData.categories || []);
      }

      if (deptRes.ok) {
        const deptData = await deptRes.json();
        setDepartments(deptData.departments || []);
      }
    } catch (err) {
      console.warn('Error fetching system settings:', err);
      showNotification('error', 'Unable to synchronize settings with server.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSettings();
  }, [fetchSettings]);

  const handleChange = (field, value) => {
    setSettings((prev) => ({ ...prev, [field]: value }));
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: null }));
  };

  const handleSyFormChange = (field, value) => {
    setSyForm((prev) => {
      const updated = { ...prev, [field]: value };
      if (field === 'start_year') {
        const startY = parseInt(value, 10);
        if (!isNaN(startY) && startY >= 2000 && startY <= 2100) {
          updated.end_year = startY + 1;
          updated.start_date = `${startY}-08-01`;
          updated.end_date = `${startY + 1}-05-31`;
        }
      }
      return updated;
    });
    if (errors[field]) setErrors((prev) => ({ ...prev, [field]: null }));
  };

  // Validate System Settings
  const validateSettingsForm = (candidate = settings) => {
    const newErrors = {};
    if (!candidate.system_name || candidate.system_name.trim().length < 3) {
      newErrors.system_name = 'System name must be at least 3 characters.';
    }
    if (!candidate.system_abbreviation || candidate.system_abbreviation.trim().length < 2) {
      newErrors.system_abbreviation = 'System abbreviation must be at least 2 characters.';
    }
    if (!candidate.university_name || candidate.university_name.trim().length < 3) {
      newErrors.university_name = 'University name is required.';
    }
    if (
      candidate.official_website &&
      candidate.official_website.trim() &&
      !/^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(candidate.official_website.trim())
    ) {
      newErrors.official_website = 'Enter a valid http:// or https:// website URL.';
    }
    if (
      candidate.official_contact_email &&
      candidate.official_contact_email.trim() &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(candidate.official_contact_email.trim())
    ) {
      newErrors.official_contact_email = 'Enter a valid official contact email address.';
    }
    if (candidate.max_pinned_announcements < 1 || candidate.max_pinned_announcements > 20) {
      newErrors.max_pinned_announcements = 'Pinned limit must be between 1 and 20.';
    }
    if (candidate.default_expiration_days < 1) {
      newErrors.default_expiration_days = 'Expiration period must be at least 1 day.';
    }
    if (candidate.default_registration_capacity < 0) {
      newErrors.default_registration_capacity = 'Capacity cannot be negative.';
    }
    if (candidate.min_password_length < 8 || candidate.min_password_length > 64) {
      newErrors.min_password_length = 'Minimum password length must be between 8 and 64.';
    }
    if (candidate.max_login_attempts < 3 || candidate.max_login_attempts > 20) {
      newErrors.max_login_attempts = 'Max failed login attempts must be between 3 and 20.';
    }
    if (candidate.lockout_duration_minutes < 1 || candidate.lockout_duration_minutes > 240) {
      newErrors.lockout_duration_minutes = 'Lockout duration must be between 1 and 240 minutes.';
    }
    if (candidate.session_timeout_minutes < 5 || candidate.session_timeout_minutes > 480) {
      newErrors.session_timeout_minutes = 'Session timeout must be between 5 and 480 minutes.';
    }
    if (!candidate.permitted_email_domain || !candidate.permitted_email_domain.includes('.')) {
      newErrors.permitted_email_domain = 'Enter a valid domain name (e.g., wmsu.edu.ph).';
    }
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Validate School Year Form
  const validateSyForm = () => {
    const newErrors = {};
    const startY = parseInt(syForm.start_year, 10);
    const endY = parseInt(syForm.end_year, 10);

    if (!startY || startY < 2000 || startY > 2100) {
      newErrors.start_year = 'Enter a valid start year (2000–2100).';
    }
    if (endY !== startY + 1) {
      newErrors.end_year = 'End year must be Start Year + 1 (e.g., 2027–2028).';
    }
    if (!syForm.start_date) {
      newErrors.start_date = 'Start date is required.';
    }
    if (!syForm.end_date) {
      newErrors.end_date = 'End date is required.';
    }
    if (syForm.start_date && syForm.end_date && new Date(syForm.start_date) >= new Date(syForm.end_date)) {
      newErrors.end_date = 'End date must be after start date.';
    }

    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  // Discard unsaved changes without touching database
  const handleDiscardChanges = () => {
    setSettings(savedSettings);
    setErrors({});
    showNotification('success', 'Unsaved configuration changes discarded.');
  };

  // Persist settings to backend with optimistic concurrency & audit reason
  const executeSaveSettings = async (payloadSettings, reason = '') => {
    if (!validateSettingsForm(payloadSettings)) {
      showNotification('error', 'Please correct the highlighted validation errors before saving.');
      return;
    }

    setSaving(true);
    try {
      const response = await fetch('/api/admin/settings', {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({
          settings: payloadSettings,
          reason: reason || undefined,
          expectedUpdatedAt: metadata.updatedAt || undefined,
        }),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        if (data.errors && typeof data.errors === 'object') {
          setErrors((prev) => ({ ...prev, ...data.errors }));
        }
        throw new Error(data.message || 'Failed to save system settings.');
      }

      const nextSaved = data.settings ? { ...DEFAULT_SETTINGS, ...data.settings } : payloadSettings;
      setSettings(nextSaved);
      setSavedSettings(nextSaved);
      setSensitiveConfirm({
        isOpen: false,
        title: '',
        message: '',
        changedKeys: [],
        pendingOverride: null,
        reason: '',
      });
      showNotification('success', data.message || 'System configuration saved successfully.');
      window.dispatchEvent(new Event('system-config-updated'));
      await refreshSystemConfig();
      await fetchSettings();
    } catch (err) {
      // Preserve unsaved inputs on failure
      showNotification('error', err.message || 'An error occurred while saving settings.');
    } finally {
      setSaving(false);
    }
  };

  // Save button click handler (gates sensitive modifications with confirmation modal)
  const handleSaveSettings = async () => {
    if (!validateSettingsForm(settings)) {
      showNotification('error', 'Please correct the highlighted validation errors before saving.');
      return;
    }

    const sensitiveChanged = changedKeys.filter((k) => SENSITIVE_KEYS.has(k));
    if (sensitiveChanged.length > 0) {
      setSensitiveConfirm({
        isOpen: true,
        title: 'Confirm Sensitive Configuration Changes',
        message:
          'You are modifying security, access, approval, or platform availability settings that immediately affect campus users. All changes will be recorded in Audit Logs.',
        changedKeys: sensitiveChanged,
        pendingOverride: null,
        reason: '',
      });
      return;
    }

    await executeSaveSettings(settings);
  };

  // Explicit Maintenance Mode toggle confirmation handler
  const handleToggleMaintenance = (nextState) => {
    setSensitiveConfirm({
      isOpen: true,
      title: nextState ? 'Activate Maintenance Mode?' : 'Deactivate Maintenance Mode?',
      message: nextState
        ? 'Activating Maintenance Mode immediately blocks Student and Staff access to portals and APIs (HTTP 503). MISTO Administrator accounts remain unaffected.'
        : 'Deactivating Maintenance Mode will immediately restore normal Student and Staff access to the WMSU Campus Portal.',
      changedKeys: ['maintenance_mode'],
      pendingOverride: { ...settings, maintenance_mode: nextState },
      reason: '',
    });
  };

  // Submit School Year Create Form
  const handleSyFormSubmit = async (e) => {
    e.preventDefault();
    if (!validateSyForm()) {
      showNotification('error', 'Please fix the school year validation errors.');
      return;
    }

    // If user toggled "Activate immediately", open the School Year Switching Confirmation Modal first!
    if (syForm.set_active) {
      setTargetSwitchYear({
        isFromForm: true,
        start_year: syForm.start_year,
        end_year: syForm.end_year,
        semester: syForm.semester,
        start_date: syForm.start_date,
        end_date: syForm.end_date,
      });
      setCreateYearModalOpen(false);
      setSwitchModalOpen(true);
      return;
    }

    setSaving(true);
    try {
      const res = await fetch('/api/admin/academic-years', {
        method: 'POST',
        headers: getHeaders(),
        body: JSON.stringify({
          start_year: Number(syForm.start_year),
          end_year: Number(syForm.end_year),
          semester: syForm.semester,
          start_date: syForm.start_date,
          end_date: syForm.end_date,
          status: syForm.status,
          is_active: false,
          set_active: false,
        }),
      });

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to save school year.');
      }

      showNotification('success', data.message || 'School year saved successfully.');
      setCreateYearModalOpen(false);
      await fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
    } finally {
      setSaving(false);
    }
  };

  // Prompt to Activate an existing School Year from the table (fetches real-time impact preview)
  const handlePromptActivateYear = async (yearItem) => {
    if (yearItem.is_active) {
      showNotification('error', 'This school year is already active.');
      return;
    }
    const targetId = yearItem.id || yearItem.academic_year_id;
    setTargetSwitchYear({
      isFromForm: false,
      id: targetId,
      start_year: yearItem.start_year,
      end_year: yearItem.end_year,
      semester: yearItem.semester,
      start_date: yearItem.start_date,
      end_date: yearItem.end_date,
    });
    setActivationPreview(null);
    setSwitchModalOpen(true);
    setActivationPreviewLoading(true);
    try {
      const res = await fetch(`/api/admin/academic-years/${targetId}/activation-preview`, {
        headers: getHeaders(),
      });
      if (res.ok) {
        const previewData = await res.json();
        setActivationPreview(previewData);
      }
    } catch {
      // Fallback to general transition policy notice if preview fails
    } finally {
      setActivationPreviewLoading(false);
    }
  };

  // View Read-Only School Year Details & Historical Counts
  const handleViewYearDetails = async (item) => {
    const ayId = item.id || item.academic_year_id;
    setYearDetailsModal({
      isOpen: true,
      loading: true,
      data: item,
      error: '',
    });
    try {
      const res = await fetch(`/api/admin/academic-years/${ayId}/details`, {
        headers: getHeaders(),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload.message || 'Failed to load school year details.');
      }
      setYearDetailsModal({
        isOpen: true,
        loading: false,
        data: payload.schoolYear || item,
        error: '',
      });
    } catch (err) {
      setYearDetailsModal((prev) => ({
        ...prev,
        loading: false,
        error: err.message || 'Unable to load detailed metrics.',
      }));
    }
  };

  // Confirm & Execute Transactional School Year Switch + Auto-Archiving
  const handleConfirmSchoolYearSwitch = async () => {
    if (!targetSwitchYear) return;
    setSwitchingLoading(true);

    try {
      let res;
      if (targetSwitchYear.isFromForm) {
        res = await fetch('/api/admin/academic-years', {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            start_year: Number(targetSwitchYear.start_year),
            end_year: Number(targetSwitchYear.end_year),
            semester: targetSwitchYear.semester,
            start_date: targetSwitchYear.start_date,
            end_date: targetSwitchYear.end_date,
            is_active: true,
            set_active: true,
          }),
        });
      } else {
        res = await fetch(`/api/admin/academic-years/${targetSwitchYear.id}/activate`, {
          method: 'POST',
          headers: getHeaders(),
          body: JSON.stringify({
            reason: `Activated SY ${targetSwitchYear.start_year}–${targetSwitchYear.end_year} (${targetSwitchYear.semester}) via System Settings`,
          }),
        });
      }

      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to switch active school year.');
      }

      showNotification('success', data.message || 'Active school year switched and previous school year archived.');
      setSwitchModalOpen(false);
      setTargetSwitchYear(null);
      await fetchSettings();
    } catch (err) {
      showNotification('error', err.message || 'Failed to switch school year.');
    } finally {
      setSwitchingLoading(false);
    }
  };

  // Open Edit School Year Modal
  const handleStartEditYear = (item) => {
    setEditYearModal({
      isOpen: true,
      id: item.id || item.academic_year_id,
      start_year: item.start_year,
      end_year: item.end_year,
      semester: item.semester || '1st Semester',
      start_date: item.start_date ? String(item.start_date).slice(0, 10) : `${item.start_year}-08-01`,
      end_date: item.end_date ? String(item.end_date).slice(0, 10) : `${item.end_year}-05-31`,
      status: item.status || (item.is_active ? 'Active' : 'Archived'),
      saving: false,
      errors: {},
    });
  };

  const handleEditYearFieldChange = (field, value) => {
    setEditYearModal((prev) => {
      const next = { ...prev, [field]: value };
      if (field === 'start_year') {
        const parsed = parseInt(value, 10);
        if (!Number.isNaN(parsed)) {
          next.end_year = parsed + 1;
        }
      }
      if (prev.errors && prev.errors[field]) {
        const updatedErrors = { ...prev.errors };
        delete updatedErrors[field];
        next.errors = updatedErrors;
      }
      return next;
    });
  };

  const handleUpdateYearModal = async (e) => {
    e.preventDefault();
    const modalErrors = {};
    const sYear = Number(editYearModal.start_year);
    const eYear = Number(editYearModal.end_year);

    if (!sYear || sYear < 2000 || sYear > 2100) {
      modalErrors.start_year = 'Enter a valid start year (2000–2100).';
    }
    if (!eYear || eYear !== sYear + 1) {
      modalErrors.end_year = 'End year must be Start Year + 1.';
    }
    if (!editYearModal.start_date) {
      modalErrors.start_date = 'Start date is required.';
    }
    if (!editYearModal.end_date) {
      modalErrors.end_date = 'End date is required.';
    }
    if (editYearModal.start_date && editYearModal.end_date && editYearModal.start_date >= editYearModal.end_date) {
      modalErrors.end_date = 'End date must be after start date.';
    }

    if (Object.keys(modalErrors).length > 0) {
      setEditYearModal((prev) => ({ ...prev, errors: modalErrors }));
      showNotification('error', 'Please fix the school year validation errors.');
      return;
    }

    setEditYearModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch(`/api/admin/academic-years/${editYearModal.id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({
          start_year: sYear,
          end_year: eYear,
          semester: editYearModal.semester,
          start_date: editYearModal.start_date,
          end_date: editYearModal.end_date,
          status: editYearModal.status,
          is_active: false,
          set_active: false,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.message || 'Failed to update school year.');
      }
      showNotification('success', data.message || 'School year updated successfully.');
      setEditYearModal({
        isOpen: false,
        id: null,
        start_year: 2027,
        end_year: 2028,
        semester: '1st Semester',
        start_date: '',
        end_date: '',
        status: 'Upcoming',
        saving: false,
        errors: {},
      });
      await fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
      setEditYearModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Filtered & Paginated School Years
  const filteredHistory = useMemo(() => {
    return academicHistory.filter((item) => {
      const itemStatus = String(item.status || (item.is_active ? 'Active' : 'Archived')).toLowerCase();
      if (syStatusFilter !== 'all' && itemStatus !== syStatusFilter.toLowerCase()) {
        return false;
      }
      if (sySearch.trim()) {
        const q = sySearch.trim().toLowerCase();
        const label = `${item.start_year}-${item.end_year} ${item.start_year}–${item.end_year} ${item.semester} ${itemStatus}`.toLowerCase();
        if (!label.includes(q)) return false;
      }
      return true;
    });
  }, [academicHistory, syStatusFilter, sySearch]);

  const syTotalPages = Math.max(1, Math.ceil(filteredHistory.length / syPageSize));
  const pagedHistory = useMemo(() => {
    const start = (syPage - 1) * syPageSize;
    return filteredHistory.slice(start, start + syPageSize);
  }, [filteredHistory, syPage, syPageSize]);

  const catTotalPages = Math.max(1, Math.ceil(categories.length / catPageSize));
  const safeCatPage = Math.min(catPage, catTotalPages);
  const pagedCategories = useMemo(() => {
    const start = (safeCatPage - 1) * catPageSize;
    return categories.slice(start, start + catPageSize);
  }, [categories, safeCatPage, catPageSize]);

  const deptTotalPages = Math.max(1, Math.ceil(departments.length / deptPageSize));
  const safeDeptPage = Math.min(deptPage, deptTotalPages);
  const pagedDepartments = useMemo(() => {
    const start = (safeDeptPage - 1) * deptPageSize;
    return departments.slice(start, start + deptPageSize);
  }, [departments, safeDeptPage, deptPageSize]);

  // Save Category
  const handleSaveCategory = async (e) => {
    e.preventDefault();
    if (!catForm.name.trim()) return;
    try {
      const url = catForm.id ? `/api/admin/categories/${catForm.id}` : '/api/admin/categories';
      const method = catForm.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify({ name: catForm.name.trim(), description: catForm.description.trim() }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to save category.');
      showNotification('success', data.message || 'Category saved.');
      setCatForm({ id: null, name: '', description: '' });
      setCreateCatModalOpen(false);
      fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Save Department/College
  const handleSaveDepartment = async (e) => {
    e.preventDefault();
    if (!deptForm.code.trim() || !deptForm.name.trim()) return;
    try {
      const url = deptForm.id ? `/api/admin/departments/${deptForm.id}` : '/api/admin/departments';
      const method = deptForm.id ? 'PUT' : 'POST';
      const res = await fetch(url, {
        method,
        headers: getHeaders(),
        body: JSON.stringify({
          code: deptForm.code.trim().toUpperCase(),
          name: deptForm.name.trim(),
          status: deptForm.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to save college/department.');
      showNotification('success', data.message || 'College/Department saved.');
      setDeptForm({ id: null, code: '', name: '', status: 'Active' });
      setCreateDeptModalOpen(false);
      fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
    }
  };

  // Update Category from Modal
  const handleUpdateCategoryModal = async (e) => {
    e.preventDefault();
    if (!editCatModal.name.trim() || !editCatModal.id) return;
    setEditCatModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch(`/api/admin/categories/${editCatModal.id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({
          name: editCatModal.name.trim(),
          description: editCatModal.description.trim(),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to update category.');
      showNotification('success', data.message || 'Category updated.');
      setEditCatModal({ isOpen: false, id: null, name: '', description: '', saving: false });
      fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
      setEditCatModal((prev) => ({ ...prev, saving: false }));
    }
  };

  // Update Department/College from Modal
  const handleUpdateDepartmentModal = async (e) => {
    e.preventDefault();
    if (!editDeptModal.code.trim() || !editDeptModal.name.trim() || !editDeptModal.id) return;
    setEditDeptModal((prev) => ({ ...prev, saving: true }));
    try {
      const res = await fetch(`/api/admin/departments/${editDeptModal.id}`, {
        method: 'PUT',
        headers: getHeaders(),
        body: JSON.stringify({
          code: editDeptModal.code.trim().toUpperCase(),
          name: editDeptModal.name.trim(),
          status: editDeptModal.status,
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.message || 'Failed to update college/department.');
      showNotification('success', data.message || 'College/Department updated.');
      setEditDeptModal({ isOpen: false, id: null, code: '', name: '', status: 'Active', saving: false });
      fetchSettings();
    } catch (err) {
      showNotification('error', err.message);
      setEditDeptModal((prev) => ({ ...prev, saving: false }));
    }
  };

  const handleSelectCategory = useCallback((catId) => {
    if (catId === 'university') {
      setActiveTab('general');
      setGeneralSubTab('university');
    } else if (catId === 'general') {
      setActiveTab('general');
      setGeneralSubTab('general');
    } else if (catId === 'notifications') {
      setActiveTab('users');
      setUsersSubTab('notifications');
    } else if (catId === 'users') {
      setActiveTab('users');
      setUsersSubTab('users');
    } else if (catId === 'data') {
      setActiveTab('security');
      setSecuritySubTab('data');
    } else if (catId === 'security') {
      setActiveTab('security');
      setSecuritySubTab('security');
    } else {
      setActiveTab(catId);
    }
  }, []);

  const tabs = [
    { id: 'overview', group: 'General', label: 'Overview', desc: 'Status & categories', icon: 'fa-solid fa-gauge-high' },
    { id: 'general', group: 'General', label: 'General & Branding', desc: 'Portal, maintenance, logos & university info', icon: 'fa-solid fa-gear' },
    { id: 'academic_year', group: 'General', label: 'Academic Year', desc: 'Active term, archive & turnover', icon: 'fa-solid fa-graduation-cap' },
    { id: 'content', group: 'Platform', label: 'Content & Policies', desc: 'Announcements, events & pages', icon: 'fa-solid fa-file-shield' },
    { id: 'users', group: 'Platform', label: 'Users & Notifications', desc: 'Accounts, roles, in-app & email alerts', icon: 'fa-solid fa-users-gear' },
    { id: 'security', group: 'System', label: 'Security & Data', desc: 'Sessions, lockouts, backups & health', icon: 'fa-solid fa-shield-halved' },
  ];

  const groupedTabs = useMemo(() => {
    const q = navSearch.trim().toLowerCase();
    const filtered = q
      ? tabs.filter(
          (t) =>
            t.label.toLowerCase().includes(q) ||
            t.desc.toLowerCase().includes(q) ||
            t.group.toLowerCase().includes(q)
        )
      : tabs;
    const order = ['General', 'Platform', 'System'];
    return order
      .map((group) => ({ group, items: filtered.filter((t) => t.group === group) }))
      .filter((g) => g.items.length > 0);
  }, [navSearch]);

  const activeTabMeta =
    activeTab === 'taxonomy'
      ? { id: 'taxonomy', group: 'Platform Management', label: 'Categories & Colleges', desc: 'Manage post categories and university departments' }
      : tabs.find((t) => t.id === activeTab) || tabs[0];

  const showSaveControls = !['overview', 'academic_year', 'taxonomy'].includes(activeTab);

  if (loading) {
    return (
      <AdminLayout hideSidebar fullBleed>
        <div className="system-settings-page admin-fb-fullbleed loading-state">
          <i className="fa-solid fa-circle-notch fa-spin spinner-icon"></i>
          <p>Loading WMSU System Configuration...</p>
        </div>
      </AdminLayout>
    );
  }

  return (
    <AdminLayout hideSidebar fullBleed>
      <div className="system-settings-page admin-fb-fullbleed">
        {/* Toast Alert */}
        {toast && (
          <div className={`settings-toast toast-${toast.type}`} role="alert">
            <i className={toast.type === 'success' ? 'fa-solid fa-circle-check' : 'fa-solid fa-triangle-exclamation'}></i>
            <span>{toast.message}</span>
            <button type="button" onClick={() => setToast(null)} aria-label="Close message">
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {/* Settings Body Layout (WMSU Crimson Settings Rail with User-Style Return Arrow + Detail Workspace) */}
        <div className="settings-body-layout admin-fb-settings-layout admin-crimson-settings-layout">
          {/* Left WMSU Crimson Settings Rail (Return Arrow next to Title, matching User Settings placement) */}
          <aside
            className="fb-settings-rail admin-crimson-settings-rail"
            aria-label="Settings categories"
          >
            {/* Header Row: Return Arrow + System Settings Title */}
            <div className="fb-settings-rail-header admin-crimson-rail-header">
              <button
                type="button"
                className="admin-crimson-back-btn"
                onClick={() => navigate('/admin')}
                title="Back to Admin Dashboard"
                aria-label="Back to admin dashboard"
              >
                <i className="fa-solid fa-arrow-left" aria-hidden="true"></i>
              </button>
              <h1 className="admin-crimson-rail-title">System Settings</h1>
            </div>

            {/* Search Settings (FB Pill Search) */}
            <div className="fb-settings-search admin-crimson-search">
              <i className="fa-solid fa-magnifying-glass fb-settings-search-icon" aria-hidden="true"></i>
              <input
                type="text"
                value={navSearch}
                onChange={(e) => setNavSearch(e.target.value)}
                placeholder="Search settings"
                aria-label="Search system settings"
              />
              {navSearch && (
                <button
                  type="button"
                  className="fb-settings-search-clear"
                  onClick={() => setNavSearch('')}
                  aria-label="Clear settings search"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              )}
            </div>

            <div className="mobile-category-select">
              <label htmlFor="category-select" className="sr-only">Select Category</label>
              <select
                id="category-select"
                value={activeTab}
                onChange={(e) => setActiveTab(e.target.value)}
              >
                {tabs.map((tab) => (
                  <option key={tab.id} value={tab.id}>
                    {tab.label}
                  </option>
                ))}
              </select>
            </div>

            <nav className="fb-settings-nav-groups admin-crimson-nav-groups">
              {groupedTabs.length === 0 ? (
                <div className="admin-crimson-empty-search">
                  No settings match &ldquo;{navSearch}&rdquo;.
                </div>
              ) : (
                groupedTabs.map((section) => (
                  <div key={section.group} className="admin-crimson-nav-group">
                    <span className="admin-crimson-group-label">
                      {section.group}
                    </span>
                    {section.items.map((tab) => {
                      const isActive = activeTab === tab.id;
                      return (
                        <button
                          key={tab.id}
                          type="button"
                          className={`admin-crimson-nav-item ${isActive ? 'is-selected' : ''}`}
                          onClick={() => setActiveTab(tab.id)}
                          aria-label={tab.label}
                          aria-current={isActive ? 'page' : undefined}
                        >
                          <span className="admin-crimson-nav-icon" aria-hidden="true">
                            <i className={tab.icon}></i>
                          </span>
                          <span className="admin-crimson-nav-copy">
                            <span className="admin-crimson-nav-label">{tab.label}</span>
                            <span className="admin-crimson-nav-sub">{tab.desc}</span>
                          </span>
                        </button>
                      );
                    })}
                  </div>
                ))
              )}
            </nav>

            <div className="admin-crimson-reset-box">
              <button
                type="button"
                className="admin-crimson-reset-btn"
                onClick={() => setShowResetConfirmModal(true)}
                aria-label="Reset All to Defaults"
              >
                <i className="fa-solid fa-arrow-rotate-left" aria-hidden="true"></i>
                <span>Reset All to Defaults</span>
              </button>
            </div>
          </aside>

          {/* Main Content Area */}
          <div className="admin-fb-settings-workspace">
            <div className="admin-fb-settings-inner">
              <header className="admin-fb-section-head">
                <div className="admin-fb-section-head-copy">
                  <div className="admin-page-breadcrumb">
                    <i className="fa-solid fa-house" aria-hidden="true"></i>
                    <button
                      type="button"
                      className="admin-fb-crumb-link"
                      onClick={() => navigate('/admin')}
                    >
                      Home
                    </button>
                    <span aria-hidden="true">/</span>
                    <span>System Settings</span>
                    <span aria-hidden="true">/</span>
                    <span className="is-current">{activeTabMeta?.label || 'General'}</span>
                  </div>
                  <h1>
                    {activeTabMeta?.label || 'System Settings'}
                    {isDirty && <span className="unsaved-badge">Unsaved Changes</span>}
                  </h1>
                  {metadata.updatedAt && (
                    <div className="last-updated-meta">
                      <i className="fa-solid fa-clock-rotate-left"></i>
                      <span>Last updated: {new Date(metadata.updatedAt).toLocaleString('en-PH', { timeZone: 'Asia/Manila' })}</span>
                      {metadata.updatedBy && <span>by <strong>{metadata.updatedBy}</strong></span>}
                    </div>
                  )}
                </div>

                <div className="header-actions">
                  {showSaveControls && isDirty && (
                    <button
                      type="button"
                      className="btn-secondary-outline"
                      onClick={handleDiscardChanges}
                      disabled={saving}
                    >
                      <i className="fa-solid fa-rotate-left"></i> Discard Changes
                    </button>
                  )}
                  {showSaveControls && (
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={handleSaveSettings}
                      disabled={!isDirty || saving}
                    >
                      {saving ? (
                        <>
                          <i className="fa-solid fa-circle-notch fa-spin"></i> Saving...
                        </>
                      ) : (
                        <>
                          <i className="fa-solid fa-floppy-disk"></i> Save Changes
                        </>
                      )}
                    </button>
                  )}
                  <AdminAccountActions showDivider />
                </div>
              </header>

              <main className="settings-content-card">
            {/* 0. SETTINGS HOMEPAGE OVERVIEW */}
            {activeTab === 'overview' && (
              <SettingsOverview
                overview={overview}
                settings={settings}
                activeSchoolYear={activeSchoolYear}
                onSelectCategory={handleSelectCategory}
                searchQuery={navSearch}
                onSearchChange={setNavSearch}
              />
            )}

            {/* 1. GENERAL & BRANDING (2-TAB: GENERAL SETTINGS | UNIVERSITY INFORMATION) */}
            {activeTab === 'general' && (
              <div className="settings-section-stack">
                <div className="sy-subtab-bar">
                  <div className="sy-subtab-pills" role="tablist" aria-label="General and Branding sections">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={generalSubTab === 'general'}
                      className={`sy-subtab-pill ${generalSubTab === 'general' ? 'active' : ''}`}
                      onClick={() => setGeneralSubTab('general')}
                    >
                      <i className="fa-solid fa-gear" /> General Settings
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={generalSubTab === 'university'}
                      className={`sy-subtab-pill ${generalSubTab === 'university' ? 'active' : ''}`}
                      onClick={() => setGeneralSubTab('university')}
                    >
                      <i className="fa-solid fa-building-columns" /> University Information
                    </button>
                  </div>
                </div>

                {generalSubTab === 'general' ? (
                  <GeneralSettingsSection
                    settings={settings}
                    errors={errors}
                    onChange={handleChange}
                    onToggleMaintenance={handleToggleMaintenance}
                  />
                ) : (
                  <UniversityInfoSection
                    settings={settings}
                    errors={errors}
                    onChange={handleChange}
                  />
                )}
              </div>
            )}

            {/* 2. SCHOOL YEAR MANAGEMENT & AUTO-ARCHIVING (SIMPLIFIED 2-TAB LAYOUT) */}
            {activeTab === 'academic_year' && (
              <div className="settings-section-stack">
                {/* Clean 2-Tab Switcher to separate School Years from Annual Staff Turnover */}
                <div className="sy-subtab-bar">
                  <div className="sy-subtab-pills" role="tablist" aria-label="Academic Year sections">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sySubTab === 'years'}
                      className={`sy-subtab-pill ${sySubTab === 'years' ? 'active' : ''}`}
                      onClick={() => setSySubTab('years')}
                    >
                      <i className="fa-solid fa-graduation-cap" /> School Years &amp; History
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={sySubTab === 'turnover'}
                      className={`sy-subtab-pill ${sySubTab === 'turnover' ? 'active' : ''}`}
                      onClick={() => setSySubTab('turnover')}
                    >
                      <i className="fa-solid fa-arrows-rotate" /> Annual Turnover &amp; Transitions
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-primary-maroon"
                    onClick={() => {
                      setErrors({});
                      setCreateYearModalOpen(true);
                    }}
                  >
                    <i className="fa-solid fa-plus"></i> Create New School Year
                  </button>
                </div>

                {sySubTab === 'years' && (
                  <>
                    {/* Clean Active School Year Card */}
                    <div className="settings-card sy-active-hero-card">
                      <div className="sy-active-hero-left">
                        <span className="wmsu-kpi-label">CURRENT ACTIVE SCHOOL YEAR</span>
                        <h2 className="sy-active-hero-title">
                          SY {activeSchoolYear.start_year}–{activeSchoolYear.end_year} ({activeSchoolYear.semester})
                        </h2>
                        <p className="sy-active-hero-meta">
                          <i className="fa-regular fa-calendar" /> Duration:{' '}
                          <strong>{activeSchoolYear.start_date}</strong> to{' '}
                          <strong>{activeSchoolYear.end_date}</strong>
                        </p>
                      </div>
                      <div className="sy-active-hero-right">
                        <span className="settings-pill tone-ok">
                          <i className="fa-solid fa-circle" style={{ fontSize: '0.5rem' }} /> Active School Year
                        </span>
                      </div>
                    </div>

                    {/* Clean Search & Filter Bar */}
                    <div className="wmsu-search-toolbar-card">
                      <div className="wmsu-search-toolbar-input">
                        <i className="fa-solid fa-magnifying-glass" />
                        <input
                          type="text"
                          placeholder="Search school year or semester..."
                          value={sySearch}
                          onChange={(e) => {
                            setSySearch(e.target.value);
                            setSyPage(1);
                          }}
                        />
                      </div>
                      <select
                        value={syStatusFilter}
                        onChange={(e) => {
                          setSyStatusFilter(e.target.value);
                          setSyPage(1);
                        }}
                        className="sy-filter-control"
                        aria-label="Filter school year status"
                      >
                        <option value="all">All Statuses</option>
                        <option value="Active">Active</option>
                        <option value="Upcoming">Upcoming</option>
                        <option value="Completed">Completed</option>
                      </select>
                    </div>

                    {/* School Years Reference Table Card (Solid Maroon Header + Clean Footer) */}
                    <div className="wmsu-ref-table-card">
                      <div className="wmsu-ref-table-header">
                        <div className="wmsu-ref-table-title-group">
                          <i className="fa-solid fa-clock-rotate-left wmsu-ref-table-icon" />
                          <h3>All School Years &amp; Historical Records</h3>
                        </div>
                        <span className="wmsu-ref-count-pill">
                          {filteredHistory.length} Matching
                        </span>
                      </div>

                      <div className="wmsu-ref-table-responsive">
                        <table className="wmsu-ref-table">
                          <thead>
                            <tr>
                              <th>SCHOOL YEAR</th>
                              <th>SEMESTER</th>
                              <th>START – END DATES</th>
                              <th>ASSOCIATED RECORDS</th>
                              <th>STATUS</th>
                              <th style={{ textAlign: 'right' }}>ACTIONS</th>
                            </tr>
                          </thead>
                          <tbody>
                            {pagedHistory.length === 0 ? (
                              <tr>
                                <td colSpan={6} className="wmsu-ref-empty-cell">
                                  <div className="wmsu-ref-empty-state">
                                    <div className="wmsu-ref-empty-badge tone-emerald">
                                      <i className="fa-solid fa-check" />
                                    </div>
                                    <h4>No Matching School Years</h4>
                                    <p>Try adjusting your search query or status filter.</p>
                                  </div>
                                </td>
                              </tr>
                            ) : (
                              pagedHistory.map((item) => {
                                const rawStatus = item.is_active ? 'Active' : (item.status || 'Completed');
                                const statusLabel = ['archived', 'inactive', 'completed'].includes(String(rawStatus).toLowerCase())
                                  ? 'Completed'
                                  : rawStatus;
                                const sDate = item.start_date ? String(item.start_date).slice(0, 10) : `${item.start_year}-08-01`;
                                const eDate = item.end_date ? String(item.end_date).slice(0, 10) : `${item.end_year}-05-31`;

                                return (
                                  <tr key={item.id || `${item.start_year}-${item.semester}`}>
                                    <td className="font-semibold" style={{ whiteSpace: 'nowrap' }}>
                                      SY {item.start_year}–{item.end_year}
                                    </td>
                                    <td style={{ whiteSpace: 'nowrap' }}>{item.semester}</td>
                                    <td style={{ fontSize: '0.78rem', color: '#475569', whiteSpace: 'nowrap' }}>
                                      {sDate} → {eDate}
                                    </td>
                                    <td style={{ fontSize: '0.78rem', color: '#334155', whiteSpace: 'nowrap' }}>
                                      <strong>{item.announcements_count || 0}</strong> Ann &bull;{' '}
                                      <strong>{item.events_count || 0}</strong> Evt &bull;{' '}
                                      <strong>{item.registrations_count || 0}</strong> Reg &bull;{' '}
                                      <strong>{item.attendance_count || 0}</strong> Att{' '}
                                      <span style={{ color: '#64748b' }}>({item.archived_posts_count || 0} Arch)</span>
                                    </td>
                                    <td style={{ whiteSpace: 'nowrap' }}>
                                      <span
                                        className={`settings-pill ${
                                          item.is_active
                                            ? 'tone-ok'
                                            : statusLabel.toLowerCase() === 'upcoming'
                                            ? 'tone-info'
                                            : 'tone-neutral'
                                        }`}
                                      >
                                        {statusLabel}
                                      </span>
                                    </td>
                                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                                      <div className="admin-action-pill-group">
                                        <button
                                          type="button"
                                          className="admin-action-icon is-view"
                                          onClick={() => handleViewYearDetails(item)}
                                          title="View School Year Details"
                                          aria-label="View School Year Details"
                                        >
                                          <i className="fa-solid fa-eye"></i>
                                        </button>
                                        {!item.is_active && (
                                          <button
                                            type="button"
                                            className="admin-action-icon is-approve"
                                            onClick={() => handlePromptActivateYear(item)}
                                            title="Activate School Year"
                                            aria-label="Activate School Year"
                                          >
                                            <i className="fa-solid fa-power-off"></i>
                                          </button>
                                        )}
                                        <button
                                          type="button"
                                          className="admin-action-icon is-edit"
                                          onClick={() => handleStartEditYear(item)}
                                          title="Edit School Year"
                                          aria-label="Edit School Year"
                                        >
                                          <i className="fa-solid fa-pen"></i>
                                        </button>
                                        <button
                                          type="button"
                                          className="admin-action-icon is-archive"
                                          onClick={() => navigate(`/admin/archives?academicYearId=${item.id || item.academic_year_id}`)}
                                          title="Open in Archives"
                                          aria-label="Open in Archives"
                                        >
                                          <i className="fa-solid fa-box-archive"></i>
                                        </button>
                                      </div>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div className="wmsu-ref-table-footer">
                        {filteredHistory.length > 0 ? (
                          <div className="wmsu-ref-pagination-full">
                            <Pagination
                              currentPage={syPage}
                              totalPages={syTotalPages}
                              totalRecords={filteredHistory.length}
                              pageSize={syPageSize}
                              onPageChange={(p) => setSyPage(p)}
                              itemLabel="school years"
                            />
                          </div>
                        ) : (
                          <>
                            <span className="wmsu-ref-showing-text">
                              Showing <strong>0–0</strong> of <strong>0</strong> school years
                            </span>
                            <div className="wmsu-ref-static-pager" aria-hidden="true">
                              <button type="button" disabled>&laquo; Previous</button>
                              <span className="wmsu-ref-page-num active">1</span>
                              <button type="button" disabled>Next &raquo;</button>
                            </div>
                          </>
                        )}
                      </div>
                    </div>
                  </>
                )}

                {sySubTab === 'turnover' && (
                  <div className="sy-turnover-clean-wrap">
                    <AdminSchoolYearTurnoverSection
                      showNotification={showNotification}
                      onSchoolYearActivated={fetchSettings}
                    />
                  </div>
                )}
              </div>
            )}

            {/* 3. CATEGORIES & COLLEGES/DEPARTMENTS MANAGEMENT (PART 16) */}
            {activeTab === 'taxonomy' && (
              <section className="settings-section">
                <h2><i className="fa-solid fa-building-columns"></i> Categories & Colleges / Departments</h2>
                <p className="section-desc">
                  Manage official announcement/event categories and WMSU colleges/departments used across filters and analytics.
                </p>

                {/* Announcement & Event Categories */}
                <div className="taxonomy-block">
                  <div className="taxonomy-section-head">
                    <h3 style={{ margin: 0 }}><i className="fa-solid fa-tags"></i> Announcement & Event Categories</h3>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setCatForm({ id: null, name: '', description: '' });
                        setCreateCatModalOpen(true);
                      }}
                    >
                      <i className="fa-solid fa-plus"></i> Add Category
                    </button>
                  </div>

                  <div className="table-responsive">
                    <table className="history-table">
                      <thead>
                        <tr>
                          <th>Category Name</th>
                          <th>Description</th>
                          <th>Posts Count</th>
                          <th style={{ textAlign: 'right' }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedCategories.map((c) => (
                          <tr key={c.id}>
                            <td className="font-semibold">{c.name}</td>
                            <td>{c.description || '—'}</td>
                            <td>{c.posts_count || 0}</td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="sy-action-btn edit"
                                onClick={() =>
                                  setEditCatModal({
                                    isOpen: true,
                                    id: c.id,
                                    name: c.name,
                                    description: c.description || '',
                                    saving: false,
                                  })
                                }
                              >
                                <i className="fa-solid fa-pen"></i> Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={safeCatPage}
                    totalPages={catTotalPages}
                    totalRecords={categories.length}
                    pageSize={catPageSize}
                    onPageChange={(p) => setCatPage(p)}
                    itemLabel="categories"
                  />
                </div>

                {/* Colleges & Departments */}
                <div className="taxonomy-block">
                  <div className="taxonomy-section-head">
                    <h3 style={{ margin: 0 }}><i className="fa-solid fa-graduation-cap"></i> WMSU Colleges & Academic Departments</h3>
                    <button
                      type="button"
                      className="btn btn-primary"
                      onClick={() => {
                        setDeptForm({ id: null, code: '', name: '', status: 'Active' });
                        setCreateDeptModalOpen(true);
                      }}
                    >
                      <i className="fa-solid fa-plus"></i> Add College
                    </button>
                  </div>

                  <div className="table-responsive">
                    <table className="history-table">
                      <thead>
                        <tr>
                          <th>Code</th>
                          <th>College / Department Name</th>
                          <th>Programs</th>
                          <th>Students</th>
                          <th>Status</th>
                          <th style={{ textAlign: 'right' }}>Action</th>
                        </tr>
                      </thead>
                      <tbody>
                        {pagedDepartments.map((d) => (
                          <tr key={d.id}>
                            <td className="font-semibold">{d.code}</td>
                            <td>{d.name}</td>
                            <td>{d.programs_count || 0}</td>
                            <td>{d.students_count || 0}</td>
                            <td>
                              <span className={`status-pill ${String(d.status).toLowerCase() === 'active' ? 'status-active' : 'status-inactive'}`}>
                                {d.status}
                              </span>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="sy-action-btn edit"
                                onClick={() =>
                                  setEditDeptModal({
                                    isOpen: true,
                                    id: d.id,
                                    code: d.code,
                                    name: d.name,
                                    status: d.status || 'Active',
                                    saving: false,
                                  })
                                }
                              >
                                <i className="fa-solid fa-pen"></i> Edit
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  <Pagination
                    currentPage={safeDeptPage}
                    totalPages={deptTotalPages}
                    totalRecords={departments.length}
                    pageSize={deptPageSize}
                    onPageChange={(p) => setDeptPage(p)}
                    itemLabel="colleges"
                  />
                </div>
              </section>
            )}

            {/* 4. CONTENT & APPROVAL POLICIES */}
            {activeTab === 'content' && (
              <ContentPoliciesSection
                settings={settings}
                errors={errors}
                categories={categories}
                onChange={handleChange}
                onOpenTaxonomy={() => setActiveTab('taxonomy')}
              />
            )}

            {/* 5. USERS & NOTIFICATIONS (2-TAB: USER & ACCESS | NOTIFICATION SETTINGS) */}
            {activeTab === 'users' && (
              <div className="settings-section-stack">
                <div className="sy-subtab-bar">
                  <div className="sy-subtab-pills" role="tablist" aria-label="Users and Notifications sections">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={usersSubTab === 'users'}
                      className={`sy-subtab-pill ${usersSubTab === 'users' ? 'active' : ''}`}
                      onClick={() => setUsersSubTab('users')}
                    >
                      <i className="fa-solid fa-users-gear" /> User &amp; Access Management
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={usersSubTab === 'notifications'}
                      className={`sy-subtab-pill ${usersSubTab === 'notifications' ? 'active' : ''}`}
                      onClick={() => setUsersSubTab('notifications')}
                    >
                      <i className="fa-solid fa-bell" /> Notification Settings
                    </button>
                  </div>
                </div>

                {usersSubTab === 'users' ? (
                  <UserAccessSection
                    settings={settings}
                    errors={errors}
                    onChange={handleChange}
                  />
                ) : (
                  <NotificationSettingsSection
                    settings={settings}
                    metadata={metadata}
                    errors={errors}
                    onChange={handleChange}
                  />
                )}
              </div>
            )}

            {/* 7. SECURITY & DATA (2-TAB: SECURITY SETTINGS | DATA MANAGEMENT) */}
            {activeTab === 'security' && (
              <div className="settings-section-stack">
                <div className="sy-subtab-bar">
                  <div className="sy-subtab-pills" role="tablist" aria-label="Security and Data sections">
                    <button
                      type="button"
                      role="tab"
                      aria-selected={securitySubTab === 'security'}
                      className={`sy-subtab-pill ${securitySubTab === 'security' ? 'active' : ''}`}
                      onClick={() => setSecuritySubTab('security')}
                    >
                      <i className="fa-solid fa-shield-halved" /> Security Settings
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={securitySubTab === 'data'}
                      className={`sy-subtab-pill ${securitySubTab === 'data' ? 'active' : ''}`}
                      onClick={() => setSecuritySubTab('data')}
                    >
                      <i className="fa-solid fa-database" /> Data Management
                    </button>
                  </div>
                </div>

                {securitySubTab === 'security' ? (
                  <SecuritySettingsSection
                    settings={settings}
                    errors={errors}
                    onChange={handleChange}
                    getHeaders={getHeaders}
                    showNotification={showNotification}
                  />
                ) : (
                  <DataManagementSection
                    settings={settings}
                    onChange={handleChange}
                    getHeaders={getHeaders}
                    showNotification={showNotification}
                    onSettingsRestored={fetchSettings}
                  />
                )}
              </div>
            )}
              </main>

              {/* Mobile-only Save/Discard bar */}
              {showSaveControls && (
                <div className="mobile-save-bar">
                  {isDirty && (
                    <button
                      type="button"
                      className="btn-secondary-outline"
                      onClick={handleDiscardChanges}
                      disabled={saving}
                    >
                      Discard
                    </button>
                  )}
                  <button
                    type="button"
                    className="btn btn-primary"
                    onClick={handleSaveSettings}
                    disabled={!isDirty || saving}
                  >
                    {saving ? (
                      <>
                        <i className="fa-solid fa-circle-notch fa-spin"></i> Saving...
                      </>
                    ) : (
                      <>
                        <i className="fa-solid fa-floppy-disk"></i> Save Changes
                      </>
                    )}
                  </button>
                </div>
              )}

        {/* SENSITIVE CONFIGURATION CHANGE CONFIRMATION MODAL */}
        {sensitiveConfirm.isOpen && (
          <div className="settings-modal-backdrop" role="dialog" aria-modal="true">
            <div className="settings-modal-box">
              <h3>{sensitiveConfirm.title}</h3>
              <p>{sensitiveConfirm.message}</p>
              {sensitiveConfirm.changedKeys.length > 0 && (
                <div className="settings-confirm-keys">
                  {sensitiveConfirm.changedKeys.map((k) => (
                    <span key={k} className="settings-pill tone-warn">
                      {k.replace(/_/g, ' ')}
                    </span>
                  ))}
                </div>
              )}
              <div className="form-group" style={{ marginTop: '0.85rem', marginBottom: '1rem' }}>
                <label htmlFor="sensitive-change-reason">
                  Modification Reason (Optional — recorded in Audit Logs)
                </label>
                <textarea
                  id="sensitive-change-reason"
                  rows={2}
                  value={sensitiveConfirm.reason}
                  onChange={(e) =>
                    setSensitiveConfirm((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder="Briefly describe the reason for this administrative change..."
                />
              </div>
              <div className="settings-modal-actions">
                <button
                  type="button"
                  className="btn-secondary-outline"
                  disabled={saving}
                  onClick={() =>
                    setSensitiveConfirm({
                      isOpen: false,
                      title: '',
                      message: '',
                      changedKeys: [],
                      pendingOverride: null,
                      reason: '',
                    })
                  }
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="btn-primary-maroon"
                  disabled={saving}
                  onClick={() =>
                    executeSaveSettings(
                      sensitiveConfirm.pendingOverride || settings,
                      sensitiveConfirm.reason
                    )
                  }
                >
                  {saving ? 'Applying...' : 'Confirm & Apply'}
                </button>
              </div>
            </div>
          </div>
        )}
            </div>
          </div>
        </div>

        {/* PART 4.4: SCHOOL YEAR SWITCHING CONFIRMATION MODAL */}
        <ConfirmationModal
          isOpen={switchModalOpen}
          title="Activate New School Year?"
          itemName={
            targetSwitchYear
              ? `Activate: SY ${targetSwitchYear.start_year}–${targetSwitchYear.end_year} (${targetSwitchYear.semester})`
              : ''
          }
          itemSubtitle={`Mark Completed & Archive: SY ${activeSchoolYear.start_year}–${activeSchoolYear.end_year} (${activeSchoolYear.semester})`}
          variant="warning"
          confirmText="Confirm & Activate"
          cancelText="Cancel"
          loading={switchingLoading}
          message={
            targetSwitchYear
              ? `You are about to activate School Year ${targetSwitchYear.start_year}–${targetSwitchYear.end_year} (${targetSwitchYear.semester}). The current active school year, ${activeSchoolYear.start_year}–${activeSchoolYear.end_year} (${activeSchoolYear.semester}), will be marked as Completed and its content will become historical.`
              : ''
          }
          onConfirm={handleConfirmSchoolYearSwitch}
          onCancel={() => {
            if (!switchingLoading) {
              setSwitchModalOpen(false);
              setTargetSwitchYear(null);
              setActivationPreview(null);
            }
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.75rem' }}>
            {activationPreviewLoading ? (
              <div style={{ padding: '0.75rem', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#475569' }}>
                <i className="fa-solid fa-spinner fa-spin"></i> Calculating records affected by this transition...
              </div>
            ) : activationPreview?.impact ? (
              <div style={{ padding: '0.8rem 0.95rem', borderRadius: '10px', background: '#f8fafc', border: '1px solid #e2e8f0', fontSize: '0.8rem', color: '#1e293b' }}>
                <div style={{ fontWeight: 700, marginBottom: '0.45rem', color: '#881337' }}>
                  <i className="fa-solid fa-chart-simple"></i> Transition Impact Preview (SY {activeSchoolYear.start_year}–{activeSchoolYear.end_year})
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '0.45rem' }}>
                  <div><strong>{activationPreview.impact.announcementsToArchive}</strong> Announcements to archive</div>
                  <div><strong>{activationPreview.impact.eventsToArchive}</strong> Completed events to archive</div>
                  <div><strong>{activationPreview.impact.preservedRegistrations}</strong> Registrations preserved</div>
                  <div><strong>{activationPreview.impact.preservedAttendanceRecords}</strong> Attendance records preserved</div>
                </div>
                {activationPreview.impact.preservedCrossYearEvents > 0 && (
                  <div style={{ marginTop: '0.45rem', color: '#047857', fontSize: '0.76rem' }}>
                    <i className="fa-solid fa-circle-info"></i> <strong>{activationPreview.impact.preservedCrossYearEvents}</strong> ongoing/upcoming cross-year event(s) will remain operational.
                  </div>
                )}
              </div>
            ) : null}

            <div style={{ padding: '0.75rem 0.9rem', borderRadius: '10px', background: '#fffbeb', border: '1px solid #fde68a', fontSize: '0.79rem', color: '#92400e', lineHeight: 1.5 }}>
              <strong><i className="fa-solid fa-shield-halved"></i> Non-Destructive Transition Policy:</strong>
              <ul style={{ margin: '0.4rem 0 0 1.1rem', padding: 0 }}>
                <li>This transition runs inside an atomic PostgreSQL transaction and rolls back automatically if any step fails.</li>
                <li>Historical announcements, events, registrations, attendance sessions, and attachments are <strong>never deleted</strong> and remain accessible in Archives.</li>
                <li>All newly published announcements and events will automatically be assigned to <strong>SY {targetSwitchYear?.start_year}–{targetSwitchYear?.end_year}</strong>.</li>
              </ul>
            </div>
          </div>
        </ConfirmationModal>

        {/* SCHOOL YEAR DETAILS & HISTORY INSPECTOR MODAL (READ-ONLY) */}
        {yearDetailsModal.isOpen && yearDetailsModal.data && (() => {
          const sy = yearDetailsModal.data;
          const syId = sy.id || sy.academic_year_id;
          const rawSt = sy.is_active ? 'Active' : (sy.status || 'Completed');
          const statusText = ['archived', 'inactive', 'completed'].includes(String(rawSt).toLowerCase()) ? 'Completed' : rawSt;
          const startDateStr = sy.start_date ? String(sy.start_date).slice(0, 10) : `${sy.start_year}-08-01`;
          const endDateStr = sy.end_date ? String(sy.end_date).slice(0, 10) : `${sy.end_year}-05-31`;

          return (
            <div
              className="admin-global-modal-overlay"
              onClick={() => setYearDetailsModal({ isOpen: false, loading: false, data: null, error: '' })}
              role="dialog"
              aria-modal="true"
              aria-labelledby="sy-details-modal-title"
            >
              <div className="admin-global-modal-card sy-details-modal-card" onClick={(e) => e.stopPropagation()}>
                <div className="admin-global-modal-header variant-primary">
                  <div className="admin-global-modal-icon variant-primary">
                    <i className="fa-solid fa-graduation-cap"></i>
                  </div>
                  <div className="admin-global-modal-title-wrap">
                    <h3 id="sy-details-modal-title" className="admin-global-modal-title">
                      School Year Details &amp; History
                    </h3>
                    <div className="admin-global-modal-record-badge">
                      <span className="record-name">SY {sy.start_year}–{sy.end_year}</span>
                      <span className="record-sub"> &bull; {sy.semester} &bull; {statusText}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    className="admin-global-modal-close"
                    onClick={() => setYearDetailsModal({ isOpen: false, loading: false, data: null, error: '' })}
                    aria-label="Close modal"
                  >
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                </div>

                <div className="admin-global-modal-body sy-details-modal-body">
                  {yearDetailsModal.error && (
                    <div className="sy-details-error">
                      {yearDetailsModal.error}
                    </div>
                  )}

                  <div className="sy-details-meta-grid">
                    <div>
                      <div className="sy-details-meta-label">Duration</div>
                      <div className="sy-details-meta-value">{startDateStr} &rarr; {endDateStr}</div>
                    </div>
                    <div>
                      <div className="sy-details-meta-label">Status</div>
                      <div className={`sy-details-meta-value ${sy.is_active ? 'is-active' : 'is-completed'}`}>
                        {statusText}
                      </div>
                    </div>
                    <div>
                      <div className="sy-details-meta-label">Updated By</div>
                      <div className="sy-details-meta-value is-muted">{sy.updated_by_name || 'System Admin'}</div>
                    </div>
                  </div>

                  {yearDetailsModal.loading ? (
                    <div className="sy-details-loading">
                      <i className="fa-solid fa-spinner fa-spin"></i> Loading historical metrics...
                    </div>
                  ) : (
                    <>
                      <div className="sy-details-metrics-grid">
                        {[
                          { label: 'Announcements', value: sy.announcements_count || 0, icon: 'fa-bullhorn', cat: 'ANNOUNCEMENT' },
                          { label: 'Events', value: sy.events_count || 0, icon: 'fa-calendar-days', cat: 'EVENT' },
                          { label: 'Registrations', value: sy.registrations_count || 0, icon: 'fa-user-check', cat: 'REGISTRATION' },
                          { label: 'Attendance', value: sy.attendance_count || 0, icon: 'fa-qrcode', cat: 'ATTENDANCE' },
                          { label: 'Archived', value: sy.archived_posts_count || 0, icon: 'fa-box-archive', cat: 'ALL' },
                        ].map((m) => (
                          <button
                            key={m.label}
                            type="button"
                            className="sy-details-metric-card"
                            onClick={() => {
                              setYearDetailsModal({ isOpen: false, loading: false, data: null, error: '' });
                              navigate(`/admin/archives?academicYearId=${syId}&category=${m.cat}`);
                            }}
                            title={`Open ${m.label} for SY ${sy.start_year}–${sy.end_year} in Archives`}
                          >
                            <span className="sy-details-metric-label">
                              <i className={`fa-solid ${m.icon}`} aria-hidden="true"></i>
                              <span>{m.label}</span>
                            </span>
                            <span className="sy-details-metric-value">
                              {Number(m.value).toLocaleString()}
                            </span>
                          </button>
                        ))}
                      </div>

                      <div className="sy-details-note">
                        <i className="fa-solid fa-lock" aria-hidden="true"></i>
                        <span>Historical school year records are read-only by default. Click any metric card above to inspect records in Archives.</span>
                      </div>
                    </>
                  )}

                  <div className="admin-global-modal-footer">
                    <button
                      type="button"
                      className="admin-global-btn cancel"
                      onClick={() => setYearDetailsModal({ isOpen: false, loading: false, data: null, error: '' })}
                    >
                      Close
                    </button>
                    <button
                      type="button"
                      className="admin-global-btn confirm variant-primary"
                      onClick={() => {
                        setYearDetailsModal({ isOpen: false, loading: false, data: null, error: '' });
                        navigate(`/admin/archives?academicYearId=${syId}`);
                      }}
                    >
                      <i className="fa-solid fa-box-archive"></i> Open in Archives
                    </button>
                  </div>
                </div>
              </div>
            </div>
          );
        })()}

        {/* RESET DEFAULTS CONFIRMATION MODAL */}
        <ConfirmationModal
          isOpen={showResetConfirmModal}
          title="Confirm Reset to System Defaults"
          variant="danger"
          confirmText="Confirm Reset"
          cancelText="Cancel"
          message="Are you sure you want to reset all configuration fields to original default values? Click Save Changes afterward to commit."
          onConfirm={() => {
            setSettings(DEFAULT_SETTINGS);
            setErrors({});
            setShowResetConfirmModal(false);
            showNotification('success', 'Settings reset to system default values. Click Save Changes to commit.');
          }}
          onCancel={() => setShowResetConfirmModal(false)}
        />

        {/* CREATE SCHOOL YEAR MODAL */}
        {createYearModalOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => {
              if (!saving) {
                setCreateYearModalOpen(false);
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-year-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-plus-circle"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="create-year-modal-title" className="admin-global-modal-title">
                    Create New School Year
                  </h3>
                  <div className="admin-global-modal-record-badge">
                    <span className="record-name">SY {syForm.start_year}–{syForm.end_year}</span>
                    <span className="record-sub"> • {syForm.semester}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setCreateYearModalOpen(false)}
                  disabled={saving}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleSyFormSubmit} className="admin-global-modal-body">
                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="sy_start_year">Start Year <span className="required">*</span></label>
                    <input
                      type="number"
                      id="sy_start_year"
                      min="2000"
                      max="2100"
                      value={syForm.start_year}
                      onChange={(e) => handleSyFormChange('start_year', e.target.value)}
                      className={errors.start_year ? 'input-error' : ''}
                    />
                    {errors.start_year && <span className="error-text">{errors.start_year}</span>}
                  </div>

                  <div className="form-group col-6">
                    <label htmlFor="sy_end_year">End Year (Start + 1) <span className="required">*</span></label>
                    <input
                      type="number"
                      id="sy_end_year"
                      value={syForm.end_year}
                      onChange={(e) => handleSyFormChange('end_year', e.target.value)}
                      className={errors.end_year ? 'input-error' : ''}
                    />
                    {errors.end_year && <span className="error-text">{errors.end_year}</span>}
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="sy_start_date">Start Date <span className="required">*</span></label>
                    <input
                      type="date"
                      id="sy_start_date"
                      value={syForm.start_date}
                      onChange={(e) => handleSyFormChange('start_date', e.target.value)}
                      className={errors.start_date ? 'input-error' : ''}
                    />
                    {errors.start_date && <span className="error-text">{errors.start_date}</span>}
                  </div>

                  <div className="form-group col-6">
                    <label htmlFor="sy_end_date">End Date <span className="required">*</span></label>
                    <input
                      type="date"
                      id="sy_end_date"
                      value={syForm.end_date}
                      onChange={(e) => handleSyFormChange('end_date', e.target.value)}
                      className={errors.end_date ? 'input-error' : ''}
                    />
                    {errors.end_date && <span className="error-text">{errors.end_date}</span>}
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="sy_semester">Semester <span className="required">*</span></label>
                    <select
                      id="sy_semester"
                      value={syForm.semester}
                      onChange={(e) => handleSyFormChange('semester', e.target.value)}
                    >
                      <option value="1st Semester">1st Semester</option>
                      <option value="2nd Semester">2nd Semester</option>
                      <option value="Summer">Summer</option>
                    </select>
                  </div>

                  <div className="form-group col-6">
                    <label htmlFor="sy_status">Initial Status</label>
                    <select
                      id="sy_status"
                      value={syForm.status}
                      onChange={(e) => handleSyFormChange('status', e.target.value)}
                      disabled={syForm.set_active}
                    >
                      <option value="Upcoming">Upcoming</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                </div>

                <div className="form-group card-toggle-group">
                  <div className="toggle-info">
                    <label htmlFor="sy_set_active" className="toggle-label">
                      Activate Immediately & Archive Current School Year ({activeSchoolYear.start_year}–{activeSchoolYear.end_year})
                    </label>
                    <p className="toggle-desc">
                      When checked, saving will prompt confirmation and run a database transaction to switch the active school year and archive {activeSchoolYear.start_year}–{activeSchoolYear.end_year}.
                    </p>
                  </div>
                  <label className="switch">
                    <input
                      type="checkbox"
                      id="sy_set_active"
                      checked={syForm.set_active}
                      onChange={(e) => handleSyFormChange('set_active', e.target.checked)}
                    />
                    <span className="slider round"></span>
                  </label>
                </div>

                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setCreateYearModalOpen(false)}
                    disabled={saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary" disabled={saving}>
                    {saving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin"></i> Creating...
                      </>
                    ) : syForm.set_active ? (
                      'Create & Activate School Year'
                    ) : (
                      'Create School Year'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT SCHOOL YEAR MODAL */}
        {editYearModal.isOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => {
              if (!editYearModal.saving) {
                setEditYearModal((prev) => ({ ...prev, isOpen: false }));
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-year-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-calendar-days"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="edit-year-modal-title" className="admin-global-modal-title">
                    Edit School Year
                  </h3>
                  <div className="admin-global-modal-record-badge">
                    <span className="record-name">SY {editYearModal.start_year}–{editYearModal.end_year}</span>
                    <span className="record-sub"> • {editYearModal.semester}</span>
                  </div>
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setEditYearModal((prev) => ({ ...prev, isOpen: false }))}
                  disabled={editYearModal.saving}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleUpdateYearModal} className="admin-global-modal-body">
                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_start_year">Start Year <span className="required">*</span></label>
                    <input
                      id="modal_sy_start_year"
                      type="number"
                      min="2000"
                      max="2100"
                      value={editYearModal.start_year}
                      onChange={(e) => handleEditYearFieldChange('start_year', e.target.value)}
                      className={editYearModal.errors?.start_year ? 'input-error' : ''}
                    />
                    {editYearModal.errors?.start_year && <span className="error-text">{editYearModal.errors.start_year}</span>}
                  </div>
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_end_year">End Year <span className="required">*</span></label>
                    <input
                      id="modal_sy_end_year"
                      type="number"
                      value={editYearModal.end_year}
                      onChange={(e) => handleEditYearFieldChange('end_year', e.target.value)}
                      className={editYearModal.errors?.end_year ? 'input-error' : ''}
                    />
                    {editYearModal.errors?.end_year && <span className="error-text">{editYearModal.errors.end_year}</span>}
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_start_date">Start Date <span className="required">*</span></label>
                    <input
                      id="modal_sy_start_date"
                      type="date"
                      value={editYearModal.start_date}
                      onChange={(e) => handleEditYearFieldChange('start_date', e.target.value)}
                      className={editYearModal.errors?.start_date ? 'input-error' : ''}
                    />
                    {editYearModal.errors?.start_date && <span className="error-text">{editYearModal.errors.start_date}</span>}
                  </div>
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_end_date">End Date <span className="required">*</span></label>
                    <input
                      id="modal_sy_end_date"
                      type="date"
                      value={editYearModal.end_date}
                      onChange={(e) => handleEditYearFieldChange('end_date', e.target.value)}
                      className={editYearModal.errors?.end_date ? 'input-error' : ''}
                    />
                    {editYearModal.errors?.end_date && <span className="error-text">{editYearModal.errors.end_date}</span>}
                  </div>
                </div>

                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_semester">Semester <span className="required">*</span></label>
                    <select
                      id="modal_sy_semester"
                      value={editYearModal.semester}
                      onChange={(e) => handleEditYearFieldChange('semester', e.target.value)}
                    >
                      <option value="1st Semester">1st Semester</option>
                      <option value="2nd Semester">2nd Semester</option>
                      <option value="Summer">Summer</option>
                    </select>
                  </div>
                  <div className="form-group col-6">
                    <label htmlFor="modal_sy_status">Status</label>
                    <select
                      id="modal_sy_status"
                      value={editYearModal.status}
                      onChange={(e) => handleEditYearFieldChange('status', e.target.value)}
                    >
                      <option value="Active">Active</option>
                      <option value="Upcoming">Upcoming</option>
                      <option value="Completed">Completed</option>
                    </select>
                  </div>
                </div>

                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setEditYearModal((prev) => ({ ...prev, isOpen: false }))}
                    disabled={editYearModal.saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary" disabled={editYearModal.saving}>
                    {editYearModal.saving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin"></i> Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ADD CATEGORY MODAL */}
        {createCatModalOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => setCreateCatModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-cat-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-tags"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="create-cat-modal-title" className="admin-global-modal-title">
                    Add Category
                  </h3>
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setCreateCatModalOpen(false)}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleSaveCategory} className="admin-global-modal-body">
                <div className="form-group">
                  <label htmlFor="create_cat_name">Category Name <span className="required">*</span></label>
                  <input
                    id="create_cat_name"
                    type="text"
                    placeholder="Category Name (e.g., Scholarship)"
                    value={catForm.name}
                    onChange={(e) => setCatForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="create_cat_desc">Description</label>
                  <input
                    id="create_cat_desc"
                    type="text"
                    placeholder="Description"
                    value={catForm.description}
                    onChange={(e) => setCatForm((p) => ({ ...p, description: e.target.value }))}
                  />
                </div>
                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setCreateCatModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary">
                    Add Category
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* ADD COLLEGE / DEPARTMENT MODAL */}
        {createDeptModalOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => setCreateDeptModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="create-dept-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-graduation-cap"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="create-dept-modal-title" className="admin-global-modal-title">
                    Add College / Department
                  </h3>
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setCreateDeptModalOpen(false)}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleSaveDepartment} className="admin-global-modal-body">
                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="create_dept_code">Code <span className="required">*</span></label>
                    <input
                      id="create_dept_code"
                      type="text"
                      placeholder="Code (e.g., CCS)"
                      value={deptForm.code}
                      onChange={(e) => setDeptForm((p) => ({ ...p, code: e.target.value }))}
                      required
                    />
                  </div>
                  <div className="form-group col-6">
                    <label htmlFor="create_dept_status">Status</label>
                    <select
                      id="create_dept_status"
                      value={deptForm.status}
                      onChange={(e) => setDeptForm((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label htmlFor="create_dept_name">College / Department Full Name <span className="required">*</span></label>
                  <input
                    id="create_dept_name"
                    type="text"
                    placeholder="College / Department Full Name"
                    value={deptForm.name}
                    onChange={(e) => setDeptForm((p) => ({ ...p, name: e.target.value }))}
                    required
                  />
                </div>
                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setCreateDeptModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary">
                    Add College
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT CATEGORY MODAL */}
        {editCatModal.isOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => {
              if (!editCatModal.saving) {
                setEditCatModal({ isOpen: false, id: null, name: '', description: '', saving: false });
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-cat-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-tags"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="edit-cat-modal-title" className="admin-global-modal-title">
                    Edit Category
                  </h3>
                  {editCatModal.name && (
                    <div className="admin-global-modal-record-badge">
                      <span className="record-name">{editCatModal.name}</span>
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setEditCatModal({ isOpen: false, id: null, name: '', description: '', saving: false })}
                  disabled={editCatModal.saving}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleUpdateCategoryModal} className="admin-global-modal-body">
                <div className="form-group">
                  <label htmlFor="modal_cat_name">Category Name <span className="required">*</span></label>
                  <input
                    id="modal_cat_name"
                    type="text"
                    value={editCatModal.name}
                    onChange={(e) => setEditCatModal((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Category Name"
                    required
                  />
                </div>
                <div className="form-group">
                  <label htmlFor="modal_cat_desc">Description</label>
                  <input
                    id="modal_cat_desc"
                    type="text"
                    value={editCatModal.description}
                    onChange={(e) => setEditCatModal((p) => ({ ...p, description: e.target.value }))}
                    placeholder="Description"
                  />
                </div>
                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setEditCatModal({ isOpen: false, id: null, name: '', description: '', saving: false })}
                    disabled={editCatModal.saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary" disabled={editCatModal.saving}>
                    {editCatModal.saving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin"></i> Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}

        {/* EDIT COLLEGE / DEPARTMENT MODAL */}
        {editDeptModal.isOpen && (
          <div
            className="admin-global-modal-overlay"
            onClick={() => {
              if (!editDeptModal.saving) {
                setEditDeptModal({ isOpen: false, id: null, code: '', name: '', status: 'Active', saving: false });
              }
            }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-dept-modal-title"
          >
            <div className="admin-global-modal-card" onClick={(e) => e.stopPropagation()}>
              <div className="admin-global-modal-header variant-primary">
                <div className="admin-global-modal-icon variant-primary">
                  <i className="fa-solid fa-graduation-cap"></i>
                </div>
                <div className="admin-global-modal-title-wrap">
                  <h3 id="edit-dept-modal-title" className="admin-global-modal-title">
                    Edit College / Department
                  </h3>
                  {editDeptModal.code && (
                    <div className="admin-global-modal-record-badge">
                      <span className="record-name">{editDeptModal.code}</span>
                      {editDeptModal.name && <span className="record-sub"> • {editDeptModal.name}</span>}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  className="admin-global-modal-close"
                  onClick={() => setEditDeptModal({ isOpen: false, id: null, code: '', name: '', status: 'Active', saving: false })}
                  disabled={editDeptModal.saving}
                  aria-label="Close modal"
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>
              <form onSubmit={handleUpdateDepartmentModal} className="admin-global-modal-body">
                <div className="form-row">
                  <div className="form-group col-6">
                    <label htmlFor="modal_dept_code">Code <span className="required">*</span></label>
                    <input
                      id="modal_dept_code"
                      type="text"
                      value={editDeptModal.code}
                      onChange={(e) => setEditDeptModal((p) => ({ ...p, code: e.target.value }))}
                      placeholder="e.g., CCS"
                      required
                    />
                  </div>
                  <div className="form-group col-6">
                    <label htmlFor="modal_dept_status">Status</label>
                    <select
                      id="modal_dept_status"
                      value={editDeptModal.status}
                      onChange={(e) => setEditDeptModal((p) => ({ ...p, status: e.target.value }))}
                    >
                      <option value="Active">Active</option>
                      <option value="Inactive">Inactive</option>
                    </select>
                  </div>
                </div>
                <div className="form-group">
                  <label htmlFor="modal_dept_name">College / Department Name <span className="required">*</span></label>
                  <input
                    id="modal_dept_name"
                    type="text"
                    value={editDeptModal.name}
                    onChange={(e) => setEditDeptModal((p) => ({ ...p, name: e.target.value }))}
                    placeholder="Full Name"
                    required
                  />
                </div>
                <div className="admin-global-modal-footer">
                  <button
                    type="button"
                    className="admin-global-btn cancel"
                    onClick={() => setEditDeptModal({ isOpen: false, id: null, code: '', name: '', status: 'Active', saving: false })}
                    disabled={editDeptModal.saving}
                  >
                    Cancel
                  </button>
                  <button type="submit" className="admin-global-btn confirm variant-primary" disabled={editDeptModal.saving}>
                    {editDeptModal.saving ? (
                      <>
                        <i className="fa-solid fa-spinner fa-spin"></i> Saving...
                      </>
                    ) : (
                      'Save Changes'
                    )}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default SystemSettings;
