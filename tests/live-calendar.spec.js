// .ics export of the academic calendar (the term-filling function is covered by supabase/tests/rls_test_calendar.sql).
const { test, expect } = require('@playwright/test');
test('ics: all-day ranges are exclusive at the end, text is escaped, lines use CRLF', async ({ page }) => {
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' }));
  await page.goto('/portal/');
  const ics = await page.evaluate(() => P.icsText([
    { id: 'e1', title: 'OT101 intensive week, Seoul', all_day: true, starts_at: '2027-04-05T00:00:00Z', ends_at: '2027-04-09T00:00:00Z', note: 'a;b\nc' },
    { id: 'e2', title: 'Orientation', all_day: false, starts_at: '2027-03-01T01:00:00Z', ends_at: null, place: 'Zoom' }]));
  expect(ics).toContain('SUMMARY:OT101 intensive week\\, Seoul'); expect(ics).toContain('DTSTART;VALUE=DATE:20270405'); expect(ics).toContain('DTEND;VALUE=DATE:20270410');
  expect(ics).toContain('DESCRIPTION:a\\;b\\nc'); expect(ics).toContain('DTSTART:20270301T010000Z'); expect(ics).toContain('DTEND:20270301T020000Z'); expect(ics).toContain('LOCATION:Zoom');
  expect(ics.startsWith('BEGIN:VCALENDAR\r\n')).toBe(true); expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
});
