import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { CornerDownRight, Plus, Trash2 } from '@/components/icons';
import { spacesApi } from '@/services/tasks/tasksApi';
import type { Space, TaskTemplate, TemplatePayload, TemplateTaskSpec } from '@/types/tasks';
import { apiErr, useTasksT } from './lib';
import { OptionPicker, priorityOptions, statusOptions, userOptions } from './shared';
import { useTasksStore } from './store';
import TaskRichEditor from './TaskRichEditor';

const slug = (s: string, i: number) => `${s.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '') || 't'}_${i}`;

function NodeEditor({ node, onChange, onRemove, space, depth, keys }: {
  node: TemplateTaskSpec; onChange: (n: TemplateTaskSpec) => void; onRemove?: () => void; space: Space; depth: number; keys?: string[];
}) {
  const t = useTasksT();
  const users = useTasksStore(s => s.users);
  const subs = node.subtasks ?? [];
  const num = (v: string) => (v === '' ? null : Number(v));
  return (
    <div className="flex flex-col gap-1.5" style={{ paddingInlineStart: depth ? 16 : 0 }}>
      <div className="flex flex-wrap items-center gap-1.5 text-xs">
        {depth > 0 && <CornerDownRight className="size-3.5 text-muted-foreground" />}
        <Input size="sm" className="w-56" placeholder={t('templates.taskTitle')} value={node.title ?? ''} onChange={e => onChange({ ...node, title: e.target.value })} />
        <OptionPicker allowClear options={statusOptions(space.statuses)} value={node.status_id ? [node.status_id] : []} onChange={v => onChange({ ...node, status_id: v[0] ?? null })}
          trigger={<span className="rounded border px-1.5 py-1">{space.statuses?.find(s => s.id === node.status_id)?.name ?? t('props.status')}</span>} />
        <OptionPicker allowClear options={priorityOptions(space.priorities)} value={node.priority_id ? [node.priority_id] : []} onChange={v => onChange({ ...node, priority_id: v[0] ?? null })}
          trigger={<span className="rounded border px-1.5 py-1">{space.priorities?.find(p => p.id === node.priority_id)?.name ?? t('props.priority')}</span>} />
        <OptionPicker multiple options={userOptions(users)} value={node.assignee_ids ?? []} onChange={v => onChange({ ...node, assignee_ids: v })}
          trigger={<span className="rounded border px-1.5 py-1">{t('props.assignees')} ({node.assignee_ids?.length ?? 0})</span>} />
        <label className="flex items-center gap-1">{t('templates.startIn')}<Input size="sm" type="number" className="w-14" value={node.start_in_days ?? ''} onChange={e => onChange({ ...node, start_in_days: num(e.target.value) })} /></label>
        <label className="flex items-center gap-1">{t('templates.dueIn')}<Input size="sm" type="number" className="w-14" value={node.due_in_days ?? ''} onChange={e => onChange({ ...node, due_in_days: num(e.target.value) })} /></label>
        <label className="flex items-center gap-1">{t('props.estimateHours')}<Input size="sm" type="number" className="w-14" value={node.estimate_hours ?? ''} onChange={e => onChange({ ...node, estimate_hours: num(e.target.value) })} /></label>
        {keys && (
          <OptionPicker multiple options={keys.filter(k => k !== node.key).map(k => ({ value: k, label: k }))} value={node.blocked_by ?? []} onChange={v => onChange({ ...node, blocked_by: v })}
            trigger={<span className="rounded border px-1.5 py-1">{t('deps.blockedBy')} ({node.blocked_by?.length ?? 0})</span>} />
        )}
        {depth < 4 && <button type="button" title={t('task.addSubtask')} onClick={() => onChange({ ...node, subtasks: [...subs, { title: '' }] })}><Plus className="size-3.5" /></button>}
        {onRemove && <button type="button" onClick={onRemove}><Trash2 className="size-3.5 text-muted-foreground" /></button>}
        {keys && node.key && <span className="text-muted-foreground">#{node.key}</span>}
      </div>
      {subs.map((s, i) => (
        <NodeEditor key={i} node={s} space={space} depth={depth + 1}
          onChange={n => onChange({ ...node, subtasks: subs.map((x, j) => (j === i ? n : x)) })}
          onRemove={() => onChange({ ...node, subtasks: subs.filter((_, j) => j !== i) })} />
      ))}
    </div>
  );
}

/** Editor de template de tarefa (árvore) ou de projeto (lista de tarefas com chaves e dependências). */
export default function TemplateEditor({ space, template, kind, onDone }: { space: Space; template: TaskTemplate | null; kind: 'task' | 'project'; onDone: () => void }) {
  const t = useTasksT();
  const users = useTasksStore(s => s.users);
  const [name, setName] = useState(template?.name ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [isDefault, setIsDefault] = useState(template?.is_default ?? false);
  const [payload, setPayload] = useState<TemplatePayload>(template?.payload ?? (kind === 'task' ? { task: { title: '', subtasks: [] } } : { project: {}, tasks: [] }));
  const tasks = payload.tasks ?? [];
  const keys = tasks.map(x => x.key!).filter(Boolean);

  const save = async () => {
    const clean: TemplatePayload = kind === 'project'
      ? { ...payload, tasks: tasks.map((x, i) => ({ ...x, key: x.key || slug(x.title ?? '', i) })) }
      : payload;
    try {
      const body = { name: name.trim(), description, is_default: isDefault, payload: clean, kind };
      if (template) await spacesApi.updateTemplate(space.id, template.id, body);
      else await spacesApi.createTemplate(space.id, body);
      toast.success(t('common.saved'));
      onDone();
    } catch (e) { toast.error(apiErr(e).message); }
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Input className="w-72" placeholder={t('templates.name')} value={name} onChange={e => setName(e.target.value)} />
        <label className="flex items-center gap-1 text-sm"><input type="checkbox" checked={isDefault} onChange={e => setIsDefault(e.target.checked)} />{t('templates.isDefault')}</label>
      </div>
      <Input placeholder={t('templates.description')} value={description} onChange={e => setDescription(e.target.value)} />
      {kind === 'task' ? (
        <>
          <NodeEditor node={payload.task ?? {}} space={space} depth={0} onChange={n => setPayload({ task: n })} />
          <h3 className="font-medium text-sm">{t('task.body')}</h3>
          <TaskRichEditor value={payload.task?.body ?? null} users={users} onChange={doc => setPayload(p => ({ task: { ...p.task, body: doc } }))} />
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <Input size="sm" className="w-56" placeholder={t('templates.projectName')} value={payload.project?.name ?? ''} onChange={e => setPayload({ ...payload, project: { ...payload.project, name: e.target.value } })} />
            <label className="flex items-center gap-1">{t('templates.duration')}<Input size="sm" type="number" className="w-16" value={payload.project?.duration_days ?? ''} onChange={e => setPayload({ ...payload, project: { ...payload.project, duration_days: e.target.value === '' ? null : Number(e.target.value) } })} /></label>
          </div>
          <p className="text-muted-foreground text-xs">{t('templates.relativeHint')}</p>
          {tasks.map((node, i) => (
            <NodeEditor key={i} node={node} space={space} depth={0} keys={keys}
              onChange={n => setPayload({ ...payload, tasks: tasks.map((x, j) => (j === i ? { ...n, key: x.key || slug(n.title ?? '', i) } : x)) })}
              onRemove={() => setPayload({ ...payload, tasks: tasks.filter((_, j) => j !== i) })} />
          ))}
          <div><Button size="sm" variant="outline" onClick={() => setPayload({ ...payload, tasks: [...tasks, { title: '', key: `t_${tasks.length}` }] })}><Plus />{t('templates.addTask')}</Button></div>
        </>
      )}
      <div className="flex gap-2">
        <Button disabled={!name.trim()} onClick={save}>{t('common.save')}</Button>
        <Button variant="ghost" onClick={onDone}>{t('common.cancel')}</Button>
      </div>
    </div>
  );
}
