// Vitest-Vorlauf (vite.config.ts): Die Season (logik/season.ts) liest ihre Uhr aus `globalThis.__taktkernUhr`. Alle Tests
// laufen nach der Season (Januar 2027), damit sie vom echten Datum unabhängig sind und der Start wie in 1.1.0 verläuft;
// die Season-Tests stellen die Uhr selbst.
(globalThis as { __taktkernUhr?: number }).__taktkernUhr = new Date(2027, 0, 15, 12, 0, 0).getTime();
