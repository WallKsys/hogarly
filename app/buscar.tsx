import { SearchExpenses } from '@/features/expenses/SearchExpenses';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';

export default function Buscar() {
  return (
    <Screen back title={es.search.title}>
      <SearchExpenses />
    </Screen>
  );
}
