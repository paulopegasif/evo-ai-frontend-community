import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { format } from 'date-fns';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Paperclip, Reply, Trash2, X } from '@/components/icons';
import { tasksApi } from '@/services/tasks/tasksApi';
import { useAuthStore } from '@/store/authStore';
import type { RichDoc, TaskActivity, TaskAttachment, TaskComment, TaskDetail, TaskUser } from '@/types/tasks';
import { apiErr, userLabel, useTasksT } from '../lib';
import { UserAvatar } from '../shared';
import TaskRichEditor, { EMPTY_DOC, isDocEmpty } from '../TaskRichEditor';

const MAX = 40 * 1024 * 1024;
const fmt = (iso: string) => format(new Date(iso), 'dd/MM/yyyy HH:mm');
const fileUrl = (url: string) => (url.startsWith('http') ? url : `${import.meta.env.VITE_API_URL ?? ''}${url}`);

export function AttachmentList({ files, onRemove }: { files: TaskAttachment[]; onRemove?: (f: TaskAttachment) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {files.map(f => (
        <div key={f.id} className="group relative flex items-center gap-2 rounded border bg-card p-1.5 text-xs">
          {f.content_type?.startsWith('image/') ? <img src={fileUrl(f.url)} alt={f.filename} className="size-12 rounded object-cover" /> : <Paperclip className="size-4" />}
          <a href={fileUrl(f.url)} target="_blank" rel="noopener noreferrer" className="max-w-40 truncate hover:underline">{f.filename}</a>
          <span className="text-muted-foreground">{Math.ceil(f.byte_size / 1024)} KB</span>
          {onRemove && <button type="button" onClick={() => onRemove(f)} className="text-muted-foreground"><X className="size-3" /></button>}
        </div>
      ))}
    </div>
  );
}

function describe(a: TaskActivity, t: (k: string, o?: Record<string, unknown>) => string, users: TaskUser[]): string[] {
  const name = (v: unknown) => (v && typeof v === 'object' ? String((v as { name?: string; title?: string }).name ?? (v as { title?: string }).title ?? '') : v == null ? '—' : String(v).slice(0, 10));
  if (a.action === 'updated') {
    return Object.entries(a.changes).map(([field, ch]) => {
      const c = ch as { from: unknown; to: unknown };
      return t('activity.changed', { field: t(`activity.fields.${field}`, { defaultValue: field }), from: name(c.from), to: name(c.to) });
    });
  }
  if (a.action === 'people_changed') {
    const nm = (ids: unknown) => (Array.isArray(ids) ? ids.map(id => userLabel(users.find(u => u.id === id)) || '?').join(', ') : '');
    const out: string[] = [];
    if ((a.changes.added as string[])?.length) out.push(t('activity.assigneesAdded', { names: nm(a.changes.added) }));
    if ((a.changes.removed as string[])?.length) out.push(t('activity.assigneesRemoved', { names: nm(a.changes.removed) }));
    return out;
  }
  return [t(`activity.actions.${a.action}`, { defaultValue: a.action, ...Object.fromEntries(Object.entries(a.changes).map(([k, v]) => [k, typeof v === 'object' ? name(v) : v])) })];
}

