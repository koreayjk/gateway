// Tuition & billing for the school office (Family Portal demo, in-memory like the rest of the demo).
// Rates come from the school's 2026-27 tuition sheet; discounts follow the tuition brochure:
// 25% off the 2nd child's tuition and 50% off each additional child, 5% off when the year is paid
// in advance and 4% per semester paid in advance (deadline August 1), plus custom discounts
// (scholarship, staff, ...). Monthly drafts are due on the 7th: Aug–May (10 months) or Aug–Jul (12).
// The office sets each student up once; balances, arrears and prepayments then compute themselves.

const FIN_YEAR = 2026;                       // school year 2026-27 starts in August 2026
const RATES = {                              // annual tuition and the sheet's monthly amounts
  I: { reg: 350, K: { y: 8736.55, m10: 873.65, m12: 728.05 }, '1-5': { y: 9553.72, m10: 955.37, m12: 796.14 }, '6-12': { y: 9842.13, m10: 984.21, m12: 820.18 } },
  II: { reg: 300, K: { y: 7028.89, m10: 702.89, m12: 585.74 }, '1-5': { y: 8434.91, m10: 843.50, m12: 702.91 } },
  III: { reg: 175, cls: { y: 1230.26, m10: 123.03, m12: 102.52 } }
};
// Editable in Settings. Defaults: 2026-27 tuition sheet, tuition brochure and Student Handbook.
const CFG_DEFAULT = {
  rates: RATES, dueDay: 7, sib2: 25, sib3: 50, preYear: 5, preSem: 4,
  lateFee: 30, lateGrace: 10, autoLate: false, nsf: 25, ecRate: 7.5, satSchool: 60, detention: 7.5
};
S.cfg = JSON.parse(JSON.stringify(CFG_DEFAULT));
const EXTRAS = ['ec', 'late', 'nsf', 'sat', 'det', 'other'];       // extra-charge presets
const SCHEDULES = ['m10', 'm12', 'sem', 'year'];
const METHODS = ['draft', 'card', 'check', 'cash'];
const cents = x => Math.round(x * 100) / 100;
const band = g => g <= 0 ? 'K' : g <= 5 ? '1-5' : '6-12';
const money = x => new Intl.NumberFormat(I18N.lang === 'zh' ? 'zh-CN' : I18N.lang, { style: 'currency', currency: 'USD' }).format(x);
const monthTxt = d => new Intl.DateTimeFormat(I18N.lang === 'zh' ? 'zh-CN' : I18N.lang, { year: 'numeric', month: 'long' }).format(new Date(d.slice(0, 7) + '-15T12:00:00'));
const finGrade = s => s.grade === -1 ? t('live.stu.prek') : s.grade === 0 ? t('fin.k') : gradeTxt(s);
const finSid = s => s.code || s.id;          // what the office sees and types: the student code in the live portal
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
// the 12 billing months of the school year: Aug 2026 … Jul 2027
const MONTHS = Array.from({ length: 12 }, (_, i) => { const m = (7 + i) % 12 + 1, y = FIN_YEAR + (m < 8 ? 1 : 0); return { y, m, key: iso(y, m, 1).slice(0, 7) } });

// ---------- demo accounts (fictional families; the Kim children match the parent demo) ----------
S.fin = {
  asOf: null,                                // null = today
  filter: 'all', q: '', editing: null, paying: null,
  students: [
    { id: 'S101', name: 'Grace Kim', family: 'Kim', grade: 10, plan: 'I', schedule: 'm10', disc: [], pattern: 'ontime' },
    { id: 'S102', name: 'Joshua Kim', family: 'Kim', grade: 4, plan: 'I', schedule: 'm10', disc: [], pattern: 'ontime' },
    { id: 'S103', name: 'Sofia Martinez', family: 'Martinez', grade: 7, plan: 'I', schedule: 'm12', disc: [], pattern: 'ontime' },
    { id: 'S104', name: 'Lucas Martinez', family: 'Martinez', grade: 3, plan: 'I', schedule: 'm12', disc: [], pattern: 'ontime' },
    { id: 'S105', name: 'Mia Martinez', family: 'Martinez', grade: 0, plan: 'II', schedule: 'm12', disc: [], pattern: 'behind1' },
    { id: 'S106', name: 'Emma Johnson', family: 'Johnson', grade: 11, plan: 'I', schedule: 'year', disc: [], pattern: 'ontime' },
    { id: 'S107', name: 'Daniel Park', family: 'Park', grade: 10, plan: 'I', schedule: 'sem', disc: [], pattern: 'ontime' },
    { id: 'S108', name: 'Noah Williams', family: 'Williams', grade: 8, plan: 'I', schedule: 'm10', disc: [], pattern: 'behind2' },
    { id: 'S109', name: 'Hannah Lee', family: 'Lee', grade: 10, plan: 'I', schedule: 'm10', disc: [{ kind: 'pct', value: 10, note: 'Scholarship' }], pattern: 'ahead2' },
    { id: 'S110', name: 'Ava Brown', family: 'Brown', grade: 2, plan: 'II', schedule: 'm10', disc: [], pattern: 'ontime' },
    { id: 'S111', name: 'Ethan Davis', family: 'Davis', grade: 6, plan: 'III', classes: 2, schedule: 'm10', disc: [], pattern: 'behind1' }
  ],
  payments: []                               // { id, student, date, amount, method, note }
};

