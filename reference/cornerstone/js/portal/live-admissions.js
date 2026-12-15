// Live admissions and attendance alerts (Supabase, office only): the board on the Students page follows the school's
// process — inquiry → free 3-day trial → application → interview → enrolled (or "not now").
// Enrolling creates the student record and links it to the admission; the office then sets up
// tuition and invites the parent (both prefilled from here). RLS: only the office reads these rows.
const LIVE_ADM_STAGES = ['inquiry', 'trial', 'applied', 'interview', 'enrolled'];
const LIVE_ADM_DOCS = ['app', 'rec', 'imm', 'scr', 'int', 'reg'];
LIVE.adm = { list: [], apps: {}, tab: 'roster', adding: false, open: null };

async function liveLoadAdmissions() {
  const [adm, apps] = await Promise.all([
    LIVE.sb.from('admissions')
      .select('id,first_name,last_name,grade,guardian,phone,email,lang,stage,stage_on,trial_day,interview_on,checklist,note,student_id,application_id,app_index,i20,parent_id,created_at')
      .order('created_at'),
    LIVE.sb.from('applications').select('id,answers,lang,created_at')]);
  if (!adm.error && adm.data) LIVE.adm.list = adm.data;
  if (!apps.error && apps.data) LIVE.adm.apps = Object.fromEntries(apps.data.map(r => [r.id, r]));
}
// the online application behind a card (website form, forms/), and this student's part of it
const liveAdmApp = a => a.application_id && LIVE.adm.apps[a.application_id];
const liveAdmAppStu = a => { const app = liveAdmApp(a); return app ? ((app.answers.stu || [])[a.app_index || 0] || {}) : {} };
const liveAdmOpen = () => LIVE.adm.list.filter(a => a.stage !== 'enrolled' && a.stage !== 'declined').length;
const liveAdmName = a => `${a.first_name} ${a.last_name}`;
const liveAdmDays = a => Math.max(0, Math.round((new Date(today() + 'T12:00:00') - new Date(a.stage_on + 'T12:00:00')) / 864e5));

// the Students page: the roster and the admissions board as two tabs
function liveStudentsView() {
  const tab = LIVE.adm.tab;
  const b = (k, label, n) => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" onclick="liveAdmTab('${k}')">${esc(t(label))}${n != null ? ` <span>${n}</span>` : ''}</button>`;
  return `<div class="kids off-tabs" role="group" aria-label="${esc(t('off.tabs'))}">${b('roster', 'off.tab.records', LIVE.students.length)}${b('adm', 'off.tab.adm', liveAdmOpen())}${b('att', 'off.tab.att', liveAlertRows().filter(r => r.level !== 'ok').length)}</div>`
    + (tab === 'adm' ? liveAdmView() : tab === 'att' ? liveAlertView() : liveRosterView());
}
function liveAdmTab(k) { LIVE.adm.tab = k; LIVE.adm.open = null; render() }

