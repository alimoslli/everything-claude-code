/** Just enough DOM patching that a running animation, a held finger or a half
 * typed name survives an update from the server. */
export const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const tpl = document.createElement('template');
const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-k') : null);
const alike = (a, b) => a.nodeType === b.nodeType && a.nodeName === b.nodeName && keyOf(a) === keyOf(b);

function patch(a, b) {
  if (a.nodeType !== 1) {
    if (a.nodeValue !== b.nodeValue) a.nodeValue = b.nodeValue;
    return;
  }
  // Same drawing, or a node that looks after itself: leave it alone.
  const keep = b.getAttribute('data-keep');
  for (const { name } of [...a.attributes]) if (!b.hasAttribute(name) && name !== 'data-live' && !(a.nodeName === 'CANVAS' && /^(width|height)$/.test(name))) a.removeAttribute(name);
  const same = keep !== null && a.getAttribute('data-keep') === keep;
  for (const { name, value } of [...b.attributes]) if (a.getAttribute(name) !== value) a.setAttribute(name, value);
  if (same) return;
  if (a.nodeName === 'INPUT') {
    if (a.type === 'checkbox') a.checked = b.hasAttribute('checked');
    return;
  }
  children(a, b);
}
function children(a, b) {
  let old = a.firstChild;
  for (const next of [...b.childNodes]) {
    let hit = old;
    const k = keyOf(next);
    if (k !== null) while (hit && !alike(hit, next)) hit = hit.nextSibling;
    if (hit && alike(hit, next)) {
      while (old !== hit) { const gone = old; old = old.nextSibling; gone.remove(); }
      old = hit.nextSibling;
      patch(hit, next);
    } else a.insertBefore(next, old);
  }
  while (old) { const gone = old; old = old.nextSibling; gone.remove(); }
}
export function morph(root, html) {
  tpl.innerHTML = html;
  children(root, tpl.content);
}
