/**
 * Lo que la persona pidió hacer desde este celular. Sirve para no avisarle como una sorpresa algo
 * que hizo a propósito: cerrar sesión, salir del hogar o borrar la cuenta.
 */
let out = false;
let leaving = false;

export const startSigningOut = (): void => { out = true; };
export const signingOut = (): boolean => out;
export const doneSigningOut = (): void => { out = false; };

export const startLeavingHousehold = (): void => { leaving = true; };
export const leavingHousehold = (): boolean => leaving;
export const doneLeavingHousehold = (): void => { leaving = false; };
