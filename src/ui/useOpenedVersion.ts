import { useState } from 'react';

/**
 * Ediciones a la vez: la versión con la que se abrió algo y la que dejó el guardado propio. Si
 * cambió y no fue por guardar uno mismo, alguien lo cambió mientras se editaba (llegó el aviso, o
 * guardar dio `stale` y se releyó). `saved` se llama antes de releer, así el cambio propio nunca
 * se muestra como ajeno.
 */
export function useOpenedVersion(version: number) {
  const [opened] = useState(version);
  const [own, setOwn] = useState<number | null>(null);
  return { changed: version !== opened && version !== own, saved: setOwn };
}
