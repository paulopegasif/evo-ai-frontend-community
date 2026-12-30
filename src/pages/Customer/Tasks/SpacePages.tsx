import { useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, PieChart, Plus, Settings } from '@/components/icons';
import { projectsApi, spacesApi } from '@/services/tasks/tasksApi';
import { apiErr, categoryOf, shiftedDates, TASK_ROUTES, toDateInput, useTasksT } from '@/components/tasks/lib';
import { EmptyState, OptionPicker, PropRow, statusOptions, TasksGate, TasksPage, UserAvatar, userOptions } from '@/components/tasks/shared';
import { useTasksStore } from '@/components/tasks/store';
import { TaskSheet, useOpenTask } from '@/components/tasks/TaskOverlays';
import TaskRichEditor from '@/components/tasks/TaskRichEditor';
import TaskViews from '@/components/tasks/views/TaskViews';
import type { ViewCtx } from '@/components/tasks/views/common';
import { CustomFieldCell } from '@/components/tasks/views/TaskCells';
import type { Project, RichDoc, TaskTemplate } from '@/types/tasks';
import { cn } from '@/utils/cn';
import TimelineChart, { type DragMode, type TimelineItem, type TimelineScale } from '@/components/tasks/views/TimelineChart';
import { useSpaceData } from './useSpaceData';

const HEALTH_VARIANT = { on_track: 'success', at_risk: 'warning', late: 'error', done: 'secondary', cancelled: 'secondary' } as const;

export function HealthBadge({ project }: { project: Project }) {
  const t = useTasksT();
  if (!project.stats) return null;
  return <Badge variant={HEALTH_VARIANT[project.stats.health]} size="sm">{t(`health.${project.stats.health}`)}</Badge>;
}

function NotFound() {
  const t = useTasksT();
  return <EmptyState title={t('space.notFound')} action={<Button render={<Link to={TASK_ROUTES.my} />}>{t('my.title')}</Button>} />;
}

