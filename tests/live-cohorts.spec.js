// Cohorts (기수) UI against an in-memory stand-in for Supabase. Server rules are covered by supabase/tests/rls_test_cohorts.sql.
const { test, expect } = require('@playwright/test');
const ignore = /vimeo|pretendard|jsdelivr|net::ERR|Failed to load resource/i;

const STUB = () => {
  let n = 0; const id = () => '00000000-0000-4000-8000-' + String(++n).padStart(12, '0');
  const rec = (i, no, name, coh) => ({ student_id: 's' + i, student_no: no, program_id: null, admitted_on: '2027-01-01', status: 'active', cohort_id: coh });
  const DB = { programs: [], terms: [{ id: 't1', code: '2027-1', name: 'T', starts_on: '2027-01-01', ends_on: '2027-06-01' }], courses: [{ id: 'c1', code: 'TST-101', title: 'Course', credits: 3, active: true }],
    offerings: [{ id: 'o1', course_id: 'c1', term_id: 't1', professor_id: null, section: '1', capacity: null, mode: 'online', cohort_id: 'k1' }], offering_meetings: [],
    cohorts: [{ id: 'k1', number: 1, name: 'Cohort 1', name_ko: '1기', active: true }, { id: 'k2', number: 2, name: 'Cohort 2', name_ko: '2기', active: true }],
    student_records: [rec(1, 'S1', 'A', 'k1'), rec(2, 'S2', 'B', 'k1'), rec(3, 'S3', 'C', 'k2'), rec(4, 'S4', 'D', null)],
    enrollments: [], modules: [{ id: 'm1', offering_id: 'o1', position: 1, title: 'Week 1' }], lessons: [{ id: 'l1', module_id: 'm1', position: 1, title: 'Lecture 1', kind: 'video' }], lesson_progress: [],
    offering_instructors: [], bereas: [],
    profiles: [{ id: 'pf1', role: 'professor', full_name: 'Prof One', active: true }, { id: 'ad2', role: 'admin', full_name: 'Second Office', email: 'o2@example.invalid', active: true, admin_title: null }, ...[1, 2, 3, 4].map(i => ({ id: 's' + i, role: 'student', full_name: 'Student ' + 'ABCD'[i - 1], full_name_ko: null, email: 's' + i + '@example.invalid', active: true }))] };
  window.__calls = []; window.__DB = DB;
  class Q {
    constructor(t) { this.t = t; this.f = []; this.op = 'select' }
    select() { return this } order() { return this } eq(c, v) { this.f.push([c, v]); return this } in(c, vs) { this.f.push([c, x => vs.includes(x)]); return this }
    insert(r) { this.op = 'insert'; this.r = r; return this } update(r) { this.op = 'update'; this.r = r; return this } delete() { this.op = 'delete'; return this }
    maybeSingle() { return this } then(res, rej) { return Promise.resolve(this.run()).then(res, rej) }
    run() { const rows = DB[this.t] || [], m = x => this.f.every(([c, v]) => typeof v === 'function' ? v(x[c]) : x[c] === v);
      if (this.op === 'insert') { const row = { id: id(), active: true, ...this.r }; rows.push(row); __calls.push(['insert:' + this.t, this.r]); return { data: row, error: null } }
      if (this.op === 'update') { rows.filter(m).forEach(x => Object.assign(x, this.r)); __calls.push(['update:' + this.t, this.r]); return { data: null, error: null } }
      if (this.op === 'delete') { DB[this.t] = rows.filter(x => !m(x)); __calls.push(['delete:' + this.t, null]); return { data: null, error: null } }
      return { data: rows.filter(m), error: null } }
  }
  const rpc = (name, a) => { __calls.push([name, a]);
    if (name === 'set_student_cohort') { DB.student_records.filter(r => a.p_students.includes(r.student_id)).forEach(r => r.cohort_id = a.p_cohort); return Promise.resolve({ data: a.p_students.length, error: null }) }
    if (name === 'enroll_cohort') { const ids = DB.student_records.filter(r => r.cohort_id === a.p_cohort).map(r => r.student_id); ids.forEach(s => DB.enrollments.push({ student_id: s, offering_id: a.p_offering, status: 'enrolled' })); return Promise.resolve({ data: ids.length, error: null }) }
    if (name === 'set_student_protected') { DB.student_records.filter(r => a.p_students.includes(r.student_id)).forEach(r => r.protected = a.p_value); return Promise.resolve({ data: a.p_students.length, error: null }) }
    if (name === 'mark_cohort_attendance') return Promise.resolve({ data: 2, error: null });
    return Promise.resolve({ data: null, error: null }) };
  P.sb = { from: t => new Q(t), rpc };
  P.me = { role: 'admin', live: true, uid: 'p-admin', name: 'Office', id: 'admin' };
  location.hash = '#/academics/students';
};
const open = async page => { const errs = []; page.on('pageerror', x => errs.push(x.message)); page.on('console', m => { if (m.type() === 'error' && !ignore.test(m.text())) errs.push(m.text()) }); page.on('dialog', d => d.accept());
  await page.route('**/js/supabase.js', r => r.fulfill({ body: '', contentType: 'application/javascript' })); await page.goto('/portal/'); await page.evaluate(STUB); return errs };

