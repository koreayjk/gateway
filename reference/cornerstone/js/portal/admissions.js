// Office: admissions pipeline and attendance alerts (Family Portal demo, fictional data).
// Both live as tabs of the Students page so the office nav stays short.
// Admissions follow the school's process: inquiry → free 3-day trial → application → interview
// (principal or board member) → enrolled; enrolling creates the student record and billing.
// Attendance thresholds come from the 2026-27 Student Handbook: grades 9–12 lose credit after
// 10 absences in a semester; K–8 may not be promoted after 18 absences in the school year;
// 7 unexcused tardies in a semester send an email home.

const STAGES = ['inquiry', 'trial', 'applied', 'interview', 'enrolled'];
S.adm = {
  adding: false,
  list: [
    { id: 'A1', name: 'Olivia Turner', grade: 2, family: 'Turner', guardian: 'Kate Turner', phone: '(979) 555-0151', email: 'k.turner@example.com', lang: 'en', stage: 'inquiry', since: -3, note: 'Moving from Austin in January' },
    { id: 'A2', name: 'Seo-yeon Choi', grade: 9, family: 'Choi', guardian: 'Hyun Choi', phone: '(979) 555-0160', email: 'choi.family@example.com', lang: 'ko', stage: 'inquiry', since: -1, note: 'F-1 student · asks about I-20' },
    { id: 'A3', name: 'Liam Garcia', grade: 0, family: 'Garcia', guardian: 'Ana Garcia', phone: '(979) 555-0172', email: 'ana.garcia@example.com', lang: 'es', stage: 'trial', since: -2, trial: 2, note: '' },
    { id: 'A4', name: 'Chloe Nguyen', grade: 5, family: 'Nguyen', guardian: 'Tam Nguyen', phone: '(979) 555-0184', email: 't.nguyen@example.com', lang: 'en', stage: 'applied', since: -6, docs: ['app', 'rec'], note: '' },
    { id: 'A5', name: 'Ethan Wright', grade: 7, family: 'Wright', guardian: 'Paul Wright', phone: '(979) 555-0195', email: 'p.wright@example.com', lang: 'en', stage: 'interview', since: -4, docs: ['app', 'rec', 'imm', 'scr'], interview: 3, note: 'Interview with the principal' }
  ]
};
// demo attendance this semester for every roster student (absences, of which excused; unexcused tardies)
S.attSum = { S101: [1, 1, 0], S102: [2, 2, 1], S103: [4, 3, 2], S104: [3, 3, 0], S105: [6, 4, 3], S106: [8, 5, 1], S107: [2, 2, 0], S108: [9, 3, 7], S109: [1, 1, 0], S110: [13, 9, 2], S111: [5, 2, 4] };
const dayOffset = n => addDays(today(), n);

// ---------- tabs on the Students page ----------
const studentsRecords = studentsView;
function studentsTabs() {
  const tab = S.office.tab || 'records';
  const b = k => `<button class="${tab === k ? 'on' : ''}" aria-pressed="${tab === k}" onclick="offTab('${k}')">${esc(t('off.tab.' + k))}${k === 'adm' ? ` <span>${S.adm.list.filter(a => a.stage !== 'enrolled' && a.stage !== 'declined').length}</span>` : k === 'att' ? ` <span>${attRows().filter(r => r.level !== 'ok').length}</span>` : ''}</button>`;
  const head = `<div class="kids off-tabs" role="group" aria-label="${esc(t('off.tabs'))}">${['records', 'adm', 'att'].map(b).join('')}</div>`;
  return head + (tab === 'adm' ? admView() : tab === 'att' ? attView() : studentsRecords());
}
function offTab(k) { S.office.tab = k; render() }

