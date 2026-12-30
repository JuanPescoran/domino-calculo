/// <reference types="vite/client" />
import { leerCronograma } from '../../src/prestamo/leer';

const BANCOS = import.meta.glob<string>('./bancos/*.txt', { query: '?raw', import: 'default', eager: true });

export const textoDe = (nombre: string) => BANCOS[`./bancos/${nombre}.txt`]!;
export const cronogramaDe = (nombre: string) => leerCronograma(textoDe(nombre));
