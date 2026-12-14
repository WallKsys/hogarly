import { useRouter } from 'expo-router';
import { useState } from 'react';
import type { Member } from '@/domain/permissions';
import { addUnconnectedMember, enableFund } from '@/features/members/api';
import { useMembers } from '@/features/members/useMembers';
import { es } from '@/i18n/es';
import { errorText } from '@/lib/api';
import { Button, Card, ErrorText, Field, Group, InfoRow, Initial, LinkButton, Row, Screen } from '@/ui/controls';
import { QueryStatus } from '@/ui/QueryStatus';
import { useSave } from '@/ui/useSave';
import { ScreenHelp } from '@/features/help/ScreenHelp';

function detail(member: Member, all: Member[]): string {
  if (member.userId) return member.role === 'admin' ? es.members.admin : es.members.member;
  const guardian = es.members.guardedBy(all.find((m) => m.id === member.guardianId)?.name ?? '');
  return member.kind === 'fund' ? `${es.members.fund} · ${guardian}` : guardian;
}

export default function MembersScreen() {
  const router = useRouter();
  const { query, me, isAdmin } = useMembers();
  const [name, setName] = useState('');
  const add = useSave(addUnconnectedMember, () => setName(''));
  const fund = useSave(enableFund);
  const members = query.data?.members;
  if (!members || !me) return <Screen back title={es.members.title} action={<ScreenHelp id="miembros" />}><QueryStatus query={query} /></Screen>;

  return (
    <Screen back title={es.members.title} action={<ScreenHelp id="miembros" />}>
      <Group>
        {members.map((member) =>
          isAdmin ? (
            <Row
              key={member.id} label={member.name} detail={detail(member, members)} leading={<Initial name={member.name} />}
              onPress={() => router.push(`/configuracion/miembro/${member.id}`)}
            />
          ) : (
            <InfoRow key={member.id} label={member.name} detail={detail(member, members)} leading={<Initial name={member.name} />} />
          ),
        )}
      </Group>
      {isAdmin && (
        <Card>
          <Field label={es.members.newName} value={name} onChangeText={setName} maxLength={40} />
          <Button label={es.onboarding.addMember} disabled={add.isPending || !name.trim()} onPress={() => add.mutate({ name, guardianId: me.id })} />
          {!members.some((m) => m.kind === 'fund') && (
            <LinkButton label={es.members.enableFund} disabled={fund.isPending} onPress={() => fund.mutate({ name: es.members.fund, guardianId: me.id })} />
          )}
          <ErrorText>{errorText(add.error ?? fund.error)}</ErrorText>
        </Card>
      )}
    </Screen>
  );
}
