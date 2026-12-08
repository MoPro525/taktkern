// Schalter, die nur beim Bau gesetzt werden (Vite ersetzt `import.meta.env.VITE_…` beim Bau; ohne Angabe ist alles aus
// und der Zweig fällt aus dem Paket).
//
// SEASON TEST (Prüfbuild für TestFlight, nie einreichen): `VITE_SEASON_TEST=1 scripts/testflight.sh <nr>` baut eine App,
// in der die Season schon vorbei ist. So prüft Willi am Gerät, dass die Weihnachts-Freischaltung aus dem iCloud-Konto
// kommt (season.ts, Regeln 8–9). Der Build nennt sich unter SETUP › INFO „SEASON TEST“; `scripts/testflight.sh` bricht
// ab, wenn ein normaler Bau den Zusatz enthält.
export const SEASON_TEST = import.meta.env.VITE_SEASON_TEST === '1';
