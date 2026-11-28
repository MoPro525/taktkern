// The manual (docs/handbuch/TAKTKERN-Manual.md) as HTML, shared by the website's MANUAL page
// (docs/design/website/manual-html.mjs) and the PDF in SETUP › MANUAL (docs/handbuch/pdf.mjs).

export const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
export const inline = (s) => esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`(.+?)`/g, '<code>$1</code>');
export const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

/** Splits the manual into the preamble (everything after the title before chapter 0, without HTML comments) and the
 * chapters at "## n. Title". */
export function lesen(quelle) {
  const kapitel = [];
  const vorspann = [];
  for (const zeile of quelle.replace(/<!--[\s\S]*?-->/g, '').split('\n')) {
    const m = zeile.match(/^## (\d+)\. (.+)$/);
    if (m) kapitel.push({ nr: +m[1], titel: m[2], zeilen: [] });
    else if (kapitel.length) kapitel[kapitel.length - 1].zeilen.push(zeile);
    else if (!zeile.startsWith('# ')) vorspann.push(zeile);
  }
  return { vorspann, kapitel };
}

export function block(zeilen, bildpfad) {
  const html = [];
  let i = 0;
  let caption = '';
  while (i < zeilen.length) {
    const z = zeilen[i];
    if (!z.trim() || z.trim() === '---') { i++; continue; }
    const h3 = z.match(/^### (.+)$/);
    if (h3) { html.push(`<h3>${inline(h3[1])}</h3>`); i++; continue; }
    if (z.startsWith('|')) {
      const reihen = [];
      while (i < zeilen.length && zeilen[i].startsWith('|')) reihen.push(zeilen[i++]);
      const zellen = (r) => r.slice(1, -1).split('|').map((c) => c.trim());
      const kopf = zellen(reihen[0]);
      const rumpf = reihen.slice(2).map((r) => zellen(r));
      html.push(`<div class="table-wrap"><table>${caption ? `<caption>${inline(caption)}</caption>` : ''}<thead><tr>${kopf.map((c) => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>${rumpf
        .map((r) => `<tr>${r.map((c, k) => (k === 0 ? `<th scope="row">${inline(c)}</th>` : `<td>${inline(c)}</td>`)).join('')}</tr>`).join('')}</tbody></table></div>`);
      caption = '';
      continue;
    }
    // "**The 8 function keys** (main function / with SHIFT):" introduces a table: heading plus table caption.
    const lead = z.match(/^\*\*(.+?)\*\*\s*\((.+)\):$/);
    if (lead) {
      html.push(`<h3>${inline(lead[1])}</h3>`);
      caption = lead[2];
      i++;
      continue;
    }
    if (z.startsWith('- ')) {
      // Items with continuation lines ("  …") and one level of sub-items ("  - …", continued with "    …").
      const punkte = [];
      while (i < zeilen.length && (zeilen[i].startsWith('- ') || zeilen[i].startsWith('  '))) {
        const zeile = zeilen[i];
        const letzter = punkte[punkte.length - 1];
        if (zeile.startsWith('- ')) punkte.push({ text: zeile.slice(2), unter: [] });
        else if (zeile.startsWith('  - ')) letzter.unter.push(zeile.slice(4));
        else if (zeile.startsWith('    ') && letzter.unter.length) letzter.unter[letzter.unter.length - 1] += ' ' + zeile.trim();
        else letzter.text += ' ' + zeile.trim();
        i++;
      }
      const li = (p) => `<li>${inline(p.text)}${p.unter.length ? `<ul>${p.unter.map((u) => `<li>${inline(u)}</li>`).join('')}</ul>` : ''}</li>`;
      html.push(`<ul>${punkte.map(li).join('')}</ul>`);
      continue;
    }
    // Images: ![alt](path "caption"), one per line. The path points into website/public so the manual previews them too;
    // on the page it starts at the site root. Several in a row (blank lines allowed) form a group.
    if (z.startsWith('![')) {
      const bilder = [];
      while (i < zeilen.length && (zeilen[i].startsWith('![') || (!zeilen[i].trim() && zeilen[i + 1]?.startsWith('![')))) {
        const m = zeilen[i++].match(/^!\[(.*?)\]\((\S+?)(?:\s+"(.*)")?\)$/);
        if (m) bilder.push({ alt: m[1], src: bildpfad(m[2]), caption: m[3] });
      }
      const figur = (b) => `<figure><img src="${esc(b.src)}" alt="${esc(b.alt)}" loading="lazy" decoding="async">${b.caption ? `<figcaption>${inline(b.caption)}</figcaption>` : ''}</figure>`;
      html.push(bilder.length > 1 ? `<div class="shots">${bilder.map(figur).join('')}</div>` : figur(bilder[0]));
      continue;
    }
    if (z.startsWith('> ')) {
      const zitat = [];
      while (i < zeilen.length && zeilen[i].startsWith('> ')) zitat.push(zeilen[i++].slice(2).trim());
      html.push(`<blockquote><p>${inline(zitat.join(' '))}</p></blockquote>`);
      continue;
    }
    const absatz = [];
    while (i < zeilen.length && zeilen[i].trim() && !/^(#|\||- |---|!\[|> )/.test(zeilen[i])) absatz.push(zeilen[i++].trim());
    html.push(`<p>${inline(absatz.join(' '))}</p>`);
  }
  return html.join('\n');
}
