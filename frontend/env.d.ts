/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_DEV_API_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

interface Window {
  __APP_CONFIG__?: {
    PUBLIC_DJANGO_API_URL?: string;
  };
}
