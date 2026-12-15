// Real PDF for issued documents (demo). Builds a US Letter letterhead PDF in the browser
// from docContent(r) in demo.js, using pdf-lib (loaded on first use, version pinned).
// Documents are official English records, so pdf-lib's standard fonts (WinAnsi) suffice.
// In production the office generates the PDF once, stores it in the private `documents`
// bucket and families download it through a signed URL (see supabase/README.md).
const PDFLIB_URL = 'https://cdn.jsdelivr.net/npm/pdf-lib@1.17.1/dist/pdf-lib.min.js';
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

// the school's crest (img/crest.png, 140x200) for the letterhead and the seal
const CREST_RATIO = 140 / 200;
function crestPng() {
  return fetch('../img/crest.png').then(r => { if (!r.ok) throw new Error('crest load failed'); return r.arrayBuffer() });
}

async function buildDocPdf(c) {
  const { PDFDocument, StandardFonts, rgb, degrees } = await loadPdfLib();
  const doc = await PDFDocument.create();
  doc.setTitle(`${c.type} — ${c.ref}`); doc.setAuthor(c.school); doc.setSubject(c.type);
  doc.setCreator('Cornerstone Family Portal'); doc.setCreationDate(new Date());
  const F = {
    serif: await doc.embedFont(StandardFonts.TimesRoman), serifB: await doc.embedFont(StandardFonts.TimesRomanBold),
    serifI: await doc.embedFont(StandardFonts.TimesRomanItalic),
    sans: await doc.embedFont(StandardFonts.Helvetica), sansB: await doc.embedFont(StandardFonts.HelveticaBold)
  };
  const ink = rgb(0.11, 0.11, 0.12), muted = rgb(0.47, 0.47, 0.5), navy = rgb(0.04, 0.04, 0.05),
    gold = rgb(201 / 255, 161 / 255, 59 / 255), goldInk = rgb(138 / 255, 106 / 255, 31 / 255), hair = rgb(0.9, 0.88, 0.84);
  const PW = 612, PH = 792, L = 76, R = PW - 76, W = R - L, MID = PW / 2, FOOT = 90;
  const crest = await doc.embedPng(await crestPng());
  let page, y;

  // letter-spaced text (small caps labels, the title) and centred text
  const spacedW = (text, size, font, sp) => [...text].reduce((w, ch) => w + font.widthOfTextAtSize(ch, size) + sp, -sp);
  const spaced = (text, x, size, font, color, sp) => { [...text].forEach(ch => { page.drawText(ch, { x, y, size, font, color }); x += font.widthOfTextAtSize(ch, size) + sp }) };
  const centred = (text, size, font, color, sp = 0) => spaced(text, MID - spacedW(text, size, font, sp) / 2, size, font, color, sp);

  // every page: a double frame (ink outside, gold inside), a faint crest and the footer
  function newPage() {
    page = doc.addPage([PW, PH]);
    page.drawRectangle({ x: 24, y: 24, width: PW - 48, height: PH - 48, borderColor: navy, borderWidth: 0.8 });
    page.drawRectangle({ x: 30, y: 30, width: PW - 60, height: PH - 60, borderColor: gold, borderWidth: 0.6 });
    [[30, 30], [PW - 30, 30], [30, PH - 30], [PW - 30, PH - 30]].forEach(([x, yy]) =>
      page.drawRectangle({ x, y: yy - 3.5, width: 5, height: 5, color: gold, rotate: degrees(45) }));
    page.drawImage(crest, { x: MID - 115 * CREST_RATIO, y: 400 - 115, width: 230 * CREST_RATIO, height: 230, opacity: 0.05 });
    page.drawLine({ start: { x: L, y: 74 }, end: { x: R, y: 74 }, thickness: 0.6, color: gold });
    y = 60; centred(`${c.address} · office@bvcca.com`, 7.5, F.sans, muted, 0.4);
    y = 47; centred(c.demo, 7, F.sans, muted, 0.3);
    y = PH - 70;
  }
  let dry = false;                                   // a dry run measures the content without drawing it
  const need = h => { if (!dry && y - h < FOOT) { newPage(); y -= 10 } };
  newPage();

  // letterhead: crest, the school's name between two small-caps lines, an ornament rule
  page.drawImage(crest, { x: MID - 21 * CREST_RATIO, y: y - 42, width: 42 * CREST_RATIO, height: 42 });
  const [pre, name] = /^Brazos Valley\s/.test(c.school) ? ['BRAZOS VALLEY', c.school.slice(14)] : ['', c.school];
  y -= 58; if (pre) centred(pre, 7.5, F.sansB, goldInk, 2.4);
  y -= 23; centred(name, 21, F.serif, navy, 0.15);
  y -= 15; centred('EST. 2002 · BRYAN, TEXAS', 6.5, F.sans, muted, 1.8);
  y -= 16;
  page.drawLine({ start: { x: MID - 100, y }, end: { x: MID - 9, y }, thickness: 0.6, color: gold });
  page.drawLine({ start: { x: MID + 9, y }, end: { x: MID + 100, y }, thickness: 0.6, color: gold });
  page.drawRectangle({ x: MID, y: y - 3.2, width: 4.5, height: 4.5, color: gold, rotate: degrees(45) });

  // title and the issuing office
  y -= 38; centred(c.title, c.title.length > 26 ? 15 : 17, F.serif, navy, c.title.length > 26 ? 2.4 : 3.2);
  y -= 16; centred('OFFICE OF THE REGISTRAR', 6.5, F.sans, muted, 2.2);

  // date and reference between two hairlines
  y -= 22; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: hair });
  y -= 15;
  spaced('DATE', L, 6.3, F.sans, muted, 1.6);
  page.drawText(c.date, { x: L + spacedW('DATE', 6.3, F.sans, 1.6) + 9, y, size: 10.5, font: F.serif, color: ink });
  const refW = F.serif.widthOfTextAtSize(c.ref, 10.5);
  page.drawText(c.ref, { x: R - refW, y, size: 10.5, font: F.serif, color: ink });
  spaced('REFERENCE', R - refW - 9 - spacedW('REFERENCE', 6.3, F.sans, 1.6), 6.3, F.sans, muted, 1.6);
  y -= 10; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.5, color: hair });
  if (c.unofficial) { y -= 20; centred('FOR FAMILY REFERENCE · NOT A CERTIFIED RECORD', 7, F.sansB, goldInk, 1.4) }

  // paragraphs: runs of {t, b} wrapped to the text width, bold where marked
  const paragraph = (runs, small) => {
    const size = small ? 9.5 : 11.5, lead = small ? 14 : 18, col = small ? muted : ink;
    const words = [];
    runs.forEach(r => r.t.split(/(\s+)/).forEach(w => { if (w) words.push({ w, f: r.b ? F.serifB : F.serif }) }));
    let line = [], width = 0;
    const flush = () => {
      need(lead);
      let x = L;
      while (line.length && /^\s+$/.test(line[line.length - 1].w)) line.pop();
      // one drawText per run of the same font, so a viewer that substitutes the font keeps its own word spacing
      const runs = []; line.forEach(p => { const r = runs[runs.length - 1]; if (r && r.f === p.f) r.w += p.w; else runs.push({ ...p }) });
      runs.forEach(p => { page.drawText(p.w, { x, y, size, font: p.f, color: col }); x += p.f.widthOfTextAtSize(p.w, size) });
      y -= lead; line = []; width = 0;
    };
    words.forEach(p => {
      const ww = p.f.widthOfTextAtSize(p.w, size);
      if (!line.length && /^\s+$/.test(p.w)) return;
      if (width + ww > W && line.length) flush();
      if (!line.length && /^\s+$/.test(p.w)) return;
      line.push(p); width += ww;
    });
    if (line.length) flush();
    y -= small ? 5 : 8;
  };
  // the letter's content; the signature and seal sit at a fixed place at the foot of the page
  const content = () => {
  paragraph([{ t: c.salutation }]);
  c.body.forEach(runs => paragraph(runs));
  if (c.table) {                                   // grades table (report card / transcript)
    const tb = c.table, xs = [L]; tb.widths.forEach(w => xs.push(xs[xs.length - 1] + w * W));
    const cell = (txt, i, font, color, sz = 9.5) => {
      let t = String(txt); const max = xs[i + 1] - xs[i] - 8;
      while (font.widthOfTextAtSize(t, sz) > max && t.length > 3) t = t.slice(0, -2) + '…';
      page.drawText(t, { x: xs[i] + 4, y, size: sz, font, color });
    };
    const head = () => { tb.cols.forEach((h, i) => cell(h.toUpperCase(), i, F.sansB, muted, 7.5)); y -= 7; page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.8, color: gold }); y -= 14 };
    need(40); y -= 2; head();
    tb.rows.forEach(r => {
      if (!dry && y - 19 < FOOT) { newPage(); y -= 10; head() }
      r.forEach((v, i) => cell(v, i, i === r.length - 1 ? F.sansB : F.sans, ink)); y -= 6;
      page.drawLine({ start: { x: L, y }, end: { x: R, y }, thickness: 0.4, color: hair }); y -= 13;
    });
    y -= 4;
    tb.foot.forEach(f => paragraph([{ t: f }], true));
    y -= 6;
  }
  paragraph([{ t: c.closing }]);
  };
  const SIG = 214, top = y - 30, avail = top - SIG;
  const real = page; dry = true;
  page = { drawText() {}, drawLine() {}, drawRectangle() {}, drawImage() {} };
  y = 1e5; content(); const h = 1e5 - y;
  page = real; dry = false;
  // short letters sit a little above the middle of the space between the heading and the signature
  y = h < avail ? top - (avail - h) * 0.42 : top;
  content();

  // signature (left) and the seal (right) at the foot of the last page; a letter that runs a little long
  // pushes them down to the footer, and one that runs longer still carries them to a new page
  y = Math.min(SIG - 40, y - 8);
  if (y < (c.unofficial ? 150 : 168)) { newPage(); y = SIG - 40 }   // the seal needs more room above the footer
  page.drawText('Sincerely,', { x: L, y, size: 11.5, font: F.serif, color: ink });
  const sigY = y - 34;
  page.drawText(c.signer, { x: L, y: sigY, size: 21, font: F.serifI, color: navy });
  page.drawLine({ start: { x: L, y: sigY - 10 }, end: { x: L + 240, y: sigY - 10 }, thickness: 0.6, color: rgb(0.74, 0.72, 0.66) });
  y = sigY - 23; spaced(c.signerLine, L, 7.3, F.sans, muted, 0.35);
  if (!c.unofficial) await drawSeal(R - 54, sigY - 4);
  return doc.save();

  // the school's gold foil seal (img/seal-cert.png, built by tools/seal), slightly turned like a pressed seal
  async function drawSeal(cx, cy) {
    const seal = await doc.embedPng(await fetch('../img/seal-cert.png').then(r => { if (!r.ok) throw new Error('seal load failed'); return r.arrayBuffer() }));
    const z = 104, a = -7 * Math.PI / 180;
    // drawImage rotates about its lower-left corner: place that corner so the centre lands on (cx, cy)
    const hx = z / 2, x = cx - (hx * Math.cos(a) - hx * Math.sin(a)), y0 = cy - (hx * Math.sin(a) + hx * Math.cos(a));
    page.drawImage(seal, { x, y: y0, width: z, height: z, rotate: degrees(-7) });
  }
}

async function downloadDocPdf(id, btn) {
  const r = findReq(id), c = docContent(r);
  if (btn) btn.disabled = true;
  try {
    const bytes = await buildDocPdf(c);
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
    const a = document.createElement('a'); a.href = url; a.download = c.file;
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 1500);
    toast(t('docm.pdfDone'));
  } catch (e) {
    console.warn(e); toast(t('docm.pdfFail'));
  } finally { if (btn) btn.disabled = false }
}
