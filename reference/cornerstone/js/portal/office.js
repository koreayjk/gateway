// Office administration (Family Portal demo): student roster, settings, extra charges,
// family statements and payment reminders. One roster feeds both the student records and billing
// (S.fin.students). All data is fictional and in memory, like the rest of the demo.

// ---------- demo roster details (fictional; 555 numbers and example.com addresses) ----------
const ROSTER = {
  S101: { dob: '2011-03-14', g: [['Daniel & Sarah Kim', '(979) 555-0142', 'kim.family@example.com', 'ko']], pickup: 'Daniel Kim, Sarah Kim', health: '', docs: 'all' },
  S102: { dob: '2017-09-02', g: [['Daniel & Sarah Kim', '(979) 555-0142', 'kim.family@example.com', 'ko']], pickup: 'Daniel Kim, Sarah Kim, Grace Kim', health: 'Peanut allergy · EpiPen in office', docs: 'all' },
  S103: { dob: '2014-05-21', g: [['Rosa Martinez', '(979) 555-0177', 'rosa.martinez@example.com', 'es']], pickup: 'Rosa Martinez, Luis Martinez', health: '', docs: 'all' },
  S104: { dob: '2018-01-11', g: [['Rosa Martinez', '(979) 555-0177', 'rosa.martinez@example.com', 'es']], pickup: 'Rosa Martinez, Luis Martinez', health: 'Asthma · inhaler', docs: 'all' },
  S105: { dob: '2021-06-30', g: [['Rosa Martinez', '(979) 555-0177', 'rosa.martinez@example.com', 'es']], pickup: 'Rosa Martinez, Luis Martinez', health: '', docs: ['app', 'imm', 'reg'] },
  S106: { dob: '2010-02-08', g: [['Laura Johnson', '(979) 555-0110', 'l.johnson@example.com', 'en']], pickup: 'Laura Johnson', health: '', docs: 'all' },
  S107: { dob: '2011-07-19', g: [['Min-jun Park', '(979) 555-0133', 'park.family@example.com', 'ko']], pickup: 'Min-jun Park, Ji-woo Park', health: '', docs: 'all' },
  S108: { dob: '2013-10-03', g: [['Marcus Williams', '(979) 555-0188', 'm.williams@example.com', 'en']], pickup: 'Marcus Williams, Tanya Williams', health: '', docs: 'all' },
  S109: { dob: '2011-04-27', g: [['Wei Lee', '(979) 555-0121', 'wei.lee@example.com', 'zh']], pickup: 'Wei Lee', health: '', docs: 'all' },
  S110: { dob: '2019-12-15', g: [['Jessica Brown', '(979) 555-0165', 'j.brown@example.com', 'en']], pickup: 'Jessica Brown, Mark Brown', health: 'Gluten-free lunch', docs: ['app', 'rec', 'imm', 'reg', 'int'] },
  S111: { dob: '2015-08-09', g: [['Amy Davis', '(979) 555-0199', 'amy.davis@example.com', 'en']], pickup: 'Amy Davis', health: '', docs: ['app', 'reg', 'int'] }
};
// enrollment checklist (Admissions: application, records, immunizations, screenings, interview, registration fee)
const DOCS = ['app', 'rec', 'imm', 'scr', 'int', 'reg'];
S.fin.students.forEach(s => {
  const r = ROSTER[s.id] || {};
  s.dob = r.dob || ''; s.pickup = r.pickup || ''; s.health = r.health || '';
  s.guardians = (r.g || []).map(([name, phone, email, lang]) => ({ name, phone, email, lang }));
  s.docs = r.docs === 'all' ? [...DOCS] : (r.docs || []);
  s.extras = s.extras || [];
});
S.office = { q: '', open: null, adding: false, grade: 'all' };
const guardian = s => s.guardians[0] || { name: '', phone: '', email: '', lang: 'en' };

