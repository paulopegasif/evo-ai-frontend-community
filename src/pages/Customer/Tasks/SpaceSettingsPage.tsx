import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { ArrowLeft, GripVertical, Plus, Trash2, X } from '@/components/icons';
import { spacesApi } from '@/services/tasks/tasksApi';
import { apiErr, needsConfirmation, TASK_ROUTES, useTasksT } from '@/components/tasks/lib';
import { OptionPicker, TasksGate, TasksPage, userOptions } from '@/components/tasks/shared';
import { useTasksStore } from '@/components/tasks/store';
import TemplateEditor from '@/components/tasks/TemplateEditor';
import { FIELD_TYPES, STATUS_CATEGORIES, type FieldDefinition, type FieldOption, type Space, type SpaceMember, type SpaceRole, type TaskTemplate } from '@/types/tasks';
import { cn } from '@/utils/cn';
import { useSpaceData } from './useSpaceData';

const TABS = ['general', 'members', 'statuses', 'projectStatuses', 'priorities', 'fields', 'templates'] as const;
const newId = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

/** Lista reordenável por arrastar (drag nativo). */
function useReorder<T extends { id: string }>(items: T[], onReorder: (ids: string[]) => void) {
  const [drag, setDrag] = useState<string | null>(null);
  const handlers = (id: string) => ({
    draggable: true,
    onDragStart: () => setDrag(id),
    onDragOver: (e: React.DragEvent) => e.preventDefault(),
    onDrop: () => {
      if (!drag || drag === id) return;
      const ids = items.map(i => i.id).filter(x => x !== drag);
      ids.splice(ids.indexOf(id), 0, drag);
      setDrag(null);
      onReorder(ids);
    },
  });
  return handlers;
}

function General({ space, onSaved }: { space: Space; onSaved: () => void }) {
  const t = useTasksT();
  const navigate = useNavigate();
  const { loadSpaces } = useTasksStore();
  const [form, setForm] = useState({ name: space.name, icon: space.icon ?? '', color: space.color ?? '', description: space.description ?? '', prefix: space.prefix, visibility: space.visibility });
  const save = async () => {
    try { await spacesApi.update(space.id, form); toast.success(t('common.saved')); onSaved(); void loadSpaces(true); } catch (e) { toast.error(apiErr(e).message); }
  };
  const archive = async () => {
    if (!window.confirm(t('settings.confirmArchive'))) return;
    try { await spacesApi.destroy(space.id); await loadSpaces(true); navigate(TASK_ROUTES.my); } catch (e) { toast.error(apiErr(e).message); }
  };
  return (
    <div className="flex max-w-lg flex-col gap-3">
      <div className="flex gap-2">
        <Input className="w-16" value={form.icon} onChange={e => setForm({ ...form, icon: e.target.value.slice(0, 4) })} aria-label={t('space.icon')} />
        <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} aria-label={t('space.name')} />
        <input type="color" className="h-9 w-12 rounded border" value={form.color || '#6366f1'} onChange={e => setForm({ ...form, color: e.target.value })} aria-label={t('settings.color')} />
      </div>
      <Input value={form.prefix} maxLength={6} onChange={e => setForm({ ...form, prefix: e.target.value.replace(/[^A-Za-z]/g, '').toUpperCase() })} aria-label={t('space.prefixHint')} />
      <textarea className="min-h-20 rounded-md border bg-background p-2 text-sm" placeholder={t('settings.description')} value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} />
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.visibility === 'private'} onChange={e => setForm({ ...form, visibility: e.target.checked ? 'private' : 'open' })} />{t('space.private')}</label>
      <div className="flex gap-2">
        <Button onClick={save}>{t('common.save')}</Button>
        {!space.is_default && <Button variant="destructive-outline" onClick={archive}>{t('settings.archive')}</Button>}
      </div>
    </div>
  );
}

