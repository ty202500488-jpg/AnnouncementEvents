import { useState, useEffect } from 'react';

let cachedSchoolYearLabel = '';
let inflightRequest = null;

async function fetchActiveSchoolYearLabel(force = false) {
  if (!force && cachedSchoolYearLabel) {
    return cachedSchoolYearLabel;
  }
  if (!force && inflightRequest) {
    return inflightRequest;
  }

  inflightRequest = fetch('/api/active-school-year')
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => {
      const ay = data?.academicYear;
      if (ay?.start_year && ay?.end_year) {
        cachedSchoolYearLabel = `SY ${ay.start_year}–${ay.end_year}`;
      } else if (ay?.label) {
        cachedSchoolYearLabel = ay.label.replace(/^S\.Y\./i, 'SY').replace(/-/g, '–');
      }
      return cachedSchoolYearLabel;
    })
    .catch(() => cachedSchoolYearLabel)
    .finally(() => {
      inflightRequest = null;
    });

  return inflightRequest;
}

/**
 * Shared hook returning the active school year label (e.g. "S.Y. 2026-2027")
 * for display beneath the CRIMSON brand wordmark across all user portals.
 */
export function useActiveSchoolYear() {
  const [label, setLabel] = useState(cachedSchoolYearLabel);

  useEffect(() => {
    let active = true;

    const load = (force = false) => {
      fetchActiveSchoolYearLabel(force).then((next) => {
        if (active && next) {
          setLabel(next);
        }
      });
    };

    load(false);

    const handleRefresh = () => load(true);
    window.addEventListener('school-year-updated', handleRefresh);
    return () => {
      active = false;
      window.removeEventListener('school-year-updated', handleRefresh);
    };
  }, []);

  return label;
}
