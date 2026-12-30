import { useMemo, useState, type DragEvent } from 'react';
import { toast } from 'sonner';
import { Plus } from '@/components/icons';
import { tasksApi } from '@/services/tasks/tasksApi';
import type { Task, TaskWrite, ViewConfig } from '@/types/tasks';
import { cn } from '@/utils/cn';
import { apiErr, dropChange, groupTasks, useTasksT } from '../lib';
import { AssigneeAvatars, PriorityBadge } from '../shared';
import { saveTask, type ViewCtx } from './common';
import { DueLabel, TaskFlags } from './TaskCells';

interface Props {
  tasks: Task[];
  ctx: ViewCtx;
  config: ViewConfig;
  onChanged: () => void;
}

export default function TaskBoard({ tasks, ctx, config, onChanged }: Props) {
  const t = useTasksT();
  const groupBy = config.group_by ?? 'status';
  const [drag, setDrag] = useState<{ taskId: string; from: string } | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, Partial<Task>>>({});
  const merged = useMemo(() => tasks.map(tk => (local[tk.id] ? { ...tk, ...local[tk.id] } : tk)), [tasks, local]);
  const groups = useMemo(
    () => groupTasks(merged, groupBy, {
      statuses: ctx.space.statuses ?? [], priorities: ctx.space.priorities ?? [], users: ctx.users,
      fields: (ctx.space.fields ?? []).map(f => ({ id: f.id, options: f.options })), noneLabel: t('board.none'),
    }),
    [merged, groupBy, ctx, t],
  );

  const onDrop = async (e: DragEvent, to: string, beforeTaskId?: string) => {
    e.preventDefault();
    e.stopPropagation();
    setOver(null);
    const d = drag;
    setDrag(null);
    if (!d) return;
    const task = merged.find(x => x.id === d.taskId);
    if (!task) return;
    const change = dropChange(task, groupBy, d.from, to);
    const col = groups.find(g => g.key === to);
    // Reordenar dentro da coluna (posição entre irmãs).
    if (!change && beforeTaskId && beforeTaskId !== task.id && col) {
      const target = col.tasks.find(x => x.id === beforeTaskId);
      if (target) {
        try { await tasksApi.reorder(task.id, target.position); onChanged(); } catch (err) { toast.error(apiErr(err).message); }
      }
      return;
    }
    if (!change) return;
    if (groupBy === 'status') {
      const st = ctx.space.statuses?.find(s => s.id === to);
      if (st) setLocal(l => ({ ...l, [task.id]: { status: st, status_category: st.category } }));
    }
    const r = await saveTask(task, change as TaskWrite, t);
    setLocal(l => { const rest = { ...l }; delete rest[task.id]; return rest; });
    if (r) onChanged();
  };

  return (
    <div className="flex min-h-[60vh] gap-3 overflow-x-auto pb-4">
      {groups.map(g => (
        <div
          key={g.key}
          className={cn('flex w-72 shrink-0 flex-col rounded-lg bg-muted/40', over === g.key && 'ring-2 ring-primary/40')}
          onDragOver={e => { e.preventDefault(); setOver(g.key); }}
          onDragLeave={() => setOver(o => (o === g.key ? null : o))}
          onDrop={e => onDrop(e, g.key)}
        >
          <div className="flex items-center gap-2 px-3 py-2">
            {g.color && <span className="size-2 rounded-full" style={{ background: g.color }} />}
            <span className="truncate font-medium text-sm">{g.label}</span>
            <span className="text-muted-foreground text-xs">{g.tasks.length}</span>
            {ctx.canEdit && groupBy === 'status' && (
              <button type="button" className="ms-auto text-muted-foreground hover:text-foreground" aria-label={t('task.new')} onClick={() => ctx.createTask({ status_id: g.key, project_id: ctx.projectId })}>
                <Plus className="size-4" />
              </button>
            )}
          </div>
          <div className="flex flex-1 flex-col gap-2 px-2 pb-2">
            {g.tasks.map(task => (
              <div
                key={`${g.key}-${task.id}`}
                draggable={ctx.canEdit}
                onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; setDrag({ taskId: task.id, from: g.key }); }}
                onDragEnd={() => setDrag(null)}
                onDragOver={e => e.preventDefault()}
                onDrop={e => onDrop(e, g.key, task.id)}
                onClick={() => ctx.openTask(task)}
                className={cn('cursor-pointer rounded-md border bg-card p-2.5 shadow-xs hover:border-ring/40', drag?.taskId === task.id && 'opacity-50')}
              >
                <div className="flex items-center justify-between gap-2 text-muted-foreground text-xs">
                  <span>{task.reference}</span>
                  <TaskFlags task={task} />
                </div>
                <p className="mt-1 line-clamp-3 font-medium text-sm">{task.title}</p>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <AssigneeAvatars users={task.assignees} />
                  {task.priority && <PriorityBadge priority={task.priority} />}
                  <span className="ms-auto"><DueLabel task={task} /></span>
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
