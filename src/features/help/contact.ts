/** Adónde llegan los comentarios. Queda a la vista de quien use la app. */
export const CONTACT_EMAIL = 'sith.walter@gmail.com';

const SUBJECT = '[Contacto desde Hogarly]';

/** El mail ya armado; la versión, abajo, para saber de qué se habla al reportar un error. */
export const contactUrl = (version: string) =>
  `mailto:${CONTACT_EMAIL}?subject=${encodeURIComponent(SUBJECT)}&body=${encodeURIComponent(`\n\n${version}`)}`;
