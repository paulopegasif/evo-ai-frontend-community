import { describe, expect, it } from 'vitest';
import { getCustomerMenuItems } from '@/components/layout/config/menuItems';
import type { Space, Task, TaskStatus } from '@/types/tasks';
import { categoryOf, dropChange, groupTasks, queryFromConfig, shiftDates, shiftedDates } from './lib';
import { injectTasksMenu, TASKS_MENU_ID } from './menu';

const t = (k: string) => k;
const labels = { group: 'Tarefas', my: 'Minhas tarefas' };
const space = (over: Partial<Space>): Space => ({
  id: 's1', name: 'Tech', icon: null, color: null, description: null, prefix: 'TECH', visibility: 'open',
  is_default: false, archived_at: null, position: 0, my_role: 'member', ...over,
});
const status = (id: string, position: number): TaskStatus => ({
  id, name: id, color: null, category: 'todo', position, is_default: false, scope: 'task',
});
const task = (over: Partial<Task>): Task => ({
  id: 't1', reference: 'TECH-1', number: 1, space_id: 's1', project_id: null, parent_task_id: null, pipeline_item_id: null,
  depth: 0, position: 0, title: 'x', status: status('a', 0), status_category: 'todo', priority: null, task_type: null,
  assignees: [], requester: null, created_by: null, start_date: null, due_date: null, all_day: true, estimate_hours: null,
  custom_fields: {}, recurrence: null, completed_at: null, created_at: '', updated_at: '', overdue: false, lock_version: 0,
  has_body: false, ...over,
});

describe('injectTasksMenu', () => {
  it('is hidden when the flag is off', () => {
    const items = injectTasksMenu(getCustomerMenuItems(t), false, [space({})], labels);
    expect(items.some(i => i.id === TASKS_MENU_ID)).toBe(false);
  });

  it('shows after Pipelines with My tasks and the joined spaces', () => {
    const items = injectTasksMenu(
      getCustomerMenuItems(t), true,
      [space({}), space({ id: 's2', name: 'Diretoria', my_role: null }), space({ id: 's3', name: 'Old', archived_at: '2026-01-01' })],
      labels,
    );
    const idx = items.findIndex(i => i.id === TASKS_MENU_ID);
    expect(items[idx - 1]?.href).toBe('/pipelines');
    expect(items[idx]?.subItems?.map(s => s.href)).toEqual(['/tasks', '/tasks/spaces/s1']);
  });
});

describe('tasks lib', () => {
  it('maps integer project categories', () => {
    expect(categoryOf(1)).toBe('done');
    expect(categoryOf(4)).toBe('in_progress');
    expect(categoryOf('cancelled')).toBe('cancelled');
  });

  it('keeps duration when shifting dates', () => {
    const r = shiftDates({ start_date: '2026-03-10T12:00:00.000Z', due_date: '2026-03-12T12:00:00.000Z' }, new Date('2026-03-15T12:00:00.000Z'));
    expect(r.start_date?.slice(0, 10)).toBe('2026-03-15');
    expect(r.due_date?.slice(0, 10)).toBe('2026-03-17');
  });

  it('puts a task with two assignees in both columns and swaps on drop', () => {
    const tk = task({ assignees: [{ id: 'ana', name: 'Ana' }, { id: 'bruno', name: 'Bruno' }] });
    const groups = groupTasks([tk], 'assignee', { statuses: [], priorities: [], users: [], fields: [], noneLabel: '-' });
    expect(groups.filter(g => g.tasks.includes(tk)).map(g => g.key)).toEqual(['ana', 'bruno']);
    expect(dropChange(tk, 'assignee', 'ana', 'carlos')).toEqual({ assignee_ids: ['bruno', 'carlos'] });
  });

  it('groups by status in configured order and drops to status', () => {
    const tk = task({ status: status('b', 1) });
    const groups = groupTasks([tk], 'status', { statuses: [status('b', 1), status('a', 0)], priorities: [], users: [], fields: [], noneLabel: '-' });
    expect(groups.map(g => g.key)).toEqual(['a', 'b']);
    expect(dropChange(tk, 'status', 'b', 'a')).toEqual({ status_id: 'a' });
  });

  it('builds the query from a view config', () => {
    expect(queryFromConfig({ filters: [{ field: 'assignee', op: 'in', value: ['me'] }, { field: '', op: 'in' }] }, [{ field: 'project', op: 'in', value: ['p'] }]))
      .toEqual({ filters: [{ field: 'assignee', op: 'in', value: ['me'] }, { field: 'project', op: 'in', value: ['p'] }], sort: undefined, include_subtasks: undefined, q: undefined });
  });
});

describe('shiftedDates (arraste na linha do tempo)', () => {
  const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

  it('esticar a ponta direita muda só a entrega', () => {
    expect(shiftedDates('2027-03-10', '2027-03-12', 'end', 2, ymd)).toEqual({ due_date: '2027-03-14' });
  });

  it('mover desloca início e entrega', () => {
    expect(shiftedDates('2027-03-10', '2027-03-12', 'move', -3, ymd)).toEqual({ start_date: '2027-03-07', due_date: '2027-03-09' });
  });

  it('puxar o início de um item só com entrega cria o início', () => {
    expect(shiftedDates(null, '2027-03-12', 'start', -2, ymd)).toEqual({ start_date: '2027-03-10' });
  });

  it('esticar a ponta direita de item só com entrega mantém o início visível', () => {
    expect(shiftedDates(null, '2027-03-12', 'end', 2, ymd)).toEqual({ start_date: '2027-03-12', due_date: '2027-03-14' });
  });

  it('mover item só com início desloca o início', () => {
    expect(shiftedDates('2027-03-10', null, 'move', 1, ymd)).toEqual({ start_date: '2027-03-11' });
  });
});
