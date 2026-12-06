import { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import { PostPageAvatar } from './PortalShellElements';
import NotificationRowActions from './NotificationRowActions';
import { formatPostTimestamp } from '../../utils/dateUtils';
import { formatNotificationDisplay, getNotificationBadgeMeta, useNotificationCenter } from '../../utils/notificationUtils';

export default function NotificationFeedView({ endpoint }) {
  const navigate = useNavigate();
  const {
    notifications,
    loading,
    filter,
    setFilter,
    unreadCount,
    filteredNotifications,
    handleToggleRead,
    handleMarkAllAsRead,
    handleDelete,
    handleDeleteMany,
    handleNotificationClick
  } = useNotificationCenter(endpoint);

  const [isEditing, setIsEditing] = useState(false);
  const [selectedIds, setSelectedIds] = useState([]);
  const [confirmTargetIds, setConfirmTargetIds] = useState(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isMarkingAll, setIsMarkingAll] = useState(false);
  const [openMenuNotifId, setOpenMenuNotifId] = useState(null);

  const closeRowMenu = useCallback(() => setOpenMenuNotifId(null), []);
  const toggleRowMenu = useCallback((id) => {
    setOpenMenuNotifId((prev) => (prev === id ? null : id));
  }, []);

  const allActiveNotifications = notifications.filter((notif) => !notif.is_archived);
  const visibleNotifications = filteredNotifications.filter((notif) => !notif.is_archived);
  const visibleIds = visibleNotifications.map((notif) => notif.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));

  useEffect(() => {
    setSelectedIds((prev) => prev.filter((id) => visibleIds.includes(id)));
  }, [filteredNotifications.length, filter]);

  const toggleSelect = (id) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAll = () => {
    setSelectedIds(allSelected ? [] : visibleIds);
  };

  const handleExitEdit = () => {
    setIsEditing(false);
    setSelectedIds([]);
  };

  const openSingleDeleteConfirm = (notifId, e) => {
    if (e) e.stopPropagation();
    setConfirmTargetIds([notifId]);
  };

  const openBulkDeleteConfirm = () => {
    if (selectedIds.length === 0) return;
    setConfirmTargetIds([...selectedIds]);
  };

  const handleConfirmDelete = async () => {
    if (!confirmTargetIds || confirmTargetIds.length === 0 || isDeleting) return;
    setIsDeleting(true);
    try {
      if (confirmTargetIds.length === 1 && !isEditing) {
        await handleDelete(confirmTargetIds[0]);
      } else {
        await handleDeleteMany(confirmTargetIds);
      }
      setConfirmTargetIds(null);
      if (isEditing) {
        setIsEditing(false);
        setSelectedIds([]);
      }
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <main
      className="lg-col-6 notif-feed-shell"
      style={{
        flexShrink: 0,
        overflow: 'visible',
      }}
    >
      <style>{`
        .hide-scrollbar::-webkit-scrollbar {
          display: none;
        }
      `}</style>

      {loading ? (
        <div className="notif-empty-state">
          <i className="fa-solid fa-circle-notch fa-spin" style={{ color: '#881337' }}></i>
          <p>Loading notifications...</p>
        </div>
      ) : allActiveNotifications.length === 0 ? (
        <div className="notif-empty-state">
          <i className="fa-solid fa-bell-slash"></i>
          <p>No notifications yet.</p>
        </div>
      ) : (
        <div className="notif-fb-card">
          <div className="notif-card-header">
            <div className="notif-toolbar-card">
              <div className="notif-toolbar-left">
                {isEditing ? (
                  <label className="notif-select-all-label">
                    <input
                      type="checkbox"
                      className="notif-checkbox"
                      checked={allSelected}
                      onChange={toggleSelectAll}
                    />
                    <span>
                      {selectedIds.length > 0 ? `${selectedIds.length} selected` : 'Select all'}
                    </span>
                  </label>
                ) : (
                  <div className="notif-toolbar-heading" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', minWidth: 0 }}>
                    <h2 className="notif-toolbar-title">Notifications</h2>
                    {unreadCount > 0 && (
                      <span className="notif-badge-count">
                        {unreadCount}<span className="notif-badge-word"> unread</span>
                      </span>
                    )}
                  </div>
                )}
              </div>

              <div className="notif-toolbar-actions">
                {isEditing ? (
                  <>
                    <button
                      type="button"
                      className="notif-toolbar-btn danger"
                      disabled={selectedIds.length === 0}
                      onClick={openBulkDeleteConfirm}
                    >
                      <i className="fa-solid fa-trash-can" aria-hidden="true"></i>
                      <span>Delete{selectedIds.length > 0 ? ` (${selectedIds.length})` : ''}</span>
                    </button>
                    <button
                      type="button"
                      className="notif-toolbar-btn"
                      onClick={handleExitEdit}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <>
                    {unreadCount > 0 && (
                      <button
                        type="button"
                        className="notif-mark-read-btn"
                        disabled={isMarkingAll}
                        onClick={async () => {
                          setIsMarkingAll(true);
                          try {
                            await handleMarkAllAsRead();
                          } finally {
                            setIsMarkingAll(false);
                          }
                        }}
                      >
                        <i className={`fa-solid ${isMarkingAll ? 'fa-spinner fa-spin' : 'fa-check-double'}`} aria-hidden="true"></i>
                        <span className="notif-btn-label-full">{isMarkingAll ? 'Marking...' : 'Mark all as read'}</span>
                        <span className="notif-btn-label-short">{isMarkingAll ? '...' : 'Read all'}</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="notif-toolbar-btn"
                      onClick={() => setIsEditing(true)}
                    >
                      <i className="fa-solid fa-pen-to-square" aria-hidden="true"></i>
                      <span>Edit</span>
                    </button>
                  </>
                )}
              </div>
            </div>

            {!isEditing && (
              <div className="fb-notif-filter-row" role="tablist" aria-label="Filter notifications">
                <button
                  type="button"
                  role="tab"
                  aria-selected={filter === 'all'}
                  className={`fb-notif-filter-pill ${filter === 'all' ? 'active' : ''}`}
                  onClick={() => setFilter('all')}
                >
                  All
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={filter === 'unread'}
                  className={`fb-notif-filter-pill ${filter === 'unread' ? 'active' : ''}`}
                  onClick={() => setFilter('unread')}
                >
                  <span>Unread</span>
                  {unreadCount > 0 && (
                    <span className="fb-notif-pill-count">{unreadCount > 99 ? '99+' : unreadCount}</span>
                  )}
                </button>
              </div>
            )}
          </div>

          {visibleNotifications.length === 0 ? (
            <div className="notif-empty-state">
              <i className="fa-solid fa-check-double"></i>
              <p>You&apos;re all caught up! No unread notifications.</p>
            </div>
          ) : (
            <div className="notif-item-list">
              {visibleNotifications.map((notif) => {
                const { pageName, title: displayTitle, summary, reason } = formatNotificationDisplay(notif);
                const badge = getNotificationBadgeMeta(notif);
                const isSelected = selectedIds.includes(notif.id);

                return (
                  <div
                    key={notif.id}
                    className={`notif-item-card fb-notif-row ${notif.is_read ? 'read' : 'unread'} ${isSelected ? 'selected' : ''} ${openMenuNotifId === notif.id ? 'menu-open' : ''}`}
                    onClick={() => {
                      if (isEditing) {
                        toggleSelect(notif.id);
                      } else {
                        handleNotificationClick(notif, navigate);
                      }
                    }}
                    style={{ cursor: isEditing || notif.url ? 'pointer' : 'default' }}
                  >
                    {isEditing && (
                      <div className="notif-card-checkbox-wrap" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          className="notif-checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelect(notif.id)}
                          aria-label={`Select notification ${displayTitle || pageName}`}
                        />
                      </div>
                    )}

                    <div className="fb-notif-avatar-wrap">
                      <PostPageAvatar
                        avatarUrl={notif.page_avatar_url}
                        label={pageName}
                        fallbackCode={notif.page_code}
                        size="3.25rem"
                      />
                      <span
                        className="fb-notif-avatar-badge"
                        style={{ backgroundColor: badge.bg }}
                        aria-hidden="true"
                      >
                        <i className={badge.icon}></i>
                      </span>
                    </div>

                    <div className="fb-notif-content">
                      <p className="fb-notif-copy">
                        <strong className="fb-notif-actor">{pageName}</strong>
                        {displayTitle && (
                          <span className="fb-notif-headline"> — {displayTitle}</span>
                        )}
                      </p>
                      {summary && (
                        <p className="fb-notif-summary">{summary}</p>
                      )}
                      {reason && (
                        <p className="fb-notif-reason">
                          <strong>Reason:</strong> {reason}
                        </p>
                      )}
                      <span className="fb-notif-time">
                        {formatPostTimestamp(notif.created_at)}
                      </span>
                    </div>

                    {!isEditing && (
                      <NotificationRowActions
                        notif={notif}
                        isOpen={openMenuNotifId === notif.id}
                        onToggle={toggleRowMenu}
                        onClose={closeRowMenu}
                        onToggleRead={(item, e) => handleToggleRead(item.id, !item.is_read, e)}
                        onDelete={(item, e) => openSingleDeleteConfirm(item.id, e)}
                      />
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {confirmTargetIds && createPortal(
        <div
          className="notif-modal-backdrop"
          onClick={() => {
            if (!isDeleting) setConfirmTargetIds(null);
          }}
        >
          <div
            className="notif-modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="notif-delete-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="notif-modal-icon">
              <i className="fa-solid fa-trash-can" aria-hidden="true"></i>
            </div>
            <h3 id="notif-delete-modal-title" className="notif-modal-title">
              Are you sure you want to delete?
            </h3>
            <p className="notif-modal-text">
              {confirmTargetIds.length > 1
                ? `This will permanently delete ${confirmTargetIds.length} selected notifications.`
                : 'This will permanently delete this notification.'}
            </p>
            <div className="notif-modal-actions">
              <button
                type="button"
                className="notif-modal-btn-cancel"
                disabled={isDeleting}
                onClick={() => setConfirmTargetIds(null)}
              >
                Cancel
              </button>
              <button
                type="button"
                className="notif-modal-btn-delete"
                disabled={isDeleting}
                onClick={handleConfirmDelete}
              >
                {isDeleting ? 'Deleting...' : 'Delete'}
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}
    </main>
  );
}