function Members({ space }: { space: Space }) {
  const t = useTasksT();
  const users = useTasksStore(s => s.users);
  const [members, setMembers] = useState<SpaceMember[]>([]);
  const load = () => spacesApi.members(space.id).then(setMembers).catch(e => toast.error(apiErr(e).message));
  useEffect(() => { void load(); }, [space.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); await load(); } catch (e) { toast.error(apiErr(e).message); } };
  const roles: SpaceRole[] = ['admin', 'member', 'guest'];
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <OptionPicker options={userOptions(users.filter(u => !members.some(m => m.user.id === u.id)))} value={[]} onChange={v => v[0] && act(() => spacesApi.addMember(space.id, v[0]!, 'member'))}
        trigger={<span className="flex items-center gap-1 rounded border px-2 py-1 text-sm"><Plus className="size-3.5" />{t('settings.addMember')}</span>} />
      <div className="divide-y rounded-lg border">
        {members.map(m => (
          <div key={m.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className="flex-1">{m.user.name} <span className="text-muted-foreground text-xs">{m.user.email}</span></span>
            <select className="h-8 rounded border bg-background px-2" value={m.role} onChange={e => act(() => spacesApi.updateMember(space.id, m.id, e.target.value as SpaceRole))}>
              {roles.map(r => <option key={r} value={r}>{t(`roles.${r}`)}</option>)}
            </select>
            <button type="button" onClick={() => window.confirm(t('settings.confirmRemoveMember')) && act(() => spacesApi.removeMember(space.id, m.id))}><Trash2 className="size-4 text-muted-foreground" /></button>
          </div>
        ))}
      </div>
      <p className="text-muted-foreground text-xs">{t('settings.membersHint')}</p>
    </div>
  );
}

function Statuses({ space, scope, onChanged }: { space: Space; scope: 'task' | 'project'; onChanged: () => void }) {
  const t = useTasksT();
  const list = (space.statuses ?? []).filter(s => s.scope === scope).sort((a, b) => a.position - b.position);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); onChanged(); } catch (e) { toast.error(apiErr(e).message); } };
  const drag = useReorder(list, ids => act(() => spacesApi.reorderStatuses(space.id, ids)));
  const remove = async (id: string) => {
    try { await spacesApi.deleteStatus(space.id, id); onChanged(); } catch (e) {
      const err = apiErr(e);
      if (err.details.requires_target) {
        const others = list.filter(s => s.id !== id);
        const choice = window.prompt(t('settings.moveToPrompt', { count: err.details.in_use as number, options: others.map((s, i) => `${i + 1}. ${s.name}`).join('\n') }), '1');
        const target = others[Number(choice) - 1];
        if (target) await act(() => spacesApi.deleteStatus(space.id, id, target.id));
      } else toast.error(err.message);
    }
  };
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <div className="divide-y rounded-lg border">
        {list.map(s => (
          <div key={s.id} {...drag(s.id)} className="flex items-center gap-2 px-2 py-1.5 text-sm">
            <GripVertical className="size-4 cursor-grab text-muted-foreground" />
            <input type="color" className="h-7 w-8 rounded border" defaultValue={s.color ?? '#94a3b8'} onBlur={e => e.target.value !== s.color && act(() => spacesApi.updateStatus(space.id, s.id, { color: e.target.value }))} />
            <Input size="sm" className="flex-1" defaultValue={s.name} onBlur={e => e.target.value.trim() && e.target.value !== s.name && act(() => spacesApi.updateStatus(space.id, s.id, { name: e.target.value.trim() }))} />
            <select className="h-8 rounded border bg-background px-2" value={s.category} onChange={e => act(() => spacesApi.updateStatus(space.id, s.id, { category: e.target.value as typeof s.category }))}>
              {STATUS_CATEGORIES.map(c => <option key={c} value={c}>{t(`categories.${c}`)}</option>)}
            </select>
            <label className="flex items-center gap-1 text-xs"><input type="radio" checked={s.is_default} onChange={() => act(() => spacesApi.updateStatus(space.id, s.id, { is_default: true }))} />{t('settings.default')}</label>
            <button type="button" onClick={() => remove(s.id)} aria-label={t('common.delete')}><Trash2 className="size-4 text-muted-foreground" /></button>
          </div>
        ))}
      </div>
      <div><Button size="sm" variant="outline" onClick={() => act(() => spacesApi.createStatus(space.id, { name: t('settings.newStatus'), category: 'todo', scope }))}><Plus />{t('settings.addStatus')}</Button></div>
      <p className="text-muted-foreground text-xs">{t('settings.statusHint')}</p>
    </div>
  );
}

