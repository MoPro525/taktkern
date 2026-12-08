/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** Prüfbuild „Season vorbei“ (`logik/bauschalter.ts`): nur `'1'` schaltet ihn ein. */
  readonly VITE_SEASON_TEST?: string;
}
