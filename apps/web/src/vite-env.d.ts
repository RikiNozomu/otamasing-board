/// <reference types="vite/client" />

interface ImportMetaEnv {
  /** tldraw's free Hobby licence key (Railway Variables on the app service, read at build time). */
  readonly VITE_TLDRAW_LICENSE_KEY?: string;
}
