import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Input } from '@/components/ui/input';
import { ArrowUp, ExternalLink, GripVertical, Lock, Plus, X } from '@/components/icons';
import { tasksApi } from '@/services/tasks/tasksApi';
import { contactsService } from '@/services/contacts/contactsService';
import type { Task, TaskDetail, TaskRef } from '@/types/tasks';
import { cn } from '@/utils/cn';
import { apiErr, useTasksT } from '../lib';
import { StatusPill } from '../shared';
import { saveTask } from '../views/common';

/** Busca de tarefas (por ID ou título) para dependências. */
function TaskSearch({ onPick, exclude }: { onPick: (t: Task) => void; exclude: string[] }) {
  const t = useTasksT();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Task[]>([]);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const h = setTimeout(() => tasksApi.search(q.trim()).then(r => setHits(r.tasks.filter(x => !exclude.includes(x.id)))).catch(() => setHits([])), 250);
    return () => clearTimeout(h);
  }, [q, exclude]);
  return (
    <div className="relative">
      <Input size="sm" placeholder={t('deps.search')} value={q} onChange={e => setQ(e.target.value)} />
      {hits.length > 0 && (
        <div className="absolute z-20 mt-1 w-full rounded-md border bg-popover p-1 shadow-lg">
          {hits.map(h => (
            <button key={h.id} type="button" className="flex w-full gap-2 rounded px-2 py-1 text-start text-sm hover:bg-accent" onClick={() => { onPick(h); setQ(''); setHits([]); }}>
              <span className="text-muted-foreground text-xs">{h.reference}</span><span className="truncate">{h.title}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function RefRow({ r, onOpen, onRemove }: { r: TaskRef; onOpen: () => void; onRemove?: () => void }) {
  return (
    <div className="flex items-center gap-2 py-0.5 text-sm">
      <StatusPill status={r.status} category={r.status_category} />
      <button type="button" className="truncate text-start hover:underline" onClick={onOpen}><span className="text-muted-foreground text-xs">{r.reference}</span> {r.title}</button>
      {onRemove && <button type="button" className="ms-auto text-muted-foreground hover:text-foreground" onClick={onRemove}><X className="size-3.5" /></button>}
    </div>
  );
}

interface Props { task: TaskDetail; canEdit: boolean; onChange: (t: TaskDetail) => void; onOpen: (t: { id: string; reference: string }) => void }

export function SubtasksSection({ task, canEdit, onOpen, onChange }: Props) {
  const t = useTasksT();
  const [subs, setSubs] = useState<Task[]>([]);
  const [title, setTitle] = useState('');
  const [dragId, setDragId] = useState<string | null>(null);
  const load = () => tasksApi.subtasks(task.id).then(setSubs).catch(() => setSubs([]));
  useEffect(() => { void load(); }, [task.id, task.updated_at]); // eslint-disable-line react-hooks/exhaustive-deps

  const add = async () => {
    if (!title.trim()) return;
    try {
      await tasksApi.create({ space_id: task.space_id, parent_task_id: task.id, title: title.trim() });
      setTitle('');
      void load();
    } catch (e) { toast.error(apiErr(e).message); }
  };
  const toggle = async (s: Task) => {
    const r = await saveTask(s, { status_category: s.status_category === 'done' ? 'todo' : 'done' }, t);
    if (r) void load();
  };
  const promote = async (s: Task) => {
    try { await tasksApi.move(s.id, { parent_task_id: null }); void load(); onChange(await tasksApi.get(task.id)); } catch (e) { toast.error(apiErr(e).message); }
  };
  const drop = async (target: Task) => {
    const src = subs.find(s => s.id === dragId);
    setDragId(null);
    if (!src || src.id === target.id) return;
    try { await tasksApi.reorder(src.id, target.position); void load(); } catch (e) { toast.error(apiErr(e).message); }
  };
  const done = subs.filter(s => s.status_category === 'done').length;
  return (
    <section>
      <h3 className="mb-1 font-medium text-sm">{t('task.subtasks')} {subs.length > 0 && <span className="text-muted-foreground">{done}/{subs.length}</span>}</h3>
      {subs.map(s => (
        <div key={s.id} draggable={canEdit} onDragStart={() => setDragId(s.id)} onDragOver={e => e.preventDefault()} onDrop={() => drop(s)}
          className={cn('group flex items-center gap-2 rounded px-1 py-0.5 text-sm hover:bg-accent/40', dragId === s.id && 'opacity-50')}>
          {canEdit && <GripVertical className="size-3.5 cursor-grab text-muted-foreground" />}
          <input type="checkbox" disabled={!canEdit} checked={s.status_category === 'done'} onChange={() => toggle(s)} />
          <button type="button" className={cn('flex-1 truncate text-start hover:underline', s.status_category === 'done' && 'text-muted-foreground line-through')} onClick={() => onOpen(s)}>{s.title}</button>
          {s.overdue && <span className="text-destructive-foreground text-xs">{t('task.overdue')}</span>}
          {canEdit && <button type="button" title={t('task.promote')} className="invisible text-muted-foreground group-hover:visible" onClick={() => promote(s)}><ArrowUp className="size-3.5" /></button>}
        </div>
      ))}
      {canEdit && task.depth < 4 && (
        <div className="mt-1 flex items-center gap-1">
          <Plus className="size-3.5 text-muted-foreground" />
          <Input size="sm" className="border-transparent shadow-none" placeholder={t('task.addSubtask')} value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} />
        </div>
      )}
    </section>
  );
}

export function DependenciesSection({ task, canEdit, onChange, onOpen }: Props) {
  const t = useTasksT();
  const add = async (blocker: Task) => {
    try { onChange(await tasksApi.addDependency(task.id, blocker.id)); } catch (e) { toast.error(apiErr(e).message); }
  };
  const remove = async (id: string) => {
    try { onChange(await tasksApi.removeDependency(task.id, id)); } catch (e) { toast.error(apiErr(e).message); }
  };
  return (
    <section className="flex flex-col gap-1">
      <h3 className="flex items-center gap-1 font-medium text-sm">{task.blocked && <Lock className="size-3.5 text-warning-foreground" />}{t('deps.blockedBy')}</h3>
      {task.blockers.map(b => <RefRow key={b.id} r={b} onOpen={() => onOpen(b)} onRemove={canEdit ? () => remove(b.id) : undefined} />)}
      {canEdit && <TaskSearch onPick={add} exclude={[task.id, ...task.blockers.map(b => b.id)]} />}
      {task.blocking.length > 0 && (
        <>
          <h3 className="mt-2 font-medium text-sm">{t('deps.blocking')}</h3>
          {task.blocking.map(b => <RefRow key={b.id} r={b} onOpen={() => onOpen(b)} />)}
        </>
      )}
    </section>
  );
}

export function LinksSection({ task, canEdit, onChange }: Props) {
  const t = useTasksT();
  const [types, setTypes] = useState<string[]>([]);
  const [type, setType] = useState('Contact');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<Array<{ id: string; label: string }>>([]);
  useEffect(() => { tasksApi.linkTypes().then(r => setTypes(r.map(x => x.type))).catch(() => setTypes([])); }, []);
  useEffect(() => {
    if (q.trim().length < 2) { setHits([]); return; }
    const h = setTimeout(async () => {
      try {
        if (type === 'Contact') {
          const res = await contactsService.searchContacts({ q: q.trim(), per_page: 8 } as never);
          setHits(((res as { data?: Array<{ id: string; name?: string; phone_number?: string }> }).data ?? []).map(c => ({ id: String(c.id), label: c.name || c.phone_number || String(c.id) })));
        } else {
          setHits([{ id: q.trim(), label: q.trim() }]);
        }
      } catch { setHits([]); }
    }, 250);
    return () => clearTimeout(h);
  }, [q, type]);
  const reload = async () => onChange(await tasksApi.get(task.id));
  const add = async (id: string) => {
    try { await tasksApi.addLink(task.id, type, id); setQ(''); setHits([]); await reload(); } catch (e) { toast.error(apiErr(e).message); }
  };
  const remove = async (id: string) => {
    try { await tasksApi.removeLink(task.id, id); await reload(); } catch (e) { toast.error(apiErr(e).message); }
  };
  return (
    <section className="flex flex-col gap-1">
      <h3 className="font-medium text-sm">{t('links.title')}</h3>
      {task.pipeline_item && (
        <Link className="flex items-center gap-1 text-primary text-sm hover:underline" to={`/pipelines/${task.pipeline_item.pipeline_id}`}>
          <ExternalLink className="size-3.5" />{t('links.card')}: {task.pipeline_item.title ?? task.pipeline_item.id}
        </Link>
      )}
      {task.links.map(l => (
        <div key={l.id} className="flex items-center gap-2 text-sm">
          <span className="text-muted-foreground text-xs">{t(`links.types.${l.linkable_type}`, { defaultValue: l.linkable_type })}</span>
          {l.path ? <Link className="truncate text-primary hover:underline" to={l.path}>{l.label}</Link> : <span className="truncate">{l.label}</span>}
          {canEdit && <button type="button" className="ms-auto text-muted-foreground" onClick={() => remove(l.id)}><X className="size-3.5" /></button>}
        </div>
      ))}
      {canEdit && types.length > 0 && (
        <div className="relative flex gap-1">
          <select className="h-8 rounded border bg-background px-1 text-xs" value={type} onChange={e => setType(e.target.value)}>
            {types.map(ty => <option key={ty} value={ty}>{t(`links.types.${ty}`, { defaultValue: ty })}</option>)}
          </select>
          <Input size="sm" placeholder={type === 'Contact' ? t('links.searchContact') : t('links.enterId')} value={q} onChange={e => setQ(e.target.value)} />
          {hits.length > 0 && (
            <div className="absolute top-full z-20 mt-1 w-full rounded-md border bg-popover p-1 shadow-lg">
              {hits.map(h => <button key={h.id} type="button" className="block w-full rounded px-2 py-1 text-start text-sm hover:bg-accent" onClick={() => add(h.id)}>{h.label}</button>)}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