function liveAdmView() {
  const shown = LIVE.adm.list.filter(a => a.stage !== 'declined');
  const declined = LIVE.adm.list.length - shown.length;
  const col = st => {
    const items = shown.filter(a => a.stage === st);
    return `<div class="adm-col"><h3>${esc(t('adm.st.' + st))} <span>${items.length}</span></h3>${items.map(liveAdmCard).join('') || '<p class="empty">—</p>'}</div>`;
  };
  return `<div class="box"><div class="boxh"><div><h2>${esc(t('adm.title'))}</h2><div class="sub">${esc(t('adm.sub'))}</div></div>
<div class="fin-tools"><button class="sbtn pri" onclick="liveAdmAdd()">${esc(t('adm.add'))}</button></div></div>
${LIVE.adm.adding ? liveAdmForm() : ''}
<div class="adm-board">${LIVE_ADM_STAGES.map(col).join('')}</div>
<p class="fin-note">${esc(t('live.adm.note'))}${declined ? ' ' + esc(t('live.adm.declinedN', { n: declined })) : ''}</p></div>`;
}
function liveAdmCard(a) {
  const extra = a.stage === 'trial' ? t('adm.trialDay', { n: a.trial_day || 1 })
    : a.stage === 'interview' && a.interview_on ? t('adm.interviewOn', { date: fmt.day(a.interview_on) })
      : a.stage === 'applied' || a.stage === 'interview' ? t('off.docsN', { n: a.checklist.length, total: LIVE_ADM_DOCS.length }) : '';
  const next = { inquiry: 'adm.toTrial', trial: 'adm.toApplied', applied: 'adm.toInterview', interview: 'adm.enroll' }[a.stage];
  const hasParent = a.student_id && (LIVE.accts.some(x => (x.students || []).includes(a.student_id)) || a.parent_id);
  const billed = a.student_id && LIVE.fin.rows.some(x => x.student_id === a.student_id);
  const contact = [a.phone ? `<a href="tel:${esc(a.phone.replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a>` : '', a.email ? `<a href="mailto:${esc(a.email)}">${esc(a.email)}</a>` : ''].filter(Boolean).join(' · ');
  const app = liveAdmApp(a);
  const appBtn = (app ? `<button class="sbtn" onclick="liveAdmShowApp('${a.id}')">${esc(t('live.app.view'))}</button>` : '')
    + (a.i20 ? `<button class="sbtn" onclick="liveAdmI20('${a.id}')">${esc(t('i20.btn'))}</button>` : '');
  const acts = a.stage === 'enrolled'
    ? `${appBtn}${billed ? '' : `<button class="sbtn" onclick="liveAdmTuition('${a.id}')">${esc(t('live.adm.tuition'))}</button>`}${hasParent ? `<span class="tag green">${esc(t('live.adm.hasParent'))}</span>` : `<button class="sbtn pri" onclick="liveAdmInvite('${a.id}')">${esc(t('live.adm.invite'))}</button>`}`
    : `<button class="sbtn${a.stage === 'interview' ? ' pri' : ''}" onclick="liveAdmNext('${a.id}')">${esc(t(next))}</button>${appBtn}<button class="sbtn" onclick="liveAdmDetails('${a.id}')" aria-expanded="${LIVE.adm.open === a.id}">${esc(t('live.adm.details'))}</button><button class="sbtn" onclick="liveAdmDecline('${a.id}')">${esc(t('adm.decline'))}</button>`;
  return `<div class="adm-card"><b>${esc(liveAdmName(a))}</b><small>${esc(liveGrade(a.grade))} · ${esc(a.guardian)} · ${esc(a.lang.toUpperCase())}</small>
${contact ? `<small>${contact}</small>` : ''}
${app ? `<span class="tag green">${esc(t('live.app.badge', { date: fmt.day(app.created_at.slice(0, 10)) }))}</span>` : ''}${liveAdmI20Tag(a)}${extra ? `<span class="tag gold">${esc(extra)}</span>` : ''}${a.note ? `<p>${esc(a.note)}</p>` : ''}
<small>${esc(t('adm.days', { n: liveAdmDays(a) }))}</small>
<div class="btns">${acts}</div>${LIVE.adm.open === a.id ? liveAdmDetailForm(a) : ''}</div>`;
}
function liveAdmForm() {
  const langs = [['en', 'English'], ['ko', '한국어'], ['zh', '中文'], ['es', 'Español']];
  return `<div class="fin-form off-new"><form onsubmit="liveAdmSave(event)"><h3>${esc(t('adm.add'))}</h3>
<label>${esc(t('live.stu.first'))}<input name="first" required maxlength="80" autocomplete="off"></label>
<label>${esc(t('live.stu.last'))}<input name="last" required maxlength="80" autocomplete="off"></label>
<label>${esc(t('off.f.grade'))}<select name="grade">${LIVE_GRADES.map(g => `<option value="${g}"${g === 1 ? ' selected' : ''}>${esc(liveGrade(g))}</option>`).join('')}</select></label>
<label>${esc(t('off.f.guardian'))}<input name="guardian" required maxlength="120" autocomplete="off"></label>
<label>${esc(t('off.f.phone'))}<input name="phone" type="tel" maxlength="40" autocomplete="off"></label>
<label>${esc(t('off.f.email'))}<input name="email" type="email" maxlength="200" autocomplete="off"></label>
<label>${esc(t('off.f.lang'))}<select name="lang">${langs.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
<label class="wide">${esc(t('fin.memo'))}<input name="note" maxlength="500"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="liveAdmAdd()">${esc(t('fin.cancel'))}</button></div></form></div>`;
}
function liveAdmDetailForm(a) {
  return `<form class="adm-detail" onsubmit="liveAdmSaveDetails(event,'${a.id}')">
${a.stage === 'trial' ? `<label>${esc(t('live.adm.trialDay'))}<select name="trial_day">${[1, 2, 3].map(n => `<option value="${n}"${(a.trial_day || 1) === n ? ' selected' : ''}>${n}</option>`).join('')}</select></label>` : ''}
${a.stage === 'interview' ? `<label>${esc(t('live.adm.interview'))}<input name="interview_on" type="date" value="${esc(a.interview_on || '')}"></label>` : ''}
<label class="chk"><input type="checkbox" name="i20"${a.i20 ? ' checked' : ''}> ${esc(t('i20.need'))}</label>
<fieldset><legend>${esc(t('off.th.checklist'))}</legend>${LIVE_ADM_DOCS.map(d => `<label class="chk"><input type="checkbox" name="doc_${d}"${a.checklist.includes(d) ? ' checked' : ''}> ${esc(t('off.doc.' + d))}</label>`).join('')}</fieldset>
<label>${esc(t('off.f.phone'))}<input name="phone" type="tel" maxlength="40" value="${esc(a.phone || '')}"></label>
<label>${esc(t('off.f.email'))}<input name="email" type="email" maxlength="200" value="${esc(a.email || '')}"></label>
<label>${esc(t('fin.memo'))}<input name="note" maxlength="500" value="${esc(a.note || '')}"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="liveAdmDetails('${a.id}')">${esc(t('fin.cancel'))}</button></div></form>`;
}

