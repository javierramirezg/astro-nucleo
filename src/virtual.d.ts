/**
 * Módulos virtuales que crea la integración `nucleo()`.
 * Las webs reciben estas declaraciones automáticamente (injectTypes); también se
 * pueden referenciar con  /// <reference types="@miwebpymes/nucleo/virtual" />
 */
declare module "virtual:nucleo/config" {
  /** Brief validado de la web (solo servidor/build: no importar desde scripts del navegador). */
  export const brief: import("@miwebpymes/nucleo/brief").Brief;
}

declare module "virtual:nucleo/formularios" {
  /** Lo que el navegador necesita para enviar formularios (sin el resto del brief). */
  export const config: import("@miwebpymes/nucleo/lib/forms").ConfigFormularios;
}

declare module "virtual:nucleo/llms" {
  /** Módulo de la web configurado en nucleo({ llms }), o vacío. */
  export const modulo: import("@miwebpymes/nucleo/lib/llms").ModuloLlms;
}
