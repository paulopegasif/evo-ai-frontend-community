import { useCallback, useEffect, useState } from 'react';
import { projectsApi, spacesApi } from '@/services/tasks/tasksApi';
import { useTasksStore } from '@/components/tasks/store';
import { apiErr } from '@/components/tasks/lib';
import type { Project, Space } from '@/types/tasks';

/** Espaço (com status, prioridades e campos), projetos e usuários para as páginas do espaço. */
export function useSpaceData(spaceId: string | undefined) {
  const { users, loadUsers, upsertSpace, version } = useTasksStore();
  const [space, setSpace] = useState<Space | null>(null);
  const [projects, setProjects] = useState<Project[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(async () => {
    if (!spaceId) return;
    try {
      const [s, ps] = await Promise.all([spacesApi.get(spaceId), projectsApi.list({ space_id: spaceId })]);
      setSpace(s);
      // `show` não traz stats.joined: mantém o que veio da lista.
      const { stats: _ignored, ...rest } = s;
      void _ignored;
      upsertSpace(rest as Space);
      setProjects(ps);
      setError(null);
    } catch (e) {
      const err = apiErr(e);
      setError(err.status === 404 ? 'not_found' : err.message);
    }
  }, [spaceId, upsertSpace]);

  useEffect(() => { void loadUsers(); }, [loadUsers]);
  useEffect(() => { void reload(); }, [reload, version]);

  const role = space?.my_role ?? null;
  const canEdit = role === 'admin' || role === 'member';
  return { space, projects, users, error, reload, role, canEdit, isAdmin: role === 'admin', setSpace };
}
