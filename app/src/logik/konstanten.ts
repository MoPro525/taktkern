// Namen, Listen und Grenzen der Bedienung: was auf Tasten, Pads, Reglern und im Display steht, welche Seiten und
// Ansichten es gibt, dazu kleine Formatierer (Zeit, Frequenz, Pegel).
import { F, PAD } from '../design';
import type { Eintrag } from './musik';
import { VORZAEHLER } from './setup';
import type { Aufnahme } from './typen';

export const OR = F.akzent;
// Unten in SOUND › SAMPLE (Regel 1, Reihenfolge ★ von Willi bestätigt): Aktionen, das letzte Pad ist VORHÖREN wie in
// jeder Kategorie.
// Gegenprüfung Befund 8: So lange schützt der Riegel einen offenen Dateien-Dialog vor einem zweiten.
export const IMPORT_FRIST_MS = 10000;
// Lauf 16 (B34, Regel 1): Das freie Pad heißt VOCALS und macht die gewählte Spur zur Vocals-Spur.
// XMAS-Update 1.2.0 (Regel 10): wieder unten in SOUND › SAMPLE, in der Reihenfolge von 1.0.0; das achte Pad ist PREVIEW.
export const SAMPLE_AKTIONEN = ['RECORD', 'IMPORT', 'RESAMPLE', 'TYPE', 'NAME', 'DELETE', 'VOCALS'];
// Lauf 15 (Regel 3): Bereich der Schwelle (wie `motor::aufnahme`) und Display während AUFNEHMEN — Pegel als Balken
// (−60 … 0 dBFS, „|“ = Schwelle), Schwelle, Zeit, was als Nächstes kommt.
export const SCHWELLE_MIN = -60, SCHWELLE_MAX = -6;
const PEGEL_ZELLEN = 20;
// Lauf 15 (Regel 11): Grundton von A0 bis C8 — derselbe Bereich wie die Erkennung (`motor::samples`, Gegenprüfung Befund 13).
export const GRUNDTON_MIN = 21, GRUNDTON_MAX = 108;
export function aufnahmeZeilen(a: Aufnahme, schwelle: number) {
  const zelle = function (db: number) { return Math.max(0, Math.min(PEGEL_ZELLEN, Math.round((db + 60) / 60 * PEGEL_ZELLEN))); };
  const voll = zelle(a.pegel), sw = Math.min(PEGEL_ZELLEN - 1, zelle(schwelle)); let balken = '';
  for (let i = 0; i < PEGEL_ZELLEN; i++) balken += i === sw ? '|' : i < voll ? '■' : '·';
  const zeile = function (name: string, tag: string) { return { mark: '', name: name, tag: tag, bg: 'transparent', fg: F.displayHell }; };
  // Das Mikro steht rechts in der Kontextzeile (AIRPODS, IPHONE, KABEL).
  return [
    zeile(balken, a.pegel <= -89 ? '— DB' : Math.round(a.pegel) + ' DB'),
    zeile('THRESHOLD', schwelle + ' DB · KNOB 1'),
    zeile('TIME', a.sek.toFixed(1).replace('.', ',') + ' / 30 S'),
    zeile(a.phase === 'laeuft' ? 'RECORDING' : a.phase === 'rechnet' ? 'TRIMMING, NORMALIZING' : 'WAITING FOR SOUND', ''),
    zeile('END: RECORD OR SET', '')
  ];
}
// Die acht Kit-Spuren: KIT bleibt fest an den Spuren 1–8 (Lauf 10, B24; Vorbild Kit-Spuren der TR-8S).
export const KIT_SPUREN = [0, 1, 2, 3, 4, 5, 6, 7];
export const PFX = ['STUTTER 1/8', 'STUTTER 1/16', 'TAPE STOP', 'REVERSE', 'LOW FILTER', 'HIGH FILTER', 'LO-FI', 'VINYL', 'REVERB THROW', 'ECHO THROW', 'GRANULAR', 'PITCH ↓', 'PITCH ↑', 'GATE', 'DISTORT', 'PUMP'];
export const SFX = ['MORE SPACE', 'WARMER', 'DIRTY', 'WIDER', 'SOFTER', 'LO-FI', 'PUMP', 'ECHO', 'BRIGHTER', 'DARKER', 'TAPE', 'BROKEN', 'CLOSE', 'FAR', 'SMACK', 'SPARKLE'];
// Lauf 9, T7: AKKORD — Spielarten eines Steps und ARP-TEMPO (die Akkorde und ihre Vorschläge rechnet musik.ts aus der
// Tonart).
export const SPIELARTEN = ['ARP OFF', 'ARP ↑', 'ARP ↓', 'ARP ↑↓'];
export const ARP_TEMPI = ['1/8', '1/16', '1/32'];
export function padStyle(r: 'hier' | 'root' | 'best' | 'scale'): [farbe: string, rahmen: number, etikett: string] {
  // Lichtsprache (Willi 2026-10-31): orange = liegt auf dem Step am Cursor, blassorange = beste Wahl (ROOT = ihr
  // Grundton), hell = passt zur Tonart. Lauf 14 (B32): [Pad-Farbe, Rahmen in px, Etikett]
  const stile: Record<typeof r, [string, number, string]> = { hier: [PAD.orange, 0, 'ON STEP'], root: [PAD.hellorange, 0, 'ROOT'], best: [PAD.hellorange, 0, 'BEST'], scale: [PAD.hell, 0, ''] };
  return stile[r];
}
// Lauf 9: Strich-Höhe aus dem absoluten Ton (A2 … H4 wie die Pads, außerhalb am Rand).
// Gegenprüfung Lauf 11, Befund 6: der Bereich folgt der OKTAVE der Spur (sonst lagen verschobene Töne alle am Rand).
export function tickTop(m: number, okt?: number) { const p = Math.max(0, Math.min(15, (m - 45 - 12 * (okt || 0)) * 15 / 26)); return 2 + (15 - p) * 0.85; }
// Lauf 16 (B34): Eine Vocals-Spur zeigt keine Noten (Raster, ALLE, NOTE/LOCK/TIMING) — ihre gespeicherten Noten bleiben für
// den Rückweg zur normalen Spur, klingen aber nicht (musik.ts `motorMuster`).
// Der Grund aus der App steht im Display, wenn er eine der Meldungen für Nutzer ist (was vor einem „:“ steht; dahinter
// folgt Systemtext). Release 1.0: Alles andere — interne Texte wie „gesperrt“, Fremdtexte von CoreAudio — wird ERROR.
const NUTZER_FEHLER = ['MIC BUSY', 'MIC FAILED', 'NO OUTPUT', 'AUDIO SESSION'];
export function fehlerText(err: unknown) { const t = String(err || '').replace(/^Error:\s*/, '').split(':')[0].trim().toUpperCase(); return NUTZER_FEHLER.indexOf(t) >= 0 ? t : 'ERROR'; }
// Jede Funktionstaste hat zwei Ebenen: [ohne SHIFT, mit SHIFT]. null = keine Pad-Funktion auf dieser Ebene.
// Lauf 9 (Willi): Tastenfeld 2 × 4 plus SHIFT. Willi 2026-10-25: EDIT liegt ohne SHIFT, PART mit SHIFT.
// XMAS-Update 1.2.0 (Willi 2026-11-29, Regel 1): Reihe 1 PLAY·TRACK, STEP·KIT, EDIT·PART, MUTE·SOLO; Reihe 2 CHORD·KEY,
// FX·PUNCH-IN, SOUND·SHAPE, MIX·MASTER. STEP ist neu (F22), KIT liegt auf SHIFT + STEP, SAMPLE ist zurück in SOUND ›
// SAMPLE (wie in 1.0.0). Die Bauteile der Tasten heißen in den Bildern weiter nach ihrem Platz von früher: `akkord`
// (Reihe 1, Platz 2) trägt STEP/KIT, `drums` (Reihe 2, Platz 1) trägt CHORD/KEY.
export const KEY_MODES: Record<string, (string | null)[]> = { PLAY: ['spiel', 'spuren'], STEP: ['step', 'kit'], EDIT: ['bearbeiten', 'teil'], MUTE: ['stumm', 'solo'], CHORD: ['akkord', 'tonart'], FX: ['spurfx', 'fx'], SOUND: ['sound', 'formen'], MIX: ['mix', 'master'] };
export function keyOfMode(m: string) { for (const k in KEY_MODES) if (KEY_MODES[k].indexOf(m) >= 0) return k; return null; }
// SHIFT schaltet die Ebene um: die aktive Funktion springt auf das Gegenstück derselben Taste (falls vorhanden).
export function counterpart(m: string, shift: boolean) { const k = keyOfMode(m); if (!k) return m; const x = KEY_MODES[k][shift ? 1 : 0]; return x || m; }
// App (Lauf 9, Willi): FILL-Taste und die Bedingungen „nur FILL / nicht FILL“ entfallen; gezählt wird ab Teilanfang.
export const CONDS = ['ALWAYS', 'EVERY 2ND', 'EVERY 4TH'];
export const COND_MARK = ['', '½', '¼'];
export const ROOTS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const SCALES = ['MINOR', 'MAJOR', 'DORIAN', 'PENTA'];
export const KIT_ACTIONS = ['PICK SAMPLE', 'PREVIEW', 'SAVE KIT', 'LOAD KIT', 'COPY SLOT', 'PASTE SLOT', 'CLEAR SLOT', null];
// Lauf 9, T11 (Willi): FORMEN — sechs Abschnitte, je vier Werte auf der Seite MODUS.
export const FORM_AB = ['SAMPLE', 'ENVELOPE', 'FILTER', 'LFO', 'DIRT', 'VOICE', 'GRANULAR', 'PITCH', 'LOOP', 'RANDOM'] /* Lauf 13 (A1): Reihe 3 */;
export const FILTER_TYPEN = ['LOWPASS', 'HIGHPASS', 'BANDPASS'];
export const LFO_ZIELE = ['PITCH', 'FILTER', 'LEVEL'];
// F27 (Willi 2026-11-30): 1/8T und fest 6 HZ für Vibrato hinten angehängt (gespeicherte Werte gelten weiter).
export const LFO_TEMPI_N = ['4 BARS', '2 BARS', '1 BAR', '1/2', '1/4', '1/8', '1/16', '1/8T', '6 HZ'];
// B11 (Willi 2026-11-30): RAMP DOWN hinten angehängt.
export const LFO_FORMEN = ['SINE', 'TRIANGLE', 'SQUARE', 'SAW', 'RAMP DOWN'];
export function zeitText(s: number) { return s < 1 ? Math.round(s * 1000) + ' MS' : s.toFixed(1) + ' S'; }
export function hzText(hz: number) { return hz < 1000 ? Math.round(hz) + ' HZ' : (hz / 1000).toFixed(1) + ' KHZ'; }
export const ALPH = ' ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789-';
// Lauf 12, T6: Pegelanzeige — Bereich −48 … 0 dBFS, Rücklauf 20 dB/s, Spitze 1,5 s, „ZU LAUT“ ab 6 dB Limiter-Eingriff.
export const PEGEL_MIN = -48, PEGEL_FALL = 20, PEGEL_HALT = 1500, ZU_LAUT_DB = 6;
export function pegelHoehe(db: number) { return Math.max(0, Math.min(36, (db - PEGEL_MIN) / -PEGEL_MIN * 36)); }
// Lauf 12 (B41): Zeilen der Auswahl nach dem Export; die erste sagt, wo die Datei schon liegt (nicht wählbar).
export const EXPORT_WAHL: Eintrag[] = [{ kopf: 'genre', name: 'IN FILES › TAKTKERN' /* Lauf 14 (D14): die Dateien-App zeigt den Namen unter dem Icon */ }, { name: 'SAVE TO FILES' }, { name: 'SHARE' }, { name: 'DONE' }];
// Lauf 10 (B19): Vorhören in den Klang-Listen erst, wenn das Rad so lange stehen bleibt (Vorbild Digitakt-/MPC-Browser:
// beim Weiterdrehen klingt nichts, nur der Eintrag, auf dem man landet).
export const VORHOER_MS = 150;
// App (Lauf 8, B5, Willi; Vorbild Roland/Elektron): Namenseingabe wie am Gerät — Rad = Buchstabe, ◀ ▶ = Stelle,
// SET = nächste Stelle (Lauf 11, B27; vorher fertig), fertig mit dem Pad FERTIG. Die Pads sind keine Tastatur: nur LEER, LÖSCHEN, FERTIG leuchten (Pads 13, 14, 16), der Rest ist dunkel.
// Kein Zufallsname, keine vorgewählten Namen.
// F10 (Willi 2026-11-27, Reddit-Feedback): oberste Reihe statt unterster, dazu CANCEL (Rückweg ohne Änderung).
export const NAME_PADS: Record<number, string> = { 0: 'SPACE', 1: 'DELETE', 2: 'CANCEL', 3: 'DONE' };
export const LEERER_NAME = '            ';
// A3 (Willi 2026-11-27): PART = bis zum Ende des Teils (ab Werk), LOOP = rund, bis Stopp oder REC.
export const REC_LEN = ['1 BAR', '2 BARS', '4 BARS', '8 BARS', 'PART', 'LOOP'];
export const REC_TEIL = 4;
export const TEMPO_F = ['½×', '1×', '2×'];
export const LAGE = ['LOW', 'MID', 'HIGH'];
// SEITE-Schieber: sechs feste, aufgedruckte Stellungen. MODUS = Regler der gerade aktiven Funktion.
export const PAGES_FIXED = ['klang', 'note', 'timing', 'lock', 'spur', 'modus'];
// Automation L3/L4: Seiten mit lockbaren Reglern (KLANG: DJ-FILTER, DECAY, HALL; SPUR: LAUTST.; MIX: LAUTST., PAN, HALL,
// ECHO (B3); SPUR-FX: Mengen; FORMEN: die Zahlenwerte).
export const LOCK_SEITEN = ['klang', 'spur', 'mix', 'spurfx', 'formen', 'stimmfx' /* B3 (Rest): Regler der Pedale und Stimm-Effekte */];
// Lauf 10 (B25, Willi): Der SEITE-Schieber ist ein Motorfader. Wechselt die Pad-Funktion, fährt er zur passenden
// Stellung, je Stellung FADER_MS und eine Raste: Funktionen mit eigener MODUS-Seite und die Ansichten PROJEKT und SETUP
// → MODUS (★ Funktionskarte), alle anderen → die Seite, die dort zuletzt offen war. Ein Finger auf dem Schieber hält ihn.
// KEY fährt auf MODUS, weil dort TEMPO steht (F15). KIT fährt nicht mehr dorthin (Befund 1.1 der Bedienkarte: KIT hat
// keine eigene MODUS-Seite, seine Regler liegen auf TONE und NOTE).
export const FADER_MODUS = ['akkord', 'tonart', 'formen', 'mix', 'master'];
export const FADER_MS = 40;
export const MODUS_OF: Record<string, string> = { formen: 'formen' /* Lauf 9, T11 */, mix: 'mix', master: 'master' /* Lauf 9, T12 */, akkord: 'akkord', spurfx: 'spurfx' /* App: Menge der Spur-Effekte (Willi, Lauf 5); PROJEKT/SETUP über die Ansicht (Lauf 6) */ };
// App (Lauf 7, T16): SETUP-Liste aus logik/setup.ts (eine Quelle mit Speichern und Motor); PAD-EMPFINDL. entfällt, INFO neu.
export const SETUP_VORZ = VORZAEHLER;
// Lauf 9: HILFE ist ein Eintrag der Stellung SETUP; Themen = Funktionen des Tastenfelds, Ansicht SONG, Bedienung.
export const HELP_TOPICS = ['bedienung', 'spiel', 'note' /* Lauf 16: Regler-Seite NOTE, Mini-Längen */, 'spuren', 'step' /* XMAS-Update 1.2.0, F22 */, 'akkord', 'tonart', 'teil', 'bearbeiten', 'song', 'projekt' /* Lauf 12: Export */, 'stumm', 'solo', 'kit', 'spurfx', 'fx', 'sound', 'sample' /* Lauf 15 (B33) */, 'vocals' /* Lauf 16 (B34) */, 'formen', 'mix', 'master'];
// App (Willi, Lauf 9): BEARBEITEN (seit 2026-10-25 ohne SHIFT, TEIL mit SHIFT). Reihe 1 Teil, Reihe 2 Spur, Reihe 3 Takt,
// Reihe 4 Verschieben, neuer Teil, Kette (T5, Willi 2026-10-25; Vorbild Elektron Kopieren/Einfügen/Leeren). KOPIE
// DAHINTER und LEER DAHINTER entfallen (TEIL KOPIEREN + EINFÜGEN, NEUER TEIL). Willi 2026-10-26: Das Pad ZURÜCK entfällt
// (Rückgängig bleibt SHIFT + SET, Lauf 8, B4), sein Platz ist SPUR MIT KLANG.
export const EDIT_ACTIONS = ['COPY PART', 'PASTE PART', 'NAME PART', 'DELETE PART', 'COPY TRACK', 'PASTE TRACK', 'CLEAR TRACK', 'PASTE + SOUND',
  'COPY BAR', 'PASTE BAR', 'CLEAR BAR', 'DOUBLE BAR', 'NUDGE ←', 'NUDGE →', 'NEW PART', 'CHAIN'];
