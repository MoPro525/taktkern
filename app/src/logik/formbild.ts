// Bilder im Display: je FORMEN-Abschnitt eine Kurve (Wellenform mit Ausschnitt, Hüllkurve, Filter, LFO, DRECK, STIMME,
// GRANULAR, TONHÖHE, SCHLEIFE, ZUFALL) und für MASTER der Nachhall bzw. die Echos. Die Kurven rechnen wie der Motor.
import type { Formbild, Punkt } from './anzeige-typen';
import type { Maschine } from './maschine';
import type { Form, SpurArt } from './musik';
import { ECHO_GRUND, ECHO_STEPS, RAUM_GRUND, frequenzHz, glideSek, kornJeSek, kornSek, nachhallSek, releaseSek, vorSek, zeitQuadrat } from './musik';
import type { Stand } from './typen';

const pkt = function (xs: Punkt[]) { return xs.map(function (p) { return p[0].toFixed(2) + ',' + Math.max(1, Math.min(39, p[1])).toFixed(2); }).join(' '); };

/** Bild des FORMEN-Abschnitts `ab` der gewählten Spur. `fo` = ihre FORMEN, `t60` = Abklingzeit aus DECAY (`null` =
 * natürlich), `ART` = Art jeder Spur. */
export function formbild(self: Maschine, st: Stand, fo: Form, t60: number | null, ab: number, ART: SpurArt[]): Formbild | null {
  let welle = null as Formbild | null;
  if (ab === 0) {
    const wd = self.props.welle ? self.props.welle(st.sel) : null, sek = wd && wd.sekunden > 0 ? wd.sekunden : 1;
    const w0 = fo.start / 100, w1 = Math.min(1, w0 + fo.laenge / 100), attAnteil = zeitQuadrat(fo.att) / sek, hl: Punkt[] = [];
    for (let hi = 0; hi <= 40; hi++) {
      const hx = w0 + (w1 - w0) * hi / 40, dt = (hx - w0) * sek;
      const hy = (attAnteil > 0 ? Math.min(1, (hx - w0) / attAnteil) : 1) * (t60 ? fo.sus / 100 + (1 - fo.sus / 100) * Math.pow(10, -3 * dt / t60) : 1);
      hl.push([hx * 100, 39 - hy * 36]);
    }
    const pk = wd ? wd.punkte : [], bb = pk.length ? 100 / pk.length : 0;
    welle = { bild: 'SAMPLE', start: (w0 * 100).toFixed(2), ende: (w1 * 100).toFixed(2), huelle: pkt(hl),
      balken: pk.map(function (h, i) { const mx = (i + 0.5) / pk.length; return { x: (i * bb + bb * 0.15).toFixed(2), b: (bb * 0.7).toFixed(2), h: h, an: mx >= w0 && mx <= w1 }; }) };
  } else if (ab === 1) {
    // 2 s: Attack, Decay auf Sustain bis 1,4 s, dann Release (natürlich = 0,4 s gezeichnet).
    const A = zeitQuadrat(fo.att), R = releaseSek(fo.rel), hk: Punkt[] = [];
    for (let hj = 0; hj <= 80; hj++) {
      const tt = hj / 40;
      let y: number;
      if (tt < A) y = tt / A;
      else if (tt < 1.4) y = t60 ? fo.sus / 100 + (1 - fo.sus / 100) * Math.pow(10, -3 * (tt - A) / t60) : 1;
      else { const y0 = t60 ? fo.sus / 100 + (1 - fo.sus / 100) * Math.pow(10, -3 * (1.4 - A) / t60) : 1; y = y0 * Math.max(0, 1 - (tt - 1.4) / (R === null ? 0.4 : R)); }
      hk.push([hj * 1.25, 39 - y * 36]);
    }
    welle = { bild: 'ENVELOPE', balken: [], huelle: pkt(hk) };
  } else if (ab === 2) {
    const fc = frequenzHz(fo.freq), q = 0.7 * Math.pow(12 / 0.7, fo.reso / 100), fk: Punkt[] = [];
    for (let fi = 0; fi <= 60; fi++) {
      const fhz = 20 * Math.pow(1000, fi / 60), w = fhz / fc, nenner = Math.sqrt(Math.pow(1 - w * w, 2) + Math.pow(w / q, 2));
      // Betrag des Zustandsvariablen-Filters (TP 1, HP w², BP w/Q über dem Nenner), mit dem Resonanz-Ausgleich des Motors.
      const mag = [1, w * w, w / q][fo.typ] / nenner / Math.max(1, Math.sqrt(q / 0.7));
      const dbw = 20 * Math.log10(Math.max(1e-6, mag));
      fk.push([fi * 100 / 60, 14 - dbw * 0.6]);
    }
    welle = { bild: 'FILTER', balken: [], huelle: pkt(fk) };
  } else if (ab === 3) {
    const lk: Punkt[] = [], tiefe = fo.ltiefe / 100;
    for (let li = 0; li <= 80; li++) {
      const ph = li / 40, pp = ph - Math.floor(ph);
      const wv = [Math.sin(pp * 2 * Math.PI), 1 - 4 * Math.abs(((pp + 0.25) % 1) - 0.5) /* B11 */, pp < 0.5 ? 1 : -1, 2 * pp - 1, 1 - 2 * pp][fo.lform];
      lk.push([li * 1.25, 20 - wv * tiefe * 17]);
    }
    welle = { bild: 'LFO', balken: [], huelle: pkt(lk) };
  } else if (ab === 4) {
    // DRECK (Vorbild Kennlinien-Anzeige an Verzerrern, Digitone „Overdrive“): zwei Schwingungen, DRIVE rechnet wie der
    // Motor (tanh mit Vorverstärkung 1…8, `formen.rs` · drive_werte) und rundet die Spitzen ab; BITCRUSH macht sie zur
    // Treppe — im Bild übertrieben (2 … 34 Stufen, Halten bis 7 Punkte), weil 16 → 4 bit fein erst spät sichtbar würde.
    const vor = 1 + 7 * fo.drive / 100, cm = fo.crush / 100;
    const stufen = cm > 0 ? Math.max(2, Math.round(2 + 32 * Math.pow(1 - cm, 1.5))) : 0, halten = 1 + Math.round(6 * cm * cm);
    const roh: Punkt[] = [], dw: Punkt[] = []; let gehalten = 0;
    for (let di = 0; di <= 120; di++) {
      const sx = 0.92 * Math.sin(di / 120 * 4 * Math.PI);
      roh.push([di * 100 / 120, 20 - sx * 17]);
      const dy = fo.drive ? Math.tanh(sx * vor) / Math.tanh(0.92 * vor) * 0.92 : sx; // gleiche Höhe: das Bild zeigt die Form, nicht den Pegel; DRIVE AUS rechnet der Motor nicht
      if (di % halten === 0) gehalten = stufen ? Math.round(dy * stufen / 2) / (stufen / 2) : dy;
      if (di > 0 && stufen) dw.push([di * 100 / 120, dw[dw.length - 1][1]]); // senkrechte Kante der Treppe
      dw.push([di * 100 / 120, 20 - gehalten * 17]);
    }
    welle = { bild: 'DIRT', balken: [], huelle: pkt(dw), linien: [{ p: pkt(roh), schwach: true }] };
  } else if (ab === 6) {
    // GRANULAR (Lauf 13, A3; Vorbild Granular-Ansichten GR-1/S-4): Wellenform, Strich = POSITION, hell = Bereich der
    // STREUUNG (± 25 % bei 100), orange darunter die Körner, die gleichzeitig klingen (KORNGRÖSSE × DICHTE, höchstens 8
    // wie im Motor), je ein Hann-Fenster in Kornbreite. DICHTE 0: nur Wellenform und Strich — Granular ist aus.
    const wg = self.props.welle ? self.props.welle(st.sel) : null, sg = wg && wg.sekunden > 0 ? wg.sekunden : 1, pg = wg ? wg.punkte : [], bg2 = pg.length ? 100 / pg.length : 0;
    const gm = fo.gpos / 100, gs = fo.gstreu / 100 * 0.25, gan = fo.gdichte > 0, gb = Math.max(0.8, kornSek(fo.ggroesse) / sg * 100);
    const gn = gan ? Math.max(1, Math.min(8, Math.round(kornSek(fo.ggroesse) * kornJeSek(fo.gdichte)))) : 0, gv = [0, -0.6, 0.8, -0.3, 0.45, -0.9, 0.2, 0.7], gkurve: Punkt[] = [];
    for (let gx = 0; gx <= 200 && gn; gx++) {
      let gy = 0; const xx = gx / 2;
      for (let gi = 0; gi < gn; gi++) { const gu = (xx - (gm + gv[gi] * gs) * 100) / gb + 0.5; if (gu > 0 && gu < 1) gy = Math.max(gy, 0.5 - 0.5 * Math.cos(2 * Math.PI * gu)); }
      gkurve.push([xx, 39 - gy * 14]);
    }
    welle = { bild: 'GRANULAR', start: (gm * 100).toFixed(2), huelle: gn ? pkt(gkurve) : '',
      balken: pg.map(function (h, i) { const mx = (i + 0.5) / pg.length; return { x: (i * bg2 + bg2 * 0.15).toFixed(2), b: (bg2 * 0.7).toFixed(2), h: h, an: !gan || Math.abs(mx - gm) <= Math.max(gs, gb / 200) }; }) };
  } else if (ab === 7) {
    // TONHÖHE (Lauf 13, A4; Vorbild Pitch-Hüllkurve an Digitakt/Syntakt): die Tonhöhe über die Zeit — Mitte (grau) =
    // der gespielte Ton, oben/unten ±24 Halbtöne; die Kurve beginnt bei START und erreicht den Ton nach ZEIT (Bild:
    // ZEIT auf 80 % der Breite). Dieselbe Formel wie im Motor (`stimme.rs` · ton_rest).
    const tk: Punkt[] = [], tg = fo.pkurve / 100;
    for (let ti2 = 0; ti2 <= 100; ti2++) { const tx = ti2 / 80, trest = Math.pow(1 - Math.min(1, tx), 1 + 7 * tg); tk.push([ti2, 20 - fo.pstart * trest * 18 / 24]); }
    welle = { bild: 'PITCH', balken: [], huelle: pkt(tk), linien: [{ p: pkt([[0, 20], [100, 20]]), schwach: true }] };
  } else if (ab === 8) {
    // SCHLEIFE (Lauf 13, A5; Vorbild Loop-Ansicht an MPC/Digitakt): Wellenform, hell = Schleifenbereich zwischen den
    // Strichen, orange = Lautstärke darin mit den Rampen der ÜBERBLENDE. WIE KLANG zeigt die Schleife des Instruments
    // (aus dem Motor), AUS keine — dann spielt der Klang bis zum Ende der Datei.
    const ws = self.props.welle ? self.props.welle(st.sel) : null, ps = ws ? ws.punkte : [], bs = ps.length ? 100 / ps.length : 0; let sb = null as [number, number] | null, sbl = 0;
    if (fo.sart === 0 && ws && ws.schleife) sb = [ws.schleife[0], ws.schleife[1]];
    else if (fo.sart === 1) { sb = [fo.sstart / 100, Math.min(1, fo.sstart / 100 + fo.slaenge / 100)]; sbl = (sb[1] - sb[0]) * fo.sblende / 200; }
    welle = { bild: 'LOOP', huelle: sb ? pkt([[sb[0] * 100, 39], [(sb[0] + sbl) * 100, 4], [(sb[1] - sbl) * 100, 4], [sb[1] * 100, 39]]) : '',
      balken: ps.map(function (h, i) { const mx = (i + 0.5) / ps.length; return { x: (i * bs + bs * 0.15).toFixed(2), b: (bs * 0.7).toFixed(2), h: h, an: !sb || (mx >= sb[0] && mx <= sb[1]) }; }) } as Formbild;
    if (sb) { welle.start = (sb[0] * 100).toFixed(2); welle.ende = (sb[1] * 100).toFixed(2); }
  } else if (ab === 9) {
    // ZUFALL (Lauf 13, A6; Vorbild Elektron „Random“): acht Schläge nebeneinander, so wie sie mit den eingestellten
    // Mengen abweichen könnten (feste Beispielwürfe, keine echten) — Höhe = LAUTST. (nur leiser), Versatz nach rechts =
    // START, oranger Punkt = TONHÖHE (über/unter der grauen Mitte), grau statt hell = FILTER (dunkler). Alles 0: acht
    // gleiche Schläge auf der Mitte.
    const zr = [[0.6, 0.2, 0.9, 0.1], [-0.8, 0.7, 0.1, 0.8], [0.1, 0.4, 0.5, 0.3], [-0.3, 0.95, 0.7, 0.9], [0.9, 0.1, 0.3, 0.6], [-0.5, 0.6, 0.95, 0.2], [0.35, 0.85, 0.2, 0.95], [-0.95, 0.3, 0.6, 0.5]];
    const zb: Formbild['balken'] = [], zp: { x: number; y: number }[] = [];
    zr.forEach(function (r, i) {
      const zx = 5 + i * 12.4 + fo.zstart / 100 * 6 * r[2], zh = 0.9 * Math.pow(10, -fo.zlaut / 100 * 24 * r[1] / 20);
      zb.push({ x: zx.toFixed(2), b: '2.40', h: zh, an: fo.zfilter / 100 * r[3] < 0.5 });
      zp.push({ x: zx + 1.2, y: 20 - fo.zton / 100 * r[0] * 16 });
    });
    welle = { bild: 'RANDOM', balken: zb, huelle: '', linien: [{ p: pkt([[0, 20], [100, 20]]), schwach: true }], punkte: zp };
  } else if (ab === 5) {
    // STIMME (Vorbilder: Stimmen-LEDs am Juno/Prophet, Unison-Fächer des Virus, Glide-Kurve am SH-101/TB-303, Choke-
    // Gruppen der TR-8S): links Punkte = Stimmen, oben die Unison-Schwingungen, unten Glide bzw. Choke.
    const schlag = ART[st.sel] === 'schlag', ein = self.einstimmig(st.sel) || schlag, pu: { x: number; y: number }[] = [], lin: { p: string; schwach?: boolean }[] = [];
    (ein ? [20] : [7, 15.5, 24, 32.5]).forEach(function (y) { pu.push({ x: 4, y: y }); });
    const n = Math.max(1, fo.unison || 1);
    for (let ui = 0; ui < n; ui++) {
      const ver = (ui - (n - 1) / 2) * 0.035 * (n - 1), up: Punkt[] = [];
      for (let uj = 0; uj <= 88; uj++) up.push([12 + uj, 10 - 6.5 * Math.sin(uj / 88 * 8 * Math.PI * (1 + ver)) + (ui - (n - 1) / 2) * 0.9]);
      lin.push({ p: pkt(up), schwach: ui !== Math.floor(n / 2) });
    }
    const gl: Punkt[] = [];
    if (schlag) {
      // CHOKE: erster Schlag klingt aus; mit Choke-Gruppe schneidet der nächste (bei x = 56) ihn ab.
      const abk = function (x0: number, bis: number) { for (let cj = 0; x0 + cj <= bis; cj++) gl.push([x0 + cj, 38 - 14 * Math.exp(-cj / 22)]); };
      abk(12, fo.choke ? 56 : 100);
      if (fo.choke) gl.push([56, 38]);
      const zweiter: Punkt[] = []; for (let ck = 0; 56 + ck <= 100; ck++) zweiter.push([56 + ck, 38 - 14 * Math.exp(-ck / 22)]);
      lin.push({ p: pkt(zweiter), schwach: false });
    } else if (ein) {
      // GLIDE: tiefer Ton, dann gleitet er zum höheren — je mehr GLIDE, desto länger (0,06 … 0,5 s auf 44 Punkte).
      const gweg = fo.glide ? 4 + glideSek(fo.glide) / 0.5 * 40 : 0;
      gl.push([12, 34], [46, 34]);
      for (let gk = 1; gk <= 12 && gweg; gk++) { const gt = gk / 12; gl.push([46 + gweg * gt, 34 - 10 * (1 - Math.pow(1 - gt, 2))]); }
      gl.push([46 + gweg, 24], [100, 24]);
    }
    welle = { bild: 'VOICE', balken: [], huelle: pkt(gl), linien: lin, punkte: pu };
  }
  return welle;
}