function Priorities({ space, onChanged }: { space: Space; onChanged: () => void }) {
  const t = useTasksT();
  const list = [...(space.priorities ?? [])].sort((a, b) => a.position - b.position);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); onChanged(); } catch (e) { toast.error(apiErr(e).message); } };
  const drag = useReorder(list, ids => act(() => spacesApi.reorderPriorities(space.id, ids)));
  const remove = (id: string) => {
    const others = list.filter(p => p.id !== id);
    const choice = window.prompt(t('settings.priorityMovePrompt', { options: others.map((p, i) => `${i + 1}. ${p.name}`).join('\n') }), '');
    if (choice === null) return;
    void act(() => spacesApi.deletePriority(space.id, id, others[Number(choice) - 1]?.id));
  };
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <div className="divide-y rounded-lg border">
        {list.map(p => (
          <div key={p.id} {...drag(p.id)} className="flex items-center gap-2 px-2 py-1.5 text-sm">
            <GripVertical className="size-4 cursor-grab text-muted-foreground" />
            <input type="color" className="h-7 w-8 rounded border" defaultValue={p.color ?? '#94a3b8'} onBlur={e => e.target.value !== p.color && act(() => spacesApi.updatePriority(space.id, p.id, { color: e.target.value }))} />
            <Input size="sm" className="flex-1" defaultValue={p.name} onBlur={e => e.target.value.trim() && e.target.value !== p.name && act(() => spacesApi.updatePriority(space.id, p.id, { name: e.target.value.trim() }))} />
            <label className="flex items-center gap-1 text-xs">{t('settings.weight')}<Input size="sm" type="number" className="w-16" defaultValue={p.weight} onBlur={e => Number(e.target.value) !== p.weight && act(() => spacesApi.updatePriority(space.id, p.id, { weight: Number(e.target.value) }))} /></label>
            <button type="button" onClick={() => remove(p.id)} aria-label={t('common.delete')}><Trash2 className="size-4 text-muted-foreground" /></button>
          </div>
        ))}
      </div>
      <div><Button size="sm" variant="outline" onClick={() => act(() => spacesApi.createPriority(space.id, { name: t('settings.newPriority'), weight: 0 }))}><Plus />{t('settings.addPriority')}</Button></div>
    </div>
  );
}

function OptionsEditor({ options, onChange }: { options: FieldOption[]; onChange: (o: FieldOption[]) => void }) {
  const t = useTasksT();
  const [name, setName] = useState('');
  return (
    <div className="flex flex-wrap items-center gap-1">
      {options.map(o => (
        <span key={o.id} className="flex items-center gap-1 rounded bg-muted px-1.5 py-0.5 text-xs">
          <input type="color" className="size-4" defaultValue={o.color ?? '#94a3b8'} onBlur={e => onChange(options.map(x => (x.id === o.id ? { ...x, color: e.target.value } : x)))} />
          {o.name}
          <button type="button" onClick={() => window.confirm(t('settings.confirmRemoveOption')) && onChange(options.filter(x => x.id !== o.id))}><X className="size-3" /></button>
        </span>
      ))}
      <Input size="sm" className="w-32" placeholder={t('settings.addOption')} value={name} onChange={e => setName(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter' && name.trim()) { onChange([...options, { id: newId(), name: name.trim(), color: null }]); setName(''); } }} />
    </div>
  );
}

function Fields({ space, onChanged }: { space: Space; onChanged: () => void }) {
  const t = useTasksT();
  const [target, setTarget] = useState<'task' | 'project'>('task');
  const list = (space.fields ?? []).filter(f => f.target === target).sort((a, b) => a.position - b.position);
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); onChanged(); } catch (e) { toast.error(apiErr(e).message); } };
  const drag = useReorder(list, ids => act(() => spacesApi.reorderFields(space.id, ids)));
  const remove = async (f: FieldDefinition) => {
    try { await spacesApi.deleteField(space.id, f.id); onChanged(); } catch (e) {
      const err = apiErr(e);
      if (needsConfirmation(err) && window.confirm(t('settings.confirmDeleteField', { count: err.details.affected as number }))) await act(() => spacesApi.deleteField(space.id, f.id, true));
      else if (!needsConfirmation(err)) toast.error(err.message);
    }
  };
  return (
    <div className="flex max-w-3xl flex-col gap-2">
      <div className="flex gap-1">
        {(['task', 'project'] as const).map(x => <button key={x} type="button" onClick={() => setTarget(x)} className={cn('rounded px-2 py-1 text-sm', target === x && 'bg-accent font-medium')}>{t(`settings.fieldTarget.${x}`)}</button>)}
      </div>
      <div className="divide-y rounded-lg border">
        {list.map(f => (
          <div key={f.id} {...drag(f.id)} className="flex flex-col gap-1 px-2 py-2 text-sm">
            <div className="flex items-center gap-2">
              <GripVertical className="size-4 cursor-grab text-muted-foreground" />
              <Input size="sm" className="flex-1" defaultValue={f.name} onBlur={e => e.target.value.trim() && e.target.value !== f.name && act(() => spacesApi.updateField(space.id, f.id, { name: e.target.value.trim() }))} />
              <span className="text-muted-foreground text-xs">{t(`fieldTypes.${f.field_type}`)}</span>
              <button type="button" onClick={() => remove(f)} aria-label={t('common.delete')}><Trash2 className="size-4 text-muted-foreground" /></button>
            </div>
            {(f.field_type === 'select' || f.field_type === 'multi_select') && (
              <div className="ps-6"><OptionsEditor options={f.options ?? []} onChange={o => act(() => spacesApi.updateField(space.id, f.id, { options: o }))} /></div>
            )}
          </div>
        ))}
      </div>
      <OptionPicker options={FIELD_TYPES.map(ft => ({ value: ft, label: t(`fieldTypes.${ft}`) }))} value={[]}
        onChange={v => v[0] && act(() => spacesApi.createField(space.id, { name: t('settings.newField'), field_type: v[0] as FieldDefinition['field_type'], target, options: [] }))}
        trigger={<span className="flex items-center gap-1 rounded border px-2 py-1 text-sm"><Plus className="size-3.5" />{t('settings.addField')}</span>} />
    </div>
  );
}