// ---------- actions ----------
async function liveAdmDone(error, key, vars) {
  if (error) return toast(t('live.error'));
  LIVE.adm.adding = false; LIVE.adm.open = null;
  await liveLoadAdmissions(); render(); if (key) toast(t(key, vars));
}
function liveAdmAdd() { LIVE.adm.adding = !LIVE.adm.adding; render(); const i = document.querySelector('.off-new input'); if (i) i.focus() }
function liveAdmDetails(id) { LIVE.adm.open = LIVE.adm.open === id ? null : id; render(); const i = document.querySelector('.adm-detail select, .adm-detail input'); if (i) i.focus() }
function liveAdmSave(e) {
  e.preventDefault();
  const f = new FormData(e.target), v = k => String(f.get(k) || '').trim();
  const row = { first_name: v('first'), last_name: v('last'), grade: Number(f.get('grade')), guardian: v('guardian'), phone: v('phone') || null, email: v('email').toLowerCase() || null, lang: f.get('lang'), note: v('note') || null, stage: 'inquiry', stage_on: today(), checklist: [] };
  if (!row.first_name || !row.last_name || !row.guardian) return;
  liveRun(async () => { const { error } = await LIVE.sb.from('admissions').insert(row); await liveAdmDone(error, 'fin.saved') });
}
function liveAdmSaveDetails(e, id) {
  e.preventDefault();
  const f = new FormData(e.target), v = k => String(f.get(k) || '').trim();
  const row = { checklist: LIVE_ADM_DOCS.filter(d => f.get('doc_' + d)), i20: !!f.get('i20'), phone: v('phone') || null, email: v('email').toLowerCase() || null, note: v('note') || null };
  if (f.has('trial_day')) row.trial_day = Number(f.get('trial_day'));
  if (f.has('interview_on')) row.interview_on = v('interview_on') || null;
  liveRun(async () => { const { error } = await LIVE.sb.from('admissions').update(row).eq('id', id); await liveAdmDone(error, 'fin.saved') });
}
function liveAdmNext(id) {
  const a = LIVE.adm.list.find(x => x.id === id); if (!a) return;
  if (a.stage === 'interview') return liveAdmEnroll(a);
  const stage = LIVE_ADM_STAGES[LIVE_ADM_STAGES.indexOf(a.stage) + 1], row = { stage, stage_on: today() };
  if (stage === 'trial') row.trial_day = 1;
  if (stage === 'applied' && !a.checklist.includes('app')) row.checklist = [...a.checklist, 'app'];
  liveRun(async () => {
    const { error } = await LIVE.sb.from('admissions').update(row).eq('id', id);
    await liveAdmDone(error, 'adm.moved', { name: liveAdmName(a), stage: t('adm.st.' + stage) });
    if (!error && stage === 'interview') liveAdmDetails(id);   // pick the interview date next
  });
}
// enrolling creates the student record and links it; tuition and the parent's invitation follow
function liveAdmEnroll(a) {
  if (!confirm(t('live.adm.confirmEnroll', { name: liveAdmName(a) }))) return;
  const st = liveAdmAppStu(a), dob = /^\d{4}-\d{2}-\d{2}$/.test(st.dob || '') ? st.dob : null;
  liveRun(async () => {
    const sid = crypto.randomUUID();
    const ins = await LIVE.sb.from('students').insert({ id: sid, first_name: a.first_name, last_name: a.last_name, grade: a.grade, division: liveDivision(a.grade), dob, entered_on: today(), is_international: !!a.i20 });
    if (ins.error) return toast(t('live.error'));
    const checklist = [...new Set([...a.checklist, 'int'])];
    const { error } = await LIVE.sb.from('admissions').update({ stage: 'enrolled', stage_on: today(), student_id: sid, checklist }).eq('id', a.id);
    // the office's record starts from the admission: guardian phone, the checklist, and the
    // application's "limitations / health" answer
    const health = String(st.limits || '').trim().slice(0, 1000) || null;
    // the family account invited for the I-20 documents becomes the student's parent
    if (a.parent_id) await LIVE.sb.from('guardians').insert({ parent_id: a.parent_id, student_id: sid });
    await LIVE.sb.from('student_records').upsert({ student_id: sid, phone: a.phone || null, health, checklist: checklist.filter(c => LIVE_ADM_DOCS.includes(c)) }, { onConflict: 'student_id' });
    await liveLoadOffice();
    await liveAdmDone(error, 'live.adm.enrolled', { name: liveAdmName(a) });
  });
}
function liveAdmDecline(id) {
  const a = LIVE.adm.list.find(x => x.id === id); if (!a) return;
  liveRun(async () => { const { error } = await LIVE.sb.from('admissions').update({ stage: 'declined', stage_on: today() }).eq('id', id); await liveAdmDone(error, 'adm.declined', { name: liveAdmName(a) }) });
}
function liveAdmInvite(id) {
  const a = LIVE.adm.list.find(x => x.id === id); if (!a) return;
  const v = (liveAdmApp(a) || {}).answers || {};
  const who = [['moName', 'moEmail'], ['faName', 'faEmail']].find(([n]) => (v[n] || '').trim() === a.guardian);
  const email = (who && (v[who[1]] || '').trim()) || a.email || '';
  // before enrollment (I-20 documents) the invitation links the admission instead of a student
  LIVE.invPrefill = { name: a.guardian, email: email.toLowerCase(), lang: a.lang, student: a.student_id, admission: a.student_id ? null : a.id, admName: liveAdmName(a) };
  S.inviteRole = 'parent'; go('accts');
}
async function liveAdmTuition(id) {
  const a = LIVE.adm.list.find(x => x.id === id); if (!a) return;
  await liveLoadTuition();
  // the application's program and payment choice prefill the setup (the office can change them)
  const app = liveAdmApp(a), st = liveAdmAppStu(a);
  if (app) {
    const v = app.answers, plan = { full: 'I', core: 'II', home: 'III' }[st.program];
    const schedule = { altYear: 'year', altSem: 'sem' }[v.alt] || (v.months === 'm12' ? 'm12' : v.months === 'm10' ? 'm10' : null);
    LIVE.fin.prefill = Object.assign(LIVE.fin.prefill || {}, { [a.student_id]: { ...(plan ? { plan } : {}), ...(schedule ? { schedule } : {}) } });
  }
  LIVE.fin.setup = a.student_id; go('fin');
}