// ---------- students ----------
function studentsView() {
  const O = S.office, q = O.q.trim().toLowerCase();
  const list = S.fin.students.filter(s => (O.grade === 'all' || (O.grade === 'withdrawn' ? s.withdrawn : !s.withdrawn && band(s.grade) === O.grade))
    && (!q || [s.name, s.family, s.id, guardian(s).name, guardian(s).phone].join(' ').toLowerCase().includes(q)))
    .sort((a, b) => a.grade - b.grade || a.name.localeCompare(b.name));
  const active = S.fin.students.filter(s => !s.withdrawn);
  const missing = active.filter(s => s.docs.length < DOCS.length).length, health = active.filter(s => s.health).length;
  const chip = k => `<button class="${O.grade === k ? 'on' : ''}" aria-pressed="${O.grade === k}" onclick="offGrade('${k}')">${esc(t('off.g.' + k))}</button>`;
  return `<div class="grid4 fin-kpi">
<div class="box kpi"><span>${esc(t('off.kpi.enrolled'))}</span><b>${active.length}</b><small>${esc(t('off.kpi.families', { n: new Set(active.map(s => s.family)).size }))}</small></div>
<div class="box kpi"><span>${esc(t('off.kpi.missing'))}</span><b class="${missing ? 'neg' : ''}">${missing}</b><small>${esc(t('off.kpi.missingSub'))}</small></div>
<div class="box kpi"><span>${esc(t('off.kpi.health'))}</span><b>${health}</b><small>${esc(t('off.kpi.healthSub'))}</small></div>
<div class="box kpi"><span>${esc(t('off.kpi.overdue'))}</span><b class="${active.map(account).some(a => a.status === 'overdue') ? 'neg' : ''}">${active.map(account).filter(a => a.status === 'overdue').length}</b><small><a href="#" onclick="go('fin');return false">${esc(t('off.kpi.toTuition'))}</a></small></div>
</div>
<div class="box"><div class="boxh"><div><h2>${esc(t('off.title'))}</h2><div class="sub">${esc(t('off.sub'))}</div></div>
<div class="fin-tools"><button class="sbtn pri" onclick="offAdd()">${esc(t('off.add'))}</button><button class="sbtn" onclick="offExport()">${esc(t('fin.export'))}</button></div></div>
${O.adding ? offForm(null) : ''}
<div class="fin-bar"><div class="kids fin-filter" role="group" aria-label="${esc(t('off.filter'))}">${['all', 'K', '1-5', '6-12', 'withdrawn'].map(chip).join('')}</div>
<input class="fin-q off-q" type="search" placeholder="${esc(t('off.search'))}" aria-label="${esc(t('off.search'))}" value="${esc(O.q)}" oninput="offSearch(this.value)"></div>
<div class="tbl-wrap"><table class="fin-t off-t"><thead><tr><th>${esc(t('fin.th.student'))}</th><th>${esc(t('off.th.guardian'))}</th><th>${esc(t('off.th.checklist'))}</th><th>${esc(t('off.th.notes'))}</th><th><span class="sr">${esc(t('fin.th.actions'))}</span></th></tr></thead><tbody>
${list.map(s => offRow(s)).join('') || `<tr><td colspan="5" class="empty">${esc(t('fin.none'))}</td></tr>`}
</tbody></table></div></div>`;
}
function offRow(s) {
  const g = guardian(s), done = s.docs.length;
  return `<tr class="${s.withdrawn ? 'st-withdrawn' : ''}"><td><b>${esc(s.name)}</b><small>${esc(finGrade(s))} · ${esc(s.id)}${s.withdrawn ? ' · ' + esc(t('off.withdrawn')) : ''}</small></td>
<td>${esc(g.name)}<small><a href="tel:${esc(g.phone.replace(/[^\d+]/g, ''))}">${esc(g.phone)}</a> · <a href="mailto:${esc(g.email)}">${esc(g.email)}</a></small></td>
<td><div class="months" aria-hidden="true">${DOCS.map(d => `<i class="mc ${s.docs.includes(d) ? 'paid' : 'late'}" title="${esc(t('off.doc.' + d))}"></i>`).join('')}</div><small>${esc(t('off.docsN', { n: done, total: DOCS.length }))}${done < DOCS.length ? ' · ' + esc(t('off.missingList', { list: DOCS.filter(d => !s.docs.includes(d)).map(d => t('off.doc.' + d)).join(', ') })) : ''}</small></td>
<td>${s.health ? `<span class="tag urgent">${esc(s.health)}</span>` : '<small>—</small>'}</td>
<td class="act"><button class="sbtn" onclick="offOpen('${s.id}')">${esc(t('off.edit'))}</button></td></tr>
${S.office.open === s.id ? `<tr class="fin-form"><td colspan="5">${offForm(s)}</td></tr>` : ''}`;
}
// one form for a new student (billing included) and for editing a record
function offForm(s) {
  const n = !s, g = s ? guardian(s) : { name: '', phone: '', email: '', lang: 'en' }, v = x => esc(x == null ? '' : String(x));
  const sel = (name, opts, cur) => `<select name="${name}">${opts.map(([val, lab]) => `<option value="${val}"${String(cur) === String(val) ? ' selected' : ''}>${esc(lab)}</option>`).join('')}</select>`;
  const grades = Array.from({ length: 13 }, (_, i) => [i, i === 0 ? t('fin.k') : t('grade.n', { n: i })]);
  const body = `<form onsubmit="offSave(event,${n ? 'null' : `'${s.id}'`})">
<h3>${esc(n ? t('off.addTitle') : t('off.editTitle', { name: s.name }))}</h3>
<label>${esc(t('off.f.name'))}<input name="name" required value="${v(s && s.name)}" autocomplete="off"></label>
<label>${esc(t('off.f.grade'))}${sel('grade', grades, s ? s.grade : 1)}</label>
<label>${esc(t('off.f.family'))}<input name="family" required value="${v(s && s.family)}" placeholder="${esc(t('off.f.familyPh'))}"></label>
<label>${esc(t('off.f.dob'))}<input name="dob" type="date" value="${v(s && s.dob)}"></label>
<label>${esc(t('off.f.guardian'))}<input name="gname" required value="${v(g.name)}"></label>
<label>${esc(t('off.f.phone'))}<input name="gphone" type="tel" value="${v(g.phone)}"></label>
<label>${esc(t('off.f.email'))}<input name="gemail" type="email" value="${v(g.email)}"></label>
<label>${esc(t('off.f.lang'))}${sel('glang', [['en', 'English'], ['ko', '한국어'], ['zh', '中文'], ['es', 'Español']], g.lang)}</label>
<label class="wide">${esc(t('off.f.pickup'))}<input name="pickup" value="${v(s && s.pickup)}" placeholder="${esc(t('off.f.pickupPh'))}"></label>
<label class="wide">${esc(t('off.f.health'))}<input name="health" value="${v(s && s.health)}" placeholder="${esc(t('off.f.healthPh'))}"></label>
<fieldset class="wide"><legend>${esc(t('off.th.checklist'))}</legend>${DOCS.map(d => `<label class="chk"><input type="checkbox" name="doc_${d}"${s && s.docs.includes(d) ? ' checked' : ''}> ${esc(t('off.doc.' + d))}</label>`).join('')}</fieldset>
${n ? `<label>${esc(t('fin.th.plan'))}${sel('plan', ['I', 'II', 'III'].map(p => [p, t('fin.plan.' + p)]), 'I')}</label>
<label>${esc(t('fin.schedule'))}${sel('schedule', SCHEDULES.map(x => [x, t('fin.sch.' + x)]), 'm10')}</label>` : `<label class="chk"><input type="checkbox" name="withdrawn"${s.withdrawn ? ' checked' : ''}> ${esc(t('off.f.withdrawn'))}</label>`}
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="offCancel()">${esc(t('fin.cancel'))}</button></div>
${n ? `<p class="fin-note">${esc(t('off.addNote'))}</p>` : ''}</form>`;
  return n ? `<div class="fin-form off-new">${body}</div>` : body;
}
function offGrade(k) { S.office.grade = k; render() }
function offSearch(v) { S.office.q = v; const pos = v.length; render(); const i = document.querySelector('.off-q'); if (i) { i.focus(); i.setSelectionRange(pos, pos) } }
function offOpen(id) { S.office.open = S.office.open === id ? null : id; S.office.adding = false; render(); const i = document.querySelector('.fin-form input'); if (i) i.focus() }
function offAdd() { S.office.adding = !S.office.adding; S.office.open = null; render(); const i = document.querySelector('.off-new input'); if (i) i.focus() }
function offCancel() { S.office.adding = false; S.office.open = null; render() }
function offSave(e, id) {
  e.preventDefault(); const f = new FormData(e.target);
  let s = id && S.fin.students.find(x => x.id === id);
  if (!s) {
    const next = Math.max(...S.fin.students.map(x => parseInt(x.id.slice(1), 10))) + 1;
    s = { id: 'S' + next, disc: [], extras: [], plan: f.get('plan'), schedule: f.get('schedule'), docs: [], start: today() };
    S.fin.students.push(s);
  }
  s.name = String(f.get('name')).trim(); s.grade = parseInt(f.get('grade'), 10); s.family = String(f.get('family')).trim();
  s.dob = f.get('dob'); s.pickup = String(f.get('pickup') || '').trim(); s.health = String(f.get('health') || '').trim();
  s.guardians = [{ name: String(f.get('gname')).trim(), phone: String(f.get('gphone') || '').trim(), email: String(f.get('gemail') || '').trim(), lang: f.get('glang') }];
  s.docs = DOCS.filter(d => f.get('doc_' + d));
  if (id) s.withdrawn = !!f.get('withdrawn');
  if (s.plan === 'II' && s.grade > 5) s.plan = 'I';
  S.office.adding = false; S.office.open = null; toast(t(id ? 'fin.saved' : 'off.added', { name: s.name })); render();
}
function offExport() {
  const head = ['student_id', 'name', 'grade', 'family', 'date_of_birth', 'guardian', 'phone', 'email', 'language', 'authorized_pickup', 'health_notes', ...DOCS.map(d => 'checklist_' + d), 'status'];
  const rows = S.fin.students.map(s => { const g = guardian(s); return [s.id, s.name, s.grade, s.family, s.dob, g.name, g.phone, g.email, g.lang, s.pickup, s.health, ...DOCS.map(d => s.docs.includes(d) ? 'yes' : 'no'), s.withdrawn ? 'withdrawn' : 'enrolled'] });
  download(`students-${finToday()}.csv`, [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n'));
  toast(t('fin.exported'));
}

// ---------- extra charges (extended care, late fee, returned payment, Saturday school, detention, other) ----------
function finCharge(id) { S.fin.charging = S.fin.charging === id ? null : id; S.fin.paying = S.fin.editing = null; render(); const i = document.querySelector('.fin-form select'); if (i) i.focus() }
const extraAmount = (kind, qty) => cents({ ec: S.cfg.ecRate * (qty || 1), late: S.cfg.lateFee, nsf: S.cfg.nsf, sat: S.cfg.satSchool, det: S.cfg.detention, other: 0 }[kind]);
function finChargeForm(s) {
  return `<tr class="fin-form"><td colspan="7"><form onsubmit="finSaveCharge(event,'${s.id}')" oninput="finChargeCalc(this)">
<h3>${esc(t('fin.chargeFor', { name: s.name }))}</h3>
<label>${esc(t('fin.chargeType'))}<select name="kind">${EXTRAS.map(k => `<option value="${k}">${esc(t('fin.x.' + k))}</option>`).join('')}</select></label>
<label>${esc(t('fin.hours'))}<input name="qty" type="number" min="0.25" step="0.25" value="1"></label>
<label>${esc(t('fin.amount'))}<input name="amount" type="number" min="0.01" step="0.01" required value="${extraAmount('ec', 1).toFixed(2)}"></label>
<label>${esc(t('fin.date'))}<input name="date" type="date" required value="${finToday()}"></label>
<label class="wide">${esc(t('fin.memo'))}<input name="note" maxlength="80"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="finClose()">${esc(t('fin.cancel'))}</button></div>
${(s.extras || []).length ? `<div class="hist"><b>${esc(t('fin.extras'))}</b>${s.extras.map(x => `<span>${esc(fmt.day(x.date))} · ${esc(t('fin.x.' + x.kind))} · ${money(x.amount)}${x.note ? ' · ' + esc(x.note) : ''}<button type="button" class="link" onclick="finDelCharge('${s.id}','${x.id}')" aria-label="${esc(t('fin.delete'))}">×</button></span>`).join('')}</div>` : ''}
<p class="fin-note">${esc(t('fin.chargeNote', { ec: money(S.cfg.ecRate), late: money(S.cfg.lateFee), nsf: money(S.cfg.nsf), sat: money(S.cfg.satSchool), det: money(S.cfg.detention) }))}</p></form></td></tr>`;
}
// presets fill the amount (extended care: hours × hourly rate); the office can still change it
function finChargeCalc(form) {
  const kind = form.kind.value; form.qty.closest('label').hidden = kind !== 'ec';
  if (document.activeElement !== form.amount) { const a = extraAmount(kind, parseFloat(form.qty.value)); if (a) form.amount.value = a.toFixed(2) }
}
function finSaveCharge(e, id) {
  if (S.role === 'live') return liveFinSaveCharge(e, id);
  e.preventDefault(); const f = new FormData(e.target), s = S.fin.students.find(x => x.id === id), amount = cents(parseFloat(f.get('amount')));
  if (!(amount > 0)) return;
  const kind = f.get('kind'), qty = parseFloat(f.get('qty'));
  s.extras.push({ id: Date.now(), kind, date: f.get('date'), amount, note: String(f.get('note') || '').trim() || (kind === 'ec' ? t('fin.hoursN', { n: qty }) : '') });
  S.fin.charging = null; toast(t('fin.saved')); render();
}
function finDelCharge(id, xid) { if (S.role === 'live') return liveFinDelCharge(xid); const s = S.fin.students.find(x => x.id === id); s.extras = s.extras.filter(x => String(x.id) !== String(xid)); render() }

// ---------- family statement (printable) ----------
function openStatement(family) {
  const kids = S.fin.students.filter(s => s.family === family && !s.withdrawn), asOf = finToday(), accts = kids.map(account);
  const g = guardian(kids[0] || { guardians: [] });
  const label = r => r.label === 'reg' ? 'Registration fee' : r.label === 'year' ? 'Tuition — full year' : r.label === 'sem1' ? 'Tuition — fall semester' : r.label === 'sem2' ? 'Tuition — spring semester'
    : r.label.startsWith('x:') ? ({ ec: 'Extended care', late: 'Late fee', nsf: 'Returned payment fee', sat: 'Saturday school', det: 'Detention fee', other: 'Other' }[r.label.slice(2)] + (r.note ? ` (${r.note})` : '')) : `Tuition — ${new Date(r.label + '-15T12:00:00').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}`;
  const usd = x => (x < 0 ? '−' : '') + '$' + Math.abs(x).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const short = iso => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: '2-digit', day: '2-digit', year: 'numeric' });
  const METHOD = { draft: 'bank draft', card: 'card', check: 'check', cash: 'cash' };
  const owed = accts.reduce((a, x) => a + x.owed, 0), credit = accts.reduce((a, x) => a + x.ahead, 0);
  const billed = accts.reduce((a, x) => a + x.rows.filter(r => r.due <= asOf).reduce((b, r) => b + r.amount, 0), 0), paid = accts.reduce((a, x) => a + x.paid, 0);
  const plan = s => ({ I: 'Plan I · Full day', II: 'Plan II · Core (K–5)', III: 'Plan III · Homeschool' })[s.plan] || '';
  const year = (() => { const y = +asOf.slice(0, 4) - (+asOf.slice(5, 7) < 8 ? 1 : 0); return `${y}–${y + 1}` })();
  // one ledger per student: charges due by the statement date and every payment, with a running balance
  const sec = a => {
    const items = [...a.rows.filter(r => r.due <= asOf).map(r => ({ d: r.due, what: label(r), ch: r.amount, k: 0 })),
      ...S.fin.payments.filter(p => p.student === a.s.id).map(p => ({ d: p.date, what: `Payment received — ${METHOD[p.method] || p.method}${p.note ? ` (${p.note})` : ''}`, pay: p.amount, k: 1 }))]
      .sort((x, y) => x.d.localeCompare(y.d) || x.k - y.k);
    let bal = 0;
    const lines = items.map(x => { bal += (x.ch || 0) - (x.pay || 0); return `<tr><td>${esc(short(x.d))}</td><td>${esc(x.what)}</td><td class="num">${x.ch ? usd(x.ch) : ''}</td><td class="num">${x.pay ? usd(x.pay) : ''}</td><td class="num">${usd(Math.round(bal * 100) / 100)}</td></tr>` }).join('');
    const end = a.owed ? `Balance due ${usd(a.owed)}` : a.ahead ? `Credit ${usd(a.ahead)}` : 'Paid to date';
    const next = a.next ? `Next payment: ${usd(a.next.amount - a.next.paid)} due ${fdDate(a.next.due)}.` : '';
    return `<section class="fd-sec"><h3>${esc(a.s.name)}<span>${esc(a.s.grade === 0 ? 'Kindergarten' : a.s.grade === -1 ? 'Pre-K' : 'Grade ' + a.s.grade)}${plan(a.s) ? ' · ' + esc(plan(a.s)) : ''}</span></h3>
<table class="fd-t"><thead><tr><th>Date</th><th>Description</th><th class="num">Charges</th><th class="num">Payments</th><th class="num">Balance</th></tr></thead><tbody>${lines || '<tr><td colspan="5">No activity yet.</td></tr>'}</tbody>
<tfoot><tr><td colspan="2">${esc(next)}</td><td colspan="3" class="num">${esc(end)}</td></tr></tfoot></table></section>`;
  };
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button><button class="pri" onclick="window.print()">${esc(t('docm.print'))}</button></div>
<div lang="en" class="fdoc">${fdHead({ office: 'Business Office', title: 'Tuition Statement', sub: `School year ${year}`,
    meta: [['Statement date', fdDate(asOf)], ['Account', g.name], ['Students', kids.map(s => s.name).join(', ')]] })}
<div class="fd-sum"><div><dt>Charges to date</dt><dd>${usd(billed)}</dd></div><div><dt>Payments received</dt><dd>${usd(paid)}</dd></div><div class="hl"><dt>${owed ? 'Total balance due' : credit ? 'Total credit' : 'Balance'}</dt><dd>${owed ? usd(owed) : credit ? usd(credit) : '$0.00'}</dd></div></div>
${accts.map(sec).join('')}
<p class="fd-note">Monthly drafts are taken on the ${S.cfg.dueDay}th of each month. Payments are applied to the oldest charge first. Questions: office@bvcca.com · (979) 694-8200 · Monday–Friday, 7:30 AM–3:30 PM.</p>
${fdFoot(S.role === 'live' ? `Statement for ${g.name}` : 'Demo statement — sample data only.', `Issued ${fdDate(today())}`)}</div>`;
  openModal();
}

// ---------- payment reminders, in each guardian's language ----------
async function openReminders(families) {
  const items = [];
  for (const fam of families) {
    const kids = S.fin.students.filter(s => s.family === fam && !s.withdrawn), accts = kids.map(account).filter(a => a.owed > 0);
    if (!accts.length) continue;
    const g = guardian(kids[0]), L = g.lang || 'en';
    await I18N.loadLang(L);
    const T = (k, v) => I18N.tIn(L, k, v), amt = '$' + accts.reduce((a, x) => a + x.owed, 0).toFixed(2);
    const names = accts.map(a => a.s.name.split(' ')[0]).join(', ');
    items.push({ fam, g, L, subject: T('rem.subject'), email: [T('rem.hello', { name: g.name }), T('rem.p1', { names, amount: amt }), T('rem.p2'), T('rem.sign')], sms: T('rem.sms', { names, amount: amt }) });
  }
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button></div>
<div class="rem"><h2>${esc(t('fin.remTitle', { n: items.length }))}</h2><p class="doc-foot">${esc(t('fin.remSub'))}</p>
${items.map((x, i) => `<div class="rem-i"><div class="rem-h"><b>${esc(x.g.name)}</b><span>${[x.g.email, x.g.phone, x.L.toUpperCase()].filter(Boolean).map(esc).join(' · ')}</span></div>
<p class="rem-s">${esc(x.subject)}</p>${x.email.map(l => `<p>${esc(l)}</p>`).join('')}
<p class="rem-sms"><b>${esc(t('fin.remText'))}</b> ${esc(x.sms)}</p>
<div class="btns"><a class="sbtn pri" href="mailto:${esc(x.g.email)}?subject=${encodeURIComponent(x.subject)}&body=${encodeURIComponent(x.email.join('\n\n'))}">${esc(t('fin.remEmail'))}</a><button class="sbtn" onclick="navigator.clipboard && navigator.clipboard.writeText(${esc(JSON.stringify(x.sms))}).then(() => toast(t('fin.copied')))">${esc(t('fin.remCopy'))}</button></div></div>`).join('')}</div>`;
  openModal();
}

