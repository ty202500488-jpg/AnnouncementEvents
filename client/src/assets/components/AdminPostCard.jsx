import React from 'react';
import { useNavigate } from 'react-router-dom';
import { PortalFeedPostCard } from './PortalShellElements';
import { API_BASE } from '../../utils/apiConfig';

/** Normalize image URLs across base64 data URIs (stripping newlines), relative /uploads paths, and remote URLs. */
export function resolveAdminMediaUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.startsWith('blob:')) return null;

  if (trimmed.startsWith('data:')) {
    const commaIdx = trimmed.indexOf(',');
    if (commaIdx === -1) return trimmed;
    const header = trimmed.slice(0, commaIdx + 1);
    const payload = trimmed.slice(commaIdx + 1).replace(/\s+/g, '');
    return `${header}${payload}`;
  }

  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('uploads/')) {
    const normalizedPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    return `${API_BASE}${normalizedPath}`;
  }
  return trimmed;
}

/**
 * Shared Staff-matched post card for Admin Campus Feed and Admin Profile,
 * keeping all admin actions tucked cleanly inside the 3-dots menu.
 */
export default function AdminPostCard({
  item,
  isMenuOpen = false,
  onToggleMenu,
  onCloseMenu,
  onViewDetails,
  onViewRegistrations,
  onEdit,
  onArchive,
  onTakeDown,
  onRestore,
  onDelete,
  failedImages = {},
  onImageError,
  uniformGrid = false,
}) {
  const navigate = useNavigate();

  const isEvent = item.type === 'event';
  const deptName = item.page_name || item.department_name || 'University Notice';
  const avatarText = item.department_code || deptName.split(' ').map((w) => w[0]).join('').slice(0, 3).toUpperCase();
  const postKey = `${item.type}-${item.id}`;
  const avatarSrc = resolveAdminMediaUrl(item.page_avatar_url);
  const postImage = resolveAdminMediaUrl(item.image_url);
  const avatarFailed = Boolean(failedImages[`avatar-${postKey}`]);
  const mediaFailed = Boolean(failedImages[`media-${postKey}`]);
  const isArchived = item.is_archived || String(item.status).toLowerCase() === 'archived';
  const isTakenDown = String(item.status).toLowerCase() === 'rejected';
  const descriptionText = item.description || item.body || '';

  const hasMenuActions = Boolean(
    onViewDetails || onEdit || onArchive || onTakeDown || onRestore || onDelete || (isEvent && onViewRegistrations)
  );

  const normalizedItem = {
    ...item,
    description: descriptionText,
    content: item.content || descriptionText,
    location: item.location || item.venue || null,
    event_date: item.event_date || item.event_start || item.date || null,
    image_url: postImage && !mediaFailed ? postImage : null,
    category_name: item.category_name || item.category || null,
  };

  const adminMenu = hasMenuActions ? (
    <div className="csf-post-menu-wrap" onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className={`csf-post-menu-btn ${isMenuOpen ? 'is-open' : ''}`}
        onClick={(e) => {
          e.stopPropagation();
          onToggleMenu?.();
        }}
        aria-label="Post actions"
        aria-expanded={isMenuOpen}
        title="Admin actions"
      >
        <i className="fa-solid fa-ellipsis-vertical"></i>
      </button>

      {isMenuOpen && (
        <div className="csf-post-menu-dropdown" role="menu">
          {onViewDetails && (
            <button
              type="button"
              className="csf-post-menu-item"
              role="menuitem"
              onClick={() => {
                onCloseMenu?.();
                onViewDetails(item);
              }}
            >
              <i className="fa-solid fa-eye"></i>
              <span>View Details</span>
            </button>
          )}

          {onEdit && (
            <button
              type="button"
              className="csf-post-menu-item"
              role="menuitem"
              onClick={() => {
                onCloseMenu?.();
                onEdit(item);
              }}
            >
              <i className="fa-solid fa-pen-to-square"></i>
              <span>Edit Post</span>
            </button>
          )}

          {(onArchive || onTakeDown || onRestore || onDelete || (isEvent && onViewRegistrations)) && (onEdit || onViewDetails) && (
            <div className="csf-post-menu-divider" />
          )}

          {isArchived || isTakenDown ? (
            <>
              {onRestore && (
                <button
                  type="button"
                  className="csf-post-menu-item is-emerald"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    onRestore(item);
                  }}
                >
                  <i className="fa-solid fa-rotate-left"></i>
                  <span>Restore</span>
                </button>
              )}
              {isArchived && onDelete && (
                <button
                  type="button"
                  className="csf-post-menu-item is-danger"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    onDelete(item);
                  }}
                >
                  <i className="fa-solid fa-trash-can"></i>
                  <span>Delete Permanently</span>
                </button>
              )}
            </>
          ) : (
            <>
              {isEvent && onViewRegistrations && (
                <button
                  type="button"
                  className="csf-post-menu-item"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    onViewRegistrations(item);
                  }}
                >
                  <i className="fa-solid fa-users"></i>
                  <span>View Registrations</span>
                </button>
              )}
              {onArchive && (
                <button
                  type="button"
                  className="csf-post-menu-item is-amber"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    onArchive(item);
                  }}
                >
                  <i className="fa-solid fa-box-archive"></i>
                  <span>Archive</span>
                </button>
              )}
              {onTakeDown && (
                <button
                  type="button"
                  className="csf-post-menu-item is-danger"
                  role="menuitem"
                  onClick={() => {
                    onCloseMenu?.();
                    onTakeDown(item);
                  }}
                >
                  <i className="fa-solid fa-shield-halved"></i>
                  <span>Take Down</span>
                </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  ) : null;

  return (
    <PortalFeedPostCard
      item={normalizedItem}
      isEvent={isEvent}
      deptName={deptName}
      avatarUrl={avatarSrc && !avatarFailed ? avatarSrc : null}
      fallbackCode={avatarText}
      onAuthorClick={item.page_id ? () => navigate(`/admin/page/${item.page_id}`) : null}
      onOpenEventDetails={onViewDetails ? () => onViewDetails(item) : null}
      headerRightExtra={adminMenu}
      uniformGrid={uniformGrid}
    />
  );
}
