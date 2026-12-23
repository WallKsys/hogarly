-- Editar la fecha de un gasto: `api` pasa a poder escribir `purchased_on` (la compra y sus cuotas).
grant update (purchased_on) on public.purchases to hogarly_api;
grant update (purchased_on) on public.transactions to hogarly_api;
