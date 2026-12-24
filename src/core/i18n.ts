// Français et malgache. Le français écrit dans le code sert de clé ; mg.ts en donne la traduction.
// Les textes affichés par les anciens écrans sont traduits au moment où ils entrent dans la page.
import { load, save } from './storage';
import { MG, MG_PATTERNS } from './mg';

export type Lang = 'fr' | 'mg';
let lang: Lang = load<Lang | null>('tr-lang', null) ?? (/^mg\b/i.test(navigator.language) ? 'mg' : 'fr');
export const getLang = () => lang;
const norm = (s: string) => s.replace(/\s+/g, ' ').trim();

export function translate(s: string, to: Lang): string {
  if (to === 'fr') return s;
  const k = norm(s); if (!k) return s;
  let out = MG[k];
  if (out === undefined) for (const [re, rep] of MG_PATTERNS) { const m = re.exec(k); if (m) { out = rep(m.slice(1).map((x) => (x === undefined ? '' : MG[x] ?? x))); break; } }
  if (out === undefined) return s;
  return s.replace(/^(\s*)[\s\S]*?(\s*)$/, (_, a: string, b: string) => a + out + b);
}
export const tr = (s: string) => translate(s, lang);

const SKIP = new Set(['SCRIPT', 'STYLE', 'OUTPUT', 'KBD']);
const source = new WeakMap<Text, { fr: string; shown: string }>();
function text(n: Text) {
  const had = source.get(n), now = n.data, fr = had && had.shown === now ? had.fr : now, shown = translate(fr, lang);
  if (had || shown !== fr) source.set(n, { fr, shown });
  if (shown !== now) n.data = shown;
}
const ATTR = ['aria-label', 'placeholder', 'title'] as const;
export function localize(root: Node) {
  if (root.nodeType === 3) { if (!SKIP.has(root.parentElement?.tagName ?? '') && !root.parentElement?.closest('[data-raw]')) text(root as Text); return; }
  if (!(root instanceof Element) || SKIP.has(root.tagName) || root.closest('[data-raw]')) return;
  for (const a of ATTR) { const v = root.getAttribute(a); if (v == null) continue; const fr = root.getAttribute('data-fr-' + a) ?? v, t = translate(fr, lang); if (t !== v) { root.setAttribute('data-fr-' + a, fr); root.setAttribute(a, t); } }
  for (const c of [...root.childNodes]) localize(c);
}
export function watchPage(root: HTMLElement) {
  localize(root);
  new MutationObserver((l) => { if (lang === 'fr') return; for (const m of l) { if (m.type === 'characterData') localize(m.target); else m.addedNodes.forEach(localize); } }).observe(root, { childList: true, subtree: true, characterData: true });
}
export function setLang(l: Lang) { lang = l; save('tr-lang', l); document.documentElement.lang = l; localize(document.body); dispatchEvent(new Event('langue')); }
document.documentElement.lang = lang;
