import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import AdminLayout from '../../assets/components/AdminLayout';
import AdminAccountActions from '../../assets/components/AdminAccountActions';
import Pagination from '../../assets/components/Pagination';
import ConfirmationModal from '../../assets/components/ConfirmationModal';
import SearchableUserSelect from '../../assets/components/SearchableUserSelect';
import '../styles/UserManagement.css';

const UserManagement = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Active Tab State ('all', 'verification', 'staff')
  const [activeTab, setActiveTab] = useState(searchParams.get('tab') || 'all');

  // Shared Search & Pagination State
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [collegeFilter, setCollegeFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState(searchParams.get('filter') || 'all');
  const [sortOrder, setSortOrder] = useState('newest');

  // Data States
  const [users, setUsers] = useState([]);
  const [collegesList, setCollegesList] = useState([]);
  const [programsList, setProgramsList] = useState([]);
  const [verificationQueue, setVerificationQueue] = useState([]);
  const [staffAssignments, setStaffAssignments] = useState([]);
  const [eligibleUsersList, setEligibleUsersList] = useState([]);
  const [availablePagesList, setAvailablePagesList] = useState([]);
  const [summaryCounts, setSummaryCounts] = useState({
    totalUsers: 0,
    activeUsers: 0,
    totalStudents: 0,
    staffCount: 0,
    pendingVerifications: 0,
    suspendedUsers: 0
  });

  // Async States
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [feedback, setFeedback] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [pagination, setPagination] = useState({ page: 1, limit: 10, total: 0, totalPages: 1 });

  // Modal & Drawer States
  const [activeModal, setActiveModal] = useState(null); // 'user_details', 'verify_review', 'grant_staff', 'revoke_staff', 'account_status'
  const [selectedUser, setSelectedUser] = useState(null);
  const [selectedStaffItem, setSelectedStaffItem] = useState(null);
  const [pendingAccountAction, setPendingAccountAction] = useState(''); // 'activate', 'suspend', 'archive'

  // Form States
  const [reviewReason, setReviewReason] = useState('');
  const [modalError, setModalError] = useState('');
  const [grantFormData, setGrantFormData] = useState({ userId: '', pageId: '', roleScope: 'page_manager' });
  const [editFormData, setEditFormData] = useState({ firstName: '', lastName: '', studentId: '', college: '', program: '' });
  const [createFormData, setCreateFormData] = useState({
    firstName: '',
    middleInitial: '',
    lastName: '',
    email: '',
    password: '',
    role: 'Student',
    accountStatus: 'Active',
    studentNumber: '',
    departmentId: '',
    programId: '',
    yearLevel: '1st Year'
  });
  const [createError, setCreateError] = useState('');

  // Debounce search query (300ms)
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery);
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Update tab in URL query when switched
  const handleTabChange = (tabName) => {
    setActiveTab(tabName);
    setSearchQuery('');
    setStatusFilter('all');
    setPagination(prev => ({ ...prev, page: 1 }));
    setSearchParams({ tab: tabName });
  };

  // Fetch Backend Data according to Active Tab
  const fetchTabData = useCallback(async () => {
    setLoading(true);
    setError(null);
    const token = localStorage.getItem('token');

    const queryParams = new URLSearchParams({
      tab: activeTab,
      search: debouncedSearch,
      role: roleFilter,
      college: collegeFilter,
      status: statusFilter,
      sort: sortOrder,
      page: pagination.page,
      limit: pagination.limit
    });

    try {
      const response = await fetch(`/api/admin/users?${queryParams.toString()}`, {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });

      if (response.status === 401 || response.status === 403) {
        localStorage.removeItem('token');
        localStorage.removeItem('user');
        navigate('/auth');
        return;
      }

      const data = await response.json();

      if (response.ok) {
        if (data.colleges) {
          setCollegesList(data.colleges);
        }
        if (data.programs) {
          setProgramsList(data.programs);
        }
        if (data.summary) {
          setSummaryCounts({
            totalUsers: data.summary.totalUsers ?? 0,
            totalStudents: data.summary.totalStudents ?? 0,
            staffCount: data.summary.staffCount ?? 0,
            pendingVerifications: data.summary.pendingVerifications ?? 0,
            suspendedUsers: data.summary.suspendedUsers ?? 0
          });
        } else if (activeTab === 'all' && roleFilter === 'all' && statusFilter === 'all' && collegeFilter === 'all' && !debouncedSearch && Array.isArray(data.users)) {
          setSummaryCounts((prev) => ({
            ...prev,
            totalUsers: data.pagination?.total ?? data.users.length,
            totalStudents: data.users.filter((u) => String(u.role || '').toLowerCase() === 'student').length,
            staffCount: data.users.filter((u) => String(u.role || '').toLowerCase() === 'staff').length,
            suspendedUsers: data.users.filter((u) => String(u.status || u.account_status || '').toLowerCase() === 'suspended').length
          }));
        }
        if (activeTab === 'all') {
          setUsers(data.users || []);
        } else if (activeTab === 'verification') {
          setVerificationQueue(data.verifications || []);
        } else if (activeTab === 'staff') {
          setStaffAssignments(data.staff || []);
          setEligibleUsersList(data.eligibleUsers || []);
          setAvailablePagesList(data.availablePages || []);
        }

        setPagination(prev => ({
          ...prev,
          total: data.pagination?.total || 0,
          totalPages: data.pagination?.totalPages || 1
        }));
      } else {
        throw new Error(data.message || 'Failed to fetch user management records.');
      }
    } catch (err) {
      console.error('Fetch User Management Error:', err);
      setError(err.message || 'Unable to connect to administrative user service.');
    } finally {
      setLoading(false);
    }
  }, [activeTab, debouncedSearch, roleFilter, collegeFilter, statusFilter, sortOrder, pagination.page, pagination.limit, navigate]);

  useEffect(() => {
    fetchTabData();
  }, [fetchTabData]);

  // Execute Student Verification Decision (Approve / Reject / Correction)
  const handleVerificationDecision = async (decisionType) => {
    if (!selectedUser) return;
    setModalError('');
    if ((decisionType === 'reject' || decisionType === 'correction') && !reviewReason.trim()) {
      setModalError('A reason or instruction is required for rejection or correction.');
      return;
    }

    setSubmitting(true);
    const token = localStorage.getItem('token');

    try {
      const response = await fetch(`/api/admin/users/${selectedUser.id}/verify`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify({
          decision: decisionType,
          reason: reviewReason
        })
      });

      const data = await response.json();

      if (response.ok) {
        const verifiedUserId = selectedUser.id;
        setFeedback({ type: 'success', message: data.message || `Verification ${decisionType} updated.` });
        if (decisionType === 'approve') {
          setVerificationQueue((prev) => prev.filter((item) => item.id !== verifiedUserId));
          setSummaryCounts((prev) => ({
            ...prev,
            pendingVerifications: Math.max(0, (prev.pendingVerifications || 0) - 1)
          }));
        }
        setActiveModal(null);
        setSelectedUser(null);
        setReviewReason('');
        setModalError('');
        fetchTabData();
      } else {
        throw new Error(data.message || 'Verification update failed.');
      }
    } catch (err) {
      console.error('Verification Decision Error:', err);
      setModalError(err.message || 'Verification update failed.');
    } finally {
      setSubmitting(false);
    }
  };

  // Fetch binary image from PostgreSQL via authenticated admin endpoint and open in new tab
  const handleOpenFullDocument = async (userId, docType) => {
    const token = localStorage.getItem('token');
    try {
      const response = await fetch(
        `/api/admin/documents/view?userId=${encodeURIComponent(userId)}&type=${encodeURIComponent(docType)}`,
        {
          headers: {
            'Authorization': token ? `Bearer ${token}` : ''
          }
        }
      );
      if (!response.ok) {
        throw new Error('Could not load document image from database.');
      }
      const blob = await response.blob();
      const objectUrl = URL.createObjectURL(blob);
      window.open(objectUrl, '_blank', 'noopener,noreferrer');
      setTimeout(() => URL.revokeObjectURL(objectUrl), 60000);
    } catch (err) {
      console.error('Open Document Error:', err);
      setFeedback({ type: 'error', message: err.message || 'Failed to open document.' });
    }
  };

  const handleOpenGrantStaffModal = async () => {
    setActiveModal('grant_staff');
    if (eligibleUsersList.length > 0 && availablePagesList.length > 0) {
      return;
    }
    try {
      const token = localStorage.getItem('token');
      const res = await fetch('/api/admin/users?tab=staff&limit=100', {
        method: 'GET',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });
      if (!res.ok) return;
      const data = await res.json();
      if (data.staff) setStaffAssignments(data.staff);
      if (data.eligibleUsers) setEligibleUsersList(data.eligibleUsers);
      if (data.availablePages) setAvailablePagesList(data.availablePages);
    } catch (err) {
      console.error('Failed to preload grant staff options:', err);
    }
  };

  // Grant Staff Access Submit
  const handleGrantStaffAccess = async (e) => {
    e.preventDefault();
    if (!grantFormData.userId) {
      setFeedback({ type: 'error', message: 'Please select a user.' });
      return;
    }

    setSubmitting(true);
    const token = localStorage.getItem('token');

    try {
      const response = await fetch('/api/admin/staff-access', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify(grantFormData)
      });

      const data = await response.json();

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || 'Staff access successfully granted.' });
        setActiveModal(null);
        setGrantFormData({ userId: '', pageId: '', roleScope: 'page_manager' });
        fetchTabData();
      } else {
        throw new Error(data.message || 'Failed to grant staff access.');
      }
    } catch (err) {
      console.error('Grant Staff Access Error:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  // Revoke Staff Access
  const handleRevokeStaffAccess = async () => {
    if (!selectedStaffItem) return;
    setSubmitting(true);
    const token = localStorage.getItem('token');

    try {
      const response = await fetch(`/api/admin/staff-access/${selectedStaffItem.id}`, {
        method: 'DELETE',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        }
      });

      const data = await response.json();

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || 'Staff access revoked.' });
        setActiveModal(null);
        setSelectedStaffItem(null);
        fetchTabData();
      } else {
        throw new Error(data.message || 'Failed to revoke staff access.');
      }
    } catch (err) {
      console.error('Revoke Staff Error:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleOpenCreateUser = () => {
    setCreateError('');
    setCreateFormData({
      firstName: '',
      middleInitial: '',
      lastName: '',
      email: '',
      password: '',
      role: 'Student',
      accountStatus: 'Active',
      studentNumber: '',
      departmentId: '',
      programId: '',
      yearLevel: '1st Year'
    });
    setActiveModal('create_user');
  };

  const handleCreateUser = async (e) => {
    e.preventDefault();
    setCreateError('');
    setSubmitting(true);
    const token = localStorage.getItem('token');

    try {
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify(createFormData)
      });

      const data = await response.json().catch(() => ({}));
      if (!response.ok) {
        setCreateError(data.message || 'Failed to create user.');
        return;
      }

      setFeedback({ type: 'success', message: data.message || 'User account created successfully.' });
      setActiveModal(null);
      fetchTabData();
    } catch (err) {
      console.error('Create User Error:', err);
      setCreateError('Network error while creating user.');
    } finally {
      setSubmitting(false);
    }
  };

  // Activate / Suspend / Archive User Account
  const handleExecuteAccountStatusChange = async (reasonText) => {
    if (!selectedUser || !pendingAccountAction) return;
    setSubmitting(true);
    const token = localStorage.getItem('token');

    try {
      const response = await fetch(`/api/admin/users/${selectedUser.id}/status`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': token ? `Bearer ${token}` : ''
        },
        body: JSON.stringify({
          action: pendingAccountAction,
          reason: reasonText
        })
      });

      const data = await response.json();

      if (response.ok) {
        setFeedback({ type: 'success', message: data.message || 'User account status updated.' });
        setActiveModal(null);
        setSelectedUser(null);
        setPendingAccountAction('');
        fetchTabData();
      } else {
        throw new Error(data.message || 'Failed to update user account status.');
      }
    } catch (err) {
      console.error('Account Status Update Error:', err);
      setFeedback({ type: 'error', message: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <AdminLayout>
      <div className="user-management-container">
        
        {/* ================= PAGE HEADER ================= */}
        <div className="um-header">
          <div className="um-header-title-block">
            <div className="um-breadcrumb">
              <i className="fa-solid fa-house" aria-hidden="true"></i>
              <span>Home</span>
              <span aria-hidden="true">/</span>
              <span className="is-current">User Management</span>
            </div>
            <h1 className="um-title">User Management</h1>
          </div>

          <div className="um-header-actions">
            <button
              type="button"
              className="btn-um-primary"
              onClick={handleOpenCreateUser}
            >
              <i className="fa-solid fa-user-plus" aria-hidden="true"></i>
              <span>Add User</span>
            </button>
            <button
              type="button"
              className="btn-um-grant"
              onClick={handleOpenGrantStaffModal}
            >
              <i className="fa-solid fa-plus" aria-hidden="true"></i>
              <span>Grant Staff Access</span>
            </button>
            <AdminAccountActions showDivider />
          </div>
        </div>

        {/* FEEDBACK ALERT BANNER */}
        {feedback && (
          <div className={`um-alert-banner ${feedback.type}`}>
            <div className="alert-content">
              <i className={`fa-solid ${feedback.type === 'success' ? 'fa-circle-check' : 'fa-triangle-exclamation'}`}></i>
              <span>{feedback.message}</span>
            </div>
            <button type="button" className="close-alert-btn" onClick={() => setFeedback(null)}>
              <i className="fa-solid fa-xmark"></i>
            </button>
          </div>
        )}

        {/* ================= CLICKABLE KPI STRIP ================= */}
        <div className="admin-kpi-strip" role="tablist" aria-label="User management filters">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all' && roleFilter === 'all' && statusFilter === 'all'}
            className={`admin-kpi-tile ${activeTab === 'all' && roleFilter === 'all' && statusFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('all');
              setRoleFilter('all');
              setStatusFilter('all');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">All Users</span>
              <span className="admin-kpi-value">{loading ? '...' : summaryCounts.totalUsers}</span>
            </div>
            <span className="admin-kpi-icon" aria-hidden="true">
              <i className="fa-solid fa-users"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all' && roleFilter === 'student' && statusFilter === 'all'}
            className={`admin-kpi-tile ${activeTab === 'all' && roleFilter === 'student' && statusFilter === 'all' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('all');
              setRoleFilter('student');
              setStatusFilter('all');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Students</span>
              <span className="admin-kpi-value">{loading ? '...' : summaryCounts.totalStudents}</span>
            </div>
            <span className="admin-kpi-icon tone-blue" aria-hidden="true">
              <i className="fa-solid fa-user-graduate"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'staff'}
            className={`admin-kpi-tile ${activeTab === 'staff' ? 'is-active' : ''}`}
            onClick={() => handleTabChange('staff')}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Staff Access</span>
              <span className="admin-kpi-value tone-crimson">{loading ? '...' : summaryCounts.staffCount}</span>
            </div>
            <span className="admin-kpi-icon tone-crimson" aria-hidden="true">
              <i className="fa-solid fa-user-shield"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'verification'}
            className={`admin-kpi-tile ${activeTab === 'verification' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('verification');
              setStatusFilter('pending');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Verification Queue</span>
              <span className="admin-kpi-value tone-amber">{loading ? '...' : summaryCounts.pendingVerifications}</span>
            </div>
            <span className="admin-kpi-icon tone-amber" aria-hidden="true">
              <i className="fa-solid fa-hourglass-half"></i>
            </span>
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'all' && statusFilter === 'suspended'}
            className={`admin-kpi-tile ${activeTab === 'all' && statusFilter === 'suspended' ? 'is-active' : ''}`}
            onClick={() => {
              handleTabChange('all');
              setRoleFilter('all');
              setStatusFilter('suspended');
            }}
          >
            <div className="admin-kpi-meta">
              <span className="admin-kpi-label">Suspended</span>
              <span className="admin-kpi-value tone-rose">{loading ? '...' : summaryCounts.suspendedUsers}</span>
            </div>
            <span className="admin-kpi-icon tone-rose" aria-hidden="true">
              <i className="fa-solid fa-user-slash"></i>
            </span>
          </button>
        </div>

        {/* ================= SINGLE-ROW LABELED FILTER BAR ================= */}
        <div className="um-controls-card">
          <div className="um-toolbar um-ref-toolbar">
            <div className="um-ref-field um-ref-search">
              <label htmlFor="um-search-input" className="um-ref-label">Search Users</label>
              <div className="um-search-box">
                <i className="fa-solid fa-magnifying-glass search-icon"></i>
                <input
                  id="um-search-input"
                  type="text"
                  placeholder={`Search ${activeTab === 'staff' ? 'staff member or organization...' : 'ID, name, WMSU email...'}`}
                  value={searchQuery}
                  onChange={(e) => {
                    setSearchQuery(e.target.value);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                  className="um-search-input"
                />
                {searchQuery && (
                  <button type="button" className="clear-search-btn" onClick={() => setSearchQuery('')}>
                    <i className="fa-solid fa-xmark"></i>
                  </button>
                )}
              </div>
            </div>

            {activeTab === 'verification' && (
              <div className="um-ref-field">
                <label htmlFor="um-ver-status" className="um-ref-label">Status</label>
                <select
                  id="um-ver-status"
                  className="um-select"
                  value={statusFilter}
                  onChange={(e) => {
                    setStatusFilter(e.target.value);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                >
                  <option value="all">Pending Queue (All Unverified)</option>
                  <option value="pending">Pending Review</option>
                  <option value="correction">Correction Required</option>
                  <option value="rejected">Rejected</option>
                  <option value="verified">Verified History</option>
                </select>
              </div>
            )}

            {activeTab === 'all' && (
              <>
                <div className="um-ref-field">
                  <label htmlFor="um-role-filter" className="um-ref-label">Role</label>
                  <select
                    id="um-role-filter"
                    className="um-select"
                    value={roleFilter}
                    onChange={(e) => {
                      setRoleFilter(e.target.value);
                      setPagination(prev => ({ ...prev, page: 1 }));
                    }}
                  >
                    <option value="all">All Roles</option>
                    <option value="student">Student</option>
                    <option value="staff">Staff</option>
                    <option value="admin">Administrator</option>
                  </select>
                </div>

                <div className="um-ref-field">
                  <label htmlFor="um-status-filter" className="um-ref-label">Status</label>
                  <select
                    id="um-status-filter"
                    className="um-select"
                    value={statusFilter}
                    onChange={(e) => {
                      setStatusFilter(e.target.value);
                      setPagination(prev => ({ ...prev, page: 1 }));
                    }}
                  >
                    <option value="all">All Statuses</option>
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended</option>
                    <option value="Archived">Archived</option>
                  </select>
                </div>
              </>
            )}

            {(activeTab === 'all' || activeTab === 'verification') && (
              <div className="um-ref-field">
                <label htmlFor="um-college-filter" className="um-ref-label">College</label>
                <select
                  id="um-college-filter"
                  className="um-select"
                  value={collegeFilter}
                  onChange={(e) => {
                    setCollegeFilter(e.target.value);
                    setPagination(prev => ({ ...prev, page: 1 }));
                  }}
                >
                  <option value="all">All Colleges</option>
                  {collegesList.map((col, idx) => {
                    const colName = typeof col === 'string' ? col : col.name;
                    const colCode = typeof col === 'string' ? '' : col.code;
                    return (
                      <option key={col.id || idx} value={colName}>
                        {colCode ? `${colCode} — ${colName}` : colName}
                      </option>
                    );
                  })}
                </select>
              </div>
            )}

            <div className="um-ref-reset-wrap">
              <button
                type="button"
                className="btn-um-secondary um-reset-btn"
                title="Reset filters"
                aria-label="Reset filters"
                onClick={() => {
                  setSearchQuery('');
                  setRoleFilter('all');
                  setCollegeFilter('all');
                  setStatusFilter(activeTab === 'verification' ? 'pending' : 'all');
                  setPagination(prev => ({ ...prev, page: 1 }));
                }}
              >
                <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
              </button>
            </div>
          </div>
        </div>

        {/* ================= TAB 1: ALL USERS TABLE ================= */}
        {activeTab === 'all' && (
          <div className="um-table-card">
            <div className="um-table-card-head">
              <div className="um-table-card-title">
                <i className="fa-solid fa-users" aria-hidden="true"></i>
                <span>Portal User Accounts</span>
              </div>
              <span className="um-matching-badge">{pagination.total} Matching</span>
            </div>

            {loading ? (
              <div className="table-skeleton-container">
                <div className="skeleton-row"></div>
                <div className="skeleton-row"></div>
                <div className="skeleton-row"></div>
              </div>
            ) : error ? (
              <div className="um-empty-state">
                <i className="fa-solid fa-triangle-exclamation empty-icon text-rose"></i>
                <h3>Failed to load user list</h3>
                <p>{error}</p>
                <button type="button" className="btn-um-primary" onClick={fetchTabData}>Retry</button>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="um-data-table">
                  <thead>
                    <tr>
                      <th>User ID</th>
                      <th>User Information</th>
                      <th>Email Address</th>
                      <th>Program / College</th>
                      <th>Role</th>
                      <th>Account Status</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {users.length === 0 ? (
                      <tr>
                        <td colSpan={7} style={{ padding: 0, borderBottom: 'none' }}>
                          <div className="um-empty-state">
                            <i className="fa-solid fa-users-slash empty-icon"></i>
                            <h3>No Users Found</h3>
                            <p>No registered accounts matched your active filters.</p>
                          </div>
                        </td>
                      </tr>
                    ) : users.map(u => {
                      const acctStatus = String(u.status || 'Active');
                      const isSuspended = acctStatus.toLowerCase() === 'suspended';
                      return (
                      <tr key={u.id}>
                        <td><span className="um-id-tag">#{u.id}</span></td>
                        <td>
                          <div className="user-name-cell">
                            <span className="user-full-name">{u.first_name} {u.last_name}</span>
                            <span className="user-email font-mono">{u.student_id || `@${u.role}`}</span>
                          </div>
                        </td>
                        <td>
                          <span className="um-email-cell">
                            <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                            <span>{u.email}</span>
                          </span>
                        </td>
                        <td>
                          <div className="academic-cell">
                            <span>{u.program || u.course || '—'}</span>
                            <span className="college-sub">{u.college || u.department || 'WMSU'}</span>
                          </div>
                        </td>
                        <td>
                          <span className={`role-badge role-${u.role}`}>
                            {u.role}
                          </span>
                        </td>
                        <td>
                          {(() => {
                            const statusLower = String(acctStatus || '').toLowerCase();
                            const pillClass = isSuspended || statusLower.includes('suspend') || statusLower.includes('reject')
                              ? 'status-rejected'
                              : statusLower.includes('pending')
                                ? 'status-pending'
                                : statusLower.includes('correction')
                                  ? 'status-correction'
                                  : 'status-verified';
                            return (
                              <span className={`status-pill ${pillClass}`}>
                                {acctStatus}
                              </span>
                            );
                          })()}
                        </td>
                        <td className="text-right">
                          <div className="admin-action-pill-group">
                            <button
                              type="button"
                              className="admin-action-icon is-view"
                              title="View user details"
                              aria-label="View user details"
                              onClick={() => {
                                setSelectedUser(u);
                                setActiveModal('user_details');
                              }}
                            >
                              <i className="fa-solid fa-eye"></i>
                            </button>
                            {u.role !== 'admin' && (
                              isSuspended ? (
                                <button
                                  type="button"
                                  className="admin-action-icon is-approve"
                                  title="Reactivate Account"
                                  aria-label="Reactivate Account"
                                  onClick={() => {
                                    setSelectedUser(u);
                                    setPendingAccountAction('activate');
                                    setActiveModal('account_status');
                                  }}
                                >
                                  <i className="fa-solid fa-circle-check"></i>
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="admin-action-icon is-danger"
                                  title="Suspend Account"
                                  aria-label="Suspend Account"
                                  onClick={() => {
                                    setSelectedUser(u);
                                    setPendingAccountAction('suspend');
                                    setActiveModal('account_status');
                                  }}
                                >
                                  <i className="fa-solid fa-ban"></i>
                                </button>
                              )
                            )}
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {/* ================= INTEGRATED PAGINATION BAR ================= */}
            {!loading && users.length > 0 && (
              <Pagination
                currentPage={pagination.page}
                totalPages={pagination.totalPages}
                totalRecords={pagination.total}
                rowsPerPage={pagination.limit}
                onPageChange={(page) => setPagination(prev => ({ ...prev, page }))}
              />
            )}
          </div>
        )}

        {/* ================= TAB 2: STUDENT VERIFICATION ================= */}
        {activeTab === 'verification' && (
          <div className="um-table-card">
            <div className="um-table-card-head">
              <div className="um-table-card-title">
                <i className="fa-solid fa-user-check" aria-hidden="true"></i>
                <span>Student Verification Queue</span>
              </div>
              <span className="um-matching-badge">{pagination.total} Matching</span>
            </div>
            {loading ? (
              <div className="table-skeleton-container">
                <div className="skeleton-row"></div>
                <div className="skeleton-row"></div>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="um-data-table">
                  <thead>
                    <tr>
                      <th>User ID</th>
                      <th>Student Name</th>
                      <th>WMSU Email</th>
                      <th>Student ID</th>
                      <th>College & Program</th>
                      <th>Submission Date</th>
                      <th>Status</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {verificationQueue.length === 0 ? (
                      <tr>
                        <td colSpan={8} style={{ padding: 0, borderBottom: 'none' }}>
                          <div className="um-empty-state">
                            <i className="fa-solid fa-circle-check empty-icon text-emerald"></i>
                            <h3>Queue Empty</h3>
                            <p>No student submissions are currently awaiting verification review.</p>
                          </div>
                        </td>
                      </tr>
                    ) : verificationQueue.map(item => {
                      const verificationStatus = item.verification_status || item.status || 'Pending';
                      return (
                      <tr key={item.id}>
                        <td><span className="um-id-tag">#{item.id}</span></td>
                        <td className="font-semibold text-slate-800">{item.first_name} {item.last_name}</td>
                        <td className="text-slate-600">
                          <span className="um-email-cell">
                            <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                            <span>{item.email}</span>
                          </span>
                        </td>
                        <td><span className="font-mono">{item.student_id || 'N/A'}</span></td>
                        <td>{item.program || item.college || 'WMSU Student'}</td>
                        <td className="text-slate-500">{new Date(item.created_at).toLocaleDateString()}</td>
                        <td>
                          <span className={`status-pill status-${String(verificationStatus).toLowerCase()}`}>
                            {verificationStatus}
                          </span>
                        </td>
                        <td className="text-right">
                          <div className="admin-action-pill-group">
                            <button 
                              type="button" 
                              className="admin-action-icon is-view"
                              title="Review Submissions"
                              aria-label="Review Submissions"
                              onClick={() => {
                                setSelectedUser(item);
                                setReviewReason('');
                                setModalError('');
                                setActiveModal('verify_review');
                              }}
                            >
                              <i className="fa-solid fa-eye"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
            {/* ================= INTEGRATED PAGINATION BAR ================= */}
            {!loading && verificationQueue.length > 0 && (
              <Pagination
                currentPage={pagination.page}
                totalPages={pagination.totalPages}
                totalRecords={pagination.total}
                rowsPerPage={pagination.limit}
                onPageChange={(page) => setPagination(prev => ({ ...prev, page }))}
              />
            )}
          </div>
        )}

        {/* ================= TAB 3: STAFF ACCESS ================= */}
        {activeTab === 'staff' && (
          <div className="um-table-card">
            <div className="um-table-card-head">
              <div className="um-table-card-title">
                <i className="fa-solid fa-user-shield" aria-hidden="true"></i>
                <span>Authorized Staff</span>
              </div>
              <span className="um-matching-badge">{pagination.total} Matching</span>
            </div>
            {loading ? (
              <div className="table-skeleton-container">
                <div className="skeleton-row"></div>
              </div>
            ) : (
              <div className="table-responsive">
                <table className="um-data-table">
                  <thead>
                    <tr>
                      <th>User ID</th>
                      <th>Staff Member</th>
                      <th>WMSU Email</th>
                      <th>Assigned Organization / Page</th>
                      <th>Granted Date</th>
                      <th className="text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {staffAssignments.length === 0 ? (
                      <tr>
                        <td colSpan={6} style={{ padding: 0, borderBottom: 'none' }}>
                          <div className="um-empty-state">
                            <i className="fa-solid fa-user-gear empty-icon"></i>
                            <h3>No Staff Assignments</h3>
                            <p>No active Staff access permissions have been assigned yet.</p>
                          </div>
                        </td>
                      </tr>
                    ) : staffAssignments.map(s => (
                      <tr key={s.id}>
                        <td><span className="um-id-tag">#{s.user_id || s.id}</span></td>
                        <td className="font-semibold text-slate-800">{s.first_name} {s.last_name}</td>
                        <td className="text-slate-600">
                          <span className="um-email-cell">
                            <i className="fa-regular fa-envelope" aria-hidden="true"></i>
                            <span>{s.email}</span>
                          </span>
                        </td>
                        <td>
                          <span className="page-assigned-pill">
                            <i className="fa-solid fa-layer-group margin-right-4"></i>
                            {s.page_name || 'No Page Assigned Yet'}
                          </span>
                        </td>
                        <td className="text-slate-500">
                          {(() => {
                            const rawDate = s.granted_at || s.assigned_at || s.created_at;
                            const parsed = rawDate ? new Date(rawDate) : null;
                            return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toLocaleDateString() : '—';
                          })()}
                        </td>
                        <td className="text-right">
                          <div className="admin-action-pill-group">
                            <button
                              type="button"
                              className="admin-action-icon is-view"
                              title="View staff details"
                              aria-label="View staff details"
                              onClick={() => {
                                setSelectedUser({
                                  ...s,
                                  id: s.user_id || s.id,
                                  role: s.role || 'staff',
                                  created_at: s.granted_at || s.assigned_at || s.created_at || null
                                });
                                setActiveModal('user_details');
                              }}
                            >
                              <i className="fa-solid fa-eye"></i>
                            </button>
                            <button 
                              type="button" 
                              className="admin-action-icon is-danger"
                              title="Revoke Access"
                              aria-label="Revoke Access"
                              onClick={() => {
                                setSelectedStaffItem(s);
                                setActiveModal('revoke_staff');
                              }}
                            >
                              <i className="fa-solid fa-ban"></i>
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            {/* ================= INTEGRATED PAGINATION BAR ================= */}
            {!loading && staffAssignments.length > 0 && (
              <Pagination
                currentPage={pagination.page}
                totalPages={pagination.totalPages}
                totalRecords={pagination.total}
                rowsPerPage={pagination.limit}
                onPageChange={(page) => setPagination(prev => ({ ...prev, page }))}
              />
            )}
          </div>
        )}

        {/* ================= MODALS & DRAWERS ================= */}

        {/* 1. STUDENT VERIFICATION REVIEW PANEL */}
        {activeModal === 'verify_review' && selectedUser && (
          <div className="um-modal-backdrop">
            <div className="um-modal-card large-modal">
              <div className="modal-header">
                <h2>Student Verification Review</h2>
                <button type="button" className="close-btn" onClick={() => setActiveModal(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="modal-body split-view">
                {/* Left: Academic & Personal Details */}
                <div className="details-col">
                  <h3 className="sub-heading">Student Information</h3>
                  <div className="info-grid">
                    <div><strong>Full Name:</strong> {selectedUser.first_name} {selectedUser.last_name}</div>
                    <div><strong>Student ID:</strong> {selectedUser.student_id || 'N/A'}</div>
                    <div><strong>WMSU Email:</strong> {selectedUser.email}</div>
                    <div><strong>College:</strong> {selectedUser.college || 'N/A'}</div>
                    <div><strong>Program:</strong> {selectedUser.program || selectedUser.course || 'N/A'}</div>
                    <div><strong>Submission Date:</strong> {new Date(selectedUser.created_at).toLocaleString()}</div>
                  </div>
                </div>

                {/* Middle: Authenticated Document Previews */}
                <div className="documents-col">
                  <h3 className="sub-heading">Uploaded Verification Documents</h3>
                  <div className="documents-grid">
                    <div className="doc-preview-box">
                    <div className="doc-header">
                      <i className="fa-solid fa-camera icon-pdf"></i>
                      <span>Certificate of Registration (COR)</span>
                    </div>
                    {selectedUser.has_cor_image || selectedUser.cor_image_data ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                        {selectedUser.cor_image_data && (
                          <img
                            src={selectedUser.cor_image_data}
                            alt="Captured COR"
                            style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenFullDocument(selectedUser.id, 'cor')}
                          className="btn-doc-view"
                        >
                          <i className="fa-solid fa-eye" aria-hidden="true"></i>
                          <span>View</span>
                        </button>
                      </div>
                    ) : (
                      <span className="no-doc-text">No COR photo stored in database</span>
                    )}
                  </div>

                  <div className="doc-preview-box">
                    <div className="doc-header">
                      <i className="fa-solid fa-id-card icon-id"></i>
                      <span>WMSU Student ID (Front)</span>
                    </div>
                    {selectedUser.has_student_id_image || selectedUser.student_id_image_data ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                        {selectedUser.student_id_image_data && (
                          <img
                            src={selectedUser.student_id_image_data}
                            alt="Captured Student ID Front"
                            style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenFullDocument(selectedUser.id, 'id')}
                          className="btn-doc-view"
                        >
                          <i className="fa-solid fa-eye" aria-hidden="true"></i>
                          <span>View</span>
                        </button>
                      </div>
                    ) : (
                      <span className="no-doc-text">No Student ID (Front) photo stored in database</span>
                    )}
                  </div>

                  <div className="doc-preview-box">
                    <div className="doc-header">
                      <i className="fa-regular fa-id-card icon-id"></i>
                      <span>WMSU Student ID (Back)</span>
                    </div>
                    {selectedUser.has_student_id_back_image || selectedUser.student_id_back_image_data ? (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                        {selectedUser.student_id_back_image_data && (
                          <img
                            src={selectedUser.student_id_back_image_data}
                            alt="Captured Student ID Back"
                            style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => handleOpenFullDocument(selectedUser.id, 'id_back')}
                          className="btn-doc-view"
                        >
                          <i className="fa-solid fa-eye" aria-hidden="true"></i>
                          <span>View</span>
                        </button>
                      </div>
                    ) : (
                      <span className="no-doc-text">No Student ID (Back) photo stored in database</span>
                    )}
                  </div>
                  </div>
                </div>

                {/* Bottom: Decision Reason Field (hidden once student is already Verified) */}
                {String(selectedUser.verification_status || selectedUser.status || '').toLowerCase() === 'verified' ? (
                  <div
                    style={{
                      padding: '0.75rem 0.9rem',
                      borderRadius: '0.625rem',
                      backgroundColor: '#ecfdf5',
                      border: '1px solid #a7f3d0',
                      color: '#065f46',
                      fontSize: '0.82rem',
                      fontWeight: 600,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.5rem'
                    }}
                  >
                    <i className="fa-solid fa-circle-check" aria-hidden="true"></i>
                    <span>This student is already verified and cannot be rejected. You may suspend the account instead if needed.</span>
                  </div>
                ) : (
                <div className="form-group">
                  <label htmlFor="review-reason">Review Comments / Reason (Required for Rejection or Correction)</label>
                  <textarea 
                    id="review-reason"
                    rows="3"
                    value={reviewReason}
                    onChange={(e) => {
                      setReviewReason(e.target.value);
                      if (modalError) setModalError('');
                    }}
                    placeholder="Specify clear instructions if requesting corrections or state rejection details..."
                    className="um-textarea"
                  ></textarea>
                  {modalError && (
                    <div
                      role="alert"
                      style={{
                        marginTop: '0.5rem',
                        padding: '0.55rem 0.75rem',
                        borderRadius: '0.5rem',
                        backgroundColor: '#fff1f2',
                        border: '1px solid #fecdd3',
                        color: '#be123c',
                        fontSize: '0.8rem',
                        fontWeight: 600,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.45rem'
                      }}
                    >
                      <i className="fa-solid fa-circle-exclamation" aria-hidden="true"></i>
                      <span>{modalError}</span>
                    </div>
                  )}
                </div>
                )}
              </div>

              {/* Action Buttons */}
              <div className="modal-footer flex-between">
                <button
                  type="button"
                  className="btn-um-secondary"
                  disabled={submitting}
                  onClick={() => {
                    setActiveModal(null);
                    setReviewReason('');
                    setModalError('');
                  }}
                >
                  {String(selectedUser.verification_status || selectedUser.status || '').toLowerCase() === 'verified' ? 'Close' : 'Cancel'}
                </button>

                <div className="action-button-group">
                  {String(selectedUser.verification_status || selectedUser.status || '').toLowerCase() === 'verified' ? (
                    String(selectedUser.account_status || '').toLowerCase() !== 'suspended' && (
                      <button
                        type="button"
                        className="btn-um-rose"
                        onClick={() => {
                          setPendingAccountAction('suspend');
                          setActiveModal('account_status');
                        }}
                      >
                        <i className="fa-solid fa-ban" aria-hidden="true"></i>
                        <span>Suspend Account</span>
                      </button>
                    )
                  ) : (
                    <>
                      <button 
                        type="button" 
                        className="btn-um-amber" 
                        disabled={submitting}
                        onClick={() => handleVerificationDecision('correction')}
                      >
                        <i className="fa-solid fa-rotate-left" aria-hidden="true"></i>
                        <span>{submitting ? 'Processing...' : 'Request Corrections'}</span>
                      </button>
                      <button 
                        type="button" 
                        className="btn-um-rose" 
                        disabled={submitting}
                        onClick={() => handleVerificationDecision('reject')}
                      >
                        <i className="fa-solid fa-xmark" aria-hidden="true"></i>
                        <span>{submitting ? 'Processing...' : 'Reject'}</span>
                      </button>
                      <button 
                        type="button" 
                        className="btn-um-emerald" 
                        disabled={submitting}
                        onClick={() => handleVerificationDecision('approve')}
                      >
                        <i className="fa-solid fa-check" aria-hidden="true"></i>
                        <span>{submitting ? 'Processing...' : 'Approve'}</span>
                      </button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* 2. GRANT STAFF ACCESS MODAL */}
        {activeModal === 'grant_staff' && (
          <div className="um-modal-backdrop">
            <div className="um-modal-card">
              <div className="modal-header">
                <h2>Grant Staff Permissions</h2>
                <button type="button" className="close-btn" onClick={() => setActiveModal(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleGrantStaffAccess} className="modal-body">
                
                <div className="form-group">
                  <SearchableUserSelect
                    label="Select Eligible User"
                    required
                    disabled={submitting}
                    users={eligibleUsersList}
                    value={grantFormData.userId}
                    excludeUserIds={staffAssignments
                      .filter((sa) => grantFormData.pageId && String(sa.page_id) === String(grantFormData.pageId))
                      .map((sa) => sa.user_id)}
                    onChange={(userId) => setGrantFormData(prev => ({ ...prev, userId }))}
                    placeholder="Search user by name, WMSU email, or Student ID..."
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="select-page">Assign Organization / Department Page (Optional)</label>
                  <select 
                    id="select-page"
                    className="um-select" 
                    value={grantFormData.pageId}
                    onChange={(e) => setGrantFormData(prev => ({ ...prev, pageId: e.target.value }))}
                  >
                    <option value="">-- No Page Assigned (Staff will create their own page) --</option>
                    {availablePagesList.map(p => (
                      <option key={p.id} value={p.id}>
                        {p.name} ({p.category || 'Page'})
                      </option>
                    ))}
                  </select>
                </div>

                <div className="modal-footer">
                  <button type="button" className="btn-um-secondary" onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-um-primary" disabled={submitting}>
                    {submitting ? 'Granting...' : 'Confirm Staff Access'}
                  </button>
                </div>

              </form>
            </div>
          </div>
        )}

        {/* 3. REVOKE STAFF ACCESS CONFIRMATION MODAL */}
        <ConfirmationModal
          isOpen={activeModal === 'revoke_staff' && Boolean(selectedStaffItem)}
          title="Revoke Staff Access?"
          message={
            selectedStaffItem
              ? `Are you sure you want to revoke Staff management permissions for ${selectedStaffItem.first_name} ${selectedStaffItem.last_name} from "${selectedStaffItem.page_name}"? This immediately restricts their staff editing rights without deleting their user account.`
              : ''
          }
          variant="danger"
          confirmText="Confirm Revoke"
          cancelText="Cancel"
          loading={submitting}
          onCancel={() => setActiveModal(null)}
          onConfirm={handleRevokeStaffAccess}
        />

        {/* 3B. ACCOUNT STATUS CONFIRMATION MODAL */}
        <ConfirmationModal
          isOpen={activeModal === 'account_status' && Boolean(selectedUser)}
          title={pendingAccountAction === 'suspend' ? 'Suspend User Account?' : 'Activate User Account?'}
          message={
            selectedUser
              ? `Are you sure you want to ${pendingAccountAction} the account of ${selectedUser.first_name} ${selectedUser.last_name} (${selectedUser.email})?`
              : ''
          }
          variant={pendingAccountAction === 'suspend' ? 'danger' : 'success'}
          confirmText={pendingAccountAction === 'suspend' ? 'Confirm Suspend' : 'Confirm Activate'}
          cancelText="Cancel"
          requireReason={pendingAccountAction === 'suspend'}
          reasonLabel="Reason for Account Suspension *"
          reasonPlaceholder="Specify reason for suspending this user account..."
          loading={submitting}
          onCancel={() => {
            setActiveModal(null);
            setPendingAccountAction('');
          }}
          onConfirm={(reasonText) => handleExecuteAccountStatusChange(reasonText)}
        />

        {/* 4. USER DETAILS MODAL */}
        {activeModal === 'user_details' && selectedUser && (
          <div className="um-modal-backdrop">
            <div className="um-modal-card large-modal">
              <div className="modal-header">
                <h2>User Profile Details</h2>
                <button type="button" className="close-btn" onClick={() => setActiveModal(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <div className="modal-body">
                <div className="details-col">
                  <h3 className="sub-heading">Account Information</h3>
                  <div className="info-grid">
                    <div><strong>Full Name:</strong> {selectedUser.first_name} {selectedUser.last_name}</div>
                    <div><strong>WMSU Email:</strong> {selectedUser.email}</div>
                    <div><strong>System Role:</strong> <span className="font-semibold uppercase">{selectedUser.role}</span></div>
                    <div><strong>Account Status:</strong> {selectedUser.account_status || (selectedUser.is_suspended ? 'Suspended' : 'Active')}</div>
                    {selectedUser.role === 'student' && (
                      <>
                        <div><strong>Student ID:</strong> {selectedUser.student_id || 'N/A'}</div>
                        <div><strong>Verification Status:</strong> {selectedUser.verification_status || (selectedUser.is_verified ? 'Verified' : 'Pending')}</div>
                        <div><strong>College:</strong> {selectedUser.college || 'N/A'}</div>
                        <div><strong>Program:</strong> {selectedUser.program || selectedUser.course || 'N/A'}</div>
                      </>
                    )}
                    {selectedUser.page_name && (
                      <div><strong>Assigned Page:</strong> {selectedUser.page_name}</div>
                    )}
                    <div>
                      <strong>{selectedUser.granted_at ? 'Granted On:' : 'Registered On:'}</strong>{' '}
                      {selectedUser.created_at && !Number.isNaN(new Date(selectedUser.created_at).getTime())
                        ? new Date(selectedUser.created_at).toLocaleString()
                        : '—'}
                    </div>
                  </div>
                </div>

                {(selectedUser.role === 'student' ||
                  selectedUser.has_cor_image ||
                  selectedUser.cor_image_data ||
                  selectedUser.has_student_id_image ||
                  selectedUser.student_id_image_data) && (
                  <div className="documents-col">
                    <h3 className="sub-heading">Uploaded Verification Documents</h3>
                    <div className="documents-grid">
                      <div className="doc-preview-box">
                        <div className="doc-header">
                          <i className="fa-solid fa-camera icon-pdf"></i>
                          <span>Certificate of Registration (COR)</span>
                        </div>
                        {selectedUser.has_cor_image || selectedUser.cor_image_data ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                            {selectedUser.cor_image_data && (
                              <img
                                src={selectedUser.cor_image_data}
                                alt="Captured COR"
                                style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenFullDocument(selectedUser.id, 'cor')}
                              className="btn-doc-view"
                            >
                              <i className="fa-solid fa-eye" aria-hidden="true"></i>
                              <span>View</span>
                            </button>
                          </div>
                        ) : (
                          <span className="no-doc-text">No COR photo stored in database</span>
                        )}
                      </div>

                      <div className="doc-preview-box">
                        <div className="doc-header">
                          <i className="fa-solid fa-id-card icon-id"></i>
                          <span>WMSU Student ID (Front)</span>
                        </div>
                        {selectedUser.has_student_id_image || selectedUser.student_id_image_data ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                            {selectedUser.student_id_image_data && (
                              <img
                                src={selectedUser.student_id_image_data}
                                alt="Captured Student ID Front"
                                style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenFullDocument(selectedUser.id, 'id')}
                              className="btn-doc-view"
                            >
                              <i className="fa-solid fa-eye" aria-hidden="true"></i>
                              <span>View</span>
                            </button>
                          </div>
                        ) : (
                          <span className="no-doc-text">No Student ID (Front) photo stored in database</span>
                        )}
                      </div>

                      <div className="doc-preview-box">
                        <div className="doc-header">
                          <i className="fa-regular fa-id-card icon-id"></i>
                          <span>WMSU Student ID (Back)</span>
                        </div>
                        {selectedUser.has_student_id_back_image || selectedUser.student_id_back_image_data ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginTop: '0.5rem' }}>
                            {selectedUser.student_id_back_image_data && (
                              <img
                                src={selectedUser.student_id_back_image_data}
                                alt="Captured Student ID Back"
                                style={{ width: '100%', maxHeight: '180px', objectFit: 'contain', borderRadius: '8px', border: '1px solid #e2e8f0', background: '#0f172a' }}
                              />
                            )}
                            <button
                              type="button"
                              onClick={() => handleOpenFullDocument(selectedUser.id, 'id_back')}
                              className="btn-doc-view"
                            >
                              <i className="fa-solid fa-eye" aria-hidden="true"></i>
                              <span>View</span>
                            </button>
                          </div>
                        ) : (
                          <span className="no-doc-text">No Student ID (Back) photo stored in database</span>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div className="modal-footer">
                <button type="button" className="btn-um-secondary" onClick={() => setActiveModal(null)}>
                  Close
                </button>
              </div>
            </div>
          </div>
        )}

        {/* 5. ADD / CREATE USER MODAL */}
        {activeModal === 'create_user' && (
          <div className="um-modal-backdrop" onClick={() => !submitting && setActiveModal(null)}>
            <div className="um-modal-card" style={{ maxWidth: '580px' }} onClick={(e) => e.stopPropagation()}>
              <div className="modal-header">
                <h2>Add New User</h2>
                <button type="button" className="close-btn" onClick={() => !submitting && setActiveModal(null)}>
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              <form onSubmit={handleCreateUser} className="modal-body">
                {createError && (
                  <div style={{ padding: '0.65rem 0.85rem', borderRadius: '0.5rem', backgroundColor: '#fef2f2', border: '1px solid #fecaca', color: '#b91c1c', fontSize: '0.8125rem', fontWeight: 600, marginBottom: '0.75rem' }}>
                    {createError}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) 76px minmax(0, 1fr)', gap: '0.75rem' }}>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-first-name">First Name *</label>
                    <input
                      id="cu-first-name"
                      type="text"
                      required
                      value={createFormData.firstName}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, firstName: e.target.value }))}
                      placeholder="Juan"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-middle">M.I.</label>
                    <input
                      id="cu-middle"
                      type="text"
                      maxLength={5}
                      value={createFormData.middleInitial}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, middleInitial: e.target.value }))}
                      placeholder="A."
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-last-name">Last Name *</label>
                    <input
                      id="cu-last-name"
                      type="text"
                      required
                      value={createFormData.lastName}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, lastName: e.target.value }))}
                      placeholder="Dela Cruz"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.75rem' }}>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-email">Email Address *</label>
                    <input
                      id="cu-email"
                      type="email"
                      required
                      value={createFormData.email}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, email: e.target.value }))}
                      placeholder="user@wmsu.edu.ph"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                    />
                  </div>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-password">Password * (min 8 chars)</label>
                    <input
                      id="cu-password"
                      type="password"
                      required
                      minLength={8}
                      value={createFormData.password}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, password: e.target.value }))}
                      placeholder="Enter password"
                      style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                    />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.75rem' }}>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-role">Role *</label>
                    <select
                      id="cu-role"
                      className="um-select"
                      style={{ width: '100%', boxSizing: 'border-box' }}
                      value={createFormData.role}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, role: e.target.value }))}
                    >
                      <option value="Student">Student</option>
                      <option value="Staff">Staff</option>
                      <option value="Admin">Admin</option>
                    </select>
                  </div>
                  <div className="form-group" style={{ minWidth: 0 }}>
                    <label htmlFor="cu-status">Account Status</label>
                    <select
                      id="cu-status"
                      className="um-select"
                      style={{ width: '100%', boxSizing: 'border-box' }}
                      value={createFormData.accountStatus}
                      onChange={(e) => setCreateFormData(prev => ({ ...prev, accountStatus: e.target.value }))}
                    >
                      <option value="Active">Active</option>
                      <option value="Pending">Pending</option>
                      <option value="Suspended">Suspended</option>
                    </select>
                  </div>
                </div>

                {createFormData.role === 'Student' && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.75rem' }}>
                      <div className="form-group" style={{ minWidth: 0 }}>
                        <label htmlFor="cu-student-id">Student ID *</label>
                        <input
                          id="cu-student-id"
                          type="text"
                          required
                          value={createFormData.studentNumber}
                          onChange={(e) => setCreateFormData(prev => ({ ...prev, studentNumber: e.target.value }))}
                          placeholder="2026-00001"
                          style={{ width: '100%', padding: '0.55rem 0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', fontSize: '0.875rem', boxSizing: 'border-box' }}
                        />
                      </div>
                      <div className="form-group" style={{ minWidth: 0 }}>
                        <label htmlFor="cu-year">Year Level *</label>
                        <select
                          id="cu-year"
                          className="um-select"
                          style={{ width: '100%', boxSizing: 'border-box' }}
                          value={createFormData.yearLevel}
                          onChange={(e) => setCreateFormData(prev => ({ ...prev, yearLevel: e.target.value }))}
                        >
                          <option value="1st Year">1st Year</option>
                          <option value="2nd Year">2nd Year</option>
                          <option value="3rd Year">3rd Year</option>
                          <option value="4th Year">4th Year</option>
                          <option value="5th Year">5th Year</option>
                        </select>
                      </div>
                    </div>

                    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '0.75rem' }}>
                      <div className="form-group" style={{ minWidth: 0 }}>
                        <label htmlFor="cu-college">College / Department *</label>
                        <select
                          id="cu-college"
                          className="um-select"
                          style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}
                          required
                          value={createFormData.departmentId}
                          onChange={(e) => setCreateFormData(prev => ({ ...prev, departmentId: e.target.value, programId: '' }))}
                        >
                          <option value="">-- Select College --</option>
                          {collegesList.map((c) => (
                            <option key={c.id} value={c.id}>
                              {c.name} {c.code ? `(${c.code})` : ''}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="form-group" style={{ minWidth: 0 }}>
                        <label htmlFor="cu-program">Program (Optional)</label>
                        <select
                          id="cu-program"
                          className="um-select"
                          style={{ width: '100%', maxWidth: '100%', boxSizing: 'border-box' }}
                          value={createFormData.programId}
                          onChange={(e) => setCreateFormData(prev => ({ ...prev, programId: e.target.value }))}
                          disabled={!createFormData.departmentId}
                        >
                          <option value="">-- Select Program --</option>
                          {programsList
                            .filter((p) => String(p.department_id) === String(createFormData.departmentId))
                            .map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.name}
                              </option>
                            ))}
                        </select>
                      </div>
                    </div>
                  </>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', paddingTop: '1rem', marginTop: '0.5rem', borderTop: '1px solid #e2e8f0' }}>
                  <button type="button" className="btn-um-secondary" disabled={submitting} onClick={() => setActiveModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="btn-um-primary" disabled={submitting}>
                    {submitting ? 'Creating...' : 'Create User'}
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

export default UserManagement;