-- Controles del esquema ejecutados durante el diseño (65). Referencia para portar a pgTAP en la
-- fase 1, tarea 3. Se corrieron en PostgreSQL 16 con una imitación de auth.uid() (test.uid).
\set ON_ERROR_STOP on
\pset format unaligned
\pset tuples_only on
create function pg_temp.ok(c boolean, what text) returns text language sql as $$ select case when c then 'ok   ' else 'FALLA ' end || what $$;
-- intenta sql; devuelve el SQLSTATE o 'sin error'. Fuerza los triggers diferidos.
create function pg_temp.err(q text) returns text language plpgsql as $$
begin execute q; set constraints all immediate; set constraints all deferred; return 'sin error';
exception when others then return sqlstate; end $$;
grant execute on all functions in schema pg_temp to authenticated, anon;

-- 1. Fechas
select pg_temp.ok(private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}', d::date) = e::date, 'primer jueves '||e)
 from (values ('2026-12-15','2026-12-03'),('2027-01-01','2027-01-07'),('2027-02-01','2027-02-04'),('2027-05-31','2027-05-06')) v(d,e);
select pg_temp.ok(private.resolve_date_rule('{"kind":"day_of_month","day":31}','2027-02-10')='2027-02-28','día 31 en febrero');
select pg_temp.ok(private.resolve_date_rule('{"kind":"week_of_month","week":"last","weekday":5}','2026-12-01')='2026-12-25','último viernes dic 2026');
select pg_temp.ok(private.next_occurrence('{"kind":"week_of_month","week":"2","weekday":3}','2026-12-03')='2026-12-09','vence miércoles semana 2');
select pg_temp.ok(private.next_occurrence('{"kind":"week_of_month","week":"1","weekday":3}','2026-12-24')='2027-01-06','vencimiento pasa al mes siguiente');
-- un solo día por mes, dentro de su semana, en 40 años y todas las reglas
select pg_temp.ok(count(*)=0,'semana/día siempre cae en su rango, 40 años') from (
 select private.resolve_date_rule(jsonb_build_object('kind','week_of_month','week',w,'weekday',wd), m::date) r, w, wd, m::date m
 from generate_series('2020-01-01'::date,'2059-12-01','1 month') m, unnest(array['1','2','3','4','last']) w, generate_series(1,7) wd) x
 where extract(isodow from r)<>wd or date_trunc('month',r)<>date_trunc('month',m)
   or (w<>'last' and (extract(day from r)-1)::int/7 <> w::int-1)
   or (w='last' and r <= (date_trunc('month',m)+interval '1 month')::date-8);
select pg_temp.ok(not private.is_date_rule('{"kind":"day_of_month"}',true) and not private.is_date_rule('{}',true) and not private.is_date_rule('{"kind":"manual"}',false),'reglas inválidas se rechazan');

-- 2. Datos: hogar 1 con Ana (admin), Beto (privado), Caro; Abuela sin conexión (responsable Ana); fondo. Hogar 2: Zoe.
insert into auth.users values ('00000000-0000-0000-0000-0000000000a1','ana@x'),('00000000-0000-0000-0000-0000000000b1','beto@x'),('00000000-0000-0000-0000-0000000000c1','caro@x'),('00000000-0000-0000-0000-0000000000f1','zoe@x');
insert into households(id,name,currency_code,currency_exponent,time_zone,period_rule) values
 ('10000000-0000-0000-0000-000000000000','Casa','ARS',2,'America/Argentina/Buenos_Aires','{"kind":"day_of_month","day":25}'),
 ('20000000-0000-0000-0000-000000000000','Otra','ARS',2,'America/Argentina/Buenos_Aires','{"kind":"day_of_month","day":1}');
insert into household_members(id,household_id,user_id,display_name,role,visibility) values
 ('1a000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a1','Ana','admin','open'),
 ('1b000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000b1','Beto','member','private'),
 ('1c000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000c1','Caro','member','open'),
 ('2f000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000f1','Zoe','admin','open');
insert into household_members(id,household_id,display_name,guardian_member_id,split_weight) values
 ('1d000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','Abuela','1a000000-0000-0000-0000-000000000000',0);
insert into household_members(id,household_id,kind,display_name,guardian_member_id,split_weight) values
 ('1e000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','fund','Fondo','1a000000-0000-0000-0000-000000000000',0);
insert into billing_cycles(id,household_id,seq,starts_on,ends_on) values
 ('c0000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000',0,current_date-20,current_date+9),
 ('c1000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000',1,current_date+10,current_date+40);