function NewProjectDialog({ spaceId, open, onOpenChange, onCreated }: { spaceId: string; open: boolean; onOpenChange: (o: boolean) => void; onCreated: (p: Project) => void }) {
  const t = useTasksT();
  const [name, setName] = useState('');
  const [start, setStart] = useState('');
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  useEffect(() => { if (open) spacesApi.templates(spaceId, 'project').then(setTemplates).catch(() => setTemplates([])); }, [open, spaceId]);
  const submit = async () => {
    try {
      const p = await projectsApi.create({ space_id: spaceId, name: name.trim() || undefined, start_date: start || undefined, template_id: templateId ?? undefined });
      onCreated(p);
      onOpenChange(false);
      setName('');
    } catch (e) { toast.error(apiErr(e).message); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t('projects.new')}</DialogTitle></DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <Input autoFocus placeholder={t('projects.name')} value={name} onChange={e => setName(e.target.value)} />
          <label className="flex items-center gap-2 text-sm">{t('props.startDate')}<Input type="date" size="sm" className="w-40" value={start} onChange={e => setStart(e.target.value)} /></label>
          {templates.length > 0 && (
            <OptionPicker allowClear options={templates.map(x => ({ value: x.id, label: x.name }))} value={templateId ? [templateId] : []} onChange={v => setTemplateId(v[0] ?? null)}
              trigger={<span className="rounded border px-2 py-1 text-sm">{t('templates.template')}: {templates.find(x => x.id === templateId)?.name ?? t('templates.blank')}</span>} />
          )}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>{t('common.cancel')}</DialogClose>
          <Button disabled={!name.trim() && !templateId} onClick={submit}>{t('common.create')}</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function ProjectTimeline({ spaceId, projects, canEdit, onChanged }: { spaceId: string; projects: Project[]; canEdit: boolean; onChanged: () => void }) {
  const t = useTasksT();
  const navigate = useNavigate();
  const [scale, setScale] = useState<TimelineScale>('week');
  const items: TimelineItem[] = useMemo(() => projects.map(p => ({
    id: p.id,
    label: `${p.icon ? `${p.icon} ` : ''}${p.name}`,
    start: p.start_date,
    due: p.due_date,
    tone: projectCategory(p) === 'done' ? 'done' : (p.stats?.days_until_due ?? 0) < 0 && !isClosed(p) ? 'overdue' : 'default',
  })), [projects]);
  const onDragEnd = async (id: string, mode: DragMode, delta: number) => {
    const p = projects.find(x => x.id === id);
    if (!p) return;
    const changes = shiftedDates(p.start_date, p.due_date, mode, delta, d => format(d, 'yyyy-MM-dd'));
    if (Object.keys(changes).length === 0) return;
    try {
      await projectsApi.update(p.id, { ...changes, lock_version: p.lock_version });
    } catch (e) {
      const err = apiErr(e);
      toast.error(err.status === 409 ? t('conflict.description') : err.message);
    }
    onChanged();
  };
  return (
    <TimelineChart items={items} scale={scale} onScaleChange={setScale} canEdit={canEdit}
      onOpen={id => navigate(TASK_ROUTES.project(spaceId, id))} onDragEnd={onDragEnd} />
  );
}

const projectCategory = (p: Project) => categoryOf(p.status?.category ?? p.status_category);
const isClosed = (p: Project) => ['done', 'cancelled'].includes(projectCategory(p));

export function ProjectsList({ spaceId, projects, canEdit, onCreated }: { spaceId: string; projects: Project[]; canEdit: boolean; onCreated: () => void }) {
  const t = useTasksT();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<'list' | 'timeline'>('list');
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        {canEdit && <Button size="sm" onClick={() => setOpen(true)}><Plus />{t('projects.new')}</Button>}
        {projects.length > 0 && (
          <div className="ms-auto flex rounded-md border p-0.5">
            {(['list', 'timeline'] as const).map(m => (
              <button key={m} type="button" onClick={() => setMode(m)} className={cn('rounded px-2 py-0.5 text-xs', mode === m && 'bg-accent font-medium')}>
                {t(m === 'list' ? 'projects.listView' : 'viewTypes.timeline')}
              </button>
            ))}
          </div>
        )}
      </div>
      {projects.length > 0 && mode === 'timeline' ? (
        <ProjectTimeline spaceId={spaceId} projects={projects} canEdit={canEdit} onChanged={onCreated} />
      ) : projects.length === 0 ? <EmptyState title={t('projects.empty')} /> : (
        <div className="overflow-x-auto rounded-lg border">
          <table className="w-full text-sm">
            <thead className="bg-muted/40 text-muted-foreground text-xs">
              <tr>{['projects.name', 'props.status', 'projects.owner', 'projects.progress', 'projects.health', 'projects.overdue', 'props.dueDate', 'projects.daysLeft'].map(k => <th key={k} className="px-3 py-2 text-start font-medium">{t(k)}</th>)}</tr>
            </thead>
            <tbody>
              {projects.map(p => (
                <tr key={p.id} className="cursor-pointer border-t hover:bg-accent/30" onClick={() => navigate(TASK_ROUTES.project(spaceId, p.id))}>
                  <td className="px-3 py-2 font-medium">{p.icon} {p.name}</td>
                  <td className="px-3 py-2">{p.status?.name ?? '—'}</td>
                  <td className="px-3 py-2">{p.owner?.name ?? '—'}</td>
                  <td className="px-3 py-2"><div className="flex items-center gap-2"><Progress value={p.stats?.progress ?? 0} className="w-20" /><span className="text-xs">{p.stats?.progress ?? 0}%</span></div></td>
                  <td className="px-3 py-2"><HealthBadge project={p} /></td>
                  <td className={cn('px-3 py-2', (p.stats?.overdue ?? 0) > 0 && 'text-destructive-foreground')}>{p.stats?.overdue ?? 0}</td>
                  <td className="px-3 py-2">{p.due_date ?? '—'}</td>
                  <td className="px-3 py-2">{p.stats?.days_until_due ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NewProjectDialog spaceId={spaceId} open={open} onOpenChange={setOpen} onCreated={() => onCreated()} />
    </div>
  );
}

export function SpacePage() {
  const t = useTasksT();
  const { spaceId } = useParams();
  const { space, projects, users, error, reload, canEdit, isAdmin } = useSpaceData(spaceId);
  const openTask = useOpenTask();
  const { openQuickCreate, loadSpaces, spaces } = useTasksStore();
  const joined = spaces.find(s => s.id === spaceId)?.stats?.joined;
  const [tab, setTab] = useState<'tasks' | 'projects'>('tasks');
  const ctx: ViewCtx | null = useMemo(() => space && {
    space, projects, users, canEdit, openTask,
    createTask: d => openQuickCreate({ space_id: space.id, ...d }),
  }, [space, projects, users, canEdit, openTask, openQuickCreate]);
  if (error === 'not_found') return <NotFound />;
  if (!space || !ctx) return <div className="p-6"><Skeleton className="h-64" /></div>;
  const join = async () => {
    try { await spacesApi.join(space.id); await reload(); await loadSpaces(true); toast.success(t('space.joined')); } catch (e) { toast.error(apiErr(e).message); }
  };
  return (
    <TasksPage wide title={<span>{space.icon} {space.name}</span>} subtitle={space.description}
      actions={<>
        {joined === false && space.visibility === 'open' && <Button size="sm" variant="outline" onClick={join}>{t('space.join')}</Button>}
        <Button size="sm" variant="ghost" render={<Link to={TASK_ROUTES.dashboard(space.id)} />}><PieChart />{t('dashboard.title')}</Button>
        {isAdmin && <Button size="sm" variant="ghost" render={<Link to={TASK_ROUTES.settings(space.id)} />}><Settings />{t('settings.title')}</Button>}
        {canEdit && <Button size="sm" onClick={() => ctx.createTask()}><Plus />{t('task.new')}</Button>}
      </>}>
      <div className="flex gap-1 border-b">
        {(['tasks', 'projects'] as const).map(k => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === k ? 'border-primary font-medium' : 'border-transparent text-muted-foreground')}>{t(`space.tabs.${k}`)}</button>
        ))}
      </div>
      {tab === 'tasks' ? <TaskViews ctx={ctx} /> : <ProjectsList spaceId={space.id} projects={projects} canEdit={canEdit} onCreated={reload} />}
      <TaskSheet />
    </TasksPage>
  );
}

export function ProjectPage() {
  const t = useTasksT();
  const { spaceId, projectId } = useParams();
  const { space, projects, users, error, canEdit, isAdmin } = useSpaceData(spaceId);
  const openTask = useOpenTask();
  const navigate = useNavigate();
  const { openQuickCreate } = useTasksStore();
  const [project, setProject] = useState<Project | null>(null);
  const [notFound, setNotFound] = useState(false);
  const bodyDirty = useRef(false);
  useEffect(() => {
    if (!projectId) return;
    projectsApi.get(projectId).then(setProject).catch(e => { if (apiErr(e).status === 404) setNotFound(true); });
  }, [projectId]);
  const ctx: ViewCtx | null = useMemo(() => space && project && {
    space, projects, users, canEdit, openTask, projectId: project.id,
    createTask: d => openQuickCreate({ space_id: space.id, project_id: project.id, ...d }),
  }, [space, project, projects, users, canEdit, openTask, openQuickCreate]);
  if (error === 'not_found' || notFound) return <NotFound />;
  if (!space || !project || !ctx) return <div className="p-6"><Skeleton className="h-64" /></div>;

  const save = async (attrs: Record<string, unknown>) => {
    try {
      setProject(await projectsApi.update(project.id, { ...attrs, lock_version: project.lock_version }));
    } catch (e) {
      const err = apiErr(e);
      if (err.status === 409) { toast.error(t('conflict.description')); setProject(await projectsApi.get(project.id)); } else toast.error(err.message);
    }
  };
  const archive = async () => {
    if (!window.confirm(t('projects.confirmDelete'))) return;
    try { await projectsApi.destroy(project.id); navigate(TASK_ROUTES.space(space.id)); } catch (e) { toast.error(apiErr(e).message); }
  };
  const fields = (space.fields ?? []).filter(f => f.target === 'project');
  const st = project.stats;
  return (
    <TasksPage wide title={<span>{project.icon} {project.name}</span>}
      subtitle={<Link to={TASK_ROUTES.space(space.id)} className="inline-flex items-center gap-1 hover:underline"><ArrowLeft className="size-3.5" />{space.name}</Link>}
      actions={<>
        {isAdmin && <Button size="sm" variant="ghost" onClick={archive}>{t('projects.archive')}</Button>}
        {canEdit && <Button size="sm" onClick={() => ctx.createTask()}><Plus />{t('task.new')}</Button>}
      </>}>
      <div className="grid gap-4 lg:grid-cols-[1fr_22rem]">
        <div className="flex flex-col gap-3">
          {st && (
            <div className="flex flex-wrap items-center gap-4 rounded-lg border p-3 text-sm">
              <HealthBadge project={project} />
              <div className="flex items-center gap-2"><Progress value={st.progress} className="w-32" /><span>{st.progress}%</span></div>
              <span>{t('projects.stats', { done: st.done, total: st.total - st.cancelled })}</span>
              <span className={cn(st.overdue > 0 && 'text-destructive-foreground')}>{t('projects.overdueCount', { count: st.overdue })}</span>
              {st.days_until_due != null && <span>{t('projects.daysUntil', { count: st.days_until_due })}</span>}
            </div>
          )}
          <section>
            <h3 className="mb-1 font-medium text-sm">{t('projects.briefing')}</h3>
            <TaskRichEditor value={project.body} editable={canEdit} users={users} resetKey={`${project.id}-${project.lock_version}`} placeholder={t('projects.briefingPlaceholder')}
              onChange={() => { bodyDirty.current = true; }} onBlur={(doc: RichDoc) => { if (bodyDirty.current) { bodyDirty.current = false; void save({ body: doc }); } }} />
          </section>
        </div>
        <div className="rounded-lg border p-3">
          <PropRow label={t('props.status')}>
            <OptionPicker disabled={!canEdit} options={statusOptions(space.statuses, 'project')} value={project.status ? [project.status.id] : []} onChange={v => v[0] && save({ status_id: v[0] })}
              trigger={<span className="px-1 text-sm">{project.status?.name ?? '—'} <span className="text-muted-foreground text-xs">({t(`categories.${categoryOf(project.status_category)}`)})</span></span>} />
          </PropRow>
          <PropRow label={t('projects.owner')}>
            <OptionPicker disabled={!canEdit} allowClear options={userOptions(users)} value={project.owner ? [project.owner.id] : []} onChange={v => save({ owner_id: v[0] ?? null })}
              trigger={project.owner ? <span className="flex items-center gap-1 px-1 text-sm"><UserAvatar user={project.owner} size="size-5" />{project.owner.name}</span> : <span className="px-1">—</span>} />
          </PropRow>
          <PropRow label={t('projects.members')}>
            <OptionPicker disabled={!canEdit} multiple options={userOptions(users)} value={project.members.map(m => m.id)} onChange={v => save({ member_ids: v })}
              trigger={<span className="px-1 text-sm">{project.members.map(m => m.name).join(', ') || '—'}</span>} />
          </PropRow>
          <PropRow label={t('props.priority')}>
            <OptionPicker disabled={!canEdit} allowClear options={(space.priorities ?? []).map(p => ({ value: p.id, label: p.name, color: p.color }))} value={project.priority ? [project.priority.id] : []} onChange={v => save({ priority_id: v[0] ?? null })}
              trigger={<span className="px-1 text-sm">{project.priority?.name ?? '—'}</span>} />
          </PropRow>
          <PropRow label={t('props.startDate')}><input type="date" disabled={!canEdit} className="h-7 rounded border px-1 text-xs" value={toDateInput(project.start_date)} onChange={e => save({ start_date: e.target.value || null })} /></PropRow>
          <PropRow label={t('props.dueDate')}><input type="date" disabled={!canEdit} className="h-7 rounded border px-1 text-xs" value={toDateInput(project.due_date)} onChange={e => save({ due_date: e.target.value || null })} /></PropRow>
          {fields.map(f => (
            <PropRow key={f.id} label={f.name}>
              <CustomFieldCell field={f} users={users} value={project.custom_fields?.[f.id]} disabled={!canEdit} onSave={v => save({ custom_fields: { ...project.custom_fields, [f.id]: v } })} />
            </PropRow>
          ))}
        </div>
      </div>
      <TaskViews ctx={ctx} />
      <TaskSheet />
    </TasksPage>
  );
}


export function GatedSpacePage() { return <TasksGate><SpacePage /></TasksGate>; }
export function GatedProjectPage() { return <TasksGate><ProjectPage /></TasksGate>; }
