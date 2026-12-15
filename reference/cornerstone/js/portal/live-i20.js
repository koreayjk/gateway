// Live Form I-20 documents (Supabase). International (F-1) applicants are marked on the admissions
// board (`admissions.i20`, from the online application's answer or ticked by the office). The office
// invites the parent before enrollment (`admissions.parent_id`); the parent uploads each document on
// the checklist to the private Storage bucket `i20` (<admission_id>/<item>-<time>.<ext>), and the
// office accepts each one or asks for it again with a note. RLS: the parent sees only their own
// admissions (through my_i20()), the office sees all.
const I20_ITEMS = ['passport', 'funds', 'sponsor', 'records', 'immun', 'transfer'];
const I20_REQUIRED = I20_ITEMS.filter(k => k !== 'transfer');   // "transfer" only applies to students already in the U.S.
const I20_MAX = 10 * 1024 * 1024;
const I20_TYPES = /^(application\/pdf|image\/(jpeg|png|heic|heif|webp))$/;
LIVE.i20 = []; LIVE.i20docs = [];

// ---------- data ----------
async function liveLoadI20() {
  const [mine, docs] = await Promise.all([
    LIVE.profile.role === 'parent' ? LIVE.sb.rpc('my_i20') : Promise.resolve({ data: null }),
    LIVE.sb.from('i20_docs').select('id,admission_id,item,file_path,file_name,status,note,uploaded_at,reviewed_at').order('uploaded_at')]);
  if (!mine.error && mine.data) LIVE.i20 = mine.data;
  if (!docs.error && docs.data) LIVE.i20docs = docs.data;
}
const i20Doc = (aid, item) => LIVE.i20docs.find(d => d.admission_id === aid && d.item === item);
// uploaded = a file the office has not asked for again
function i20Count(aid) {
  const docs = I20_REQUIRED.map(k => i20Doc(aid, k));
  return { n: docs.filter(d => d && d.status !== 'redo').length, ok: docs.filter(d => d && d.status === 'accepted').length, redo: docs.filter(d => d && d.status === 'redo').length, total: I20_REQUIRED.length };
}
const i20Missing = () => LIVE.i20.reduce((s, a) => { const c = i20Count(a.admission_id); return s + c.total - c.n }, 0);
const i20Status = d => !d ? 'none' : d.status;
const i20Bar = c => `<div class="i20-prog"><div class="i20-num"><b>${c.n}</b><span>/ ${c.total}</span></div><div class="i20-pt"><b>${esc(t('i20.progress', { n: c.n, total: c.total }))}</b><small>${esc(t('i20.accepted', { n: c.ok }))}</small><div class="bar2" role="progressbar" aria-valuemin="0" aria-valuemax="${c.total}" aria-valuenow="${c.n}" aria-label="${esc(t('i20.progress', { n: c.n, total: c.total }))}"><i style="width:${Math.round(c.n / c.total * 100)}%"></i></div></div></div>`;
const i20Tag = (st, office) => `<span class="tag ${{ none: '', uploaded: 'gold', accepted: 'green', redo: 'urgent' }[st]}">${esc(t((office ? 'i20.os.' : 'i20.st.') + st))}</span>`;
const i20Name = k => t('i20.item.' + k) + (k === 'transfer' ? ' ' + t('i20.optional') : '');