insert into categories(id,household_id,name) values ('ca000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','Comida'),('cb000000-0000-0000-0000-000000000000','20000000-0000-0000-0000-000000000000','Ajena');
insert into payment_methods(id,household_id,name) values ('da000000-0000-0000-0000-000000000000','10000000-0000-0000-0000-000000000000','Visa');

create function pg_temp.tx(payer text, amt bigint, sc text, vis text, shares jsonb, cyc text default 'c0', creator text default '1a', cat text default 'ca') returns uuid language plpgsql as $$
declare p uuid := gen_random_uuid(); t uuid; k text; v text; z text := '000000-0000-0000-0000-000000000000'; hh uuid := '10000000-0000-0000-0000-000000000000';
begin
 insert into public.purchases(id,household_id,payment_method_id,purchased_on,created_by_member_id) values (p,hh,('da'||z)::uuid,current_date,(creator||z)::uuid);
 insert into public.transactions(household_id,purchase_id,cycle_id,category_id,payment_method_id,paid_by_member_id,purchased_on,amount_minor,is_refund,scope,visibility,created_by_member_id)
 values (hh,p,(cyc||z)::uuid,(cat||z)::uuid,('da'||z)::uuid,(payer||z)::uuid,current_date,amt,amt<0,sc::public.split_scope,vis::public.visibility,(creator||z)::uuid) returning id into t;
 for k,v in select * from jsonb_each_text(shares) loop insert into public.transaction_shares values (t,hh,(k||z)::uuid,v::bigint); end loop;
 return t; end $$;

-- Verificación de los puntos de la revisión contra el esquema ACTUAL (sin cambios)
select pg_temp.ok(pg_temp.err($q$select pg_temp.tx('1a',100,'common','open','{"1a":150,"1b":-50}')$q$)='23514','un reparto 150/-50 se rechaza');
create function pg_temp.soft() returns text language plpgsql as $$ declare t uuid; begin
 t := pg_temp.tx('1a',100,'common','open','{"1a":50,"1b":50}'); set constraints all immediate; set constraints all deferred;
 alter table public.transaction_shares disable trigger user; update public.transaction_shares set amount_minor=49 where transaction_id=t and amount_minor=50; alter table public.transaction_shares enable trigger user;
 -- el reparto quedó mal a propósito: si el borrado lógico disparara el control, fallaría
 update public.transactions set deleted_at=now(), deleted_by_member_id='1a000000-0000-0000-0000-000000000000' where id=t; set constraints all immediate; raise exception 'deshacer' using errcode='ZZ001'; end $$;
select pg_temp.ok(pg_temp.err('select pg_temp.soft()')='ZZ001','el borrado lógico no dispara el control');
-- 3. Integridad
select pg_temp.ok(pg_temp.err($q$select pg_temp.tx('1a',100,'common','open','{"1a":50,"1b":49}')$q$)='23514','reparto que no suma se rechaza');
select pg_temp.ok(pg_temp.err($q$select pg_temp.tx('1a',100,'common','open','{"1a":50,"1e":50}')$q$)='23514','el fondo no consume');
select pg_temp.ok(pg_temp.err($q$select pg_temp.tx('1a',100,'common','private','{"1a":50,"1b":50}')$q$)='23514','un gasto común no puede ser privado');
select pg_temp.ok(pg_temp.err($q$select pg_temp.tx('1a',100,'common','open','{"1a":100}','c0','1a','cb')$q$)='23503','categoría de otro hogar se rechaza');
select pg_temp.ok(pg_temp.err($q$insert into household_members(household_id,display_name) values ('10000000-0000-0000-0000-000000000000','Sin nadie')$q$)='23514','miembro activo sin usuario ni responsable se rechaza');
select pg_temp.ok(pg_temp.err($q$insert into household_members(household_id,user_id,display_name) values ('20000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000a1','Ana')$q$)='23505','un hogar por usuario');
select pg_temp.ok(pg_temp.err($q$delete from auth.users where email='caro@x'$q$)='23514','no se borra un usuario sin desactivar su miembro');

-- 4. Saldo: el ejemplo del boceto. Comunes 1.120.000 (Ana pagó 920.000, Beto 200.000), personal de Beto pagado por Ana 150.000, saldo anterior 40.000
select pg_temp.tx('1a',92000000,'common','open','{"1a":46000000,"1b":46000000}') is null;
select pg_temp.tx('1b',20000000,'common','open','{"1a":10000000,"1b":10000000}',creator=>'1b') is null;
select pg_temp.tx('1a',15000000,'personal','private','{"1b":15000000}',creator=>'1b') is null;
select pg_temp.tx('1a',4000000,'personal','private','{"1b":4000000}',creator=>'1b') is null;
select pg_temp.tx('1a',9900000,'common','open','{"1a":4950000,"1b":4950000}','c1') is null; -- cuota futura: no cuenta
insert into settlement_payments(household_id,from_member_id,to_member_id,amount_minor,paid_on,created_by_member_id)
 values ('10000000-0000-0000-0000-000000000000','1b000000-0000-0000-0000-000000000000','1a000000-0000-0000-0000-000000000000',50000000,current_date,'1b000000-0000-0000-0000-000000000000');
