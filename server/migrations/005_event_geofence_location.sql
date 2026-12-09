-- 005_event_geofence_location.sql
-- Idempotent migration adding per-event attendance geofence configuration columns to event_details.

ALTER TABLE event_details
    ADD COLUMN IF NOT EXISTS geofence_mode VARCHAR(32) NOT NULL DEFAULT 'wmsu_main',
    ADD COLUMN IF NOT EXISTS geofence_lat DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS geofence_lng DOUBLE PRECISION,
    ADD COLUMN IF NOT EXISTS geofence_radius_meters INTEGER,
    ADD COLUMN IF NOT EXISTS geofence_label VARCHAR(255);

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_event_details_geofence_mode'
    ) THEN
        ALTER TABLE event_details
            ADD CONSTRAINT chk_event_details_geofence_mode
            CHECK (geofence_mode IN ('wmsu_main', 'current_location', 'custom_pin', 'disabled'));
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_event_details_geofence_radius'
    ) THEN
        ALTER TABLE event_details
            ADD CONSTRAINT chk_event_details_geofence_radius
            CHECK (
                geofence_radius_meters IS NULL
                OR (geofence_radius_meters > 0 AND geofence_radius_meters <= 50000)
            );
    END IF;
END $$;