// ---------- parent: the checklist with an upload per document ----------
function liveI20View() {
  if (!LIVE.i20.length) return `<div class="box"><div class="empty">${esc(t('i20.none'))}</div></div>`;
  return LIVE.i20.map(a => {
    const c = i20Count(a.admission_id);
    const rows = I20_ITEMS.map((k, i) => {
      const d = i20Doc(a.admission_id, k), st = i20Status(d), id = `i20f-${a.admission_id}-${k}`;
      const file = d ? `<small>${esc([d.file_name, d.uploaded_at ? fmt.day(d.uploaded_at) : ''].filter(Boolean).join(' · '))}</small>` : '';
      const up = st === 'accepted' ? '' : `<label class="sbtn${st === 'none' || st === 'redo' ? ' pri' : ''}">${esc(t(st === 'none' ? 'i20.upload' : 'i20.replace'))}<span class="sr"> · ${esc(t('i20.item.' + k))}</span><input class="sr" type="file" id="${id}" accept=".pdf,.jpg,.jpeg,.png,.heic,.heif,.webp,application/pdf,image/*" onchange="liveI20Upload('${a.admission_id}','${k}',this)"></label>`;
      return `<li class="i20-item st-${st}"><span class="i20-ix" aria-hidden="true">${st === 'accepted' || st === 'uploaded' ? '✓' : i + 1}</span>
<div class="i20-m"><b>${esc(i20Name(k))}</b>${i20Tag(st)}${file}${st === 'redo' && d.note ? `<p class="reason">${esc(t('i20.redoNote', { note: d.note }))}</p>` : ''}</div>
<div class="i20-a">${d ? `<button class="sbtn" onclick="liveI20Open('${d.id}',this)">${esc(t('i20.view'))}<span class="sr"> · ${esc(t('i20.item.' + k))}</span></button>` : ''}${up}</div></li>`;
    }).join('');
    return `<div class="box i20"><div class="boxh"><div><h2>${esc(t('i20.for', { name: `${a.first_name} ${a.last_name}` }))}</h2><div class="sub">${esc(t('i20.sub'))}</div></div></div>
${i20Bar(c)}${c.n === c.total ? `<p class="i20-done">${esc(t(c.ok === c.total ? 'i20.allOk' : 'i20.allIn'))}</p>` : ''}
<ol class="i20-list">${rows}</ol></div>`;
  }).join('');
}
function liveI20Upload(aid, item, input) {
  const f = input.files && input.files[0]; if (!f) return;
  input.value = '';
  const type = f.type || (/\.(heic|heif)$/i.test(f.name) ? 'image/heic' : '');
  if (f.size > I20_MAX) return toast(t('i20.tooBig'));
  if (!I20_TYPES.test(type)) return toast(t('i20.badType'));
  const ext = (f.name.match(/\.([a-z0-9]{2,5})$/i) || [, type === 'application/pdf' ? 'pdf' : 'jpg'])[1].toLowerCase();
  const path = `${aid}/${item}-${Date.now()}.${ext}`, old = i20Doc(aid, item);
  liveRun(async () => {
    const up = await LIVE.sb.storage.from('i20').upload(path, f, { contentType: type, upsert: false });
    if (up.error) return toast(t('i20.failed'));
    const row = { file_path: path, file_name: f.name.slice(0, 200) };
    const { error } = old ? await LIVE.sb.from('i20_docs').update(row).eq('id', old.id)
      : await LIVE.sb.from('i20_docs').insert({ admission_id: aid, item, ...row });
    if (error) { await LIVE.sb.storage.from('i20').remove([path]); return toast(t('i20.failed')) }
    if (old && old.file_path !== path) LIVE.sb.storage.from('i20').remove([old.file_path]).catch(() => {});
    await liveLoadI20(); render(); toast(t('i20.uploaded', { item: t('i20.item.' + item) }));
  });
}
// a 2-minute signed link, opened in a new tab (PDFs and photos show in the browser)
function liveI20Open(id, btn) {
  const d = LIVE.i20docs.find(x => x.id === id); if (!d) return;
  const w = window.open('', '_blank');
  if (btn) btn.disabled = true;
  liveRun(async () => {
    try {
      const { data, error } = await LIVE.sb.storage.from('i20').createSignedUrl(d.file_path, 120);
      if (error || !data) { if (w) w.close(); return toast(t('live.doc.dlFailed')) }
      if (w) { w.opener = null; w.location.href = data.signedUrl } else location.href = data.signedUrl;
    } finally { if (btn) btn.disabled = false }
  });
}

