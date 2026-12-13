import { View } from 'react-native';
import { nextOccurrence, type AnyDateRule, type DateRule, type LocalDate } from '@/domain/dateRule';
import { es } from '@/i18n/es';
import { formatDate } from '@/i18n/format';
import { Chips, Help } from '@/ui/controls';
import { InfoButton } from '@/ui/InfoButton';

type Week = Extract<DateRule, { kind: 'week_of_month' }>['week'];
type Weekday = Extract<DateRule, { kind: 'week_of_month' }>['weekday'];

const KINDS = [
  { value: 'day_of_month', label: es.dateRule.dayOfMonth },
  { value: 'week_of_month', label: es.dateRule.weekOfMonth },
] as const;
const ANY_KINDS = [...KINDS, { value: 'manual', label: es.dateRule.manual }] as const;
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

function RuleFields({ value, today, nextLabel, onChange }: {
  value: DateRule;
  today: LocalDate;
  nextLabel: string;
  onChange: (rule: DateRule) => void;
}) {
  return (
    <>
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
      <Help>{`${nextLabel} ${nextThree(value, today).map(formatDate).join(' · ')}`}</Help>
    </>
  );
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
      <RuleFields value={value} today={today} nextLabel={es.dateRule.next} onChange={onChange} />
    </View>
  );
}

/** Para cierres y vencimientos: suma la opción "A mano". */
export function StatementRulePicker({ label, value, today, onChange }: {
  label: string;
  value: AnyDateRule | null;
  today: LocalDate;
  onChange: (rule: AnyDateRule) => void;
}) {
  return (
    <View style={{ gap: 16 }}>
      <Chips<AnyDateRule['kind']>
        label={label}
        options={ANY_KINDS}
        value={value?.kind ?? null}
        onChange={(kind) => kind !== value?.kind && onChange(kind === 'manual' ? { kind } : defaultRule(kind))}
        {...(value?.kind === 'manual' && { info: <InfoButton title={es.info.manual} text={es.dateRule.manualHelp} /> })}
      />
      {value && value.kind !== 'manual' && <RuleFields value={value} today={today} nextLabel={es.dateRule.nextDates} onChange={onChange} />}
    </View>
  );
}