const finToday = () => S.fin.asOf || today();
// annual tuition before discounts
function baseAnnual(s) {
  const r = S.cfg.rates[s.plan];
  if (s.plan === 'III') return cents(r.cls.y * (s.classes || 1));
  return (r[band(s.grade)] || r['1-5']).y;
}
function baseMonthly(s, sch) {
  const r = S.cfg.rates[s.plan], k = sch === 'm12' ? 'm12' : 'm10';
  if (s.plan === 'III') return cents(r.cls[k] * (s.classes || 1));
  return (r[band(s.grade)] || r['1-5'])[k];
}
// sibling order within a family: highest tuition first pays full, 2nd gets 25%, 3rd+ 50%
function siblingPct(s) {
  if (s.noSibling) return 0;
  const fam = S.fin.students.filter(x => x.family === s.family && !x.noSibling && !x.withdrawn)
    .sort((a, b) => baseAnnual(b) - baseAnnual(a) || a.id.localeCompare(b.id));
  const i = fam.indexOf(s);
  return i <= 0 ? 0 : i === 1 ? S.cfg.sib2 : S.cfg.sib3;
}
// the student's charges for the year: registration + tuition installments, after discounts
function charges(s) {
  const sib = siblingPct(s), pre = s.schedule === 'year' ? S.cfg.preYear : s.schedule === 'sem' ? S.cfg.preSem : 0;
  const custPct = s.disc.filter(d => d.kind === 'pct').reduce((a, d) => a + d.value, 0);
  const custAmt = s.disc.filter(d => d.kind === 'amt').reduce((a, d) => a + d.value, 0);   // dollars off each month
  const pct = Math.min(100, sib + pre + custPct);
  // students who join mid-year (s.start = 'YYYY-MM-DD') are billed from that month on
  const start = s.start && s.start > iso(FIN_YEAR, 7, 31) ? s.start : null;
  const out = [{ due: start || iso(FIN_YEAR, 7, 1), label: 'reg', amount: S.cfg.rates[s.plan].reg }];
  if (s.schedule === 'year') {
    out.push({ due: iso(FIN_YEAR, 8, 1), label: 'year', amount: cents(Math.max(0, baseAnnual(s) * (1 - pct / 100) - custAmt * 10)) });
  } else if (s.schedule === 'sem') {
    const half = cents(Math.max(0, baseAnnual(s) / 2 * (1 - pct / 100) - custAmt * 5));
    out.push({ due: iso(FIN_YEAR, 8, 1), label: 'sem1', amount: half }, { due: iso(FIN_YEAR + 1, 1, S.cfg.dueDay), label: 'sem2', amount: half });
  } else {
    const n = s.schedule === 'm12' ? 12 : 10, each = cents(Math.max(0, baseMonthly(s, s.schedule) * (1 - pct / 100) - custAmt));
    // a student who starts after this month's due day pays that month's installment on the day they start
    MONTHS.slice(0, n).filter(mo => !start || mo.key >= start.slice(0, 7)).forEach(mo => { const d = iso(mo.y, mo.m, S.cfg.dueDay); out.push({ due: start && d < start ? start : d, label: mo.key, amount: each }) });
  }
  (s.extras || []).forEach(x => out.push({ due: x.date, label: 'x:' + x.kind, amount: x.amount, note: x.note, xid: x.id }));
  out.sort((a, b) => a.due.localeCompare(b.due));
  return { list: out, pct, sib, pre, custPct, custAmt };
}
// payments applied oldest charge first; status as of the given date
const addDays = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return x.toISOString().slice(0, 10) };
const isInstall = l => /^\d{4}-\d{2}$/.test(l) || l === 'sem1' || l === 'sem2' || l === 'year';
function allocate(list, pool) { return list.map(c => { const cover = Math.min(pool, c.amount); pool = cents(pool - cover); return { ...c, paid: cents(cover) } }) }
function account(s) {
  const asOf = finToday(), ch = charges(s), pays = S.fin.payments.filter(p => p.student === s.id);
  const paid = cents(pays.reduce((a, p) => a + p.amount, 0));
  let rows = allocate(ch.list, paid);
  // automatic late fee (Settings): one per installment still unpaid after the grace period
  if (S.cfg.autoLate && S.cfg.lateFee > 0) {
    const late = rows.filter(r => isInstall(r.label) && r.paid < r.amount - 0.004 && addDays(r.due, S.cfg.lateGrace) <= asOf)
      .map(r => ({ due: addDays(r.due, S.cfg.lateGrace), label: 'x:late', amount: S.cfg.lateFee, auto: true }));
    if (late.length) { ch.list = [...ch.list, ...late].sort((a, b) => a.due.localeCompare(b.due)); rows = allocate(ch.list, paid) }
  }
  const dueNow = rows.filter(r => r.due <= asOf), dueSum = dueNow.reduce((a, r) => a + r.amount, 0);
  const owed = cents(dueSum - Math.min(paid, dueSum));
  const unpaidDue = dueNow.filter(r => r.paid < r.amount - 0.004);
  const ahead = cents(paid - dueSum);
  const total = cents(ch.list.reduce((a, r) => a + r.amount, 0));
  let status = 'current';
  if (owed > 0.004) status = unpaidDue.some(r => r.due < asOf) ? 'overdue' : 'due';
  else if (ahead > 0.004) status = paid >= total - 0.004 ? 'paidFull' : 'prepaid';
  const next = rows.find(r => r.due > asOf && r.paid < r.amount);
  return { s, ch, rows, paid, owed: owed > 0 ? owed : 0, ahead: ahead > 0 ? ahead : 0, total, status, unpaidDue, next, lateMonths: unpaidDue.filter(r => isInstall(r.label)).length };
}