// the online application as the office reads it: in English, like the school's records and the PDF
function liveAdmShowApp(id) {
  const a = LIVE.adm.list.find(x => x.id === id), app = a && liveAdmApp(a); if (!app) return;
  const v = app.answers, st = liveAdmAppStu(a);
  const opt = { full: 'Traditional full day', core: 'Core curriculum, part day (K–5)', home: 'Homeschool enrichment', M: 'Male', F: 'Female', yes: 'Yes', no: 'No',
    m10: '10 months', m12: '12 months', altNone: '—', altYear: 'Full year in advance', altSem: 'By semester', altOther: 'Other', draftYes: 'Yes (ACH form on paper)', draftNo: 'No' };
  const val = x => x === true ? 'Yes' : x == null || x === '' ? '' : String(opt[x] || x);
  const rows = list => list.map(([k, x]) => [k, val(x)]).filter(([, x]) => x)
    .map(([k, x]) => `<div><dt>${esc(k)}</dt><dd>${esc(x)}</dd></div>`).join('');
  const sec = (title, list, wide) => { const r = rows(list); return r ? `<section class="fd-sec"><h3>${esc(title)}</h3><dl class="fd-grid${wide ? ' wide' : ''}">${r}</dl></section>` : '' };
  const person = p => [['Name', v[p + 'Name']], ['Salutation', v[p + 'Salutation']], ['Cell', v[p + 'Cell']], ['Email', v[p + 'Email']], ['Occupation', v[p + 'Occupation']], ['Employer', v[p + 'Employer']], ['Church', v[p + 'Church']], ['Congregation', v[p + 'Congregation']]];
  const others = (v.stu || []).filter((x, i) => i !== (a.app_index || 0)).map(x => `${x.first || ''} ${x.last || ''} (${x.grade || ''})`.trim()).join(', ');
  const addr = [v.street, [v.city, v.state].filter(Boolean).join(', '), v.zip].filter(Boolean).join(' ');
  const name = [st.first, st.middle, st.last].filter(Boolean).join(' ');
  const LANG = { en: 'English', ko: 'Korean', zh: 'Chinese', es: 'Spanish' };
  const gradeEn = g => g === 'K' ? 'Kindergarten' : g === 'PK' || g === 'Pre-K' ? 'Pre-K' : g ? 'Grade ' + g : '';
  const dt = x => /^\d{4}-\d{2}-\d{2}$/.test(x || '') ? new Date(x + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: '2-digit', day: '2-digit' }) : x;
  const usd = x => x === '' || x == null || isNaN(+x) ? x : '$' + (+x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button><button class="pri" onclick="window.print()">${esc(t('docm.print'))}</button></div>
<div lang="en" class="fdoc">${fdHead({ office: 'Admissions Office', title: 'Application for Admission', sub: 'Submitted online',
    meta: [['Applicant', name], ['Grade applying for', gradeEn(st.grade)], ['Received', fdDate(app.created_at)], ['Form language', LANG[app.lang] || app.lang.toUpperCase()]] })}
${sec('Student', [['Name', name], ['Date of birth', dt(st.dob)], ['Sex', st.sex], ['Grade applying for', gradeEn(st.grade)], ['Program', st.program], ['Limitations / health', st.limits], ['Previous school', [st.prevSchool, st.prevLoc].filter(Boolean).join(', ')], ['Religious reference', [st.relRef, st.relPhone].filter(Boolean).join(' · ')], ['School reference', [st.schRef, st.schPhone].filter(Boolean).join(' · ')], ['Also applying', others]])}
${sec('Family', [['Address', addr], ['Home phone', v.homePhone], ['Cell', v.cell], ['Email', v.email], ['Church', v.church], ['Parents divorced', v.divorced]])}
${sec('Father', person('fa'))}${sec('Mother', person('mo'))}
${sec('Other children in the family', (v.kid || []).map((k, i) => [`Child ${i + 1}`, [k.kidName, k.kidGrade].filter(Boolean).join(' · ')]))}
${sec('Agreements', [['Medical release (initials)', v.initMed], ['School policies (initials)', v.initPol], ['Delinquent fees (initials)', v.initLate], ['Referred by', v.referral], ['Signature (typed)', v.signature], ['Date', dt(v.date)]])}
${sec('Tuition', [['Monthly bank draft', v.draft], ['Yearly total (estimate)', usd(v.total)], ['Months', v.months], ['Monthly payment', usd(v.monthly)], ['Other arrangement', v.alt]])}
${sec('Extended care', v.ecWant ? [['Requested', true], ['Children', v.ecKids], ['Start', dt(v.ecStart)], ['Times', v.ecTimes]] : [])}
<section class="fd-sec fd-office"><h3>For office use</h3><div class="fd-lines"><span>Interview date</span><span>Trial days</span><span>Decision</span><span>Staff initials</span></div></section>
<p class="fd-note">Bank account numbers are never sent online; ask the family for the signed ACH form.</p>
${fdFoot('Confidential — admissions record', `Printed ${fdDate(today())}`)}</div>`;
  openModal();
}

// ---------- attendance alerts (from teachers' daily attendance) ----------
// 2026-27 Student Handbook: grades 9–12 lose credit after 10 absences in a semester; K–8 may not
// be promoted after 18 absences in the school year; 7 unexcused tardies in a semester send an
// email home. "Watch" at 70% of the limit or 5 tardies. Excused absences still count as absences.
function liveAlertRows() {
  return LIVE.students.filter(s => !(LIVE.records[s.id] || {}).withdrawn).map(liveAttStat)
    .sort((a, b) => ({ limit: 0, watch: 1, ok: 2 }[a.level] - { limit: 0, watch: 1, ok: 2 }[b.level]) || b.abs / b.limit - a.abs / a.limit);
}
function liveAlertView() {
  const rows = liveAlertRows(), parents = id => LIVE.accts.filter(a => a.role === 'parent' && (a.students || []).includes(id));
  return `<div class="box"><div class="boxh"><div><h2>${esc(t('attw.title'))}</h2><div class="sub">${esc(t('attw.sub'))}</div></div></div>
<div class="tbl-wrap"><table class="fin-t att-t"><thead><tr><th>${esc(t('fin.th.student'))}</th><th>${esc(t('attw.th.abs'))}</th><th>${esc(t('attw.th.tardy'))}</th><th>${esc(t('attw.th.status'))}</th><th><span class="sr">${esc(t('fin.th.actions'))}</span></th></tr></thead><tbody>
${rows.map(r => { const ps = parents(r.s.id); return `<tr class="lv-${r.level}"><td><b>${esc(liveStuName(r.s))}</b><small>${esc(liveGrade(r.s.grade))}${ps.length ? ' · ' + esc(ps.map(p => p.full_name).join(', ')) : ''}</small></td>
<td><div class="bar2"><i style="width:${Math.min(100, Math.round(r.abs / r.limit * 100))}%"></i></div><small>${esc(t('attw.absOf', { n: r.abs, limit: r.limit, exc: r.exc }))}</small></td>
<td><b>${r.tardy}</b><small>${esc(t('attw.tardyOf'))}</small></td>
<td>${liveAttTag(r)}<small>${esc(liveAttWhy(r))}</small></td>
<td class="act">${r.level !== 'ok' && ps.length ? `<button class="sbtn gold" onclick="liveAlertNotice('${r.s.id}')">${esc(t('attw.notice'))}</button>` : ''}</td></tr>` }).join('') || `<tr><td colspan="5" class="empty">${esc(t('live.stu.empty'))}</td></tr>`}
</tbody></table></div><p class="fin-note">${esc(t('attw.note'))}</p></div>`;
}
// the notice is written in the parent's language (their account setting) and opens in their mail app
async function liveAlertNotice(id) {
  const r = liveAlertRows().find(x => x.s.id === id), p = LIVE.accts.find(a => a.role === 'parent' && (a.students || []).includes(id));
  if (!r || !p) return;
  const L = p.lang || 'en', phone = (LIVE.records[id] || {}).phone || '';
  await I18N.loadLang(L);
  const T = (k, v) => I18N.tIn(L, k, v), first = r.s.first_name;
  const body = [T('rem.hello', { name: p.full_name }), r.tardy >= 7 ? T('attn.tardy', { name: first, n: r.tardy }) : T(r.hs ? 'attn.hs' : 'attn.k8', { name: first, n: r.abs, limit: r.limit }), T('attn.p2'), T('rem.sign')];
  const subject = T('attn.subject', { name: first });
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button></div>
<div class="rem"><h2>${esc(t('attw.notice'))}</h2><div class="rem-i"><div class="rem-h"><b>${esc(p.full_name)}</b><span>${[p.email, phone, L.toUpperCase()].filter(Boolean).map(esc).join(' · ')}</span></div>
<p class="rem-s">${esc(subject)}</p>${body.map(l => `<p>${esc(l)}</p>`).join('')}
<div class="btns"><a class="sbtn pri" href="mailto:${esc(p.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.join('\n\n'))}">${esc(t('fin.remEmail'))}</a></div></div></div>`;
  openModal();
}
