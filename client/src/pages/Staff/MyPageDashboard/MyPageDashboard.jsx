import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useLocation, useNavigate } from 'react-router-dom';
import MyPageDashboardLayout from '../../../assets/components/MyPageDashboardLayout';
import HiddenPostCard from '../../../assets/components/HiddenPostCard';
import EventGeofenceField from '../../../assets/components/EventGeofenceField';
import { normalizeEventGeofenceValue } from '../../../utils/attendanceUtils';
import {
  PostPageAvatar,
  EventPostMeta,
  EventPostActionBar,
  EventDetailsModal,
  EventViewRegistrationsButton,
  PostAudienceBadge,
  PostOwnerActionMenu,
  PinReplaceConfirmModal,
  EventRequirementsPicker,
  normalizeEventRequirements,
  toggleEventRegistrationRequest,
  applyEventRegistrationUpdate,
  PortalToast,
  ExpandablePostText,
  PortalFeedPostCard,
  isPostPinEligible,
  pinPagePostRequest,
  unpinPagePostRequest,
} from '../../../assets/components/PortalShellElements';
import EventRegistrationModal from '../../../assets/components/EventRegistrationModal';
import EventRegistrationsManagerModal from '../../../assets/components/EventRegistrationsManagerModal';
import { formatPostTimestamp } from '../../../utils/dateUtils';
import {
  shuffleFeedItems,
  hidePostOnServer,
  unhidePostOnServer,
  hideAllFromPageOnServer,
} from '../../../utils/feedUtils';
import '../../styles/StaffDashboard.css';
import '../../styles/Profile.css';
import '../../styles/Settings.css';
import '../../styles/MyPageDashboard.css';

