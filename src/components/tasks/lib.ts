import { addDays, differenceInCalendarDays, parseISO } from 'date-fns';
import { useTranslation } from 'react-i18next';
import { CATEGORY_BY_INT, type StatusCategory, type Task, type TaskFilter, type TaskStatus, type ViewConfig } from '@/types/tasks';

export const TASKS_NS = 'tasks';

type TFn = (key: string, options?: Record<string, unknown>) => string;
/** `t` do namespace `tasks`. */
export function useTasksT(): TFn {
  const { t } = useTranslation(TASKS_NS);
  return t as unknown as TFn;
}

export const TASK_ROUTES = {
  my: '/tasks',
  space: (id: string) => `/tasks/spaces/${id}`,
  project: (spaceId: string, projectId: string) => `/tasks/spaces/${spaceId}/projects/${projectId}`,
  dashboard: (id: string) => `/tasks/spaces/${id}/dashboard`,
  settings: (id: string) => `/tasks/spaces/${id}/settings`,
  task: (ref: string) => `/tasks/t/${ref}`,
};

/** Erro da API: status HTTP, mensagem e detalhes (`requires_confirmation`, etc.). */
export interface ApiErr {
  status?: number;
  code?: string;
  message: string;
  details: Record<string, unknown>;
}
export function apiErr(error: unknown, fallback = 'Erro'): ApiErr {
  const resp = (error as { response?: { status?: number; data?: { error?: unknown; message?: string } } })?.response;
  const e = resp?.data?.error;
  if (e && typeof e === 'object') {
    const o = e as { code?: string; message?: string; details?: Record<string, unknown> };
    return { status: resp?.status, code: o.code, message: o.message || fallback, details: o.details ?? {} };
  }
  return { status: resp?.status, message: (typeof e === 'string' && e) || resp?.data?.message || fallback, details: {} };
}
export const needsConfirmation = (err: ApiErr) => err.status === 422 && err.details.requires_confirmation === true;
export const isConflict = (err: ApiErr) => err.status === 409;

export function categoryOf(value: number | StatusCategory | null | undefined): StatusCategory {
  if (typeof value === 'number') return CATEGORY_BY_INT[value] ?? 'todo';
  return value ?? 'todo';
}
export const isOpenCategory = (c: StatusCategory) => c === 'todo' || c === 'in_progress';

export const REFERENCE_RE = /^[A-Za-z]{2,6}-\d+$/;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function userLabel(u: { name?: string; display_name?: string | null; email?: string } | null | undefined): string {
  if (!u) return '';
  return u.display_name || u.name || u.email || '';
}
export function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map(p => p[0]!.toUpperCase()).join('') || '?';
}

/** Data "YYYY-MM-DD" (sem fuso) a partir de ISO. */
export function toDateInput(iso: string | null | undefined): string {
  if (!iso) return '';
  return iso.length >= 10 ? iso.slice(0, 10) : '';
}
/** Grava datas de dia inteiro ao meio-dia local para não "voltar um dia" por fuso. */
export function fromDateInput(value: string): string | null {
  if (!value) return null;
  return new Date(`${value}T12:00:00`).toISOString();
}
export function parseDate(iso: string | null | undefined): Date | null {
  if (!iso) return null;
  const d = parseISO(iso);
  return Number.isNaN(d.getTime()) ? null : d;
}

/** Move início e entrega para que o início (ou a entrega, se não houver início) caia em `day`, mantendo a duração. */
export function shiftDates(task: Pick<Task, 'start_date' | 'due_date'>, day: Date): { start_date: string | null; due_date: string | null } {
  const start = parseDate(task.start_date);
  const due = parseDate(task.due_date);
  const anchor = start ?? due;
  if (!anchor) return { start_date: null, due_date: day.toISOString() };
  const delta = differenceInCalendarDays(day, anchor);
  return {
    start_date: start ? addDays(start, delta).toISOString() : null,
    due_date: due ? addDays(due, delta).toISOString() : null,
  };
}

/** Converte a configuração da visão nos parâmetros da listagem. */
export function queryFromConfig(config: ViewConfig, extra: TaskFilter[] = []) {
  return {
    filters: [...(config.filters ?? []), ...extra].filter(f => f.field && f.op),
    sort: config.sort?.length ? config.sort : undefined,
    include_subtasks: config.include_subtasks || undefined,
    q: config.q || undefined,
  };
}

export interface TaskGroup {
  key: string;
  label: string;
  color?: string | null;
  tasks: Task[];
}

