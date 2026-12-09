# Per-Event Attendance Geofencing & Map Picker Design

**Date:** 2026-12-09  
**Status:** Approved  
**Scope:** Project (Database Schema + Backend API + Staff Event Composer / Attendance UI + Student/Staff QR Scanner)

---

## 1. Intent & Why

Attendance location checking in CRIMSON currently enforces a single global geofence hardcoded to **WMSU Main Campus** (`6.9135, 122.0615`, 450 m radius) via `DEFAULT_CAMPUS_GEOFENCE` and `CAMPUS_GEOFENCE_*` environment variables. Meanwhile, an event's venue (`event_details.location`) is stored only as free-text (`VARCHAR(255)`).

As a result:
- Off-campus events (convention centers, partner schools, other WMSU campuses, community outreach venues) block legitimate attendees from checking in via QR code.
- Online/virtual events have no per-event way to bypass GPS verification.
- The generic header "Scan QR" flow (`QRCheckInScanner.jsx` at `/student/attendance/check-in/scan` and `/staff/attendance/check-in/scan`) checks the WMSU Main Campus geofence **before opening the camera**, immediately locking out off-campus attendees before the QR code is even scanned.

We need per-event attendance location checking with a relaxed **1 km default radius** that lets organizers easily pick WMSU Main Campus, use their current GPS location, or drag-and-drop a pin on a free map (with place search) styled in CRIMSON's visual language.

---

## 2. Goals, Non-Goals, and Anti-Goals