// ---------- office: the documents of one admission ----------
function liveAdmI20Tag(a) {
  if (!a.i20) return '';
  const c = i20Count(a.id);
  return `<span class="tag ${c.ok === c.total ? 'green' : c.redo ? 'urgent' : 'gold'}">${esc(t('i20.tag', { n: c.n, total: c.total }))}</span>`;
}
function liveAdmI20(id) {
  const a = LIVE.adm.list.find(x => x.id === id); if (!a) return;
  const c = i20Count(a.id), fam = a.parent_id && LIVE.accts.find(x => x.id === a.parent_id);
  const parents = LIVE.accts.filter(x => x.role === 'parent');
  const family = fam
    ? `<p>${esc(t('i20.linked', { name: fam.full_name }))} · ${esc(fam.email)} · <span class="tag ${fam.last_sign_in_at ? 'green' : 'gold'}">${esc(t(fam.last_sign_in_at ? 'acct.status.active' : 'acct.status.invited'))}</span></p>`
    : `<p>${esc(t('i20.noFamily'))}</p><div class="btns"><button class="sbtn pri" onclick="closeModal();liveAdmInvite('${a.id}')">${esc(t('i20.invite'))}</button></div>
${parents.length ? `<form class="i20-link" onsubmit="liveAdmI20Link(event,'${a.id}')"><label for="i20Parent">${esc(t('i20.link'))}</label><div class="row2"><select id="i20Parent">${parents.map(p => `<option value="${p.id}">${esc(p.full_name)} · ${esc(p.email)}</option>`).join('')}</select><button class="sbtn">${esc(t('i20.linkBtn'))}</button></div></form>` : ''}`;
  const rows = I20_ITEMS.map(k => {
    const d = i20Doc(a.id, k), st = i20Status(d);
    return `<tr><td><b>${esc(i20Name(k))}</b>${d ? `<small>${esc([d.file_name, d.uploaded_at ? fmt.day(d.uploaded_at) : ''].filter(Boolean).join(' · '))}</small>` : ''}${st === 'redo' && d.note ? `<small class="reason">${esc(d.note)}</small>` : ''}</td><td>${i20Tag(st, true)}</td>
<td class="act">${d ? `<button class="sbtn" onclick="liveI20Open('${d.id}',this)">${esc(t('i20.view'))}</button>${st !== 'accepted' ? `<button class="sbtn pri" onclick="liveAdmI20Review('${d.id}','accepted')">${esc(t('i20.accept'))}</button>` : ''}${st !== 'redo' ? `<button class="sbtn" onclick="liveAdmI20Review('${d.id}','redo')">${esc(t('i20.redo'))}</button>` : ''}` : ''}</td></tr>`;
  }).join('');
  document.getElementById('doc').innerHTML = `<div class="doc-actions"><button onclick="closeModal()">${esc(t('docm.close'))}</button></div>
<div class="i20 i20-office"><h2>${esc(t('i20.for', { name: liveAdmName(a) }))}</h2><p class="sub">${esc(liveGrade(a.grade))} · ${esc(a.guardian)}</p>
${i20Bar(c)}
<h3>${esc(t('i20.family'))}</h3>${family}
<div class="tbl-wrap"><table class="fin-t i20-t"><thead><tr><th>${esc(t('i20.th.doc'))}</th><th>${esc(t('attw.th.status'))}</th><th><span class="sr">${esc(t('fin.th.actions'))}</span></th></tr></thead><tbody>${rows}</tbody></table></div>
<p class="fin-note">${esc(t('i20.officeNote'))}</p></div>`;
  openModal();
}
function liveAdmI20Review(id, status) {
  const d = LIVE.i20docs.find(x => x.id === id); if (!d) return;
  let note = null;
  if (status === 'redo') { note = prompt(t('i20.redoQ')); if (note == null) return; note = note.trim().slice(0, 300) || null }
  liveRun(async () => {
    const { error } = await LIVE.sb.from('i20_docs').update({ status, note, reviewed_at: new Date().toISOString() }).eq('id', id);
    if (error) return toast(t('live.error'));
    await liveLoadI20(); render(); liveAdmI20(d.admission_id); toast(t('fin.saved'));
  });
}
function liveAdmI20Link(e, id) {
  e.preventDefault();
  const pid = document.getElementById('i20Parent').value;
  liveRun(async () => {
    const { error } = await LIVE.sb.from('admissions').update({ parent_id: pid }).eq('id', id);
    if (error) return toast(t('live.error'));
    await liveLoadAdmissions(); render(); liveAdmI20(id); toast(t('fin.saved'));
  });
}
