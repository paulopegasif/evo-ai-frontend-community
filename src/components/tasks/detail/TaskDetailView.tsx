import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Bell, BellOff, CheckCircle, Maximize2, Paperclip, RefreshCw, Trash2 } from '@/components/icons';
import { projectsApi, tasksApi } from '@/services/tasks/tasksApi';
import { useAuthStore } from '@/store/authStore';
import type { Project, RichDoc, TaskDetail, TaskWrite } from '@/types/tasks';
import { TASK_TYPES } from '@/types/tasks';
import { apiErr, needsConfirmation, TASK_ROUTES, useTasksT } from '../lib';
import { AssigneeAvatars, OptionPicker, PropRow, UserAvatar, userOptions } from '../shared';
import { useTasksStore } from '../store';
import RecurrenceEditor from '../RecurrenceEditor';
import TaskRichEditor from '../TaskRichEditor';
import { saveTask } from '../views/common';
import { AssigneesCell, CustomFieldCell, DateCell, PriorityCell, StatusCell } from '../views/TaskCells';
import { AttachmentList, TaskFeed } from './TaskFeed';
import { DependenciesSection, LinksSection, SubtasksSection } from './TaskRelations';

interface Props {
  taskId: string;
  onOpenTask: (t: { id: string; reference: string }) => void;
  onDeleted?: () => void;
  full?: boolean;
}