### Goals
- Allow event organizers (Staff and Admin) to configure an event's attendance location mode when creating or editing an event, and update it from the event's Attendance management view if needed.
- Support four location modes via a clean dropdown:
  1. **WMSU Main Campus** (default — pre-filled WMSU coordinates, 1,000 m radius)
  2. **Use Current Location** (captures organizer's browser GPS coordinates)
  3. **Pick on Map** (interactive drag-and-drop map pin with place search)
  4. **No Location Check** (disables GPS requirement for online/virtual or unrestricted events) *(Designer call — confirm with user)*
- Use a **1,000 m (1 km)** default geofence radius so attendance verification is practical and resilient to indoor/mobile GPS drift.
- Use **Leaflet + OpenStreetMap + Nominatim** so there are **zero API keys**, zero billing accounts, and nothing that expires.
- Style the interactive map picker UI after the user's Grab-style reference (clean light map, translucent radius circle, floating circular back and recenter-GPS buttons, and a crisp white rounded bottom sheet with a full-width pill CTA button) adapted to the **WMSU Crimson** color scheme (`#7B0D1E`).
- Fix `QRCheckInScanner.jsx` and `/api/mypage/attendance/check-in` so geofencing is evaluated against the **specific event's** configuration, including when students open the generic header QR scanner without knowing the event beforehand.
- Preserve backward compatibility: existing events without coordinates default cleanly to WMSU Main Campus (1,000 m radius) unless explicitly updated.

### Non-Goals
- No Google Maps API, Mapbox token, or paid geolocation services.
- No polygon/multi-zone geofences (a single center point + radius circle per event is sufficient).
- No live real-time student tracking or continuous background GPS polling.
- No custom per-event arbitrary radius slider in v1 unless needed (fixed/default 1,000 m keeps creation frictionless; server still stores `geofence_radius_meters` so it can be extended later).

### Anti-Goals
- **Never** require an expiring API key or external paid account to keep maps working.
- **Never** block a student from opening the generic QR scanner camera just because they aren't at WMSU Main Campus.
- **Never** make creating a normal on-campus event slower — "WMSU Main Campus" must remain the zero-click default.

---

## 3. Constraints

- **Stack:** React 19 + Vite (`client/`), Express + PostgreSQL (`server/`), existing `leaflet` is not yet installed in `client/package.json`.
- **Map & Geocoding Fair Use:** OpenStreetMap tile servers and Nominatim are free with no API keys, but Nominatim requests must be debounced / user-triggered (search on Enter or Search button click, not on every keystroke) and include a sensible fallback (manual pan/drop pin always works even if Nominatim fails or doesn't know a local landmark).
- **Two Event Write Paths:** Events are created/updated in both `server/Routes/pageRoutes.js` (staff page posts) and `server/Routes/adminRoutes.js` (admin posts). Both must persist the new location/geofence columns.
- **Three QR Scanner Entry Points:**
  1. **Event-scoped modal** (`MyEvents.jsx`, `StaffMyEvents.jsx`) passes `expectedEventId`.
  2. **Direct-link QR URL** (`/student/attendance/check-in/:token`, `/staff/attendance/check-in/:token`) when a student scans a QR code using their phone's native camera (`params.token` is present, `expectedEventId` is `null`).
  3. **Generic scanner page** (`/student/attendance/check-in/scan`, `/staff/attendance/check-in/scan`) does **not** know the event until the QR token is scanned.
- **Unresolved Workspace Conflicts (Pre-Implementation Note):** Prior `git stash pop` left merge conflict markers in `server/Routes/pageRoutes.js`, `client/src/pages/styles/PortalShell.css`, `client/src/assets/components/AdminLayout.jsx`, and `client/src/assets/components/MyPageManagementLayout.jsx`. Those must be resolved before implementing changes in those files.

---

## 4. Approaches Considered

1. **Option 1 — Dropdown + Drag-and-Drop Map Pin (Leaflet / OpenStreetMap, No Search)**
   - *Pros:* Lightweight, zero API keys, never expires.
   - *Cons:* Organizers have to manually pan/zoom from WMSU to find far-away venues.
2. **Option 2 — Dropdown + Drag-and-Drop Map Pin + Place Search (Leaflet / OpenStreetMap + Nominatim) — CHOSEN**
   - *Pros:* Gives organizers the exact dropdown workflow they asked for, a familiar drag-and-drop map pin with a visible 1 km crimson radius ring, fast place search for off-campus venues, zero API keys, and graceful fallback to manual pin drop if a venue isn't indexed.
   - *Cons:* Adds `leaflet` (~40 KB gzipped) to the client bundle and needs basic error/empty-state handling for Nominatim search.
3. **Option 3 — Dropdown Only (No Embedded Map; Paste Google Maps Link / Coordinates)**
   - *Pros:* Zero new frontend dependencies.
   - *Cons:* Clunky organizer UX requiring switching apps to copy coordinates.

**Decision:** The user selected **Option 2** with the Grab-style map sheet UI adapted to CRIMSON's color palette.

---

## 5. Detailed Design

### 5.1 Data Model (`event_details`)

Add idempotent migration (`server/migrations/005_event_geofence_location.sql`, plus `ensureAttendanceSchema` / `server/database.sql` updates) adding columns to `event_details`:

| Column | Type | Default | Notes |
|---|---|---|---|
| `geofence_mode` | `VARCHAR(32) NOT NULL` | `'wmsu_main'` | Allowed values: `'wmsu_main'`, `'current_location'`, `'custom_pin'`, `'disabled'` |
| `geofence_lat` | `DOUBLE PRECISION` | `NULL` | Required when mode is `'current_location'` or `'custom_pin'` (`-90..90`). For `'wmsu_main'`, falls back to global WMSU default lat. |
| `geofence_lng` | `DOUBLE PRECISION` | `NULL` | Required when mode is `'current_location'` or `'custom_pin'` (`-180..180`). For `'wmsu_main'`, falls back to global WMSU default lng. |
| `geofence_radius_meters` | `INTEGER` | `NULL` | Nullable; when `NULL`, inherits `globalConfig.radiusMeters` (default `1000` m, overridable by `CAMPUS_GEOFENCE_RADIUS_METERS`). When non-null, `CHECK (geofence_radius_meters > 0 AND geofence_radius_meters <= 50000)`. |
| `geofence_label` | `VARCHAR(255)` | `NULL` | Optional human-readable pin label (e.g., `"KCC Mall de Zamboanga"` or `"WMSU Main Campus"`), used in check-in feedback messages; falls back to `event_details.location` or `'WMSU Main Campus'`. |

**Global Default Update:**
- Update `DEFAULT_CAMPUS_GEOFENCE.radiusMeters` in `server/utils/attendanceHelper.js` and `client/src/utils/attendanceUtils.js` from `450` to `1000` (still overridable by `CAMPUS_GEOFENCE_RADIUS_METERS` env var).

### 5.2 Backend Geofence Resolution & API

1. **Helper (`server/utils/attendanceHelper.js`):**
   - Add `resolveEventGeofenceConfig(eventRow, globalConfig = getCampusGeofenceConfig())`:
     - If `!globalConfig.enabled` (global kill-switch env var is `false`) → `{ enabled: false, ... }`.
     - If `eventRow.geofence_mode === 'disabled'` → `{ enabled: false, mode: 'disabled', campusName: label, radiusMeters: 1000 }`.
     - If `eventRow.geofence_mode` is `'current_location'` or `'custom_pin'` and valid `geofence_lat`/`geofence_lng` exist → `{ enabled: true, mode, campusName: label, lat: geofence_lat, lng: geofence_lng, radiusMeters: geofence_radius_meters || 1000 }`.
     - Otherwise (`'wmsu_main'` or legacy rows with `NULL` coordinates) → `{ enabled: true, mode: 'wmsu_main', campusName: globalConfig.campusName, lat: globalConfig.lat, lng: globalConfig.lng, radiusMeters: eventRow?.geofence_radius_meters || globalConfig.radiusMeters }`.
   - Validate incoming event geofence payloads in a shared helper `validateEventGeofenceInput(body)` used by both `pageRoutes.js` and `adminRoutes.js` (ensuring `'current_location'` / `'custom_pin'` include valid finite `lat`/`lng`).

2. **Endpoints (`server/Routes/mypageAttendance.js`):**
   - `GET /api/mypage/attendance/geofence-config` — accepts optional query params `?eventId=<post_id>` or `?token=<qr_token>`:
     - When `eventId` is provided, loads `event_details` for that event and returns `resolveEventGeofenceConfig(eventRow)`.
     - When `token` is provided (direct-link QR URL), resolves the `event_attendance_sessions` row by `qr_token` joined to `event_details` and returns `resolveEventGeofenceConfig(eventRow)`.
     - When omitted, returns global campus defaults (with `scope: 'global'`).
   - `POST /api/mypage/attendance/check-in` (`processQrCheckIn`):
     - Joins `event_details` when loading the session by `qr_token`.
     - Evaluates coordinates against `resolveEventGeofenceConfig(eventRow, geofenceConfig)`.
     - Error message on `OUTSIDE_GEOFENCE` names the event's venue/geofence label (e.g., `"You must be within 1 km of KCC Mall de Zamboanga to record attendance."`) and returns `{ code: 'OUTSIDE_GEOFENCE', distanceMeters, radiusMeters, venueName }`.
   - `PATCH /api/mypage/attendance/events/:eventId/geofence` (Staff/Admin authorized for the event):
     - Allows organizers to update an existing event's attendance geofence (mode, lat, lng, label) directly from the Attendance management screen without having to re-submit the whole post.

3. **Event Create/Edit Routes (`server/Routes/pageRoutes.js` & `server/Routes/adminRoutes.js`):**
   - Accept optional `geofence_mode`, `geofence_lat`, `geofence_lng`, `geofence_radius_meters`, `geofence_label` when creating or updating an `event` post, defaulting safely to `wmsu_main` / `1000` when omitted.
   - Return these fields in event detail/edit queries so editing an event preserves its configured pin.

### 5.3 Frontend UI Design

#### A. Reusable Event Geofence Field (`EventGeofenceField.jsx`)
Extract a shared `EventGeofenceField.jsx` component and mount it directly below the existing **Venue** text input (`location`) in both Staff's `PostComposerModal.jsx` and Admin's event create/edit modal in `client/src/pages/Admin/ContentFeed.jsx` (as well as the Attendance tab in `MyPageEventParticipants.jsx`):
- **Dropdown** with 4 options:
  1. `WMSU Main Campus (1 km radius)` — default
  2. `Use Current Location (1 km radius)` — immediately requests browser GPS, displays resolved coordinates + a `"View / Adjust on Map"` button
  3. `Pick on Map (Drag & Drop Pin)` — opens the Map Picker Modal
  4. `No Location Check (Online / Unrestricted)` — disables GPS requirement for this event
- **Compact Status Pill** below the dropdown showing the active setting (e.g., `"WMSU Main Campus • 1.0 km radius"` or `"Custom Pin: 6.9214, 122.0790 • 1.0 km radius"` with a quick `"Edit Pin"` button).

#### B. Grab-Style Map Picker Modal (`EventLocationMapModal.jsx`)
Modeled directly on the user's uploaded reference image, adapted to CRIMSON's color palette:
- **Layout:** Centered modal on desktop (`max-width: 480px`, `border-radius: 20px`, overflow hidden) and near-fullscreen sheet on mobile (`100vw`, `max-height: 92vh`).
- **Top Map Area (`~55–60%` height):**
  - Clean light OpenStreetMap / CartoDB Voyager light tiles via Leaflet (`leaflet` CSS + JS).
  - **Translucent 1 km Radius Circle:** Fill `rgba(123, 13, 30, 0.16)`, stroke `#7B0D1E` (1.5–2 px), centered on the draggable crimson map pin.
  - **Draggable Crimson Pin:** Custom SVG pin in `#7B0D1E` with white center dot and subtle drop shadow; clicking anywhere on the map also moves the pin smoothly, and dragging updates the 1 km circle in real time.
  - **Floating Top Controls:**
    - Circular white back/close button (`←`) on top-left (`#ffffff`, `box-shadow: 0 2px 8px rgba(15,23,42,0.16)`, `#0f172a` icon).
    - Floating rounded search bar beside it (`"Search place in Zamboanga..."`) that queries Nominatim on Enter/button click, showing up to 5 clickable results that fly the map + pin to that location.
  - **Floating Bottom-Right Recenter Button:**
    - Circular white target/crosshair button (`Crosshair` / `LocateFixed` from `lucide-react`) that jumps the pin to the organizer's current GPS location.
- **Bottom White Rounded Card/Sheet:**
  - Clean white background (`#ffffff`), subtle top border/shadow.
  - **Title row:** Small crimson map-pin icon (`#7B0D1E`) + bold venue/place name (`#0f172a`, e.g., `"KCC Mall de Zamboanga"` or `"Selected Event Location"`).
  - **Subtitle:** Secondary gray (`#475569`) explanatory line: `"Attendees within 1 km of this pin can check in."` (or reverse-geocoded street/area summary if available).
  - **Metadata row:** Crimson accent text (`#7B0D1E`, font-weight 600): `1.0 km radius • 6.9135, 122.0615` (plus distance from organizer's current GPS if known, e.g., `2.4 km away`).
  - **Action Footer:**
    - Left: Circular soft-gray cancel button (`#f1f5f9`, `×` icon in `#0f172a`).
    - Right: Full-width pill-shaped **WMSU Crimson** CTA button (`background: linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)`, `#ffffff` text, `border-radius: 9999px`) labeled `"Confirm Location"` with a small `Navigation` / `MapPin` icon.

#### C. QR Check-In Scanner Flow (`QRCheckInScanner.jsx`)
- **Event-Scoped Mode (`expectedEventId` is present, e.g., from My Events) & Direct-Link Mode (`params.token` is present, e.g., native camera scan):**
  - Calls `GET /api/mypage/attendance/geofence-config?eventId=<expectedEventId>` (or `?token=<token>` for direct-link mode).
  - If that event has `enabled === false` (`No Location Check`), skips GPS entirely and proceeds directly to scanning / check-in.
  - Otherwise, checks GPS against **that event's** pin and 1 km radius (and displays that event's venue name instead of hardcoding `"WMSU Main Campus"`).
- **Generic Header Scanner Mode (`expectedEventId` is null, e.g., `/student/attendance/check-in/scan`):**
  - **Does NOT block the camera before scanning.**
  - Requests the user's GPS coordinates in the background (non-blocking) while allowing the camera to open and scan the QR code immediately.
  - Upon scanning a QR code, sends `{ token, latitude, longitude }` (or `null` if GPS wasn't ready/denied) to `POST /api/mypage/attendance/check-in`.
  - If the scanned event has `No Location Check`, check-in succeeds even without GPS.
  - If the scanned event requires GPS and coordinates are missing or outside the event's 1 km radius, displays a clear error naming the event's venue and distance (with a one-tap `"Retry Location Check"` button).

---

## 6. Designer Calls (For Your Review)

These are sensible calls made on details we didn't explicitly discuss—please flag any you'd like changed:
1. **Included "No Location Check (Online / Unrestricted)"** as a 4th option in the dropdown so online/virtual events work cleanly.
2. **Kept the default radius at 1,000 m (1 km)** without adding a custom radius slider to the event form to keep creation fast (the database still stores `geofence_radius_meters` so a slider can be added later if needed).
3. **Allowed updating the attendance location from the Attendance management tab** (`PATCH /api/mypage/attendance/events/:eventId/geofence`) in addition to event creation/editing, in case staff wants to tap "Use Current Location" when arriving on-site.
4. **Nominatim search triggers on Enter / Search button** (not per-keystroke) to stay well within OpenStreetMap's free fair-use guidelines.
5. **Direct-link QR URLs (`/attendance/check-in/:token`)** resolve the event's geofence via `?token=` before requesting GPS so `No Location Check` events never trigger an unnecessary location prompt.
6. **Admin's event modal (`Admin/ContentFeed.jsx`) shares the same `EventGeofenceField` component** as Staff's `PostComposerModal.jsx` so both roles get the exact same dropdown and map picker.
7. **`geofence_radius_meters` is nullable** (`NULL` = inherit global `CAMPUS_GEOFENCE_RADIUS_METERS`, which defaults to `1000` m) so the env var override continues to work cleanly for WMSU Main Campus and legacy events.

---

## 7. What's Left to the Builder

- Exact Leaflet tile layer URL choice (standard OSM or CartoDB Positron/Voyager light tiles — whichever matches the clean light look best and loads reliably).
- Exact reverse-geocoding behavior when dragging the pin (optional nice-to-have; displaying coordinates + user's typed Venue name is a safe fallback).
- Unit & integration tests covering `resolveEventGeofenceConfig`, `processQrCheckIn` with all 4 geofence modes, and generic-scanner non-blocking behavior.
- Resolving the 4 pre-existing `git stash pop` conflict files before editing `pageRoutes.js` / `PortalShell.css`.
