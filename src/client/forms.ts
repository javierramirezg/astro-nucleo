/**
 * Comportamiento común de los formularios [data-form="<tipo>"] en el navegador:
 * validación en línea, pasos ([data-step]), envío con sendForm(), estados y evento
 * `generate_lead` para GTM.
 *
 * Atributos que entiende:
 *  - data-form="<tipo>"           tipo declarado en brief.forms.kinds.
 *  - data-success="<id>"          panel de éxito que se muestra al enviar.
 *  - data-msgs='{…}'              mensajes de validación (ver lib/formMessages).
 *  - data-preselect="<parámetro>" en un <select>: lo preselecciona con ?<parámetro>=valor.
 *  - data-min-hoy                 en un <input type="date">: no deja elegir días pasados
 *                                 (se pone aquí y no en el build, que es estático).
 *  - data-step / data-next / data-prev / data-progress / data-step-label: formularios por pasos.
 *  - data-status                  caja de error de envío.
 *
 * Uso en un componente:
 *   <script>import { initForms } from "@miwebpymes/nucleo/client/forms"; initForms();</script>
 */
import { config } from "virtual:nucleo/formularios";
import { sendForm, type ConfigFormularios } from "../lib/forms.ts";

type Msgs = { required: string; email: string; tel: string; min: string; generic: string; sending: string };
type Control = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;

/** La clave de Web3Forms puede venir de la variable de entorno pública. */
const cfg: ConfigFormularios = {
  ...config,
  web3formsKey: (import.meta.env.PUBLIC_WEB3FORMS_KEY as string | undefined) || config.web3formsKey,
};

function fieldsOf(scope: Element) {
  return [...scope.querySelectorAll<Control>("input, select, textarea")].filter((f) => f.type !== "hidden" && !f.disabled && f.name !== "botcheck");
}

function errorBox(f: Element) {
  const id = f.getAttribute("id") || (f as HTMLInputElement).name;
  return (
    document.getElementById(`${id}-error`) ||
    f.closest("fieldset, [data-campo], .campo")?.querySelector<HTMLElement>("[data-campo-error], .campo-error")
  );
}

function validate(f: Control, m: Msgs) {
  const v = f.validity;
  const ok = v.valid;
  const msg = ok
    ? ""
    : v.valueMissing
      ? m.required
      : v.typeMismatch && f.type === "email"
        ? m.email
        : v.patternMismatch && f.type === "tel"
          ? m.tel
          : v.rangeUnderflow
            ? m.min
            : m.generic;
  // Radios: se marca el grupo completo.
  const group = f.type === "radio" ? f.closest("fieldset") : null;
  (group ?? f).setAttribute("aria-invalid", String(!ok));
  const box = errorBox(group ?? f);
  if (box) box.textContent = msg;
  return ok;
}

function validateAll(scope: Element, m: Msgs) {
  let first: HTMLElement | null = null;
  const seenRadio = new Set<string>();
  for (const f of fieldsOf(scope)) {
    if (f.type === "radio") {
      if (seenRadio.has(f.name)) continue;
      seenRadio.add(f.name);
    }
    if (!validate(f, m) && !first) first = f;
  }
  first?.focus();
  return !first;
}

/** Convierte el formulario en { "Etiqueta visible": "valor legible" }. */
function readable(form: HTMLFormElement) {
  const out: Record<string, string> = {};
  for (const f of fieldsOf(form)) {
    const label =
      f.dataset.label ||
      (f.type === "radio" || f.type === "checkbox"
        ? f.closest("fieldset")?.querySelector("legend")?.textContent?.trim() || f.closest("label")?.textContent?.trim()
        : f.labels?.[0]?.textContent?.trim()) ||
      f.name;
    if (f instanceof HTMLInputElement && (f.type === "radio" || f.type === "checkbox")) {
      if (!f.checked) continue;
      const text = f.dataset.value || f.closest("label")?.textContent?.trim() || f.value;
      out[label] = out[label] ? `${out[label]}, ${text}` : text;
    } else if (f instanceof HTMLSelectElement) {
      if (f.value) out[label] = f.selectedOptions[0]?.textContent?.trim() || f.value;
    } else if (f.value.trim()) out[label] = f.value.trim();
  }
  return out;
}

