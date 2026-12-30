// Gestão de tarefas e projetos (API /api/v1/tasks/*). Espelha Tasks::Serializer do backend.

export type StatusCategory = 'todo' | 'in_progress' | 'done' | 'cancelled';
export const STATUS_CATEGORIES: StatusCategory[] = ['todo', 'in_progress', 'done', 'cancelled'];
/** Projetos serializam o grupo como inteiro (todo 0, done 1, cancelled 2, in_progress 4). */
export const CATEGORY_BY_INT: Record<number, StatusCategory> = { 0: 'todo', 1: 'done', 2: 'cancelled', 4: 'in_progress' };
export type SpaceRole = 'admin' | 'member' | 'guest';
export type TaskType = 'call' | 'email' | 'meeting' | 'follow_up' | 'note' | 'other';
export const TASK_TYPES: TaskType[] = ['call', 'email', 'meeting', 'follow_up', 'note', 'other'];
export type FieldType = 'text' | 'number' | 'date' | 'select' | 'multi_select' | 'person' | 'url' | 'checkbox';
export const FIELD_TYPES: FieldType[] = ['text', 'number', 'date', 'select', 'multi_select', 'person', 'url', 'checkbox'];
export type ViewType = 'table' | 'board' | 'calendar' | 'timeline';

export interface TaskUser {
  id: string;
  name: string;
  display_name?: string | null;
  email?: string;
  avatar_url?: string | null;
}

export interface TaskStatus {
  id: string;
  name: string;
  color: string | null;
  category: StatusCategory;
  position: number;
  is_default: boolean;
  scope: 'task' | 'project';
}

export interface TaskPriority {
  id: string;
  name: string;
  color: string | null;
  weight: number;
  key: string | null;
  position: number;
}

export interface FieldOption {
  id: string;
  name: string;
  color?: string | null;
}

export interface FieldDefinition {
  id: string;
  name: string;
  target: 'task' | 'project';
  field_type: FieldType;
  options: FieldOption[] | null;
  position: number;
}

export interface Space {
  id: string;
  name: string;
  icon: string | null;
  color: string | null;
  description: string | null;
  prefix: string;
  visibility: 'open' | 'private';
  is_default: boolean;
  archived_at: string | null;
  position: number;
  my_role: SpaceRole | null;
  stats?: { open_tasks: number; joined: boolean };
  statuses?: TaskStatus[];
  priorities?: TaskPriority[];
  fields?: FieldDefinition[];
}

export interface SpaceMember {
  id: string;
  user: TaskUser;
  role: SpaceRole;
  created_at: string;
}

export type ProjectHealth = 'on_track' | 'at_risk' | 'late' | 'done' | 'cancelled';

export interface ProjectStats {
  total: number;
  done: number;
  cancelled: number;
  open: number;
  overdue: number;
  progress: number;
  days_until_due: number | null;
  open_estimate_hours: number;
  health: ProjectHealth;
}

export interface Project {
  id: string;
  space_id: string;
  name: string;
  icon: string | null;
  status: TaskStatus | null;
  status_category: number | StatusCategory;
  priority: TaskPriority | null;
  owner: TaskUser | null;
  start_date: string | null;
  due_date: string | null;
  custom_fields: Record<string, unknown>;
  archived_at: string | null;
  position: number;
  lock_version: number;
  created_at: string;
  updated_at: string;
  members: TaskUser[];
  stats?: ProjectStats;
  body?: RichDoc | null;
}

/** Documento ProseMirror (JSON). */
export interface RichDoc {
  type: string;
  attrs?: Record<string, unknown>;
  content?: RichDoc[];
  marks?: Array<{ type: string; attrs?: Record<string, unknown> }>;
  text?: string;
}

export interface RecurrenceRule {
  freq: 'daily' | 'weekly' | 'monthly';
  interval?: number;
  by_weekday?: number[];
  by_monthday?: number;
  by_setpos?: number;
  until?: string;
}

export interface TaskRef {
  id: string;
  reference: string;
  title: string;
  status: TaskStatus | null;
  status_category: StatusCategory;
}

export interface TaskLink {
  id: string;
  linkable_type: string;
  linkable_id: string;
  label: string;
  path: string | null;
}

export interface TaskAttachment {
  id: string;
  filename: string;
  byte_size: number;
  content_type: string;
  url: string;
  created_at: string;
}

