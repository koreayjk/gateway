// Live document requests (Supabase). Loaded after live-academics.js.
//   parent: request a document for their child, follow its status, download it when ready
//   office: review requests, reject with a reason, or issue the PDF (letterhead built in the
//           browser by pdf.js from the live record) into the private `documents` bucket
// Flow (trigger doc_request_flow): submitted → in_review → ready, or rejected from either.
// Files: documents/<student_id>/<request_id>.pdf; parents download through signed URLs.
// Issued documents are official English records.
Object.assign(LIVE, { docs: [], rejecting: null });
const LIVE_DOC_TYPES = ['enrollment', 'attendance', 'transcript', 'reportCard', 'goodStanding', 'immunization', 'i20'];
const LIVE_DOC_STEPS = ['submitted', 'in_review', 'ready'];
const liveDocStatus = st => t(st === 'in_review' ? 'status.review' : 'status.' + st);
const liveDocPath = r => `${r.student_id}/${r.id}.pdf`;

async function liveLoadDocs() {
  const { data, error } = await LIVE.sb.from('doc_requests')
    .select('id,student_id,requested_by,type,purpose,copies,language,delivery,note,status,reject_reason,file_path,created_at,updated_at,requester:profiles!requested_by(full_name)')
    .order('created_at', { ascending: false }).limit(500);
  if (!error && data) LIVE.docs = data;
}
const liveDocPending = () => LIVE.docs.filter(r => r.status === 'submitted' || r.status === 'in_review').length;
const liveDocReady = () => LIVE.docs.filter(r => r.status === 'ready').length;

function liveDocTrack(r) {
  if (r.status === 'rejected') return '';
  const at = LIVE_DOC_STEPS.indexOf(r.status);
  return `<ol class="live-track" aria-label="${esc(liveDocStatus(r.status))}">${LIVE_DOC_STEPS.map((s, i) => `<li class="${i <= at ? 'on' : ''}">${esc(liveDocStatus(s))}</li>`).join('')}</ol>`;
}
function liveDocMeta(r) {
  const s = liveStudent(r.student_id);
  return [s ? liveStuName(s) : '', fmt.day(r.created_at.slice(0, 10)), r.purpose || t('doc.general'), t('doc.copiesN', { n: r.copies }), t('delivery.' + r.delivery)].filter(Boolean).join(' · ');
}

// ---------- parent ----------
function liveDocsParentView() {
  const kids = LIVE.kids;
  if (!kids.length) return `<div class="box"><div class="empty">${esc(t('live.acad.noKids'))}</div></div>`;
  const list = LIVE.docs.map(r => `<div class="req"><div><h3>${esc(t('docType.' + r.type))}</h3><small>${esc(liveDocMeta(r))}</small>
${liveDocTrack(r)}${r.status === 'rejected' ? `<p class="reason">${esc(t('doc.reason', { reason: r.reject_reason || '' }))}</p>` : ''}</div>
<div>${r.status === 'ready' && r.file_path ? `<button class="sbtn gold" onclick="liveDocDownload('${r.id}', this)">${esc(t('doc.download'))}</button>` : `<span class="tag${r.status === 'rejected' ? ' urgent' : r.status === 'ready' ? ' green' : ''}">${esc(liveDocStatus(r.status))}</span>`}</div></div>`).join('');
  return `<div class="grid2">
<div class="box"><h2>${esc(t('doc.requestTitle'))}</h2><div class="sub">${esc(t('doc.requestSub'))}</div>
<label for="rqKid">${esc(t('live.doc.student'))}</label><select id="rqKid">${kids.map(s => `<option value="${s.id}">${esc(liveStuName(s))} · ${esc(liveGrade(s.grade))}</option>`).join('')}</select>
<label for="rqType">${esc(t('doc.type'))}</label><select id="rqType">${opts(LIVE_DOC_TYPES, 'docType.')}</select>
<div class="row2"><div><label for="rqPurpose">${esc(t('doc.purpose'))}</label><input id="rqPurpose" maxlength="200" placeholder="${esc(t('doc.purposePh'))}"></div>
<div><label for="rqCopies">${esc(t('doc.copies'))}</label><select id="rqCopies"><option>1</option><option>2</option><option>3</option><option>4</option><option>5</option></select></div></div>
<div class="row2"><div><label for="rqLang">${esc(t('doc.language'))}</label><select id="rqLang">${opts(['en', 'en_ko', 'en_zh', 'en_es'], 'docLang.')}</select></div>
<div><label for="rqDel">${esc(t('doc.delivery'))}</label><select id="rqDel">${opts(['digital', 'pickup', 'mail'], 'delivery.')}</select></div></div>
<div class="hint">${esc(t('doc.englishNote'))}</div>
<label for="rqNote">${esc(t('doc.notes'))}</label><textarea id="rqNote" maxlength="1000" placeholder="${esc(t('doc.notesPh'))}"></textarea>
<button class="sbtn pri" style="margin-top:18px;padding:13px 22px" onclick="liveDocSubmit()">${esc(t('doc.submit'))}</button></div>
<div class="box"><h2>${esc(t('doc.mine'))}</h2><div class="sub">${esc(t('doc.mineSub'))}</div>${list || `<div class="empty">${esc(t('doc.emptyMine'))}</div>`}</div></div>`;
}
function liveDocSubmit() {
  const v = id => document.getElementById(id).value.trim();
  const row = { id: crypto.randomUUID(), student_id: v('rqKid'), requested_by: LIVE.user.id, type: v('rqType'), purpose: v('rqPurpose') || null,
    copies: Number(v('rqCopies')), language: v('rqLang'), delivery: v('rqDel'), note: v('rqNote') || null, status: 'submitted' };
  liveRun(async () => {
    const { error } = await LIVE.sb.from('doc_requests').insert(row);
    if (error) return toast(t('live.saveFailed'));
    await liveLoadDocs(); render(); toast(t('live.doc.submitted'));
  });
}
function liveDocDownload(id, btn) {
  const r = LIVE.docs.find(x => x.id === id); if (!r || !r.file_path) return;
  const s = liveStudent(r.student_id);
  if (btn) btn.disabled = true;
  liveRun(async () => {
    try {
      const name = `${(s && s.student_code) || 'CCA'}-${r.type}.pdf`;
      const { data, error } = await LIVE.sb.storage.from('documents').createSignedUrl(r.file_path, 120, { download: name });
      if (error || !data) return toast(t('live.doc.dlFailed'));
      const a = document.createElement('a'); a.href = data.signedUrl; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
    } finally { if (btn) btn.disabled = false }
  });
}