function Templates({ space }: { space: Space }) {
  const t = useTasksT();
  const [list, setList] = useState<TaskTemplate[]>([]);
  const [editing, setEditing] = useState<TaskTemplate | 'new-task' | 'new-project' | null>(null);
  const load = () => spacesApi.templates(space.id).then(setList).catch(e => toast.error(apiErr(e).message));
  useEffect(() => { void load(); }, [space.id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (editing) {
    const tpl = typeof editing === 'string' ? null : editing;
    const kind = tpl?.kind ?? (editing === 'new-project' ? 'project' : 'task');
    return <TemplateEditor space={space} template={tpl} kind={kind} onDone={() => { setEditing(null); void load(); }} />;
  }
  return (
    <div className="flex max-w-2xl flex-col gap-2">
      <div className="flex gap-2">
        <Button size="sm" variant="outline" onClick={() => setEditing('new-task')}><Plus />{t('templates.newTask')}</Button>
        {space.my_role === 'admin' && <Button size="sm" variant="outline" onClick={() => setEditing('new-project')}><Plus />{t('templates.newProject')}</Button>}
      </div>
      <div className="divide-y rounded-lg border">
        {list.map(tp => (
          <div key={tp.id} className="flex items-center gap-2 px-3 py-2 text-sm">
            <button type="button" className="flex-1 text-start hover:underline" onClick={() => setEditing(tp)}>{tp.name}</button>
            <span className="text-muted-foreground text-xs">{t(`templates.kind.${tp.kind}`)}{tp.is_default ? ` · ${t('settings.default')}` : ''}</span>
            <button type="button" onClick={async () => { if (window.confirm(t('templates.confirmDelete'))) { try { await spacesApi.deleteTemplate(space.id, tp.id); void load(); } catch (e) { toast.error(apiErr(e).message); } } }}><Trash2 className="size-4 text-muted-foreground" /></button>
          </div>
        ))}
        {list.length === 0 && <p className="px-3 py-2 text-muted-foreground text-sm">{t('templates.empty')}</p>}
      </div>
    </div>
  );
}

function Settings() {
  const t = useTasksT();
  const { spaceId } = useParams();
  const { space, reload, isAdmin } = useSpaceData(spaceId);
  const [tab, setTab] = useState<(typeof TABS)[number]>('general');
  if (!space) return <div className="p-6"><Skeleton className="h-64" /></div>;
  return (
    <TasksPage title={`${t('settings.title')} · ${space.name}`} subtitle={<Link to={TASK_ROUTES.space(space.id)} className="inline-flex items-center gap-1 hover:underline"><ArrowLeft className="size-3.5" />{space.name}</Link>}>
      <div className="flex flex-wrap gap-1 border-b">
        {TABS.filter(k => isAdmin || k === 'templates').map(k => (
          <button key={k} type="button" onClick={() => setTab(k)} className={cn('-mb-px border-b-2 px-3 py-1.5 text-sm', tab === k ? 'border-primary font-medium' : 'border-transparent text-muted-foreground')}>{t(`settings.tabs.${k}`)}</button>
        ))}
      </div>
      {!isAdmin && tab !== 'templates' ? <p className="text-muted-foreground text-sm">{t('settings.adminOnly')}</p>
        : tab === 'general' ? <General space={space} onSaved={reload} />
          : tab === 'members' ? <Members space={space} />
            : tab === 'statuses' ? <Statuses space={space} scope="task" onChanged={reload} />
              : tab === 'projectStatuses' ? <Statuses space={space} scope="project" onChanged={reload} />
                : tab === 'priorities' ? <Priorities space={space} onChanged={reload} />
                  : tab === 'fields' ? <Fields space={space} onChanged={reload} />
                    : <Templates space={space} />}
    </TasksPage>
  );
}

export default function SpaceSettingsPage() { return <TasksGate><Settings /></TasksGate>; }
