import { View } from 'react-native';
import { nextOccurrence, type DateRule, type LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Chips, Help } from '@/ui/controls';

type Week = Extract<DateRule, { kind: 'week_of_month' }>['week'];
type Weekday = Extract<DateRule, { kind: 'week_of_month' }>['weekday'];

const KINDS = [
  { value: 'day_of_month', label: es.dateRule.dayOfMonth },
  { value: 'week_of_month', label: es.dateRule.weekOfMonth },
] as const;
const DAYS = Array.from({ length: 31 }, (_, i) => ({ value: i + 1, label: String(i + 1) }));
const WEEKS = (['1', '2', '3', '4', 'last'] as const).map((value) => ({ value, label: es.dateRule.weeks[value] }));
const WEEKDAYS = es.dateRule.weekdays.map((label, i) => ({ value: (i + 1) as Weekday, label }));

export function defaultRule(kind: DateRule['kind']): DateRule {
  return kind === 'day_of_month'
    ? { kind, day: es.defaults.periodDay }
    : { kind, week: es.defaults.periodWeek, weekday: es.defaults.periodWeekday };
}

function nextThree(rule: DateRule, today: LocalDate): LocalDate[] {
  const first = nextOccurrence(rule, today);
  const second = nextOccurrence(rule, first);
  return [first, second, nextOccurrence(rule, second)];
}

export function DateRulePicker({ value, today, onChange }: {
  value: DateRule;
  today: LocalDate;
  onChange: (rule: DateRule) => void;
}) {
  return (
    <View style={{ gap: 16 }}>
      <Chips<DateRule['kind']>
        label={es.dateRule.kind}
        options={KINDS}
        value={value.kind}
        onChange={(kind) => kind !== value.kind && onChange(defaultRule(kind))}
      />
      {value.kind === 'day_of_month' ? (
        <>
          <Chips label={es.dateRule.day} options={DAYS} value={value.day} onChange={(day) => onChange({ ...value, day })} />
          {value.day > 28 && <Help>{es.dateRule.shortMonth}</Help>}
        </>
      ) : (
        <>
          <Chips<Week> label={es.dateRule.week} options={WEEKS} value={value.week} onChange={(week) => onChange({ ...value, week })} />
          <Chips<Weekday> label={es.dateRule.day} options={WEEKDAYS} value={value.weekday} onChange={(weekday) => onChange({ ...value, weekday })} />
        </>
      )}
      <Help>{`${es.dateRule.next} ${nextThree(value, today).map(formatDate).join(' · ')}`}</Help>
    </View>
  );
}