// ---------- office ----------
function liveDocsOfficeView() {
  const open = LIVE.docs.filter(r => r.status === 'submitted' || r.status === 'in_review'), done = LIVE.docs.filter(r => r.status === 'ready' || r.status === 'rejected');
  const row = r => {
    const lang = r.language !== 'en' ? ' · ' + t('docLang.' + r.language) : '';
    let acts = '';
    if (LIVE.rejecting === r.id) acts = `<div class="live-reject"><label for="rj-${r.id}">${esc(t('live.doc.reason'))}</label><input id="rj-${r.id}" maxlength="300"><div class="si-row"><button class="sbtn pri" onclick="liveDocReject('${r.id}')">${esc(t('live.doc.reject'))}</button><button class="sbtn" onclick="LIVE.rejecting=null;render()">${esc(t('live.cancel'))}</button></div></div>`;
    else if (r.status === 'submitted' || r.status === 'in_review') acts = `${r.status === 'submitted' ? `<button class="sbtn" onclick="liveDocReview('${r.id}')">${esc(t('live.doc.review'))}</button>` : ''}<button class="sbtn" onclick="liveDocPreview('${r.id}', this)">${esc(t('live.doc.preview'))}</button><button class="sbtn gold" onclick="liveDocIssue('${r.id}', this)">${esc(t('live.doc.issue'))}</button><button class="sbtn" onclick="liveDocStartReject('${r.id}')">${esc(t('live.doc.reject'))}</button>`;
    else if (r.status === 'ready' && r.file_path) acts = `<button class="sbtn" onclick="liveDocDownload('${r.id}', this)">${esc(t('doc.download'))}</button>`;
    return `<div class="req"><div><h3>${esc(t('docType.' + r.type))}</h3><small>${esc(liveDocMeta(r))}${esc(lang)} · ${esc(t('live.doc.by', { name: (r.requester && r.requester.full_name) || '—' }))}</small>
${r.note ? `<p class="live-note-q">${esc(r.note)}</p>` : ''}${liveDocTrack(r)}${r.status === 'rejected' ? `<p class="reason">${esc(t('doc.reason', { reason: r.reject_reason || '' }))}</p>` : ''}</div>
<div class="live-doc-acts"><span class="tag${r.status === 'rejected' ? ' urgent' : r.status === 'ready' ? ' green' : ''}">${esc(liveDocStatus(r.status))}</span>${acts}</div></div>`;
  };
  return `<div class="box"><h2>${esc(t('live.doc.open'))}</h2><div class="sub">${esc(t('live.doc.openSub'))}</div>${open.map(row).join('') || `<div class="empty">${esc(t('live.doc.noneOpen'))}</div>`}</div>
<div class="box" style="margin-top:24px"><h2>${esc(t('live.doc.done'))}</h2>${done.map(row).join('') || `<div class="empty">${esc(t('doc.emptyMine'))}</div>`}</div>`;
}
async function liveDocSet(r, patch) {
  const { error } = await LIVE.sb.from('doc_requests').update(patch).eq('id', r.id);
  if (error) { toast(t('live.saveFailed')); return false }
  Object.assign(r, patch); return true;
}
function liveDocReview(id) { const r = LIVE.docs.find(x => x.id === id); if (r) liveRun(async () => { if (await liveDocSet(r, { status: 'in_review' })) { render(); toast(t('live.doc.reviewing')) } }) }
function liveDocStartReject(id) { LIVE.rejecting = id; render(); const i = document.getElementById('rj-' + id); if (i) i.focus() }
function liveDocReject(id) {
  const r = LIVE.docs.find(x => x.id === id), why = document.getElementById('rj-' + id).value.trim();
  if (!why) return toast(t('toast.needReason'));
  liveRun(async () => { if (await liveDocSet(r, { status: 'rejected', reject_reason: why })) { LIVE.rejecting = null; render(); toast(t('toast.rejected')) } });
}
function liveDocPreview(id, btn) {
  const r = LIVE.docs.find(x => x.id === id); if (!r) return;
  if (btn) btn.disabled = true;
  liveRun(async () => {
    try {
      const c = liveDocContent(r), bytes = await buildDocPdf(c);
      const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      const a = document.createElement('a'); a.href = url; a.download = c.file;
      document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    } catch (e) { toast(t('docm.pdfFail')) } finally { if (btn) btn.disabled = false }
  });
}
function liveDocIssue(id, btn) {
  const r = LIVE.docs.find(x => x.id === id); if (!r) return;
  if (!confirm(t('live.doc.confirmIssue', { type: t('docType.' + r.type) }))) return;
  if (btn) btn.disabled = true;
  liveRun(async () => {
    try {
      const bytes = await buildDocPdf(liveDocContent(r)), path = liveDocPath(r);
      const up = await LIVE.sb.storage.from('documents').upload(path, new Blob([bytes], { type: 'application/pdf' }), { contentType: 'application/pdf', upsert: true });
      if (up.error) return toast(t('live.saveFailed'));
      if (r.status === 'submitted' && !(await liveDocSet(r, { status: 'in_review' }))) return;
      if (!(await liveDocSet(r, { status: 'ready', file_path: path }))) return;
      render(); toast(t('live.doc.issued'));
    } catch (e) { toast(t('docm.pdfFail')) } finally { if (btn) btn.disabled = false }
  });
}

