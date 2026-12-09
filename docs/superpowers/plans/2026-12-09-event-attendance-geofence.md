# Per-Event Attendance Geofencing & Map Picker Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Replace the hardcoded WMSU-only attendance geofence with per-event location checking (1 km default radius), a 4-option organizer dropdown, a free Leaflet/OpenStreetMap Grab-style crimson map picker with Nominatim search, and non-blocking generic QR scanning.

**Architecture:** Store per-event geofence settings (`geofence_mode`, `geofence_lat`, `geofence_lng`, `geofence_radius_meters`, `geofence_label`) on `event_details`, resolve them through a shared server helper (`resolveEventGeofenceConfig`), expose them via `GET /api/mypage/attendance/geofence-config` (`?eventId=` / `?token=`) and `PATCH /api/mypage/attendance/events/:eventId/geofence`, and wire a reusable `EventGeofenceField` + `EventLocationMapModal` into Staff/Admin event forms and the Attendance tab while updating `QRCheckInScanner.jsx` for all three entry points.

**Tech Stack:** React 19, Vite 8, `leaflet` + OpenStreetMap tiles + Nominatim geocoding (no API key), Express 5, PostgreSQL (`pg`), Node built-in test runner (`node --test`).

**Spec:** [docs/superpowers/specs/2026-12-09-event-attendance-geofence-design.md](file:///c:/Users/User/Desktop/RS/docs/superpowers/specs/2026-12-09-event-attendance-geofence-design.md)

## Global Constraints

- Zero API keys or paid map services: use `leaflet` + OpenStreetMap/CartoDB light tiles + Nominatim search only.
- Nominatim search must trigger only on explicit Enter key or Search button click (never on every keystroke) and gracefully fall back to manual pin dragging on failure/empty results.
- Default geofence radius is `1000` meters (1 km), overridable globally by `CAMPUS_GEOFENCE_RADIUS_METERS` when `event_details.geofence_radius_meters` is `NULL`.
- WMSU Crimson visual tokens for the map picker: primary `#7B0D1E`, gradient `linear-gradient(135deg, #9f1239 0%, #7B0D1E 100%)`, 1 km circle fill `rgba(123, 13, 30, 0.16)`, stroke `#7B0D1E`, white card `#ffffff`, dark text `#0f172a`, muted text `#475569`.
- Backward compatibility: existing/legacy events with `geofence_mode = 'wmsu_main'` or `NULL` coordinates continue to enforce WMSU Main Campus (1 km radius) without manual migration.
- Never block opening the generic header QR scanner camera (`/student/attendance/check-in/scan`, `/staff/attendance/check-in/scan`) before scanning the QR code.

## Review Focus

1. **Null/blank/out-of-range coordinates submitted with `current_location` or `custom_pin`:** `validateEventGeofenceInput` must reject with HTTP 400 and a clear message instead of silently falling back or storing `NaN`. (Pinned by Task 2 & Task 3 tests.)
2. **Global `CAMPUS_GEOFENCE_ENABLED=false` kill-switch vs. per-event `custom_pin`:** When the global env kill-switch is `false`, `resolveEventGeofenceConfig` must disable geofencing even for `custom_pin` events; when `true`, per-event `disabled` must skip GPS without requiring coordinates. (Pinned by Task 2 & Task 3 tests.)
3. **Unknown or malformed `?token=` / `?eventId=` on `GET /api/mypage/attendance/geofence-config`:** Must safely fall back to global config or return 400/404 cleanly without crashing `QRCheckInScanner.jsx`. (Pinned by Task 3 tests.)
4. **Generic scanner (`/scan`) when user denies browser GPS permission:** Camera must still open and scan; if the scanned event is `disabled` (`No Location Check`), check-in succeeds; if the event requires GPS, server returns `400 LOCATION_REQUIRED` and UI shows venue-specific error with Retry. (Pinned by Task 3 & Task 6 verification.)
5. **Nominatim search returns HTTP error, timeout, or non-JSON / malformed lat-lng:** `parseNominatimResults` must safely return `[]` and keep the map interactive so the organizer can still drag/click the pin manually. (Pinned by Task 4 tests.)

---

## File Structure

- **Create:**
  - `server/migrations/005_event_geofence_location.sql` — idempotent SQL adding geofence columns and check constraints to `event_details`.
  - `client/src/assets/components/EventLocationMapModal.jsx` — Grab-style crimson Leaflet map picker modal with draggable pin, 1 km radius circle, Nominatim search bar, recenter GPS button, and white bottom sheet.
  - `client/src/assets/components/EventLocationMapModal.css` — scoped styles for the map picker modal and mobile bottom-sheet responsiveness.
  - `client/src/assets/components/EventGeofenceField.jsx` — reusable 4-option dropdown (`WMSU Main Campus`, `Use Current Location`, `Pick on Map`, `No Location Check`) + status pill + modal trigger.
- **Modify:**
  - `client/package.json` — add `leaflet` dependency.
  - `server/database.sql` — mirror new `event_details` columns in base schema.
  - `server/utils/attendanceHelper.js` — update default radius to `1000`, extend `ensureAttendanceSchema`, add `EVENT_GEOFENCE_MODES`, `validateEventGeofenceInput`, and `resolveEventGeofenceConfig`.
  - `server/Routes/mypageAttendance.js` — update `/geofence-config` (`?eventId=`, `?token=`), update `processQrCheckIn` to resolve per-event geofence, add `PATCH /events/:eventId/geofence`, include geofence fields in `GET /events` and `GET /events/:eventId`.
  - `server/Routes/pageRoutes.js` — validate, persist, and return event geofence fields on create/edit/fetch.
  - `server/Routes/adminRoutes.js` — validate, persist, and return event geofence fields on create/edit/fetch.
  - `client/src/utils/attendanceUtils.js` — update `DEFAULT_CAMPUS_GEOFENCE.radiusMeters` to `1000`, add `formatGeofenceSummary`, `parseNominatimResults`, `normalizeEventGeofenceValue`.
  - `client/src/assets/components/PostComposerModal.jsx` — integrate `EventGeofenceField` for Staff event create/edit.
  - `client/src/pages/Staff/MyPageDashboard/MyPageDashboard.jsx` — integrate `EventGeofenceField` in inline event composer.
  - `client/src/pages/Admin/ContentFeed.jsx` — integrate `EventGeofenceField` in Admin event create/edit modal (if present) and display geofence badge in detail view.
  - `client/src/pages/Staff/MyPageDashboard/MyPageEventParticipants.jsx` — add quick attendance location display + edit control calling `PATCH /api/mypage/attendance/events/:eventId/geofence`.
  - `client/src/assets/components/QRCheckInScanner.jsx` — support event-scoped (`?eventId=`), direct-link (`?token=`), and non-blocking generic `/scan` mode with venue-aware messaging.
- **Test:**
  - `server/tests/attendanceHelper.test.js`
  - `server/tests/attendanceCheckIn.test.js`
  - `client/src/utils/attendanceUtils.test.js`

---

### Task 1: Resolve Pre-Existing Stash Conflicts & Install `leaflet`

**Files:**
- Modify: `server/Routes/pageRoutes.js`, `client/src/pages/styles/PortalShell.css`, `client/src/assets/components/AdminLayout.jsx`, `client/src/assets/components/MyPageManagementLayout.jsx`
- Modify: `client/package.json`, `client/package-lock.json`

**Interfaces:**
- Consumes: none
- Produces: clean git working tree with zero conflict markers; `leaflet` installed in `client/node_modules`.

- [ ] **Step 1: Inspect and resolve conflict markers in the 4 unmerged files**

Inspect every `<<<<<<<` block in `server/Routes/pageRoutes.js`, `client/src/pages/styles/PortalShell.css`, `client/src/assets/components/AdminLayout.jsx`, and `client/src/assets/components/MyPageManagementLayout.jsx`. Preserve upstream `origin/main` features (including sidebar/turnover/settings changes) while keeping any intentional local fixes, then remove all conflict markers.

- [ ] **Step 2: Verify zero conflict markers remain**

Run: `git grep -n "<<<<<<<\|=======\|>>>>>>>" -- client/ server/`
Expected: Exit code 1 (no matches).

- [ ] **Step 3: Install `leaflet` in `client/`**

Run: `npm --prefix client install leaflet`
Expected: `leaflet` added to `client/package.json` dependencies without errors.

- [ ] **Step 4: Run baseline tests and client build**

Run: `node --test server/tests/attendanceHelper.test.js server/tests/attendanceCheckIn.test.js client/src/utils/attendanceUtils.test.js`
Expected: 18 pass, 0 fail.

Run: `npm --prefix client run build`
Expected: Vite production build succeeds with exit code 0.

- [ ] **Step 5: Stage resolved files and commit**

```bash
git add server/Routes/pageRoutes.js client/src/pages/styles/PortalShell.css client/src/assets/components/AdminLayout.jsx client/src/assets/components/MyPageManagementLayout.jsx client/package.json client/package-lock.json
git commit -m "chore: resolve stash merge conflicts and install leaflet"
```

---

### Task 2: Database Migration & Server Geofence Helpers

**Files:**
- Create: `server/migrations/005_event_geofence_location.sql`
- Modify: `server/database.sql:251-260`
- Modify: `server/utils/attendanceHelper.js:3-148,365-380`
- Test: `server/tests/attendanceHelper.test.js`

**Interfaces:**
- Consumes: existing `getCampusGeofenceConfig`, `evaluateCampusGeofence`, `parseStrictCoordinate` in `server/utils/attendanceHelper.js`.
- Produces:
  - `EVENT_GEOFENCE_MODES = Object.freeze(['wmsu_main', 'current_location', 'custom_pin', 'disabled'])`
  - `DEFAULT_CAMPUS_GEOFENCE.radiusMeters === 1000`
  - `validateEventGeofenceInput(body) -> { valid: true, value: { geofence_mode, geofence_lat, geofence_lng, geofence_radius_meters, geofence_label } } | { valid: false, message: string }`
  - `resolveEventGeofenceConfig(eventRow, globalConfig?) -> { enabled: boolean, mode: string, campusName: string, venueName: string, lat: number | null, lng: number | null, radiusMeters: number }`

- [ ] **Step 1: Write failing unit tests in `server/tests/attendanceHelper.test.js`**

Update the default radius assertion from `450` to `1000` and add tests covering:
```javascript
test('validateEventGeofenceInput validates all 4 modes and rejects missing/out-of-range coordinates', () => {
    assert.deepEqual(validateEventGeofenceInput({}).value, {
        geofence_mode: 'wmsu_main',
        geofence_lat: null,
        geofence_lng: null,
        geofence_radius_meters: null,
        geofence_label: null,
    });
    assert.equal(validateEventGeofenceInput({ geofence_mode: 'disabled' }).valid, true);
    assert.equal(validateEventGeofenceInput({ geofence_mode: 'custom_pin', geofence_lat: 6.92, geofence_lng: 122.07, geofence_label: 'KCC Mall' }).valid, true);
    assert.equal(validateEventGeofenceInput({ geofence_mode: 'custom_pin', geofence_lat: null, geofence_lng: 122.07 }).valid, false);
    assert.equal(validateEventGeofenceInput({ geofence_mode: 'current_location', geofence_lat: 95, geofence_lng: 122.07 }).valid, false);
    assert.equal(validateEventGeofenceInput({ geofence_mode: 'unknown_mode' }).valid, false);
});

test('resolveEventGeofenceConfig resolves wmsu_main, custom_pin, current_location, disabled, nullable radius inheritance, and global kill-switch', () => {
    const globalCfg = getCampusGeofenceConfig({ CAMPUS_GEOFENCE_RADIUS_METERS: '1200' });
    const legacy = resolveEventGeofenceConfig({ location: 'CCS Gym' }, globalCfg);
    assert.equal(legacy.enabled, true);
    assert.equal(legacy.mode, 'wmsu_main');
    assert.equal(legacy.radiusMeters, 1200);

    const custom = resolveEventGeofenceConfig({
        location: 'KCC Mall',
        geofence_mode: 'custom_pin',
        geofence_lat: 6.9214,
        geofence_lng: 122.079,
        geofence_radius_meters: null,
        geofence_label: 'KCC Mall de Zamboanga',
    }, globalCfg);
    assert.equal(custom.enabled, true);
    assert.equal(custom.lat, 6.9214);
    assert.equal(custom.campusName, 'KCC Mall de Zamboanga');
    assert.equal(custom.radiusMeters, 1200);

    const disabledEvent = resolveEventGeofenceConfig({ geofence_mode: 'disabled', location: 'Zoom' }, globalCfg);
    assert.equal(disabledEvent.enabled, false);
    assert.equal(disabledEvent.mode, 'disabled');

    const globalOff = resolveEventGeofenceConfig(
        { geofence_mode: 'custom_pin', geofence_lat: 6.9214, geofence_lng: 122.079 },
        getCampusGeofenceConfig({ CAMPUS_GEOFENCE_ENABLED: 'false' })
    );
    assert.equal(globalOff.enabled, false);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/tests/attendanceHelper.test.js`
Expected: FAIL (`validateEventGeofenceInput` / `resolveEventGeofenceConfig` not defined, radius mismatch).

- [ ] **Step 3: Create `server/migrations/005_event_geofence_location.sql` and update `server/database.sql`**

Add idempotent `ALTER TABLE event_details` statements for `geofence_mode VARCHAR(32) NOT NULL DEFAULT 'wmsu_main'`, `geofence_lat DOUBLE PRECISION`, `geofence_lng DOUBLE PRECISION`, `geofence_radius_meters INTEGER`, `geofence_label VARCHAR(255)` with `CHECK` constraints (`geofence_mode IN ('wmsu_main', 'current_location', 'custom_pin', 'disabled')` and `geofence_radius_meters IS NULL OR (geofence_radius_meters > 0 AND geofence_radius_meters <= 50000)`). Mirror these columns in `server/database.sql` `CREATE TABLE IF NOT EXISTS event_details`.

- [ ] **Step 4: Implement helpers and schema update in `server/utils/attendanceHelper.js`**

- Change `DEFAULT_CAMPUS_GEOFENCE.radiusMeters` from `450` to `1000`.
- Extend `ensureAttendanceSchema(pool)` to also run idempotent `ALTER TABLE event_details ADD COLUMN IF NOT EXISTS` for the 5 geofence columns so existing databases auto-upgrade cleanly.
- Implement and export `EVENT_GEOFENCE_MODES`, `validateEventGeofenceInput(body)`, and `resolveEventGeofenceConfig(eventRow, globalConfig)`.

- [ ] **Step 5: Run tests to verify they pass**

Run: `node --test server/tests/attendanceHelper.test.js`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add server/migrations/005_event_geofence_location.sql server/database.sql server/utils/attendanceHelper.js server/tests/attendanceHelper.test.js
git commit -m "feat(attendance): add per-event geofence schema and resolution helpers"
```

---

### Task 3: Per-Event Geofence API & Event Persistence Routes

**Files:**
- Modify: `server/Routes/mypageAttendance.js:180-235,250-305,593-660`
- Modify: `server/Routes/pageRoutes.js` (event INSERT, UPDATE, and SELECT queries)
- Modify: `server/Routes/adminRoutes.js:1291-1315,1430-1465` (event INSERT, UPDATE, and SELECT queries)
- Test: `server/tests/attendanceCheckIn.test.js`

**Interfaces:**
- Consumes: `validateEventGeofenceInput`, `resolveEventGeofenceConfig` from `server/utils/attendanceHelper.js`.
- Produces:
  - `GET /api/mypage/attendance/geofence-config` (accepts optional `?eventId=<id>` or `?token=<qr_token>`) returning `{ enabled, mode, campusName, venueName, lat, lng, radiusMeters, scope }`.
  - `PATCH /api/mypage/attendance/events/:eventId/geofence` (authorized staff/admin) accepting `{ geofence_mode, geofence_lat, geofence_lng, geofence_radius_meters, geofence_label }` and returning `{ message, geofence }`.
  - Updated `processQrCheckIn(db, params)` evaluating per-event geofence from joined `event_details` and returning `{ code: 'OUTSIDE_GEOFENCE', distanceMeters, radiusMeters, venueName }` on failure.
  - Event create/edit endpoints in `pageRoutes.js` and `adminRoutes.js` accepting and returning the 5 geofence fields.

- [ ] **Step 1: Write failing tests in `server/tests/attendanceCheckIn.test.js`**

Add tests for `processQrCheckIn`:
- Off-campus `custom_pin` event allows check-in within 1,000 m of the custom pin (even though far from WMSU Main Campus) and blocks with `403 OUTSIDE_GEOFENCE` + `venueName` when > 1,000 m away.
- `disabled` (`No Location Check`) event succeeds with `latitude: null, longitude: null`.
- `wmsu_main` / legacy event uses 1,000 m default radius around WMSU Main Campus.
- Update any existing test fixture assuming `450` m radius to reflect `1000` m (or explicit test config).

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test server/tests/attendanceCheckIn.test.js`
Expected: FAIL on custom_pin / disabled per-event tests.

- [ ] **Step 3: Update `server/Routes/mypageAttendance.js`**

- Update `GET /geofence-config` to handle optional `?eventId=` and `?token=` (querying `event_details` or `event_attendance_sessions JOIN event_details`, calling `resolveEventGeofenceConfig`, and returning safe fallback / 404 when an explicit unknown ID/token is passed).
- Update `processQrCheckIn` query on `event_attendance_sessions` to `LEFT JOIN event_details ed ON ed.post_id = eas.event_post_id` and pass `resolveEventGeofenceConfig(sessionRow, geofenceConfig || getCampusGeofenceConfig())` into `evaluateCampusGeofence`. Include `venueName: geo.campusName` in `403 OUTSIDE_GEOFENCE` response and format message as `You must be within ${(geo.radiusMeters / 1000).toFixed(1).replace(/\.0$/, '')} km of ${geo.campusName} to record attendance.`
- Add `PATCH /events/:eventId/geofence` guarded by `requireStaffOrAdmin` + `verifyEventOwnership`, validating via `validateEventGeofenceInput(req.body)` and updating `event_details`.
- Include `ed.geofence_mode, ed.geofence_lat, ed.geofence_lng, ed.geofence_radius_meters, ed.geofence_label` in `GET /events` and `GET /events/:eventId`.

- [ ] **Step 4: Update event create/edit/fetch routes in `server/Routes/pageRoutes.js` and `server/Routes/adminRoutes.js`**

In both files, call `validateEventGeofenceInput(req.body)` on event create/update (returning `400` if invalid), include the 5 geofence columns in `INSERT INTO event_details` and `UPDATE event_details`, and select them in post/event detail queries so edit forms hydrate them.

- [ ] **Step 5: Run all server attendance tests**

Run: `node --test server/tests/attendanceHelper.test.js server/tests/attendanceCheckIn.test.js`
Expected: All tests PASS.

- [ ] **Step 6: Commit**

```bash
git add server/Routes/mypageAttendance.js server/Routes/pageRoutes.js server/Routes/adminRoutes.js server/tests/attendanceCheckIn.test.js
git commit -m "feat(attendance): enforce per-event geofence in API and persist on event routes"
```

---

### Task 4: Client Geofence Utilities & Grab-Style Crimson Map Picker

**Files:**
- Modify: `client/src/utils/attendanceUtils.js:1-145`
- Test: `client/src/utils/attendanceUtils.test.js`
- Create: `client/src/assets/components/EventLocationMapModal.jsx`
- Create: `client/src/assets/components/EventLocationMapModal.css`
- Create: `client/src/assets/components/EventGeofenceField.jsx`

**Interfaces:**
- Consumes: `leaflet` (`leaflet/dist/leaflet.css`), `lucide-react` icons, `DEFAULT_CAMPUS_GEOFENCE` from `client/src/utils/attendanceUtils.js`.
- Produces:
  - `normalizeEventGeofenceValue(raw) -> { geofence_mode, geofence_lat, geofence_lng, geofence_radius_meters, geofence_label }`
  - `formatGeofenceSummary(value, venueText?) -> string`
  - `parseNominatimResults(payload) -> Array<{ id: string, label: string, sublabel: string, lat: number, lng: number }>`
  - `<EventLocationMapModal isOpen initialLat initialLng initialLabel radiusMeters onConfirm({ lat, lng, label }) onClose />`
  - `<EventGeofenceField value venueName onChange(nextValue) disabled? />`

- [ ] **Step 1: Write failing client utility tests in `client/src/utils/attendanceUtils.test.js`**

Add tests verifying:
- `DEFAULT_CAMPUS_GEOFENCE.radiusMeters === 1000`.
- `normalizeEventGeofenceValue(null)` returns `wmsu_main` defaults; preserves valid `custom_pin` coordinates.
- `formatGeofenceSummary` formats all 4 modes cleanly (e.g., `"WMSU Main Campus • 1 km radius"`, `"No location check (Online / Unrestricted)"`).
- `parseNominatimResults` parses valid Nominatim array items and returns `[]` for `null`, non-array, or entries with invalid/non-finite `lat`/`lon`.

- [ ] **Step 2: Run client utility tests to verify failure**

Run: `node --test client/src/utils/attendanceUtils.test.js`
Expected: FAIL (missing exports / radius mismatch).

- [ ] **Step 3: Update `client/src/utils/attendanceUtils.js`**

Update `DEFAULT_CAMPUS_GEOFENCE.radiusMeters` to `1000` and implement `normalizeEventGeofenceValue`, `formatGeofenceSummary`, and `parseNominatimResults`.

- [ ] **Step 4: Run client utility tests to verify pass**

Run: `node --test client/src/utils/attendanceUtils.test.js`
Expected: All tests PASS.

- [ ] **Step 5: Build `EventLocationMapModal.jsx` and `EventLocationMapModal.css`**

Implement the Grab-style modal adapted to WMSU Crimson (`#7B0D1E`):
- Leaflet map initialized with CartoDB Voyager / OSM light tiles centered on initial pin (default WMSU `6.9135, 122.0615`, zoom 14).
- Draggable custom crimson SVG marker + live `L.circle` with `radius: radiusMeters || 1000`, `color: '#7B0D1E'`, `weight: 2`, `fillColor: '#7B0D1E'`, `fillOpacity: 0.16`; clicking the map moves both pin and circle.
- Floating top-left circular white back/close button (`ArrowLeft`), floating rounded Nominatim search input (`https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=ph&q=...`, triggered only on Enter or Search button click, parsed via `parseNominatimResults`, showing a clean dropdown list of matches), and floating bottom-right circular white GPS recenter button (`LocateFixed`).
- White rounded bottom card displaying crimson pin icon + venue/place title, subtitle `"Attendees within 1 km of this pin can check in."`, crimson metadata line (`1 km radius • lat, lng` + distance from organizer's current GPS if captured), circular gray cancel (`X`) button, and full-width pill-shaped crimson gradient `"Confirm Location"` button.

- [ ] **Step 6: Build `EventGeofenceField.jsx`**

Reusable form control accepting `{ value, venueName, onChange, disabled }`:
- Renders a labeled dropdown with the 4 modes:
  - `wmsu_main` — `"WMSU Main Campus (1 km radius)"`
  - `current_location` — `"Use Current Location (1 km radius)"` (immediately invokes `navigator.geolocation.getCurrentPosition`, shows inline loading/error state, stores coords + `"Edit Pin"` button)
  - `custom_pin` — `"Pick on Map (Drag & Drop Pin)"` (opens `EventLocationMapModal`)
  - `disabled` — `"No Location Check (Online / Unrestricted)"`
- Renders a compact status pill below the dropdown using `formatGeofenceSummary(value, venueName)` plus a quick `"Adjust on Map"` button when in `current_location` or `custom_pin` mode.

- [ ] **Step 7: Verify client build**

Run: `npm --prefix client run build`
Expected: Build succeeds with exit code 0.

- [ ] **Step 8: Commit**

```bash
git add client/src/utils/attendanceUtils.js client/src/utils/attendanceUtils.test.js client/src/assets/components/EventLocationMapModal.jsx client/src/assets/components/EventLocationMapModal.css client/src/assets/components/EventGeofenceField.jsx
git commit -m "feat(ui): add crimson Leaflet map picker and reusable EventGeofenceField"
```

---

### Task 5: Integrate `EventGeofenceField` into Staff/Admin Event Forms & Attendance Tab

**Files:**
- Modify: `client/src/assets/components/PostComposerModal.jsx`
- Modify: `client/src/pages/Staff/MyPageDashboard/MyPageDashboard.jsx`
- Modify: `client/src/pages/Admin/ContentFeed.jsx`
- Modify: `client/src/pages/Staff/MyPageDashboard/MyPageEventParticipants.jsx`

**Interfaces:**
- Consumes: `<EventGeofenceField />`, `normalizeEventGeofenceValue`, `formatGeofenceSummary`, `PATCH /api/mypage/attendance/events/:eventId/geofence`.
- Produces: Staff and Admin can configure attendance location when creating/editing events, and Staff can view/update an event's geofence directly from the Attendance tab.

- [ ] **Step 1: Wire `EventGeofenceField` into `PostComposerModal.jsx`**

Add `geofence` state initialized via `normalizeEventGeofenceValue(initialPost)` (and reset on modal open/close). Mount `<EventGeofenceField value={geofence} venueName={location} onChange={setGeofence} />` directly below the Venue input when `postType === 'event'`, and include the 5 geofence fields in the submitted JSON/FormData payload. Validate that `current_location` / `custom_pin` has coordinates before submitting.

- [ ] **Step 2: Wire `EventGeofenceField` into `MyPageDashboard.jsx`**

Add the same `geofence` state, hydration on edit, `<EventGeofenceField />` below the inline event location input, and payload fields when creating/updating an event from `MyPageDashboard.jsx`.

- [ ] **Step 3: Wire `EventGeofenceField` into `Admin/ContentFeed.jsx`**

If Admin's event create/edit form is present in `ContentFeed.jsx` (or whichever Admin component calls `/api/admin/posts`), integrate `<EventGeofenceField />` and show the active geofence summary pill in the event details modal.

- [ ] **Step 4: Add attendance geofence view & quick edit in `MyPageEventParticipants.jsx`**

In the Attendance tab header/settings card for the selected event, show the event's active attendance location summary (`formatGeofenceSummary`) and an `"Edit Location"` toggle/popover using `<EventGeofenceField />` + Save button calling `PATCH /api/mypage/attendance/events/${selectedEventId}/geofence` and updating local event state on success.

- [ ] **Step 5: Verify client build and lint**

Run: `npm --prefix client run build`
Expected: Build succeeds with exit code 0.

- [ ] **Step 6: Commit**

```bash
git add client/src/assets/components/PostComposerModal.jsx client/src/pages/Staff/MyPageDashboard/MyPageDashboard.jsx client/src/pages/Admin/ContentFeed.jsx client/src/pages/Staff/MyPageDashboard/MyPageEventParticipants.jsx
git commit -m "feat(ui): wire per-event geofence controls into event forms and attendance tab"
```

---

### Task 6: Update `QRCheckInScanner.jsx` for Event-Scoped, Direct-Link, and Generic Scan Flows

**Files:**
- Modify: `client/src/assets/components/QRCheckInScanner.jsx`

**Interfaces:**
- Consumes: `GET /api/mypage/attendance/geofence-config` (`?eventId=`, `?token=`), `POST /api/mypage/attendance/check-in`.
- Produces: All 3 QR scanner entry points enforce the scanned event's geofence without pre-blocking generic scans at WMSU.

- [ ] **Step 1: Update `verifyCampusLocation` in `QRCheckInScanner.jsx` for the 3 entry points**

- **Event-scoped (`expectedEventId` present):** Fetch `/api/mypage/attendance/geofence-config?eventId=${encodeURIComponent(expectedEventId)}`. If `config.enabled === false`, set `locationState('verified')` with `geofenceEnabled: false` and open camera immediately without calling `navigator.geolocation`. Otherwise verify against `config` and show `config.venueName || config.campusName`.
- **Direct-link (`!isModal && token && token !== 'scan'`):** Fetch `/api/mypage/attendance/geofence-config?token=${encodeURIComponent(token)}`. Follow the same `enabled === false` skip / per-event check before auto-submitting the token.
- **Generic header scanner (`!expectedEventId && isScanMode`):** Do **not** block the camera before scanning. Set `locationState('verified')` (or a non-blocking `'background_checking'` / `'ready'` state that allows camera startup immediately), and trigger a best-effort background `getCurrentPositionAsync(false)` that stores `coordsRef.current` when available without blocking if denied or outside WMSU.

- [ ] **Step 2: Update `submitTokenCheckIn` error handling for per-event responses**

- In generic scan mode, send whatever `coordsRef.current` is available (or try one quick non-fatal GPS read if not yet attempted and permission wasn't explicitly denied) along with `token` to `POST /api/mypage/attendance/check-in`.
- When server responds `400 LOCATION_REQUIRED` or `403 OUTSIDE_GEOFENCE`, display the server's venue-specific `message` (and `distanceMeters` / `radiusMeters` / `venueName`) with a `"Retry Location Check"` button that refreshes GPS and lets the user re-submit or re-scan.

- [ ] **Step 3: Run full test suite and client build**

Run: `node --test server/tests/attendanceHelper.test.js server/tests/attendanceCheckIn.test.js client/src/utils/attendanceUtils.test.js`
Expected: All tests PASS.

Run: `npm --prefix client run build`
Expected: Build succeeds with exit code 0.

- [ ] **Step 4: Commit**

```bash
git add client/src/assets/components/QRCheckInScanner.jsx
git commit -m "feat(attendance): support per-event and non-blocking generic QR geofence checks"
```
