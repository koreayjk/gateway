// Live tuition & billing (Supabase). The office's Tuition page and Settings reuse the demo's
// views and arithmetic (js/portal/finance.js, office.js): this module fills S.fin and S.cfg from
// the database and writes the office's changes back. Balances are never stored; account() computes
// them from the setup, extra charges and payments (oldest charge first).
//   * office (admin): set up each student once, record and import payments, add extra charges,
//     statements, reminders, rates in Settings
//   * parents: their children's balance, month by month, and the payment history (read only, RLS)
// Families (sibling discount, statements, reminders) are the students who share a parent account.

const liveFinStudents = () => liveIsAdmin() ? LIVE.students : LIVE.kids;
// parents of each student: the office reads them from account_list(), a parent is the parent
function liveFinParents(id) {
  if (!liveIsAdmin()) return [{ id: LIVE.user.id, full_name: LIVE.profile.full_name, email: LIVE.user.email || '', lang: LIVE.profile.lang || 'en' }];
  return LIVE.accts.filter(a => a.role === 'parent' && (a.students || []).includes(id));
}
// students linked through any shared parent form one family (union of the parent links)
function liveFinFamilies(studs) {
  const root = {}, find = x => root[x] === x ? x : (root[x] = find(root[x]));
  studs.forEach(s => { root[s.id] = s.id });
  if (liveIsAdmin()) LIVE.accts.filter(a => a.role === 'parent').forEach(a => {
    const ids = (a.students || []).filter(id => root[id]);
    ids.slice(1).forEach(id => { root[find(id)] = find(ids[0]) });
  }); else studs.forEach(s => { root[find(s.id)] = find(studs[0].id) });
  const fam = {};
  studs.forEach(s => { const r = find(s.id); (fam[r] = fam[r] || []).push(s) });
  return fam;
}
async function liveLoadTuition() {
  const sb = LIVE.sb, y = FIN_YEAR;
  const [cf, ac, ch, pay] = await Promise.all([
    sb.from('billing_settings').select('cfg').eq('school_year', y).limit(1),
    sb.from('tuition_accounts').select('student_id,plan,classes,schedule,starts_on,sibling_discount,discounts').eq('school_year', y),
    sb.from('tuition_charges').select('id,student_id,kind,charged_on,amount,note').eq('school_year', y).order('charged_on'),
    sb.from('payments').select('id,student_id,paid_on,amount,method,note').eq('school_year', y).order('paid_on').limit(20000)
  ]);
  // stored settings over the defaults, so a key added later still has a value
  const cfg = JSON.parse(JSON.stringify(CFG_DEFAULT)), saved = !cf.error && cf.data && cf.data[0] ? cf.data[0].cfg : null;
  if (saved) for (const k of Object.keys(cfg)) if (saved[k] !== undefined) cfg[k] = k === 'rates' ? { ...cfg.rates, ...saved.rates } : saved[k];
  S.cfg = cfg;
  LIVE.fin.rows = !ac.error && ac.data ? ac.data : [];
  const charges = !ch.error && ch.data ? ch.data : [];
  S.fin.payments = (!pay.error && pay.data ? pay.data : []).map(p => ({ id: p.id, student: p.student_id, date: p.paid_on, amount: +p.amount, method: p.method, note: p.note || '' }));
  const studs = liveFinStudents(), fams = liveFinFamilies(studs), famOf = {};
  Object.values(fams).forEach(list => {
    const parents = [...new Map(list.flatMap(s => liveFinParents(s.id)).map(p => [p.id, p])).values()];
    const key = parents.length ? parents.map(p => p.id).sort().join('+') : 'solo:' + list[0].id;
    const label = parents.length ? parents.map(p => p.full_name).join(', ') : t('live.stu.noParent');
    list.forEach(s => { famOf[s.id] = { key, label, parents } });
  });
  S.fin.students = LIVE.fin.rows.map(a => {
    const st = studs.find(s => s.id === a.student_id); if (!st) return null;
    const f = famOf[st.id];
    return { id: st.id, code: st.student_code || '', name: liveStuName(st), grade: st.grade, family: f.key, famLabel: f.label,
      withdrawn: !!(LIVE.records[st.id] || {}).withdrawn,   // the office's record: withdrawn students stop being billed
      guardians: f.parents.map(p => ({ name: p.full_name, phone: (LIVE.records[st.id] || {}).phone || '', email: p.email || '', lang: p.lang || 'en' })),
      plan: a.plan, classes: a.classes || 1, schedule: a.schedule, start: a.starts_on || undefined, noSibling: !a.sibling_discount,
      disc: Array.isArray(a.discounts) ? a.discounts : [], docs: [], dob: st.dob || '', pickup: '', health: '',
      extras: charges.filter(c => c.student_id === st.id).map(c => ({ id: c.id, kind: c.kind, date: c.charged_on, amount: +c.amount, note: c.note || '' })) };
  }).filter(Boolean).sort((a, b) => a.famLabel.localeCompare(b.famLabel) || b.grade - a.grade);
}
const liveFinLate = () => S.fin.students.map(account).filter(a => a.status === 'overdue').length;
async function liveFinDone(error, key) {
  if (error) return toast(t('live.error'));
  S.fin.paying = S.fin.editing = S.fin.charging = null; LIVE.fin.setup = null;
  await liveLoadTuition(); if (key) toast(t(key)); render();
}

