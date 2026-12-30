import { toast } from 'sonner';
import { tasksApi } from '@/services/tasks/tasksApi';
import type { Project, Space, Task, TaskUser, TaskWrite } from '@/types/tasks';
import { apiErr, isConflict, needsConfirmation } from '../lib';

export interface ViewCtx {
  space: Space;
  projects: Project[];
  users: TaskUser[];
  /** Filtros fixos (ex.: projeto) somados aos da visão. */
  projectId?: string;
  canEdit: boolean;
  openTask: (task: Pick<Task, 'id' | 'reference'>) => void;
  /** Cria tarefa com valores pré-preenchidos (abre o diálogo). */
  createTask: (defaults?: Partial<TaskWrite>) => void;
}

type TFn = (key: string, options?: Record<string, unknown>) => string;

/**
 * Atualiza uma tarefa tratando confirmação (subtarefas abertas/campos descartados) e
 * conflito de versão (409). Devolve a tarefa atualizada ou null.
 */
export async function saveTask(task: Pick<Task, 'id' | 'lock_version'>, changes: TaskWrite, t: TFn, opts: { withVersion?: boolean } = {}) {
  const body: TaskWrite = opts.withVersion ? { ...changes, lock_version: task.lock_version } : changes;
  try {
    return await tasksApi.update(task.id, body);
  } catch (e) {
    const err = apiErr(e, t('common.saveError'));
    if (needsConfirmation(err)) {
      const msg = err.details.open_subtasks
        ? t('confirm.closeWithSubtasks', { count: err.details.open_subtasks as number })
        : err.details.discard_fields
          ? t('confirm.discardFields')
          : err.message;
      if (!window.confirm(msg)) return null;
      try {
        return await tasksApi.update(task.id, { ...body, confirm_discard_fields: err.details.discard_fields ? true : undefined }, true);
      } catch (e2) {
        toast.error(apiErr(e2, t('common.saveError')).message);
        return null;
      }
    }
    if (isConflict(err)) {
      toast.error(t('conflict.title'), { description: t('conflict.description') });
      return 'conflict' as const;
    }
    toast.error(err.message);
    return null;
  }
}