// demo payment history, generated relative to the as-of date so the demo always looks lived-in
(function seedPayments() {
  let id = 1;
  const asOf = today();
  S.fin.students.forEach(s => {
    const due = charges(s).list;
    const pastDue = due.filter(c => c.due <= asOf);
    let pay = pastDue;
    if (s.pattern === 'behind1') pay = pastDue.slice(0, Math.max(1, pastDue.length - 1));
    if (s.pattern === 'behind2') pay = pastDue.slice(0, Math.max(1, pastDue.length - 2));
    if (s.pattern === 'ahead2') pay = due.slice(0, pastDue.length + 2);
    pay.forEach(c => {
      const d = c.due > asOf ? asOf : (c.label === 'reg' ? iso(FIN_YEAR, 6, 20) : c.due);
      S.fin.payments.push({ id: id++, student: s.id, date: d, amount: c.amount, method: c.label === 'reg' ? 'check' : 'draft', note: '' });
    });
  });
})();

// ---------- view ----------
function finView() {
  const F = S.fin, accts = F.students.filter(s => !s.withdrawn).map(account), asOf = finToday();
  const ym = asOf.slice(0, 7);
  const thisMonth = accts.reduce((a, x) => a + x.rows.filter(r => r.due.slice(0, 7) === ym).reduce((b, r) => b + r.amount, 0), 0);
  const collected = F.payments.filter(p => p.date.slice(0, 7) === ym).reduce((a, p) => a + p.amount, 0);
  const overdue = accts.filter(a => a.status === 'overdue'), arrears = overdue.reduce((a, x) => a + x.owed, 0);
  const credit = accts.reduce((a, x) => a + (x.status === 'prepaid' ? x.ahead : 0), 0);
  const counts = { all: accts.length, overdue: overdue.length, due: accts.filter(a => a.status === 'due').length, prepaid: accts.filter(a => a.status === 'prepaid' || a.status === 'paidFull').length, current: accts.filter(a => a.status === 'current').length };
  const q = F.q.trim().toLowerCase();
  const shown = accts.filter(a => (F.filter === 'all' || a.status === F.filter || (F.filter === 'prepaid' && a.status === 'paidFull')) && (!q || (a.s.name + ' ' + a.s.family + ' ' + a.s.id).toLowerCase().includes(q)))
    .sort((a, b) => ({ overdue: 0, due: 1, current: 2, prepaid: 3, paidFull: 4 }[a.status] - { overdue: 0, due: 1, current: 2, prepaid: 3, paidFull: 4 }[b.status]) || a.s.family.localeCompare(b.s.family));
  const chip = (k) => `<button class="${F.filter === k ? 'on' : ''}" aria-pressed="${F.filter === k}" onclick="finFilter('${k}')">${esc(t('fin.f.' + k))} <span>${counts[k]}</span></button>`;
  return `<div class="grid4 fin-kpi">
<div class="box kpi"><span>${esc(t('fin.kpi.month'))}</span><b>${money(thisMonth)}</b><small>${esc(t('fin.kpi.monthSub', { month: monthTxt(asOf) }))}</small></div>
<div class="box kpi"><span>${esc(t('fin.kpi.collected'))}</span><b>${money(collected)}</b><small>${esc(t('fin.kpi.collectedSub'))}</small></div>
<div class="box kpi"><span>${esc(t('fin.kpi.arrears'))}</span><b class="${arrears > 0 ? 'neg' : ''}">${money(arrears)}</b><small>${esc(t('fin.kpi.arrearsSub', { n: overdue.length }))}</small></div>
<div class="box kpi"><span>${esc(t('fin.kpi.credit'))}</span><b>${money(credit)}</b><small>${esc(t('fin.kpi.creditSub'))}</small></div>
</div>
<div class="box"><div class="boxh"><div><h2>${esc(t('fin.title'))}</h2><div class="sub">${esc(t('fin.sub'))}</div></div>
<div class="fin-tools"><label>${esc(t('fin.asOf'))} <input type="date" value="${asOf}" onchange="finAsOf(this.value)"></label>
${overdue.length ? `<button class="sbtn gold" onclick="openReminders(${esc(JSON.stringify([...new Set(overdue.map(x => x.s.family))]))})">${esc(t('fin.remindAll', { n: overdue.length }))}</button>` : ''}<button class="sbtn" onclick="go('settings')">${esc(t('fin.settings'))}</button><button class="sbtn" onclick="finExport()">${esc(t('fin.export'))}</button><label class="sbtn file">${esc(t('fin.import'))}<input type="file" accept=".csv,text/csv" onchange="finImport(this)" hidden></label><button class="sbtn" onclick="finTemplate()">${esc(t('fin.template'))}</button></div></div>
<div class="fin-bar"><div class="kids fin-filter" role="group" aria-label="${esc(t('fin.filter'))}">${['all', 'overdue', 'due', 'prepaid', 'current'].map(chip).join('')}</div>
<input class="fin-q" type="search" placeholder="${esc(t('fin.search'))}" aria-label="${esc(t('fin.search'))}" value="${esc(F.q)}" oninput="finSearch(this.value)"></div>
<div class="tbl-wrap"><table class="fin-t"><thead><tr><th>${esc(t('fin.th.student'))}</th><th>${esc(t('fin.th.plan'))}</th><th>${esc(t('fin.th.installment'))}</th><th>${esc(t('fin.th.discounts'))}</th><th>${esc(t('fin.th.year'))}</th><th>${esc(t('fin.th.balance'))}</th><th><span class="sr">${esc(t('fin.th.actions'))}</span></th></tr></thead><tbody>
${shown.map(finRow).join('') || `<tr><td colspan="7" class="empty">${esc(t('fin.none'))}</td></tr>`}
</tbody></table></div>
<p class="fin-note">${esc(t('fin.note'))}</p></div>`;
}
function finRow(a) {
  const s = a.s, ch = a.ch, inst = ch.list.find(r => isInstall(r.label));
  const tags = [];
  if (ch.sib) tags.push(`<span class="tag gold">${esc(t('fin.d.sibling', { pct: ch.sib }))}</span>`);
  if (ch.pre) tags.push(`<span class="tag green">${esc(t('fin.d.prepay', { pct: ch.pre }))}</span>`);
  s.disc.forEach(d => tags.push(`<span class="tag">${esc(d.note || t('fin.d.custom'))} ${d.kind === 'pct' ? d.value + '%' : '−' + money(d.value)}</span>`));
  const extras = a.rows.filter(r => r.label.startsWith('x:'));
  if (extras.length) tags.push(`<span class="tag urgent">${esc(t('fin.extrasN', { n: extras.length, amount: money(extras.reduce((x, r) => x + r.amount, 0)) }))}</span>`);
  const cells = a.rows.filter(r => isInstall(r.label)).map(r => {
    const st = r.paid >= r.amount - 0.004 ? (r.due > finToday() ? 'ahead' : 'paid') : r.due <= finToday() ? (r.paid > 0 ? 'partial' : 'late') : 'up';
    return `<i class="mc ${st}" title="${esc(r.label.length === 7 ? monthTxt(r.due) : t('fin.sch.' + r.label))}: ${esc(t('fin.c.' + st))} · ${money(r.paid)} / ${money(r.amount)}"></i>`;
  }).join('');
  const bal = a.status === 'overdue' || a.status === 'due' ? `<b class="neg">${money(a.owed)}</b><small>${esc(a.status === 'overdue' ? t('fin.lateN', { n: a.lateMonths || 1 }) : t('fin.dueNow'))}</small>`
    : a.status === 'prepaid' ? `<b class="pos">+${money(a.ahead)}</b><small>${esc(t('fin.prepaidSub'))}</small>`
      : a.status === 'paidFull' ? `<b class="pos">${money(0)}</b><small>${esc(t('fin.paidFull'))}</small>`
        : `<b>${money(0)}</b><small>${a.next ? esc(t('fin.nextDue', { date: fmt.day(a.next.due), amount: money(a.next.amount - a.next.paid) })) : ''}</small>`;
  const planTxt = `${esc(t('fin.plan.' + s.plan))}${s.plan === 'III' ? ' × ' + (s.classes || 1) : ''} · ${esc(finGrade(s))}`;
  return `<tr class="st-${a.status}"><td><b>${esc(s.name)}</b><small>${esc(s.famLabel || t('fin.family', { name: s.family }))} · ${esc(finSid(s))}</small></td>
<td>${planTxt}<small>${esc(t('fin.sch.' + s.schedule))}</small></td>
<td><b>${money(inst ? inst.amount : 0)}</b><small>${esc(t('fin.sch.per.' + s.schedule))}</small></td>
<td class="tags">${tags.join(' ') || '<small>—</small>'}</td>
<td><div class="months" aria-hidden="true">${cells}</div><small>${esc(t('fin.paidOf', { paid: money(a.paid), total: money(a.total) }))}</small></td>
<td class="bal">${bal}</td>
<td class="act"><button class="sbtn pri" onclick="finPay('${s.id}')">${esc(t('fin.recordPay'))}</button><button class="sbtn" onclick="finCharge('${s.id}')">${esc(t('fin.addCharge'))}</button><button class="sbtn" onclick="finEdit('${s.id}')">${esc(t('fin.setup'))}</button><button class="sbtn" onclick="openStatement('${esc(s.family)}')">${esc(t('fin.statement'))}</button>${a.status === 'overdue' ? `<button class="sbtn gold" onclick="openReminders(['${s.family}'])">${esc(t('fin.remind'))}</button>` : ''}</td></tr>
${S.fin.paying === s.id ? finPayForm(a) : ''}${S.fin.editing === s.id ? finEditForm(s) : ''}${S.fin.charging === s.id ? finChargeForm(s) : ''}`;
}
function finPayForm(a) {
  const amt = a.owed || (a.next ? cents(a.next.amount - a.next.paid) : 0);
  return `<tr class="fin-form"><td colspan="7"><form onsubmit="finSavePay(event,'${a.s.id}')">
<h3>${esc(t('fin.payFor', { name: a.s.name }))}</h3>
<label>${esc(t('fin.amount'))}<input name="amount" type="number" step="0.01" min="0.01" required value="${amt.toFixed(2)}"></label>
<label>${esc(t('fin.date'))}<input name="date" type="date" required value="${finToday()}"></label>
<label>${esc(t('fin.method'))}<select name="method">${METHODS.map(m => `<option value="${m}">${esc(t('fin.m.' + m))}</option>`).join('')}</select></label>
<label class="wide">${esc(t('fin.memo'))}<input name="note" maxlength="80"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="finClose()">${esc(t('fin.cancel'))}</button></div>
${finHistory(a.s.id)}</form></td></tr>`;
}
function finHistory(id) {
  const ps = S.fin.payments.filter(p => p.student === id).sort((a, b) => b.date.localeCompare(a.date));
  if (!ps.length) return '';
  return `<div class="hist"><b>${esc(t('fin.history'))}</b>${ps.map(p => `<span>${esc(fmt.day(p.date))} · ${money(p.amount)} · ${esc(t('fin.m.' + p.method))}${p.note ? ' · ' + esc(p.note) : ''}<button type="button" class="link" onclick="finDelPay('${p.id}')" aria-label="${esc(t('fin.delete'))}">×</button></span>`).join('')}</div>`;
}
function finEditForm(s) {
  const pct = s.disc.find(d => d.kind === 'pct'), amt = s.disc.find(d => d.kind === 'amt');
  return `<tr class="fin-form"><td colspan="7"><form onsubmit="finSaveEdit(event,'${s.id}')">
<h3>${esc(t('fin.setupFor', { name: s.name }))}</h3>
<label>${esc(t('fin.th.plan'))}<select name="plan">${['I', 'II', 'III'].map(p => `<option value="${p}"${s.plan === p ? ' selected' : ''}>${esc(t('fin.plan.' + p))}</option>`).join('')}</select></label>
<label>${esc(t('fin.classes'))}<input name="classes" type="number" min="1" max="8" value="${s.classes || 1}"></label>
<label>${esc(t('fin.schedule'))}<select name="schedule">${SCHEDULES.map(x => `<option value="${x}"${s.schedule === x ? ' selected' : ''}>${esc(t('fin.sch.' + x))}</option>`).join('')}</select></label>
<label class="chk"><input name="sibling" type="checkbox"${s.noSibling ? '' : ' checked'}> ${esc(t('fin.siblingAuto'))}</label>
<label>${esc(t('fin.customPct'))}<input name="pct" type="number" min="0" max="100" step="1" value="${pct ? pct.value : ''}"></label>
<label>${esc(t('fin.customAmt'))}<input name="amt" type="number" min="0" step="0.01" value="${amt ? amt.value : ''}"></label>
<label class="wide">${esc(t('fin.customNote'))}<input name="note" maxlength="40" value="${esc((pct || amt || {}).note || '')}" placeholder="${esc(t('fin.customNotePh'))}"></label>
<div class="btns"><button class="sbtn pri">${esc(t('fin.save'))}</button><button type="button" class="sbtn" onclick="finClose()">${esc(t('fin.cancel'))}</button></div>
<p class="fin-note">${esc(t('fin.setupNote'))}</p></form></td></tr>`;
}