/**
 * Agrupa tarefas para o quadro: status (colunas = status do espaço), assignee (a tarefa
 * aparece em cada responsável), priority, ou `cf:<id>` (select/multi_select).
 */
export function groupTasks(
  tasks: Task[],
  groupBy: string,
  ctx: {
    statuses: TaskStatus[];
    priorities: { id: string; name: string; color: string | null }[];
    users: { id: string; name: string }[];
    fields: { id: string; options: { id: string; name: string; color?: string | null }[] | null }[];
    noneLabel: string;
  },
): TaskGroup[] {
  const none: TaskGroup = { key: '__none', label: ctx.noneLabel, tasks: [] };
  if (groupBy === 'assignee') {
    const map = new Map<string, TaskGroup>();
    for (const t of tasks) {
      if (t.assignees.length === 0) none.tasks.push(t);
      for (const a of t.assignees) {
        if (!map.has(a.id)) map.set(a.id, { key: a.id, label: userLabel(a), tasks: [] });
        map.get(a.id)!.tasks.push(t);
      }
    }
    return [none, ...[...map.values()].sort((a, b) => a.label.localeCompare(b.label))];
  }
  if (groupBy === 'priority') {
    const groups = ctx.priorities.map(p => ({ key: p.id, label: p.name, color: p.color, tasks: [] as Task[] }));
    for (const t of tasks) (groups.find(g => g.key === t.priority?.id) ?? none).tasks.push(t);
    return [...groups, none];
  }
  if (groupBy.startsWith('cf:')) {
    const field = ctx.fields.find(f => f.id === groupBy.slice(3));
    const groups = (field?.options ?? []).map(o => ({ key: o.id, label: o.name, color: o.color, tasks: [] as Task[] }));
    for (const t of tasks) {
      const v = t.custom_fields?.[groupBy.slice(3)];
      const ids = Array.isArray(v) ? (v as string[]) : v ? [String(v)] : [];
      const hits = groups.filter(g => ids.includes(g.key));
      if (hits.length === 0) none.tasks.push(t);
      hits.forEach(g => g.tasks.push(t));
    }
    return [...groups, none];
  }
  const groups = ctx.statuses
    .filter(s => s.scope === 'task')
    .sort((a, b) => a.position - b.position)
    .map(s => ({ key: s.id, label: s.name, color: s.color, tasks: [] as Task[] }));
  for (const t of tasks) groups.find(g => g.key === t.status?.id)?.tasks.push(t);
  return groups;
}

/** Mudança a aplicar ao soltar um cartão de `from` em `to` no quadro. */
export function dropChange(task: Task, groupBy: string, from: string, to: string): Record<string, unknown> | null {
  if (from === to) return null;
  const target = to === '__none' ? null : to;
  if (groupBy === 'assignee') {
    const ids = task.assignees.map(a => a.id).filter(id => id !== from);
    if (target && !ids.includes(target)) ids.push(target);
    return { assignee_ids: ids };
  }
  if (groupBy === 'priority') return { priority_id: target };
  if (groupBy.startsWith('cf:')) {
    const id = groupBy.slice(3);
    const cur = task.custom_fields?.[id];
    let value: unknown = target;
    if (Array.isArray(cur)) {
      const arr = (cur as string[]).filter(v => v !== from);
      value = target && !arr.includes(target) ? [...arr, target] : arr;
    }
    return { custom_fields: { ...task.custom_fields, [id]: value } };
  }
  return target ? { status_id: target } : null;
}

/** Novas datas depois de arrastar `delta` dias; `fmt` converte para o formato da API. */
export function shiftedDates(
  start: string | null | undefined,
  due: string | null | undefined,
  mode: 'move' | 'start' | 'end',
  delta: number,
  fmt: (d: Date) => string,
): { start_date?: string; due_date?: string } {
  const s = parseDate(start);
  const d = parseDate(due);
  const changes: { start_date?: string; due_date?: string } = {};
  if (mode !== 'end') {
    if (s) changes.start_date = fmt(addDays(s, delta));
    else if (mode === 'start' && d) changes.start_date = fmt(addDays(d, delta));
  }
  if (mode !== 'start' && d) changes.due_date = fmt(addDays(d, delta));
  // Sem início, a barra começa na entrega: esticar a ponta direita fixa esse início visível.
  if (mode === 'end' && !s && d && delta > 0) changes.start_date = fmt(d);
  return changes;
}
