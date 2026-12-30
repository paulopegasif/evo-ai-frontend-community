import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, Plus } from '@/components/icons';
import { spacesApi, tasksApi } from '@/services/tasks/tasksApi';
import { apiErr, REFERENCE_RE, TASK_ROUTES, useTasksT } from '@/components/tasks/lib';
import { EmptyState, PriorityBadge, TasksGate, TasksPage } from '@/components/tasks/shared';
import { useTasksStore } from '@/components/tasks/store';
import { TaskSheet, useOpenTask } from '@/components/tasks/TaskOverlays';
import TaskDetailView from '@/components/tasks/detail/TaskDetailView';
import { saveTask } from '@/components/tasks/views/common';
import { DueLabel, StatusCell, TaskFlags } from '@/components/tasks/views/TaskCells';
import type { DashboardData, Space, Task } from '@/types/tasks';
import { cn } from '@/utils/cn';

type Tab = 'assigned' | 'created' | 'following' | 'done';
const GROUPS = ['overdue', 'today', 'next_7_days', 'later', 'no_date', 'done'] as const;

function NewSpaceDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const t = useTasksT();
  const navigate = useNavigate();
  const { loadSpaces } = useTasksStore();
  const [name, setName] = useState('');
  const [prefix, setPrefix] = useState('');
  const [icon, setIcon] = useState('');
  const [priv, setPriv] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const submit = async () => {
    try {
      const s = await spacesApi.create({ name: name.trim(), prefix: prefix.trim().toUpperCase(), icon: icon || null, visibility: priv ? 'private' : 'open' });
      await loadSpaces(true);
      onOpenChange(false);
      navigate(TASK_ROUTES.space(s.id));
    } catch (e) { setErr(apiErr(e).message); }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader><DialogTitle>{t('space.new')}</DialogTitle></DialogHeader>
        <DialogPanel className="flex flex-col gap-3">
          <div className="flex gap-2">
            <Input className="w-16" placeholder="📁" value={icon} onChange={e => setIcon(e.target.value.slice(0, 4))} aria-label={t('space.icon')} />
            <Input autoFocus placeholder={t('space.name')} value={name} onChange={e => setName(e.target.value)} />
          </div>
          <Input placeholder={t('space.prefixHint')} value={prefix} maxLength={6} onChange={e => setPrefix(e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase())} />
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={priv} onChange={e => setPriv(e.target.checked)} />{t('space.private')}</label>
          {err && <p className="text-destructive-foreground text-sm">{err}</p>}
        </DialogPanel>
        <DialogFooter>
          <DialogClose render={<Button variant="ghost" />}>{t('common.cancel')}</DialogClose>
          <Button disabled={!name.trim() || prefix.length < 2} onClick={submit}>{t('common.create')}</Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}