// ---------- actions ----------
function finFilter(k) { S.fin.filter = k; render() }
function finSearch(v) { S.fin.q = v; const pos = v.length; render(); const i = document.querySelector('.fin-q'); if (i) { i.focus(); i.setSelectionRange(pos, pos) } }
function finAsOf(v) { S.fin.asOf = v || null; render() }
function finPay(id) { S.fin.paying = S.fin.paying === id ? null : id; S.fin.editing = S.fin.charging = null; render(); const i = document.querySelector('.fin-form input[name=amount]'); if (i) i.focus() }
function finEdit(id) { S.fin.editing = S.fin.editing === id ? null : id; S.fin.paying = S.fin.charging = null; render(); const i = document.querySelector('.fin-form select'); if (i) i.focus() }
function finClose() { S.fin.editing = S.fin.paying = S.fin.charging = null; render() }
function finSavePay(e, id) {
  if (S.role === 'live') return liveFinSavePay(e, id);
  e.preventDefault(); const f = new FormData(e.target), amount = cents(parseFloat(f.get('amount')));
  if (!(amount > 0)) return;
  S.fin.payments.push({ id: Date.now(), student: id, date: f.get('date'), amount, method: f.get('method'), note: String(f.get('note') || '').trim() });
  S.fin.paying = null; toast(t('fin.saved')); render();
}
function finDelPay(pid) { if (S.role === 'live') return liveFinDelPay(pid); S.fin.payments = S.fin.payments.filter(p => String(p.id) !== String(pid)); render() }
function finSaveEdit(e, id) {
  if (S.role === 'live') return liveFinSaveEdit(e, id);
  e.preventDefault(); const f = new FormData(e.target), s = S.fin.students.find(x => x.id === id);
  s.plan = f.get('plan'); s.classes = Math.max(1, parseInt(f.get('classes'), 10) || 1); s.schedule = f.get('schedule');
  if (s.plan === 'II' && s.grade > 5) s.plan = 'I';           // Plan II is K–5 only
  s.noSibling = !f.get('sibling');
  const note = String(f.get('note') || '').trim(), pct = parseFloat(f.get('pct')), amt = parseFloat(f.get('amt'));
  s.disc = [];
  if (pct > 0) s.disc.push({ kind: 'pct', value: Math.min(100, pct), note });
  if (amt > 0) s.disc.push({ kind: 'amt', value: cents(amt), note });
  S.fin.editing = null; toast(t('fin.saved')); render();
}

