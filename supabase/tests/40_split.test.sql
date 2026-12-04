begin;
select plan(10);
select tests.seed_home();

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-0000000000d1', 'd1@example.test'),
  ('00000000-0000-0000-0000-0000000000d2', 'd2@example.test'),
  ('00000000-0000-0000-0000-0000000000d3', 'd3@example.test');
insert into public.households (id, name, currency_code, currency_exponent, time_zone, period_rule)
values ('30000000-0000-0000-0000-000000000000', 'Tres', 'ARS', 2, 'UTC', '{"kind":"day_of_month","day":1}');
select lives_ok($$select tests.run($q$insert into public.household_members (household_id, user_id, display_name, role) values
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000d1', 'D1', 'admin'),
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000d2', 'D2', 'member'),
  ('30000000-0000-0000-0000-000000000000', '00000000-0000-0000-0000-0000000000d3', 'D3', 'member')$q$)$$, 'tres en partes iguales');

create function pg_temp.pct(a numeric, b numeric, c numeric) returns void language plpgsql as $$
begin
  update public.households set split_basis = 'percentage' where id = '30000000-0000-0000-0000-000000000000';
  update public.household_members set split_weight = case display_name when 'D1' then a when 'D2' then b else c end
   where household_id = '30000000-0000-0000-0000-000000000000';
end $$;
select throws_ok($$select tests.run('select pg_temp.pct(60,30,0)')$$, '23514', null, '60/30/0 se rechaza (90)');
select throws_ok($$select tests.run('select pg_temp.pct(60,50,0)')$$, '23514', null, '60/50/0 se rechaza (110)');
select throws_ok($$select tests.run('select pg_temp.pct(33.33,33.33,33.33)')$$, '23514', null, '33,33 x 3 se rechaza (99,99)');
select lives_ok($$select tests.run('select pg_temp.pct(33.33,33.33,33.34)')$$, '33,33/33,33/33,34 se acepta');
select lives_ok($$select tests.run('select pg_temp.pct(60,40,0)')$$, '60/40/0 se acepta');
select throws_ok($$select tests.run($q$update public.household_members set status='inactive' where display_name='D2'$q$)$$, '23514', null, 'sacar a quien tiene 40 % sin reasignar se rechaza');
select lives_ok($$select tests.run($q$update public.household_members set status='inactive' where display_name='D3'$q$)$$, 'sacar a quien tiene 0 % se acepta');
select throws_ok($$select tests.run($q$update public.households set split_basis='equal' where id='30000000-0000-0000-0000-000000000000'$q$)$$, '23514', null, 'pasar a partes iguales dejando 60/40 se rechaza');
select throws_ok($$select tests.run($q$update public.household_members set split_weight=0 where household_id='20000000-0000-0000-0000-000000000000'$q$)$$, '23514', null, 'partes iguales sin participantes se rechaza');

select * from finish();
rollback;
