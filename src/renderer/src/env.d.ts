/// <reference types="vite/client" />
import type { SuperconductorApi } from "../../shared/types.ts";

declare global {
  interface Window {
    superconductor: SuperconductorApi;
  }
}