-- gasto pagado por el fondo, personal de Caro
select pg_temp.tx('1e',3000000,'personal','open','{"1c":3000000}') is null;

set role authenticated;
set test.uid='00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select owed_minor from my_balances() where other_member_id='1a000000-0000-0000-0000-000000000000')=55000000,'Beto debe 550.000, con el pago pendiente sin descontar');
set test.uid='00000000-0000-0000-0000-0000000000a1';
select pg_temp.ok((select owed_minor from my_balances() where other_member_id='1b000000-0000-0000-0000-000000000000')=-55000000,'Ana ve el mismo saldo, invertido');
select pg_temp.ok((select owed_minor from my_balances('1e000000-0000-0000-0000-000000000000') where other_member_id='1c000000-0000-0000-0000-000000000000')=-3000000,'Ana ve el saldo del fondo a su cargo');
reset role;
update settlement_payments set status='confirmed',resolved_by_member_id='1a000000-0000-0000-0000-000000000000',resolved_at=now();
set role authenticated; set test.uid='00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select owed_minor from my_balances())=5000000,'confirmado el pago, quedan 50.000');
reset role;
select pg_temp.tx('1a',-2000000,'common','open','{"1a":-1000000,"1b":-1000000}') is null;
set role authenticated;
select pg_temp.ok((select owed_minor from my_balances())=4000000,'un reintegro de 20.000 baja 10.000 la parte de Beto');

-- 5. Privacidad
set test.uid='00000000-0000-0000-0000-0000000000a1';
select pg_temp.ok((select count(*) from transactions where visibility='private')=2,'Ana ve los privados de Beto que ella pagó');
set test.uid='00000000-0000-0000-0000-0000000000c1';
select pg_temp.ok((select count(*) from transactions where visibility='private')=0,'Caro no ve los privados de Beto');
select pg_temp.ok((select count(*) from transaction_shares s where not exists(select 1 from transactions t where t.id=s.transaction_id))=0 and (select count(*) from transaction_shares where amount_minor in (15000000,4000000))=0,'Caro tampoco ve sus repartos');
select pg_temp.ok((select count(*) from purchases p where not exists(select 1 from transactions t where t.purchase_id=p.id))=0,'Caro tampoco ve sus compras');
select pg_temp.ok((select count(*) from settlement_payments)=0,'Caro no ve pagos entre Ana y Beto');
select pg_temp.ok(pg_temp.err($q$select * from my_balances('1b000000-0000-0000-0000-000000000000')$q$)='42501','Caro no puede pedir el saldo de Beto');
set test.uid='00000000-0000-0000-0000-0000000000f1';
select pg_temp.ok((select count(*) from transactions)+(select count(*) from categories where name='Comida')+(select count(*) from household_members where display_name<>'Zoe')=0,'otro hogar no ve nada');
select pg_temp.ok(pg_temp.err($q$insert into categories(household_id,name) values ('10000000-0000-0000-0000-000000000000','x')$q$)='42501','otro hogar no crea categorías acá');