// ---------- admissions ----------
function admView() {
  const live = S.adm.list.filter(a => a.stage !== 'declined');
  const col = st => {
    const items = live.filter(a => a.stage === st);
    return `<div class="adm-col"><h3>${esc(t('adm.st.' + st))} <span>${items.length}</span></h3>${items.map(admCard).join('') || `<p class="empty">—</p>`}</div>`;
  };
  return `<div class="box"><div class="boxh"><div><h2>${esc(t('adm.title'))}</h2><div class="sub">${esc(t('adm.sub'))}</div></div>
<div class="fin-tools"><button class="sbtn pri" onclick="admAdd()">${esc(t('adm.add'))}</button></div></div>
${S.adm.adding ? admForm() : ''}
<div class="adm-board">${STAGES.map(col).join('')}</div>
<p class="fin-note">${esc(t('adm.note'))}</p></div>`;
}
function admCard(a) {
  const days = Math.max(0, -a.since);
  const extra = a.stage === 'trial' ? t('adm.trialDay', { n: a.trial || 1 }) : a.stage === 'interview' && a.interview != null ? t('adm.interviewOn', { date: fmt.day(dayOffset(a.interview)) }) : a.stage === 'applied' ? t('off.docsN', { n: (a.docs || []).length, total: DOCS.length }) : '';
  const next = { inquiry: 'adm.toTrial', trial: 'adm.toApplied', applied: 'adm.toInterview', interview: 'adm.enroll' }[a.stage];
  return `<div class="adm-card"><b>${esc(a.name)}</b><small>${esc(a.grade === 0 ? t('fin.k') : t('grade.n', { n: a.grade }))} · ${esc(a.guardian)} · ${esc(a.lang.toUpperCase())}</small>
<small><a href="tel:${esc(a.phone.replace(/[^\d+]/g, ''))}">${esc(a.phone)}</a></small>
${extra ? `<span class="tag gold">${esc(extra)}</span>` : ''}${a.note ? `<p>${esc(a.note)}</p>` : ''}
<small>${esc(t('adm.days', { n: days }))}</small>
${next ? `<div class="btns"><button class="sbtn ${a.stage === 'interview' ? 'pri' : ''}" onclick="admNext('${a.id}')">${esc(t(next))}</button><button class="sbtn" onclick="admDecline('${a.id}')">${esc(t('adm.decline'))}</button></div>` : ''}</div>`;
}
function admForm() {
  const grades = Array.from({ length: 13 }, (_, i) => `<option value="${i}">${esc(i === 0 ? t('fin.k') : t('grade.n', { n: i }))}</option>`).join('');
  return `<div class="fin-form off-new"><form onsubmit="admSave(event)"><h3>${esc(t('adm.add'))}</h3>
<label>${esc(t('off.f.name'))}<input name="name" required></label>
<label>${esc(t('off.f.grade'))}<select name="grade">${grades}</select></label>
<label>${esc(t('off.f.family'))}<input name="family" required></label>
<label>${esc(t('off.f.guardian'))}<input name="guardian" required></label>
<label>${esc(t('off.f.phone'))}<input name="phone" type="tel"></label>
<label>${esc(t('off.f.email'))}<input name="email" type="email"></label>
<label>${esc(t('off.f.lang'))}<select name="lang"><option value="en">English</option><option value="ko">한국어</option><option value="zh">中文</option><option value="es">Español</option></select></label>
<label class="wide">${esc(t('fin.memo'))}<input name="note" maxlength="80"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="admAdd()">${esc(t('fin.cancel'))}</button></div></form></div>`;
}
function admAdd() { S.adm.adding = !S.adm.adding; render(); const i = document.querySelector('.off-new input'); if (i) i.focus() }
function admSave(e) {
  e.preventDefault(); const f = new FormData(e.target), v = k => String(f.get(k) || '').trim();
  S.adm.list.push({ id: 'A' + Date.now(), name: v('name'), grade: parseInt(f.get('grade'), 10), family: v('family'), guardian: v('guardian'), phone: v('phone'), email: v('email'), lang: f.get('lang'), stage: 'inquiry', since: 0, note: v('note') });
  S.adm.adding = false; toast(t('fin.saved')); render();
}
function admNext(id) {
  const a = S.adm.list.find(x => x.id === id), i = STAGES.indexOf(a.stage);
  if (a.stage === 'interview') return admEnroll(a);
  a.stage = STAGES[i + 1]; a.since = 0;
  if (a.stage === 'trial') a.trial = 1;
  if (a.stage === 'applied') a.docs = ['app'];
  if (a.stage === 'interview') a.interview = 2;
  toast(t('adm.moved', { name: a.name, stage: t('adm.st.' + a.stage) })); render();
}
// enrolling creates the student record (with the checklist so far) and billing
function admEnroll(a) {
  const next = Math.max(...S.fin.students.map(x => parseInt(x.id.slice(1), 10))) + 1;
  S.fin.students.push({ id: 'S' + next, name: a.name, grade: a.grade, family: a.family, plan: 'I', schedule: 'm10', disc: [], extras: [],
    dob: '', pickup: a.guardian, health: '', guardians: [{ name: a.guardian, phone: a.phone, email: a.email, lang: a.lang }], docs: [...new Set([...(a.docs || []), 'int'])], start: today() });
  S.attSum['S' + next] = [0, 0, 0];
  a.stage = 'enrolled'; a.since = 0; toast(t('adm.enrolled', { name: a.name })); render();
}
function admDecline(id) { const a = S.adm.list.find(x => x.id === id); a.stage = 'declined'; toast(t('adm.declined', { name: a.name })); render() }

