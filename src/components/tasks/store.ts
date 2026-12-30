import { useEffect } from 'react';
import { create } from 'zustand';
import { spacesApi } from '@/services/tasks/tasksApi';
import usersService from '@/services/users/usersService';
import type { Space, TaskUser } from '@/types/tasks';

interface TasksStore {
  spaces: Space[];
  spacesLoaded: boolean;
  users: TaskUser[];
  usersLoaded: boolean;
  loadSpaces: (force?: boolean) => Promise<Space[]>;
  loadUsers: () => Promise<TaskUser[]>;
  upsertSpace: (space: Space) => void;
  /** Abre o diálogo de criação rápida (atalho global). */
  quickCreate: { open: boolean; defaults?: Record<string, unknown> };
  openQuickCreate: (defaults?: Record<string, unknown>) => void;
  closeQuickCreate: () => void;
  /** Incrementado após criar/alterar tarefas fora da página atual: as listas recarregam. */
  version: number;
  bump: () => void;
}

let spacesPromise: Promise<Space[]> | null = null;
let usersPromise: Promise<TaskUser[]> | null = null;

export const useTasksStore = create<TasksStore>((set, get) => ({
  spaces: [],
  spacesLoaded: false,
  users: [],
  usersLoaded: false,
  loadSpaces: async (force = false) => {
    if (get().spacesLoaded && !force) return get().spaces;
    if (!spacesPromise || force) {
      spacesPromise = spacesApi
        .list()
        .then(spaces => {
          set({ spaces, spacesLoaded: true });
          return spaces;
        })
        .catch(() => {
          set({ spacesLoaded: true });
          return [] as Space[];
        })
        .finally(() => {
          spacesPromise = null;
        });
    }
    return spacesPromise;
  },
  loadUsers: async () => {
    if (get().usersLoaded) return get().users;
    if (!usersPromise) {
      usersPromise = usersService
        .getUsers({ per_page: 500 } as never)
        .then(res => {
          const users = (res.data ?? []).map(u => ({ id: String(u.id), name: u.name, email: u.email, avatar_url: u.avatar_url ?? null }));
          set({ users, usersLoaded: true });
          return users;
        })
        .catch(() => {
          set({ usersLoaded: true });
          return [] as TaskUser[];
        })
        .finally(() => {
          usersPromise = null;
        });
    }
    return usersPromise;
  },
  upsertSpace: space =>
    set(s => ({
      spaces: s.spaces.some(x => x.id === space.id) ? s.spaces.map(x => (x.id === space.id ? { ...x, ...space } : x)) : [...s.spaces, space],
    })),
  quickCreate: { open: false },
  openQuickCreate: defaults => set({ quickCreate: { open: true, defaults } }),
  closeQuickCreate: () => set({ quickCreate: { open: false } }),
  version: 0,
  bump: () => set(s => ({ version: s.version + 1 })),
}));

/** Espaços e usuários carregados uma vez (com `enabled`). */
export function useTasksBootstrap(enabled = true) {
  const { spaces, users, spacesLoaded, loadSpaces, loadUsers } = useTasksStore();
  useEffect(() => {
    if (!enabled) return;
    void loadSpaces();
    void loadUsers();
  }, [enabled, loadSpaces, loadUsers]);
  return { spaces, users, spacesLoaded };
}