/** MASTER · HALL bzw. ECHO: Nachhall als Hüllkurve über die Zeit, Echos als Wiederholungen über zwei Takte. */
export function raumbild(st: Stand): Formbild {
  let welle: Formbild;
  if (st.masterSeite === 'hall') {
    const rw = Object.assign({}, RAUM_GRUND, st.raum), rt = nachhallSek(rw.g), vs = vorSek(rw.v), fenster = Math.max(1.5, Math.min(9, (rt + vs) * 1.15));
    const hoehe = 0.8 * Math.min(1.25, rw.p / 50) /* PEGEL 50 = 80 % Höhe, 100 = voll */, rt_h = rt * (1 - 0.7 * rw.d / 100), tief: Punkt[] = [], hoch: Punkt[] = [], hb: number[] = [];
    for (let ri = 0; ri <= 100; ri++) {
      const rt0 = ri / 100 * fenster - vs, a = rt0 < 0 ? 0 : Math.pow(10, -3 * rt0 / rt), ah = rt0 < 0 ? 0 : Math.pow(10, -3 * rt0 / Math.max(0.05, rt_h));
      tief.push([ri, 39 - a * hoehe * 36]); hoch.push([ri, 39 - ah * hoehe * 36]);
      hb.push(a * hoehe);
    }
    welle = { bild: 'REVERB', balken: [], huelle: pkt(tief), linien: [{ p: pkt(hoch), schwach: true }], hoehen: hb };
  } else {
    const ew = Object.assign({}, ECHO_GRUND, st.echoW), schritt = ECHO_STEPS[ew.z] || 2, eb: Formbild['balken'] = [];
    for (let ei2 = 1; ei2 * schritt <= 32; ei2++) {
      const amp = Math.pow(ew.r / 100, ei2 - 1) * Math.pow(1 - ew.f / 200, ei2 - 1);
      if (amp < 0.01) break;
      eb.push({ x: (ei2 * schritt / 32 * 96).toFixed(2), b: '2.40', h: amp, an: !ew.pp || ei2 % 2 === 1 });
    }
    // Der Schlag selbst als oranger Punkt am Anfang, Taktstrich nach einem Takt.
    welle = { bild: 'ECHO', balken: eb, huelle: '', linien: [{ p: pkt([[48, 39], [48, 33]]), schwach: true }], punkte: [{ x: 1.6, y: 20 }] };
  }
  return welle;
}