// Pad-Beschriftung: Gruppe in der Kennzeile, Aktion groß (Bild-Gate Lauf 6: „VERSCHIEBEN ←“ brach mitten im Wort um).
export const EDIT_PAD: Record<string, string[]> = { 'COPY PART': ['PART', 'COPY'], 'PASTE PART': ['PART', 'PASTE'], 'NAME PART': ['PART', 'NAME'], 'DELETE PART': ['PART', 'DELETE'], 'COPY TRACK': ['TRACK', 'COPY'], 'PASTE TRACK': ['TRACK', 'PASTE'], 'CLEAR TRACK': ['TRACK', 'CLEAR'], 'PASTE + SOUND': ['TRACK', '+ SOUND'], 'COPY BAR': ['BAR', 'COPY'], 'PASTE BAR': ['BAR', 'PASTE'], 'CLEAR BAR': ['BAR', 'CLEAR'], 'DOUBLE BAR': ['BAR', 'DOUBLE'], 'NUDGE ←': ['NUDGE', '← 1 STEP'], 'NUDGE →': ['NUDGE', '1 STEP →'], 'NEW PART': ['PART', 'NEW'], 'CHAIN': ['PART', 'CHAIN'] };
// Namen der Pad-Modi (Titelzeile, HILFE); `song` = Ansicht SONG, `bedienung` = allgemeine Bedienung.
export const PAD_NAMES: Record<string, string> = { projekt: 'PROJECT' /* Lauf 12: Ansicht, HILFE-Thema */, spiel: 'PLAY', spuren: 'TRACK', step: 'STEP', akkord: 'CHORD', tonart: 'KEY', teil: 'PART', bearbeiten: 'EDIT', song: 'SONG', stumm: 'MUTE', solo: 'SOLO', kit: 'KIT', spurfx: 'TRACK FX', fx: 'PUNCH-IN', sound: 'SOUND', sample: 'SAMPLE' /* Lauf 15: HILFE-Thema der Kategorie SAMPLE */, note: 'NOTE', vocals: 'VOCALS' /* Lauf 16: HILFE-Themen */, formen: 'SHAPE', mix: 'MIX', master: 'MASTER', bedienung: 'BASICS' };
export const KEYS_TOP = [['PLAY', 'TRACK'], ['STEP', 'KIT'], ['EDIT', 'PART'], ['MUTE', 'SOLO']];
export const KEYS_BOTTOM = [['CHORD', 'KEY'], ['FX', 'PUNCH-IN'], ['SOUND', 'SHAPE'], ['MIX', 'MASTER']];
// Lauf 9 (Willi): fünfte Stellung (Gerät, HILFE, INFO); Lauf 10 (B17): heißt SETUP statt EINSTELLUNG.
export const VIEWS = ['spur', 'alle', 'song', 'projekt', 'setup'];
// Englisch überall: Name der Ansicht oben links im Display, wie die Gravur am VIEW-Schieber.
export const VIEW_NAMES: Record<string, string> = { spur: 'TRACK', alle: 'ALL', song: 'SONG', projekt: 'PROJECT', setup: 'SETUP' };
