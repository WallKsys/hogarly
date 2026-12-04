// Aceptar a la vez, con transacciones de verdad: dos pedidos con la misma invitación (dos toques,
// dos celulares) no hacen entrar dos veces.
import { toFailure } from '../errors.ts';
import { as, newHome, newUser, owner, run, waiting, whileLocked } from '../test/commit.ts';

test('dos aceptaciones de la misma invitación a la vez: entra una sola', async () => {
  const home = await newHome({ withCycle: false });
  const dani = await newUser();
  const email = `${dani}@example.test`;
  await owner`insert into auth.identities (provider_id, user_id, provider, identity_data)
              values (${`google-${dani}`}, ${dani}, 'google', ${owner.json({ sub: `google-${dani}`, email, email_verified: true })})`;
  const [invitation] = await owner`
    insert into public.household_invitations (household_id, email, created_by_member_id)
    select ${home.id}, ${email}, id from public.household_members where user_id = ${home.ana} returning id`;
  const accept = () => as(dani, (ctx) => run(ctx, 'acceptInvitation', { invitationId: invitation!.id })).then(
    (result) => ({ result }),
    (e: unknown) => toFailure(e).error,
  );
  let both: Promise<unknown[]> = Promise.resolve([]);
  await whileLocked(home.id, async () => {
    both = Promise.all([accept(), accept()]);
    await waiting(2);
  });
  const results = await both;
  expect(results).toContainEqual({ result: { householdId: home.id } });
  expect(results).toContainEqual({ key: 'not_found' });
  const [joined] = await owner`select count(*)::int as n from public.household_members where user_id = ${dani}`;
  expect(joined!.n).toBe(1);
});
