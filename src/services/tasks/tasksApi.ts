import api from '@/services/core/api';
import { extractData } from '@/utils/apiHelpers';
import type {
  DashboardData,
  FieldDefinition,
  Project,
  RichDoc,
  SavedView,
  Space,
  SpaceMember,
  SpaceRole,
  Task,
  TaskActivity,
  TaskAttachment,
  TaskComment,
  TaskDetail,
  TaskLink,
  TaskListParams,
  TaskListResult,
  TaskPriority,
  TaskStatus,
  TaskTemplate,
  TaskWrite,
} from '@/types/tasks';

const B = '/tasks';
const d = <T,>(p: Promise<import('axios').AxiosResponse>) => p.then(r => extractData<T>(r));

/** filters/sort vão como JSON (o backend faz JSON.parse quando recebe string). */
export function listQuery(params: TaskListParams): Record<string, unknown> {
  const out: Record<string, unknown> = { ...params };
  if (params.filters) out.filters = JSON.stringify(params.filters);
  if (params.sort) out.sort = JSON.stringify(params.sort);
  return out;
}

export const spacesApi = {
  list: (archived = false) => d<Space[]>(api.get(`${B}/spaces`, { params: archived ? { archived: 'true' } : {} })),
  get: (id: string) => d<Space>(api.get(`${B}/spaces/${id}`)),
  create: (space: Partial<Space>) => d<Space>(api.post(`${B}/spaces`, { space })),
  update: (id: string, space: Partial<Space>) => d<Space>(api.patch(`${B}/spaces/${id}`, { space })),
  destroy: (id: string) => d<{ archived?: boolean; deleted?: boolean }>(api.delete(`${B}/spaces/${id}`)),
  unarchive: (id: string) => d<Space>(api.post(`${B}/spaces/${id}/unarchive`)),
  join: (id: string) => d<Space>(api.post(`${B}/spaces/${id}/join`)),
  leave: (id: string) => d<unknown>(api.post(`${B}/spaces/${id}/leave`)),
  dashboard: (id: string) => d<DashboardData>(api.get(`${B}/spaces/${id}/dashboard`)),

  members: (id: string) => d<SpaceMember[]>(api.get(`${B}/spaces/${id}/members`)),
  addMember: (id: string, userId: string, role: SpaceRole) =>
    d<SpaceMember>(api.post(`${B}/spaces/${id}/members`, { user_id: userId, role })),
  updateMember: (id: string, memberId: string, role: SpaceRole) =>
    d<SpaceMember>(api.patch(`${B}/spaces/${id}/members/${memberId}`, { role })),
  removeMember: (id: string, memberId: string) => d<unknown>(api.delete(`${B}/spaces/${id}/members/${memberId}`)),

  createStatus: (id: string, status: Partial<TaskStatus>) => d<TaskStatus>(api.post(`${B}/spaces/${id}/statuses`, { status })),
  updateStatus: (id: string, sid: string, status: Partial<TaskStatus>) =>
    d<TaskStatus>(api.patch(`${B}/spaces/${id}/statuses/${sid}`, { status })),
  deleteStatus: (id: string, sid: string, moveTo?: string) =>
    d<{ moved: number }>(api.delete(`${B}/spaces/${id}/statuses/${sid}`, { params: moveTo ? { move_to: moveTo } : {} })),
  reorderStatuses: (id: string, ids: string[]) => d<TaskStatus[]>(api.post(`${B}/spaces/${id}/statuses/reorder`, { ids })),

  createPriority: (id: string, priority: Partial<TaskPriority>) =>
    d<TaskPriority>(api.post(`${B}/spaces/${id}/priorities`, { priority })),
  updatePriority: (id: string, pid: string, priority: Partial<TaskPriority>) =>
    d<TaskPriority>(api.patch(`${B}/spaces/${id}/priorities/${pid}`, { priority })),
  deletePriority: (id: string, pid: string, moveTo?: string) =>
    d<unknown>(api.delete(`${B}/spaces/${id}/priorities/${pid}`, { params: moveTo ? { move_to: moveTo } : {} })),
  reorderPriorities: (id: string, ids: string[]) =>
    d<TaskPriority[]>(api.post(`${B}/spaces/${id}/priorities/reorder`, { ids })),

  createField: (id: string, field: Partial<FieldDefinition>) => d<FieldDefinition>(api.post(`${B}/spaces/${id}/fields`, { field })),
  updateField: (id: string, fid: string, field: Partial<FieldDefinition>) =>
    d<FieldDefinition>(api.patch(`${B}/spaces/${id}/fields/${fid}`, { field })),
  deleteField: (id: string, fid: string, confirm = false) =>
    d<unknown>(api.delete(`${B}/spaces/${id}/fields/${fid}`, { params: confirm ? { confirm: 'true' } : {} })),
  reorderFields: (id: string, ids: string[]) => d<FieldDefinition[]>(api.post(`${B}/spaces/${id}/fields/reorder`, { ids })),

  views: (id: string) => d<SavedView[]>(api.get(`${B}/spaces/${id}/views`)),
  createView: (id: string, view: Partial<SavedView>) => d<SavedView>(api.post(`${B}/spaces/${id}/views`, { view })),
  updateView: (id: string, vid: string, view: Partial<SavedView>) => d<SavedView>(api.patch(`${B}/spaces/${id}/views/${vid}`, { view })),
  deleteView: (id: string, vid: string) => d<unknown>(api.delete(`${B}/spaces/${id}/views/${vid}`)),

  templates: (id: string, kind?: 'task' | 'project') =>
    d<TaskTemplate[]>(api.get(`${B}/spaces/${id}/templates`, { params: kind ? { kind } : {} })),
  createTemplate: (id: string, template: Partial<TaskTemplate>) =>
    d<TaskTemplate>(api.post(`${B}/spaces/${id}/templates`, { template })),
  updateTemplate: (id: string, tid: string, template: Partial<TaskTemplate>) =>
    d<TaskTemplate>(api.patch(`${B}/spaces/${id}/templates/${tid}`, { template })),
  deleteTemplate: (id: string, tid: string) => d<unknown>(api.delete(`${B}/spaces/${id}/templates/${tid}`)),
  instantiate: (id: string, tid: string, overrides: Record<string, unknown>) =>
    api.post(`${B}/spaces/${id}/templates/${tid}/instantiate`, { overrides }).then(r => ({
      data: r.data?.data as Task | Project,
      warnings: (r.data?.meta?.warnings ?? []) as string[],
    })),
};

