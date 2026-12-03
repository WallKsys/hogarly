// En Jest no hay módulo nativo: el uuid lo da el crypto de Node, igual de fuerte.
export const randomUUID = (): string => globalThis.crypto.randomUUID();
