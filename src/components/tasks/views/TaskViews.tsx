import { useCallback, useEffect, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogClose, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { CalendarDays, GanttChart, LayoutGrid, Save, Table, Trash2 } from './viewIcons';
import { spacesApi, tasksApi } from '@/services/tasks/tasksApi';
import type { SavedView, Task, ViewConfig, ViewType } from '@/types/tasks';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/utils/cn';
import { apiErr, queryFromConfig, useTasksT } from '../lib';
import { useTasksStore } from '../store';
import type { ViewCtx } from './common';
import FilterBar from './FilterBar';
import TaskBoard from './TaskBoard';
import TaskCalendar from './TaskCalendar';
import TaskTable from './TaskTable';
import TaskTimeline from './TaskTimeline';

const TYPES: ViewType[] = ['table', 'board', 'calendar', 'timeline'];
const TYPE_ICON = { table: Table, board: LayoutGrid, calendar: CalendarDays, timeline: GanttChart };

export default function TaskViews({ ctx }: { ctx: ViewCtx }) {
  const t = useTasksT();
  const [params, setParams] = useSearchParams();
  const userId = useAuthStore(s => s.currentUser?.id);
  const version = useTasksStore(s => s.version);
  const [views, setViews] = useState<SavedView[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [viewType, setViewType] = useState<ViewType>((params.get('view') as ViewType) || 'board');
  const [config, setConfig] = useState<ViewConfig>(() => {
    try { return params.get('filters') ? { filters: JSON.parse(params.get('filters')!) } : {}; } catch { return {}; }
  });
  const [tasks, setTasks] = useState<Task[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saveOpen, setSaveOpen] = useState(false);
  const [q, setQ] = useState(config.q ?? '');

  const scopedViews = useMemo(() => views.filter(v => (v.project_id ?? null) === (ctx.projectId ?? null) || (!ctx.projectId && !v.project_id)), [views, ctx.projectId]);

  useEffect(() => {
    spacesApi.views(ctx.space.id).then(vs => {
      setViews(vs);
      if (!params.get('filters') && !params.get('view')) {
        const def = vs.find(v => v.is_default && !v.project_id) ?? vs.find(v => (v.project_id ?? null) === (ctx.projectId ?? null));
        if (def) { setActiveId(def.id); setViewType(def.view_type); setConfig(def.config ?? {}); setQ(def.config?.q ?? ''); }
      }
    }).catch(() => setViews([]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx.space.id, ctx.projectId]);

  // Busca com atraso curto para não consultar a cada tecla.
  useEffect(() => {
    const h = setTimeout(() => setConfig(c => (c.q === q ? c : { ...c, q })), 300);
    return () => clearTimeout(h);
  }, [q]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await tasksApi.list({
        space_id: ctx.space.id, project_id: ctx.projectId, per_page: 200, ...queryFromConfig(config),
      });
      setTasks(res.data);
      setTotal(res.meta.total ?? res.data.length);
    } catch (e) {
      toast.error(apiErr(e, t('common.loadError')).message);
    } finally {
      setLoading(false);
    }
  }, [ctx.space.id, ctx.projectId, config, t]);

  useEffect(() => { void load(); }, [load, version]);
  useEffect(() => {
    const onFocus = () => void load();
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [load]);

  const selectView = (v: SavedView | null) => {
    setActiveId(v?.id ?? null);
    if (v) { setViewType(v.view_type); setConfig(v.config ?? {}); setQ(v.config?.q ?? ''); }
    if (params.get('filters') || params.get('view')) {
      params.delete('filters'); params.delete('view'); setParams(params, { replace: true });
    }
  };

  const active = views.find(v => v.id === activeId) ?? null;
  const canUpdate = active && (active.owner_id === userId || ctx.space.my_role === 'admin');

  const updateActive = async () => {
    if (!active) return;
    try {
      const v = await spacesApi.updateView(ctx.space.id, active.id, { view_type: viewType, config });
      setViews(vs => vs.map(x => (x.id === v.id ? v : x)));
      toast.success(t('views.saved'));
    } catch (e) { toast.error(apiErr(e).message); }
  };

  const removeActive = async () => {
    if (!active || !window.confirm(t('views.confirmDelete', { name: active.name }))) return;
    try {
      await spacesApi.deleteView(ctx.space.id, active.id);
      setViews(vs => vs.filter(x => x.id !== active.id));
      selectView(null);
    } catch (e) { toast.error(apiErr(e).message); }
  };

  const props = { tasks, ctx, config, onConfigChange: setConfig, onChanged: load };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-1 border-b">
        {scopedViews.map(v => (
          <button key={v.id} type="button" onClick={() => selectView(v)} className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', v.id === activeId ? 'border-primary font-medium' : 'border-transparent text-muted-foreground hover:text-foreground')}>
            {v.name}
            {!v.shared && <span className="ms-1 text-muted-foreground text-xs">({t('views.personal')})</span>}
          </button>
        ))}
        <div className="ms-auto flex items-center gap-1 pb-1">
          {canUpdate && <Button size="sm" variant="ghost" onClick={updateActive}><Save />{t('views.update')}</Button>}
          {canUpdate && !active?.is_default && <Button size="icon-sm" variant="ghost" onClick={removeActive} aria-label={t('common.delete')}><Trash2 /></Button>}
          {ctx.canEdit && <Button size="sm" variant="outline" onClick={() => setSaveOpen(true)}>{t('views.saveAs')}</Button>}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-md border p-0.5">
          {TYPES.map(vt => {
            const Icon = TYPE_ICON[vt];
            return (
              <button key={vt} type="button" onClick={() => setViewType(vt)} className={cn('flex items-center gap-1 rounded px-2 py-1 text-xs', viewType === vt && 'bg-accent font-medium')}>
                <Icon className="size-3.5" />{t(`viewTypes.${vt}`)}
              </button>
            );
          })}
        </div>
        <FilterBar ctx={ctx} config={{ ...config, q }} viewType={viewType} onChange={c => { if (c.q !== q) setQ(c.q ?? ''); setConfig({ ...c, q: config.q }); }} />
        <span className="ms-auto text-muted-foreground text-xs">{t('views.count', { count: total })}</span>
      </div>
      {loading && tasks.length === 0 ? (
        <Skeleton className="h-64" />
      ) : viewType === 'table' ? <TaskTable {...props} />
        : viewType === 'board' ? <TaskBoard {...props} />
          : viewType === 'calendar' ? <TaskCalendar {...props} />
            : <TaskTimeline {...props} />}
      <SaveViewDialog open={saveOpen} onOpenChange={setSaveOpen} onSave={async (name, shared) => {
        try {
          const v = await spacesApi.createView(ctx.space.id, { name, shared, view_type: viewType, config, project_id: ctx.projectId ?? null });
          setViews(vs => [...vs, v]);
          setActiveId(v.id);
          setSaveOpen(false);
        } catch (e) { toast.error(apiErr(e).message); }
      }} />
    </div>
  );
}

function SaveViewDialog({ open, onOpenChange, onSave }: { open: boolean; onOpenChange: (o: boolean) => void; onSave: (name: string, shared: boolean) => void }) {
  const t = useTasksT();
  const [name, setName] = useState('');
  const [shared, setShared] = useState(false);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="sm:max-w-sm">
        <form onSubmit={e => { e.preventDefault(); if (name.trim()) onSave(name.trim(), shared); }}>
          <DialogHeader><DialogTitle>{t('views.saveAs')}</DialogTitle></DialogHeader>
          <DialogPanel className="flex flex-col gap-3">
            <Input autoFocus placeholder={t('views.name')} value={name} onChange={e => setName(e.target.value)} />
            <label className="flex items-center gap-2 text-sm"><Checkbox checked={shared} onCheckedChange={c => setShared(c === true)} />{t('views.shared')}</label>
          </DialogPanel>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="ghost" />}>{t('common.cancel')}</DialogClose>
            <Button type="submit" disabled={!name.trim()}>{t('common.save')}</Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
