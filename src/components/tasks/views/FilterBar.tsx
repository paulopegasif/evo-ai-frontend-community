import { useMemo } from 'react';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import { ArrowUpDown, Filter, Layers, Plus, X } from '@/components/icons';
import type { TaskFilter, ViewConfig, ViewType } from '@/types/tasks';
import { STATUS_CATEGORIES } from '@/types/tasks';
import { useTasksT } from '../lib';
import { OptionPicker, priorityOptions, statusOptions, userOptions, type PickerOption } from '../shared';
import type { ViewCtx } from './common';

type Kind = 'set' | 'person' | 'date' | 'text' | 'number' | 'bool';
interface FieldDef { field: string; label: string; kind: Kind; options?: PickerOption[] }

const DATE_OPS = ['overdue', 'today', 'this_week', 'next_days', 'before', 'after', 'empty', 'not_empty'];
const SET_OPS = ['in', 'not_in', 'empty', 'not_empty'];

export function useFilterFields(ctx: ViewCtx): FieldDef[] {
  const t = useTasksT();
  return useMemo(() => {
    const people = [{ value: 'me', label: t('filters.me') }, ...userOptions(ctx.users)];
    const defs: FieldDef[] = [
      { field: 'status', label: t('props.status'), kind: 'set', options: statusOptions(ctx.space.statuses) },
      { field: 'status_category', label: t('props.statusGroup'), kind: 'set', options: STATUS_CATEGORIES.map(c => ({ value: c, label: t(`categories.${c}`) })) },
      { field: 'assignee', label: t('props.assignees'), kind: 'person', options: people },
      { field: 'requester', label: t('props.requester'), kind: 'person', options: people },
      { field: 'created_by', label: t('props.createdBy'), kind: 'person', options: people },
      { field: 'priority', label: t('props.priority'), kind: 'set', options: priorityOptions(ctx.space.priorities) },
      { field: 'due_date', label: t('props.dueDate'), kind: 'date' },
      { field: 'start_date', label: t('props.startDate'), kind: 'date' },
      { field: 'completed_at', label: t('props.completedAt'), kind: 'date' },
      { field: 'title', label: t('props.title'), kind: 'text' },
    ];
    if (!ctx.projectId) defs.splice(6, 0, { field: 'project', label: t('props.project'), kind: 'set', options: ctx.projects.map(p => ({ value: p.id, label: p.name })) });
    for (const f of (ctx.space.fields ?? []).filter(x => x.target === 'task')) {
      const kind: Kind = f.field_type === 'select' || f.field_type === 'multi_select' ? 'set'
        : f.field_type === 'person' ? 'person' : f.field_type === 'date' ? 'date' : f.field_type === 'number' ? 'number'
          : f.field_type === 'checkbox' ? 'bool' : 'text';
      defs.push({ field: `cf:${f.id}`, label: f.name, kind, options: kind === 'person' ? userOptions(ctx.users) : (f.options ?? []).map(o => ({ value: o.id, label: o.name, color: o.color })) });
    }
    return defs;
  }, [ctx.space, ctx.users, ctx.projects, ctx.projectId, t]);
}

function opsFor(def: FieldDef): string[] {
  const cf = def.field.startsWith('cf:');
  if (def.kind === 'date') return cf ? ['before', 'after', 'empty', 'not_empty'] : DATE_OPS;
  if (def.kind === 'number') return ['eq', 'gt', 'lt', 'empty', 'not_empty'];
  if (def.kind === 'bool') return ['eq'];
  if (def.kind === 'text') return cf ? ['contains', 'empty', 'not_empty'] : ['contains'];
  if (cf) return ['contains', 'empty', 'not_empty'];
  if (def.kind === 'person' && def.field === 'assignee') return ['in', 'not_in', 'all', 'empty', 'not_empty'];
  return def.field === 'status_category' ? ['in', 'not_in'] : SET_OPS;
}

function FilterRow({ filter, def, onChange, onRemove }: { filter: TaskFilter; def: FieldDef; onChange: (f: TaskFilter) => void; onRemove: () => void }) {
  const t = useTasksT();
  const ops = opsFor(def);
  const needsValue = !['empty', 'not_empty', 'overdue', 'today', 'this_week'].includes(filter.op);
  const values = Array.isArray(filter.value) ? (filter.value as string[]) : filter.value != null ? [String(filter.value)] : [];
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-sm">
      <span className="min-w-24 font-medium">{def.label}</span>
      <select className="h-7 rounded border bg-background px-1 text-xs" value={filter.op} onChange={e => onChange({ ...filter, op: e.target.value })}>
        {ops.map(op => <option key={op} value={op}>{t(`ops.${op}`)}</option>)}
      </select>
      {needsValue && (def.kind === 'set' || def.kind === 'person') && (
        <OptionPicker
          multiple
          options={def.options ?? []}
          value={values}
          onChange={v => onChange({ ...filter, value: def.field.startsWith('cf:') && filter.op === 'contains' ? v : v })}
          trigger={<span className="h-7 max-w-48 truncate rounded border px-2 py-1 text-xs">{values.length ? values.map(v => def.options?.find(o => o.value === v)?.label ?? v).join(', ') : t('filters.pick')}</span>}
        />
      )}
      {needsValue && def.kind === 'date' && (
        filter.op === 'next_days'
          ? <Input size="sm" type="number" className="w-20" value={String(filter.value ?? 7)} onChange={e => onChange({ ...filter, value: Number(e.target.value) })} />
          : <Input size="sm" type="date" className="w-36" value={String(filter.value ?? '')} onChange={e => onChange({ ...filter, value: e.target.value })} />
      )}
      {needsValue && (def.kind === 'text' || def.kind === 'number') && (
        <Input size="sm" className="w-36" type={def.kind === 'number' ? 'number' : 'text'} value={String(filter.value ?? '')} onChange={e => onChange({ ...filter, value: e.target.value })} />
      )}
      {def.kind === 'bool' && (
        <Checkbox checked={filter.value === true || filter.value === 'true'} onCheckedChange={c => onChange({ ...filter, value: c === true })} />
      )}
      <button type="button" className="text-muted-foreground hover:text-foreground" onClick={onRemove} aria-label={t('common.remove')}><X className="size-3.5" /></button>
    </div>
  );
}

