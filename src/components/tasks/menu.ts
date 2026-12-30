import { CheckSquare, LayoutGrid, ListTodo } from '@/components/icons';
import type { MenuItem } from '@/components/layout/config/menuItems';
import type { Space } from '@/types/tasks';
import { TASK_ROUTES } from './lib';

export const TASKS_MENU_ID = 'customer-tasks';

/**
 * Insere o grupo "Tarefas" (Minhas tarefas + espaços em que o usuário é membro) depois de
 * Pipelines quando `tasksEnabled` está ligada. Roda antes do filtro de permissões.
 */
export function injectTasksMenu(
  items: MenuItem[],
  enabled: boolean,
  spaces: Space[],
  labels: { group: string; my: string },
): MenuItem[] {
  if (!enabled || items.some(i => i.id === TASKS_MENU_ID)) return items;
  // `stats.joined` (lista de espaços) = é membro de fato; em espaço aberto todo usuário tem papel de membro.
  const mine = spaces.filter(s => !s.archived_at && (s.stats ? s.stats.joined : !!s.my_role));
  const group: MenuItem = {
    id: TASKS_MENU_ID,
    name: labels.group,
    href: TASK_ROUTES.my,
    icon: CheckSquare,
    subItems: [
      { name: labels.my, href: TASK_ROUTES.my, icon: ListTodo },
      ...mine.map(s => ({ name: `${s.icon ? `${s.icon} ` : ''}${s.name}`, href: TASK_ROUTES.space(s.id), icon: LayoutGrid })),
    ],
  };
  const anchor = items.findIndex(i => i.href === '/pipelines');
  const out = [...items];
  out.splice(anchor >= 0 ? anchor + 1 : out.length, 0, group);
  return out;
}