function MyTasks() {
  const t = useTasksT();
  const openTask = useOpenTask();
  const { spaces, version, openQuickCreate, loadSpaces } = useTasksStore();
  const [tab, setTab] = useState<Tab>('assigned');
  const [tasks, setTasks] = useState<Task[] | null>(null);
  const [newSpace, setNewSpace] = useState(false);
  const load = useCallback(() => tasksApi.my(tab).then(r => setTasks(r.data)).catch(e => { toast.error(apiErr(e).message); setTasks([]); }), [tab]);
  useEffect(() => { void load(); void loadSpaces(); }, [load, version, loadSpaces]);
  useEffect(() => { const f = () => void load(); window.addEventListener('focus', f); return () => window.removeEventListener('focus', f); }, [load]);
  const spaceOf = (id: string) => spaces.find(s => s.id === id);
  const others = spaces.filter(s => !s.archived_at && s.stats && !s.stats.joined && s.visibility === 'open');

  return (
    <TasksPage title={t('my.title')} actions={<>
      <Button size="sm" variant="outline" onClick={() => setNewSpace(true)}><Plus />{t('space.new')}</Button>
      <Button size="sm" onClick={() => openQuickCreate()}><Plus />{t('task.new')}</Button>
    </>}>
      <div className="flex gap-1 border-b">
        {(['assigned', 'created', 'following', 'done'] as Tab[]).map(k => (
          <button key={k} type="button" onClick={() => { setTab(k); setTasks(null); }} className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === k ? 'border-primary font-medium' : 'border-transparent text-muted-foreground')}>{t(`my.tabs.${k}`)}</button>
        ))}
      </div>
      {tasks === null ? <Skeleton className="h-48" /> : tasks.length === 0 ? <EmptyState title={t('my.empty')} /> : GROUPS.map(g => {
        const list = tasks.filter(x => (x.group ?? 'no_date') === g);
        if (list.length === 0) return null;
        return (
          <section key={g}>
            <h2 className={cn('mb-1 font-medium text-sm', g === 'overdue' && 'text-destructive-foreground')}>{t(`my.groups.${g}`)} <span className="text-muted-foreground">{list.length}</span></h2>
            <div className="divide-y rounded-lg border">
              {list.map(task => {
                const sp = spaceOf(task.space_id);
                return (
                  <div key={task.id} className="flex items-center gap-3 px-3 py-2 text-sm">
                    {sp ? <StatusCell task={task} space={sp} onSave={async ch => { if (await saveTask(task, ch, t)) void load(); }} /> : null}
                    <button type="button" className="min-w-0 flex-1 truncate text-start hover:underline" onClick={() => openTask(task)}>
                      <span className="me-2 text-muted-foreground text-xs">{task.reference}</span>{task.title}
                    </button>
                    <TaskFlags task={task} />
                    <PriorityBadge priority={task.priority} />
                    <Link to={sp ? TASK_ROUTES.space(sp.id) : '#'} className="hidden w-32 truncate text-muted-foreground text-xs hover:underline sm:block">{sp?.icon} {sp?.name}</Link>
                    <span className="w-20 text-end"><DueLabel task={task} /></span>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
      {others.length > 0 && (
        <section>
          <h2 className="mb-1 font-medium text-sm">{t('space.openSpaces')}</h2>
          <div className="flex flex-wrap gap-2">
            {others.map((s: Space) => (
              <Link key={s.id} to={TASK_ROUTES.space(s.id)} className="rounded-lg border px-3 py-2 text-sm hover:bg-accent/40">{s.icon} {s.name}</Link>
            ))}
          </div>
        </section>
      )}
      <NewSpaceDialog open={newSpace} onOpenChange={setNewSpace} />
      <TaskSheet />
    </TasksPage>
  );
}

function Dashboard() {
  const t = useTasksT();
  const { spaceId } = useParams();
  const navigate = useNavigate();
  const [data, setData] = useState<DashboardData | null>(null);
  const [space, setSpace] = useState<Space | null>(null);
  useEffect(() => {
    if (!spaceId) return;
    spacesApi.get(spaceId).then(setSpace).catch(() => undefined);
    spacesApi.dashboard(spaceId).then(setData).catch(e => toast.error(apiErr(e).message));
  }, [spaceId]);
  if (!spaceId || !data || !space) return <div className="p-6"><Skeleton className="h-64" /></div>;
  const open = (filters: unknown[]) => navigate(`${TASK_ROUTES.space(spaceId)}?view=table&filters=${encodeURIComponent(JSON.stringify(filters))}`);
  const OPEN = { field: 'status_category', op: 'in', value: ['todo', 'in_progress'] };
  const OVERDUE = { field: 'due_date', op: 'overdue' };
  const DONE = (days: number) => [{ field: 'status_category', op: 'in', value: ['done'] }, { field: 'completed_at', op: 'after', value: new Date(Date.now() - days * 864e5).toISOString().slice(0, 10) }];
  const Num = ({ label, value, onClick, danger }: { label: string; value: number | null; onClick?: () => void; danger?: boolean }) => (
    <button type="button" disabled={!onClick || value == null} onClick={onClick} className={cn('rounded px-1 text-start hover:underline disabled:no-underline', danger && value ? 'text-destructive-foreground' : '')}>
      {value ?? '—'} <span className="text-muted-foreground text-xs">{label}</span>
    </button>
  );
  const statusName = (id: string) => space.statuses?.find(s => s.id === id)?.name ?? id;
  const prioName = (id: string | null) => (id ? space.priorities?.find(p => p.id === id)?.name ?? id : t('common.none'));
  return (
    <TasksPage title={`${t('dashboard.title')} · ${space.name}`} subtitle={<Link to={TASK_ROUTES.space(spaceId)} className="inline-flex items-center gap-1 hover:underline"><ArrowLeft className="size-3.5" />{space.name}</Link>}>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {([['open', [OPEN]], ['overdue', [OVERDUE]], ['done_7d', DONE(7)], ['done_30d', DONE(30)]] as const).map(([k, f]) => (
          <button key={k} type="button" onClick={() => open([...f])} className="rounded-lg border p-4 text-start hover:bg-accent/30">
            <div className={cn('font-semibold text-3xl', k === 'overdue' && data.totals.overdue > 0 && 'text-destructive-foreground')}>{data.totals[k]}</div>
            <div className="text-muted-foreground text-sm">{t(`dashboard.totals.${k}`)}</div>
          </button>
        ))}
      </div>
      <section className="rounded-lg border">
        <h2 className="border-b px-3 py-2 font-medium text-sm">{t('dashboard.workload')}</h2>
        <table className="w-full text-sm">
          <tbody>
            {data.workload.map((w, i) => {
              const who = w.user ? { field: 'assignee', op: 'in', value: [w.user.id] } : { field: 'assignee', op: 'empty' };
              return (
                <tr key={w.user?.id ?? `none-${i}`} className="border-t">
                  <td className="px-3 py-2">{w.user?.name ?? t('dashboard.unassigned')}</td>
                  <td className="px-3 py-2"><Num label={t('dashboard.open')} value={w.open} onClick={() => open([OPEN, who])} /></td>
                  <td className="px-3 py-2"><Num danger label={t('dashboard.overdue')} value={w.overdue} onClick={() => open([OVERDUE, who])} /></td>
                  <td className="px-3 py-2 text-muted-foreground">{w.open_estimate_hours != null ? `${w.open_estimate_hours} h` : ''}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </section>
      <div className="grid gap-3 md:grid-cols-2">
        <section className="rounded-lg border p-3">
          <h2 className="mb-2 font-medium text-sm">{t('dashboard.byStatus')}</h2>
          {data.by_status.map(s => <div key={s.status_id}><Num label={statusName(s.status_id)} value={s.count} onClick={() => open([{ field: 'status', op: 'in', value: [s.status_id] }])} /></div>)}
        </section>
        <section className="rounded-lg border p-3">
          <h2 className="mb-2 font-medium text-sm">{t('dashboard.byPriority')}</h2>
          {data.by_priority.map(p => <div key={p.priority_id ?? 'none'}><Num label={prioName(p.priority_id)} value={p.count} onClick={() => open([OPEN, p.priority_id ? { field: 'priority', op: 'in', value: [p.priority_id] } : { field: 'priority', op: 'empty' }])} /></div>)}
        </section>
      </div>
      <section className="rounded-lg border p-3">
        <h2 className="mb-2 font-medium text-sm">{t('dashboard.atRisk')}</h2>
        {data.projects_at_risk.length === 0 ? <p className="text-muted-foreground text-sm">{t('dashboard.noRisk')}</p> : data.projects_at_risk.map(p => (
          <Link key={p.id} to={TASK_ROUTES.project(spaceId, p.id)} className="flex items-center gap-2 py-1 text-sm hover:underline">
            <span>{p.name}</span><span className={cn('text-xs', p.stats?.health === 'late' ? 'text-destructive-foreground' : 'text-warning-foreground')}>{t(`health.${p.stats?.health ?? 'at_risk'}`)}</span>
            <span className="text-muted-foreground text-xs">{p.stats?.progress}% · {t('projects.overdueCount', { count: p.stats?.overdue ?? 0 })}</span>
          </Link>
        ))}
      </section>
    </TasksPage>
  );
}

/** /tasks/t/:ref — por id ou referência (TECH-42, resolvida pela busca). */
function TaskFullPage() {
  const t = useTasksT();
  const { taskRef = '' } = useParams();
  const navigate = useNavigate();
  const [id, setId] = useState<string | null>(REFERENCE_RE.test(taskRef) ? null : taskRef);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    if (!REFERENCE_RE.test(taskRef)) { setId(taskRef); return; }
    tasksApi.search(taskRef).then(r => {
      const hit = r.tasks.find(x => x.reference.toUpperCase() === taskRef.toUpperCase());
      if (hit) setId(hit.id); else setMissing(true);
    }).catch(() => setMissing(true));
  }, [taskRef]);
  if (missing) return <TasksPage title={taskRef}><EmptyState title={t('task.notFound')} /></TasksPage>;
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-4xl p-4 md:p-6">
        {id ? <TaskDetailView key={id} taskId={id} full onOpenTask={x => navigate(TASK_ROUTES.task(x.reference || x.id))} onDeleted={() => navigate(TASK_ROUTES.my)} /> : <Skeleton className="h-64" />}
      </div>
    </div>
  );
}

export function MyTasksPage() { return <TasksGate><MyTasks /></TasksGate>; }
export function SpaceDashboardPage() { return <TasksGate><Dashboard /></TasksGate>; }
export function TaskPage() { return <TasksGate><TaskFullPage /></TasksGate>; }
