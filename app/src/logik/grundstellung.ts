// Der Demo-Beat der Grundstellung: Startzustand der Bedienlogik und Grundlage der Bedien-Tests. Die App legt beim
// ersten Start stattdessen den Beat aus `demo.ts` als Projekt ab.
import { SOUND0 as BIB_SOUND0 } from './musik';

 /* Skins (S4): Signalfarbe des Skins als CSS-Variable */
const BASS = [[0,0,2],[3,0,1],[6,4,2],[8,0,1],[11,9,3],[14,7,2],[16,0,2],[19,0,1],[22,4,2],[26,11,2],[28,9,4],[32,7,2],[35,7,1],[38,11,4],[42,14,4,6],[46,11,2],[48,9,3],[51,9,1],[54,4,2],[56,0,8,4],[64,0,2],[67,0,1],[70,4,2],[72,0,1],[75,9,3],[78,7,2],[80,7,4],[84,7,2],[88,11,2],[90,14,4,5]];
function hits(arr: number[]) { return arr.map(function (i) { return [i, 7, 1]; }); }
// Demo-Beat: Länge und Noten je Spur; Name und Art folgen dem Klang (Lauf 10, B24 — `spurName`, `spurArt`).
export const TRACKS = [
  { len: 16, seq: hits([0, 4, 8, 12]) },
  { len: 16, seq: hits([4, 12]) },
  { len: 32, seq: hits([12, 28, 30]) },
  { len: 16, seq: hits([0, 2, 4, 6, 8, 10, 12, 14]) },
  { len: 12, seq: hits([2, 8]) },
  { len: 32, seq: hits([27, 29, 30]) },
  { len: 16, seq: hits([3, 11]) },
  { len: 24, seq: hits([5, 13, 21]) },
  { len: 96, seq: BASS },
  { len: 64, seq: [[0, 7, 8], [16, 5, 8], [32, 9, 8], [48, 7, 8]] },
  { len: 32, seq: [[2, 11, 2], [6, 12, 1], [8, 14, 4], [18, 11, 2], [22, 9, 6]] },
  { len: 128, seq: [[0, 7, 32], [32, 5, 32], [64, 9, 32], [96, 7, 32]] },
  { len: 16, seq: [[0, 7, 1], [2, 9, 1], [4, 11, 1], [6, 14, 1], [8, 11, 1], [10, 9, 1], [12, 7, 1], [14, 4, 1]] },
  { len: 16, seq: [] },
  { len: 16, seq: [] },
  { len: 16, seq: [] }
];
// App: echte Klänge statt Platzhalternamen (musik.ts).
export const SOUND0 = BIB_SOUND0;
// App (Lauf 9): Demo-Beat in zwei Teilen mit denselben Noten — Teil 1 wie die frühere Szene STROPHE, Teil 2 wie
// REFRAIN (welche Spuren klingen).
export const DEMO_TEILE = [[0, 1, 3, 6, 8, 11], [0, 1, 2, 3, 4, 6, 7, 8, 9, 12]];
