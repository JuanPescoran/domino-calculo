/// <reference types="vite/client" />
import { expect, it } from 'vitest';

const CODIGO = Object.entries(import.meta.glob<string>('../src/*.ts', { query: '?raw', import: 'default', eager: true }));

it('no trae librerías: cualquier proyecto lo puede usar', () => {
  const importes = CODIGO.flatMap(([ruta, texto]) => [...texto.matchAll(/(?:from|import)\s*\(?\s*'([^']+)'/g)].map((m) => ({ ruta, trae: m[1]! })));
  expect(importes.length).toBeGreaterThan(10);
  expect(importes.filter(({ trae }) => !trae.startsWith('./'))).toEqual([]);
});

it('no toca la página, internet ni el reloj', () => {
  const toca = CODIGO.filter(([, texto]) => /\b(document|window|fetch|localStorage|navigator|process)\b[.(]|Date\.now|new Date\(\)|Math\.random/.test(texto));
  expect(toca.map(([ruta]) => ruta)).toEqual([]);
});