export const projectsApi = {
  list: (params: { space_id?: string; archived?: boolean; q?: string } = {}) =>
    d<Project[]>(api.get(`${B}/projects`, { params: { ...params, archived: params.archived ? 'true' : undefined } })),
  get: (id: string) => d<Project>(api.get(`${B}/projects/${id}`)),
  create: (project: Record<string, unknown>) => d<Project>(api.post(`${B}/projects`, { project })),
  update: (id: string, project: Record<string, unknown>) => d<Project>(api.patch(`${B}/projects/${id}`, { project })),
  destroy: (id: string) => d<{ archived?: boolean; deleted?: boolean }>(api.delete(`${B}/projects/${id}`)),
  unarchive: (id: string) => d<Project>(api.post(`${B}/projects/${id}/unarchive`)),
};

export const tasksApi = {
  list: (params: TaskListParams): Promise<TaskListResult> =>
    api.get(`${B}/items`, { params: listQuery(params) }).then(r => ({ data: r.data?.data ?? [], meta: r.data?.meta ?? {} })),
  get: (id: string) => d<TaskDetail>(api.get(`${B}/items/${id}`)),
  create: (task: TaskWrite) => d<TaskDetail>(api.post(`${B}/items`, { task })),
  update: (id: string, task: TaskWrite, confirm = false) =>
    d<TaskDetail>(api.patch(`${B}/items/${id}`, { task, ...(confirm ? { confirm: 'true' } : {}) })),
  destroy: (id: string, confirm = false) => d<unknown>(api.delete(`${B}/items/${id}`, { params: confirm ? { confirm: 'true' } : {} })),
  complete: (id: string, opts: { confirm?: boolean; confirmBlocked?: boolean } = {}) =>
    d<TaskDetail>(api.post(`${B}/items/${id}/complete`, {
      ...(opts.confirm ? { confirm: 'true' } : {}),
      ...(opts.confirmBlocked ? { confirm_blocked: 'true' } : {}),
    })),
  subtasks: (id: string) => d<Task[]>(api.get(`${B}/items/${id}/subtasks`)),
  move: (id: string, body: { parent_task_id?: string | null; position?: number; project_id?: string | null }) =>
    d<TaskDetail>(api.post(`${B}/items/${id}/move`, body)),
  reorder: (id: string, position: number) => d<TaskDetail>(api.post(`${B}/items/${id}/reorder`, { position })),
  follow: (id: string) => d<TaskDetail>(api.post(`${B}/items/${id}/followers`)),
  unfollow: (id: string) => d<TaskDetail>(api.delete(`${B}/items/${id}/followers`)),
  bulk: (ids: string[], changes: Record<string, unknown>) =>
    d<{ updated: string[]; errors: Array<{ id: string; error: string }> }>(api.post(`${B}/items/bulk`, { ids, changes })),

  addDependency: (id: string, blockerId: string) => d<TaskDetail>(api.post(`${B}/items/${id}/dependencies`, { blocker_id: blockerId })),
  removeDependency: (id: string, blockerId: string) => d<TaskDetail>(api.delete(`${B}/items/${id}/dependencies/${blockerId}`)),

  linkTypes: () => d<Array<{ type: string }>>(api.get(`${B}/link_types`)),
  addLink: (id: string, type: string, linkableId: string) =>
    d<TaskLink>(api.post(`${B}/items/${id}/links`, { linkable_type: type, linkable_id: linkableId })),
  removeLink: (id: string, linkId: string) => d<unknown>(api.delete(`${B}/items/${id}/links/${linkId}`)),

  comments: (id: string) => d<TaskComment[]>(api.get(`${B}/items/${id}/comments`)),
  addComment: (id: string, body: RichDoc, parentId?: string | null, files: File[] = []) => {
    if (files.length === 0) return d<TaskComment>(api.post(`${B}/items/${id}/comments`, { body, parent_id: parentId ?? undefined }));
    const fd = new FormData();
    fd.append('body', JSON.stringify(body));
    if (parentId) fd.append('parent_id', parentId);
    files.forEach(f => fd.append('files[]', f));
    return d<TaskComment>(api.post(`${B}/items/${id}/comments`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }));
  },
  updateComment: (id: string, cid: string, body: RichDoc) => d<TaskComment>(api.patch(`${B}/items/${id}/comments/${cid}`, { body })),
  deleteComment: (id: string, cid: string) => d<TaskComment>(api.delete(`${B}/items/${id}/comments/${cid}`)),

  uploadAttachments: (id: string, files: File[]) => {
    const fd = new FormData();
    files.forEach(f => fd.append('files[]', f));
    return d<TaskAttachment[]>(api.post(`${B}/items/${id}/attachments`, fd, { headers: { 'Content-Type': 'multipart/form-data' } }));
  },
  deleteAttachment: (id: string, aid: string) => d<unknown>(api.delete(`${B}/items/${id}/attachments/${aid}`)),
  activities: (id: string) => d<TaskActivity[]>(api.get(`${B}/items/${id}/activities`)),

  my: (tab: 'assigned' | 'created' | 'following' | 'done') =>
    api.get(`${B}/my`, { params: { tab } }).then(r => ({ data: (r.data?.data ?? []) as Task[], groups: (r.data?.meta?.groups ?? {}) as Record<string, number> })),
  search: (q: string) =>
    d<{ tasks: Task[]; projects: Array<{ id: string; space_id: string; name: string; icon: string | null }> }>(
      api.get(`${B}/search`, { params: { q } }),
    ),
};
