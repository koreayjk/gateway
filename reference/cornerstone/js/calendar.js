// School calendar (student-life/#calendar): a month grid with every date from the
// school's 2026-27 calendar (files/calendar-2026-27.pdf), the month's dates listed beside it,
// a legend in the PDF's spirit, and an .ics download of the whole year.
// The dates live in Supabase (`events`, edited by the office in the portal) and load on
// top of the built-in copy below, which is shown first and kept when Supabase can't be reached.
// Built-in labels are i18n keys (sl.cal.*); database rows carry their own translations.
(() => {
  const root = document.getElementById('cal');
  if (!root) return;
  // [first day, last day (or null), type, label key, vars]
  // types: off (no school) · early (1:00 PM release) · staff (staff days, no classes) · event · notice · sat (Saturday school) · last
  const D = [
    ['2026-08-03', '2026-08-05', 'staff', 'staffDev'], ['2026-08-04', null, 'event', 'open'], ['2026-08-06', null, 'event', 'first'],
    ['2026-08-21', null, 'early', 'early'], ['2026-08-28', null, 'notice', 'midterm'],
    ['2026-09-07', null, 'off', 'labor'], ['2026-09-15', null, 'event', 'pic'], ['2026-09-18', null, 'early', 'early'],
    ['2026-09-21', null, 'notice', 'gp', { n: 2 }], ['2026-09-25', null, 'early', 'earlyConf'], ['2026-09-25', null, 'notice', 'report'],
    ['2026-10-09', null, 'notice', 'midterm'], ['2026-10-12', null, 'off', 'columbus'], ['2026-10-30', null, 'early', 'early'],
    ['2026-11-02', null, 'notice', 'gp', { n: 3 }], ['2026-11-06', null, 'notice', 'report'], ['2026-11-15', null, 'event', 'feast'],
    ['2026-11-20', null, 'early', 'early'], ['2026-11-20', null, 'notice', 'midterm'], ['2026-11-23', '2026-11-27', 'off', 'tg'],
    ['2026-12-05', null, 'sat', 'satSchool'], ['2026-12-12', null, 'sat', 'satSchool'], ['2026-12-17', null, 'event', 'xprog'],
    ['2026-12-18', null, 'early', 'semend'], ['2026-12-19', null, 'sat', 'satSchool'], ['2026-12-21', '2027-01-01', 'off', 'xmas'],
    ['2027-01-04', null, 'notice', 'resume'], ['2027-01-04', null, 'notice', 'gp', { n: 4 }], ['2027-01-08', null, 'notice', 'report'],
    ['2027-01-18', null, 'off', 'mlk'], ['2027-01-22', null, 'early', 'early'], ['2027-01-22', null, 'notice', 'midterm'], ['2027-01-25', null, 'event', 'walker'],
    ['2027-02-11', null, 'early', 'early'], ['2027-02-12', null, 'off', 'workday'], ['2027-02-15', null, 'notice', 'gp', { n: 5 }], ['2027-02-19', null, 'notice', 'report'],
    ['2027-03-01', '2027-03-05', 'event', 'sat'], ['2027-03-05', null, 'notice', 'midterm'], ['2027-03-12', null, 'early', 'early'],
    ['2027-03-15', '2027-03-19', 'off', 'spring'], ['2027-03-23', null, 'event', 'pic2'], ['2027-03-26', null, 'off', 'gf'],
    ['2027-04-05', null, 'notice', 'gpFinal'], ['2027-04-09', null, 'early', 'conf'], ['2027-04-09', null, 'notice', 'report'], ['2027-04-23', null, 'notice', 'midterm'],
    ['2027-05-01', null, 'sat', 'satSchool'], ['2027-05-08', null, 'sat', 'satSchool'], ['2027-05-10', null, 'event', 'kgrad'],
    ['2027-05-12', null, 'last', 'last'], ['2027-05-13', '2027-05-14', 'staff', 'teacherWork'], ['2027-05-14', null, 'event', 'grad'],
    ['2027-05-15', null, 'sat', 'satSchool'], ['2027-05-21', null, 'notice', 'report']
  ];
  const MONTHS = ['2026-08', '2026-09', '2026-10', '2026-11', '2026-12', '2027-01', '2027-02', '2027-03', '2027-04', '2027-05'];
  // normalised entries: { s: first day, e: last day or null, type, label() }
  let EV = D.map(([s, e, type, key, vars]) => ({ s, e, type, label: () => t('sl.cal.' + key, vars) }));
  const RANK = { off: 6, last: 5, early: 4, staff: 3, sat: 2, event: 1, notice: 0 }; // which type colours a day
  const LEGEND = ['off', 'early', 'staff', 'sat', 'event', 'notice'];
  const pad = n => String(n).padStart(2, '0');
  const iso = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const parse = s => new Date(s + 'T00:00');
  const loc = () => I18N.LANGS[I18N.lang].locale;
  const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

  // day -> entries (multi-day ranges cover weekdays only, like the printed calendar)
  let byDay = {};
  function index() {
    byDay = {};
    for (const e of EV) {
      for (let d = parse(e.s), end = parse(e.e || e.s); d <= end; d.setDate(d.getDate() + 1)) {
        if (e.e && (d.getDay() === 0 || d.getDay() === 6)) continue;
        (byDay[iso(d)] = byDay[iso(d)] || []).push(e);
      }
    }
  }
  index();
  const todayIso = iso(new Date());
  let month = MONTHS.includes(todayIso.slice(0, 7)) ? todayIso.slice(0, 7) : todayIso < MONTHS[0] ? MONTHS[0] : MONTHS[MONTHS.length - 1];

  function render() {
    const [y, m] = month.split('-').map(Number);
    const first = new Date(y, m - 1, 1), days = new Date(y, m, 0).getDate();
    const fmtMonth = new Intl.DateTimeFormat(loc(), { month: 'long', year: 'numeric' });
    const fmtShort = new Intl.DateTimeFormat(loc(), { month: 'short' });
    const fmtDay = new Intl.DateTimeFormat(loc(), { month: 'short', day: 'numeric' });
    const wk = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(loc(), { weekday: 'narrow' }).format(new Date(2026, 7, 2 + i)));
    const wkLong = [...Array(7)].map((_, i) => new Intl.DateTimeFormat(loc(), { weekday: 'long' }).format(new Date(2026, 7, 2 + i)));
    // grid cells
    const cells = [];
    for (let i = 0; i < first.getDay(); i++) cells.push('<td></td>');
    for (let d = 1; d <= days; d++) {
      const key = `${month}-${pad(d)}`, es = byDay[key] || [];
      const top = es.slice().sort((a, b) => RANK[b.type] - RANK[a.type])[0];
      const cls = [top ? 'c-' + top.type : '', key === todayIso ? 'today' : '', es.some(e => e.type === 'notice' || e.type === 'event') && top && top.type !== 'event' && top.type !== 'notice' ? 'dot' : ''].filter(Boolean).join(' ');
      cells.push(`<td${cls ? ` class="${cls}"` : ''}><span>${d}</span></td>`);
    }
    while (cells.length % 7) cells.push('<td></td>');
    const rows = [];
    for (let i = 0; i < cells.length; i += 7) rows.push('<tr>' + cells.slice(i, i + 7).join('') + '</tr>');
    // the month's dates (each event once, at its first day in this month)
    const list = EV.filter(e => e.s.slice(0, 7) === month || (e.e && e.s.slice(0, 7) < month && e.e.slice(0, 7) >= month))
      .sort((a, b) => (a.s < b.s ? -1 : a.s > b.s ? 1 : RANK[b.type] - RANK[a.type]));
    const when = e => {
      const a = parse(e.s), b = e.e && parse(e.e);
      return b ? `${fmtDay.format(a)} – ${fmtDay.format(b)}` : fmtDay.format(a);
    };
    const i = MONTHS.indexOf(month);
    root.innerHTML = `
<div class="cal-months" role="group" aria-label="${esc(t('sl.cal.pick'))}">${MONTHS.map(mm => { const [yy, mo] = mm.split('-').map(Number); return `<button type="button" data-m="${mm}"${mm === month ? ' aria-pressed="true" class="on"' : ' aria-pressed="false"'}>${esc(fmtShort.format(new Date(yy, mo - 1, 1)))}</button>` }).join('')}</div>
<div class="cal-main">
<div class="cal-grid">
<div class="cal-head"><button type="button" class="cal-nav" data-step="-1"${i === 0 ? ' disabled' : ''} aria-label="${esc(t('sl.cal.prev'))}">‹</button><h3 aria-live="polite">${esc(fmtMonth.format(first))}</h3><button type="button" class="cal-nav" data-step="1"${i === MONTHS.length - 1 ? ' disabled' : ''} aria-label="${esc(t('sl.cal.next'))}">›</button></div>
<table><caption class="sr">${esc(fmtMonth.format(first))}</caption><thead><tr>${wk.map((w, j) => `<th scope="col"><abbr title="${esc(wkLong[j])}">${esc(w)}</abbr></th>`).join('')}</tr></thead><tbody>${rows.join('')}</tbody></table>
</div>
<ul class="cal-list">${list.map(e => `<li class="t-${e.type}"><b>${esc(when(e))}</b><span>${esc(e.label())}</span></li>`).join('')}</ul>
</div>
<ul class="cal-key">${LEGEND.map(k => `<li><i class="k-${k}" aria-hidden="true"></i>${esc(t('sl.cal.k.' + k))}</li>`).join('')}</ul>`;
  }

  // whole year as .ics (all-day events) for Google, Apple or Outlook calendars
  function ics() {
    const next = s => { const d = parse(s); d.setDate(d.getDate() + 1); return iso(d).replace(/-/g, '') };
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    const fold = s => s.replace(/([,;\\])/g, '\\$1');
    const ev = EV.map((e, n) => ['BEGIN:VEVENT', `UID:${e.id || 'cca-2026-27-' + n}@bvcca.com`, `DTSTAMP:${stamp}`, `DTSTART;VALUE=DATE:${e.s.replace(/-/g, '')}`,
      `DTEND;VALUE=DATE:${next(e.e || e.s)}`, `SUMMARY:${fold(e.label())}`, 'LOCATION:3200 Cavitt Avenue\\, Bryan\\, TX 77801', 'END:VEVENT'].join('\r\n'));
    const body = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Cornerstone Christian Academy//School Calendar 2026-27//EN', 'CALSCALE:GREGORIAN',
      'X-WR-CALNAME:Cornerstone 2026-27'].concat(ev, ['END:VCALENDAR']).join('\r\n') + '\r\n';
    const url = URL.createObjectURL(new Blob([body], { type: 'text/calendar' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'cornerstone-calendar-2026-27.ics' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  root.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.m) month = b.dataset.m;
    else if (b.dataset.step) month = MONTHS[Math.min(MONTHS.length - 1, Math.max(0, MONTHS.indexOf(month) + +b.dataset.step))];
    else return;
    const sel = b.dataset.m ? `[data-m="${month}"]` : `[data-step="${b.dataset.step}"]`;
    render();
    const again = root.querySelector(sel);
    (again && !again.disabled ? again : root.querySelector('.cal-head h3')).focus?.();
  });
  const icsBtn = document.getElementById('calIcs');
  if (icsBtn) icsBtn.addEventListener('click', ics);
  I18N.onChange(render);
  // the office's current dates (js/supabase.js); unknown types fall back to an event
  if (typeof loadPublicEvents === 'function') loadPublicEvents().then(rows => {
    if (!rows) return;
    EV = rows.map(r => ({ id: r.id, s: r.starts_on, e: r.ends_on && r.ends_on !== r.starts_on ? r.ends_on : null, type: r.kind in RANK ? r.kind : 'event', label: () => eventText(r, 'title', I18N.lang) }));
    root.dataset.source = 'live';
    index();
    if (I18N.lang && document.documentElement.classList.contains('i18n-pending') === false) render();
  });
})();
