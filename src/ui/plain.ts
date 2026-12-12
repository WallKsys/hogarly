/** Sin acentos, mayúsculas ni espacios de los costados: para comparar y buscar nombres. */
export const plain = (text: string): string => text.normalize('NFD').replace(/[̀-ͯ]/g, '').trim().toLowerCase();