// ---------- office: the demo's Tuition page, plus the students not set up yet ----------
function liveFinOfficeView() {
  const unset = LIVE.students.filter(s => !LIVE.fin.rows.some(a => a.student_id === s.id) && !(LIVE.records[s.id] || {}).withdrawn);
  if (!unset.length) return finView();
  const sel = LIVE.fin.setup && unset.find(s => s.id === LIVE.fin.setup);
  const draft = sel && { id: sel.id, name: liveStuName(sel), plan: 'I', classes: 1, schedule: 'm10', disc: [], noSibling: false, ...((LIVE.fin.prefill || {})[sel.id]) };   // prefill: from the online application
  return `<div class="box live-fin-unset"><div class="boxh"><div><h2>${esc(t('live.fin.unset', { n: unset.length }))}</h2><div class="sub">${esc(t('live.fin.unsetSub'))}</div></div></div>
${unset.map(s => `<div class="acct"><div class="acct-m"><b>${esc(liveStuName(s))}</b><small>${esc(liveGrade(s.grade))}${s.student_code ? ' · ' + esc(s.student_code) : ''}</small></div><button class="sbtn${LIVE.fin.setup === s.id ? '' : ' pri'}" onclick="liveFinSetup('${s.id}')">${esc(t('fin.setup'))}</button></div>`).join('')}
${draft ? `<div class="tbl-wrap"><table class="fin-t"><tbody>${finEditForm(draft)}</tbody></table></div>` : ''}</div>` + finView();
}
function liveFinSetup(id) {
  LIVE.fin.setup = LIVE.fin.setup === id ? null : id; S.fin.editing = null; render();
  const i = document.querySelector('.fin-form select'); if (i) i.focus();
}
function liveFinSaveEdit(e, id) {
  e.preventDefault();
  const f = new FormData(e.target), st = LIVE.students.find(s => s.id === id); if (!st) return;
  let plan = f.get('plan'); if (plan === 'II' && st.grade > 5) plan = 'I';           // Plan II is K–5 only
  const note = String(f.get('note') || '').trim(), pct = parseFloat(f.get('pct')), amt = parseFloat(f.get('amt')), disc = [];
  if (pct > 0) disc.push({ kind: 'pct', value: Math.min(100, pct), note });
  if (amt > 0) disc.push({ kind: 'amt', value: cents(amt), note });
  const row = { plan, classes: Math.min(8, Math.max(1, parseInt(f.get('classes'), 10) || 1)), schedule: f.get('schedule'), sibling_discount: !!f.get('sibling'), discounts: disc };
  liveRun(async () => {
    const exists = LIVE.fin.rows.some(a => a.student_id === id);
    // a student who joins after the school year started is billed from their first day on
    const start = st.entered_on && st.entered_on > iso(FIN_YEAR, 7, 31) && st.entered_on < iso(FIN_YEAR + 1, 8, 1) ? st.entered_on : null;
    const { error } = exists
      ? await LIVE.sb.from('tuition_accounts').update(row).eq('student_id', id).eq('school_year', FIN_YEAR)
      : await LIVE.sb.from('tuition_accounts').insert({ student_id: id, school_year: FIN_YEAR, starts_on: start, ...row });
    await liveFinDone(error, 'fin.saved');
  });
}
function liveFinSavePay(e, id) {
  e.preventDefault();
  const f = new FormData(e.target), amount = cents(parseFloat(f.get('amount')));
  if (!(amount > 0)) return;
  liveRun(async () => {
    const { error } = await LIVE.sb.from('payments').insert({ student_id: id, school_year: FIN_YEAR, paid_on: f.get('date'), amount, method: f.get('method'), note: String(f.get('note') || '').trim() || null });
    await liveFinDone(error, 'fin.saved');
  });
}
function liveFinDelPay(pid) {
  if (!confirm(t('live.fin.confirmDel'))) return;
  liveRun(async () => { const { error } = await LIVE.sb.from('payments').delete().eq('id', pid); await liveFinDone(error, 'live.fin.deleted') });
}
async function liveFinImport(text) {
  const { items, skipped } = finParsePayments(text);
  if (!items.length) return { added: 0, skipped };
  const { error } = await LIVE.sb.from('payments').insert(items.map(p => ({ student_id: p.student, school_year: FIN_YEAR, paid_on: p.date, amount: p.amount, method: p.method, note: p.note || null })));
  if (error) { toast(t('live.error')); return null }
  await liveLoadTuition();
  return { added: items.length, skipped };
}
function liveFinSaveCharge(e, id) {
  e.preventDefault();
  const f = new FormData(e.target), amount = cents(parseFloat(f.get('amount'))), kind = f.get('kind'), qty = parseFloat(f.get('qty'));
  if (!(amount > 0)) return;
  const note = String(f.get('note') || '').trim() || (kind === 'ec' ? t('fin.hoursN', { n: qty }) : '');
  liveRun(async () => {
    const { error } = await LIVE.sb.from('tuition_charges').insert({ student_id: id, school_year: FIN_YEAR, kind, charged_on: f.get('date'), amount, note: note || null });
    await liveFinDone(error, 'fin.saved');
  });
}
function liveFinDelCharge(xid) {
  if (!confirm(t('live.fin.confirmDel'))) return;
  liveRun(async () => { const { error } = await LIVE.sb.from('tuition_charges').delete().eq('id', xid); await liveFinDone(error, 'live.fin.deleted') });
}
// Settings (saveSettings / resetSettings already changed S.cfg): one row per school year
function liveFinSaveCfg(key) {
  liveRun(async () => {
    const { error } = await LIVE.sb.from('billing_settings').upsert({ school_year: FIN_YEAR, cfg: S.cfg }, { onConflict: 'school_year' });
    await liveFinDone(error, key);
  });
}