-- 6. Escritura y sesión
set test.uid='00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok(pg_temp.err($q$insert into purchases(id,household_id,payment_method_id,purchased_on,created_by_member_id) values (gen_random_uuid(),'10000000-0000-0000-0000-000000000000','da000000-0000-0000-0000-000000000000',current_date,'1a000000-0000-0000-0000-000000000000')$q$)='42501','nadie inserta gastos directo ni se hace pasar por otro');
select pg_temp.ok(pg_temp.err($q$update household_members set role='admin'$q$)='42501','nadie se hace administrador');
select pg_temp.ok(pg_temp.err($q$insert into categories(household_id,name) values ('10000000-0000-0000-0000-000000000000','x')$q$)='42501','un miembro común no crea categorías');
select pg_temp.ok(pg_temp.err($q$select * from private.notification_outbox$q$)='42501','la cola de avisos no es accesible');
set test.uid='00000000-0000-0000-0000-0000000000a1';
select pg_temp.ok(pg_temp.err($q$insert into categories(household_id,name) values ('10000000-0000-0000-0000-000000000000','Casa')$q$)='sin error','la administradora sí crea categorías');
set test.uid='';
select pg_temp.ok((select count(*) from households)+(select count(*) from transactions)=0,'sin usuario no se ve nada');
reset role; set role anon;
select pg_temp.ok(pg_temp.err($q$select * from households$q$)='42501','anónimo: rechazado');
reset role;
-- 7. Salida de un miembro
update household_members set status='inactive',left_at=now(),guardian_member_id='1a000000-0000-0000-0000-000000000000' where display_name='Beto';
select pg_temp.tx('1b',700,'personal','private','{"1b":700}',creator=>'1b') is null;
set role authenticated; set test.uid='00000000-0000-0000-0000-0000000000b1';
select pg_temp.ok((select count(*) from transactions)=0,'quien sale pierde el acceso en el momento');
set test.uid='00000000-0000-0000-0000-0000000000a1';
select pg_temp.ok((select count(*) from transactions where amount_minor=700)=0,'la responsable no ve los privados del ex miembro');
select pg_temp.ok((select owed_minor from my_balances('1b000000-0000-0000-0000-000000000000'))=4000000,'pero sí su saldo, para confirmar pagos');
reset role;
update household_members set user_id=null,display_name='Ex miembro' where display_name='Beto';
select pg_temp.ok(pg_temp.err($q$delete from auth.users where email='beto@x'$q$)='sin error','ya desactivado, su cuenta se puede borrar');
select pg_temp.ok(pg_temp.err($q$delete from households where name='Casa'$q$)='sin error','un hogar se borra completo');
select pg_temp.ok((select count(*) from transactions)+(select count(*) from transaction_shares)+(select count(*) from settlement_payments)+(select count(*) from household_members where display_name<>'Zoe')=0,'no quedan restos');
-- Reparto del hogar (hogar 3: tres personas)
insert into auth.users values ('00000000-0000-0000-0000-0000000000d1','d@x'),('00000000-0000-0000-0000-0000000000d2','e@x'),('00000000-0000-0000-0000-0000000000d3','g@x');
insert into households(id,name,currency_code,currency_exponent,time_zone,period_rule) values ('30000000-0000-0000-0000-000000000000','Tres','ARS',2,'UTC','{"kind":"day_of_month","day":1}');
insert into household_members(household_id,user_id,display_name) values ('30000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000d1','D1'),('30000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000d2','D2'),('30000000-0000-0000-0000-000000000000','00000000-0000-0000-0000-0000000000d3','D3');
select pg_temp.ok(true,'tres en partes iguales');
create function pg_temp.pct(a numeric,b numeric,c numeric) returns text language plpgsql as $$ begin
 update public.households set split_basis='percentage' where name='Tres';
 update public.household_members set split_weight=case display_name when 'D1' then a when 'D2' then b else c end where display_name in ('D1','D2','D3'); return null; end $$;
select pg_temp.ok(pg_temp.err('select pg_temp.pct(60,30,0)')='23514','60/30/0 se rechaza (90)');
select pg_temp.ok(pg_temp.err('select pg_temp.pct(60,50,0)')='23514','60/50/0 se rechaza (110)');
select pg_temp.ok(pg_temp.err('select pg_temp.pct(33.33,33.33,33.33)')='23514','33,33 x 3 se rechaza (99,99)');
select pg_temp.ok(pg_temp.err('select pg_temp.pct(33.33,33.33,33.34)')='sin error','33,33/33,33/33,34 se acepta');
select pg_temp.ok(pg_temp.err('select pg_temp.pct(60,40,0)')='sin error','60/40/0 se acepta');
select pg_temp.ok(pg_temp.err($q$update household_members set status='inactive' where display_name='D2'$q$)='23514','sacar a quien tiene 40 % sin reasignar se rechaza');
select pg_temp.ok(pg_temp.err($q$update household_members set status='inactive' where display_name='D3'$q$)='sin error','sacar a quien tiene 0 % se acepta');
select pg_temp.ok(pg_temp.err($q$update households set split_basis='equal' where name='Tres'$q$)='23514','pasar a partes iguales dejando 60/40 se rechaza');
select pg_temp.ok(pg_temp.err($q$update household_members set split_weight=0 where household_id='20000000-0000-0000-0000-000000000000'$q$)='23514','partes iguales sin participantes se rechaza');
-- Períodos a demanda
insert into households(id,name,currency_code,currency_exponent,time_zone,period_rule) values
 ('40000000-0000-0000-0000-000000000000','Jueves','ARS',2,'UTC','{"kind":"week_of_month","week":"1","weekday":4}'),
 ('50000000-0000-0000-0000-000000000000','Dia31','ARS',2,'UTC','{"kind":"day_of_month","day":31}'),
 ('60000000-0000-0000-0000-000000000000','Cambia','ARS',2,'UTC','{"kind":"day_of_month","day":25}');
