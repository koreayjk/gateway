// Online forms (forms/): the school's paper forms, filled in on the page.
// Each form is described once (FORMS below); the same description renders the HTML form,
// validates it, and lays out the completed PDF (pdf-lib, loaded on first use).
// Labels follow the UI language; the PDF is always in English, like the school's records,
// so answers must be in English letters (pdf-lib's standard fonts are WinAnsi only).
// Answers stay in sessionStorage for this tab (bank numbers never). "Email to the office" shares the
// PDF (mobile) or downloads it and opens a pre-filled email. The application has "Submit application" instead:
// after the Cloudflare Turnstile check above the buttons it files the answers (without bank numbers) with
// the school, where the office's admissions board shows them.
const Forms = (() => {
  const OFFICE = 'office@bvcca.com';
  const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
  const tt = (k, v) => t(k, v);
  const en = (k, v) => I18N.tIn('en', k, v);
  const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` };

  // ---- form descriptions -------------------------------------------------------------
  // field: { id, t: text|email|tel|date|num|area|select|radio|check|multi|note|initials|sign,
  //          key (label; default 'fm.f.'+id), req, w (full width), opts, op (option key prefix),
  //          when: [fieldId, value] (shown only then), secret (never saved), def, ac }
  const F = (id, t = 'text', o = {}) => ({ id, t, ...o });
  const NOTE = key => ({ id: key, t: 'note', key, w: 1 });
  const GRADES = ['K', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12'];
  const YN = ['yes', 'no'];
  const rate = (id, opts) => F(id, 'radio', { opts, w: 1 });
  const parent = p => [F(p + 'Name', 'text', { key: 'fm.f.pname' }), F(p + 'Salutation', 'text', { key: 'fm.f.salutation' }),
    F(p + 'Occupation', 'text', { key: 'fm.f.occupation' }), F(p + 'Employer', 'text', { key: 'fm.f.employer' }),
    F(p + 'Church', 'text', { key: 'fm.f.churchAff' }), F(p + 'Congregation', 'text', { key: 'fm.f.congregation' }),
    F(p + 'Cell', 'tel', { key: 'fm.f.cell' }), F(p + 'Email', 'email', { key: 'fm.f.email' })];

  const FORMS = {
    application: {
      pdfTitle: 'APPLICATION FOR ADMISSION 2026–2027', file: 'Application-2026-27', blank: 'application-2026-27.pdf',
      sections: [
        { k: 'fm.s.students', repeat: { id: 'stu', min: 1, max: 4, item: 'fm.stuN', add: 'fm.add.stu' }, fields: [
          F('first', 'text', { req: 1 }), F('middle'), F('last', 'text', { req: 1 }), F('dob', 'date', { req: 1 }),
          F('sex', 'radio', { req: 1, opts: ['M', 'F'] }), F('grade', 'select', { req: 1, opts: GRADES }),
          F('program', 'radio', { req: 1, w: 1, opts: ['full', 'core', 'home'] }), F('limits', 'area', { w: 1 }),
          F('prevSchool'), F('prevLoc'), F('relRef'), F('relPhone', 'tel', { key: 'fm.f.refPhone' }), F('schRef'), F('schPhone', 'tel', { key: 'fm.f.refPhone' })] },
        { k: 'fm.s.family', fields: [
          F('street', 'text', { req: 1, w: 1, ac: 'street-address' }), F('city', 'text', { req: 1, ac: 'address-level2' }),
          F('state', 'text', { req: 1, def: 'TX', ac: 'address-level1' }), F('zip', 'text', { req: 1, ac: 'postal-code' }),
          F('homePhone', 'tel'), F('cell', 'tel', { req: 1, ac: 'tel' }), F('email', 'email', { req: 1, ac: 'email' }),
          F('church', 'text', { w: 1 }), F('divorced', 'radio', { opts: YN, w: 1 })] },
        // F-1 students: the office then invites the parent to upload the I-20 documents in the Family Portal
        { k: 'fm.s.intl', fields: [F('intl', 'check', { w: 1 }), F('intlNote', 'note', { key: 'fm.intlNote', w: 1, when: ['intl', true] }),
          F('citizenship', 'text', { req: 1, when: ['intl', true] }), F('residence', 'text', { req: 1, when: ['intl', true] }),
          F('arrival', 'date', { when: ['intl', true] }), F('transfer', 'radio', { req: 1, w: 1, opts: YN, when: ['intl', true] })] },
        { k: 'fm.s.father', fields: parent('fa') },
        { k: 'fm.s.mother', fields: parent('mo') },
        { k: 'fm.s.kids', repeat: { id: 'kid', min: 0, max: 6, item: 'fm.kidN', add: 'fm.add.kid' }, fields: [F('kidName', 'text', { req: 1 }), F('kidGrade')] },
        { k: 'fm.s.agree', fields: [F('initMed', 'initials', { req: 1 }), F('initPol', 'initials', { req: 1 }), F('referral', 'text', { w: 1 })] },
        { k: 'fm.s.sign', fields: [F('signature', 'sign', { req: 1 }), F('date', 'date', { req: 1, def: today })] },
        { k: 'fm.s.fin', fields: [NOTE('fm.finNote'), F('draft', 'radio', { req: 1, w: 1, opts: ['draftYes', 'draftNo'] })] },
        { k: 'fm.s.finA', when: ['draft', 'draftYes'], fields: [NOTE('fm.achNote'), F('acctNames', 'text', { req: 1, w: 1 }),
          F('acctType', 'radio', { req: 1, opts: ['checking', 'savings'] }), F('bank', 'text', { req: 1 }), F('branch'),
          F('bankCity', 'text', { key: 'fm.f.city' }), F('bankState', 'text', { key: 'fm.f.state' }), F('bankZip', 'text', { key: 'fm.f.zip' }),
          F('routing', 'text', { req: 1, secret: 1, digits: 9 }), F('account', 'text', { req: 1, secret: 1 })] },
        { k: 'fm.s.finB', calc: 1, fields: [F('total', 'num', { req: 1 }), F('months', 'radio', { req: 1, opts: ['m10', 'm12'] }),
          F('monthly', 'num'), F('lastMonth'), F('alt', 'radio', { w: 1, opts: ['altNone', 'altYear', 'altSem', 'altOther'], def: 'altNone' })] },
        { k: 'fm.s.late', fields: [NOTE('fm.lateNote'), F('initLate', 'initials', { req: 1 })] },
        { k: 'fm.s.ec', fields: [F('ecWant', 'check', { w: 1 }), F('ecNote', 'note', { key: 'fm.ecNote', w: 1, when: ['ecWant', true] }),
          F('ecKids', 'num', { when: ['ecWant', true] }), F('ecStart', 'date', { when: ['ecWant', true] }), F('ecTimes', 'text', { w: 1, when: ['ecWant', true] })] }
      ],
      who: v => (v.stu || []).map(s => [s.first, s.last].filter(Boolean).join(' ')).filter(Boolean).join(', '),
      summary: v => [`Parent/guardian: ${v.signature || '-'}`, `Phone: ${v.cell || '-'}`, `Email: ${v.email || '-'}`, 'Students:']
        .concat((v.stu || []).map(s => `- ${[s.first, s.last].join(' ')}: ${optEn('grade', s.grade)}, ${optEn('program', s.program)}`))
    },
    recommendation: {
      pdfTitle: 'TEACHER RECOMMENDATION FORM', file: 'Teacher-Recommendation', blank: 'teacher-recommendation.pdf',
      sections: [
        { k: 'fm.s.rStudent', fields: [NOTE('fm.rIntro'), F('stuName', 'text', { req: 1 }), F('teacher', 'text', { req: 1 }), F('school', 'text', { req: 1, w: 1 }), F('knownY', 'num'), F('knownM', 'num')] },
        { k: 'fm.s.rAcad', fields: ['oral', 'decoding', 'readComp', 'writing', 'mathFacts', 'mathConcept', 'problem', 'participation'].map(id => rate(id, ['sup', 'good', 'avg', 'below'])) },
        { k: 'fm.s.rTutor', fields: [F('tutRecLA', 'radio', { opts: YN }), F('tutRecM', 'radio', { opts: YN }), F('tutGivLA', 'radio', { opts: YN }), F('tutGivM', 'radio', { opts: YN }),
          F('tutExplain', 'area', { w: 1 }), F('ld', 'radio', { opts: YN }), F('accom', 'radio', { opts: YN }), F('accomExplain', 'area', { w: 1 }), F('strengths', 'area', { w: 1 })] },
        { k: 'fm.s.rPersonal', fields: [NOTE('fm.pNote'),
          rate('peer', ['roleModel', 'healthy', 'occProb', 'relPoor']), rate('adults', ['courteous', 'usPos', 'occProb', 'littleResp']),
          rate('conduct', ['goodC', 'usGoodC', 'occMis', 'poorC']), rate('integrity', ['highTrust', 'trust', 'usTrust', 'quest']),
          rate('concern', ['veryCons', 'cons', 'usCons', 'rareCons']), rate('warmth', ['alwFr', 'usFr', 'occFr', 'rareFr']),
          rate('humor', ['highDev', 'good', 'fair', 'poorDev']), rate('citizen', ['exc', 'good', 'fair', 'poor']),
          rate('attitude', ['exc', 'good', 'fair', 'poor']), rate('leader', ['leads', 'followLead', 'leadsOcc', 'rareLead']),
          rate('confidence', ['healthyImg', 'needsSup', 'overConf', 'poorImg']), rate('criticism', ['exc', 'good', 'fair', 'poor']),
          rate('responsible', ['veryResp', 'usResp', 'someResp', 'rareResp']), rate('maturity', ['veryMat', 'ageApp', 'someImm', 'veryImm']),
          rate('selfControl', ['exc', 'good', 'fair', 'poor'])] },
        { k: 'fm.s.rWords', fields: [F('words', 'multi', { w: 1, op: 'fm.w.', opts: ['anxious', 'cheerful', 'confident', 'disobedient', 'flexible', 'discouraged', 'follower',
          'helpful', 'honest', 'immature', 'irritable', 'overProt', 'perfectionist', 'spirited', 'witty', 'oppositional', 'wellLiked', 'negLeader', 'selfReliant', 'impulsive', 'posLeader'] })] },
        { k: 'fm.s.rHome', fields: [F('tardy', 'radio', { opts: YN, w: 1 }), rate('involve', ['high', 'avg', 'seldom', 'notInv']), rate('coop', ['veryCoop', 'usCoop', 'notCoop'])] },
        { k: 'fm.s.rRec', fields: [F('recommend', 'radio', { req: 1, w: 1, opts: ['rec', 'recRes', 'notRec'] }), F('recExplain', 'area', { w: 1 }),
          F('tSign', 'sign', { req: 1 }), F('date', 'date', { req: 1, def: today }), F('tPhone', 'tel', { ac: 'tel' }), F('tEmail', 'email', { key: 'fm.f.email', ac: 'email' })] }
      ],
      who: v => v.stuName || '',
      summary: v => [`Student: ${v.stuName || '-'}`, `Teacher: ${v.teacher || '-'}, ${v.school || '-'}`, `Recommendation: ${optEn('recommend', v.recommend)}`]
    },
    cooperation: {
      pdfTitle: 'PARENT/STUDENT STATEMENT OF COOPERATION', file: 'Statement-of-Cooperation', blank: 'handbook-2026-27.pdf',
      sections: [
        { k: 'fm.s.cStudent', fields: [F('stuName', 'text', { req: 1 }), F('grade', 'select', { req: 1, opts: GRADES })] },
        { k: 'fm.s.c1', pdfSign: 1, fields: [NOTE('fm.c1'), F('agree1', 'check', { req: 1, key: 'fm.f.agree', w: 1 })] },
        { k: 'fm.s.c2', fields: [NOTE('fm.c2'), F('stuSign', 'sign', { req: 1 })] },
        { k: 'fm.s.c3', pdfSign: 1, fields: [NOTE('fm.c3'), F('agree3', 'check', { req: 1, key: 'fm.f.agree', w: 1 })] },
        { k: 'fm.s.c4', pdfSign: 1, fields: [NOTE('fm.c4'), F('photo', 'radio', { req: 1, w: 1, opts: ['yearbook', 'noPublic', 'public'] })] },
        { k: 'fm.s.sign', pdfSkip: 1, fields: [NOTE('fm.cNote'), F('signature', 'sign', { req: 1 }), F('date', 'date', { req: 1, def: today })] }
      ],
      who: v => v.stuName || '',
      summary: v => [`Student: ${v.stuName || '-'} (${optEn('grade', v.grade)})`, `Parent/guardian: ${v.signature || '-'}`, `Photo permission: ${optEn('photo', v.photo)}`]
    }
  };
  const fieldById = id => { for (const f of Object.values(FORMS)) for (const s of f.sections) for (const x of s.fields) if (x.id === id) return x };
  const labelKey = f => f.key || 'fm.f.' + f.id;
  const optKey = (f, o) => (f.op || 'fm.o.') + (/^\d+$/.test(o) ? 'gN' : o);
  const optLabel = (f, o, tr = tt) => tr(optKey(f, o), /^\d+$/.test(o) ? { n: o } : undefined);
  function optEn(id, v) { const f = fieldById(id); return v ? optLabel(f, v, en) : '-' }

  // ---- state --------------------------------------------------------------------------
  const ST = {};
  const store = id => 'cca.form.' + id;
  function blankState(form) {
    const v = {};
    for (const s of form.sections) {
      const init = () => { const o = {}; for (const f of s.fields) if (f.def) o[f.id] = typeof f.def === 'function' ? f.def() : f.def; return o };
      if (s.repeat) v[s.repeat.id] = Array.from({ length: s.repeat.min }, init);
      else Object.assign(v, init());
    }
    return v;
  }
  function load(id) {
    if (ST[id]) return ST[id];
    let saved = null;
    try { saved = JSON.parse(sessionStorage.getItem(store(id)) || 'null') } catch (e) {}
    return (ST[id] = Object.assign(blankState(FORMS[id]), saved || {}));
  }
  function save(id) {
    const form = FORMS[id], v = ST[id], out = JSON.parse(JSON.stringify(v));
    for (const s of form.sections) for (const f of s.fields) if (f.secret) delete out[f.id];
    try { sessionStorage.setItem(store(id), JSON.stringify(out)) } catch (e) {}
  }
  const isOn = (when, v) => !when || (when[1] === true ? !!v[when[0]] : v[when[0]] === when[1]);

  // ---- rendering ----------------------------------------------------------------------
  const fid = (form, f, i, g) => `fm-${form}-${g ? g + i + '-' : ''}${f.id}`;
  function fieldHtml(formId, f, val, i, g) {
    const id = fid(formId, f, i, g), lab = tt(labelKey(f));
    const req = f.req ? ' <em aria-hidden="true">*</em>' : '';
    const w = f.w ? ' w2' : '', when = f.when ? ` data-when="${f.when[0]}:${f.when[1]}"` : '';
    const err = `<small class="fe" id="${id}-e"></small>`;
    const attrs = `id="${id}" data-f="${f.id}"${f.req ? ' required aria-required="true"' : ''} aria-describedby="${id}-e"${f.ac ? ` autocomplete="${f.ac}"` : ''}`;
    switch (f.t) {
      case 'note': return `<p class="fm-note w2"${when}>${esc(tt(f.key))}</p>`;
      case 'area': return `<div class="fld${w}"${when}><label for="${id}">${esc(lab)}${req}</label><textarea ${attrs} rows="3">${esc(val)}</textarea>${err}</div>`;
      case 'select': return `<div class="fld${w}"${when}><label for="${id}">${esc(lab)}${req}</label><select ${attrs}><option value="">${esc(tt('fm.choose'))}</option>${f.opts.map(o => `<option value="${o}"${val === o ? ' selected' : ''}>${esc(optLabel(f, o))}</option>`).join('')}</select>${err}</div>`;
      case 'radio': case 'multi': {
        const type = f.t === 'radio' ? 'radio' : 'checkbox', vals = f.t === 'multi' ? (val || []) : [val];
        return `<fieldset class="fld fm-opts${w}${f.opts.length > 3 ? ' many' : ''}"${when} id="${id}" data-f="${f.id}" aria-describedby="${id}-e"><legend>${esc(lab)}${req}</legend><div class="ops">${f.opts.map(o =>
          `<label class="op"><input type="${type}" name="${id}" value="${o}"${vals.includes(o) ? ' checked' : ''}${f.req && type === 'radio' ? ' required' : ''}><span>${esc(optLabel(f, o))}</span></label>`).join('')}</div>${err}</fieldset>`;
      }
      case 'check': return `<div class="fld${w}"${when}><label class="chk"><input type="checkbox" ${attrs}${val ? ' checked' : ''}><span>${esc(lab)}${req}</span></label>${err}</div>`;
      case 'initials': return `<div class="fld w2 ini"${when}><p class="fm-note" id="${id}-s">${esc(lab)}</p><label for="${id}">${esc(tt('fm.initials'))}${req}</label><input ${attrs.replace('aria-describedby="', `aria-describedby="${id}-s `)} maxlength="6" autocapitalize="characters" value="${esc(val)}">${err}</div>`;
      case 'sign': return `<div class="fld${w} sig"${when}><label for="${id}">${esc(lab)}${req}</label><input ${attrs.replace('aria-describedby="', `aria-describedby="${id}-h `)} value="${esc(val)}" autocomplete="name"><small class="fh" id="${id}-h">${esc(tt('fm.signNote'))}</small>${err}</div>`;
      default: {
        const type = { email: 'email', tel: 'tel', date: 'date', num: 'text' }[f.t] || 'text';
        const extra = f.t === 'num' || f.digits ? ' inputmode="numeric"' : '';
        return `<div class="fld${w}"${when}><label for="${id}">${esc(lab)}${req}</label><input type="${type}" ${attrs}${extra} value="${esc(val)}">${err}</div>`;
      }
    }
  }
  function render(formId) {
    const form = FORMS[formId], v = load(formId), host = document.querySelector(`#${formId} .fm-body`);
    host.innerHTML = `<form class="inq fm" id="fm-${formId}" novalidate>
<div class="inq-err" id="fm-${formId}-err" role="alert" hidden></div>
${form.sections.map((s, si) => {
  const head = `<legend class="fm-h">${esc(tt(s.k))}</legend>`;
  const when = s.when ? ` data-when="${s.when[0]}:${s.when[1]}"` : '';
  if (s.repeat) {
    const r = s.repeat, items = v[r.id] || [];
    return `<fieldset class="fm-sec" data-sec="${si}"${when}>${head}${items.map((it, i) => `<fieldset class="fm-item"><legend>${esc(tt(r.item, { n: i + 1 }))}</legend>${items.length > r.min ? `<button type="button" class="fm-rm" data-rm="${r.id}:${i}">${esc(tt('fm.remove'))}<span class="sr"> ${esc(tt(r.item, { n: i + 1 }))}</span></button>` : ''}<div class="inq-grid">${s.fields.map(f => fieldHtml(formId, f, it[f.id], i, r.id)).join('')}</div></fieldset>`).join('')}
${items.length < r.max ? `<button type="button" class="btn o fm-add" data-add="${r.id}">+ ${esc(tt(r.add))}</button>` : ''}</fieldset>`;
  }
  return `<fieldset class="fm-sec" data-sec="${si}"${when}>${head}${s.calc ? `<div class="fm-calc"><button type="button" class="btn o" data-calc="1">${esc(tt('fm.calc'))}</button><small>${esc(tt('fm.calcNote'))}</small><p class="fm-hint" id="fm-${formId}-calc" role="status"></p></div>` : ''}<div class="inq-grid">${s.fields.map(f => fieldHtml(formId, f, v[f.id])).join('')}</div></fieldset>`;
}).join('\n')}
${formId === 'application' ? `<div class="fm-captcha" id="fm-application-cap"></div>` : ''}
<div class="inq-foot">${formId === 'application' ? `<button class="btn k" type="button" data-act="submit">${esc(tt('fm.submit'))}</button>` : `<button class="btn k" type="submit" data-act="pdf">${esc(tt('fm.pdf'))}</button><button class="btn o" type="button" data-act="send">${esc(tt('fm.send'))}</button>`}<button class="fm-clear" type="button" data-act="clear">${esc(tt('fm.clear'))}</button><span class="inq-note">${esc(tt('fm.req'))}</span></div>
<p class="inq-done" id="fm-${formId}-done" role="status" hidden></p>
</form>`;
    refreshWhen(formId);
    if (formId === 'application') {
      if (!appDone && sentSig() === appSig()) appDone = 'sent'; // filed earlier in this tab: show the confirmation again
      if (appDone) thanks(appDone, false); else mountCaptcha();
    }
  }
  function refreshWhen(formId) {
    const v = ST[formId], root = document.getElementById('fm-' + formId);
    root.querySelectorAll('[data-when]').forEach(el => {
      const [k, val] = el.dataset.when.split(':');
      el.hidden = !isOn([k, val === 'true' ? true : val], v);
      // hidden answers are not asked for: no required flag on them for the browser either
      el.querySelectorAll('input,select,textarea').forEach(i => { i.disabled = el.hidden });
    });
  }

  // read one control back into the state
  function readInput(formId, el) {
    const box = el.closest('[data-f]') || el, f = box.dataset.f, v = ST[formId];
    if (!f) return;
    const field = FORMS[formId].sections.flatMap(s => s.fields.map(x => ({ x, s }))).find(o => o.x.id === f);
    let val;
    if (field.x.t === 'multi') val = [...box.querySelectorAll('input:checked')].map(i => i.value);
    else if (field.x.t === 'radio') val = (box.querySelector('input:checked') || {}).value || '';
    else if (field.x.t === 'check') val = el.checked;
    else val = el.value;
    const m = (el.id || box.id).match(new RegExp(`^fm-${formId}-(\\w+?)(\\d+)-`));
    if (field.s.repeat && m) v[m[1]][+m[2]][f] = val;
    else v[f] = val;
  }

  // ---- validation ---------------------------------------------------------------------
  const WIN = '€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ';
  const latinOk = s => [...String(s)].every(c => { const n = c.codePointAt(0); return n === 10 || n === 13 || n === 9 || (n >= 32 && n <= 126) || (n >= 160 && n <= 255) || WIN.includes(c) });
  const pdfSafe = s => [...String(s ?? '')].map(c => (latinOk(c) ? c : '?')).join('').replace(/\r/g, '');
  // every visible field, with its value and DOM id
  function visible(formId) {
    const form = FORMS[formId], v = ST[formId], out = [];
    for (const s of form.sections) {
      if (!isOn(s.when, v)) continue;
      if (s.repeat) (v[s.repeat.id] || []).forEach((it, i) => s.fields.forEach(f => out.push({ f, s, val: it[f.id], id: fid(formId, f, i, s.repeat.id), i })));
      else s.fields.forEach(f => { if (isOn(f.when, v)) out.push({ f, s, val: v[f.id], id: fid(formId, f) }) });
    }
    return out;
  }
  function validate(formId) {
    const bad = [];
    for (const { f, val, id } of visible(formId)) {
      if (f.t === 'note') continue;
      const s = Array.isArray(val) ? val.join(' ') : typeof val === 'string' ? val.trim() : val;
      let e = '';
      if (f.req && !s) e = 'fm.e.req';
      else if (s && typeof s === 'string' && !latinOk(s)) e = 'fm.e.latin';
      else if (s && f.t === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s)) e = 'fm.e.email';
      else if (s && f.digits && !new RegExp(`^\\d{${f.digits}}$`).test(s.replace(/\s/g, ''))) e = 'fm.e.routing';
      const el = document.getElementById(id), msg = document.getElementById(id + '-e');
      if (el && el.tagName === 'FIELDSET') el.classList.toggle('bad', !!e);
      else if (el) el.setAttribute('aria-invalid', e ? 'true' : 'false');
      if (msg) msg.textContent = e ? tt(e) : '';
      if (e) bad.push(id);
    }
    const box = document.getElementById(`fm-${formId}-err`);
    box.hidden = !bad.length;
    if (bad.length) box.textContent = tt('fm.e.summary', { n: bad.length });
    return bad;
  }

  // ---- tuition estimate (2026-27 tuition sheet, same figures as the portal's billing) ---
  const RATES = { full: { K: 8736.55, '1-5': 9553.72, '6-12': 9842.13 }, core: { K: 7028.89, '1-5': 8434.91 } };
  function calc(formId) {
    const v = ST[formId], out = document.getElementById(`fm-${formId}-calc`);
    const yearly = (v.stu || []).map(s => {
      const band = s.grade === 'K' ? 'K' : +s.grade <= 5 ? '1-5' : '6-12';
      return s.grade && RATES[s.program] && RATES[s.program][band];
    });
    if (!yearly.length || yearly.some(x => !x)) { out.textContent = tt('fm.calcNone'); return }
    // siblings: the highest tuition pays in full, the next 25% off, each additional 50% off
    const total = yearly.sort((a, b) => b - a).reduce((sum, y, i) => sum + y * (i === 0 ? 1 : i === 1 ? 0.75 : 0.5), 0);
    const months = v.months === 'm12' ? 12 : 10;
    Object.assign(v, { total: total.toFixed(2), months: 'm' + months, monthly: (total / months).toFixed(2), lastMonth: months === 12 ? 'July 2027' : 'May 2027' });
    render(formId); save(formId);
    document.getElementById(`fm-${formId}-calc`).textContent = tt('fm.calcDone');
  }

  // ---- PDF ----------------------------------------------------------------------------
  let pdfLibLoading = null;
  function loadPdfLib() {
    if (window.PDFLib) return Promise.resolve(window.PDFLib);
    if (!pdfLibLoading) pdfLibLoading = new Promise((res, rej) => {
      const s = document.createElement('script');
      s.src = PDFLIB_URL; s.crossOrigin = 'anonymous';
      s.onload = () => res(window.PDFLib); s.onerror = () => { pdfLibLoading = null; rej(new Error('pdf-lib failed to load')) };
      document.head.appendChild(s);
    });
    return pdfLibLoading;
  }
  function valueEn(f, val) {
    if (f.t === 'check') return val ? 'Yes' : 'No';
    if (f.t === 'multi') return (val || []).map(o => optLabel(f, o, en)).join(', ');
    if ((f.t === 'radio' || f.t === 'select') && val) return optLabel(f, val, en);
    if (f.t === 'date' && val) { const [y, m, d] = val.split('-'); return `${m}/${d}/${y}` }
    if (f.t === 'num' && val && /^(total|monthly)$/.test(f.id)) return '$' + Number(val).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    if (f.secret && val) return String(val).replace(/\s/g, '');
    return val || '';
  }
  async function buildPdf(formId) {
    const { PDFDocument, StandardFonts, rgb } = await loadPdfLib();
    const form = FORMS[formId], v = ST[formId];
    const doc = await PDFDocument.create();
    doc.setTitle(form.pdfTitle); doc.setAuthor('Brazos Valley Cornerstone Christian Academy'); doc.setCreator('Cornerstone website (online form)'); doc.setCreationDate(new Date());
    const font = { r: await doc.embedFont(StandardFonts.Helvetica), b: await doc.embedFont(StandardFonts.HelveticaBold), i: await doc.embedFont(StandardFonts.TimesRomanItalic) };
    const ink = rgb(0.11, 0.11, 0.12), muted = rgb(0.43, 0.43, 0.45), gold = rgb(0.54, 0.42, 0.12), line = rgb(0.82, 0.82, 0.84);
    const L = 54, R = 558, W = R - L, BOT = 64;
    let page, y;
    const wrap = (text, f, size, width) => {
      const out = [];
      for (const para of pdfSafe(text).split('\n')) {
        let cur = '';
        for (const word of para.split(/\s+/)) {
          const next = cur ? cur + ' ' + word : word;
          if (f.widthOfTextAtSize(next, size) <= width || !cur) cur = next; else { out.push(cur); cur = word }
        }
        out.push(cur);
      }
      return out;
    };
    const text = (s, x, yy, size, f = font.r, color = ink) => page.drawText(pdfSafe(s), { x, y: yy, size, font: f, color });
    const newPage = () => {
      page = doc.addPage([612, 792]); y = 792 - 48;
      if (doc.getPageCount() > 1) { text(`Brazos Valley Cornerstone Christian Academy · ${form.pdfTitle}`, L, y, 8, font.r, muted); y -= 24 }
    };
    const need = h => { if (y - h < BOT) newPage() };
    // letterhead
    newPage();
    const crest = await doc.embedPng(await fetch(Layout.root + 'img/crest.png').then(r => r.arrayBuffer()));
    page.drawImage(crest, { x: L, y: y - 40, width: 28, height: 40 });
    text('BRAZOS VALLEY', L + 38, y - 10, 7, font.b, gold);
    text('Cornerstone Christian Academy', L + 38, y - 25, 13, font.b);
    text('3200 Cavitt Avenue · Bryan, TX 77801 · (979) 694-8200 · office@bvcca.com', L + 38, y - 38, 8.5, font.r, muted);
    y -= 52;
    page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 1.2, color: rgb(201 / 255, 161 / 255, 59 / 255) });
    y -= 30;
    const tw = font.b.widthOfTextAtSize(form.pdfTitle, 14);
    text(form.pdfTitle, L + (W - tw) / 2, y, 14, font.b);
    y -= 15;
    const sub = `Completed online on ${valueEn({ t: 'date' }, today())}`;
    text(sub, L + (W - font.r.widthOfTextAtSize(sub, 8.5)) / 2, y, 8.5, font.r, muted);
    y -= 14;

    // two-column cells for short answers, full width for long ones
    let row = [];
    const cellH = c => c.lab.length * 9.5 + c.val.length * 12.5 + 8;
    const flush = () => {
      if (!row.length) return;
      const h = Math.max(...row.map(cellH));
      need(h);
      row.forEach(c => {
        let yy = y;
        c.lab.forEach(l => { text(l, c.x, yy, 7.5, font.r, muted); yy -= 9.5 });
        c.val.forEach(l => { text(l, c.x, yy - 2, 10, c.font || font.r, c.color || ink); yy -= 12.5 });
      });
      y -= h; row = [];
    };
    const cell = (label, value, wide, opts = {}) => {
      const cw = wide ? W : (W - 18) / 2;
      if (wide || row.length === 2) flush();
      const x = row.length ? L + cw + 18 : L;
      const size = opts.size || 10;
      const c = { x, lab: wrap(label, font.r, 7.5, cw), val: wrap(value || '-', opts.font || font.r, size, cw), ...opts };
      row.push(c);
      if (wide) flush();
    };
    const heading = (s, keep = 0) => {
      flush(); need(40 + keep); y -= 12;
      text(s.toUpperCase(), L, y, 9, font.b, gold); y -= 6;
      page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.6, color: line }); y -= 14;
    };
    const para = s => {
      flush();
      const lines = wrap(s, font.r, 8.5, W);
      need(lines.length * 11 + 6);
      lines.forEach(l => { text(l, L, y, 8.5, font.r, muted); y -= 11 });
      y -= 6;
    };
    const sign = (label, value, date) => {
      flush(); need(46); y -= 14;
      text(value || '', L, y, 16, font.i);
      if (date) text(date, L + 330, y, 10);
      y -= 6;
      page.drawLine({ start: { x: L, y }, end: { x: L + 300, y }, thickness: 0.6, color: ink });
      if (date) page.drawLine({ start: { x: L + 330, y }, end: { x: R, y }, thickness: 0.6, color: ink });
      y -= 10;
      text(`${label} (typed online)`, L, y, 7.5, font.r, muted);
      if (date) text('Date', L + 330, y, 7.5, font.r, muted);
      y -= 14;
    };
    const signDate = valueEn({ t: 'date' }, v.date);
    for (const s of form.sections) {
      if (!isOn(s.when, v) || s.pdfSkip) continue;
      if (s.repeat && !(v[s.repeat.id] || []).length) continue;
      // a section that ends with a signature line stays on one page with it (rough height: notes as wrapped, other answers ~34pt)
      const keep = s.pdfSign && !s.repeat ? Math.min(420, s.fields.filter(f => isOn(f.when, v)).reduce((h, f) => h + (f.t === 'note' ? wrap(en(f.key), font.r, 8.5, W).length * 11 + 6 : 34), 0) + 62) : 0;
      heading(en(s.k), keep);
      const items = s.repeat ? v[s.repeat.id] : [v];
      items.forEach((it, i) => {
        if (s.repeat) { flush(); need(30); text(en(s.repeat.item, { n: i + 1 }), L, y, 10, font.b); y -= 16 }
        for (const f of s.fields) {
          if (!isOn(f.when, v)) continue;
          if (f.t === 'note') { para(en(f.key)); continue }
          if (f.t === 'date' && f.id === 'date') continue; // printed next to the signature
          const label = en(labelKey(f));
          if (f.t === 'sign') { sign(label.replace(/ \(.*\)$/, ''), it[f.id], f.id === 'stuSign' ? '' : signDate); continue }
          if (f.t === 'initials') { para(label); cell('Initials', it[f.id], true, { font: font.i, size: 13 }); continue }
          if (f.t === 'check') { cell(label, it[f.id] ? 'Yes' : 'No', !!f.w); continue }
          cell(label, valueEn(f, it[f.id]), !!f.w || f.t === 'area' || f.t === 'multi');
        }
        flush();
      });
      // the paper Statement of Cooperation has a parent signature line under items 1, 3 and 4
      if (s.pdfSign) sign('Parent/Guardian signature', v.signature, signDate);
    }
    flush();
    const n = doc.getPageCount();
    doc.getPages().forEach((p, i) => {
      const s = `Completed online at the Brazos Valley Cornerstone Christian Academy website · Page ${i + 1} of ${n}`;
      p.drawText(s, { x: L, y: 36, size: 7.5, font: font.r, color: muted });
    });
    return doc.save();
  }
  function fileName(formId) {
    const who = (FORMS[formId].who(ST[formId]).split(',')[0] || '').trim().split(/\s+/).pop() || '';
    return `CCA-${FORMS[formId].file}${who ? '-' + who.replace(/[^A-Za-z0-9-]/g, '') : ''}.pdf`;
  }
  function download(bytes, name) {
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  function mailto(formId) {
    const form = FORMS[formId], v = ST[formId], who = form.who(v);
    const name = en('fm.tab.' + formId), subject = `${name}${who ? ' — ' + who : ''}`;
    const body = ['Hello,', '', `Please find the completed ${name} attached (PDF, filled in on the school website).`, '']
      .concat(form.summary(v), ['', 'Thank you.']).join('\n');
    return `mailto:${OFFICE}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  }
  // ---- captcha (Cloudflare Turnstile) and "Submit application" -------------------------
  // The widget sits above the buttons and is drawn again whenever the form is (new students, language);
  // a solved token is kept in tsToken, which outlives the widget. A token works once and for 5 minutes.
  const TS_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  const TS_LANG = { en: 'en', ko: 'ko', zh: 'zh-cn', es: 'es' };
  // the application's PDF (a copy for the family) is offered once it is filed (or if filing failed)
  let appDone = '';
  let tsLoading = null, tsWidget = null, tsToken = '', tsAt = 0, tsWait = [];
  const tokenFresh = () => tsToken && Date.now() - tsAt < 280e3 ? tsToken : '';
  function loadTurnstile() {
    if (!tsLoading) tsLoading = new Promise((res, rej) => {
      if (window.turnstile) return res(window.turnstile);
      const s = Object.assign(document.createElement('script'), { src: TS_URL, async: true });
      s.onload = () => window.turnstile ? res(window.turnstile) : rej(new Error('turnstile'));
      s.onerror = () => { tsLoading = null; rej(new Error('turnstile')) };
      document.head.appendChild(s);
    });
    return tsLoading;
  }
  async function mountCaptcha() {
    const key = (window.CCA_SUPABASE || {}).turnstileSiteKey;
    if (!key || !document.getElementById('fm-application-cap')) return;
    try {
      const ts = await loadTurnstile(), el = document.getElementById('fm-application-cap');
      if (!el || el.childElementCount) return;
      if (tsWidget != null) try { ts.remove(tsWidget) } catch (e) {}
      tsToken = '';
      tsWidget = ts.render(el, { sitekey: key, language: TS_LANG[I18N.lang] || 'en', size: 'flexible', action: 'application',
        callback: v => { tsToken = v; tsAt = Date.now(); tsWait.splice(0).forEach(f => f(v)) },
        'expired-callback': () => { tsToken = '' }, 'error-callback': () => { tsToken = '' } });
    } catch (e) { console.warn('captcha unavailable', e) }
  }
  // the token, waiting for the check to finish (it usually passes by itself; sometimes it asks for a click)
  function captchaToken(ms = 90e3) {
    const now = tokenFresh(); if (now) return Promise.resolve(now);
    if (window.turnstile && tsWidget != null) { const r = window.turnstile.getResponse(tsWidget); if (r) return Promise.resolve(r) }
    return new Promise(res => { tsWait.push(res); setTimeout(() => res(''), ms) });
  }
  // files the application with the office (once per set of answers): 'sent', 'captcha' or 'failed'
  // the answers as filed (bank numbers left out) and their signature, kept for the tab once filed
  function appAnswers() {
    const out = JSON.parse(JSON.stringify(ST.application));
    for (const s of FORMS.application.sections) for (const f of s.fields) if (f.secret) delete out[f.id];
    return out;
  }
  const appSig = () => JSON.stringify(appAnswers());
  const sentKey = () => store('application') + '.sent';
  const sentSig = () => { try { return sessionStorage.getItem(sentKey()) } catch (e) { return null } };
  async function submitOnline(formId) {
    if (formId !== 'application' || typeof submitApplication !== 'function') return 'failed';
    const out = appAnswers(), key = sentKey(), sig = JSON.stringify(out);
    if (sentSig() === sig) return 'sent';
    const token = await captchaToken();
    if (!token) return 'captcha';
    const ok = await submitApplication(out, I18N.lang, token);
    tsToken = ''; if (window.turnstile && tsWidget != null) try { window.turnstile.reset(tsWidget) } catch (e) {}
    if (ok) try { sessionStorage.setItem(key, sig) } catch (e) {}
    return ok ? 'sent' : 'failed';
  }
  async function submit(formId, btn) {
    const bad = validate(formId);
    if (bad.length) { document.getElementById(bad[0]).focus(); return }
    const done = document.getElementById(`fm-${formId}-done`), root = document.getElementById('fm-' + formId);
    btn.disabled = true; done.hidden = false; done.textContent = tt('fm.checking');
    const r = await submitOnline(formId);
    btn.disabled = false;
    root.dataset.received = r === 'sent' ? 'yes' : 'no'; // exposed for tests
    if (r === 'captcha') { done.textContent = tt('fm.captcha'); return }
    done.hidden = true; appDone = r;
    thanks(r, true);
  }
  // after Submit the form gives way to a confirmation (or, if filing failed, what to do instead)
  // with the PDF copy; the answers stay in the tab until a new application is started
  const I20_ITEMS = ['passport', 'funds', 'sponsor', 'records', 'immun', 'transfer'];   // same list as the portal
  function thanks(r, fresh) {
    const root = document.getElementById('fm-application'); if (!root) return;
    const ok = r === 'sent', names = (ST.application.stu || []).map(x => [x.first, x.last].filter(Boolean).join(' ')).filter(Boolean);
    const box = document.createElement('div');
    box.className = 'fm-thanks' + (ok ? '' : ' fail'); box.id = 'fm-application-thanks';
    box.innerHTML = `<h3 tabindex="-1">${esc(tt(ok ? 'fm.thanksH' : 'fm.failH'))}</h3>
${names.length ? `<p class="fm-names">${names.map(esc).join(' · ')}</p>` : ''}
<p>${esc(tt(ok ? 'fm.thanksNext' : 'fm.notFiled'))}</p>
${ok && ST.application.intl ? `<div class="fm-i20"><h4>${esc(tt('fm.i20.h'))}</h4><p>${esc(tt('fm.i20.p'))}</p><ol>${I20_ITEMS.map(k => `<li>${esc(tt('fm.i20.' + k))}</li>`).join('')}</ol></div>` : ''}
<div class="inq-foot"><button class="btn k" type="button" data-act="pdf">${esc(tt('fm.pdfCopy'))}</button>${ok
  ? `<button class="btn o" type="button" data-act="new">${esc(tt('fm.newApp'))}</button>`
  : `<button class="btn o" type="button" data-act="back">${esc(tt('fm.back'))}</button>`}</div>`;
    box.appendChild(document.getElementById('fm-application-done'));
    root.prepend(box); root.classList.add('filed');
    if (fresh) { root.closest('.fm-panel').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); box.querySelector('h3').focus({ preventScroll: true }) }
  }
  async function finish(formId, send) {
    const bad = validate(formId);
    if (bad.length) { document.getElementById(bad[0]).focus(); return }
    const done = document.getElementById(`fm-${formId}-done`);
    let bytes;
    try { bytes = await buildPdf(formId) } catch (e) { console.warn(e); done.hidden = false; done.textContent = tt('fm.e.pdf'); return }
    const name = fileName(formId);
    const root = document.getElementById('fm-' + formId);
    root.dataset.pdfName = name; // exposed for tests
    if (send) {
      const file = typeof File !== 'undefined' ? new File([bytes], name, { type: 'application/pdf' }) : null;
      root.dataset.mailto = mailto(formId);
      if (file && navigator.canShare && navigator.canShare({ files: [file] })) {
        try { await navigator.share({ files: [file], title: FORMS[formId].pdfTitle, text: `For ${OFFICE}` }); done.hidden = false; done.textContent = tt('fm.shared'); return }
        catch (e) { if (e.name === 'AbortError') return }
      }
      download(bytes, name);
      location.href = root.dataset.mailto;
      done.hidden = false; done.textContent = tt('fm.sendDone', { file: name });
    } else {
      download(bytes, name);
      done.hidden = false; done.textContent = tt('fm.done', { file: name });
    }
  }

  // ---- page wiring --------------------------------------------------------------------
  let active = null;
  function show(formId) {
    if (!FORMS[formId]) formId = 'application';
    if (ST[active] && document.getElementById('fm-' + active)) save(active);
    active = formId;
    document.querySelectorAll('.fm-panel').forEach(p => { p.hidden = p.id !== formId });
    document.querySelectorAll('.fm-tabs a').forEach(a => { const on = a.getAttribute('href') === '#' + formId; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current') });
    render(formId);
  }
  function wire() {
    const main = document.querySelector('.fm-wrap');
    if (!main) return;
    main.addEventListener('input', e => { const f = e.target.closest('form.fm'); if (!f) return; readInput(active, e.target); save(active); if (e.target.getAttribute('aria-invalid') === 'true') validate(active) });
    main.addEventListener('change', e => { const f = e.target.closest('form.fm'); if (!f) return; readInput(active, e.target); refreshWhen(active); save(active); if (e.target.closest('.bad,[aria-invalid="true"]')) validate(active) });
    // Enter in a field: the application is submitted (its PDF comes after); the other forms download
    main.addEventListener('submit', e => {
      e.preventDefault();
      if (active !== 'application') return finish(active, false);
      const b = document.querySelector('#fm-application [data-act="submit"]');
      if (b && !b.disabled) submit(active, b);
    });
    main.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || !b.closest('form.fm')) return;
      const v = ST[active], sec = FORMS[active].sections;
      if (b.dataset.add) {
        const s = sec.find(x => x.repeat && x.repeat.id === b.dataset.add);
        (v[b.dataset.add] = v[b.dataset.add] || []).push({});
        render(active); save(active);
        document.getElementById(fid(active, s.fields[0], v[b.dataset.add].length - 1, b.dataset.add)).focus();
      } else if (b.dataset.rm) {
        const [g, i] = b.dataset.rm.split(':');
        v[g].splice(+i, 1); render(active); save(active);
        const add = document.querySelector(`#fm-${active} [data-add="${g}"]`); if (add) add.focus();
      } else if (b.dataset.calc) calc(active);
      else if (b.dataset.act === 'send') finish(active, true);
      else if (b.dataset.act === 'submit') submit(active, b);
      else if (b.dataset.act === 'pdf' && active === 'application') { e.preventDefault(); finish(active, false) }
      else if (b.dataset.act === 'clear' || b.dataset.act === 'new') {
        if (b.dataset.act === 'clear' && !confirm(tt('fm.clearQ'))) return;
        try { sessionStorage.removeItem(store(active)) } catch (e) {}
        ST[active] = blankState(FORMS[active]); if (active === 'application') appDone = ''; render(active);
        if (b.dataset.act === 'new') document.getElementById('application').scrollIntoView({ block: 'start' });
      }
      else if (b.dataset.act === 'back') { appDone = ''; render(active) }
    });
    // site.js turns #links into smooth scrolls, so the tabs switch the form themselves
    document.querySelector('.fm-tabs').addEventListener('click', e => {
      const a = e.target.closest('a'); if (!a) return;
      e.preventDefault();
      const id = a.getAttribute('href').slice(1);
      history.replaceState(null, '', '#' + id); show(id);
      document.getElementById(id).scrollIntoView({ block: 'start' });
    });
    addEventListener('hashchange', () => { const id = location.hash.slice(1); if (FORMS[id]) { show(id); document.getElementById(id).scrollIntoView({ block: 'start' }) } });
    // labels follow the language; the first call also renders the form once the dictionary is ready
    I18N.onChange(() => show(FORMS[location.hash.slice(1)] ? location.hash.slice(1) : active || 'application'));
  }
  wire();
  return { FORMS, buildPdf, state: ST, show };
})();