test('live cohorts: filter, bulk-assign students, add a cohort, enrol a whole cohort, mark a cohort present', async ({ page }) => {
  const errs = await open(page);
  // students tab: cohort column and filter; the student without a cohort shows a dash
  await expect(page.locator('#acStu tbody tr')).toHaveCount(4); await expect(page.locator('#acStu tbody tr').first()).toContainText('1기');
  await page.selectOption('select[data-change=acCohortFilter]', 'none'); await expect(page.locator('#acStu tbody tr')).toHaveCount(1);
  // bulk: show everyone without a cohort, select them all, put them in cohort 2
  await page.locator('#acStu thead input[type=checkbox]').check(); await expect(page.locator('#pickN')).toHaveText('1');
  await page.selectOption('#pickCoh', { label: '2. 2기' }); await page.click('[data-act=stuBulk]');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'set_student_cohort').pop()[1])).toEqual({ p_students: ['s4'], p_cohort: 'k2' });
  await page.selectOption('select[data-change=acCohortFilter]', 'k2'); await expect(page.locator('#acStu tbody tr')).toHaveCount(2);
  // cohorts tab: counts, add a cohort
  await page.click('[data-act=acTab][data-t=cohorts]'); await expect(page.locator('#acBody tbody tr')).toHaveCount(2); await expect(page.locator('#acBody tbody tr').nth(1)).toContainText('2');
  await page.click('[data-act=cohForm]:not([data-id])'); await expect(page.locator('form[data-submit=cohSave] input[name=number]')).toHaveValue('3');
  await page.fill('input[name=name]', 'Cohort 3'); await page.fill('input[name=name_ko]', '3기'); await page.click('form[data-submit=cohSave] .btn.dk');
  await expect(page.locator('#acBody tbody tr')).toHaveCount(3);
  expect(await page.evaluate(() => __calls.find(c => c[0] === 'insert:cohorts')[1])).toMatchObject({ number: 3, name: 'Cohort 3', name_ko: '3기', active: true });
  // offering for cohort 1 only: the table shows it, and a whole cohort is enrolled with one click
  await page.click('[data-act=acTab][data-t=offerings]'); await expect(page.locator('#acBody tbody tr').first()).toContainText('1기');
  await page.click('#acBody tbody tr'); await expect(page.locator('form[data-submit=cohEnroll]')).toContainText('1기 전용');
  await page.selectOption('form[data-submit=cohEnroll] select', 'k1'); await page.click('form[data-submit=cohEnroll] .btn');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'enroll_cohort').pop()[1])).toEqual({ p_cohort: 'k1', p_offering: 'o1' });
  // attendance page: pick a cohort and mark it
  await page.evaluate(() => { P.close(); location.hash = '#/attendance' }); await expect(page.locator('#caCoh')).toBeVisible();
  await expect(page.locator('#caLes option')).toHaveCount(1); await expect(page.locator('#caCoh')).toHaveValue('k1');
  await page.click('[data-act=caMark][data-on="1"]');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'mark_cohort_attendance').pop()[1])).toEqual({ p_lesson: 'l1', p_cohort: 'k1', p_on: true });
  expect(errs).toEqual([]);
});

test('live: protected students are marked in bulk and in the detail drawer, and no contact form is offered', async ({ page }) => {
  const errs = await open(page);
  await page.locator('#acStu tbody tr input[type=checkbox]').first().check();
  await page.click('[data-act=stuProt][data-v="1"]');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'set_student_protected').pop()[1])).toEqual({ p_students: ['s1'], p_value: true });
  await expect(page.locator('#acStu tbody tr').first()).toContainText('보호');
  await page.locator('#acStu tbody tr').first().locator('td').nth(1).dispatchEvent('click');
  await expect(page.locator('.md')).toContainText('전화·주소는 저장하지 않습니다');
  await expect(page.locator('.md input[name=phone]')).toHaveCount(0);
  await page.click('.md [data-act=protToggle]');
  expect(await page.evaluate(() => __calls.filter(c => c[0] === 'set_student_protected').pop()[1])).toEqual({ p_students: ['s1'], p_value: false });
  expect(errs).toEqual([]);
});

