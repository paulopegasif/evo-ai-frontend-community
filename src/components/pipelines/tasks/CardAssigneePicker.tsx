import { useMemo } from 'react';
import { ChevronDown } from '@/components/icons';
import { AssigneeAvatars, OptionPicker, userOptions } from '@/components/tasks/shared';
import { userLabel } from '@/components/tasks/lib';
import type { TaskUser } from '@/types/tasks';
import type { User } from '@/types/users';

/** Seletor de vários responsáveis para os modais de tarefa do card (API legada aceita `assignee_ids`). */
export default function CardAssigneePicker({
  users,
  value,
  onChange,
  placeholder,
  disabled = false,
}: {
  users: User[];
  value: string[];
  onChange: (ids: string[]) => void;
  placeholder: string;
  disabled?: boolean;
}) {
  const taskUsers: TaskUser[] = useMemo(
    () => users.map(u => ({ id: u.id, name: u.name, email: u.email, avatar_url: u.avatar_url ?? null })),
    [users],
  );
  const selected = taskUsers.filter(u => value.includes(u.id));
  return (
    <OptionPicker
      multiple
      options={userOptions(taskUsers)}
      value={value}
      onChange={onChange}
      disabled={disabled}
      className="h-9 w-full justify-between gap-2 border px-3 text-sm"
      trigger={
        <>
          {selected.length === 0 ? (
            <span className="text-muted-foreground">{placeholder}</span>
          ) : (
            <span className="flex min-w-0 items-center gap-2">
              <AssigneeAvatars users={selected} />
              <span className="truncate">{selected.map(userLabel).join(', ')}</span>
            </span>
          )}
          <ChevronDown className="ms-auto size-4 shrink-0 opacity-60" />
        </>
      }
    />
  );
}