export default function MyPageDashboard({ onSwitchToStaffDashboard }) {
  const [activeTab, setActiveTab] = useState('overview');
  const [feed, setFeed] = useState([]);
  const [categories, setCategories] = useState([]);
  const routeLocation = useLocation();
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (routeLocation.state?.openCreatePost && !loading) {
      openComposerModal();
      navigate(routeLocation.pathname, { replace: true, state: {} });
    }
  }, [routeLocation.state, routeLocation.pathname, loading, navigate]);
  const [registeringEventId, setRegisteringEventId] = useState(null);
  const [registeringModalEvent, setRegisteringModalEvent] = useState(null);
  const [viewingRegistrationsEvent, setViewingRegistrationsEvent] = useState(null);
  const [selectedEventModal, setSelectedEventModal] = useState(null);

  const handleEventRegister = async (eventItem) => {
    const eventId = eventItem.id || eventItem.post_id;
    const statusLower = String(eventItem.registration_status || '').toLowerCase();
    if (statusLower === 'attended') {
      showToast('Attendance has already been recorded for this event.', 'info');
      return;
    }
    const isAlreadySubmitted = Boolean(eventItem.is_registered) || statusLower === 'registered' || statusLower === 'pending';

    if (!isAlreadySubmitted) {
      if (!localStorage.getItem('token')) {
        window.location.href = '/auth';
        return;
      }
      setRegisteringModalEvent(eventItem);
      return;
    }

    setRegisteringEventId(eventId);
    try {
      const result = await toggleEventRegistrationRequest(eventId, true);
      if (result.unauthenticated) {
        window.location.href = '/auth';
        return;
      }
      if (result.ok) {
        setFeed((prev) => applyEventRegistrationUpdate(prev, eventId, null));
      } else {
        showToast('Registration Error', result.message || 'Failed to update event registration.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while updating event registration.', 'error');
    } finally {
      setRegisteringEventId(null);
    }
  };

  // Toast Notification State
  const [toast, setToast] = useState(null);
  const toastTimerRef = useRef(null);
  const showToast = (title, message, type = 'success') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    setToast({ title, message, type });
    toastTimerRef.current = setTimeout(() => setToast(null), 4500);
  };

  const openComposerModal = (type = null, triggerPhoto = false) => {
    const normStatus = String(pageApprovalStatus || '').trim().toLowerCase();
    if (pageApprovalStatus && normStatus !== 'approved' && normStatus !== 'active') {
      showToast(
        'Page Approval Required',
        normStatus === 'pending'
          ? 'Your page is still pending Admin approval. You can create posts once your page is approved.'
          : `Posting is unavailable while your page status is ${pageApprovalStatus}.`,
        'error'
      );
      return;
    }
    setEditingPost(null);
    if (type) setPostType(type);
    setIsModalOpen(true);
    if (triggerPhoto) {
      setTimeout(() => fileInputRef.current?.click(), 100);
    }
  };

  // Modal & Form State
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [postType, setPostType] = useState('announcement');
  const [audience, setAudience] = useState('All Campus');
  const [categoryId, setCategoryId] = useState('');
  const [quickTitle, setQuickTitle] = useState('');
  const [quickBody, setQuickBody] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [location, setLocation] = useState('');
  const [geofence, setGeofence] = useState(() => normalizeEventGeofenceValue(null));
  const [capacity, setCapacity] = useState('');
  const [requiresRegistration, setRequiresRegistration] = useState(true);
  const [registrationMode, setRegistrationMode] = useState('first_come');
  const [registrationRequirements, setRegistrationRequirements] = useState([]);
  const [imagePreviews, setImagePreviews] = useState([]);
  const [removeExistingImage, setRemoveExistingImage] = useState(false);
  const [isUniversityWide, setIsUniversityWide] = useState(false);
  const [spotlightExpiresAt, setSpotlightExpiresAt] = useState('');
  const [modalPickerView, setModalPickerView] = useState(null); // null | 'postType' | 'category' | 'audience'
  const fileInputRef = useRef(null);

  const [editingPost, setEditingPost] = useState(null);
  const [activeMenuKey, setActiveMenuKey] = useState(null);
  const [deletingPost, setDeletingPost] = useState(null);
  const [currentPinnedPost, setCurrentPinnedPost] = useState(null);
  const [pinLoadingId, setPinLoadingId] = useState(null);
  const [pendingPinTarget, setPendingPinTarget] = useState(null);

  const [pageName, setPageName] = useState('Student Affairs Office');
  const [pageCode, setPageCode] = useState('SAO');
  const [pageAvatarUrl, setPageAvatarUrl] = useState('');
  const [myPageId, setMyPageId] = useState(null);
  const [pageApprovalStatus, setPageApprovalStatus] = useState(null);
  const [pageDepartmentId, setPageDepartmentId] = useState(null);
  const [pageCollegeName, setPageCollegeName] = useState('');
  const [pageCollegeCode, setPageCollegeCode] = useState('');
  const [userName, setUserName] = useState('Staff User');
  const [togglingPageId, setTogglingPageId] = useState(null);
  const [hiddenPosts, setHiddenPosts] = useState({});
  const [hiddenPageKeys, setHiddenPageKeys] = useState([]);

  const fetchPageAndFeedData = async () => {
    try {
      const token = localStorage.getItem('token');
      const headers = { 
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      };

      // Fetch Feed Data
      const response = await fetch('/users/dashboard-data', {
        method: 'POST',
        headers
      });

      if (response.ok) {
        const data = await response.json();
        const announcements = (data.announcements || []).map(a => ({ ...a, _type: 'Announcement' }));
        const events = (data.events || []).map(e => ({ ...e, _type: 'Event' }));
        setFeed(shuffleFeedItems([...announcements, ...events]));
      }

      // Fetch Categories
      const catRes = await fetch('/api/categories', { headers });
      if (catRes.ok) {
        const catData = await catRes.json();
        if (catData.categories) setCategories(catData.categories);
      }

      // Fetch Page Status
      const statusRes = await fetch('/api/my-page-status', { headers });
      if (statusRes.ok) {
        const statusData = await statusRes.json();
        if (statusData.exists) {
          if (statusData.pageName) setPageName(statusData.pageName);
          if (statusData.pageCode) setPageCode(statusData.pageCode);
          const resolvedAvatar = statusData.profileImage || statusData.profile_image || statusData.logo || statusData.image_url;
          if (resolvedAvatar) {
            setPageAvatarUrl(resolvedAvatar);
          }
          const resolvedMyPageId = statusData.pageId || statusData.id;
          if (resolvedMyPageId) {
            setMyPageId(resolvedMyPageId);
            const pinRes = await fetch(`/api/pages/${resolvedMyPageId}/pinned-post`, { headers });
            if (pinRes.ok) {
              const pinData = await pinRes.json().catch(() => ({}));
              setCurrentPinnedPost(pinData.pinnedPost || null);
            }
          }
          setPageApprovalStatus(statusData.status || 'Pending');
          setPageDepartmentId(statusData.departmentId || statusData.department_id || null);
          setPageCollegeName(statusData.collegeName || '');
          setPageCollegeCode(statusData.collegeCode || '');
        }
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const storedUser = localStorage.getItem('user');
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        if (parsed.first_name || parsed.firstName) {
          setUserName(parsed.first_name || parsed.firstName);
        }
      } catch (e) {
        console.error('Failed to parse user', e);
      }
    }

    fetchPageAndFeedData();

    const handleClickOutside = () => {
      setActiveMenuKey(null);
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleToggleFollow = async (pageId, currentFollowState) => {
    const token = localStorage.getItem('token');
    if (!pageId || !token) return;
    setTogglingPageId(pageId);
    const method = currentFollowState ? 'DELETE' : 'POST';
    try {
      const response = await fetch(`/api/pages/${pageId}/follow`, {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (response.ok) {
        setFeed(prev =>
          prev.map(item =>
            item.page_id === pageId ? { ...item, is_followed: !currentFollowState } : item
          )
        );
        fetchPageAndFeedData();
      }
    } catch (err) {
      console.error('Failed to update follow status:', err);
    } finally {
      setTogglingPageId(null);
    }
  };

  const handleHidePost = (postKey, postId) => {
    const token = localStorage.getItem('token');
    setHiddenPosts(prev => ({
      ...prev,
      [postKey]: { reason: null, dismissed: false, postId }
    }));
    hidePostOnServer(postId, token);
  };

  const handleUndoHidePost = (postKey, postId) => {
    const token = localStorage.getItem('token');
    setHiddenPosts(prev => {
      const next = { ...prev };
      delete next[postKey];
      return next;
    });
    unhidePostOnServer(postId, token);
  };

  const handleSelectHideReason = (postKey, postId, reason) => {
    const token = localStorage.getItem('token');
    setHiddenPosts(prev => ({
      ...prev,
      [postKey]: { ...(prev[postKey] || {}), reason, dismissed: false }
    }));
    hidePostOnServer(postId, token, reason);
  };

  const handleHideAllFromPage = (pageKey, pageId) => {
    const token = localStorage.getItem('token');
    if (!pageKey) return;
    setHiddenPageKeys(prev => (prev.includes(pageKey) ? prev : [...prev, pageKey]));
    if (pageId) hideAllFromPageOnServer(pageId, token);
  };

  const feedScope = new URLSearchParams(location.search).get('scope') === 'following' ? 'following' : 'all';

  const visibleFeed = feed.filter((item, idx) => {
    const key = `${item._type}-${item.id || idx}`;
    const pageKey = item.page_id || item.department_name || item.page_name;
    if (pageKey && hiddenPageKeys.includes(pageKey)) return false;
    if (hiddenPosts[key]?.dismissed) return false;
    if (feedScope === 'following' && !item.is_followed) return false;
    return true;
  });

  const executePinPost = async (item) => {
    if (!myPageId || !item) return;
    const isEv = item._type === 'Event' || item.post_type === 'event';
    const targetId = item.event_id || item.announcement_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    try {
      const res = await pinPagePostRequest(myPageId, targetId, isEv ? 'event' : 'announcement');
      if (res.ok) {
        setCurrentPinnedPost({ ...item, id: targetId, post_id: targetId, is_pinned: true });
        setFeed((prev) =>
          prev.map((p) => {
            if (Number(p.page_id) !== Number(myPageId)) return p;
            const pId = p.event_id || p.announcement_id || p.id || p.post_id;
            return { ...p, is_pinned: Number(pId) === Number(targetId) };
          })
        );
        showToast(
          res.replacedPrevious ? 'Pinned Post Replaced' : 'Post Pinned',
          res.message || 'Post pinned to your MyPage profile.',
          'success'
        );
      } else {
        showToast('Pin Failed', res.message || 'Unable to pin this post.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while pinning post.', 'error');
    } finally {
      setPinLoadingId(null);
      setPendingPinTarget(null);
      setActiveMenuKey(null);
    }
  };

  const handleRequestPinPost = (item) => {
    setActiveMenuKey(null);
    const targetId = item.event_id || item.announcement_id || item.id || item.post_id;
    const currentId = currentPinnedPost ? (currentPinnedPost.id || currentPinnedPost.post_id) : null;
    if (currentPinnedPost && Number(currentId) !== Number(targetId)) {
      setPendingPinTarget(item);
      return;
    }
    executePinPost(item);
  };

  const handleUnpinPost = async (item) => {
    if (!myPageId || !item) return;
    const targetId = item.event_id || item.announcement_id || item.id || item.post_id;
    setPinLoadingId(targetId);
    setActiveMenuKey(null);
    try {
      const res = await unpinPagePostRequest(myPageId, targetId);
      if (res.ok) {
        setCurrentPinnedPost(null);
        setFeed((prev) =>
          prev.map((p) =>
            Number(p.page_id) === Number(myPageId) ? { ...p, is_pinned: false } : p
          )
        );
        showToast('Post Unpinned', res.message || 'Post unpinned from your MyPage profile.', 'success');
      } else {
        showToast('Unpin Failed', res.message || 'Unable to unpin this post.', 'error');
      }
    } catch {
      showToast('Network Error', 'Network error while unpinning post.', 'error');
    } finally {
      setPinLoadingId(null);
    }
  };

  const handleDeletePost = async () => {
    const token = localStorage.getItem('token');
    if (!deletingPost || !token) return;
    const isEvent = deletingPost._type === 'Event' || deletingPost.post_type === 'event';
    const deleteId = deletingPost.event_id || deletingPost.announcement_id || deletingPost.id || deletingPost.post_id;
    const deleteEndpoint = isEvent
      ? `/api/events/${deleteId}`
      : `/api/announcements/${deleteId}`;
    try {
      const res = await fetch(deleteEndpoint, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (res.ok) {
        setFeed(prev =>
          prev.filter(p => {
            const pId = p.event_id || p.announcement_id || p.id || p.post_id;
            return !(pId === deleteId && p._type === deletingPost._type);
          })
        );
      } else {
        const errData = await res.json().catch(() => ({}));
        showToast('Delete Failed', errData.message || 'Failed to delete post.', 'error');
      }
    } catch (err) {
      console.error('Error deleting post:', err);
      showToast('Network Error', 'Network error while deleting post.', 'error');
    } finally {
      setDeletingPost(null);
    }
  };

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

  const MAX_COMPOSER_IMAGES = 10;

  const handleImageSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const remainingSlots = MAX_COMPOSER_IMAGES - imagePreviews.length;
    if (remainingSlots <= 0) {
      showToast('Photo Limit Reached', `You can attach up to ${MAX_COMPOSER_IMAGES} photos per post.`, 'warning');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const filesToProcess = files.slice(0, remainingSlots);
    if (files.length > remainingSlots) {
      showToast('Photo Limit', `Only the first ${remainingSlots} photo(s) were added (max ${MAX_COMPOSER_IMAGES} per post).`, 'info');
    }

    const newUrls = [];
    for (const file of filesToProcess) {
      if (file.size > 10 * 1024 * 1024) {
        showToast('File Too Large', `"${file.name}" exceeds the 10MB limit and was skipped.`, 'warning');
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
      setRemoveExistingImage(false);
    } else {
      showToast('Image Error', 'Could not load the selected image(s).', 'error');
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleRemoveImageAt = (indexToRemove) => {
    setImagePreviews((prev) => {
      const next = prev.filter((_, idx) => idx !== indexToRemove);
      if (next.length === 0) {
        setRemoveExistingImage(true);
      }
      return next;
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClearAllImages = () => {
    setImagePreviews([]);
    setRemoveExistingImage(true);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const getLocalDateTimeValue = (hoursAhead = 0) => {
    const d = new Date(Date.now() + hoursAhead * 60 * 60 * 1000);
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  };

  const handleToggleUniversityWide = (checked) => {
    setIsUniversityWide(checked);
    if (checked && !spotlightExpiresAt) {
      setSpotlightExpiresAt(getLocalDateTimeValue(24 * 7));
    }
  };

  const resetForm = () => {
    setQuickTitle('');
    setQuickBody('');
    setEventDate('');
    setLocation('');
    setGeofence(normalizeEventGeofenceValue(null));
    setCapacity('');
    setRequiresRegistration(true);
    setRegistrationMode('first_come');
    setRegistrationRequirements([]);
    setCategoryId('');
    setImagePreviews([]);
    setRemoveExistingImage(false);
    setIsUniversityWide(false);
    setSpotlightExpiresAt('');
    setEditingPost(null);
    setModalPickerView(null);
    setIsModalOpen(false);
  };

  const handleOpenEditModal = (item) => {
    const isEv = item._type === 'Event' || item.post_type === 'event';
    setEditingPost(item);
    setPostType(isEv ? 'event' : 'announcement');
    setQuickTitle(item.title || item.event_title || '');
    setQuickBody(item.content || item.description || item.event_description || '');
    setAudience(item.audience || 'All Campus');
    setCategoryId(item.category_id ? String(item.category_id) : '');
    setEventDate(item.event_date ? String(item.event_date).split('T')[0] : '');
    setLocation(item.location || item.venue || '');
    setGeofence(normalizeEventGeofenceValue(item));
    setCapacity(item.capacity || item.max_capacity ? String(item.capacity || item.max_capacity) : '');
    setRequiresRegistration(item.requires_registration !== false);
    setRegistrationMode(item.registration_mode || 'first_come');
    setRegistrationRequirements(normalizeEventRequirements(item.registration_requirements));
    const existingImages = Array.isArray(item.images) && item.images.length > 0
      ? item.images.filter(Boolean)
      : Array.isArray(item.image_urls) && item.image_urls.length > 0
        ? item.image_urls.filter(Boolean)
        : (item.image_url || item.image)
          ? [item.image_url || item.image]
          : [];
    setImagePreviews(existingImages);
    setRemoveExistingImage(false);
    setIsUniversityWide(Boolean(item.is_university_wide));
    let formattedExpiresAt = '';
    if (item.expires_at) {
      const expDate = new Date(item.expires_at);
      if (!Number.isNaN(expDate.getTime())) {
        const pad = (n) => String(n).padStart(2, '0');
        formattedExpiresAt = `${expDate.getFullYear()}-${pad(expDate.getMonth() + 1)}-${pad(expDate.getDate())}T${pad(expDate.getHours())}:${pad(expDate.getMinutes())}`;
      }
    }
    setSpotlightExpiresAt(formattedExpiresAt);
    setModalPickerView(null);
    setIsModalOpen(true);
  };

  const handlePublishPost = async (e) => {
    e.preventDefault();
    if (!quickTitle.trim() || !quickBody.trim()) return;

    if (isUniversityWide) {
      const expMs = spotlightExpiresAt ? new Date(spotlightExpiresAt).getTime() : NaN;
      if (!spotlightExpiresAt || Number.isNaN(expMs) || expMs <= Date.now()) {
        showToast('Invalid Schedule', 'Please choose a valid future "Active Until" date and time for Spotlight.', 'warning');
        return;
      }
    }

    const isSubmittingEvent = editingPost ? editingPost._type === 'Event' : postType === 'event';
    if (isSubmittingEvent && String(capacity ?? '').trim() !== '') {
      const parsedCap = Number(capacity);
      if (!Number.isInteger(parsedCap) || parsedCap < 1) {
        showToast('Invalid Capacity', 'Event capacity must be a positive whole number (at least 1).', 'warning');
        return;
      }
    }

    if (
      isSubmittingEvent &&
      (geofence.geofence_mode === 'current_location' || geofence.geofence_mode === 'custom_pin') &&
      (geofence.geofence_lat === null || geofence.geofence_lng === null)
    ) {
      showToast(
        'Set Attendance Location',
        'Please capture your current GPS location or drop a pin on the map before saving.',
        'warning'
      );
      return;
    }

    const spotlightPayload = {
      is_university_wide: isUniversityWide,
      expires_at: isUniversityWide && spotlightExpiresAt ? new Date(spotlightExpiresAt).toISOString() : null,
      require_approval: isUniversityWide
    };

    try {
      const token = localStorage.getItem('token');
      const headers = { 
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      };

      if (editingPost) {
        const isEvent = editingPost._type === 'Event';
        const endpoint = isEvent 
          ? `/api/events/${editingPost.event_id || editingPost.id}` 
          : `/api/announcements/${editingPost.announcement_id || editingPost.id}`;

        const bodyData = isEvent ? {
          event_title: quickTitle,
          event_description: quickBody,
          event_date: eventDate || new Date().toISOString().split('T')[0],
          location: location || 'TBD',
          geofence_mode: geofence.geofence_mode,
          geofence_lat: geofence.geofence_lat,
          geofence_lng: geofence.geofence_lng,
          geofence_radius_meters: geofence.geofence_radius_meters,
          geofence_label: geofence.geofence_label || (location?.trim() || null),
          capacity: capacity ? parseInt(capacity) : null,
          category_id: categoryId ? parseInt(categoryId) : null,
          audience,
          images: imagePreviews,
          image_data: imagePreviews[0] || null,
          remove_image: removeExistingImage || imagePreviews.length === 0,
          requires_registration: requiresRegistration,
          registration_mode: registrationMode,
          registration_requirements: requiresRegistration ? registrationRequirements : [],
          ...spotlightPayload
        } : {
          title: quickTitle,
          content: quickBody,
          description: quickBody,
          category_id: categoryId ? parseInt(categoryId) : null,
          audience,
          images: imagePreviews,
          image_data: imagePreviews[0] || null,
          remove_image: removeExistingImage || imagePreviews.length === 0,
          ...spotlightPayload
        };

        const response = await fetch(endpoint, {
          method: 'PUT',
          headers,
          body: JSON.stringify(bodyData)
        });
        const data = await response.json().catch(() => ({}));
        if (!response.ok) {
          showToast('Update Failed', data.message || 'Failed to save changes.', 'error');
          return;
        }
        fetchPageAndFeedData();
        window.dispatchEvent(new Event('spotlight:refresh'));
        const updatedMod = data.announcement?.moderation_status || data.event?.moderation_status;
        if (String(updatedMod || '').toLowerCase() === 'pending') {
          showToast('Submitted for Approval', 'Changes saved and submitted for Admin approval before appearing publicly.', 'info');
        } else {
          showToast('Changes Saved', 'Your post has been updated.', 'success');
        }
      } else {
        if (postType === 'announcement') {
          const response = await fetch('/api/announcements', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              title: quickTitle,
              content: quickBody,
              description: quickBody,
              category_id: categoryId ? parseInt(categoryId) : null,
              audience,
              images: imagePreviews,
              image_data: imagePreviews[0] || null,
              ...spotlightPayload
            })
          });
          const data = await response.json();
          if (!response.ok) {
            showToast('Publish Failed', data.message || 'Failed to publish announcement.', 'error');
            return;
          }
          fetchPageAndFeedData();
          window.dispatchEvent(new Event('spotlight:refresh'));
          if (String(data.announcement?.moderation_status || '').toLowerCase() === 'pending') {
            showToast('Submitted for Approval', 'Your public post has been submitted for Admin approval.', 'info');
          } else {
            showToast('Announcement Published', 'Your announcement is now live.', 'success');
          }
        } else {
          const response = await fetch('/api/events', {
            method: 'POST',
            headers,
            body: JSON.stringify({
              event_title: quickTitle,
              event_description: quickBody,
              event_date: eventDate || new Date().toISOString().split('T')[0],
              location: location || 'TBD',
              geofence_mode: geofence.geofence_mode,
              geofence_lat: geofence.geofence_lat,
              geofence_lng: geofence.geofence_lng,
              geofence_radius_meters: geofence.geofence_radius_meters,
              geofence_label: geofence.geofence_label || (location?.trim() || null),
              capacity: capacity ? parseInt(capacity) : null,
              category_id: categoryId ? parseInt(categoryId) : null,
              audience,
              images: imagePreviews,
              image_data: imagePreviews[0] || null,
              requires_registration: requiresRegistration,
              registration_mode: registrationMode,
              registration_requirements: requiresRegistration ? registrationRequirements : [],
              ...spotlightPayload
            })
          });
          const data = await response.json();
          if (!response.ok) {
            showToast('Publish Failed', data.message || 'Failed to publish event.', 'error');
            return;
          }
          fetchPageAndFeedData();
          window.dispatchEvent(new Event('spotlight:refresh'));
          if (String(data.event?.moderation_status || '').toLowerCase() === 'pending') {
            showToast('Submitted for Approval', 'Your public event has been submitted for Admin approval.', 'info');
          } else {
            showToast('Event Published', 'Your event is now live.', 'success');
          }
        }
      }

      resetForm();
    } catch (err) {
      console.error('Failed to publish post:', err);
      showToast('Network Error', 'Network error while publishing post.', 'error');
    }
  };

  return (
    <MyPageDashboardLayout 
      activeTab={activeTab} 
      pageName={pageName}
      pageCode={pageCode}
      onTabChange={(tab) => {
        if (tab === 'profile') window.location.href = '/staff/mypage/profile';
        else if (tab === 'settings') window.location.href = '/staff/mypage/settings';
        else if (tab === 'registrations') window.location.href = '/staff/mypage/registrations';
        else setActiveTab(tab);
      }} 
      onSwitchToStaffDashboard={onSwitchToStaffDashboard}
      onCreatePost={() => openComposerModal()}
    >
      <PortalToast toast={toast} onClose={() => setToast(null)} />
      {/* Scrollbar-Hiding Global CSS Injection */}
      <style>{`
        .no-scrollbar::-webkit-scrollbar {
          display: none !important;
          width: 0 !important;
          height: 0 !important;
        }
        .no-scrollbar {
          -ms-overflow-style: none !important;
          scrollbar-width: none !important;
        }
      `}</style>

      <main 
        className="lg-col-6 no-scrollbar" 
        style={{ 
          flex: 1,
          minHeight: 0,
          height: '100%',
          overflowY: 'auto', 
          display: 'flex', 
          flexDirection: 'column', 
          gap: '1.25rem', 
          paddingBottom: '2.5rem'
        }}
      >
        
        {/* Modal Form */}
        {isModalOpen && createPortal(
          <div 
            style={{
              position: 'fixed',
              inset: 0,
              backgroundColor: 'rgba(15, 23, 42, 0.65)',
              backdropFilter: 'blur(6px)',
              WebkitBackdropFilter: 'blur(6px)',
              zIndex: 1000,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem'
            }}
            onClick={resetForm}
          >
            <div 
              className="no-scrollbar campus-staff-post-composer"
              style={{
                backgroundColor: '#ffffff',
                width: '100%',
                maxWidth: postType === 'event' ? '640px' : '540px',
                borderRadius: '1rem',
                maxHeight: '90vh',
                overflowY: 'auto',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)'
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <div style={{ padding: '1rem 1.25rem', borderBottom: '1px solid #e2e8f0', display: 'flex', alignItems: 'center', justifyContent: 'space-between', position: 'relative' }}>
                {modalPickerView && (
                  <button
                    type="button"
                    onClick={() => setModalPickerView(null)}
                    aria-label="Back to Create Post"
                    style={{ position: 'absolute', left: '1rem', top: '50%', transform: 'translateY(-50%)', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#f1f5f9', border: 'none', color: '#334155', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                  >
                    <i className="fa-solid fa-arrow-left" style={{ fontSize: '0.9rem' }}></i>
                  </button>
                )}
                <h3 style={{ fontSize: '1.125rem', fontWeight: 700, color: '#0f172a', textAlign: 'center', width: '100%', margin: 0 }}>
                  {modalPickerView === 'postType'
                    ? 'Post Type'
                    : modalPickerView === 'category'
                      ? 'Select Category'
                      : modalPickerView === 'audience'
                        ? 'Post Audience'
                        : editingPost
                          ? 'Edit Post'
                          : 'Create Post'}
                </h3>
                <button 
                  type="button" 
                  onClick={resetForm}
                  style={{ position: 'absolute', right: '1rem', top: '50%', transform: 'translateY(-50%)', width: '32px', height: '32px', borderRadius: '50%', backgroundColor: '#f1f5f9', border: 'none', color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                >
                  <i className="fa-solid fa-xmark" style={{ fontSize: '1rem' }}></i>
                </button>
              </div>

              {modalPickerView ? (
                <div style={{ padding: '1rem 1.25rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {(modalPickerView === 'postType'
                    ? [
                        { value: 'announcement', label: 'Announcement', desc: 'Share campus news, updates, or reminders.', icon: 'fa-solid fa-bullhorn' },
                        { value: 'event', label: 'Event', desc: 'Host an event with date, venue, and registration.', icon: 'fa-solid fa-calendar-days' },
                      ]
                    : modalPickerView === 'audience'
                      ? [
                          { value: 'All Campus', label: 'Public', desc: 'Anyone on or off the portal can see this post.', icon: 'fa-solid fa-earth-americas' },
                          { value: 'University-Wide', label: 'Spotlight', desc: 'Rotates in the Student & Staff Spotlight after Admin approval.', icon: 'fa-solid fa-bullhorn' },
                          ...(pageDepartmentId || audience === 'College Only'
                            ? [
                                {
                                  value: 'College Only',
                                  label: pageCollegeCode ? `${pageCollegeCode} Only` : 'College Only',
                                  desc: `Only students and staff in ${pageCollegeName || 'your college department'} can see this post.`,
                                  icon: 'fa-solid fa-building-columns',
                                },
                              ]
                            : []),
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
                        onClick={() => {
                          if (modalPickerView === 'postType') {
                            setPostType(opt.value);
                          } else if (modalPickerView === 'audience') {
                            if (opt.value === 'University-Wide') {
                              setAudience('All Campus');
                              handleToggleUniversityWide(true);
                            } else {
                              setAudience(opt.value);
                              handleToggleUniversityWide(false);
                            }
                          } else {
                            setCategoryId(opt.value);
                          }
                          setModalPickerView(null);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '0.75rem',
                          width: '100%',
                          padding: '0.75rem 0.875rem',
                          borderRadius: '0.75rem',
                          border: `1.5px solid ${isSelected ? '#881337' : '#e2e8f0'}`,
                          backgroundColor: isSelected ? '#fff1f2' : '#ffffff',
                          cursor: 'pointer',
                          textAlign: 'left',
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', minWidth: 0 }}>
                          <div
                            style={{
                              width: '2.25rem',
                              height: '2.25rem',
                              borderRadius: '50%',
                              backgroundColor: isSelected ? '#881337' : '#f1f5f9',
                              color: isSelected ? '#ffffff' : '#334155',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                            }}
                          >
                            <i className={opt.icon} style={{ fontSize: '0.9rem' }}></i>
                          </div>
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#0f172a' }}>{opt.label}</div>
                            <div style={{ fontSize: '0.75rem', color: '#64748b' }}>{opt.desc}</div>
                          </div>
                        </div>
                        <span
                          style={{
                            width: '18px',
                            height: '18px',
                            borderRadius: '50%',
                            border: `2px solid ${isSelected ? '#881337' : '#cbd5e1'}`,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {isSelected && (
                            <span style={{ width: '10px', height: '10px', borderRadius: '50%', backgroundColor: '#881337' }} />
                          )}
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
              <form onSubmit={handlePublishPost} style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                  <PostPageAvatar
                    avatarUrl={pageAvatarUrl}
                    label={pageName}
                    fallbackCode={pageCode}
                  />

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div style={{ fontWeight: 700, fontSize: '0.9375rem', color: '#0f172a', lineHeight: 1.2 }}>
                      {pageName}
                    </div>

                    <div className="campus-staff-post-composer-controls" style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.45rem', flexWrap: 'nowrap' }}>
                      <button
                        type="button"
                        className="campus-staff-post-composer-control"
                        onClick={() => setModalPickerView('postType')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.38rem 0.7rem', fontSize: '0.8rem', fontWeight: 700, color: '#881337', cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        <i className={postType === 'event' ? 'fa-solid fa-calendar-days' : 'fa-solid fa-bullhorn'}></i>
                        <span>{postType === 'event' ? 'Event' : 'Announcement'}</span>
                        <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                      </button>

                      {postType === 'announcement' && (
                        <button
                          type="button"
                          className="campus-staff-post-composer-control"
                          onClick={() => setModalPickerView('category')}
                          style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: '#f1f5f9', border: '1px solid #e2e8f0', borderRadius: '0.5rem', padding: '0.38rem 0.7rem', fontSize: '0.8rem', fontWeight: 600, color: '#334155', cursor: 'pointer', whiteSpace: 'nowrap' }}
                        >
                          <i className="fa-solid fa-tag" style={{ fontSize: '0.72rem', color: '#64748b' }}></i>
                          <span>
                            {categories.find((c) => String(c.category_id) === String(categoryId))?.category_name || 'Category'}
                          </span>
                          <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                        </button>
                      )}

                      <button
                        type="button"
                        className="campus-staff-post-composer-control"
                        onClick={() => setModalPickerView('audience')}
                        style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', backgroundColor: isUniversityWide ? '#fff1f2' : '#f1f5f9', border: `1px solid ${isUniversityWide ? '#fecdd3' : '#e2e8f0'}`, borderRadius: '0.5rem', padding: '0.38rem 0.7rem', fontSize: '0.8rem', fontWeight: 600, color: isUniversityWide ? '#881337' : '#334155', cursor: 'pointer', whiteSpace: 'nowrap' }}
                      >
                        <i
                          className={
                            isUniversityWide
                              ? 'fa-solid fa-bullhorn'
                              : audience === 'Private'
                                ? 'fa-solid fa-lock'
                                : audience === 'College Only'
                                  ? 'fa-solid fa-building-columns'
                                  : audience === 'Followers Only'
                                    ? 'fa-solid fa-user-group'
                                    : 'fa-solid fa-earth-americas'
                          }
                          style={{ fontSize: '0.72rem', color: isUniversityWide ? '#881337' : '#64748b' }}
                        ></i>
                        <span>
                          {isUniversityWide
                            ? 'Spotlight'
                            : audience === 'Private'
                              ? 'Private'
                              : audience === 'College Only'
                                ? (pageCollegeCode ? `${pageCollegeCode} Only` : 'College Only')
                                : audience === 'Followers Only'
                                  ? 'Followers'
                                  : 'Public'}
                        </span>
                        <i className="fa-solid fa-caret-down" style={{ fontSize: '0.7rem' }}></i>
                      </button>
                    </div>
                  </div>
                </div>

                <input 
                  id="post-title"
                  name="title"
                  type="text" 
                  placeholder={postType === 'announcement' ? "Announcement Title..." : "Event Title..."} 
                  value={quickTitle}
                  onChange={(e) => setQuickTitle(e.target.value)}
                  style={{ width: '100%', padding: '0.625rem 0.875rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', backgroundColor: '#ffffff', fontSize: '0.9375rem', fontWeight: 700, outline: 'none', color: '#0f172a', boxSizing: 'border-box' }}
                  required
                />

                {postType === 'event' && (
                  <>
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: '0.5rem', background: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}>
                      <div>
                        <label htmlFor="event-date" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>EVENT DATE</label>
                        <input id="event-date" name="event_date" type="date" value={eventDate} onChange={(e) => setEventDate(e.target.value)} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} required />
                      </div>
                      <div>
                        <label htmlFor="event-location" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>LOCATION / VENUE</label>
                        <input id="event-location" name="location" type="text" placeholder="e.g. CCS Gym" value={location} onChange={(e) => setLocation(e.target.value)} style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }} />
                      </div>
                      <div>
                        <label htmlFor="event-capacity" style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '2px' }}>CAPACITY</label>
                        <input
                          id="event-capacity"
                          name="capacity"
                          type="number"
                          min="1"
                          step="1"
                          inputMode="numeric"
                          placeholder="Max capacity"
                          value={capacity}
                          onKeyDown={(e) => {
                            if (['-', '+', 'e', 'E', '.'].includes(e.key)) e.preventDefault();
                          }}
                          onChange={(e) => {
                            const digitsOnly = e.target.value.replace(/[^0-9]/g, '');
                            setCapacity(digitsOnly);
                          }}
                          style={{ width: '100%', padding: '0.4rem 0.5rem', borderRadius: '0.375rem', border: '1px solid #cbd5e1', fontSize: '0.75rem', backgroundColor: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                        />
                      </div>
                    </div>

                    <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1' }}>
                      <label style={{ fontSize: '10px', fontWeight: 700, color: '#881337', display: 'block', marginBottom: '4px' }}>
                        ATTENDANCE LOCATION CHECK
                      </label>
                      <EventGeofenceField
                        value={geofence}
                        venueName={location}
                        onChange={setGeofence}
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

                <textarea 
                  id="post-body"
                  name="content"
                  rows="4" 
                  placeholder="Write post description..." 
                  value={quickBody}
                  onChange={(e) => setQuickBody(e.target.value)}
                  style={{ width: '100%', border: '1px solid #cbd5e1', borderRadius: '0.5rem', padding: '0.75rem', fontSize: '0.9375rem', resize: 'none', outline: 'none', backgroundColor: '#ffffff', color: '#0f172a', fontFamily: 'inherit', minHeight: '110px', boxSizing: 'border-box' }}
                  required
                ></textarea>

                {imagePreviews.length > 0 && (
                  <div style={{ border: '1px solid #e2e8f0', borderRadius: '0.625rem', padding: '0.5rem', backgroundColor: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0.25rem' }}>
                      <span style={{ fontSize: '0.75rem', fontWeight: 700, color: '#475569' }}>
                        {imagePreviews.length} {imagePreviews.length === 1 ? 'photo' : 'photos'} attached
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
                              : imagePreviews.length === 3
                                ? 'repeat(3, minmax(0, 1fr))'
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

                <input id="post-image-upload" name="image" type="file" accept="image/*" multiple ref={fileInputRef} onChange={handleImageSelect} style={{ display: 'none' }} />

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.75rem 1rem', border: '1px solid #cbd5e1', borderRadius: '0.5rem', backgroundColor: '#f8fafc' }}>
                  <span style={{ fontWeight: 600, fontSize: '0.8125rem', color: '#0f172a' }}>Add to your post</span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <button type="button" onClick={() => fileInputRef.current?.click()} title="Add Photos (up to 10)" aria-label="Add Photos" style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#15803d', fontSize: '1.05rem' }}><i className="fa-solid fa-images"></i></button>
                    <button type="button" onClick={() => setPostType(postType === 'event' ? 'announcement' : 'event')} title="Toggle Event" aria-label="Toggle Event" style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#b45309', fontSize: '1.05rem' }}><i className="fa-solid fa-calendar-days"></i></button>
                    {postType === 'event' && (
                      <button type="button" onClick={() => { const loc = prompt('Enter Location:', location); if(loc !== null) setLocation(loc); }} title="Set Location" aria-label="Set Location" style={{ background: '#ffffff', border: '1px solid #e2e8f0', borderRadius: '0.4rem', padding: '0.4rem 0.55rem', cursor: 'pointer', color: '#be123c', fontSize: '1.05rem' }}><i className="fa-solid fa-location-dot"></i></button>
                    )}
                  </div>
                </div>

                {/* University-Wide Spotlight Expiration (shown when Audience is University-Wide) */}
                {isUniversityWide && (
                  <div style={{ background: '#fff1f2', border: '1px solid #fecdd3', borderRadius: '0.625rem', padding: '0.75rem 0.9rem', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.35rem' }}>
                      <label htmlFor="spotlight-expires-at" style={{ fontSize: '0.72rem', fontWeight: 700, color: '#881337', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                        Spotlight Active Until (Required) *
                      </label>
                      <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap' }}>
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
                              borderRadius: '9999px',
                              border: '1px solid #fda4af',
                              background: '#ffffff',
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
                      id="spotlight-expires-at"
                      type="datetime-local"
                      value={spotlightExpiresAt}
                      min={getLocalDateTimeValue(0)}
                      onChange={(e) => setSpotlightExpiresAt(e.target.value)}
                      required
                      style={{
                        width: '100%',
                        padding: '0.45rem 0.65rem',
                        borderRadius: '0.4rem',
                        border: '1px solid #fda4af',
                        backgroundColor: '#ffffff',
                        color: '#0f172a',
                        fontSize: '0.8125rem',
                        fontWeight: 600,
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                )}

                <button 
                  type="submit" 
                  style={{ width: '100%', padding: '0.625rem', borderRadius: '0.5rem', backgroundColor: '#881337', color: '#ffffff', fontWeight: 700, fontSize: '0.875rem', border: 'none', cursor: 'pointer' }}
                >
                  {editingPost ? 'Save Changes' : 'Post'}
                </button>
              </form>
              )}
            </div>
          </div>,
          document.body
        )}

        {/* Dynamic Feed Content */}
        {loading ? (
          <p style={{ textAlign: 'center', color: 'var(--slate-500)', padding: '2rem' }}>Loading database feeds...</p>
        ) : visibleFeed.length === 0 ? (
          <article className="card" style={{ padding: '1.75rem', textAlign: 'center' }}>
            <p style={{ color: 'var(--slate-600)' }}>No posts available yet.</p>
          </article>
        ) : (
          visibleFeed.map((item, index) => {
            const postKey = `${item._type}-${item.id || index}`;
            const isEvent = item._type === 'Event';
            const deptName = item.department_name || item.page_name || pageName || 'Staff Department Office';
            const deptKey = item.department_id || item.page_id || deptName;
            
            // Check if this post belongs to current user's page
            const isMyOwnPage = (myPageId && (item.page_id === myPageId || item.department_id === myPageId)) || (deptName === pageName);

            // Avatar calculation matching StaffDashboard
            const avatarText = item.code || (isMyOwnPage ? pageCode : null) || deptName.split(' ').map(w => w[0]).join('').slice(0, 3).toUpperCase();
            
            const pageId = item.page_id;
            const isFollowed = !!item.is_followed;
            
            // Format Timestamp / Date
            const postDate = formatPostTimestamp(item.created_at || item.date || item.event_date);
            const postImage = item.image_url || item.image || null;

            // Event-specific details
            const currentRegistered = item.registered_count ?? item.current_registered ?? 0;
            const maxCapacity = item.max_capacity || item.capacity || 'Unlimited';
            const locationText = item.location || 'University Campus';
            const hideState = hiddenPosts[postKey];
            const pageKey = pageId || deptName;
            const postId = item.id || item.post_id;

            if (hideState) {
              return (
                <HiddenPostCard
                  key={item.id || index}
                  deptName={deptName}
                  pageId={pageId}
                  isFollowed={isFollowed}
                  togglingPageId={togglingPageId}
                  selectedReason={hideState.reason}
                  onUndo={() => handleUndoHidePost(postKey, postId)}
                  onSelectReason={(reason) => handleSelectHideReason(postKey, postId, reason)}
                  onUnfollow={() => handleToggleFollow(pageId, true)}
                  onHideAllFromPage={() => handleHideAllFromPage(pageKey, pageId)}
                  onViewPage={pageId ? () => { window.location.href = `/staff/page/${pageId}`; } : null}
                />
              );
            }

            return (
              <PortalFeedPostCard
                key={item.id || index}
                item={item}
                isEvent={isEvent}
                deptName={deptName}
                avatarUrl={item.page_avatar_url || (isMyOwnPage ? pageAvatarUrl : null)}
                fallbackCode={item.code || (isMyOwnPage ? pageCode : null)}
                onOpenEventDetails={isEvent ? () => setSelectedEventModal(item) : null}
                canFollow={Boolean(!isMyOwnPage && !item.is_owner && pageId)}
                isFollowed={isFollowed}
                isTogglingFollow={togglingPageId === pageId}
                onToggleFollow={!isMyOwnPage && !item.is_owner && pageId ? () => handleToggleFollow(pageId, isFollowed) : null}
                headerRightExtra={
                  isMyOwnPage || item.is_owner ? (
                    <PostOwnerActionMenu
                      isOpen={activeMenuKey === postKey}
                      onToggle={() => setActiveMenuKey((prev) => (prev === postKey ? null : postKey))}
                      canPin={Boolean(isMyOwnPage && myPageId && isPostPinEligible(item))}
                      isPinned={Boolean(item.is_pinned || (currentPinnedPost && Number(currentPinnedPost.id || currentPinnedPost.post_id) === Number(postId)))}
                      pinLoading={pinLoadingId === postId}
                      onPin={() => handleRequestPinPost(item)}
                      onUnpin={() => handleUnpinPost(item)}
                      onEdit={() => {
                        setActiveMenuKey(null);
                        handleOpenEditModal(item);
                      }}
                      onDelete={() => {
                        setDeletingPost(item);
                        setActiveMenuKey(null);
                      }}
                    />
                  ) : null
                }
                actionBar={
                  isEvent ? (
                    <EventPostActionBar
                      isRegistered={Boolean(item.is_registered)}
                      registrationStatus={item.registration_status}
                      rejectionReason={item.rejection_reason}
                      requiresRegistration={item.requires_registration !== false}
                      registeredCount={currentRegistered}
                      capacity={item.max_capacity || item.capacity}
                      pendingCount={item.pending_registration_count || 0}
                      isOwner={Boolean(isMyOwnPage || item.is_owner)}
                      isRegistering={registeringEventId === postId}
                      onToggleRegister={!(isMyOwnPage || item.is_owner) ? () => handleEventRegister(item) : null}
                      onViewRegistrations={() => setViewingRegistrationsEvent(item)}
                      hideRegisterAction
                      hideViewRegistrations
                    />
                  ) : null
                }
              />
            );
          })
        )}
      </main>

      <PinReplaceConfirmModal
        isOpen={Boolean(pendingPinTarget)}
        currentPinnedPost={currentPinnedPost}
        targetPost={pendingPinTarget}
        loading={Boolean(pinLoadingId)}
        onConfirm={() => executePinPost(pendingPinTarget)}
        onCancel={() => setPendingPinTarget(null)}
      />

      {registeringModalEvent && (
        <EventRegistrationModal
          event={registeringModalEvent}
          onClose={() => setRegisteringModalEvent(null)}
          onSuccess={(data, targetId) => {
            setFeed((prev) => applyEventRegistrationUpdate(prev, targetId, data?.status || 'Registered'));
            setRegisteringModalEvent(null);
          }}
        />
      )}

      {viewingRegistrationsEvent && (
        <EventRegistrationsManagerModal
          event={viewingRegistrationsEvent}
          onClose={() => setViewingRegistrationsEvent(null)}
          onUpdated={(targetId, counts) => {
            setFeed((prev) =>
              prev.map((p) =>
                (p.id || p.post_id) === targetId
                  ? {
                      ...p,
                      registered_count: counts.registered_count,
                      current_registered: counts.registered_count,
                      pending_registration_count: counts.pending_registration_count,
                    }
                  : p
              )
            );
          }}
        />
      )}

      {deletingPost && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            backgroundColor: 'rgba(15, 23, 42, 0.5)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 60,
            padding: '1rem'
          }}
          onClick={() => setDeletingPost(null)}
        >
          <div
            style={{
              backgroundColor: '#ffffff',
              borderRadius: '1rem',
              width: '100%',
              maxWidth: '400px',
              padding: '1.25rem',
              boxShadow: '0 20px 40px rgba(0,0,0,0.2)'
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <h3 style={{ margin: '0 0 0.5rem 0', fontSize: '1.05rem', fontWeight: 700, color: '#0f172a' }}>Delete Post</h3>
            <p style={{ margin: '0 0 1.25rem 0', fontSize: '0.875rem', color: '#475569' }}>
              Are you sure you want to delete this post? This action cannot be undone.
            </p>
            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem' }}>
              <button type="button" onClick={() => setDeletingPost(null)} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: '1px solid #cbd5e1', background: '#fff', color: '#475569', fontWeight: 600, cursor: 'pointer' }}>
                Cancel
              </button>
              <button type="button" onClick={handleDeletePost} style={{ padding: '0.5rem 1rem', borderRadius: '0.5rem', border: 'none', background: '#b91c1c', color: '#fff', fontWeight: 600, cursor: 'pointer' }}>
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedEventModal && (
        <EventDetailsModal
          event={
            feed.find((ev) => (ev.id || ev.post_id) === (selectedEventModal.id || selectedEventModal.post_id)) ||
            selectedEventModal
          }
          onClose={() => setSelectedEventModal(null)}
          isRegistering={registeringEventId === (selectedEventModal.id || selectedEventModal.post_id)}
          onToggleRegister={() => {
            const target = selectedEventModal;
            setSelectedEventModal(null);
            handleEventRegister(target);
          }}
        />
      )}
    </MyPageDashboardLayout>
  );
}