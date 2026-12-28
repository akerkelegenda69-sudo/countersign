/* PDF export with real, selectable text. Libraries load only when a PDF is requested. */
(function () {
  'use strict';
  const C = window.Core, BLUE = [32, 48, 143], INK = [24, 27, 46], GREY = [92, 97, 120], LINE = [205, 209, 226], YEL = [255, 216, 77];
  let loading = null;
  const script = src => new Promise((ok, no) => { const s = document.createElement('script'); s.src = src; s.onload = ok; s.onerror = () => { s.remove(); no(new Error('The PDF tools could not be loaded. Check your connection and try again.')); }; document.head.append(s); });
  const load = () => loading || (loading = Promise.all([script('vendor/jspdf.umd.min.js'), script('js/pdf-font.js')]).catch(e => { loading = null; throw e; }));

  /* photos: Map(fileId -> dataURL). Returns {blob, pages, missing} */
  window.makePdf = async function (r, photos, size) {
    await load();
    const doc = new window.jspdf.jsPDF({ unit: 'pt', format: size === 'letter' ? 'letter' : 'a4', compress: true });
    for (const w of ['normal', 'bold']) { doc.addFileToVFS(w + '.ttf', window.PDF_FONT[w]); doc.addFont(w + '.ttf', 'Body', w); }
    const have = new Set(); window.PDF_FONT.ranges.forEach(([a, b]) => { for (let i = a; i <= b; i++) have.add(i); }); const missing = new Set();
    const T = s => Array.from(String(s)).map(c => { const p = c.codePointAt(0); if (have.has(p) || c === '\n') return c; if ((p >= 0x300 && p <= 0x36F) || p === 0xFE0F || p === 0x200D || p === 0x200B) return ''; missing.add(c); return '?'; }).join('');
    const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 48, CW = W - 2 * M, BOT = H - 58; let y = 0;
    const font = (sz, bold, col) => { doc.setFont('Body', bold ? 'bold' : 'normal'); doc.setFontSize(sz); doc.setTextColor.apply(doc, col || INK); };
    const page = () => { doc.addPage(); y = M; }; const need = h => { if (y + h > BOT) page(); };
    /* Splits words that are wider than the line, so nothing runs off the page. */
    const wrap = (s, w) => doc.splitTextToSize(T(s), w);
    const para = (s, o) => { o = o || {}; const sz = o.sz || 10.5, lh = sz * 1.42, x = M + (o.x || 0); font(sz, o.bold, o.col); for (const ln of wrap(s, (o.w || CW) - (o.x || 0))) { if (y + lh > BOT) { page(); font(sz, o.bold, o.col); } doc.text(ln, x, y + sz); y += lh; } y += o.after == null ? 6 : o.after; };
    const h2 = s => { need(64); y += 12; font(14.5, true, BLUE); doc.text(T(s), M, y + 13); y += 24; };

    font(22, true); const tl = wrap(r.title, CW), hh = 66 + tl.length * 27 + (r.demo ? 18 : 0);
    doc.setFillColor.apply(doc, BLUE); doc.rect(0, 0, W, hh, 'F'); y = 30;
    if (r.demo) { font(10, true, YEL); doc.text('FICTIONAL DEMONSTRATION DATA', M, y); y += 18; }
    font(22, true, [255, 255, 255]); tl.forEach(l => { doc.text(l, M, y + 14); y += 27; });
    font(10.5, false, [226, 230, 255]); doc.text(wrap([r.team.name, r.team.number && '#' + r.team.number, r.team.season].filter(Boolean).join('  \u00B7  ') || 'Team not named', CW)[0], M, y + 6);
    doc.text(T('Period: ' + (C.fmtRange(r.from, r.to) || 'all dates')), M, y + 21); y = hh + 20;

    const hd = C.headline(r), cw = CW / 4; hd.forEach(([k, v, n], i) => { const x = M + i * cw; font(21, true, BLUE); doc.text(T(v), x, y + 18); font(10, true); doc.text(k, x, y + 34); font(10, false, GREY); doc.splitTextToSize(T(n), cw - 10).slice(0, 4).forEach((l, j) => doc.text(l, x, y + 47 + j * 12)); }); y += 60 + 12 * Math.max(1, ...hd.map(h => { font(10); return doc.splitTextToSize(T(h[2]), cw - 10).length; }));
    if (r.typesFiltered) para('Includes only: ' + r.typesFiltered.join(', ') + '.', { sz: 10, col: GREY });
    if (r.summary) { h2('Summary'); r.summary.split('\n').forEach(p => p.trim() ? para(p, { after: 4 }) : y += 4); para(C.SOURCE_NOTE[r.source], { sz: 10, col: GREY }); }
    const s = r.stats;
    if (s.count) {
      h2('Activities by type'); const mx = Math.max(...s.byType.map(x => x.count));
      s.byType.forEach(x => { need(20); font(10.5); doc.text(T(x.label), M, y + 11); doc.setFillColor.apply(doc, BLUE); const bw = (CW - 390) * x.count / mx; doc.rect(M + 190, y + 2, Math.max(bw, 2), 11, 'F'); doc.text(x.count + (x.people || !x.unknown ? '  (' + C.plural(x.people, 'person', 'people') + (x.unknown ? ', ' + x.unknown + ' not recorded' : '') + ')' : '  (people not recorded)'), M + 198 + bw, y + 11); y += 19; });
    }
    const terms = C.termLines(r);
    if (terms.length) { h2('FIRST outreach terms'); terms.forEach(t => { need(32); para(t.label + ': ' + t.text, { bold: true, after: 0 }); para(t.proof, { sz: 10, col: GREY, after: 5 }); }); }
    if (s.series.length) { h2('Continuing programs'); s.series.forEach(x => para(x.name + ': ' + x.count + ' sessions, ' + C.fmtRange(x.from, x.to) + (x.unknown === x.count ? '' : ', ' + C.plural(x.people, 'person', 'people') + (x.unknown ? ' (' + x.unknown + ' not recorded)' : '')), { after: 3 })); }
    if (s.partners.length) { h2('Partners'); para(s.partners.join(', ')); }
    if (s.count) h2('Activities');
    for (const g of r.groups) {
      need(70); font(12, true, BLUE); doc.text(T(g.label), M, y + 11); doc.setDrawColor.apply(doc, LINE); doc.line(M, y + 17, W - M, y + 17); y += 25;
      for (const a of g.items) {
        // Keep a photo on the same page as its activity, when both fit on one page
        const ps = r.photos ? a.files.filter(f => f.kind === 'photo' && f.ok && photos.has(f.id)).slice(0, 2) : [];
        font(10.5); const lines = (r.details ? [a.description, a.result && 'Result: ' + a.result] : []).filter(Boolean).reduce((n, t) => n + wrap(t, CW).length, 0), block = 60 + lines * 15 + 215;
        need(ps.length && block < BOT - M ? block : 46); para(a.title, { sz: 11.5, bold: true, after: 0 });
        para([C.fmtRange(a.date, a.endDate), a.location, r.groupBy === 'type' ? '' : C.typeLabel(a.type), a.people == null ? 'People not recorded' : C.plural(a.people, 'person', 'people') + (a.basis ? ' (' + C.BASIS_SHORT[a.basis] + ')' : '')].filter(Boolean).join('  \u00B7  '), { sz: 10, col: GREY, after: 3 });
        if (r.details && a.description) para(a.description, { after: 3 }); if (r.details && a.result) para('Result: ' + a.result, { after: 3 });
        if (ps.length) {
          const bw = (CW - 12) / 2, dims = ps.map(f => { const p = doc.getImageProperties(photos.get(f.id)), k = Math.min(bw / p.width, 165 / p.height); return [p.width * k, p.height * k]; }), ph = Math.max(...dims.map(d => d[1]));
          font(10, false, GREY); const caps = ps.map(f => f.caption ? wrap(f.caption, bw).slice(0, 3) : []), capH = Math.max(...caps.map(c => c.length)) * 12;
          need(ph + capH + 12); font(10, false, GREY); ps.forEach((f, i) => { const x = M + i * (bw + 12); doc.addImage(photos.get(f.id), 'JPEG', x, y + 2, dims[i][0], dims[i][1], f.id, 'FAST'); caps[i].forEach((l, j) => doc.text(l, x, y + ph + 14 + j * 12)); }); y += ph + capH + 10;
        }
        y += 8;
      }
    }
    const proof = r.list.filter(a => C.evidenceCount(a));
    if (proof.length) { h2('Evidence on file'); proof.forEach(a => para(C.fmtDate(a.date) + '  ' + a.title + ': ' + a.files.map(f => f.name).concat(a.links).join('; '), { sz: 10, after: 3 })); }
    need(60); y += 10; doc.setDrawColor.apply(doc, LINE); doc.line(M, y, W - M, y); y += 8; para(C.METHOD_NOTE, { sz: 10, col: GREY });
    const n = doc.getNumberOfPages(); for (let i = 1; i <= n; i++) { doc.setPage(i); font(10, false, GREY); doc.text(T((r.demo ? 'FICTIONAL DEMONSTRATION DATA  \u00B7  ' : '') + 'Made with Countersign on ' + C.fmtDate(r.now)), M, H - 28); doc.text(i + ' / ' + n, W - M, H - 28, { align: 'right' }); }
    doc.setProperties({ title: r.title, creator: 'Countersign' });
    return { blob: doc.output('blob'), pages: n, missing: [...missing] };
  };
})();