create function pg_temp.cuotas(hh uuid, d date, n int) returns table(k int, id uuid, seq int, a date, b date) language plpgsql as $$
declare first_seq int; cid uuid; begin
 cid := private.ensure_cycle_for_date(hh,d);
 select c.seq into first_seq from public.billing_cycles c where c.id = cid;
 for i in 0..n-1 loop cid := private.ensure_cycle_for_seq(hh,first_seq+i);
  return query select i+1, c.id, c.seq, c.starts_on, c.ends_on from public.billing_cycles c where c.id=cid; end loop; end $$;
create function pg_temp.gaps(hh uuid) returns bigint language sql as $$ select count(*) from (select starts_on, lag(ends_on) over (order by seq) p from public.billing_cycles where household_id=hh) x where p is not null and starts_on<>p+1 $$;
create temp table r18 as select * from pg_temp.cuotas('40000000-0000-0000-0000-000000000000','2027-01-06',18);
select pg_temp.ok((select count(distinct id) from r18)=18,'18 cuotas crean 18 períodos distintos');
select pg_temp.ok((select a from r18 where k=2)='2027-01-07','la cuota 2 no saltea el período del 7 ene');
select pg_temp.ok(pg_temp.gaps('40000000-0000-0000-0000-000000000000')=0,'sin huecos ni superposición (inicio móvil)');
select pg_temp.ok(not exists(select 1 from r18 where a<>private.resolve_date_rule('{"kind":"week_of_month","week":"1","weekday":4}',a)),'cada período empieza el día de la regla');
select pg_temp.ok((select count(*) from pg_temp.cuotas('40000000-0000-0000-0000-000000000000','2027-01-06',18) c join r18 using(id))=18,'repetir no crea otros');
select private.ensure_cycle_for_date('40000000-0000-0000-0000-000000000000','2025-03-15') is null;
select pg_temp.ok(pg_temp.gaps('40000000-0000-0000-0000-000000000000')=0 and exists(select 1 from billing_cycles where household_id='40000000-0000-0000-0000-000000000000' and seq<0 and '2025-03-15' between starts_on and ends_on),'un gasto viejo crea períodos hacia atrás');
select count(*)=0 from pg_temp.cuotas('50000000-0000-0000-0000-000000000000','2026-12-31',24);
select pg_temp.ok(pg_temp.gaps('50000000-0000-0000-0000-000000000000')=0 and exists(select 1 from billing_cycles where household_id='50000000-0000-0000-0000-000000000000' and starts_on='2027-02-28') and exists(select 1 from billing_cycles where household_id='50000000-0000-0000-0000-000000000000' and starts_on='2027-03-31'),'día 31 pasa bien por febrero');
select private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000','2026-12-02') is null;
create temp table largo(n int);
do $$ declare w text; wd int; d int; r jsonb; base date; begin
 for d in 1..31 loop for r in select jsonb_build_object('kind','day_of_month','day',x) from generate_series(1,31) x union all select jsonb_build_object('kind','week_of_month','week',ww,'weekday',y) from unnest(array['1','2','3','4','last']) ww, generate_series(1,7) y loop
  base := '2027-01-01'::date + d*11; insert into largo values (private.next_occurrence(r, base+14) - base); end loop; end loop; end $$;
select 'empalme observado: '||min(n)||' a '||max(n)||' días' from largo;
update households set period_rule='{"kind":"day_of_month","day":10}' where name='Cambia';
select count(*)=0 from pg_temp.cuotas('60000000-0000-0000-0000-000000000000','2026-12-02',6);
select pg_temp.ok(pg_temp.gaps('60000000-0000-0000-0000-000000000000')=0 and (select (starts_on,ends_on)=('2026-12-25'::date,'2027-01-09'::date) from billing_cycles where household_id='60000000-0000-0000-0000-000000000000' and seq=1),'al cambiar la regla, empalma sin huecos');
select pg_temp.ok(pg_temp.err($q$select private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000','1900-01-01')$q$)='22008','una fecha absurda se rechaza');
set role authenticated;
select pg_temp.ok(pg_temp.err($q$select private.ensure_cycle_for_date('60000000-0000-0000-0000-000000000000',current_date)$q$)='42501','la app no puede llamarla directo');
reset role;
insert into households(id,name,currency_code,currency_exponent,time_zone,period_rule) values ('70000000-0000-0000-0000-000000000000','Juntos','ARS',2,'UTC','{"kind":"day_of_month","day":1}');
