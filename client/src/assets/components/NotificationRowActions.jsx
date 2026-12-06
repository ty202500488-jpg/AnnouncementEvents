import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

const POPOVER_WIDTH = 248;
const POPOVER_ESTIMATED_HEIGHT = 104;
const VIEWPORT_PADDING = 10;

export default function NotificationRowActions({
  notif,
  isOpen,
  onToggle,
  onClose,
  onToggleRead,
  onDelete,
}) {
  const triggerRef = useRef(null);
  const popoverRef = useRef(null);
  const [coords, setCoords] = useState(null);

  useLayoutEffect(() => {
    if (!isOpen || !triggerRef.current) {
      setCoords(null);
      return;
    }

    const computePosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();
      if (!rect) return;

      const triggerCenterX = rect.left + rect.width / 2;
      const spaceBelow = window.innerHeight - rect.bottom;
      const placeAbove = spaceBelow < POPOVER_ESTIMATED_HEIGHT + 18 && rect.top > POPOVER_ESTIMATED_HEIGHT + 18;

      let left = rect.right - POPOVER_WIDTH + 10;
      left = Math.max(VIEWPORT_PADDING, Math.min(left, window.innerWidth - POPOVER_WIDTH - VIEWPORT_PADDING));

      const caretLeft = Math.max(18, Math.min(POPOVER_WIDTH - 18, triggerCenterX - left));

      setCoords({
        top: placeAbove ? rect.top - 10 : rect.bottom + 10,
        left,
        caretLeft,
        placement: placeAbove ? 'top' : 'bottom',
      });
    };

    computePosition();
    window.addEventListener('resize', computePosition);
    window.addEventListener('scroll', onClose, true);
    return () => {
      window.removeEventListener('resize', computePosition);
      window.removeEventListener('scroll', onClose, true);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;

    const handlePointerDown = (e) => {
      if (triggerRef.current?.contains(e.target)) return;
      if (popoverRef.current?.contains(e.target)) return;
      onClose();
    };

    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  const handleTriggerClick = (e) => {
    e.stopPropagation();
    onToggle(notif.id);
  };

  const handleReadClick = (e) => {
    e.stopPropagation();
    onClose();
    if (onToggleRead) onToggleRead(notif, e);
  };

  const handleDeleteClick = (e) => {
    e.stopPropagation();
    onClose();
    if (onDelete) onDelete(notif, e);
  };

  return (
    <div
      className="fb-notif-row-right"
      onClick={(e) => e.stopPropagation()}
    >
      <button
        ref={triggerRef}
        type="button"
        className={`fb-notif-row-menu-trigger ${isOpen ? 'is-open' : ''}`}
        onClick={handleTriggerClick}
        aria-label="Notification actions"
        aria-expanded={isOpen}
        aria-haspopup="menu"
        title="More options"
      >
        <i className="fa-solid fa-ellipsis" aria-hidden="true"></i>
      </button>

      <span className="fb-notif-dot-slot" aria-hidden={notif.is_read ? 'true' : undefined}>
        {!notif.is_read && (
          <span className="fb-notif-unread-dot" aria-label="Unread"></span>
        )}
      </span>

      {isOpen && coords && typeof document !== 'undefined' && createPortal(
        <div
          ref={popoverRef}
          role="menu"
          aria-label="Notification actions"
          data-notif-row-popover="true"
          className={`fb-notif-row-popover placement-${coords.placement}`}
          style={{
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            width: `${POPOVER_WIDTH}px`,
            '--caret-left': `${coords.caretLeft}px`,
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {onToggleRead && (
            <button
              type="button"
              role="menuitem"
              className="fb-notif-option-item"
              onClick={handleReadClick}
            >
              <i className="fa-solid fa-check" aria-hidden="true"></i>
              <span>{notif.is_read ? 'Mark as unread' : 'Mark as read'}</span>
            </button>
          )}
          {onDelete && (
            <button
              type="button"
              role="menuitem"
              className="fb-notif-option-item is-danger"
              onClick={handleDeleteClick}
            >
              <i className="fa-regular fa-square-xmark" aria-hidden="true"></i>
              <span>Delete this notification</span>
            </button>
          )}
        </div>,
        document.body
      )}
    </div>
  );
}
