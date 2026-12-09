import React, { useState } from 'react';
import { Globe, MapPin } from 'lucide-react';
import {
  DEFAULT_CAMPUS_GEOFENCE,
  formatGeofenceSummary,
  normalizeEventGeofenceValue,
} from '../../utils/attendanceUtils';
import EventLocationMapModal from './EventLocationMapModal';
import './EventLocationMapModal.css';

export default function EventGeofenceField({
  value,
  venueName = '',
  onChange,
  disabled = false,
}) {
  const normalized = normalizeEventGeofenceValue(value);
  const [mapOpen, setMapOpen] = useState(false);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState('');

  const captureCurrentLocation = () => {
    if (!navigator.geolocation) {
      setGpsError('Geolocation is not supported in this browser. Use "Pick on Map" instead.');
      return;
    }
    setLocating(true);
    setGpsError('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        onChange?.({
          geofence_mode: 'current_location',
          geofence_lat: Number(pos.coords.latitude.toFixed(6)),
          geofence_lng: Number(pos.coords.longitude.toFixed(6)),
          geofence_radius_meters: normalized.geofence_radius_meters,
          geofence_label: venueName?.trim() || 'Current Event Location',
        });
      },
      (err) => {
        setLocating(false);
        setGpsError(
          err?.code === 1
            ? 'Location access was denied. You can choose "Pick on Map" to drop a pin manually.'
            : 'Unable to detect your GPS location. Try again or choose "Pick on Map".'
        );
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  };

  const handleModeChange = (nextMode) => {
    setGpsError('');
    if (nextMode === 'wmsu_main') {
      onChange?.({
        geofence_mode: 'wmsu_main',
        geofence_lat: null,
        geofence_lng: null,
        geofence_radius_meters: null,
        geofence_label: null,
      });
      return;
    }
    if (nextMode === 'disabled') {
      onChange?.({
        geofence_mode: 'disabled',
        geofence_lat: null,
        geofence_lng: null,
        geofence_radius_meters: null,
        geofence_label: venueName?.trim() || 'Online / Unrestricted',
      });
      return;
    }
    if (nextMode === 'current_location') {
      onChange?.({
        geofence_mode: 'current_location',
        geofence_lat: normalized.geofence_lat,
        geofence_lng: normalized.geofence_lng,
        geofence_radius_meters: normalized.geofence_radius_meters,
        geofence_label: venueName?.trim() || normalized.geofence_label || 'Current Event Location',
      });
      captureCurrentLocation();
      return;
    }
    if (nextMode === 'custom_pin') {
      onChange?.({
        geofence_mode: 'custom_pin',
        geofence_lat: normalized.geofence_lat,
        geofence_lng: normalized.geofence_lng,
        geofence_radius_meters: normalized.geofence_radius_meters,
        geofence_label: normalized.geofence_label || venueName?.trim() || null,
      });
      setMapOpen(true);
    }
  };

  const isDisabledMode = normalized.geofence_mode === 'disabled';
  const needsPin =
    normalized.geofence_mode === 'custom_pin' || normalized.geofence_mode === 'current_location';

  return (
    <div className="egf-wrapper">
      <select
        className="egf-select"
        value={normalized.geofence_mode}
        disabled={disabled || locating}
        onChange={(e) => handleModeChange(e.target.value)}
        aria-label="Attendance Location Check"
      >
        <option value="wmsu_main">WMSU Main Campus (1 km radius)</option>
        <option value="current_location">Set event location to current location (1 km radius)</option>
        <option value="custom_pin">Pick on Map (Drag &amp; Drop Pin)</option>
        <option value="disabled">No Location Check (Online / Unrestricted)</option>
      </select>

      <div className={`egf-status-row ${isDisabledMode ? 'egf-status-row--disabled' : ''}`}>
        <span className="egf-status-text">
          {isDisabledMode ? <Globe size={13} /> : <MapPin size={13} />}
          <span>
            {locating ? 'Detecting current GPS location...' : formatGeofenceSummary(normalized, venueName)}
          </span>
        </span>

        {needsPin && !disabled && (
          <div style={{ display: 'inline-flex', gap: '0.35rem' }}>
            {normalized.geofence_mode === 'current_location' && (
              <button
                type="button"
                className="egf-action-btn"
                onClick={captureCurrentLocation}
                disabled={locating}
              >
                Refresh GPS
              </button>
            )}
            <button
              type="button"
              className="egf-action-btn"
              onClick={() => setMapOpen(true)}
            >
              {normalized.geofence_lat !== null ? 'Adjust on Map' : 'Open Map'}
            </button>
          </div>
        )}
      </div>

      {gpsError && <div className="egf-error">{gpsError}</div>}

      <EventLocationMapModal
        isOpen={mapOpen}
        initialLat={normalized.geofence_lat ?? DEFAULT_CAMPUS_GEOFENCE.lat}
        initialLng={normalized.geofence_lng ?? DEFAULT_CAMPUS_GEOFENCE.lng}
        initialLabel={normalized.geofence_label || venueName?.trim() || DEFAULT_CAMPUS_GEOFENCE.campusName}
        radiusMeters={normalized.geofence_radius_meters || DEFAULT_CAMPUS_GEOFENCE.radiusMeters}
        onClose={() => setMapOpen(false)}
        onConfirm={({ lat, lng, label }) => {
          onChange?.({
            geofence_mode: 'custom_pin',
            geofence_lat: lat,
            geofence_lng: lng,
            geofence_radius_meters: normalized.geofence_radius_meters,
            geofence_label: label || venueName?.trim() || 'Custom Event Location',
          });
          setMapOpen(false);
        }}
      />
    </div>
  );
}
