import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import { ArrowLeft, LocateFixed, MapPin, Navigation, Search, X } from 'lucide-react';
import {
  DEFAULT_CAMPUS_GEOFENCE,
  calculateClientDistanceMeters,
  parseNominatimResults,
} from '../../utils/attendanceUtils';
import './EventLocationMapModal.css';

function createCrimsonPinIcon() {
  return L.divIcon({
    className: 'elm-crimson-pin',
    html: `<svg width="34" height="44" viewBox="0 0 34 44" fill="none" xmlns="http://www.w3.org/2000/svg" style="filter: drop-shadow(0 4px 6px rgba(123,13,30,0.35));">
      <path d="M17 2C8.71573 2 2 8.71573 2 17C2 28.25 17 42 17 42C17 42 32 28.25 32 17C32 8.71573 25.2843 2 17 2Z" fill="#7B0D1E" stroke="#ffffff" stroke-width="2.5"/>
      <circle cx="17" cy="17" r="5.5" fill="#ffffff"/>
    </svg>`,
    iconSize: [34, 44],
    iconAnchor: [17, 42],
  });
}

export default function EventLocationMapModal({
  isOpen,
  initialLat = null,
  initialLng = null,
  initialLabel = '',
  radiusMeters = DEFAULT_CAMPUS_GEOFENCE.radiusMeters,
  onConfirm,
  onClose,
}) {
  const startLat =
    typeof initialLat === 'number' && Number.isFinite(initialLat)
      ? initialLat
      : DEFAULT_CAMPUS_GEOFENCE.lat;
  const startLng =
    typeof initialLng === 'number' && Number.isFinite(initialLng)
      ? initialLng
      : DEFAULT_CAMPUS_GEOFENCE.lng;

  const [pinCoords, setPinCoords] = useState({ lat: startLat, lng: startLng });
  const [pinLabel, setPinLabel] = useState(initialLabel || DEFAULT_CAMPUS_GEOFENCE.campusName);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchNote, setSearchNote] = useState('');
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');
  const [userCoords, setUserCoords] = useState(null);

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const markerRef = useRef(null);
  const circleRef = useRef(null);

  useEffect(() => {
    if (!isOpen) return;
    setPinCoords({ lat: startLat, lng: startLng });
    setPinLabel(initialLabel || DEFAULT_CAMPUS_GEOFENCE.campusName);
    setSearchQuery('');
    setSearchResults([]);
    setSearchNote('');
    setGpsError('');
  }, [isOpen, startLat, startLng, initialLabel]);

  useEffect(() => {
    if (!isOpen || !mapContainerRef.current) return undefined;

    const map = L.map(mapContainerRef.current, {
      center: [startLat, startLng],
      zoom: 14,
      zoomControl: false,
      attributionControl: true,
    });

    L.tileLayer('https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png', {
      attribution: '&copy; OpenStreetMap contributors &copy; CARTO',
      maxZoom: 19,
    }).addTo(map);

    const circle = L.circle([startLat, startLng], {
      radius: radiusMeters || DEFAULT_CAMPUS_GEOFENCE.radiusMeters,
      color: '#7B0D1E',
      weight: 2,
      fillColor: '#7B0D1E',
      fillOpacity: 0.16,
    }).addTo(map);

    const marker = L.marker([startLat, startLng], {
      draggable: true,
      icon: createCrimsonPinIcon(),
    }).addTo(map);

    const updatePin = (lat, lng, nextLabel) => {
      const roundedLat = Number(lat.toFixed(6));
      const roundedLng = Number(lng.toFixed(6));
      marker.setLatLng([roundedLat, roundedLng]);
      circle.setLatLng([roundedLat, roundedLng]);
      setPinCoords({ lat: roundedLat, lng: roundedLng });
      if (nextLabel) {
        setPinLabel(nextLabel);
      } else {
        setPinLabel((prev) =>
          !prev || prev === DEFAULT_CAMPUS_GEOFENCE.campusName
            ? initialLabel || 'Custom Event Location'
            : prev
        );
      }
    };

    marker.on('drag', (e) => {
      const pos = e.target.getLatLng();
      circle.setLatLng(pos);
    });

    marker.on('dragend', (e) => {
      const pos = e.target.getLatLng();
      updatePin(pos.lat, pos.lng);
    });

    map.on('click', (e) => {
      updatePin(e.latlng.lat, e.latlng.lng);
      setSearchResults([]);
    });

    mapRef.current = map;
    markerRef.current = marker;
    circleRef.current = circle;

    const resizeTimer = setTimeout(() => {
      map.invalidateSize();
    }, 120);

    return () => {
      clearTimeout(resizeTimer);
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      circleRef.current = null;
    };
  }, [isOpen, startLat, startLng, radiusMeters, initialLabel]);

  if (!isOpen) return null;

  const moveMapPin = (lat, lng, label) => {
    const roundedLat = Number(lat.toFixed(6));
    const roundedLng = Number(lng.toFixed(6));
    setPinCoords({ lat: roundedLat, lng: roundedLng });
    if (label) setPinLabel(label);
    if (markerRef.current && circleRef.current && mapRef.current) {
      markerRef.current.setLatLng([roundedLat, roundedLng]);
      circleRef.current.setLatLng([roundedLat, roundedLng]);
      mapRef.current.setView([roundedLat, roundedLng], 15, { animate: true });
    }
  };

  const handleSearch = async (e) => {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setSearchNote('');
    setSearchResults([]);
    try {
      const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ph&q=${encodeURIComponent(q)}`;
      const res = await fetch(url, {
        headers: { Accept: 'application/json' },
      });
      if (!res.ok) {
        setSearchNote('Search is temporarily busy. Drag or tap the map to drop your pin.');
        return;
      }
      const data = await res.json();
      const parsed = parseNominatimResults(data);
      if (parsed.length === 0) {
        setSearchNote('No matching place found. You can pan and tap the map to place the pin manually.');
      } else {
        setSearchResults(parsed);
      }
    } catch {
      setSearchNote('Could not reach place search. Drag or tap the map to set the pin manually.');
    } finally {
      setSearching(false);
    }
  };

  const handleUseCurrentGps = () => {
    if (!navigator.geolocation) {
      setGpsError('Location services are not supported in this browser.');
      return;
    }
    setLocating(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const lat = pos.coords.latitude;
        const lng = pos.coords.longitude;
        setUserCoords({ lat, lng });
        moveMapPin(lat, lng, initialLabel && initialLabel !== DEFAULT_CAMPUS_GEOFENCE.campusName ? initialLabel : 'Current Location');
        setLocating(false);
      },
      (err) => {
        setLocating(false);
        setGpsError(
          err?.code === 1
            ? 'Location permission denied. Drag the pin on the map instead.'
            : 'Unable to read GPS right now. Drag the pin on the map instead.'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const effectiveRadius = radiusMeters || DEFAULT_CAMPUS_GEOFENCE.radiusMeters;
  const radiusKmText =
    effectiveRadius >= 1000
      ? `${(effectiveRadius / 1000).toFixed(1).replace(/\.0$/, '')} km`
      : `${effectiveRadius} m`;

  const distanceFromUser = userCoords
    ? calculateClientDistanceMeters(userCoords.lat, userCoords.lng, pinCoords.lat, pinCoords.lng)
    : null;

  const modalContent = (
    <div
      className="elm-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Pick event attendance location"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
    >
      <div className="elm-sheet">
        <div className="elm-map-stage">
          <div ref={mapContainerRef} className="elm-leaflet-canvas" />

          <div className="elm-top-overlay">
            <button
              type="button"
              className="elm-icon-circle"
              onClick={onClose}
              aria-label="Close map picker"
            >
              <ArrowLeft size={18} />
            </button>

            <div className="elm-search-wrap">
              <div className="elm-search-form" role="search">
                <input
                  type="text"
                  className="elm-search-input"
                  placeholder="Search venue or landmark..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      e.stopPropagation();
                      handleSearch();
                    }
                  }}
                />
                <button
                  type="button"
                  className="elm-search-btn"
                  disabled={searching}
                  onClick={handleSearch}
                  aria-label="Search place"
                >
                  <Search size={14} />
                </button>
              </div>

              {searchResults.length > 0 && (
                <div className="elm-search-results">
                  {searchResults.map((item) => (
                    <button
                      key={item.id}
                      type="button"
                      className="elm-search-result-btn"
                      onClick={() => {
                        moveMapPin(item.lat, item.lng, item.label);
                        setSearchResults([]);
                        setSearchQuery(item.label);
                      }}
                    >
                      <span className="elm-search-result-title">{item.label}</span>
                      {item.sublabel && (
                        <span className="elm-search-result-sub">{item.sublabel}</span>
                      )}
                    </button>
                  ))}
                </div>
              )}

              {searchNote && <div className="elm-search-note">{searchNote}</div>}
            </div>
          </div>

          <div className="elm-hint-pill">Tap map or drag pin</div>

          <button
            type="button"
            className="elm-icon-circle elm-recenter-btn"
            onClick={handleUseCurrentGps}
            disabled={locating}
            title="Use my current location"
            aria-label="Use my current location"
          >
            <LocateFixed size={18} />
          </button>
        </div>

        <div className="elm-bottom-card">
          <div className="elm-title-row">
            <span className="elm-title-icon">
              <MapPin size={15} />
            </span>
            <h3 className="elm-title">{pinLabel || 'Selected Event Location'}</h3>
          </div>

          <p className="elm-subtitle">
            Attendees within {radiusKmText} of this pin can check in via QR code.
          </p>

          <div className="elm-meta-line">
            <span>{radiusKmText} radius</span>
            <span className="elm-meta-sep">•</span>
            <span className="elm-meta-coords">
              {pinCoords.lat.toFixed(4)}, {pinCoords.lng.toFixed(4)}
            </span>
            {distanceFromUser !== null && (
              <>
                <span className="elm-meta-sep">•</span>
                <span>
                  {distanceFromUser >= 1000
                    ? `${(distanceFromUser / 1000).toFixed(1)} km away`
                    : `${distanceFromUser} m away`}
                </span>
              </>
            )}
          </div>

          {gpsError && <p className="elm-gps-error">{gpsError}</p>}

          <div className="elm-footer">
            <button
              type="button"
              className="elm-cancel-btn"
              onClick={onClose}
              aria-label="Cancel"
            >
              <X size={19} />
            </button>
            <button
              type="button"
              className="elm-confirm-btn"
              onClick={() =>
                onConfirm?.({
                  lat: pinCoords.lat,
                  lng: pinCoords.lng,
                  label: pinLabel || initialLabel || 'Custom Event Location',
                })
              }
            >
              <Navigation size={15} />
              <span>Confirm Location</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent;
}
