import React, { useState, useRef, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';

const MAX_FILE_BYTES = 10 * 1024 * 1024; // 10MB

const VARIANT_CONFIG = {
  circle: {
    stageW: 260,
    stageH: 260,
    outW: 400,
    outH: 400,
    modalMaxWidth: '400px',
    modalTitle: 'Adjust Profile Photo',
    defaultLabel: 'Profile Photo',
    uploadLabel: 'Upload Photo',
    changeLabel: 'Change Photo',
    applyLabel: 'Apply Photo',
    helperText: 'Recommended: 400 × 400 px (1:1). Drag or zoom to fit inside the circular avatar.',
    isCircle: true,
  },
  banner: {
    stageW: 440,
    stageH: 110,
    outW: 1200,
    outH: 300,
    modalMaxWidth: '520px',
    modalTitle: 'Adjust Cover Banner',
    defaultLabel: 'Cover Banner',
    uploadLabel: 'Upload Banner',
    changeLabel: 'Change Banner',
    applyLabel: 'Apply Banner',
    helperText: 'Recommended: 1200 × 300 px (4:1 ratio). Drag or zoom to frame your cover banner.',
    isCircle: false,
  },
};

/**
 * Reusable image uploader + interactive drag-and-zoom cropper.
 * Supports:
 * - variant="circle" (400×400 circular avatar)
 * - variant="banner" (1200×300 4:1 cover banner)
 */
export default function AvatarCropField({
  value = '',
  onChange,
  fallbackText = 'WM',
  label,
  variant = 'circle',
}) {
  const cfg = VARIANT_CONFIG[variant] || VARIANT_CONFIG.circle;
  const resolvedLabel = label || cfg.defaultLabel;

  const fileInputRef = useRef(null);
  const [rawImageSrc, setRawImageSrc] = useState(null);
  const [imgMeta, setImgMeta] = useState(null); // { width, height, imgEl }
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const dragStartRef = useRef({ pointerX: 0, pointerY: 0, startX: 0, startY: 0 });

  const clampOffset = useCallback(
    (x, y, nextZoom, meta) => {
      if (!meta) return { x: 0, y: 0 };
      const baseScale = Math.max(cfg.stageW / meta.width, cfg.stageH / meta.height);
      const scale = baseScale * nextZoom;
      const dispW = meta.width * scale;
      const dispH = meta.height * scale;
      const maxX = Math.max(0, (dispW - cfg.stageW) / 2);
      const maxY = Math.max(0, (dispH - cfg.stageH) / 2);
      return {
        x: Math.min(maxX, Math.max(-maxX, x)),
        y: Math.min(maxY, Math.max(-maxY, y)),
      };
    },
    [cfg.stageW, cfg.stageH]
  );

  const openCropperWithSrc = useCallback((src) => {
    setErrorMsg('');
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const meta = {
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        imgEl: img,
      };
      setImgMeta(meta);
      setZoom(1);
      setOffset({ x: 0, y: 0 });
      setRawImageSrc(src);
    };
    img.onerror = () => {
      setErrorMsg('Could not load the selected image.');
    };
    img.src = src;
  }, []);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMsg('Please select a valid image file (PNG, JPG, WebP).');
      e.target.value = '';
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setErrorMsg('Image exceeds the 10MB limit.');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        openCropperWithSrc(reader.result);
      }
    };
    reader.onerror = () => setErrorMsg('Failed to read image file.');
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const closeCropper = () => {
    setRawImageSrc(null);
    setImgMeta(null);
    setZoom(1);
    setOffset({ x: 0, y: 0 });
    setIsDragging(false);
  };

  useEffect(() => {
    if (!rawImageSrc) return undefined;
    const handleEsc = (e) => {
      if (e.key === 'Escape') closeCropper();
    };
    window.addEventListener('keydown', handleEsc);
    return () => window.removeEventListener('keydown', handleEsc);
  }, [rawImageSrc]);

  const handlePointerDown = (e) => {
    if (!imgMeta) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    setIsDragging(true);
    dragStartRef.current = {
      pointerX: e.clientX,
      pointerY: e.clientY,
      startX: offset.x,
      startY: offset.y,
    };
  };

  const handlePointerMove = (e) => {
    if (!isDragging || !imgMeta) return;
    const dx = e.clientX - dragStartRef.current.pointerX;
    const dy = e.clientY - dragStartRef.current.pointerY;
    setOffset(
      clampOffset(
        dragStartRef.current.startX + dx,
        dragStartRef.current.startY + dy,
        zoom,
        imgMeta
      )
    );
  };

  const handlePointerUp = () => {
    setIsDragging(false);
  };

  const handleZoomChange = (nextVal) => {
    const clampedZoom = Math.min(3, Math.max(1, Number(nextVal) || 1));
    setZoom(clampedZoom);
    setOffset((prev) => clampOffset(prev.x, prev.y, clampedZoom, imgMeta));
  };

  const handleWheel = (e) => {
    e.preventDefault();
    const delta = e.deltaY < 0 ? 0.1 : -0.1;
    handleZoomChange(Number((zoom + delta).toFixed(2)));
  };

  const handleApplyCrop = () => {
    if (!imgMeta) return;
    try {
      const baseScale = Math.max(cfg.stageW / imgMeta.width, cfg.stageH / imgMeta.height);
      const scale = baseScale * zoom;
      const dispW = imgMeta.width * scale;
      const dispH = imgMeta.height * scale;
      const left = (cfg.stageW - dispW) / 2 + offset.x;
      const top = (cfg.stageH - dispH) / 2 + offset.y;

      const canvas = document.createElement('canvas');
      canvas.width = cfg.outW;
      canvas.height = cfg.outH;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, cfg.outW, cfg.outH);

      const ratioX = cfg.outW / cfg.stageW;
      const ratioY = cfg.outH / cfg.stageH;
      ctx.drawImage(
        imgMeta.imgEl,
        left * ratioX,
        top * ratioY,
        dispW * ratioX,
        dispH * ratioY
      );

      const croppedDataUrl = canvas.toDataURL('image/jpeg', 0.9);
      onChange?.(croppedDataUrl);
      closeCropper();
    } catch (err) {
      console.error('Failed to crop image:', err);
      setErrorMsg('Could not crop this image. Please upload a new photo from your device.');
      closeCropper();
    }
  };

  const computeImageStyle = () => {
    if (!imgMeta) return {};
    const baseScale = Math.max(cfg.stageW / imgMeta.width, cfg.stageH / imgMeta.height);
    const scale = baseScale * zoom;
    const dispW = imgMeta.width * scale;
    const dispH = imgMeta.height * scale;
    const left = (cfg.stageW - dispW) / 2 + offset.x;
    const top = (cfg.stageH - dispH) / 2 + offset.y;
    return {
      position: 'absolute',
      left: `${left}px`,
      top: `${top}px`,
      width: `${dispW}px`,
      height: `${dispH}px`,
      maxWidth: 'none',
      userSelect: 'none',
      pointerEvents: 'none',
    };
  };

  return (
    <div style={{ marginBottom: '1rem' }}>
      <label
        style={{
          display: 'block',
          fontSize: '0.75rem',
          fontWeight: 700,
          color: '#334155',
          marginBottom: '0.45rem',
          textTransform: 'uppercase',
          letterSpacing: '0.03em',
        }}
      >
        {resolvedLabel}
      </label>

      <div
        style={{
          display: 'flex',
          flexDirection: cfg.isCircle ? 'row' : 'column',
          alignItems: cfg.isCircle ? 'center' : 'stretch',
          gap: cfg.isCircle ? '1rem' : '0.65rem',
          padding: '0.75rem',
          borderRadius: '0.625rem',
          border: '1px solid #e2e8f0',
          backgroundColor: '#f8fafc',
        }}
      >
        {/* Live Preview (Circle or 4:1 Banner) */}
        {cfg.isCircle ? (
          <div
            style={{
              width: '68px',
              height: '68px',
              borderRadius: '50%',
              overflow: 'hidden',
              border: '2px solid #cbd5e1',
              backgroundColor: '#7B0D1E',
              color: '#ffffff',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '1.15rem',
              flexShrink: 0,
              boxShadow: '0 2px 6px rgba(15, 23, 42, 0.08)',
            }}
          >
            {value ? (
              <img
                src={value}
                alt="Profile preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <span>{String(fallbackText || 'WM').slice(0, 3).toUpperCase()}</span>
            )}
          </div>
        ) : (
          <div
            style={{
              width: '100%',
              aspectRatio: '4 / 1',
              borderRadius: '0.5rem',
              overflow: 'hidden',
              border: '1.5px solid #cbd5e1',
              background: 'linear-gradient(135deg, #7B0D1E 0%, #9e1428 50%, #4a040f 100%)',
              color: 'rgba(255, 255, 255, 0.35)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontWeight: 800,
              fontSize: '0.95rem',
              letterSpacing: '0.08em',
            }}
          >
            {value ? (
              <img
                src={value}
                alt="Cover banner preview"
                style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
              />
            ) : (
              <span>DEFAULT CRIMSON BANNER</span>
            )}
          </div>
        )}

        {/* Upload / Adjust / Remove Actions */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: 1, minWidth: 0 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.42rem 0.85rem',
                borderRadius: '0.45rem',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#0f172a',
                fontSize: '0.8rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              <i
                className={cfg.isCircle ? 'fa-solid fa-camera' : 'fa-solid fa-panorama'}
                style={{ color: '#7B0D1E' }}
                aria-hidden="true"
              ></i>
              <span>{value ? cfg.changeLabel : cfg.uploadLabel}</span>
            </button>

            {value && value.startsWith('data:') && (
              <button
                type="button"
                onClick={() => openCropperWithSrc(value)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                  padding: '0.42rem 0.75rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #e2e8f0',
                  backgroundColor: '#ffffff',
                  color: '#334155',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <i className="fa-solid fa-crop-simple" aria-hidden="true"></i>
                <span>Crop</span>
              </button>
            )}

            {value && (
              <button
                type="button"
                onClick={() => onChange?.('')}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.3rem',
                  padding: '0.42rem 0.7rem',
                  borderRadius: '0.45rem',
                  border: '1px solid #fecdd3',
                  backgroundColor: '#fff1f2',
                  color: '#be123c',
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <i className="fa-solid fa-trash-can" aria-hidden="true"></i>
                <span>Remove</span>
              </button>
            )}
          </div>
          <span style={{ fontSize: '0.72rem', color: '#64748b' }}>
            {cfg.helperText}
          </span>
          {errorMsg && (
            <span style={{ fontSize: '0.74rem', color: '#e11d48', fontWeight: 600 }}>
              {errorMsg}
            </span>
          )}
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        style={{ display: 'none' }}
      />

      {/* Interactive Crop Modal */}
      {rawImageSrc &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-label={cfg.modalTitle}
            onClick={closeCropper}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 100000,
              backgroundColor: 'rgba(15, 23, 42, 0.75)',
              backdropFilter: 'blur(4px)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              style={{
                backgroundColor: '#ffffff',
                borderRadius: '1rem',
                width: '100%',
                maxWidth: cfg.modalMaxWidth,
                padding: '1.25rem 1.35rem',
                boxShadow: '0 24px 48px rgba(15, 23, 42, 0.35)',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '1rem',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                    {cfg.modalTitle}
                  </h3>
                  <p style={{ margin: '0.15rem 0 0', fontSize: '0.76rem', color: '#64748b' }}>
                    Drag to reposition and use the slider to zoom
                  </p>
                </div>
                <button
                  type="button"
                  onClick={closeCropper}
                  aria-label="Close cropper"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '50%',
                    border: 'none',
                    backgroundColor: '#f1f5f9',
                    color: '#475569',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <i className="fa-solid fa-xmark"></i>
                </button>
              </div>

              {/* Crop Viewport */}
              <div style={{ display: 'flex', justifyContent: 'center', overflow: 'hidden' }}>
                <div
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                  onWheel={handleWheel}
                  style={{
                    position: 'relative',
                    width: `${cfg.stageW}px`,
                    height: `${cfg.stageH}px`,
                    maxWidth: '100%',
                    overflow: 'hidden',
                    borderRadius: '0.75rem',
                    backgroundColor: '#0f172a',
                    cursor: isDragging ? 'grabbing' : 'grab',
                    touchAction: 'none',
                    userSelect: 'none',
                  }}
                >
                  {imgMeta && (
                    <img
                      src={rawImageSrc}
                      alt="Crop preview"
                      draggable={false}
                      style={computeImageStyle()}
                    />
                  )}
                  {/* Mask Overlay */}
                  <div
                    style={{
                      position: 'absolute',
                      inset: 0,
                      borderRadius: cfg.isCircle ? '50%' : '0.75rem',
                      boxShadow: cfg.isCircle ? '0 0 0 9999px rgba(15, 23, 42, 0.58)' : 'inset 0 0 0 2px rgba(255, 255, 255, 0.9)',
                      border: cfg.isCircle ? '2.5px solid rgba(255, 255, 255, 0.92)' : '2px solid rgba(255, 255, 255, 0.9)',
                      pointerEvents: 'none',
                    }}
                  />
                </div>
              </div>

              {/* Zoom Slider */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <button
                  type="button"
                  onClick={() => handleZoomChange(Number((zoom - 0.15).toFixed(2)))}
                  aria-label="Zoom out"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <i className="fa-solid fa-minus" style={{ fontSize: '0.7rem' }}></i>
                </button>
                <input
                  type="range"
                  min="1"
                  max="3"
                  step="0.02"
                  value={zoom}
                  onChange={(e) => handleZoomChange(e.target.value)}
                  aria-label="Zoom level"
                  style={{ flex: 1, accentColor: '#7B0D1E', cursor: 'pointer' }}
                />
                <button
                  type="button"
                  onClick={() => handleZoomChange(Number((zoom + 0.15).toFixed(2)))}
                  aria-label="Zoom in"
                  style={{
                    width: '28px',
                    height: '28px',
                    borderRadius: '50%',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#334155',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <i className="fa-solid fa-plus" style={{ fontSize: '0.7rem' }}></i>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setZoom(1);
                    setOffset({ x: 0, y: 0 });
                  }}
                  style={{
                    padding: '0.25rem 0.55rem',
                    borderRadius: '0.35rem',
                    border: '1px solid #e2e8f0',
                    backgroundColor: '#f8fafc',
                    color: '#475569',
                    fontSize: '0.72rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Reset
                </button>
              </div>

              {/* Footer Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', paddingTop: '0.35rem', borderTop: '1px solid #f1f5f9' }}>
                <button
                  type="button"
                  onClick={closeCropper}
                  style={{
                    padding: '0.5rem 1rem',
                    borderRadius: '0.5rem',
                    border: '1px solid #cbd5e1',
                    backgroundColor: '#ffffff',
                    color: '#475569',
                    fontSize: '0.82rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleApplyCrop}
                  style={{
                    padding: '0.5rem 1.15rem',
                    borderRadius: '0.5rem',
                    border: 'none',
                    backgroundColor: '#7B0D1E',
                    color: '#ffffff',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                  }}
                >
                  {cfg.applyLabel}
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}