export const SORT_FIELDS = ['position', 'due_date', 'start_date', 'priority', 'status', 'title', 'number', 'created_at', 'updated_at', 'completed_at'];

export default function FilterBar({ ctx, config, onChange, viewType }: { ctx: ViewCtx; config: ViewConfig; onChange: (c: ViewConfig) => void; viewType: ViewType }) {
  const t = useTasksT();
  const defs = useFilterFields(ctx);
  const filters = config.filters ?? [];
  const sort = config.sort ?? [];
  const groupOptions: PickerOption[] = [
    { value: 'status', label: t('props.status') },
    { value: 'assignee', label: t('props.assignees') },
    { value: 'priority', label: t('props.priority') },
    ...(ctx.space.fields ?? []).filter(f => f.target === 'task' && (f.field_type === 'select' || f.field_type === 'multi_select')).map(f => ({ value: `cf:${f.id}`, label: f.name })),
  ];
  const addFilter = (field: string) => {
    const def = defs.find(d => d.field === field)!;
    onChange({ ...config, filters: [...filters, { field, op: opsFor(def)[0]!, value: def.kind === 'date' ? undefined : [] }] });
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Input size="sm" className="w-56" placeholder={t('filters.search')} value={config.q ?? ''} onChange={e => onChange({ ...config, q: e.target.value })} />
      <Popover>
        <PopoverTrigger render={<Button size="sm" variant={filters.length ? 'secondary' : 'ghost'} />}>
          <Filter /> {t('filters.filter')}{filters.length ? ` (${filters.length})` : ''}
        </PopoverTrigger>
        <PopoverPopup align="start" className="w-[34rem] max-w-[90vw]">
          <div className="flex flex-col gap-2">
            {filters.length === 0 && <p className="text-muted-foreground text-sm">{t('filters.empty')}</p>}
            {filters.map((f, i) => {
              const def = defs.find(d => d.field === f.field);
              if (!def) return null;
              return (
                <FilterRow key={`${f.field}-${i}`} filter={f} def={def}
                  onChange={nf => onChange({ ...config, filters: filters.map((x, j) => (j === i ? nf : x)) })}
                  onRemove={() => onChange({ ...config, filters: filters.filter((_, j) => j !== i) })} />
              );
            })}
            <OptionPicker options={defs.map(d => ({ value: d.field, label: d.label }))} value={[]} onChange={v => v[0] && addFilter(v[0])}
              trigger={<span className="flex items-center gap-1 px-1 py-1 text-primary text-sm"><Plus className="size-3.5" />{t('filters.add')}</span>} />
            <label className="flex items-center gap-2 border-t pt-2 text-sm">
              <Checkbox checked={!!config.include_subtasks} onCheckedChange={c => onChange({ ...config, include_subtasks: c === true })} />
              {t('filters.includeSubtasks')}
            </label>
          </div>
        </PopoverPopup>
      </Popover>
      <Popover>
        <PopoverTrigger render={<Button size="sm" variant={sort.length ? 'secondary' : 'ghost'} />}>
          <ArrowUpDown /> {t('filters.sort')}
        </PopoverTrigger>
        <PopoverPopup align="start" className="w-80">
          <div className="flex flex-col gap-2">
            {sort.map((s, i) => (
              <div key={i} className="flex items-center gap-1.5">
                <select className="h-7 flex-1 rounded border bg-background px-1 text-xs" value={s.field} onChange={e => onChange({ ...config, sort: sort.map((x, j) => (j === i ? { ...x, field: e.target.value } : x)) })}>
                  {SORT_FIELDS.map(f => <option key={f} value={f}>{t(`sortFields.${f}`)}</option>)}
                </select>
                <select className="h-7 rounded border bg-background px-1 text-xs" value={s.dir} onChange={e => onChange({ ...config, sort: sort.map((x, j) => (j === i ? { ...x, dir: e.target.value as 'asc' | 'desc' } : x)) })}>
                  <option value="asc">{t('filters.asc')}</option>
                  <option value="desc">{t('filters.desc')}</option>
                </select>
                <button type="button" onClick={() => onChange({ ...config, sort: sort.filter((_, j) => j !== i) })}><X className="size-3.5" /></button>
              </div>
            ))}
            <button type="button" className="flex items-center gap-1 text-primary text-sm" onClick={() => onChange({ ...config, sort: [...sort, { field: 'due_date', dir: 'asc' }] })}>
              <Plus className="size-3.5" />{t('filters.addSort')}
            </button>
          </div>
        </PopoverPopup>
      </Popover>
      {viewType === 'board' && (
        <OptionPicker options={groupOptions} value={[config.group_by ?? 'status']} onChange={v => onChange({ ...config, group_by: v[0] ?? 'status' })}
          trigger={<span className="flex h-8 items-center gap-1.5 px-2 text-sm"><Layers className="size-4" />{t('filters.groupBy')}: {groupOptions.find(g => g.value === (config.group_by ?? 'status'))?.label}</span>} />
      )}
    </div>
  );
}
