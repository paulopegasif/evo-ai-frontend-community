import { useMemo, useState, type ReactNode } from 'react';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Popover, PopoverPopup, PopoverTrigger } from '@/components/ui/popover';
import { Skeleton } from '@/components/ui/skeleton';
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@/components/ui/empty';
import { Check, CheckSquare, Lock, Search } from '@/components/icons';
import { useGlobalConfig } from '@/contexts/GlobalConfigContext';
import { cn } from '@/utils/cn';
import type { StatusCategory, TaskPriority, TaskStatus, TaskUser } from '@/types/tasks';
import { initials, userLabel, useTasksT } from './lib';

const CATEGORY_DOT: Record<StatusCategory, string> = {
  todo: 'bg-muted-foreground/60',
  in_progress: 'bg-info',
  done: 'bg-success',
  cancelled: 'bg-destructive/60',
};

export function StatusPill({ status, category, className }: { status: TaskStatus | null | undefined; category?: StatusCategory; className?: string }) {
  const cat = status?.category ?? category ?? 'todo';
  return (
    <span className={cn('inline-flex max-w-full items-center gap-1.5 rounded-md border px-1.5 py-0.5 text-xs', className)}>
      <span
        className={cn('size-2 shrink-0 rounded-full', !status?.color && CATEGORY_DOT[cat])}
        style={status?.color ? { background: status.color } : undefined}
      />
      <span className="truncate">{status?.name ?? '—'}</span>
    </span>
  );
}

export function PriorityBadge({ priority }: { priority: TaskPriority | null | undefined }) {
  if (!priority) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <Badge variant="outline" size="sm" className="gap-1">
      <span className="size-1.5 rounded-full" style={{ background: priority.color ?? 'currentColor' }} />
      {priority.name}
    </Badge>
  );
}

export function UserAvatar({ user, size = 'size-6' }: { user: TaskUser; size?: string }) {
  return (
    <Avatar className={cn(size, 'border border-background')} title={userLabel(user)}>
      {user.avatar_url && <AvatarImage src={user.avatar_url} alt="" />}
      <AvatarFallback className="text-[10px]">{initials(userLabel(user))}</AvatarFallback>
    </Avatar>
  );
}

export function AssigneeAvatars({ users, max = 3 }: { users: TaskUser[]; max?: number }) {
  if (users.length === 0) return <span className="text-muted-foreground text-xs">—</span>;
  return (
    <span className="flex -space-x-1.5">
      {users.slice(0, max).map(u => (
        <UserAvatar key={u.id} user={u} />
      ))}
      {users.length > max && <span className="ms-2 text-muted-foreground text-xs">+{users.length - max}</span>}
    </span>
  );
}

export interface PickerOption {
  value: string;
  label: string;
  color?: string | null;
  hint?: string;
  icon?: ReactNode;
}

