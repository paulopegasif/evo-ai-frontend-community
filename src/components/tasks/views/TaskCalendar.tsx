import { useMemo, useState, type DragEvent } from 'react';
import {
  addMonths, addWeeks, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameDay, isSameMonth, isToday,
  startOfDay, startOfMonth, startOfWeek,
} from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Button } from '@/components/ui/button';
import { ChevronLeft, ChevronRight } from '@/components/icons';
import type { Task, ViewConfig } from '@/types/tasks';
import { cn } from '@/utils/cn';
import { parseDate, shiftDates, useTasksT } from '../lib';
import { saveTask, type ViewCtx } from './common';

interface Props {
  tasks: Task[];
  ctx: ViewCtx;
  config: ViewConfig;
  onConfigChange: (c: ViewConfig) => void;
  onChanged: () => void;
}

export default function TaskCalendar({ tasks, ctx, config, onConfigChange, onChanged }: Props) {
  const t = useTasksT();
  const mode = config.mode ?? 'month';
  const [cursor, setCursor] = useState(() => new Date());
  const [dragId, setDragId] = useState<string | null>(null);
  const days = useMemo(() => {
    const from = mode === 'month' ? startOfWeek(startOfMonth(cursor), { weekStartsOn: 0 }) : startOfWeek(cursor, { weekStartsOn: 0 });
    const to = mode === 'month' ? endOfWeek(endOfMonth(cursor), { weekStartsOn: 0 }) : endOfWeek(cursor, { weekStartsOn: 0 });
    return eachDayOfInterval({ start: from, end: to });
  }, [cursor, mode]);
  const dated = tasks.filter(x => x.due_date || x.start_date);
  const undated = tasks.filter(x => !x.due_date && !x.start_date);
  const tasksOn = (day: Date) =>
    dated.filter(x => {
      const s = startOfDay(parseDate(x.start_date) ?? parseDate(x.due_date)!);
      const e = startOfDay(parseDate(x.due_date) ?? s);
      const d = startOfDay(day);
      return d >= s && d <= e;
    });

  const onDrop = async (e: DragEvent, day: Date) => {
    e.preventDefault();
    const task = tasks.find(x => x.id === dragId);
    setDragId(null);
    if (!task) return;
    const changes = shiftDates(task, new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12));
    if (isSameDay(parseDate(task.start_date) ?? parseDate(task.due_date) ?? new Date(0), day)) return;
    const r = await saveTask(task, changes, t);
    if (r) onChanged();
  };

  const step = (n: number) => setCursor(c => (mode === 'month' ? addMonths(c, n) : addWeeks(c, n)));

  return (
    <div className="flex gap-3">
      <div className="min-w-0 flex-1">
        <div className="mb-2 flex items-center gap-2">
          <Button size="icon-sm" variant="ghost" onClick={() => step(-1)} aria-label={t('calendar.prev')}><ChevronLeft /></Button>
          <Button size="sm" variant="outline" onClick={() => setCursor(new Date())}>{t('calendar.today')}</Button>
          <Button size="icon-sm" variant="ghost" onClick={() => step(1)} aria-label={t('calendar.next')}><ChevronRight /></Button>
          <span className="font-medium capitalize">{format(cursor, mode === 'month' ? 'MMMM yyyy' : "'Semana de' dd MMM", { locale: ptBR })}</span>
          <div className="ms-auto flex rounded-md border p-0.5">
            {(['month', 'week'] as const).map(m => (
              <button key={m} type="button" onClick={() => onConfigChange({ ...config, mode: m })} className={cn('rounded px-2 py-0.5 text-xs', mode === m && 'bg-accent font-medium')}>
                {t(`calendar.${m}`)}
              </button>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-7 border-s border-t text-xs">
          {days.slice(0, 7).map(d => (
            <div key={`h${d.toISOString()}`} className="border-e border-b bg-muted/40 px-2 py-1 text-muted-foreground capitalize">{format(d, 'EEE', { locale: ptBR })}</div>
          ))}
          {days.map(day => (
            <div
              key={day.toISOString()}
              onDragOver={e => e.preventDefault()}
              onDrop={e => onDrop(e, day)}
              onClick={e => { if (e.target === e.currentTarget && ctx.canEdit) ctx.createTask({ due_date: new Date(day.getFullYear(), day.getMonth(), day.getDate(), 12).toISOString(), project_id: ctx.projectId }); }}
              className={cn('flex flex-col gap-1 border-e border-b p-1', mode === 'month' ? 'min-h-24' : 'min-h-80', mode === 'month' && !isSameMonth(day, cursor) && 'bg-muted/20 text-muted-foreground')}
            >
              <span className={cn('pointer-events-none self-end rounded-full px-1.5', isToday(day) && 'bg-primary text-primary-foreground')}>{format(day, 'd')}</span>
              {tasksOn(day).slice(0, mode === 'month' ? 4 : 20).map(task => (
                <button
                  key={task.id}
                  type="button"
                  draggable={ctx.canEdit}
                  onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); setDragId(task.id); }}
                  onClick={() => ctx.openTask(task)}
                  className={cn('truncate rounded px-1.5 py-0.5 text-start', task.status_category === 'done' ? 'bg-success/10 line-through' : task.overdue ? 'bg-destructive/10' : 'bg-primary/10')}
                  title={task.title}
                >
                  {task.title}
                </button>
              ))}
              {mode === 'month' && tasksOn(day).length > 4 && <span className="text-muted-foreground">+{tasksOn(day).length - 4}</span>}
            </div>
          ))}
        </div>
      </div>
      <aside className="hidden w-56 shrink-0 lg:block">
        <h3 className="mb-2 font-medium text-sm">{t('calendar.noDate')} ({undated.length})</h3>
        <div className="flex max-h-[70vh] flex-col gap-1 overflow-y-auto">
          {undated.map(task => (
            <button key={task.id} type="button" draggable={ctx.canEdit} onDragStart={e => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', task.id); setDragId(task.id); }} onClick={() => ctx.openTask(task)} className="truncate rounded border bg-card px-2 py-1 text-start text-xs">
              {task.reference} · {task.title}
            </button>
          ))}
        </div>
      </aside>
    </div>
  );
}

