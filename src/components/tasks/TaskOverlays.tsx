import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetPopup } from '@/components/ui/sheet';
import { Search } from '@/components/icons';
import { projectsApi, spacesApi, tasksApi } from '@/services/tasks/tasksApi';
import type { Project, Task, TaskTemplate, TaskWrite } from '@/types/tasks';
import { apiErr, fromDateInput, TASK_ROUTES, toDateInput, useTasksT } from './lib';
import { OptionPicker, AssigneeAvatars, userOptions } from './shared';
import { useTasksStore } from './store';
import TaskDetailView from './detail/TaskDetailView';

/** Painel lateral da tarefa, controlado por `?task=<id>` (deep link). */
export function TaskSheet() {
  const [params, setParams] = useSearchParams();
  const id = params.get('task');
  const close = () => { params.delete('task'); setParams(params); };
  const open = (t: { id: string }) => { params.set('task', t.id); setParams(params); };
  return (
    <Sheet open={!!id} onOpenChange={o => !o && close()}>
      <SheetPopup side="right" className="max-w-3xl! overflow-y-auto p-5">
        {id && <TaskDetailView key={id} taskId={id} onOpenTask={open} onDeleted={close} />}
      </SheetPopup>
    </Sheet>
  );
}

/** Hook para abrir a tarefa no painel lateral da página atual. */
export function useOpenTask() {
  const [params, setParams] = useSearchParams();
  return (t: { id: string }) => { params.set('task', t.id); setParams(params); };
}