/** Fecha local de hoy en formato yyyy-mm-dd. */
const hoy = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export function initForms() {
  for (const form of document.querySelectorAll<HTMLFormElement>("form[data-form]")) {
    if (form.dataset.listo) continue;
    form.dataset.listo = "1";
    const kind = form.dataset.form ?? "";
    const m: Msgs = JSON.parse(form.dataset.msgs || "{}");
    form.noValidate = true;

    // Preselección por URL: <select data-preselect="servicio"> + ?servicio=<valor>
    const params = new URLSearchParams(location.search);
    for (const sel of form.querySelectorAll<HTMLSelectElement>("select[data-preselect]")) {
      const v = params.get(sel.dataset.preselect || sel.name);
      if (v && [...sel.options].some((o) => o.value === v)) sel.value = v;
    }
    for (const d of form.querySelectorAll<HTMLInputElement>('input[type="date"][data-min-hoy]')) d.min = hoy();

    // Validación al salir de cada campo (solo si ya tenía valor o estaba marcado).
    form.addEventListener("focusout", (e) => {
      const f = e.target as Control;
      if (f.matches?.("input, select, textarea") && (f.value || f.getAttribute("aria-invalid") === "true") && f.type !== "radio") validate(f, m);
    });
    form.addEventListener("change", (e) => {
      const f = e.target as Control;
      if (f.getAttribute("aria-invalid") === "true" || f.closest('[aria-invalid="true"]')) validate(f, m);
    });

    // ── Pasos ──
    const steps = [...form.querySelectorAll<HTMLElement>("[data-step]")];
    const progress = form.querySelector<HTMLElement>("[data-progress]");
    const label = form.querySelector<HTMLElement>("[data-step-label]");
    let current = 0;
    const show = (i: number, focus = true) => {
      current = i;
      steps.forEach((s, j) => (s.hidden = j !== i));
      progress?.style.setProperty("--p", String((i + 1) / steps.length));
      if (label) label.textContent = (label.dataset.tpl || "{n}/{t}").replace("{n}", String(i + 1)).replace("{t}", String(steps.length));
      if (focus) steps[i]?.querySelector<HTMLElement>("legend, h2, h3")?.focus();
    };
    if (steps.length) {
      steps.forEach((s) => s.querySelector<HTMLElement>("legend, h2, h3")?.setAttribute("tabindex", "-1"));
      form.querySelectorAll("[data-next]").forEach((b) =>
        b.addEventListener("click", () => {
          const paso = steps[current];
          if (paso && validateAll(paso, m)) {
            show(current + 1);
            form.scrollIntoView({ behavior: "smooth", block: "start" });
          }
        }),
      );
      form.querySelectorAll("[data-prev]").forEach((b) => b.addEventListener("click", () => show(current - 1)));
      show(0, false);
    }

    // ── Envío ──
    const status = form.querySelector<HTMLElement>("[data-status]");
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]');
    form.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!validateAll((steps.length && steps[current]) || form, m)) return;
      const data = new FormData(form);
      const original = submit?.textContent;
      if (submit) {
        submit.disabled = true;
        submit.setAttribute("aria-disabled", "true");
        submit.textContent = m.sending;
      }
      form.setAttribute("aria-busy", "true");

      const res = await sendForm(cfg, kind, readable(form), {
        email: String(data.get("email") || ""),
        name: String(data.get("nombre") || ""),
        lang: document.documentElement.lang.slice(0, 2),
        page: location.href,
        botcheck: Boolean(data.get("botcheck")),
      });

      form.removeAttribute("aria-busy");
      if (submit) {
        submit.disabled = false;
        submit.removeAttribute("aria-disabled");
        submit.textContent = original ?? "";
      }
      if (res.ok) {
        const simulado = Boolean("simulated" in res && res.simulated);
        const w = window as unknown as { dataLayer?: unknown[] };
        w.dataLayer?.push({ event: "generate_lead", form_type: kind, form_simulated: simulado });
        const done = document.getElementById(form.dataset.success || "");
        if (done) {
          if (simulado) done.querySelector("[data-simulated]")?.removeAttribute("hidden");
          form.hidden = true;
          done.hidden = false;
          done.focus();
        }
      } else if (status) {
        status.hidden = false;
        status.focus();
      }
    });
  }
}