export interface Task {
  id: string;
  reference: string;
  number: number;
  space_id: string;
  project_id: string | null;
  parent_task_id: string | null;
  pipeline_item_id: string | null;
  depth: number;
  position: number;
  title: string;
  status: TaskStatus | null;
  status_category: StatusCategory;
  priority: TaskPriority | null;
  task_type: TaskType | null;
  assignees: TaskUser[];
  requester: TaskUser | null;
  created_by: TaskUser | null;
  start_date: string | null;
  due_date: string | null;
  all_day: boolean;
  estimate_hours: number | null;
  custom_fields: Record<string, unknown>;
  recurrence: RecurrenceRule | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
  overdue: boolean;
  lock_version: number;
  has_body: boolean;
  // ListExtras
  subtasks?: { total: number; done: number };
  blocked?: boolean;
  comments_count?: number;
  attachments_count?: number;
  // Minhas tarefas
  group?: 'overdue' | 'today' | 'next_7_days' | 'later' | 'no_date' | 'done';
}

export interface TaskDetail extends Task {
  body: RichDoc | null;
  due_after_parent: boolean;
  project: { id: string; name: string; icon: string | null } | null;
  space: { id: string; name: string; prefix: string; icon: string | null; color: string | null };
  parent: { id: string; reference: string; title: string } | null;
  followers: TaskUser[];
  blockers: TaskRef[];
  blocking: TaskRef[];
  links: TaskLink[];
  pipeline_item: { id: string; pipeline_id: string; title: string | null } | null;
  attachments: TaskAttachment[];
  template_id: string | null;
}

export interface TaskComment {
  id: string;
  task_id: string;
  parent_id: string | null;
  author: TaskUser | null;
  body: RichDoc | null;
  deleted: boolean;
  edited_at: string | null;
  created_at: string;
  attachments: TaskAttachment[];
}

export interface TaskActivity {
  id: string;
  action: string;
  actor: TaskUser | null;
  changes: Record<string, unknown>;
  created_at: string;
}

export interface TaskFilter {
  field: string;
  op: string;
  value?: unknown;
}

export interface TaskSort {
  field: string;
  dir: 'asc' | 'desc';
}

export interface ViewConfig {
  filters?: TaskFilter[];
  sort?: TaskSort[];
  group_by?: string;
  columns?: string[];
  include_subtasks?: boolean;
  q?: string;
  scale?: 'day' | 'week' | 'month';
  mode?: 'month' | 'week';
}

export interface SavedView {
  id: string;
  space_id: string;
  project_id: string | null;
  owner_id: string | null;
  name: string;
  view_type: ViewType;
  shared: boolean;
  is_default: boolean;
  config: ViewConfig;
  position: number;
}

export interface TemplateTaskSpec {
  key?: string;
  title?: string;
  body?: RichDoc | null;
  status_id?: string | null;
  priority_id?: string | null;
  assignee_ids?: string[];
  estimate_hours?: number | null;
  custom_fields?: Record<string, unknown>;
  due_in_days?: number | null;
  start_in_days?: number | null;
  blocked_by?: string[];
  subtasks?: TemplateTaskSpec[];
}

export interface TemplatePayload {
  task?: TemplateTaskSpec;
  project?: { name?: string; body?: RichDoc | null; priority_id?: string | null; owner_id?: string | null; duration_days?: number | null; custom_fields?: Record<string, unknown> };
  tasks?: TemplateTaskSpec[];
}

export interface TaskTemplate {
  id: string;
  space_id: string;
  kind: 'task' | 'project';
  name: string;
  description: string | null;
  is_default: boolean;
  created_at: string;
  payload?: TemplatePayload;
}

export interface DashboardData {
  totals: { open: number; overdue: number; done_7d: number; done_30d: number };
  workload: Array<{ user: TaskUser | null; open: number; overdue: number | null; open_estimate_hours: number | null }>;
  by_status: Array<{ status_id: string; count: number }>;
  by_priority: Array<{ priority_id: string | null; count: number }>;
  projects_at_risk: Project[];
}

export interface TaskListParams {
  space_id?: string;
  project_id?: string;
  filters?: TaskFilter[];
  sort?: TaskSort[];
  include_subtasks?: boolean;
  q?: string;
  page?: number;
  per_page?: number;
}

export interface TaskListResult {
  data: Task[];
  meta: { total?: number; page?: number; per_page?: number };
}

/** Payload de escrita de tarefa (`{ task: {...} }`). */
export interface TaskWrite {
  space_id?: string;
  title?: string;
  task_type?: TaskType | null;
  start_date?: string | null;
  due_date?: string | null;
  all_day?: boolean;
  estimate_hours?: number | null;
  custom_fields?: Record<string, unknown>;
  requester_id?: string | null;
  priority_id?: string | null;
  project_id?: string | null;
  status_id?: string | null;
  status_category?: StatusCategory;
  parent_task_id?: string | null;
  position?: number;
  recurrence?: RecurrenceRule | null;
  body?: RichDoc | null;
  assignee_ids?: string[];
  lock_version?: number;
  confirm_discard_fields?: boolean;
  template_id?: string;
}
