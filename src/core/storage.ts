// Réglages gardés sur l'appareil. Le stockage peut être bloqué ou plein : le jeu continue sans.
export function load<T>(key: string, fallback: T): T {
  try { const s = localStorage.getItem(key); return s == null ? fallback : (JSON.parse(s) as T); } catch { return fallback; }
}
export function save(key: string, value: unknown): boolean {
  try { localStorage.setItem(key, JSON.stringify(value)); return true; } catch { return false; }
}
