import { useEffect, useMemo, useState } from 'react';
import { tasksApi } from '@/services/tasks/tasksApi';
import type { Task, ViewConfig } from '@/types/tasks';
import { shiftedDates, useTasksT } from '../lib';
import { saveTask, type ViewCtx } from './common';
import TimelineChart, { type DragMode, type TimelineItem } from './TimelineChart';

interface Props {
  tasks: Task[];
  ctx: ViewCtx;
  config: ViewConfig;
  onConfigChange: (c: ViewConfig) => void;
  onChanged: () => void;
}

export default function TaskTimeline({ tasks, ctx, config, onConfigChange, onChanged }: Props) {
  const t = useTasksT();
  const [deps, setDeps] = useState<Array<{ from: string; to: string }>>([]);

  const items: TimelineItem[] = useMemo(
    () => tasks.map(x => ({
      id: x.id,
      label: x.title,
      reference: x.reference,
      start: x.start_date,
      due: x.due_date,
      tone: x.status_category === 'done' ? 'done' : x.overdue ? 'overdue' : 'default',
    })),
    [tasks],
  );

  // Linhas de dependência: o detalhe traz as bloqueadoras (só para tarefas bloqueadas/visíveis, até 40).
  useEffect(() => {
    let alive = true;
    const dated = tasks.filter(x => x.start_date || x.due_date);
    const ids = new Set(dated.map(x => x.id));
    const candidates = dated.filter(x => x.blocked).slice(0, 40);
    Promise.all(candidates.map(x => tasksApi.get(x.id).catch(() => null))).then(details => {
      if (!alive) return;
      setDeps(details.flatMap(dt => (dt ? dt.blockers.filter(b => ids.has(b.id)).map(b => ({ from: b.id, to: dt.id })) : [])));
    });
    return () => { alive = false; };
  }, [tasks]);

  const onDragEnd = async (id: string, mode: DragMode, delta: number) => {
    const task = tasks.find(x => x.id === id);
    if (!task) return;
    const changes = shiftedDates(task.start_date, task.due_date, mode, delta, d => d.toISOString());
    if (Object.keys(changes).length === 0) return;
    const r = await saveTask(task, changes, t);
    if (r) onChanged();
  };

  return (
    <TimelineChart
      items={items}
      deps={deps}
      scale={config.scale ?? 'week'}
      onScaleChange={s => onConfigChange({ ...config, scale: s })}
      canEdit={ctx.canEdit}
      onOpen={id => { const task = tasks.find(x => x.id === id); if (task) ctx.openTask(task); }}
      onDragEnd={onDragEnd}
    />
  );
}