test('live: a program has a level and its requirement courses can be set', async ({ page }) => {
  const errs = await open(page);
  await page.evaluate(() => { P.sb.from('programs'); location.hash = '#/academics/programs' });
  await page.click('[data-act=acTab][data-t=programs]');
  await page.click('[data-act=acForm][data-k=programs]:not([data-id])');
  await expect(page.locator('form[data-submit=acSave] select[name=level]')).toBeVisible();
  await page.selectOption('select[name=level]', 'diploma'); await page.fill('input[name=code]', 'cmd'); await page.fill('input[name=name]', 'Christian Ministry'); await page.fill('input[name=total_credits]', '24');
  await page.click('form[data-submit=acSave] .btn.dk');
  expect(await page.evaluate(() => __calls.find(c => c[0] === 'insert:programs')[1])).toMatchObject({ code: 'CMD', level: 'diploma', total_credits: 24 });
  await page.click('[data-act=progReq]'); await expect(page.locator('form[data-submit=progReqSave]')).toContainText('TST-101');
  await page.selectOption('form[data-submit=progReqSave] select', 'required'); await page.click('form[data-submit=progReqSave] .btn.dk');
  expect(await page.evaluate(() => __calls.find(c => c[0] === 'insert:program_requirements')[1])).toMatchObject([{ course_id: 'c1', kind: 'required' }]);
  expect(errs).toEqual([]);
});

test('live: office titles (director / registrar) and assistant instructors on an offering', async ({ page }) => {
  const errs = await open(page);
  await page.evaluate(() => { location.hash = '#/academics/staff' });
  await expect(page.locator('select[data-change=staffTitle]')).toHaveCount(1);
  await page.selectOption('select[data-change=staffTitle]', 'registrar');
  await expect.poll(() => page.evaluate(() => __calls.filter(c => c[0] === 'set_admin_title').map(c => c[1]))).toEqual([{ p_user: 'ad2', p_title: 'registrar' }]);
  await page.evaluate(() => { location.hash = '#/academics/offerings' }); await page.click('tr[data-act=offDetail]');
  await expect(page.locator('#ov')).toContainText('보조 강사 없음');
  await page.selectOption('select[name=pid]', 'pf1'); await page.click('form[data-submit=assistAdd] button');
  await expect(page.locator('[data-act=assistDel]')).toHaveCount(1);
  expect(await page.evaluate(() => __DB.offering_instructors.map(x => x.professor_id))).toEqual(['pf1']);
  await page.click('[data-act=assistDel]'); await expect(page.locator('[data-act=assistDel]')).toHaveCount(0);
  expect(errs).toEqual([]);
});

test('live: a Berea is created with a leader, students are assigned in bulk, and an offering can be Berea-only', async ({ page }) => {
  const errs = await open(page);
  await page.evaluate(() => { __DB.profiles.push({ id: 'ld1', role: 'professor', full_name: 'Leader One', active: true }); location.hash = '#/academics/bereas' });
  await page.click('[data-act=bereaForm]');
  await page.fill('input[name=country_name]', 'Myanmar'); await page.fill('input[name=country_code]', 'mm'); await page.fill('input[name=name]', 'Yangon'); await page.fill('input[name=name_ko]', '양곤');
  await page.selectOption('select[name=leader_id]', 'ld1'); await page.click('form[data-submit=bereaSave] .btn.dk');
  await expect.poll(() => page.evaluate(() => __DB.bereas.map(b => [b.country_code, b.name, b.leader_id]))).toEqual([['MM', 'Yangon', 'ld1']]);
  await expect(page.locator('table.t')).toContainText('양곤 베뢰아');
  await page.evaluate(() => { location.hash = '#/academics/students' });
  await page.locator('tbody input[data-change=stuPick]').first().check(); const bid = await page.evaluate(() => __DB.bereas[0].id);
  await page.selectOption('#pickBer', bid); await page.click('[data-act=stuBulkBer]');
  await expect.poll(() => page.evaluate(() => __calls.filter(c => c[0] === 'set_student_berea').length)).toBe(1);
  expect(errs).toEqual([]);
});
