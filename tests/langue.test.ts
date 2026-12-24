import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { MG } from '../src/core/mg';
import { localize, setLang, translate } from '../src/core/i18n';
import { ACTIONS } from '../src/input/actions';
import { POINTS } from '../src/hub/points';
import { MODES } from '../src/modes/registry';
import { STYLES } from '../src/render/style.js';

describe('malgache', () => {
  it('garde le français tel quel', () => { expect(translate('Reprendre', 'fr')).toBe('Reprendre'); });
  it('traduit, espaces compris, et laisse les textes inconnus', () => { expect(translate(' Reprendre\n', 'mg')).toBe(' Hanohy\n'); expect(translate('TANA RUSH', 'mg')).toBe('TANA RUSH'); });
  it('traduit les phrases avec des valeurs', () => { expect(translate('Tour 2 sur 3', 'mg')).toBe('Fihodinana 2 amin’ny 3'); expect(translate('Rado gagne la manche, sans un coup reçu', 'mg')).toBe('Rado no nandresy ny fihodinana, tsy voadona'); });
  it('ne perd pas l’original quand on change de langue', () => {
    document.body.innerHTML = '<p>Reprendre</p><button aria-label="Objet">✦</button><kbd>A</kbd>'; const p = document.querySelector('p')!, b = document.querySelector('button')!;
    setLang('mg'); expect(p.textContent).toBe('Hanohy'); expect(b.getAttribute('aria-label')).toBe('Fitaovana'); localize(document.body); setLang('fr'); expect(p.textContent).toBe('Reprendre'); expect(b.getAttribute('aria-label')).toBe('Objet');
  });
  it('couvre toute la page, les actions, les jeux et les styles', () => {
    const html = readFileSync('index.html', 'utf8').replace(/<svg[\s\S]*?<\/svg>|<script[\s\S]*?<\/script>|<!--[\s\S]*?-->/g, '\0'), body = html.slice(html.indexOf('<body>'));
    const texts = [...body.split(/<[^>]*>|\0/), ...[...body.matchAll(/(?:aria-label|placeholder|title)="([^"]*)"/g)].map((m) => m[1]!)].map((t) => t.replace(/\s+/g, ' ').trim());
    const all = [...texts, ...Object.values(ACTIONS).flat().map((a) => a.label), ...POINTS.flatMap((p) => [p.name, p.where]), ...Object.values(MODES).flatMap((m) => [m.title, m.hint]), ...Object.values(STYLES as Record<string, { name: string; hint: string }>).flatMap((s) => [s.name, s.hint])];
    const same = ['Tana', 'Rush', 'II', 'Malagasy', ''];
    expect([...new Set(all.filter((t) => /[A-Za-zÀ-ÿ]{2}/.test(t) && !same.includes(t) && !(t in MG)))]).toEqual([]);
  });
});
