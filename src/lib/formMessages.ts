/** Mensajes de validación de los formularios (van en data-msgs del <form>). */
import type { Lang } from "../brief/schema.mjs";

export type MensajesFormulario = { required: string; email: string; tel: string; min: string; generic: string; sending: string };

const MENSAJES: Record<Lang, MensajesFormulario> = {
  es: {
    required: "Este campo es obligatorio.",
    email: "Revisa el email: parece incompleto.",
    tel: "Escribe un teléfono válido (mínimo 9 dígitos).",
    min: "El valor es demasiado bajo.",
    generic: "Revisa este campo.",
    sending: "Enviando…",
  },
  en: {
    required: "This field is required.",
    email: "Please check your email address.",
    tel: "Please enter a valid phone number (at least 9 digits).",
    min: "The value is too low.",
    generic: "Please check this field.",
    sending: "Sending…",
  },
};

/** Mensajes en `lang`, con los cambios de la web (p. ej. min: "Debes ser mayor de edad."). */
export const formMsgs = (lang: Lang, cambios: Partial<MensajesFormulario> = {}): MensajesFormulario => ({ ...MENSAJES[lang], ...cambios });