// ---------- parents: each child's balance (read only) ----------
function liveFinParentView() {
  const accts = S.fin.students.map(account);
  if (!accts.length) return `<div class="box"><div class="empty">${esc(t('live.fin.none'))}</div></div>`;
  const owed = cents(accts.reduce((a, x) => a + x.owed, 0)), credit = cents(accts.reduce((a, x) => a + x.ahead, 0));
  const next = accts.map(a => a.next).filter(Boolean).sort((a, b) => a.due.localeCompare(b.due))[0];
  const kid = a => {
    const s = a.s, ch = a.ch, inst = ch.list.find(r => isInstall(r.label)), asOf = finToday();
    const tags = [];
    if (ch.sib) tags.push(`<span class="tag gold">${esc(t('fin.d.sibling', { pct: ch.sib }))}</span>`);
    if (ch.pre) tags.push(`<span class="tag green">${esc(t('fin.d.prepay', { pct: ch.pre }))}</span>`);
    s.disc.forEach(d => tags.push(`<span class="tag">${esc(d.note || t('fin.d.custom'))} ${d.kind === 'pct' ? d.value + '%' : '−' + money(d.value)}</span>`));
    const months = a.rows.filter(r => isInstall(r.label)).map(r => {
      const st = r.paid >= r.amount - 0.004 ? (r.due > asOf ? 'ahead' : 'paid') : r.due <= asOf ? (r.paid > 0 ? 'partial' : 'late') : 'up';
      return `<li class="mc-row"><i class="mc ${st}" aria-hidden="true"></i><span>${esc(r.label.length === 7 ? monthTxt(r.due) : t('fin.sch.' + r.label))}</span><span>${money(r.amount)}</span><span class="tag">${esc(t('fin.c.' + st))}</span></li>`;
    }).join('');
    const pays = S.fin.payments.filter(p => p.student === s.id).sort((x, y) => y.date.localeCompare(x.date));
    const bal = a.owed ? `<b class="neg">${money(a.owed)}</b><small>${esc(a.status === 'overdue' ? t('fin.lateN', { n: a.lateMonths || 1 }) : t('fin.dueNow'))}</small>`
      : a.ahead ? `<b class="pos">+${money(a.ahead)}</b><small>${esc(a.status === 'paidFull' ? t('fin.paidFull') : t('fin.prepaidSub'))}</small>`
        : `<b>${money(0)}</b><small>${a.next ? esc(t('fin.nextDue', { date: fmt.day(a.next.due), amount: money(a.next.amount - a.next.paid) })) : ''}</small>`;
    return `<div class="box live-fin"><div class="boxh"><div><h2>${esc(s.name)}</h2><div class="sub">${esc(t('fin.plan.' + s.plan))}${s.plan === 'III' ? ' × ' + s.classes : ''} · ${esc(finGrade(s))} · ${esc(t('fin.sch.' + s.schedule))}</div></div><div class="bal">${bal}</div></div>
<p>${esc(t('live.fin.installment'))} <b>${money(inst ? inst.amount : 0)}</b> ${esc(t('fin.sch.per.' + s.schedule))}${tags.length ? ' · ' + tags.join(' ') : ''}</p>
<p class="sub">${esc(t('fin.paidOf', { paid: money(a.paid), total: money(a.total) }))}</p>
<details><summary>${esc(t('live.fin.schedule'))}</summary><ul class="live-fin-months">${months}</ul></details>
${s.extras.length ? `<h3>${esc(t('fin.extras'))}</h3><ul class="live-fin-list">${s.extras.map(x => `<li>${esc(fmt.day(x.date))} · ${esc(t('fin.x.' + x.kind))} · ${money(x.amount)}${x.note ? ' · ' + esc(x.note) : ''}</li>`).join('')}</ul>` : ''}
<h3>${esc(t('fin.history'))}</h3>${pays.length ? `<ul class="live-fin-list">${pays.map(p => `<li>${esc(fmt.day(p.date))} · ${money(p.amount)} · ${esc(t('fin.m.' + p.method))}${p.note ? ' · ' + esc(p.note) : ''}</li>`).join('')}</ul>` : `<p class="sub">${esc(t('live.fin.noPay'))}</p>`}</div>`;
  };
  return `<div class="grid4 fin-kpi live-fin-kpi${credit ? ' c3' : ''}">
<div class="box kpi"><span>${esc(t('live.fin.owed'))}</span><b class="${owed ? 'neg' : ''}">${money(owed)}</b><small>${esc(owed ? t('live.fin.owedSub') : t('live.fin.upToDate'))}</small></div>
<div class="box kpi"><span>${esc(t('live.fin.next'))}</span><b>${next ? money(cents(next.amount - next.paid)) : '—'}</b><small>${next ? esc(fmt.day(next.due)) : ''}</small></div>
${credit ? `<div class="box kpi"><span>${esc(t('fin.kpi.credit'))}</span><b>${money(credit)}</b><small>${esc(t('live.fin.creditSub'))}</small></div>` : ''}
</div>
${accts.map(kid).join('')}
<div class="box live-note"><p>${esc(t('live.fin.parentNote', { day: S.cfg.dueDay }))}</p><button class="sbtn" onclick="openStatement('${esc(accts[0].s.family)}')">${esc(t('fin.statement'))}</button></div>`;
}
