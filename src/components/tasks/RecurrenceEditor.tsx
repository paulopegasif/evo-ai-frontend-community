import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import type { RecurrenceRule } from '@/types/tasks';
import { useTasksT } from './lib';

const WEEKDAYS = [0, 1, 2, 3, 4, 5, 6];

/** Editor da regra de recorrência (Tasks::RecurrenceRule). */
export default function RecurrenceEditor({ value, onChange, disabled }: { value: RecurrenceRule | null; onChange: (r: RecurrenceRule | null) => void; disabled?: boolean }) {
  const t = useTasksT();
  const rule = value;
  const set = (patch: Partial<RecurrenceRule>) => onChange({ ...(rule ?? { freq: 'weekly', interval: 1 }), ...patch });
  const monthlyMode = rule?.by_setpos ? 'setpos' : 'monthday';
  return (
    <div className="flex flex-col gap-2 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <select disabled={disabled} className="h-8 rounded border bg-background px-2" value={rule?.freq ?? ''} onChange={e => onChange(e.target.value ? { freq: e.target.value as RecurrenceRule['freq'], interval: rule?.interval ?? 1 } : null)}>
          <option value="">{t('recurrence.none')}</option>
          <option value="daily">{t('recurrence.daily')}</option>
          <option value="weekly">{t('recurrence.weekly')}</option>
          <option value="monthly">{t('recurrence.monthly')}</option>
        </select>
        {rule && (
          <>
            <span>{t('recurrence.every')}</span>
            <Input disabled={disabled} size="sm" type="number" min={1} className="w-16" value={rule.interval ?? 1} onChange={e => set({ interval: Math.max(1, Number(e.target.value) || 1) })} />
            <span>{t(`recurrence.unit.${rule.freq}`)}</span>
          </>
        )}
      </div>
      {rule?.freq === 'weekly' && (
        <div className="flex flex-wrap gap-2">
          {WEEKDAYS.map(d => (
            <label key={d} className="flex items-center gap-1">
              <Checkbox disabled={disabled} checked={rule.by_weekday?.includes(d) ?? false}
                onCheckedChange={c => set({ by_weekday: c ? [...(rule.by_weekday ?? []), d].sort() : (rule.by_weekday ?? []).filter(x => x !== d) })} />
              {t(`weekdays.${d}`)}
            </label>
          ))}
        </div>
      )}
      {rule?.freq === 'monthly' && (
        <div className="flex flex-wrap items-center gap-2">
          <select disabled={disabled} className="h-8 rounded border bg-background px-2" value={monthlyMode}
            onChange={e => set(e.target.value === 'setpos' ? { by_monthday: undefined, by_setpos: 1, by_weekday: [1] } : { by_setpos: undefined, by_weekday: undefined, by_monthday: 1 })}>
            <option value="monthday">{t('recurrence.onDay')}</option>
            <option value="setpos">{t('recurrence.onNth')}</option>
          </select>
          {monthlyMode === 'monthday' ? (
            <Input disabled={disabled} size="sm" type="number" min={1} max={31} className="w-16" value={rule.by_monthday ?? ''} onChange={e => set({ by_monthday: Number(e.target.value) || undefined })} />
          ) : (
            <>
              <select disabled={disabled} className="h-8 rounded border bg-background px-2" value={rule.by_setpos} onChange={e => set({ by_setpos: Number(e.target.value) })}>
                {[1, 2, 3, 4, -1].map(p => <option key={p} value={p}>{t(`recurrence.pos.${p}`)}</option>)}
              </select>
              <select disabled={disabled} className="h-8 rounded border bg-background px-2" value={rule.by_weekday?.[0] ?? 1} onChange={e => set({ by_weekday: [Number(e.target.value)] })}>
                {WEEKDAYS.map(d => <option key={d} value={d}>{t(`weekdays.${d}`)}</option>)}
              </select>
            </>
          )}
        </div>
      )}
      {rule && (
        <label className="flex items-center gap-2">
          {t('recurrence.until')}
          <Input disabled={disabled} size="sm" type="date" className="w-40" value={rule.until ?? ''} onChange={e => set({ until: e.target.value || undefined })} />
        </label>
      )}
    </div>
  );
}
