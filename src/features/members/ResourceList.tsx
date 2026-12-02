import type { Resource } from '@/features/members/api';
import { es } from '@/i18n/es';
import { ErrorText, InfoRow, Label } from '@/ui/controls';

/** Lo que se archiva cuando alguien sale. */
export function ResourceList({ resources }: { resources: Resource[] }) {
  if (resources.length === 0) return null;
  return (
    <>
      <Label>{es.members.archived}</Label>
      {resources.map((resource) => <InfoRow key={resource.id} label={resource.name} />)}
      {resources.flatMap((r) => r.usedBy).length > 0 && (
        <ErrorText>{es.members.usedBy([...new Set(resources.flatMap((r) => r.usedBy))].join(', '))}</ErrorText>
      )}
    </>
  );
}
