import { format } from 'date-fns';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { AlertTriangle, Calendar, Lock } from '@/components/icons';
import { cn } from '@/utils/cn';
import type { FieldDefinition, Space, Task, TaskUser, TaskWrite } from '@/types/tasks';
import { fromDateInput, parseDate, toDateInput, useTasksT } from '../lib';
import { AssigneeAvatars, OptionPicker, PriorityBadge, StatusPill, priorityOptions, statusOptions, userOptions } from '../shared';

export function DueLabel({ task }: { task: Pick<Task, 'due_date' | 'overdue'> }) {
  const d = parseDate(task.due_date);
  if (!d) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className={cn('inline-flex items-center gap-1 text-xs', task.overdue ? 'font-medium text-destructive-foreground' : 'text-muted-foreground')}>
      <Calendar className="size-3" />
      {format(d, 'dd/MM/yy')}
    </span>
  );
}

export function TaskFlags({ task }: { task: Task }) {
  const t = useTasksT();
  return (
    <span className="inline-flex items-center gap-1">
      {task.blocked && <span title={t('task.blocked')} className="text-warning-foreground"><Lock className="size-3.5" /></span>}
      {task.overdue && <span title={t('task.overdue')} className="text-destructive-foreground"><AlertTriangle className="size-3.5" /></span>}
      {task.subtasks && task.subtasks.total > 0 && (
        <span className="text-muted-foreground text-xs">{task.subtasks.done}/{task.subtasks.total}</span>
      )}
    </span>
  );
}

type Save = (changes: TaskWrite) => void;

export function StatusCell({ task, space, onSave, disabled }: { task: Task; space: Space; onSave: Save; disabled?: boolean }) {
  return (
    <OptionPicker disabled={disabled} options={statusOptions(space.statuses)} value={task.status ? [task.status.id] : []}
      onChange={v => v[0] && v[0] !== task.status?.id && onSave({ status_id: v[0] })} trigger={<StatusPill status={task.status} />} />
  );
}

export function PriorityCell({ task, space, onSave, disabled }: { task: Task; space: Space; onSave: Save; disabled?: boolean }) {
  return (
    <OptionPicker disabled={disabled} allowClear options={priorityOptions(space.priorities)} value={task.priority ? [task.priority.id] : []}
      onChange={v => onSave({ priority_id: v[0] ?? null })} trigger={<PriorityBadge priority={task.priority} />} />
  );
}

export function AssigneesCell({ task, users, onSave, disabled }: { task: Task; users: TaskUser[]; onSave: Save; disabled?: boolean }) {
  return (
    <OptionPicker disabled={disabled} multiple options={userOptions(users)} value={task.assignees.map(a => a.id)}
      onChange={v => onSave({ assignee_ids: v })} trigger={<span className="flex min-h-6 items-center px-1"><AssigneeAvatars users={task.assignees} /></span>} />
  );
}

export function DateCell({ value, onSave, disabled, overdue }: { value: string | null; onSave: (iso: string | null) => void; disabled?: boolean; overdue?: boolean }) {
  return (
    <input
      type="date"
      disabled={disabled}
      className={cn('h-7 w-32 rounded border border-transparent bg-transparent px-1 text-xs hover:border-input focus:border-input', overdue && 'text-destructive-foreground')}
      value={toDateInput(value)}
      onChange={e => onSave(fromDateInput(e.target.value))}
    />
  );
}

/** Valor de campo customizado: leitura + edição pelo tipo. */
export function CustomFieldCell({ field, value, users, onSave, disabled }: { field: FieldDefinition; value: unknown; users: TaskUser[]; onSave: (v: unknown) => void; disabled?: boolean }) {
  const t = useTasksT();
  const opts = (field.options ?? []).map(o => ({ value: o.id, label: o.name, color: o.color }));
  switch (field.field_type) {
    case 'select':
    case 'multi_select': {
      const vals = Array.isArray(value) ? (value as string[]) : value ? [String(value)] : [];
      const multiple = field.field_type === 'multi_select';
      return (
        <OptionPicker disabled={disabled} multiple={multiple} allowClear={!multiple} options={opts} value={vals}
          onChange={v => onSave(multiple ? v : v[0] ?? null)}
          trigger={<span className="flex min-h-6 flex-wrap items-center gap-1 px-1 text-xs">{vals.length ? vals.map(v => {
            const o = opts.find(x => x.value === v);
            return <span key={v} className="rounded px-1.5 py-0.5" style={{ background: o?.color ? `${o.color}33` : 'var(--muted)' }}>{o?.label ?? v}</span>;
          }) : <span className="text-muted-foreground">—</span>}</span>} />
      );
    }
    case 'person': {
      const vals = Array.isArray(value) ? (value as string[]) : value ? [String(value)] : [];
      const sel = users.filter(u => vals.includes(u.id));
      return <OptionPicker disabled={disabled} multiple options={userOptions(users)} value={vals} onChange={v => onSave(v)} trigger={<span className="flex min-h-6 items-center px-1"><AssigneeAvatars users={sel} /></span>} />;
    }
    case 'checkbox':
      return <Checkbox disabled={disabled} checked={value === true} onCheckedChange={c => onSave(c === true)} />;
    case 'date':
      return <DateCell disabled={disabled} value={(value as string) ?? null} onSave={iso => onSave(iso ? iso.slice(0, 10) : null)} />;
    default:
      return (
        <Input
          size="sm"
          disabled={disabled}
          type={field.field_type === 'number' ? 'number' : field.field_type === 'url' ? 'url' : 'text'}
          defaultValue={value == null ? '' : String(value)}
          placeholder={field.field_type === 'url' ? 'https://' : t('common.empty')}
          className="h-7 border-transparent bg-transparent text-xs shadow-none hover:border-input"
          onBlur={e => {
            const raw = e.target.value.trim();
            const next = raw === '' ? null : field.field_type === 'number' ? Number(raw) : raw;
            if (next !== (value ?? null)) onSave(next);
          }}
        />
      );
  }
}