// ---------- spreadsheet exchange (CSV opens in Excel and Google Sheets) ----------
const csvCell = v => /[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v);
function download(name, text) {
  const url = URL.createObjectURL(new Blob(['﻿' + text], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
}
function finExport() {
  const head = ['student_id', 'name', 'family', 'grade', 'plan', 'classes', 'schedule', 'sibling_discount_pct', 'prepay_discount_pct', 'custom_pct', 'custom_amount_per_month', 'custom_note', 'installment', 'year_total', 'paid', 'balance_due', 'credit', 'status'];
  const rows = S.fin.students.map(account).map(a => [finSid(a.s), a.s.name, a.s.family, a.s.grade, a.s.plan, a.s.classes || '', a.s.schedule, a.ch.sib, a.ch.pre, a.ch.custPct || '', a.ch.custAmt || '', (a.s.disc[0] || {}).note || '',
    (a.ch.list.find(r => isInstall(r.label)) || {}).amount, a.total, a.paid, a.owed, a.ahead, a.status]);
  const pays = [['payment_date', 'student_id', 'amount', 'method', 'note'], ...S.fin.payments.map(p => [p.date, finSid(S.fin.students.find(s => s.id === p.student) || { id: p.student }), p.amount, p.method, p.note])];
  download(`tuition-${finToday()}.csv`, [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n\r\n' + pays.map(r => r.map(csvCell).join(',')).join('\r\n'));
  toast(t('fin.exported'));
}
function finTemplate() {
  download('tuition-payments-template.csv', 'payment_date,student_id,amount,method,note\r\n' + `${finToday()},${S.fin.students[0] ? finSid(S.fin.students[0]) : 'S101'},873.65,draft,\r\n`);
}
function parseCsv(text) {
  const rows = []; let row = [], cell = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) { if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ } else if (c === '"') q = false; else cell += c }
    else if (c === '"') q = true; else if (c === ',') { row.push(cell); cell = '' } else if (c === '\n' || c === '\r') { if (c === '\r' && text[i + 1] === '\n') i++; row.push(cell); rows.push(row); row = []; cell = '' } else cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(x => x.trim()));
}
// reads payments from any CSV whose header has payment_date, student_id and amount (extra columns are ignored);
// student_id is the student's code (live) or id (demo)
function finParsePayments(text) {
  const rows = parseCsv(text.replace(/^﻿/, ''));
  const hi = rows.findIndex(r => r.map(x => x.trim().toLowerCase()).includes('payment_date'));
  if (hi < 0) return { items: [], skipped: rows.length };
  const h = rows[hi].map(x => x.trim().toLowerCase()), col = n => h.indexOf(n);
  const items = []; let skipped = 0;
  rows.slice(hi + 1).forEach(r => {
    const date = (r[col('payment_date')] || '').trim(), id = (r[col('student_id')] || '').trim(), amount = cents(parseFloat(r[col('amount')]));
    const method = METHODS.includes((r[col('method')] || '').trim()) ? r[col('method')].trim() : 'check';
    const s = S.fin.students.find(x => x.id === id || (x.code && x.code === id));
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !s || !(amount > 0)) { skipped++; return }
    items.push({ student: s.id, date, amount, method, note: col('note') >= 0 ? (r[col('note')] || '').trim() : '' });
  });
  return { items, skipped };
}
function finImportText(text) {
  const { items, skipped } = finParsePayments(text);
  items.forEach((p, i) => S.fin.payments.push({ id: Date.now() + i, ...p }));
  return { added: items.length, skipped };
}
function finImport(input) {
  const file = input.files[0]; if (!file) return;
  file.text().then(async text => {
    input.value = '';
    const r = S.role === 'live' ? await liveFinImport(text) : finImportText(text);
    if (r) { toast(t('fin.imported', { added: r.added, skipped: r.skipped })); render() }
  });
}

A.fin = finView;
