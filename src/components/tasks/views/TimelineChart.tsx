import { useMemo, useRef, useState, type PointerEvent as RPointerEvent } from 'react';
import { addDays, differenceInCalendarDays, format, startOfDay } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { cn } from '@/utils/cn';
import { parseDate, useTasksT } from '../lib';

const PX: Record<TimelineScale, number> = { day: 40, week: 16, month: 5 };
const ROW = 32;
const LABEL_W = 240;

export type TimelineScale = 'day' | 'week' | 'month';
export type DragMode = 'move' | 'start' | 'end';

export interface TimelineItem {
  id: string;
  label: string;
  reference?: string | null;
  start: string | null | undefined;
  due: string | null | undefined;
  tone?: 'default' | 'done' | 'overdue';
}

interface Props {
  items: TimelineItem[];
  deps?: Array<{ from: string; to: string }>;
  scale: TimelineScale;
  onScaleChange: (s: TimelineScale) => void;
  canEdit: boolean;
  onOpen: (id: string) => void;
  /** Fim do arraste: `delta` em dias (≠ 0). */
  onDragEnd: (id: string, mode: DragMode, delta: number) => void;
}

type DragState = { id: string; mode: DragMode; x0: number; delta: number };

/** Barras do início à entrega, com dependências, hoje e arraste (mover / esticar pontas). */
export default function TimelineChart({ items, deps = [], scale, onScaleChange, canEdit, onOpen, onDragEnd }: Props) {
  const t = useTasksT();
  const px = PX[scale];
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);
  dragRef.current = drag;

  const dated = useMemo(() => items.filter(x => x.start || x.due), [items]);
  const undated = useMemo(() => items.filter(x => !x.start && !x.due), [items]);
  const range = useMemo(() => {
    const today = startOfDay(new Date());
    const all = dated.flatMap(x => [parseDate(x.start), parseDate(x.due)]).filter(Boolean) as Date[];
    const min = all.length ? new Date(Math.min(...all.map(d => d.getTime()), today.getTime())) : today;
    const max = all.length ? new Date(Math.max(...all.map(d => d.getTime()), today.getTime())) : today;
    return { from: addDays(startOfDay(min), -7), days: Math.max(differenceInCalendarDays(max, min) + 21, 42) };
  }, [dated]);

  const span = (item: TimelineItem) => {
    const s = startOfDay(parseDate(item.start) ?? parseDate(item.due)!);
    const e = startOfDay(parseDate(item.due) ?? s);
    let a = differenceInCalendarDays(s, range.from);
    let b = differenceInCalendarDays(e, range.from);
    if (drag?.id === item.id) {
      if (drag.mode !== 'end') a += drag.delta;
      if (drag.mode !== 'start') b += drag.delta;
      if (a > b) [a, b] = drag.mode === 'start' ? [b, b] : [a, a];
    }
    return { left: a * px, width: Math.max((b - a + 1) * px, 6) };
  };

  const begin = (e: RPointerEvent, id: string, mode: DragMode) => {
    if (!canEdit) return;
    e.stopPropagation();
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    setDrag({ id, mode, x0: e.clientX, delta: 0 });
  };
  const move = (e: RPointerEvent) => {
    const d = dragRef.current;
    if (d) setDrag({ ...d, delta: Math.round((e.clientX - d.x0) / px) });
  };
  const end = () => {
    const d = dragRef.current;
    setDrag(null);
    if (!d) return;
    if (d.delta === 0) onOpen(d.id);
    else onDragEnd(d.id, d.mode, d.delta);
  };

  const index = new Map(dated.map((x, i) => [x.id, i]));
  const todayX = differenceInCalendarDays(new Date(), range.from) * px;
  const ticks = Array.from({ length: range.days }, (_, i) => addDays(range.from, i));
  const width = range.days * px;
  const height = 32 + dated.length * ROW;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <div className="flex rounded-md border p-0.5">
          {(['day', 'week', 'month'] as const).map(s => (
            <button key={s} type="button" onClick={() => onScaleChange(s)} className={cn('rounded px-2 py-0.5 text-xs', scale === s && 'bg-accent font-medium')}>
              {t(`timeline.${s}`)}
            </button>
          ))}
        </div>
      </div>
      <div className="flex overflow-hidden rounded-lg border">
        <div className="shrink-0 border-e bg-background" style={{ width: LABEL_W }}>
          <div className="h-8 border-b px-2 py-1.5 text-muted-foreground text-xs">{t('props.title')}</div>
          {dated.map(item => (
            <button key={item.id} type="button" onClick={() => onOpen(item.id)} className="flex w-full items-center gap-2 truncate border-b px-2 text-start text-sm hover:bg-accent/30" style={{ height: ROW }}>
              {item.reference && <span className="text-muted-foreground text-xs">{item.reference}</span>}
              <span className="truncate">{item.label}</span>
            </button>
          ))}
        </div>
        <div className="min-w-0 flex-1 overflow-x-auto" onPointerMove={move} onPointerUp={end}>
          <div className="relative" style={{ width, height }}>
            <div className="absolute inset-x-0 top-0 flex h-8 border-b text-[10px] text-muted-foreground">
              {ticks.map((d, i) => {
                const show = scale === 'day' || (scale === 'week' && d.getDay() === 1) || (scale === 'month' && d.getDate() === 1);
                return show ? (
                  <span key={i} className="absolute top-1 whitespace-nowrap border-s ps-1" style={{ left: i * px }}>
                    {format(d, scale === 'month' ? 'MMM yy' : scale === 'week' ? 'dd/MM' : 'dd', { locale: ptBR })}
                  </span>
                ) : null;
              })}
            </div>
            <div className="absolute top-0 bottom-0 w-px bg-destructive" style={{ left: todayX }} title={t('calendar.today')} />
            <svg className="pointer-events-none absolute inset-0" width={width} height={height}>
              {deps.map(dep => {
                const a = dated.find(x => x.id === dep.from);
                const b = dated.find(x => x.id === dep.to);
                if (!a || !b) return null;
                const sa = span(a);
                const sb = span(b);
                const x1 = sa.left + sa.width;
                const y1 = 32 + index.get(a.id)! * ROW + ROW / 2;
                const x2 = sb.left;
                const y2 = 32 + index.get(b.id)! * ROW + ROW / 2;
                return <path key={`${dep.from}-${dep.to}`} d={`M${x1},${y1} C${x1 + 16},${y1} ${x2 - 16},${y2} ${x2},${y2}`} fill="none" stroke="currentColor" className="text-muted-foreground" strokeWidth={1.2} markerEnd="url(#timeline-arrow)" />;
              })}
              <defs>
                <marker id="timeline-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto-start-reverse">
                  <path d="M 0 0 L 10 5 L 0 10 z" fill="currentColor" />
                </marker>
              </defs>
            </svg>
            {dated.map((item, i) => {
              const sp = span(item);
              return (
                <div
                  key={item.id}
                  data-timeline-bar={item.id}
                  className={cn('absolute flex items-center rounded text-[11px] text-primary-foreground shadow-xs', item.tone === 'done' ? 'bg-success/70' : item.tone === 'overdue' ? 'bg-destructive/70' : 'bg-primary/80', canEdit && 'cursor-grab')}
                  style={{ left: sp.left, width: sp.width, top: 32 + i * ROW + 6, height: ROW - 12 }}
                  onPointerDown={e => begin(e, item.id, 'move')}
                  title={item.label}
                >
                  {canEdit && <span className="h-full w-1.5 cursor-ew-resize" onPointerDown={e => begin(e, item.id, 'start')} />}
                  <span className="flex-1 truncate px-1">{sp.width > 60 ? item.label : ''}</span>
                  {canEdit && <span className="h-full w-1.5 cursor-ew-resize" onPointerDown={e => begin(e, item.id, 'end')} />}
                </div>
              );
            })}
          </div>
        </div>
      </div>
      {undated.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium text-sm">{t('timeline.undated')} ({undated.length})</h3>
          <div className="flex flex-wrap gap-1">
            {undated.map(item => (
              <button key={item.id} type="button" onClick={() => onOpen(item.id)} className="rounded border bg-card px-2 py-1 text-xs">
                {item.reference ? `${item.reference} · ` : ''}{item.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