export default function TaskDetailView({ taskId, onOpenTask, onDeleted, full = false }: Props) {
  const t = useTasksT();
  const me = useAuthStore(s => s.currentUser?.id);
  const { spaces, users, bump } = useTasksStore();
  const [task, setTask] = useState<TaskDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [conflict, setConflict] = useState(false);
  const [projects, setProjects] = useState<Project[]>([]);
  const [title, setTitle] = useState('');
  const bodyDirty = useRef(false);
  const fileInput = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    try {
      const d = await tasksApi.get(taskId);
      setTask(d);
      setTitle(d.title);
      setConflict(false);
      setError(null);
      bodyDirty.current = false;
    } catch (e) {
      const err = apiErr(e, t('common.loadError'));
      setError(err.status === 404 ? t('task.notFound') : err.message);
    }
  }, [taskId, t]);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (task?.space_id) projectsApi.list({ space_id: task.space_id }).then(setProjects).catch(() => setProjects([]));
  }, [task?.space_id]);

  if (error) return <Alert variant="error"><AlertDescription>{error}</AlertDescription></Alert>;
  if (!task) return <div className="flex flex-col gap-3 p-2"><Skeleton className="h-8 w-2/3" /><Skeleton className="h-40" /></div>;

  const space = spaces.find(s => s.id === task.space_id);
  const role = space?.my_role;
  const canEdit = role === 'admin' || role === 'member' || (!!space && space.visibility === 'open' && role !== 'guest');
  const fields = (space?.fields ?? []).filter(f => f.target === 'task');
  const following = task.followers.some(f => f.id === me);

  const apply = async (changes: TaskWrite, withVersion = false) => {
    const r = await saveTask(task, changes, t, { withVersion });
    if (r === 'conflict') { setConflict(true); return; }
    if (r) { setTask(r); bump(); }
  };
  const saveBody = (doc: RichDoc) => {
    if (!bodyDirty.current) return;
    bodyDirty.current = false;
    void apply({ body: doc }, true);
  };
  const complete = async (confirm = false, confirmBlocked = false) => {
    try {
      setTask(await tasksApi.complete(task.id, { confirm, confirmBlocked }));
      bump();
    } catch (e) {
      const err = apiErr(e);
      if (needsConfirmation(err)) {
        const msg = err.details.blocked ? t('confirm.completeBlocked') : t('confirm.closeWithSubtasks', { count: err.details.open_subtasks as number });
        if (window.confirm(msg)) await complete(confirm || !!err.details.open_subtasks, confirmBlocked || !!err.details.blocked);
      } else toast.error(err.message);
    }
  };
  const destroy = async (confirm = false) => {
    if (!confirm && !window.confirm(t('task.confirmDelete'))) return;
    try {
      await tasksApi.destroy(task.id, confirm);
      bump();
      onDeleted?.();
    } catch (e) {
      const err = apiErr(e);
      if (needsConfirmation(err) && window.confirm(t('confirm.deleteWithSubtasks', { count: err.details.subtask_count as number }))) await destroy(true);
      else if (!needsConfirmation(err)) toast.error(err.message);
    }
  };
  const upload = async (files: File[]) => {
    const big = files.find(f => f.size > 40 * 1024 * 1024);
    if (big) { toast.error(t('attachments.tooBig', { name: big.name })); return; }
    try { await tasksApi.uploadAttachments(task.id, files); await load(); } catch (e) { toast.error(apiErr(e).message); }
  };

  const recurrenceValue = task.recurrence;

  return (
    <div className="flex flex-col gap-5">
      {conflict && (
        <Alert variant="warning">
          <AlertDescription className="flex items-center gap-2">
            {t('conflict.description')}
            <Button size="xs" variant="outline" onClick={() => void load()}><RefreshCw />{t('conflict.reload')}</Button>
          </AlertDescription>
        </Alert>
      )}
      <div className="flex flex-wrap items-center gap-2 text-muted-foreground text-xs">
        <Link className="hover:underline" to={TASK_ROUTES.space(task.space.id)}>{task.space.icon} {task.space.name}</Link>
        {task.project && <>/<Link className="hover:underline" to={TASK_ROUTES.project(task.space.id, task.project.id)}>{task.project.name}</Link></>}
        {task.parent && <>/<button type="button" className="hover:underline" onClick={() => onOpenTask(task.parent!)}>{task.parent.reference}</button></>}
        <span className="font-medium text-foreground">{task.reference}</span>
        <span className="ms-auto flex items-center gap-1">
          <Button size="xs" variant="ghost" onClick={async () => { setTask(following ? await tasksApi.unfollow(task.id) : await tasksApi.follow(task.id)); }}>
            {following ? <BellOff /> : <Bell />}{following ? t('task.unfollow') : t('task.follow')}
          </Button>
          {!full && <Button size="icon-xs" variant="ghost" render={<Link to={TASK_ROUTES.task(task.reference)} />} aria-label={t('task.openFull')}><Maximize2 /></Button>}
          {canEdit && <Button size="icon-xs" variant="ghost" onClick={() => destroy()} aria-label={t('common.delete')}><Trash2 /></Button>}
        </span>
      </div>
      <div className="flex items-start gap-2">
        <Input className="h-auto border-transparent px-1 font-semibold text-xl shadow-none hover:border-input" value={title} disabled={!canEdit}
          onChange={e => setTitle(e.target.value)} onBlur={() => title.trim() && title !== task.title && apply({ title: title.trim() })} />
        {task.status_category !== 'done' && <Button size="sm" variant="outline" onClick={() => complete()}><CheckCircle />{t('task.complete')}</Button>}
      </div>
      {task.due_after_parent && <Alert variant="warning"><AlertDescription>{t('task.dueAfterParent')}</AlertDescription></Alert>}

      <div className="grid gap-x-6 md:grid-cols-2">
        <PropRow label={t('props.status')}>{space && <StatusCell task={task} space={space} onSave={apply} />}</PropRow>
        <PropRow label={t('props.priority')}>{space && <PriorityCell task={task} space={space} disabled={!canEdit} onSave={apply} />}</PropRow>
        <PropRow label={t('props.assignees')}><AssigneesCell task={task} users={users} disabled={!canEdit} onSave={apply} /></PropRow>
        <PropRow label={t('props.requester')}>
          <OptionPicker disabled={!canEdit} allowClear options={userOptions(users)} value={task.requester ? [task.requester.id] : []} onChange={v => apply({ requester_id: v[0] ?? null })}
            trigger={task.requester ? <span className="flex items-center gap-1 px-1 text-sm"><UserAvatar user={task.requester} size="size-5" />{task.requester.name}</span> : <span className="px-1 text-muted-foreground text-sm">—</span>} />
        </PropRow>
        <PropRow label={t('props.startDate')}><DateCell disabled={!canEdit} value={task.start_date} onSave={v => apply({ start_date: v })} /></PropRow>
        <PropRow label={t('props.dueDate')}><DateCell disabled={!canEdit} value={task.due_date} overdue={task.overdue} onSave={v => apply({ due_date: v })} /></PropRow>
        <PropRow label={t('props.project')}>
          <OptionPicker disabled={!canEdit || !!task.parent_task_id} allowClear options={projects.map(p => ({ value: p.id, label: p.name }))} value={task.project_id ? [task.project_id] : []}
            onChange={async v => { try { setTask(await tasksApi.move(task.id, { project_id: v[0] ?? null })); bump(); } catch (e) { toast.error(apiErr(e).message); } }}
            trigger={<span className="px-1 text-sm">{task.project?.name ?? '—'}</span>} />
        </PropRow>
        <PropRow label={t('props.space')}>
          <OptionPicker disabled={!canEdit || !!task.parent_task_id} options={spaces.filter(s => s.my_role !== 'guest' && !s.archived_at).map(s => ({ value: s.id, label: s.name }))} value={[task.space_id]}
            onChange={v => v[0] && v[0] !== task.space_id && window.confirm(t('confirm.moveSpace')) && apply({ space_id: v[0] } as TaskWrite)}
            trigger={<span className="px-1 text-sm">{task.space.name}</span>} />
        </PropRow>
        <PropRow label={t('props.estimateHours')}>
          <Input size="sm" type="number" disabled={!canEdit} defaultValue={task.estimate_hours ?? ''} className="h-7 w-24" key={`est-${task.lock_version}`}
            onBlur={e => { const v = e.target.value === '' ? null : Number(e.target.value); if (v !== task.estimate_hours) void apply({ estimate_hours: v }); }} />
        </PropRow>
        <PropRow label={t('props.taskType')}>
          <OptionPicker disabled={!canEdit} allowClear options={TASK_TYPES.map(x => ({ value: x, label: t(`taskTypes.${x}`) }))} value={task.task_type ? [task.task_type] : []}
            onChange={v => apply({ task_type: (v[0] as TaskWrite['task_type']) ?? null })} trigger={<span className="px-1 text-sm">{task.task_type ? t(`taskTypes.${task.task_type}`) : '—'}</span>} />
        </PropRow>
        {fields.map(f => (
          <PropRow key={f.id} label={f.name}>
            <CustomFieldCell field={f} value={task.custom_fields?.[f.id]} users={users} disabled={!canEdit} onSave={v => apply({ custom_fields: { ...task.custom_fields, [f.id]: v } })} />
          </PropRow>
        ))}
        <PropRow label={t('props.followers')}><AssigneeAvatars users={task.followers} max={6} /></PropRow>
      </div>

      <details className="rounded-lg border p-3" open={!!recurrenceValue}>
        <summary className="cursor-pointer font-medium text-sm">{t('recurrence.title')}{recurrenceValue ? ` · ${t(`recurrence.${recurrenceValue.freq}`)}` : ''}</summary>
        <div className="mt-2"><RecurrenceEditor disabled={!canEdit} value={recurrenceValue} onChange={r => apply({ recurrence: r })} /></div>
      </details>

      <section>
        <h3 className="mb-1 font-medium text-sm">{t('task.body')}</h3>
        <TaskRichEditor value={task.body} editable={canEdit} users={users} resetKey={`${task.id}-${task.lock_version}-${conflict}`} placeholder={t('task.bodyPlaceholder')}
          onChange={() => { bodyDirty.current = true; }} onBlur={saveBody} />
      </section>

      <SubtasksSection task={task} canEdit={canEdit} onChange={setTask} onOpen={onOpenTask} />
      <div className="grid gap-5 md:grid-cols-2">
        <DependenciesSection task={task} canEdit={canEdit} onChange={setTask} onOpen={onOpenTask} />
        <LinksSection task={task} canEdit={canEdit} onChange={setTask} onOpen={onOpenTask} />
      </div>

      <section className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <h3 className="font-medium text-sm">{t('attachments.title')}</h3>
          {canEdit && (
            <>
              <input ref={fileInput} type="file" multiple hidden onChange={e => { void upload([...(e.target.files ?? [])]); e.target.value = ''; }} />
              <Button size="xs" variant="ghost" onClick={() => fileInput.current?.click()}><Paperclip />{t('attachments.attach')}</Button>
            </>
          )}
        </div>
        <AttachmentList files={task.attachments} onRemove={canEdit ? async f => { try { await tasksApi.deleteAttachment(task.id, f.id); await load(); } catch (e) { toast.error(apiErr(e).message); } } : undefined} />
      </section>

      <TaskFeed task={task} users={users} />
    </div>
  );
}