/** Criação rápida (atalho global e botões "Nova tarefa"), com template opcional. */
export function QuickCreateDialog() {
  const t = useTasksT();
  const navigate = useNavigate();
  const { quickCreate, closeQuickCreate, spaces, users, bump } = useTasksStore();
  const defaults = (quickCreate.defaults ?? {}) as TaskWrite;
  const usable = useMemo(() => spaces.filter(s => !s.archived_at && s.my_role !== 'guest'), [spaces]);
  const [spaceId, setSpaceId] = useState('');
  const [title, setTitle] = useState('');
  const [projectId, setProjectId] = useState<string | null>(null);
  const [assignees, setAssignees] = useState<string[]>([]);
  const [due, setDue] = useState('');
  const [projects, setProjects] = useState<Project[]>([]);
  const [templates, setTemplates] = useState<TaskTemplate[]>([]);
  const [templateId, setTemplateId] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!quickCreate.open) return;
    setSpaceId(defaults.space_id ?? usable.find(s => !s.is_default)?.id ?? usable[0]?.id ?? '');
    setTitle(defaults.title ?? '');
    setProjectId(defaults.project_id ?? null);
    setAssignees(defaults.assignee_ids ?? []);
    setDue(toDateInput(defaults.due_date));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [quickCreate.open]);
  useEffect(() => {
    if (!spaceId || !quickCreate.open) return;
    projectsApi.list({ space_id: spaceId }).then(setProjects).catch(() => setProjects([]));
    spacesApi.templates(spaceId, 'task').then(ts => {
      setTemplates(ts);
      setTemplateId(ts.find(x => x.is_default)?.id ?? null);
    }).catch(() => setTemplates([]));
  }, [spaceId, quickCreate.open]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!spaceId || (!title.trim() && !templateId)) return;
    setSaving(true);
    try {
      const body: TaskWrite = { ...defaults, space_id: spaceId, project_id: projectId, assignee_ids: assignees, due_date: due ? fromDateInput(due) : defaults.due_date ?? null };
      if (title.trim()) body.title = title.trim();
      if (templateId) body.template_id = templateId;
      const created = await tasksApi.create(body);
      bump();
      closeQuickCreate();
      toast.success(t('quick.created', { ref: created.reference }), {
        action: { label: t('quick.open'), onClick: () => navigate(TASK_ROUTES.task(created.reference)) },
      });
    } catch (err) {
      toast.error(apiErr(err, t('common.saveError')).message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={quickCreate.open} onOpenChange={o => !o && closeQuickCreate()}>
      <DialogPopup className="sm:max-w-lg">
        <form onSubmit={submit}>
          <DialogHeader><DialogTitle>{t('task.new')}</DialogTitle></DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <Input autoFocus placeholder={t('quick.titlePlaceholder')} value={title} onChange={e => setTitle(e.target.value)} />
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <OptionPicker options={usable.map(s => ({ value: s.id, label: `${s.icon ?? ''} ${s.name}`.trim() }))} value={spaceId ? [spaceId] : []} onChange={v => { if (v[0]) { setSpaceId(v[0]); setProjectId(null); } }}
                trigger={<span className="rounded border px-2 py-1">{t('props.space')}: {usable.find(s => s.id === spaceId)?.name ?? '—'}</span>} />
              <OptionPicker allowClear options={projects.map(p => ({ value: p.id, label: p.name }))} value={projectId ? [projectId] : []} onChange={v => setProjectId(v[0] ?? null)}
                trigger={<span className="rounded border px-2 py-1">{t('props.project')}: {projects.find(p => p.id === projectId)?.name ?? '—'}</span>} />
              <OptionPicker multiple options={userOptions(users)} value={assignees} onChange={setAssignees}
                trigger={<span className="flex items-center gap-1 rounded border px-2 py-1">{t('props.assignees')}: <AssigneeAvatars users={users.filter(u => assignees.includes(u.id))} /></span>} />
              <label className="flex items-center gap-1 rounded border px-2 py-0.5">{t('props.dueDate')}<input type="date" className="bg-transparent" value={due} onChange={e => setDue(e.target.value)} /></label>
              {templates.length > 0 && (
                <OptionPicker allowClear options={templates.map(x => ({ value: x.id, label: x.name }))} value={templateId ? [templateId] : []} onChange={v => setTemplateId(v[0] ?? null)}
                  trigger={<span className="rounded border px-2 py-1">{t('templates.template')}: {templates.find(x => x.id === templateId)?.name ?? t('templates.blank')}</span>} />
              )}
            </div>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" />}>{t('common.cancel')}</DialogClose>
            <Button type="submit" loading={saving} disabled={!spaceId || (!title.trim() && !templateId)}>{t('common.create')}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}

/** Busca rápida (Ctrl/Cmd+Shift+F) por ID, título e corpo. */
export function QuickSearchDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTasksT();
  const navigate = useNavigate();
  const [q, setQ] = useState('');
  const [res, setRes] = useState<{ tasks: Task[]; projects: Array<{ id: string; space_id: string; name: string }> }>({ tasks: [], projects: [] });
  useEffect(() => {
    if (q.trim().length < 2) { setRes({ tasks: [], projects: [] }); return; }
    const h = setTimeout(() => tasksApi.search(q.trim()).then(setRes).catch(() => undefined), 250);
    return () => clearTimeout(h);
  }, [q]);
  const go = (path: string) => { onOpenChange(false); setQ(''); navigate(path); };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-xl">
        <DialogPanel className="flex flex-col gap-2">
          <div className="relative">
            <Search className="-translate-y-1/2 absolute start-2.5 top-1/2 size-4 text-muted-foreground" />
            <Input autoFocus className="ps-8" placeholder={t('search.placeholder')} value={q} onChange={e => setQ(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter' && res.tasks[0]) go(TASK_ROUTES.task(res.tasks[0].reference)); }} />
          </div>
          <div className="max-h-96 overflow-y-auto">
            {res.tasks.map(x => (
              <button key={x.id} type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-accent" onClick={() => go(TASK_ROUTES.task(x.reference))}>
                <span className="text-muted-foreground text-xs">{x.reference}</span><span className="truncate">{x.title}</span>
              </button>
            ))}
            {res.projects.map(p => (
              <button key={p.id} type="button" className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-accent" onClick={() => go(TASK_ROUTES.project(p.space_id, p.id))}>
                <span className="text-muted-foreground text-xs">{t('props.project')}</span><span className="truncate">{p.name}</span>
              </button>
            ))}
            {q.trim().length >= 2 && res.tasks.length === 0 && res.projects.length === 0 && <p className="px-2 py-1.5 text-muted-foreground text-sm">{t('common.noResults')}</p>}
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/** Atalhos globais (Alt+N cria, Ctrl/Cmd+Shift+F busca) + diálogos. Montado no MainLayout com a flag ligada. */
export function TasksGlobalLayer() {
  const { openQuickCreate, loadSpaces, loadUsers } = useTasksStore();
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    void loadSpaces();
    void loadUsers();
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement)?.tagName;
      const typing = tag === 'INPUT' || tag === 'TEXTAREA' || (e.target as HTMLElement)?.isContentEditable;
      if (e.altKey && !e.ctrlKey && !e.metaKey && e.code === 'KeyN' && !typing) { e.preventDefault(); openQuickCreate(); }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.code === 'KeyF') { e.preventDefault(); setSearchOpen(true); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [openQuickCreate, loadSpaces, loadUsers]);
  return (
    <>
      <QuickCreateDialog />
      <QuickSearchDialog open={searchOpen} onOpenChange={setSearchOpen} />
    </>
  );
}