// ---------- attendance alerts ----------
function attRows() {
  return S.fin.students.filter(s => !s.withdrawn).map(s => {
    const [abs, exc, tardy] = S.attSum[s.id] || [0, 0, 0], hs = s.grade >= 9, limit = hs ? 10 : 18;
    const ratio = abs / limit;
    const level = abs >= limit || tardy >= 7 ? 'limit' : ratio >= 0.7 || tardy >= 5 ? 'watch' : 'ok';
    return { s, abs, exc, unexc: abs - exc, tardy, limit, hs, level };
  }).sort((a, b) => ({ limit: 0, watch: 1, ok: 2 }[a.level] - { limit: 0, watch: 1, ok: 2 }[b.level]) || b.abs / b.limit - a.abs / a.limit);
}
function attView() {
  const rows = attRows();
  return `<div class="box"><div class="boxh"><div><h2>${esc(t('attw.title'))}</h2><div class="sub">${esc(t('attw.sub'))}</div></div></div>
<div class="tbl-wrap"><table class="fin-t att-t"><thead><tr><th>${esc(t('fin.th.student'))}</th><th>${esc(t('attw.th.abs'))}</th><th>${esc(t('attw.th.tardy'))}</th><th>${esc(t('attw.th.status'))}</th><th><span class="sr">${esc(t('fin.th.actions'))}</span></th></tr></thead><tbody>
${rows.map(r => `<tr class="lv-${r.level}"><td><b>${esc(r.s.name)}</b><small>${esc(finGrade(r.s))} · ${esc(guardian(r.s).name)}</small></td>
<td><div class="bar2"><i style="width:${Math.min(100, Math.round(r.abs / r.limit * 100))}%"></i></div><small>${esc(t('attw.absOf', { n: r.abs, limit: r.limit, exc: r.exc }))}</small></td>
<td><b>${r.tardy}</b><small>${esc(t('attw.tardyOf'))}</small></td>
<td><span class="tag ${r.level === 'limit' ? 'urgent' : r.level === 'watch' ? 'gold' : 'green'}">${esc(t('attw.lv.' + r.level))}</span><small>${esc(r.level === 'ok' ? '' : t(r.tardy >= 7 ? 'attw.why.tardy' : r.hs ? 'attw.why.hs' : 'attw.why.k8'))}</small></td>
<td class="act"><button class="sbtn" onclick="attLog('${r.s.id}','abs')">${esc(t('attw.addAbs'))}</button><button class="sbtn" onclick="attLog('${r.s.id}','tardy')">${esc(t('attw.addTardy'))}</button>${r.level !== 'ok' ? `<button class="sbtn gold" onclick="attNotice('${r.s.id}')">${esc(t('attw.notice'))}</button>` : ''}</td></tr>`).join('')}
</tbody></table></div><p class="fin-note">${esc(t('attw.note'))}</p></div>`;
}
function attLog(id, kind) { const a = S.attSum[id] || (S.attSum[id] = [0, 0, 0]); if (kind === 'abs') a[0]++; else a[2]++; toast(t('attw.logged')); render() }
async function attNotice(id) {
  const r = attRows().find(x => x.s.id === id), g = guardian(r.s), L = g.lang || 'en';
  await I18N.loadLang(L);
  const T = (k, v) => I18N.tIn(L, k, v), first = r.s.name.split(' ')[0];
  const body = [T('rem.hello', { name: g.name }), r.tardy >= 7 ? T('attn.tardy', { name: first, n: r.tardy }) : T(r.hs ? 'attn.hs' : 'attn.k8', { name: first, n: r.abs, limit: r.limit }), T('attn.p2'), T('rem.sign')];
  const subject = T('attn.subject', { name: first });
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button></div>
<div class="rem"><h2>${esc(t('attw.notice'))}</h2><div class="rem-i"><div class="rem-h"><b>${esc(g.name)}</b><span>${esc(g.email)} · ${esc(g.phone)} · ${esc(L.toUpperCase())}</span></div>
<p class="rem-s">${esc(subject)}</p>${body.map(l => `<p>${esc(l)}</p>`).join('')}
<div class="btns"><a class="sbtn pri" href="mailto:${esc(g.email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body.join('\n\n'))}">${esc(t('fin.remEmail'))}</a></div></div></div>`;
  openModal();
}

A.students = studentsTabs;