// ---------- the document itself (English, from the live record) ----------
const LIVE_SCHOOL = 'Brazos Valley Cornerstone Christian Academy';
const liveYearLabel = () => { const y = +liveYearStart().slice(0, 4); return `${y}–${y + 1}` };
const liveGradeEn = g => g === -1 ? 'Pre-Kindergarten' : g === 0 ? 'Kindergarten' : `Grade ${g}`;
const liveDateEn = iso => new Date(iso + 'T12:00').toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' });
function liveAttTotals(sid) {
  const a = LIVE.att.filter(r => r.student_id === sid), n = x => a.filter(r => r.status === x).length;
  return { days: a.length, present: n('present') + n('tardy'), absent: n('absent') + n('excused'), excused: n('excused'), tardy: n('tardy') };
}
// per class: average and letter for one term (report card) or the whole school year (transcript)
function liveCourseRows(s, terms) {
  return LIVE.enroll.filter(e => e.student_id === s.id).map(e => LIVE.classes.find(c => c.id === e.class_id)).filter(Boolean).map(c => {
    const p = liveAvg(LIVE.grades.filter(r => r.student_id === s.id && r.class_id === c.id && terms.includes(r.term)), liveWeighted(c));
    return { c, p, g: p === null ? null : letter(p, s.grade) };
  }).filter(x => x.p !== null);
}
function liveDocContent(r) {
  const s = liveStudent(r.student_id) || { first_name: '', last_name: '', grade: 0 };
  const name = liveStuName(s), grade = liveGradeEn(s.grade), year = liveYearLabel(), id = s.student_code ? `Student ID: ${s.student_code}` : '';
  const ids = [s.dob ? `Date of Birth: ${liveDateEn(s.dob)}` : '', id].filter(Boolean).join('; ');
  const who = ids ? ` (${ids})` : '';
  const P = (...parts) => parts.map(x => typeof x === 'string' ? { t: x } : x), B = x => ({ t: x, b: true });
  const at = liveAttTotals(s.id), attLine = at.days ? `Attendance this school year: ${at.present} days present, ${at.absent} absent (${at.excused} excused), ${at.tardy} tardy.` : '';
  let table = null, body;
  if (r.type === 'reportCard' || r.type === 'transcript') {
    const transcript = r.type === 'transcript', terms = transcript ? liveTerms() : [liveTerm()];
    const rows = liveCourseRows(s, terms);
    const scale = s.grade >= 6 ? 'Scale: A 90–100 · B 80–89 · C 70–79 · F 69 or below. Major grades 60%, teacher discretion 40%.' : 'Scale: A+ 97–100 · A 94–96 · A- 90–93 · B+ 87–89 · B 84–86 · B- 80–83 · C+ 77–79 · C 74–76 · C- 70–73 · D 66–69 · F 65 or below.';
    const foot = [scale];
    if (transcript && s.grade >= 9 && rows.length) {
      const pts = rows.map(x => gradePoints(x.g, x.c.name));
      foot.unshift(`GPA ${(pts.reduce((a, x) => a + x.w, 0) / pts.length).toFixed(2)} weighted (5.0 scale for AP, honors and dual credit) · ${(pts.reduce((a, x) => a + x.u, 0) / pts.length).toFixed(2)} unweighted (4.0).`);
    }
    if (attLine) foot.push(attLine);
    table = { cols: ['Course', 'Teacher', 'Average', 'Grade'], widths: [0.44, 0.28, 0.14, 0.14], rows: rows.map(x => [x.c.name, liveTeacherName(x.c), `${x.p}%`, x.g]), foot };
    body = [P(transcript ? 'This transcript records the coursework of ' : 'This report card records the grades of ', B(name), `${who}, ${grade}, at ${LIVE_SCHOOL} for ${transcript ? `the ${year} school year` : `the ${liveTermName(liveTerm())} term`} to date.`)];
  } else {
    body = {
      enrollment: [P('This letter certifies that ', B(name), `${who} is currently enrolled as a student in `, B(grade), ` at ${LIVE_SCHOOL} for the ${year} academic year.`),
        ...(s.entered_on ? [P(`${name} has been enrolled since ${liveDateEn(s.entered_on)}.`)] : [])],
      attendance: [P('This is to certify that ', B(name), `${who} attends ${LIVE_SCHOOL} in ${grade} during the ${year} school year.`), ...(attLine ? [P(attLine)] : [])],
      goodStanding: [P('This letter confirms that ', B(name), `, a ${grade} student${who}, is a student in good standing at ${LIVE_SCHOOL}.`)],
      i20: [P('This letter confirms that ', B(name), `${who} is enrolled in `, B(grade), ` at ${LIVE_SCHOOL}, an SEVP-certified school, for the ${year} academic year.`),
        P(`Questions about this student's F-1 status may be directed to the school office.`)],
      immunization: [P('Enclosed is a copy of the immunization record on file for ', B(name), `${who}, ${grade}, at ${LIVE_SCHOOL}.`),
        P('This copy reflects the records on file with the school office as of the date above.')]
    }[r.type] || [P('This document certifies the requested record — ', B(I18N.en('docType.' + r.type)), ' — for ', B(name), `${who}, ${grade}, issued by the office of ${LIVE_SCHOOL}.`)];
  }
  const ref = `CCA-${r.id.slice(0, 8).toUpperCase()}`, type = I18N.en('docType.' + r.type);
  return {
    school: LIVE_SCHOOL, address: '3200 Cavitt Avenue · Bryan, Texas 77801 · (979) 694-8200', date: liveDateEn(today()), ref, type, title: type.replace(/ \(International\)$/, '').toUpperCase(),
    salutation: 'To Whom It May Concern:', body, table,
    closing: 'Should you require further information, please contact the school office at (979) 694-8200.',
    signer: LIVE.profile.full_name, signerLine: `School Office · ${LIVE_SCHOOL}`,
    demo: `Issued electronically through the Cornerstone Family Portal · Ref. ${ref}`,
    file: `${ref}-${r.type}.pdf`, unofficial: false
  };
}
