import { SearchExpenses } from '@/features/expenses/SearchExpenses';
import { es } from '@/i18n/es';
import { Screen } from '@/ui/controls';
import { ScreenHelp } from '@/features/help/ScreenHelp';

export default function Buscar() {
  return (
    <Screen back title={es.search.title} action={<ScreenHelp id="buscar" />}>
      <SearchExpenses />
    </Screen>
  );
}
