import { useState, type KeyboardEvent } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { ChevronDown, ChevronRight, Columns3, Plus } from '@/components/icons';
import { tasksApi } from '@/services/tasks/tasksApi';
import type { Task, TaskWrite, ViewConfig } from '@/types/tasks';
import { cn } from '@/utils/cn';
import { apiErr, useTasksT } from '../lib';
import { OptionPicker, priorityOptions, statusOptions, userOptions } from '../shared';
import { saveTask, type ViewCtx } from './common';
import { AssigneesCell, CustomFieldCell, DateCell, PriorityCell, StatusCell, TaskFlags } from './TaskCells';

const BASE_COLUMNS = ['status', 'assignees', 'priority', 'due_date', 'start_date', 'project', 'estimate_hours'];

interface Props {
  tasks: Task[];
  ctx: ViewCtx;
  config: ViewConfig;
  onConfigChange: (c: ViewConfig) => void;
  onChanged: () => void;
}

export default function TaskTable({ tasks, ctx, config, onConfigChange, onChanged }: Props) {
  const t = useTasksT();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [expanded, setExpanded] = useState<Record<string, Task[] | 'loading'>>({});
  const [quickTitle, setQuickTitle] = useState('');
  const fields = (ctx.space.fields ?? []).filter(f => f.target === 'task');
  const allColumns = [...BASE_COLUMNS.filter(c => !(ctx.projectId && c === 'project')), ...fields.map(f => `cf:${f.id}`)];
  const columns = config.columns?.length ? config.columns.filter(c => allColumns.includes(c)) : BASE_COLUMNS.slice(0, 5);
  const colLabel = (c: string) => (c.startsWith('cf:') ? fields.find(f => `cf:${f.id}` === c)?.name ?? c : t(`props.${c === 'assignees' ? 'assignees' : c.replace(/_([a-z])/g, (_, l) => l.toUpperCase())}`));

  const save = async (task: Task, changes: TaskWrite) => {
    const r = await saveTask(task, changes, t);
    if (r) onChanged();
  };

  const toggleExpand = async (task: Task) => {
    if (expanded[task.id]) {
      const rest = { ...expanded };
      delete rest[task.id];
      setExpanded(rest);
      return;
    }
    setExpanded(e => ({ ...e, [task.id]: 'loading' }));
    try {
      const subs = await tasksApi.subtasks(task.id);
      setExpanded(e => ({ ...e, [task.id]: subs }));
    } catch {
      setExpanded(e => ({ ...e, [task.id]: [] }));
    }
  };

  const quickCreate = async (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || !quickTitle.trim()) return;
    try {
      await tasksApi.create({ space_id: ctx.space.id, title: quickTitle.trim(), project_id: ctx.projectId });
      setQuickTitle('');
      onChanged();
    } catch (err) {
      toast.error(apiErr(err, t('common.saveError')).message);
    }
  };

  const bulk = async (changes: Record<string, unknown>) => {
    try {
      const r = await tasksApi.bulk([...selected], changes);
      if (r.errors.length) toast.warning(t('bulk.partial', { ok: r.updated.length, failed: r.errors.length }));
      else toast.success(t('bulk.done', { count: r.updated.length }));
      setSelected(new Set());
      onChanged();
    } catch (err) {
      toast.error(apiErr(err, t('common.saveError')).message);
    }
  };

  const renderCell = (task: Task, c: string) => {
    const dis = !ctx.canEdit;
    switch (c) {
      case 'status': return <StatusCell task={task} space={ctx.space} onSave={ch => save(task, ch)} />;
      case 'assignees': return <AssigneesCell task={task} users={ctx.users} disabled={dis} onSave={ch => save(task, ch)} />;
      case 'priority': return <PriorityCell task={task} space={ctx.space} disabled={dis} onSave={ch => save(task, ch)} />;
      case 'due_date': return <DateCell value={task.due_date} overdue={task.overdue} disabled={dis} onSave={v => save(task, { due_date: v })} />;
      case 'start_date': return <DateCell value={task.start_date} disabled={dis} onSave={v => save(task, { start_date: v })} />;
      case 'estimate_hours':
        return <Input size="sm" type="number" disabled={dis} defaultValue={task.estimate_hours ?? ''} className="h-7 w-20 border-transparent bg-transparent text-xs shadow-none hover:border-input"
          onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== task.estimate_hours) save(task, { estimate_hours: v }); }} />;
      case 'project':
        return <OptionPicker disabled={dis || !!task.parent_task_id} allowClear options={ctx.projects.map(p => ({ value: p.id, label: p.name }))} value={task.project_id ? [task.project_id] : []}
          onChange={async v => { try { await tasksApi.move(task.id, { project_id: v[0] ?? null }); onChanged(); } catch (err) { toast.error(apiErr(err).message); } }}
          trigger={<span className="px-1 text-xs">{ctx.projects.find(p => p.id === task.project_id)?.name ?? '—'}</span>} />;
      default: {
        const f = fields.find(x => `cf:${x.id}` === c);
        return f ? <CustomFieldCell field={f} value={task.custom_fields?.[f.id]} users={ctx.users} disabled={dis} onSave={v => save(task, { custom_fields: { ...task.custom_fields, [f.id]: v } })} /> : null;
      }
    }
  };

  const renderRow = (task: Task, level = 0): React.ReactNode => {
    const sub = expanded[task.id];
    const hasSubs = (task.subtasks?.total ?? 0) > 0;
    return [
      <tr key={task.id} className={cn('group border-b hover:bg-accent/30', selected.has(task.id) && 'bg-accent/40')}>
        <td className="w-8 px-2">
          {level === 0 && <Checkbox checked={selected.has(task.id)} onCheckedChange={c => setSelected(s => { const n = new Set(s); if (c) n.add(task.id); else n.delete(task.id); return n; })} />}
        </td>
        <td className="whitespace-nowrap px-2 text-muted-foreground text-xs">{task.reference}</td>
        <td className="min-w-64 px-2 py-1.5">
          <div className="flex items-center gap-1" style={{ paddingInlineStart: level * 16 }}>
            <button type="button" className={cn('size-4 text-muted-foreground', !hasSubs && 'invisible')} onClick={() => toggleExpand(task)} aria-label={t('task.subtasks')}>
              {sub ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
            </button>
            <button type="button" className="truncate text-start font-medium hover:underline" onClick={() => ctx.openTask(task)}>{task.title}</button>
            <TaskFlags task={task} />
          </div>
        </td>
        {columns.map(c => <td key={c} className="px-2 py-1">{renderCell(task, c)}</td>)}
      </tr>,
      ...(sub === 'loading' ? [<tr key={`${task.id}-l`}><td /><td /><td className="px-2 py-1 text-muted-foreground text-xs">{t('common.loading')}</td></tr>] : []),
      ...(Array.isArray(sub) ? sub.map(s => renderRow(s, level + 1)) : []),
    ];
  };

  return (
    <div className="flex flex-col gap-2">
      {selected.size > 0 && (
        <div className="flex flex-wrap items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm">
          <span className="font-medium">{t('bulk.selected', { count: selected.size })}</span>
          <OptionPicker options={statusOptions(ctx.space.statuses)} value={[]} onChange={v => v[0] && bulk({ status_id: v[0] })} trigger={<span className="rounded border px-2 py-1">{t('props.status')}</span>} />
          <OptionPicker options={priorityOptions(ctx.space.priorities)} value={[]} onChange={v => v[0] && bulk({ priority_id: v[0] })} trigger={<span className="rounded border px-2 py-1">{t('props.priority')}</span>} />
          <OptionPicker multiple options={userOptions(ctx.users)} value={[]} onChange={v => bulk({ assignee_ids: v })} trigger={<span className="rounded border px-2 py-1">{t('props.assignees')}</span>} />
          {!ctx.projectId && <OptionPicker allowClear options={ctx.projects.map(p => ({ value: p.id, label: p.name }))} value={[]} onChange={v => bulk({ project_id: v[0] ?? null })} trigger={<span className="rounded border px-2 py-1">{t('props.project')}</span>} />}
          <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())}>{t('common.cancel')}</Button>
        </div>
      )}
      <div className="overflow-x-auto rounded-lg border">
        <table className="w-full text-sm">
          <thead className="bg-muted/40 text-muted-foreground text-xs">
            <tr>
              <th className="w-8 px-2">
                <Checkbox checked={tasks.length > 0 && selected.size === tasks.length} onCheckedChange={c => setSelected(c ? new Set(tasks.map(x => x.id)) : new Set())} />
              </th>
              <th className="px-2 py-2 text-start font-medium">{t('props.id')}</th>
              <th className="px-2 py-2 text-start font-medium">{t('props.title')}</th>
              {columns.map(c => <th key={c} className="whitespace-nowrap px-2 py-2 text-start font-medium">{colLabel(c)}</th>)}
              <th className="w-8 px-1">
                <OptionPicker multiple options={allColumns.map(c => ({ value: c, label: colLabel(c) }))} value={columns}
                  onChange={v => onConfigChange({ ...config, columns: allColumns.filter(c => v.includes(c)) })}
                  trigger={<span className="p-1" title={t('table.columns')}><Columns3 className="size-4" /></span>} />
              </th>
            </tr>
          </thead>
          <tbody>
            {tasks.map(task => renderRow(task))}
            {ctx.canEdit && (
              <tr>
                <td />
                <td className="px-2"><Plus className="size-3.5 text-muted-foreground" /></td>
                <td colSpan={columns.length + 2} className="px-2 py-1">
                  <Input size="sm" className="border-transparent shadow-none" placeholder={t('table.quickCreate')} value={quickTitle} onChange={e => setQuickTitle(e.target.value)} onKeyDown={quickCreate} />
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
