// Live portal (Supabase): real sign-in for invited accounts, and the school calendar the
// office keeps. Everything else in the portal is still the demo (js/portal/demo.js) until
// it moves to the database step by step (CLAUDE.md §7, step 5).
//   * public calendar: every visitor (demo included) sees the office's current dates
//   * sign-in: email + password, a one-time email link, or "forgot password"
//   * invitation / reset links land here (#access_token=…&type=invite|recovery) → choose a password
//   * signed in as office staff (admin): add, edit and delete dates; the website shows them at once
const LIVE = { sb: null, user: null, profile: null, form: null, busy: false, anns: [], students: [], accts: [], stuForm: null, threads: [], contacts: [], thread: null, rt: null, fin: { rows: [], setup: null }, records: {} };
const LIVE_KINDS = ['event', 'off', 'early', 'staff', 'sat', 'notice', 'last'];
const LIVE_SESSION = (() => { try { return 'sb-' + new URL(CCA_SUPABASE.url).hostname.split('.')[0] + '-auth-token' } catch (e) { return '' } })();
const LIVE_HASH = new URLSearchParams(location.hash.replace(/^#/, ''));
const portalUrl = () => location.origin + location.pathname;

// database row → the portal's event shape (see S.events in demo.js)
function toPortalEvent(r) {
  const i18n = {};
  for (const l of TR_LANGS) { const x = (r.translations || {})[l]; if (x) i18n[l] = { title: x.title || '', s: x.note || '' } }
  return { id: r.id, row: r, kind: { off: 'off', staff: 'off', early: 'early', sat: 'sat' }[r.kind], date: r.starts_on, until: r.ends_on && r.ends_on !== r.starts_on ? r.ends_on : undefined,
    time: r.start_time ? r.start_time.slice(0, 5) : undefined, title: r.title, s: r.note || '', priv: r.is_public === false, i18n };
}
function useRows(rows) {
  const td = today();
  S.events = rows.map(toPortalEvent);
  S.events.filter(e => (e.until || e.date) >= td).slice(0, 4).forEach(e => { e.upcoming = true });
  S.eventsLive = true;
}

// ---------- public calendar for everyone ----------
loadPublicEvents().then(rows => { if (rows && (!LIVE.user || LIVE.user.demo)) { useRows(rows); render() } });

// ---------- Supabase Auth ----------
const liveMsg = (text, bad) => { const m = document.getElementById('siMsg'); if (m) { m.textContent = text; m.classList.toggle('bad', !!bad) } };
const liveEmail = () => (document.getElementById('siEmail').value || '').trim();
async function liveClient() { if (!LIVE.sb) LIVE.sb = await getSupabase(); return LIVE.sb }
async function liveRun(fn) {
  if (LIVE.busy) return; LIVE.busy = true;
  try { await fn() } catch (e) { if (S.role === 'live' || (LIVE.user && LIVE.user.demo)) toast(t('live.error')); else liveMsg(t('live.error'), true) } finally { LIVE.busy = false }
}
function liveSignIn(ev) {
  ev.preventDefault();
  const email = liveEmail(), password = document.getElementById('siPass').value;
  if (!email || !password) return liveMsg(t('live.needBoth'), true);
  liveRun(async () => {
    const sb = await liveClient();
    const { data, error } = await sb.auth.signInWithPassword({ email, password });
    if (error) return liveMsg(t('live.badCreds'), true);
    await liveEnter(data.user);
  });
}
function liveMagic() {
  const email = liveEmail();
  if (!email) return liveMsg(t('live.needEmail'), true);
  liveRun(async () => {
    const sb = await liveClient();
    // shouldCreateUser: false: only invited accounts get a link (there is no public sign-up)
    await sb.auth.signInWithOtp({ email, options: { shouldCreateUser: false, emailRedirectTo: portalUrl() } });
    liveMsg(t('live.linkSent'));   // same answer whether or not the address has an account
  });
}
function liveForgot() {
  const email = liveEmail();
  if (!email) return liveMsg(t('live.needEmail'), true);
  liveRun(async () => {
    const sb = await liveClient();
    await sb.auth.resetPasswordForEmail(email, { redirectTo: portalUrl() });
    liveMsg(t('live.resetSent'));
  });
}
// invitation or password reset: choose a password before going in
function liveSetPassword(kind) {
  const f = document.getElementById('signin');
  f.open = true;
  f.innerHTML = `<summary>${esc(t('live.setTitle'))}</summary><form novalidate onsubmit="liveSavePassword(event)">
<p class="hint">${esc(t(kind === 'invite' ? 'live.setInvite' : 'live.setReset'))}</p>
<label for="siNew">${esc(t('live.newPass'))}</label><input id="siNew" type="password" autocomplete="new-password" minlength="8" required>
<label for="siNew2">${esc(t('live.newPass2'))}</label><input id="siNew2" type="password" autocomplete="new-password" minlength="8" required>
<div class="si-row"><button class="sbtn pri" type="submit">${esc(t('live.setSave'))}</button></div>
<p class="hint si-msg" id="siMsg" role="status" aria-live="polite"></p></form>`;
  document.getElementById('siNew').focus();
}
function liveSavePassword(ev) {
  ev.preventDefault();
  const a = document.getElementById('siNew').value, b = document.getElementById('siNew2').value;
  if (a.length < 8) return liveMsg(t('live.passShort'), true);
  if (a !== b) return liveMsg(t('live.passMismatch'), true);
  liveRun(async () => {
    const sb = await liveClient();
    const { data, error } = await sb.auth.updateUser({ password: a });
    if (error) return liveMsg(t('live.error'), true);
    toast(t('live.passSaved'));
    await liveEnter(data.user);
  });
}
async function liveEnter(user) {
  const sb = await liveClient();
  const { data } = await sb.from('profiles').select('full_name,role,lang').eq('id', user.id).limit(1);
  const profile = data && data[0];
  if (!profile) {   // signed in, but the office never set this account up: nothing to show
    await sb.auth.signOut();
    return liveMsg(t('live.noProfile'), true);
  }
  LIVE.user = user; LIVE.profile = profile;
  await Promise.all([liveReload(), liveLoadAnns(), liveLoadMsgs(), liveLoadSchool(), liveLoadMeetings(), profile.role !== 'teacher' ? liveLoadDocs() : null, profile.role === 'admin' ? liveLoadOffice() : null]);
  if (profile.role !== 'teacher') await liveLoadTuition();
  if (profile.role === 'admin') await liveLoadAdmissions();   // needs the roster and parent links above
  if (profile.role !== 'teacher') await liveLoadI20();
  liveListen();
  S.role = 'live'; S.view = profile.role === 'parent' && LIVE.i20.length && i20Missing() ? 'i20' : 'ann'; S.calMonth = null;
  document.body.classList.add('is-live');
  const badge = document.querySelector('.p-top .demo');
  if (badge) { badge.dataset.i18n = 'live.badge'; badge.textContent = t('live.badge') }
  const exit = document.querySelector('.p-top .sbtn.pri');
  if (exit) { exit.dataset.i18n = 'live.signOut'; exit.textContent = t('live.signOut') }
  closeLogin(); document.getElementById('portal').classList.add('open'); document.body.style.overflow = 'hidden';
  render(); toast(t('live.welcome', { name: profile.full_name }));
}
// signed in: members also see dates that are not on the public website
async function liveReload() {
  const { data, error } = await LIVE.sb.from('events').select('id,title,note,translations,starts_on,ends_on,start_time,kind,is_public').order('starts_on').order('kind');
  if (!error && data) useRows(data);
}
async function liveSignOut() {
  try { await (await liveClient()).auth.signOut() } catch (e) {}
  location.href = portalUrl();
}
// sessions from an earlier visit, or the link in an invitation / sign-in / reset email
async function liveBoot() {
  // the website footer's "Staff sign-in" link opens the school-account form
  if (location.hash === '#signin') { const f = document.getElementById('signin'); if (f) f.open = true }
  const fromLink = LIVE_HASH.has('access_token') || LIVE_HASH.has('error_description');
  let stored = false; try { stored = !!(LIVE_SESSION && localStorage.getItem(LIVE_SESSION)) } catch (e) {}
  if (!fromLink && !stored) return;
  try {
    const sb = await liveClient();
    const { data } = await sb.auth.getSession();   // also reads the link's tokens from the URL
    const type = LIVE_HASH.get('type');
    if (fromLink) history.replaceState(null, '', location.pathname + location.search);
    if (LIVE_HASH.has('error_description')) { document.getElementById('signin').open = true; document.getElementById('siEmail').focus(); return liveMsg(t('live.linkExpired'), true) }
    if (!data.session) return;
    if (type === 'invite' || type === 'recovery') return liveSetPassword(type);
    await liveEnter(data.session.user);
  } catch (e) { /* Supabase unreachable: the demo keeps working */ }
}
liveBoot();

// ---------- the live portal views ----------
const liveIsAdmin = () => LIVE.profile && LIVE.profile.role === 'admin';
const liveIsStaff = () => LIVE.profile && LIVE.profile.role !== 'parent';
function liveNav() {
  const unread = liveIsStaff() ? 0 : LIVE.anns.filter(a => !a.read).length;
  const msgs = ['msg', 'messages', 'msg', LIVE.threads.filter(liveUnread).length];
  if (!liveIsStaff()) {
    // a family applying for an I-20 has no enrolled child yet: only notices, messages, documents to upload and the calendar
    const i20 = LIVE.i20.length ? [['i20', 'i20', 'up', i20Missing()]] : [];
    if (!(LIVE.kids || []).length && i20.length) return [['ann', 'announcements', 'ann', unread], msgs, ...i20, ['cal', 'calendar', 'cal']];
    return [['ann', 'announcements', 'ann', unread], msgs, ...i20, ['acad', 'academics', 'acad'], ['sched', 'schedule', 'clock'], ['doc', 'documents', 'doc'], ['fin', 'tuition', 'money', liveFinLate()], ['cal', 'calendar', 'cal']];
  }
  const nav = [['ann', 'postNotice', 'ann'], msgs, ['gb', 'gradebook', 'acad'], ['att', 'attendance', 'check'], ['cal', 'calendar', 'cal']];
  if (liveHomerooms().length) nav.splice(2, 0, ['hr', 'homeroom', 'roster']);
  // a teacher's own week (office staff build everyone's in Schedules, which has a My schedule tab when they teach)
  if (!liveIsAdmin()) nav.splice(nav.length - 1, 0, ['sched', 'mySchedule', 'clock']);
  if (liveIsAdmin()) nav.splice(2, 0, ['doc', 'requests', 'inbox', liveDocPending()], ['fin', 'tuition', 'money', liveFinLate()]);
  if (liveIsAdmin()) nav.push(['roster', 'students', 'roster', liveAdmOpen()], ['classes', 'classes', 'acad'], ['sched', 'schedules', 'clock'], ['accts', 'accounts', 'users', LIVE.accts.filter(a => !a.last_sign_in_at).length]);
  return nav;
}
function liveMe() {
  const p = LIVE.profile, av = document.getElementById('meAv');
  av.textContent = p.full_name.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase();
  av.style.background = p.role === 'admin' ? '#3a3a40' : p.role === 'teacher' ? 'var(--navy3)' : 'var(--gold)';
  av.style.color = p.role === 'parent' ? '#111' : '#fff';
  document.getElementById('meName').textContent = p.full_name;
  document.getElementById('meRole').textContent = t('live.role.' + p.role);
}
const LV = {
  ann() {
    if (liveIsStaff()) return postForm({ list: LIVE.anns, canDelete: a => liveIsAdmin() || a.authorId === LIVE.user.id });
    const unread = LIVE.anns.filter(a => !a.read);
    if (unread.length) setTimeout(() => liveMarkRead(unread), 0);   // shown in full = read
    return `<div class="box"><h2 class="sr">${esc(t('title.announcements'))}</h2>${LIVE.anns.map(a => annRow(a, true)).join('') || `<div class="empty">${esc(t('ann.empty'))}</div>`}</div>`;
  },
  cal() {
    const note = `<div class="box live-note"><b>${esc(t('live.badge'))}</b> ${esc(t(liveIsAdmin() ? 'live.noteAdmin' : 'live.note'))}</div>`;
    if (!liveIsAdmin()) return note + calView();
    return note + (LIVE.form ? liveFormBox() : `<div class="live-add"><button class="sbtn pri" onclick="liveNew()">${esc(t('live.add'))}</button></div>`) + calView(true);
  },
  msg: () => liveMsgView(),
  acad: () => liveAcadView(),
  doc: () => liveIsAdmin() ? liveDocsOfficeView() : liveDocsParentView(),
  i20: () => liveI20View(),
  gb: () => liveGradebookView(),
  att: () => liveAttView(),
  hr: () => liveHrView(),
  classes: () => liveClassesView(),
  sched: () => liveIsAdmin() ? liveSchOfficeView() : liveIsStaff() ? liveSchTeacherView() : liveSchParentView(),
  roster: () => liveStudentsView(),
  accts: () => liveAcctsView(),
  fin: () => liveIsAdmin() ? liveFinOfficeView() : liveFinParentView(),
  settings: () => liveIsAdmin() ? settingsView() : ''
};

// ---------- office: add / edit / delete dates ----------
function liveNew() { LIVE.form = { id: null, title: '', note: '', starts_on: calMonth() === today().slice(0, 7) ? today() : calMonth() + '-01', ends_on: '', start_time: '', kind: 'event', is_public: true, translations: {} }; liveShowForm() }
function liveEdit(id) {
  const e = S.events.find(x => x.id === id); if (!e) return;
  const r = e.row;
  LIVE.form = { id, title: r.title, note: r.note || '', starts_on: r.starts_on, ends_on: r.ends_on || '', start_time: r.start_time ? r.start_time.slice(0, 5) : '', kind: r.kind, is_public: r.is_public !== false, translations: r.translations || {} };
  liveShowForm();
}
function liveShowForm() { render(); const f = document.getElementById('lfTitle'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus() } }
function liveCancel() { LIVE.form = null; render() }
function liveFormBox() {
  const f = LIVE.form, name = l => I18N.LANGS[l].name, tr = (l, k) => esc(((f.translations || {})[l] || {})[k] || '');
  return `<form class="box live-form" novalidate onsubmit="liveSave(event)"><h2>${esc(t(f.id ? 'live.editTitle' : 'live.newTitle'))}</h2><div class="sub">${esc(t('live.formSub'))}</div>
<label for="lfTitle">${esc(t('live.fTitle'))}</label><input id="lfTitle" value="${esc(f.title)}" maxlength="200" required>
<label for="lfNote">${esc(t('live.fNote'))}</label><input id="lfNote" value="${esc(f.note)}" maxlength="300">
<div class="row2"><div><label for="lfStart">${esc(t('live.fStart'))}</label><input id="lfStart" type="date" value="${esc(f.starts_on)}" required></div>
<div><label for="lfEnd">${esc(t('live.fEnd'))}</label><input id="lfEnd" type="date" value="${esc(f.ends_on)}"></div></div>
<div class="row2"><div><label for="lfKind">${esc(t('live.fKind'))}</label><select id="lfKind">${LIVE_KINDS.map(k => `<option value="${k}"${k === f.kind ? ' selected' : ''}>${esc(t('live.kind.' + k))}</option>`).join('')}</select></div>
<div><label for="lfTime">${esc(t('live.fTime'))}</label><input id="lfTime" type="time" value="${esc(f.start_time)}"></div></div>
<label class="chk"><input type="checkbox" id="lfPublic"${f.is_public ? ' checked' : ''}> ${esc(t('live.fPublic'))}</label>
<details class="trs"><summary>${esc(t('live.trs'))}</summary><div class="hint">${esc(t('live.trsSub'))}</div>
${TR_LANGS.map(l => `<label for="lfT_${l}">${esc(t('live.trTitle', { lang: name(l) }))}</label><input id="lfT_${l}" lang="${l}" value="${tr(l, 'title')}" maxlength="200">
<label for="lfN_${l}">${esc(t('live.trNote', { lang: name(l) }))}</label><input id="lfN_${l}" lang="${l}" value="${tr(l, 'note')}" maxlength="300">`).join('')}</details>
<p class="hint si-msg" id="lfMsg" role="status" aria-live="polite"></p>
<div class="si-row"><button class="sbtn pri" type="submit">${esc(t('live.save'))}</button><button class="sbtn" type="button" onclick="liveCancel()">${esc(t('live.cancel'))}</button></div></form>`;
}
function liveSave(ev) {
  ev.preventDefault();
  const v = id => document.getElementById(id).value.trim(), msg = k => { const m = document.getElementById('lfMsg'); m.textContent = t(k); m.classList.add('bad') };
  const row = { title: v('lfTitle'), note: v('lfNote') || null, starts_on: v('lfStart'), ends_on: v('lfEnd') || null, start_time: v('lfTime') || null,
    kind: v('lfKind'), is_public: document.getElementById('lfPublic').checked, translations: {} };
  if (!row.title || !row.starts_on) return msg('live.needTitle');
  if (row.ends_on && row.ends_on < row.starts_on) return msg('live.badRange');
  if (row.ends_on === row.starts_on) row.ends_on = null;
  for (const l of TR_LANGS) { const title = v('lfT_' + l), note = v('lfN_' + l); if (title || note) row.translations[l] = { title, note } }
  const id = LIVE.form.id;
  liveRun(async () => {
    const q = id ? LIVE.sb.from('events').update(row).eq('id', id) : LIVE.sb.from('events').insert(row);
    const { error } = await q;
    if (error) return msg('live.saveFailed');
    LIVE.form = null; S.calMonth = row.starts_on.slice(0, 7);
    await liveReload(); render();
    toast(t(row.is_public ? 'live.savedPublic' : 'live.saved'));
  });
}
function liveDelete(id) {
  const e = S.events.find(x => x.id === id); if (!e) return;
  if (!confirm(t('live.confirmDelete', { title: I18N.tr(e, 'title') }))) return;
  liveRun(async () => {
    const { error } = await LIVE.sb.from('events').delete().eq('id', id);
    if (error) return toast(t('live.saveFailed'));
    if (LIVE.form && LIVE.form.id === id) LIVE.form = null;
    await liveReload(); render(); toast(t('live.deleted'));
  });
}

// ---------- announcements (RLS: parents get only their audiences; staff post as themselves) ----------
async function liveLoadAnns() {
  const [{ data, error }, reads] = await Promise.all([
    LIVE.sb.from('announcements').select('id,author_id,title,body,translations,audience,category,created_at,author:profiles!author_id(full_name)').order('created_at', { ascending: false }).limit(100),
    LIVE.sb.from('announcement_reads').select('announcement_id').eq('user_id', LIVE.user.id)
  ]);
  if (error || !data) return;
  const read = new Set(((reads && reads.data) || []).map(r => r.announcement_id));
  LIVE.anns = data.map(r => {
    const i18n = {};
    for (const l of TR_LANGS) { const x = (r.translations || {})[l]; if (x) i18n[l] = { title: x.title || r.title, body: x.body || r.body } }
    return { id: r.id, live: true, authorId: r.author_id, author: r.author && r.author.full_name, title: r.title, body: r.body, i18n,
      date: localISO(new Date(r.created_at)).slice(0, 10), cat: r.category, aud: r.audience, read: read.has(r.id) || liveIsStaff() };
  });
}
function livePostAnn() {
  const v = id => document.getElementById(id).value.trim();
  const title = v('anT'), body = v('anB');
  if (!title || !body) return toast(t('toast.needTitle'));
  const translations = {};
  TR_LANGS.forEach(l => { const tt = v('anT_' + l), bb = v('anB_' + l); if (tt || bb) translations[l] = { title: tt || title, body: bb || body } });
  liveRun(async () => {
    const { error } = await LIVE.sb.from('announcements').insert({ author_id: LIVE.user.id, title, body, translations, audience: v('anA'), category: v('anC') });
    if (error) return toast(t('live.saveFailed'));
    await liveLoadAnns(); render(); toast(t('live.published'));
  });
}
function liveDeleteAnn(id) {
  const a = LIVE.anns.find(x => x.id === id); if (!a) return;
  if (!confirm(t('live.confirmDeleteAnn', { title: I18N.tr(a, 'title') }))) return;
  liveRun(async () => {
    const { error } = await LIVE.sb.from('announcements').delete().eq('id', id);
    if (error) return toast(t('live.saveFailed'));
    await liveLoadAnns(); render(); toast(t('live.deletedAnn'));
  });
}
async function liveMarkRead(list) {
  list.forEach(a => { a.read = true });
  renderNav();
  await LIVE.sb.from('announcement_reads').upsert(list.map(a => ({ announcement_id: a.id, user_id: LIVE.user.id })), { onConflict: 'announcement_id,user_id', ignoreDuplicates: true });
}

// ---------- office: student roster and portal accounts ----------
// students: RLS lets only the office write; accounts come from account_list() (admin only),
// and invitations go through the invite-user Edge Function (it holds the service-role key).
const LIVE_GRADES = [-1, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const liveGrade = g => g === -1 ? t('live.stu.prek') : g === 0 ? t('off.g.K') : t('grade.n', { n: g });
const liveDivision = g => g <= 5 ? 'lower' : g <= 8 ? 'middle' : 'upper';
const liveStuName = s => `${s.first_name} ${s.last_name}`;
async function liveLoadOffice() {
  const [st, ac, rc] = await Promise.all([
    LIVE.sb.from('students').select('id,first_name,last_name,grade,student_code,dob,entered_on,is_international').order('grade').order('last_name').order('first_name'),
    LIVE.sb.rpc('account_list'),
    LIVE.sb.from('student_records').select('student_id,phone,pickup,health,checklist,withdrawn,withdrawn_on')
  ]);
  if (!st.error && st.data) LIVE.students = st.data;
  if (!ac.error && ac.data) LIVE.accts = ac.data;
  // the office's own record per student (guardian phone, pick-up, health, checklist, withdrawn): office only by RLS
  if (!rc.error && rc.data) LIVE.records = Object.fromEntries(rc.data.map(r => [r.student_id, r]));
}
function liveRosterView() {
  const parents = id => LIVE.accts.filter(a => (a.students || []).includes(id)).map(a => a.full_name);
  const rec = s => LIVE.records[s.id] || {};
  const rows = [...LIVE.students].sort((a, b) => !!rec(a).withdrawn - !!rec(b).withdrawn).map(s => {
    const ps = parents(s.id), r = rec(s), done = (r.checklist || []).length;
    const strip = `<span class="months live-check" title="${esc(t('off.th.checklist'))}">${LIVE_DOCS.map(d => `<i class="mc ${(r.checklist || []).includes(d) ? 'paid' : 'late'}" title="${esc(t('off.doc.' + d))}"></i>`).join('')}</span>`;
    return `<div class="acct${r.withdrawn ? ' st-withdrawn' : ''}"><div class="acct-m"><b>${esc(liveStuName(s))}</b><small>${esc(liveGrade(s.grade))}${s.student_code ? ' · ' + esc(s.student_code) : ''}${s.is_international ? ' · ' + esc(t('live.stu.intl')) : ''}${r.withdrawn ? ' · ' + esc(t('off.withdrawn')) : ''} · ${esc(ps.length ? t('live.stu.parents', { names: ps.join(', ') }) : t('live.stu.noParent'))}</small>
<small>${strip} ${esc(t('off.docsN', { n: done, total: LIVE_DOCS.length }))}${r.phone ? ' · ' + esc(r.phone) : ''}</small>${r.health ? `<span class="tag urgent">${esc(r.health)}</span>` : ''}</div>
<div class="acct-a"><button class="sbtn" onclick="liveStuEdit('${s.id}')">${esc(t('off.edit'))}</button></div></div>`;
  }).join('');
  return (LIVE.stuForm ? liveStuFormBox() : `<div class="live-add"><button class="sbtn pri" onclick="liveStuNew()">${esc(t('off.add'))}</button></div>`)
    + `<div class="box"><h2>${esc(t('off.title'))}</h2><div class="sub">${esc(t('live.stu.sub', { n: LIVE.students.length }))}</div>${rows || `<div class="empty">${esc(t('live.stu.empty'))}</div>`}</div>`;
}
const LIVE_DOCS = ['app', 'rec', 'imm', 'scr', 'int', 'reg'];   // enrollment checklist (Admissions)
const LIVE_REC0 = { phone: '', pickup: '', health: '', checklist: [], withdrawn: false, withdrawn_on: null };
function liveStuNew() { LIVE.stuForm = { id: null, first_name: '', last_name: '', grade: 1, student_code: '', dob: '', entered_on: today(), is_international: false, rec: { ...LIVE_REC0 } }; liveStuShow() }
function liveStuEdit(id) { const s = LIVE.students.find(x => x.id === id); if (!s) return; LIVE.stuForm = { ...s, student_code: s.student_code || '', dob: s.dob || '', entered_on: s.entered_on || '', rec: { ...LIVE_REC0, ...(LIVE.records[id] || {}) } }; liveStuShow() }
function liveStuShow() { render(); const f = document.getElementById('lsFirst'); if (f) { f.scrollIntoView({ block: 'center' }); f.focus() } }
function liveStuCancel() { LIVE.stuForm = null; render() }
function liveStuFormBox() {
  const f = LIVE.stuForm, r = f.rec || LIVE_REC0;
  return `<form class="box live-form" novalidate onsubmit="liveStuSave(event)"><h2>${esc(f.id ? t('off.editTitle', { name: liveStuName(f) }) : t('off.addTitle'))}</h2><div class="sub">${esc(t('live.stu.formSub'))}</div>
<div class="row2"><div><label for="lsFirst">${esc(t('live.stu.first'))}</label><input id="lsFirst" value="${esc(f.first_name)}" maxlength="80" autocomplete="off" required></div>
<div><label for="lsLast">${esc(t('live.stu.last'))}</label><input id="lsLast" value="${esc(f.last_name)}" maxlength="80" autocomplete="off" required></div></div>
<div class="row2"><div><label for="lsGrade">${esc(t('off.f.grade'))}</label><select id="lsGrade">${LIVE_GRADES.map(g => `<option value="${g}"${g === f.grade ? ' selected' : ''}>${esc(liveGrade(g))}</option>`).join('')}</select></div>
<div><label for="lsCode">${esc(t('live.stu.code'))}</label><input id="lsCode" value="${esc(f.student_code)}" maxlength="20" autocomplete="off"></div></div>
<div class="row2"><div><label for="lsDob">${esc(t('off.f.dob'))}</label><input id="lsDob" type="date" value="${esc(f.dob)}"></div>
<div><label for="lsEntered">${esc(t('live.stu.entered'))}</label><input id="lsEntered" type="date" value="${esc(f.entered_on)}"></div></div>
<label class="chk"><input type="checkbox" id="lsIntl"${f.is_international ? ' checked' : ''}> ${esc(t('live.stu.intl'))}</label>
<div class="row2"><div><label for="lsPhone">${esc(t('live.rec.phone'))}</label><input id="lsPhone" type="tel" maxlength="40" value="${esc(r.phone || '')}" autocomplete="off"></div>
<div><label for="lsPickup">${esc(t('off.f.pickup'))}</label><input id="lsPickup" maxlength="500" value="${esc(r.pickup || '')}" placeholder="${esc(t('off.f.pickupPh'))}" autocomplete="off"></div></div>
<label for="lsHealth">${esc(t('off.f.health'))}</label><input id="lsHealth" maxlength="1000" value="${esc(r.health || '')}" placeholder="${esc(t('off.f.healthPh'))}" autocomplete="off">
<fieldset class="invkids"><legend>${esc(t('off.th.checklist'))}</legend>${LIVE_DOCS.map(d => `<label class="chk"><input type="checkbox" id="lsDoc_${d}"${(r.checklist || []).includes(d) ? ' checked' : ''}> <span>${esc(t('off.doc.' + d))}</span></label>`).join('')}</fieldset>
${f.id ? `<label class="chk"><input type="checkbox" id="lsWithdrawn"${r.withdrawn ? ' checked' : ''}> ${esc(t('off.f.withdrawn'))}</label>` : ''}
<p class="hint">${esc(t('live.rec.officeOnly'))}</p>
<p class="hint si-msg" id="lsMsg" role="status" aria-live="polite"></p>
<div class="si-row"><button class="sbtn pri" type="submit">${esc(t('live.save'))}</button><button class="sbtn" type="button" onclick="liveStuCancel()">${esc(t('live.cancel'))}</button></div></form>`;
}
function liveStuSave(ev) {
  ev.preventDefault();
  const v = id => document.getElementById(id).value.trim(), msg = k => { const m = document.getElementById('lsMsg'); m.textContent = t(k); m.classList.add('bad') };
  const grade = Number(v('lsGrade'));
  const row = { first_name: v('lsFirst'), last_name: v('lsLast'), grade, division: liveDivision(grade), student_code: v('lsCode') || null,
    dob: v('lsDob') || null, entered_on: v('lsEntered') || null, is_international: document.getElementById('lsIntl').checked };
  if (!row.first_name || !row.last_name) return msg('live.stu.needName');
  const id = LIVE.stuForm.id, sid = id || crypto.randomUUID(), prev = LIVE.stuForm.rec || LIVE_REC0;
  const wd = document.getElementById('lsWithdrawn'), withdrawn = !!(wd && wd.checked);
  const rec = { student_id: sid, phone: v('lsPhone') || null, pickup: v('lsPickup') || null, health: v('lsHealth') || null,
    checklist: LIVE_DOCS.filter(d => document.getElementById('lsDoc_' + d).checked), withdrawn, withdrawn_on: withdrawn ? (prev.withdrawn_on || today()) : null };
  liveRun(async () => {
    const { error } = await (id ? LIVE.sb.from('students').update(row).eq('id', id) : LIVE.sb.from('students').insert({ id: sid, ...row }));
    if (error) return msg(error.code === '23505' ? 'live.stu.dupCode' : 'live.saveFailed');
    const r2 = await LIVE.sb.from('student_records').upsert(rec, { onConflict: 'student_id' });
    if (r2.error) return msg('live.saveFailed');
    LIVE.stuForm = null;
    await liveLoadOffice(); if (LIVE.fin) await liveLoadTuition(); render(); toast(t(id ? 'live.stu.saved' : 'live.stu.added', { name: row.first_name + ' ' + row.last_name }));
  });
}
function liveAcctsView() {
  const pre = LIVE.invPrefill || {};   // from an enrolled admission (live-admissions.js)
  const stu = id => { const s = LIVE.students.find(x => x.id === id); return s ? liveStuName(s) : '' };
  const list = LIVE.accts.map(a => {
    const on = !!a.last_sign_in_at;
    return `<div class="acct"><div class="acct-m"><b>${esc(a.full_name)}</b><small>${esc(a.email)} · ${esc(t('role.' + a.role))}${(a.students || []).length ? ' · ' + esc(a.students.map(stu).filter(Boolean).join(', ')) : ''} · ${esc(on ? t('live.acct.lastIn', { date: fmt.day(a.last_sign_in_at) }) : t('acct.sentOn', { date: fmt.day(a.invited_at) }))}</small></div>
<div class="acct-a"><span class="tag ${on ? 'green' : 'gold'}">${esc(t(on ? 'acct.status.active' : 'acct.status.invited'))}</span></div></div>`;
  }).join('');
  const kids = LIVE.students.length
    ? LIVE.students.map(s => `<label class="chk"><input type="checkbox" value="${s.id}"${pre.student === s.id ? ' checked' : ''}><span>${esc(liveStuName(s))} · ${esc(liveGrade(s.grade))}</span></label>`).join('')
    : `<p class="hint">${esc(t('live.acct.noStudents'))}</p>`;
  const roleSel = S.inviteRole || 'parent';
  return `<div class="grid2">
<div class="box"><h2>${esc(t('acct.inviteTitle'))}</h2><div class="sub">${esc(t('live.acct.inviteSub'))}</div>
<div class="inq-err" id="invErr" role="alert" hidden></div>
<label for="invName">${esc(t('acct.name'))}</label><input id="invName" autocomplete="off" value="${esc(pre.name || '')}">
<label for="invEmail">${esc(t('acct.email'))}</label><input id="invEmail" type="email" autocomplete="off" value="${esc(pre.email || '')}">
<div class="row2"><div><label for="invRole">${esc(t('acct.role'))}</label><select id="invRole" onchange="S.inviteRole=this.value;document.getElementById('invKids').hidden=this.value!=='parent'">${['parent', 'teacher', 'admin'].map(r => `<option value="${r}"${r === roleSel ? ' selected' : ''}>${esc(t('role.' + r))}</option>`).join('')}</select></div>
<div><label for="invLang">${esc(t('acct.lang'))}</label><select id="invLang">${LANG_OPTS().replace(`value="${pre.lang}"`, `value="${pre.lang}" selected`)}</select></div></div>
<fieldset class="invkids" id="invKids"${roleSel === 'parent' ? '' : ' hidden'}><legend>${esc(t('acct.students'))}</legend>${pre.admission ? `<p class="hint">${esc(t('i20.invFor', { name: pre.admName }))}</p>` : kids}</fieldset>
<button class="sbtn pri" style="margin-top:18px;padding:13px 22px" onclick="liveInvite()">${esc(t('acct.send'))}</button></div>
<div class="box"><h2>${esc(t('acct.listTitle'))}</h2><div class="sub">${esc(t('live.acct.listSub', { n: LIVE.accts.length }))}</div>${list}</div></div>`;
}
function liveInvite() {
  const v = id => document.getElementById(id).value.trim();
  const full_name = v('invName'), email = v('invEmail').toLowerCase(), role = v('invRole'), lang = v('invLang');
  const student_ids = role === 'parent' ? [...document.querySelectorAll('#invKids input:checked')].map(i => i.value) : [];
  const admission_ids = role === 'parent' && LIVE.invPrefill && LIVE.invPrefill.admission ? [LIVE.invPrefill.admission] : [];
  const errs = [];
  if (!full_name) errs.push(t('acct.e.name'));
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errs.push(t('acct.e.email'));
  else if (LIVE.accts.some(a => (a.email || '').toLowerCase() === email)) errs.push(t('acct.e.dup'));
  if (role === 'parent' && !student_ids.length && !admission_ids.length) errs.push(t('acct.e.students'));
  const box = document.getElementById('invErr');
  if (errs.length) { box.hidden = false; box.textContent = errs.join(' '); return }
  liveRun(async () => {
    const { error } = await LIVE.sb.functions.invoke('invite-user', { body: { email, full_name, role, lang, student_ids, ...(admission_ids.length ? { admission_ids } : {}) } });
    if (error) {
      const status = error.context && error.context.status;
      box.hidden = false; box.textContent = t(status === 409 ? 'acct.e.dup' : 'live.acct.failed');
      return;
    }
    S.inviteRole = null; LIVE.invPrefill = null;
    await liveLoadOffice(); if (admission_ids.length) await liveLoadAdmissions();
    render(); toast(t('live.acct.sent', { email }));
  });
}

// ---------- messages: 1:1 threads between a parent and a teacher / the office about one student ----------
// RLS: only the two people in a thread read and write it; message_contacts() lists whom the
// caller may start a conversation with. New messages arrive through Supabase Realtime.
const liveMine = m => m.sender_id === LIVE.user.id;
const liveUnread = th => th.msgs.some(m => !m.read_at && !liveMine(m));
const liveIsParentSide = th => th.parent_id === LIVE.user.id;
function liveContact(th) {
  const c = LIVE.contacts.find(x => x.student_id === th.student_id && x.person_id === (liveIsParentSide(th) ? th.teacher_id : th.parent_id)) || {};
  const other = liveIsParentSide(th) ? th.teacher : th.parent;
  return { name: (other && other.full_name) || c.person_name || '—', role: liveIsParentSide(th) ? ((other && other.role) || c.person_role) : 'parent',
    tag: liveIsParentSide(th) ? c.person_tag : null, student: th.student ? `${th.student.first_name} ${th.student.last_name}` : c.student_name || '' };
}
async function liveLoadMsgs() {
  const me = LIVE.user.id;
  const [th, ct] = await Promise.all([
    LIVE.sb.from('threads').select('id,student_id,parent_id,teacher_id,created_at,student:students(first_name,last_name),parent:profiles!parent_id(full_name),teacher:profiles!teacher_id(full_name,role)')
      .or(`parent_id.eq.${me},teacher_id.eq.${me}`).order('created_at', { ascending: false }),
    LIVE.sb.rpc('message_contacts')
  ]);
  if (!ct.error && ct.data) LIVE.contacts = ct.data;
  if (th.error || !th.data) return;
  const ids = th.data.map(x => x.id);
  const ms = ids.length ? await LIVE.sb.from('messages').select('id,thread_id,sender_id,body,created_at,read_at').in('thread_id', ids).order('created_at').limit(2000) : { data: [] };
  const by = {};
  ((ms && ms.data) || []).forEach(m => { (by[m.thread_id] = by[m.thread_id] || []).push(m) });
  LIVE.threads = th.data.map(x => ({ ...x, msgs: by[x.id] || [] }));
  liveSortThreads();
}
const liveLast = th => th.msgs.length ? th.msgs[th.msgs.length - 1].created_at : th.created_at;
function liveSortThreads() { LIVE.threads.sort((a, b) => liveLast(b).localeCompare(liveLast(a))) }
// who a staff member is to the family: the office, the homeroom teacher, or an office member who also teaches the child
const liveRoleLabel = (role, tag) => [role === 'admin' ? t('msg.office') : '', tag === 'homeroom' ? t('msg.homeroom') : tag === 'teacher' && role === 'admin' ? t('role.teacher') : ''].filter(Boolean).join(' · ');
const liveInitials = n => n.replace(/^(the|mr\.?|mrs\.?|ms\.?|dr\.?)\s+/i, '').split(/\s+/).map(w => w[0] || '').join('').slice(0, 2).toUpperCase();
function liveMsgView() {
  const used = new Set(LIVE.threads.map(th => th.student_id + '|' + (liveIsParentSide(th) ? th.teacher_id : th.parent_id)));
  const fresh = LIVE.contacts.filter(c => !used.has(c.student_id + '|' + c.person_id));
  const starter = fresh.length ? `<div class="box live-start"><label for="lmTo">${esc(t('live.msg.start'))}</label><div class="si-row"><select id="lmTo">${fresh.map(c =>
    `<option value="${c.student_id}|${c.person_id}">${esc(c.person_name)}${liveRoleLabel(c.person_role, c.person_tag) ? ' (' + esc(liveRoleLabel(c.person_role, c.person_tag)) + ')' : ''} · ${esc(t('live.msg.about', { student: c.student_name }))}</option>`).join('')}</select>
<button class="sbtn pri" onclick="liveStartThread()">${esc(t('live.msg.open'))}</button></div></div>` : '';
  const list = LIVE.threads;
  if (!list.length) return starter + `<div class="box"><div class="empty">${esc(t(LIVE.contacts.length ? 'msg.none' : 'live.msg.noContacts'))}</div></div>`;
  let th = list.find(x => x.id === LIVE.thread); if (!th) { th = list[0]; LIVE.thread = th.id }
  if (liveUnread(th)) setTimeout(() => liveMarkThreadRead(th), 0);
  setTimeout(() => { const cb = document.getElementById('cb'); if (cb) cb.scrollTop = cb.scrollHeight }, 0);
  const av = x => { const c = liveContact(x); return `<div class="av" style="background:${c.role === 'parent' ? 'var(--gold);color:#111' : 'var(--navy3);color:#fff'}">${esc(liveInitials(c.name))}</div>` };
  const sub = x => { const c = liveContact(x); return [liveRoleLabel(c.role, c.tag), t('live.msg.about', { student: c.student })].filter(Boolean).join(' · ') };
  const preview = x => x.msgs.length ? x.msgs[x.msgs.length - 1].body : t('live.msg.empty');
  const c = liveContact(th);
  return starter + `<div class="msgs"><div class="th-list">${list.map(x => `<button class="th ${x.id === th.id ? 'on' : ''}"${x.id === th.id ? ' aria-current="true"' : ''} onclick="liveOpenThread('${x.id}')">${av(x)}<div style="min-width:0"><b>${esc(liveContact(x).name)}</b><small>${esc(preview(x))}</small></div>${liveUnread(x) ? `<span class="dot" aria-label="${esc(t('live.msg.unread'))}"></span>` : ''}</button>`).join('')}</div>
<div class="conv"><div class="conv-h">${av(th)}<div><b>${esc(c.name)}</b><br><small style="color:var(--muted)">${esc(sub(th))}</small></div></div>
<div class="conv-b" id="cb" aria-live="polite">${th.msgs.map(m => `<div class="bub ${liveMine(m) ? 'me' : ''}">${esc(m.body)}<small>${esc(msgTime(localISO(new Date(m.created_at))))}</small></div>`).join('') || `<div class="empty">${esc(t('live.msg.empty'))}</div>`}</div>
<div class="conv-f"><input id="mIn" maxlength="5000" placeholder="${esc(t('msg.ph'))}" aria-label="${esc(t('msg.ph'))}" onkeydown="if(event.key==='Enter'&&!event.isComposing)liveSend()"><button class="sbtn pri" onclick="liveSend()">${esc(t('msg.send'))}</button></div></div></div>`;
}
function liveOpenThread(id) { LIVE.thread = id; render() }
// re-render without losing what the person is typing
function liveRerender() {
  const i = document.getElementById('mIn'), v = i ? i.value : '', focused = i && document.activeElement === i;
  render();
  const j = document.getElementById('mIn'); if (j && v) j.value = v; if (j && focused) j.focus();
}
async function liveMarkThreadRead(th) {
  const now = new Date().toISOString();
  th.msgs.forEach(m => { if (!m.read_at && !liveMine(m)) m.read_at = now });
  renderNav();
  const i = document.querySelector('.th.on .dot'); if (i) i.remove();
  await LIVE.sb.from('messages').update({ read_at: now }).eq('thread_id', th.id).neq('sender_id', LIVE.user.id).is('read_at', null);
}
function liveStartThread() {
  const [student_id, person_id] = document.getElementById('lmTo').value.split('|');
  liveMsgTo(student_id, person_id);
}
// open the conversation with this person about this student, starting it if there is none yet
function liveMsgTo(student_id, person_id) {
  const had = LIVE.threads.find(x => x.student_id === student_id && (liveIsParentSide(x) ? x.teacher_id : x.parent_id) === person_id);
  if (had) { LIVE.thread = had.id; return go('msg') }
  const c = LIVE.contacts.find(x => x.student_id === student_id && x.person_id === person_id); if (!c) return;
  const me = LIVE.user.id, parent = LIVE.profile.role === 'parent';
  const row = { id: crypto.randomUUID(), student_id, parent_id: parent ? me : person_id, teacher_id: parent ? person_id : me };
  liveRun(async () => {
    const { error } = await LIVE.sb.from('threads').insert(row);
    if (error) return toast(t('live.saveFailed'));
    LIVE.thread = row.id;
    await liveLoadMsgs();
    if (!LIVE.threads.some(x => x.id === row.id)) LIVE.threads.unshift({ ...row, created_at: new Date().toISOString(), msgs: [] });
    go('msg'); const i = document.getElementById('mIn'); if (i) i.focus();
  });
}
function liveSend() {
  const i = document.getElementById('mIn'), body = i.value.trim(), th = LIVE.threads.find(x => x.id === LIVE.thread);
  if (!body || !th) return;
  const row = { id: crypto.randomUUID(), thread_id: th.id, sender_id: LIVE.user.id, body };
  liveRun(async () => {
    const { error } = await LIVE.sb.from('messages').insert(row);
    if (error) return toast(t('live.saveFailed'));
    if (!th.msgs.some(m => m.id === row.id)) th.msgs.push({ ...row, created_at: new Date().toISOString(), read_at: null });
    liveSortThreads(); i.value = ''; render(); toast(t('live.msg.sent'));
  });
}
// new messages from the other side arrive without reloading (Realtime applies the same RLS)
function liveListen() {
  if (LIVE.rt || !LIVE.sb.channel) return;
  try {
    LIVE.rt = LIVE.sb.channel('messages').on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, async ({ new: m }) => {
      if (!m || liveMine(m)) return;
      const th = LIVE.threads.find(x => x.id === m.thread_id);
      if (th) { if (!th.msgs.some(x => x.id === m.id)) th.msgs.push(m); liveSortThreads() } else await liveLoadMsgs();
      if (S.view === 'msg') liveRerender(); else renderNav();
      toast(t('live.msg.new'));
    }).subscribe();
  } catch (e) { /* no realtime: messages appear on the next visit */ }
}