/** Lista com busca num popover; `multiple` mantém aberto e alterna valores. */
export function OptionPicker({
  options,
  value,
  onChange,
  trigger,
  multiple = false,
  allowClear = false,
  disabled = false,
  searchable = true,
  className,
}: {
  options: PickerOption[];
  value: string[];
  onChange: (value: string[]) => void;
  trigger: ReactNode;
  multiple?: boolean;
  allowClear?: boolean;
  disabled?: boolean;
  searchable?: boolean;
  className?: string;
}) {
  const t = useTasksT();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState('');
  const filtered = useMemo(
    () => options.filter(o => !q || o.label.toLowerCase().includes(q.toLowerCase())),
    [options, q],
  );
  const toggle = (v: string) => {
    if (multiple) onChange(value.includes(v) ? value.filter(x => x !== v) : [...value, v]);
    else {
      onChange([v]);
      setOpen(false);
    }
  };
  return (
    <Popover open={open} onOpenChange={o => { setOpen(o); if (!o) setQ(''); }}>
      <PopoverTrigger
        disabled={disabled}
        render={<button type="button" className={cn('inline-flex max-w-full items-center rounded-md text-start hover:bg-accent/60 disabled:opacity-60', className)} />}
      >
        {trigger}
      </PopoverTrigger>
      <PopoverPopup align="start" className="w-64 p-0">
        {searchable && options.length > 6 && (
          <div className="relative mb-1">
            <Search className="-translate-y-1/2 pointer-events-none absolute start-2 top-1/2 size-3.5 text-muted-foreground" />
            <Input size="sm" className="ps-6" value={q} onChange={e => setQ(e.target.value)} placeholder={t('common.search')} autoFocus />
          </div>
        )}
        <div className="max-h-64 overflow-y-auto">
          {allowClear && (
            <button type="button" className="flex w-full items-center rounded px-2 py-1.5 text-muted-foreground text-sm hover:bg-accent" onClick={() => { onChange([]); setOpen(false); }}>
              {t('common.none')}
            </button>
          )}
          {filtered.map(o => (
            <button
              key={o.value}
              type="button"
              className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-start text-sm hover:bg-accent"
              onClick={() => toggle(o.value)}
            >
              <span className="flex size-4 items-center justify-center">{value.includes(o.value) && <Check className="size-3.5" />}</span>
              {o.icon}
              {o.color && <span className="size-2 rounded-full" style={{ background: o.color }} />}
              <span className="flex-1 truncate">{o.label}</span>
              {o.hint && <span className="text-muted-foreground text-xs">{o.hint}</span>}
            </button>
          ))}
          {filtered.length === 0 && <p className="px-2 py-1.5 text-muted-foreground text-sm">{t('common.noResults')}</p>}
        </div>
      </PopoverPopup>
    </Popover>
  );
}

export const statusOptions = (statuses: TaskStatus[] | undefined, scope: 'task' | 'project' = 'task'): PickerOption[] =>
  (statuses ?? []).filter(s => s.scope === scope).sort((a, b) => a.position - b.position).map(s => ({ value: s.id, label: s.name, color: s.color }));
export const priorityOptions = (priorities: TaskPriority[] | undefined): PickerOption[] =>
  (priorities ?? []).map(p => ({ value: p.id, label: p.name, color: p.color }));
export const userOptions = (users: TaskUser[]): PickerOption[] =>
  users.map(u => ({ value: u.id, label: userLabel(u), icon: <UserAvatar user={u} size="size-5" /> }));

/** Só mostra a página com `tasksEnabled` no config público. */
export function TasksGate({ children }: { children: ReactNode }) {
  const t = useTasksT();
  const config = useGlobalConfig();
  if (config.setupLoading && config.tasksEnabled === undefined) {
    return (
      <div className="flex flex-col gap-4 p-6" aria-busy="true">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-40" />
      </div>
    );
  }
  if (!config.tasksEnabled) {
    return (
      <Empty className="h-full">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <Lock />
          </EmptyMedia>
          <EmptyTitle>{t('gate.title')}</EmptyTitle>
          <EmptyDescription>{t('gate.description')}</EmptyDescription>
        </EmptyHeader>
      </Empty>
    );
  }
  return <>{children}</>;
}

export function TasksPage({ title, subtitle, actions, children, wide = false }: { title: ReactNode; subtitle?: ReactNode; actions?: ReactNode; children: ReactNode; wide?: boolean }) {
  return (
    <div className="h-full overflow-y-auto">
      <div className={cn('mx-auto flex w-full flex-col gap-5 p-4 md:p-6', wide ? 'max-w-none' : 'max-w-6xl')}>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-semibold text-2xl text-foreground tracking-tight">{title}</h1>
            {subtitle && <div className="mt-1 text-muted-foreground text-sm">{subtitle}</div>}
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
        </div>
        {children}
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <Empty className="rounded-lg border border-dashed py-10">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <CheckSquare />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description && <EmptyDescription>{description}</EmptyDescription>}
      </EmptyHeader>
      {action}
    </Empty>
  );
}

export function PropRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[8rem_1fr] items-center gap-2 py-1 text-sm">
      <span className="text-muted-foreground">{label}</span>
      <div className="min-w-0">{children}</div>
    </div>
  );
}

export function SmallButton(props: React.ComponentProps<typeof Button>) {
  return <Button size="sm" variant="outline" {...props} />;
}
