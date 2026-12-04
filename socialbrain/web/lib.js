// Shared plumbing: API client, hooks and small presentational components.
import { html, useState, useEffect, useCallback } from "/vendor/htm-preact.js";
export { html, useState, useEffect, useCallback };
export { render, useRef, useMemo } from "/vendor/htm-preact.js";

let token = localStorage.getItem("sb_token") || "";
let onUnauthorized = () => {};
export const auth = {
  get token() { return token; },
  set(t) { token = t || ""; t ? localStorage.setItem("sb_token", t) : localStorage.removeItem("sb_token"); },
  onUnauthorized(fn) { onUnauthorized = fn; },
};

export async function api(method, path, body, raw) {
  const headers = {};
  if (token) headers.Authorization = "Bearer " + token;
  let payload;
  if (raw) payload = body;
  else if (body !== undefined) { headers["content-type"] = "application/json"; payload = JSON.stringify(body); }
  const res = await fetch("/api" + path, { method, headers, body: payload });
  if (res.status === 401 && token) { auth.set(""); onUnauthorized(); }
  let data = null;
  try { data = await res.json(); } catch (_) { /* empty body */ }
  if (!res.ok) {
    const d = data && data.detail;
    const err = new Error(typeof d === "string" ? d : Array.isArray(d) ? d.map((x) => x.msg).join("; ") : `Request failed (${res.status})`);
    err.data = data; err.status = res.status;
    throw err;
  }
  // things the member should know about what they just wrote (for example: this will be visible to matches)
  if (data && Array.isArray(data.notices)) data.notices.forEach((n) => toast(n));
  return data;
}
export const get = (p) => api("GET", p);
export const post = (p, b) => api("POST", p, b === undefined ? {} : b);

// Load data for a page; `reload` refetches without flashing the loading state.
export function useLoad(fn, deps = []) {
  const [state, set] = useState({ data: null, error: null, loading: true });
  const run = useCallback(async () => {
    try { set({ data: await fn(), error: null, loading: false }); }
    catch (e) { set((s) => ({ ...s, error: e.message, loading: false })); }
  }, deps);
  useEffect(() => { set((s) => ({ ...s, loading: true })); run(); }, [run]);
  return { ...state, reload: run };
}

// Toasts: one global slot.
let pushToast = () => {};
export const toast = (msg, bad = false) => pushToast({ msg, bad, id: Date.now() });
export function Toasts() {
  const [t, setT] = useState(null);
  useEffect(() => { pushToast = setT; }, []);
  useEffect(() => { if (!t) return; const h = setTimeout(() => setT(null), t.bad ? 6000 : 3200); return () => clearTimeout(h); }, [t]);
  return t ? html`<div class=${"toast" + (t.bad ? " bad" : "")} role="status">${t.msg}</div>` : null;
}
// Run an action, show failure as a toast, optionally a success message.
export async function act(fn, ok) {
  try { const r = await fn(); if (ok) toast(ok); return r; }
  catch (e) { toast(e.message, true); return undefined; }
}

export const STATUS_LABEL = { verified: "Verified", user_provided: "You said", inferred: "Inferred", uncertain: "Uncertain" };
export const STATUS_OTHER = { verified: "Verified", user_provided: "They said", inferred: "Inferred", uncertain: "Uncertain" };
export const title = (s) => (s || "").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());
export const pct = (x) => Math.round((x || 0) * 100);
export const when = (iso) => { if (!iso) return ""; const d = new Date(iso.endsWith("Z") ? iso : iso + "Z"); return d.toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }); };

export function Loading({ state, children }) {
  if (state.loading && !state.data) return html`<div class="empty">Loading…</div>`;
  if (state.error && !state.data) return html`<div class="error">${state.error}</div>`;
  return children;
}
export function StatusBadge({ status, other }) {
  return html`<span class=${"badge s-" + status}>${(other ? STATUS_OTHER : STATUS_LABEL)[status] || status}</span>`;
}
export function Legend({ statuses }) {
  return html`<div class="legend">${Object.entries(statuses || {}).map(([k, v]) => html`<span title=${v}><${StatusBadge} status=${k} /> ${v}</span>`)}</div>`;
}
export function Switch({ checked, onChange, label, disabled }) {
  return html`<span class="switch"><input type="checkbox" role="switch" aria-label=${label} checked=${checked} disabled=${disabled}
    onChange=${(e) => onChange(e.target.checked)} /><i></i></span>`;
}
const HUES = [212, 168, 28, 280, 340, 96, 190, 12];
export function Avatar({ name }) {
  const n = name || "?";
  let h = 0; for (const c of n) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  const initials = n.split(/\s+/).map((p) => p[0]).slice(0, 2).join("").toUpperCase();
  return html`<div class="avatar" aria-hidden="true" style=${`background:hsl(${HUES[h % HUES.length]} 42% 42%)`}>${initials}</div>`;
}
export function Person({ p, children }) {
  return html`<div class="person"><${Avatar} name=${p.display_name} />
    <div style="min-width:0"><div class="name">${p.display_name} ${p.is_synthetic ? html`<span class="tag" title="A fabricated demo member, not a real person">synthetic</span>` : null}</div>
    <div class="sub">${p.headline || p.city}</div>${children}</div></div>`;
}

// The explanation of a match: who gets what, why, and what is uncertain.
export function Explanation({ e, compact }) {
  if (!e) return null;
  return html`<div>
    <p style="margin:.5rem 0">${e.summary}</p>
    <div class="duo"><span>Value to you</span><div class="meter you"><i style=${`width:${pct(e.you_get)}%`}></i></div><span>${pct(e.you_get)}</span></div>
    <div class="duo"><span>Value to them</span><div class="meter"><i style=${`width:${pct(e.they_get)}%`}></i></div><span>${pct(e.they_get)}</span></div>
    <small>Estimates on a 0–100 scale. This match is ${e.balance}.</small>
    ${compact ? null : html`
      ${(e.reasons || []).map((r) => html`<div class="reason"><b>${r.title}</b>${r.detail}
        ${(r.evidence || []).some((x) => x.unconfirmed) ? html` <span class="tag warn" title="Based partly on an inference nobody has confirmed yet">includes unconfirmed inference</span>` : null}</div>`)}
      ${(e.context || []).map((r) => html`<div class="reason" style="border-color:var(--line)"><b>${r.title}</b>${r.detail}</div>`)}
      ${(e.why_now || []).length ? html`<div class="reason" style="border-color:var(--line)"><b>Why now</b>${e.why_now.join(" ")}</div>` : null}
      ${e.exploration ? html`<div class="caveat">${e.exploration}</div>` : null}
      ${(e.caveats || []).map((c) => html`<div class="caveat">${c}</div>`)}
      ${e.confidence ? html`<small>Confidence in this estimate: ${typeof e.confidence === "object" ? `${e.confidence.level} — ${e.confidence.why || ""}` : e.confidence}</small>` : null}`}
  </div>`;
}