// ---------- settings (rates, discounts, fees) ----------
function settingsView() {
  const C = S.cfg, R = C.rates, num = (name, val, step = '0.01', label = '') => `<input name="${name}" type="number" min="0" step="${step}" value="${val}"${label ? ` aria-label="${esc(label)}"` : ''}>`;
  const rate = (p, b, lab) => `<tr><td>${esc(lab)}</td><td>${num(`r_${p}_${b}_y`, R[p][b].y, '0.01', lab + ' · ' + t('set.year'))}</td><td>${num(`r_${p}_${b}_m10`, R[p][b].m10, '0.01', lab + ' · ' + t('set.m10'))}</td><td>${num(`r_${p}_${b}_m12`, R[p][b].m12, '0.01', lab + ' · ' + t('set.m12'))}</td></tr>`;
  return `<form class="settings" onsubmit="saveSettings(event)">
<div class="box"><h2>${esc(t('set.rates'))}</h2><div class="sub">${esc(t('set.ratesSub'))}</div>
<div class="tbl-wrap"><table class="fin-t set-t"><thead><tr><th>${esc(t('fin.th.plan'))}</th><th>${esc(t('set.year'))}</th><th>${esc(t('set.m10'))}</th><th>${esc(t('set.m12'))}</th></tr></thead><tbody>
${rate('I', 'K', t('fin.plan.I') + ' · ' + t('fin.k'))}${rate('I', '1-5', t('fin.plan.I') + ' · 1–5')}${rate('I', '6-12', t('fin.plan.I') + ' · 6–12')}
${rate('II', 'K', t('fin.plan.II') + ' · ' + t('fin.k'))}${rate('II', '1-5', t('fin.plan.II') + ' · 1–5')}${rate('III', 'cls', t('fin.plan.III'))}
</tbody></table></div>
<div class="set-row"><label>${esc(t('set.regI'))}${num('reg_I', R.I.reg)}</label><label>${esc(t('set.regII'))}${num('reg_II', R.II.reg)}</label><label>${esc(t('set.regIII'))}${num('reg_III', R.III.reg)}</label><label>${esc(t('set.dueDay'))}${num('dueDay', C.dueDay, '1')}</label></div></div>
<div class="box"><h2>${esc(t('set.discounts'))}</h2><div class="sub">${esc(t('set.discountsSub'))}</div>
<div class="set-row"><label>${esc(t('set.sib2'))}${num('sib2', C.sib2, '1')}</label><label>${esc(t('set.sib3'))}${num('sib3', C.sib3, '1')}</label><label>${esc(t('set.preYear'))}${num('preYear', C.preYear, '0.5')}</label><label>${esc(t('set.preSem'))}${num('preSem', C.preSem, '0.5')}</label></div></div>
<div class="box"><h2>${esc(t('set.fees'))}</h2><div class="sub">${esc(t('set.feesSub'))}</div>
<div class="set-row"><label>${esc(t('fin.x.late'))}${num('lateFee', C.lateFee)}</label><label>${esc(t('set.grace'))}${num('lateGrace', C.lateGrace, '1')}</label><label class="chk"><input type="checkbox" name="autoLate"${C.autoLate ? ' checked' : ''}> ${esc(t('set.autoLate'))}</label>
<label>${esc(t('fin.x.nsf'))}${num('nsf', C.nsf)}</label><label>${esc(t('set.ecRate'))}${num('ecRate', C.ecRate)}</label><label>${esc(t('fin.x.sat'))}${num('satSchool', C.satSchool)}</label><label>${esc(t('fin.x.det'))}${num('detention', C.detention)}</label></div></div>
<div class="set-actions"><button class="sbtn pri">${esc(t('set.save'))}</button><button type="button" class="sbtn" onclick="resetSettings()">${esc(t('set.reset'))}</button><button type="button" class="sbtn" onclick="go('fin')">${esc(t('set.back'))}</button></div>
</form>`;
}
function saveSettings(e) {
  e.preventDefault(); const f = new FormData(e.target), C = S.cfg, n = k => Math.max(0, parseFloat(f.get(k)) || 0);
  [['I', 'K'], ['I', '1-5'], ['I', '6-12'], ['II', 'K'], ['II', '1-5'], ['III', 'cls']].forEach(([p, b]) => ['y', 'm10', 'm12'].forEach(k => { C.rates[p][b][k] = cents(n(`r_${p}_${b}_${k}`)) }));
  ['I', 'II', 'III'].forEach(p => { C.rates[p].reg = cents(n('reg_' + p)) });
  C.dueDay = Math.min(28, Math.max(1, Math.round(n('dueDay')) || 7));
  ['sib2', 'sib3', 'preYear', 'preSem'].forEach(k => { C[k] = Math.min(100, n(k)) });
  ['lateFee', 'nsf', 'ecRate', 'satSchool', 'detention'].forEach(k => { C[k] = cents(n(k)) });
  C.lateGrace = Math.round(n('lateGrace')); C.autoLate = !!f.get('autoLate');
  if (S.role === 'live') return liveFinSaveCfg('set.saved');
  toast(t('set.saved')); render();
}
function resetSettings() { S.cfg = JSON.parse(JSON.stringify(CFG_DEFAULT)); if (S.role === 'live') return liveFinSaveCfg('set.resetDone'); toast(t('set.resetDone')); render() }

A.students = studentsView;
A.settings = settingsView;
