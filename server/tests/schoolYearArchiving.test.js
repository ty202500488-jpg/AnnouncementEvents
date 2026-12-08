const test = require('node:test');
const assert = require('node:assert/strict');
const {
    validateSchoolYearInput,
    normalizeSchoolYearStatus,
    formatSchoolYearName,
    formatSchoolYearLabel,
    getActiveAcademicYearId,
    checkSchoolYearConflicts
} = require('../utils/schoolYearHelper');

test('validateSchoolYearInput accepts valid school year and normalizes dates & status', () => {
    const res = validateSchoolYearInput({
        start_year: 2026,
        end_year: 2027,
        semester: '1st Semester',
        start_date: '2026-08-01',
        end_date: '2027-05-31',
        status: 'Upcoming'
    });
    assert.equal(res.valid, true);
    assert.equal(res.errors.length, 0);
    assert.deepEqual(res.normalized, {
        start_year: 2026,
        end_year: 2027,
        semester: '1st Semester',
        start_date: '2026-08-01',
        end_date: '2027-05-31',
        status: 'Upcoming'
    });
});

test('validateSchoolYearInput rejects invalid end_year and inverted date ranges', () => {
    const badRange = validateSchoolYearInput({
        start_year: 2026,
        end_year: 2028,
        semester: '1st Semester',
        start_date: '2027-06-01',
        end_date: '2026-08-01'
    });
    assert.equal(badRange.valid, false);
    assert.ok(badRange.errors.some((e) => e.includes('Start Year + 1')));
    assert.ok(badRange.errors.some((e) => e.includes('strictly earlier')));
});

test('normalizeSchoolYearStatus maps statuses to Upcoming / Active / Completed / Archived', () => {
    assert.equal(normalizeSchoolYearStatus('Archived', false), 'Archived');
    assert.equal(normalizeSchoolYearStatus('Inactive', false), 'Completed');
    assert.equal(normalizeSchoolYearStatus('Completed', false), 'Completed');
    assert.equal(normalizeSchoolYearStatus('Upcoming', false), 'Upcoming');
    assert.equal(normalizeSchoolYearStatus('Upcoming', true), 'Active');
});

test('formatSchoolYearName and formatSchoolYearLabel produce consistent labels', () => {
    const row = { start_year: 2026, end_year: 2027, semester: '1st Semester' };
    assert.equal(formatSchoolYearName(row), '2026–2027');
    assert.equal(formatSchoolYearLabel(row), '2026–2027 (1st Semester)');
});

test('getActiveAcademicYearId returns strictly active ID and never falls back to inactive years', async () => {
    const mockDbActive = {
        query: async () => ({ rows: [{ academic_year_id: 7, is_active: true }] })
    };
    const mockDbNone = {
        query: async () => ({ rows: [] })
    };
    assert.equal(await getActiveAcademicYearId(mockDbActive), 7);
    assert.equal(await getActiveAcademicYearId(mockDbNone), null);
});

test('checkSchoolYearConflicts detects duplicates and cross-year date overlaps', async () => {
    const dupDb = {
        query: async () => ({
            rowCount: 1,
            rows: [{ academic_year_id: 1, start_year: 2026, end_year: 2027, semester: '1st Semester' }]
        })
    };
    const dupConflict = await checkSchoolYearConflicts(dupDb, {
        start_year: 2026,
        end_year: 2027,
        semester: '1st Semester',
        start_date: '2026-08-01',
        end_date: '2027-05-31'
    });
    assert.equal(dupConflict.conflictType, 'duplicate');

    let call = 0;
    const overlapDb = {
        query: async () => {
            call += 1;
            if (call === 1) return { rowCount: 0, rows: [] };
            return {
                rowCount: 1,
                rows: [{
                    academic_year_id: 2,
                    start_year: 2026,
                    end_year: 2027,
                    semester: '2nd Semester',
                    start_date: '2027-01-15',
                    end_date: '2027-06-15'
                }]
            };
        }
    };
    const overlapConflict = await checkSchoolYearConflicts(overlapDb, {
        start_year: 2027,
        end_year: 2028,
        semester: '1st Semester',
        start_date: '2027-06-01',
        end_date: '2028-05-31'
    });
    assert.equal(overlapConflict.conflictType, 'overlap');
    assert.match(overlapConflict.message, /overlaps/i);
});
