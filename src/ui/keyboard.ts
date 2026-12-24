// Clavier à l'écran : écrire un nom ou un code de salle sans quitter la manette.
import { tr } from '../core/i18n';
const ROWS = ['1234567890', 'AZERTYUIOP', 'QSDFGHJKLM', 'WXCVBN-'];
let el: HTMLElement | null = null;
export const keyboardOpen = () => el;

export function openKeyboard(field: HTMLInputElement, done: () => void) {
  close();
  const code = field.id === 'codeIn', box = document.createElement('div'); box.id = 'osk'; box.className = 'overlay';
  let text = field.value;
  const show = () => { box.querySelector('output')!.textContent = text || ' '; };
  box.innerHTML = `<div class="panel" role="dialog" aria-label="${tr('Clavier')}"><output></output>${ROWS.map((r) => `<div class="keys">${[...r].map((c) => `<button type="button" data-c="${c}">${c}</button>`).join('')}</div>`).join('')}` +
    `<div class="keys">${code ? '' : `<button type="button" class="wide" data-c=" ">${tr('Espace')}</button>`}<button type="button" class="wide" data-del>${tr('Effacer')}</button><button type="button" class="wide ok" data-ok data-start>${tr('Valider')}</button><button type="button" class="wide" data-back>${tr('Annuler')}</button></div></div>`;
  box.addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest('button'); if (!b) return;
    if (b.dataset.c != null) { if (text.length < (field.maxLength > 0 ? field.maxLength : 14)) text += code || !text || text.endsWith(' ') ? b.dataset.c : b.dataset.c.toLowerCase(); }
    else if ('del' in b.dataset) text = text.slice(0, -1);
    else { if ('ok' in b.dataset) { field.value = text.trim(); field.dispatchEvent(new Event('input', { bubbles: true })); field.dispatchEvent(new Event('change', { bubbles: true })); } close(); field.focus(); done(); return; }
    show();
  });
  document.body.append(box); el = box; show(); box.querySelector<HTMLElement>('[data-c="A"]')!.focus();
}
function close() { el?.remove(); el = null; }