function Composer({ users, onSubmit, autoFocusKey, compact }: { users: TaskUser[]; onSubmit: (body: RichDoc, files: File[]) => Promise<boolean>; autoFocusKey?: string; compact?: boolean }) {
  const t = useTasksT();
  const [doc, setDoc] = useState<RichDoc>(EMPTY_DOC);
  const [files, setFiles] = useState<File[]>([]);
  const [key, setKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const submit = async () => {
    if (isDocEmpty(doc) && files.length === 0) return;
    setBusy(true);
    const ok = await onSubmit(doc, files);
    setBusy(false);
    if (ok) { setDoc(EMPTY_DOC); setFiles([]); setKey(k => k + 1); }
  };
  return (
    <div className="flex flex-col gap-1.5">
      <TaskRichEditor key={`${autoFocusKey}-${key}`} value={doc} onChange={setDoc} onSubmit={submit} users={users} compact={compact} placeholder={t('comments.placeholder')} />
      {files.length > 0 && <div className="flex flex-wrap gap-1 text-xs">{files.map(f => <span key={f.name} className="rounded bg-muted px-1.5 py-0.5">{f.name}</span>)}</div>}
      <div className="flex items-center gap-2">
        <input ref={input} type="file" multiple hidden onChange={e => {
          const picked = [...(e.target.files ?? [])];
          const big = picked.find(f => f.size > MAX);
          if (big) toast.error(t('attachments.tooBig', { name: big.name }));
          setFiles(fs => [...fs, ...picked.filter(f => f.size <= MAX)]);
          e.target.value = '';
        }} />
        <Button size="sm" variant="ghost" onClick={() => input.current?.click()}><Paperclip />{t('attachments.attach')}</Button>
        <Button size="sm" className="ms-auto" loading={busy} onClick={submit}>{t('comments.send')}</Button>
      </div>
    </div>
  );
}

/** Comentários (com respostas) e histórico intercalados em ordem cronológica. */
export function TaskFeed({ task, users }: { task: TaskDetail; users: TaskUser[] }) {
  const t = useTasksT();
  const me = useAuthStore(s => s.currentUser?.id);
  const [comments, setComments] = useState<TaskComment[]>([]);
  const [activities, setActivities] = useState<TaskActivity[]>([]);
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDoc, setEditDoc] = useState<RichDoc | null>(null);

  const load = useCallback(() => {
    tasksApi.comments(task.id).then(setComments).catch(() => setComments([]));
    tasksApi.activities(task.id).then(setActivities).catch(() => setActivities([]));
  }, [task.id]);
  useEffect(() => { load(); }, [load, task.updated_at]);

  const items = useMemo(() => {
    const roots = comments.filter(c => !c.parent_id).map(c => ({ kind: 'c' as const, at: c.created_at, c }));
    const acts = activities.map(a => ({ kind: 'a' as const, at: a.created_at, a }));
    return [...roots, ...acts].sort((x, y) => x.at.localeCompare(y.at));
  }, [comments, activities]);

  const post = async (body: RichDoc, files: File[], parentId?: string | null) => {
    try {
      await tasksApi.addComment(task.id, body, parentId, files);
      setReplyTo(null);
      load();
      return true;
    } catch (e) { toast.error(apiErr(e).message); return false; }
  };
  const saveEdit = async (c: TaskComment) => {
    if (!editDoc) return;
    try { await tasksApi.updateComment(task.id, c.id, editDoc); setEditing(null); load(); } catch (e) { toast.error(apiErr(e).message); }
  };
  const remove = async (c: TaskComment) => {
    if (!window.confirm(t('comments.confirmDelete'))) return;
    try { await tasksApi.deleteComment(task.id, c.id); load(); } catch (e) { toast.error(apiErr(e).message); }
  };

  const renderComment = (c: TaskComment, reply = false) => (
    <div key={c.id} id={`comment-${c.id}`} className={reply ? 'ms-8 mt-2' : ''}>
      <div className="flex items-center gap-2 text-xs">
        {c.author && <UserAvatar user={c.author} size="size-5" />}
        <span className="font-medium">{userLabel(c.author)}</span>
        <span className="text-muted-foreground">{fmt(c.created_at)}{c.edited_at && ` · ${t('comments.edited')}`}</span>
        {!c.deleted && (
          <span className="ms-auto flex gap-1">
            {!reply && <button type="button" title={t('comments.reply')} onClick={() => setReplyTo(c.id)}><Reply className="size-3.5 text-muted-foreground" /></button>}
            {c.author?.id === me && <button type="button" className="text-muted-foreground text-xs" onClick={() => { setEditing(c.id); setEditDoc(c.body); }}>{t('common.edit')}</button>}
            <button type="button" title={t('common.delete')} onClick={() => remove(c)}><Trash2 className="size-3.5 text-muted-foreground" /></button>
          </span>
        )}
      </div>
      <div className="ms-7 mt-1">
        {c.deleted ? <p className="text-muted-foreground text-sm italic">{t('comments.removed')}</p>
          : editing === c.id ? (
            <div className="flex flex-col gap-1">
              <TaskRichEditor value={c.body} onChange={setEditDoc} users={users} compact onSubmit={() => saveEdit(c)} />
              <div className="flex gap-1"><Button size="xs" onClick={() => saveEdit(c)}>{t('common.save')}</Button><Button size="xs" variant="ghost" onClick={() => setEditing(null)}>{t('common.cancel')}</Button></div>
            </div>
          ) : <TaskRichEditor value={c.body} editable={false} resetKey={`${c.id}-${c.edited_at}`} />}
        {c.attachments.length > 0 && <div className="mt-1"><AttachmentList files={c.attachments} /></div>}
      </div>
      {!reply && comments.filter(r => r.parent_id === c.id).map(r => renderComment(r, true))}
      {replyTo === c.id && <div className="ms-8 mt-2"><Composer users={users} compact autoFocusKey={c.id} onSubmit={(b, f) => post(b, f, c.id)} /></div>}
    </div>
  );

  return (
    <section className="flex flex-col gap-3">
      <h3 className="font-medium text-sm">{t('comments.title')}</h3>
      {items.map(it => it.kind === 'c' ? renderComment(it.c) : (
        <div key={it.a.id} className="flex flex-col text-muted-foreground text-xs">
          {describe(it.a, t, users).map((line, i) => (
            <span key={i}><b className="font-medium text-foreground/80">{userLabel(it.a.actor) || t('activity.system')}</b> {line} · {fmt(it.a.created_at)}</span>
          ))}
        </div>
      ))}
      <Composer users={users} onSubmit={(b, f) => post(b, f, null)} />
    </section>
  );
}
