import { useEffect, useMemo, useRef, useState } from 'react';
import { Schema, type Node as PMNode, type MarkType, type NodeType } from 'prosemirror-model';
import { EditorState, Plugin, type Command, type Transaction } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { baseKeymap, chainCommands, exitCode, setBlockType, toggleMark, wrapIn } from 'prosemirror-commands';
import { history, redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { liftListItem, sinkListItem, splitListItem, wrapInList } from 'prosemirror-schema-list';
import { Bold, Code, Italic, List, ListChecks, ListTodo, Minus, Type } from '@/components/icons';
import { cn } from '@/utils/cn';
import './taskEditor.css';
import type { RichDoc, TaskUser } from '@/types/tasks';
import { userLabel, useTasksT } from './lib';

/** Schema igual à allowlist do backend (Tasks::RichText). */
export const taskSchema = new Schema({
  nodes: {
    doc: { content: 'block+' },
    paragraph: { group: 'block', content: 'inline*', parseDOM: [{ tag: 'p' }], toDOM: () => ['p', 0] },
    heading: {
      group: 'block', content: 'inline*', attrs: { level: { default: 1 } }, defining: true,
      parseDOM: [1, 2, 3].map(level => ({ tag: `h${level}`, attrs: { level } })),
      toDOM: n => [`h${n.attrs.level}`, 0],
    },
    blockquote: { group: 'block', content: 'block+', defining: true, parseDOM: [{ tag: 'blockquote' }], toDOM: () => ['blockquote', 0] },
    code_block: {
      group: 'block', content: 'text*', marks: '', code: true, defining: true,
      parseDOM: [{ tag: 'pre', preserveWhitespace: 'full' }], toDOM: () => ['pre', ['code', 0]],
    },
    horizontal_rule: { group: 'block', parseDOM: [{ tag: 'hr' }], toDOM: () => ['hr'] },
    bullet_list: { group: 'block', content: 'list_item+', parseDOM: [{ tag: 'ul:not([data-task])' }], toDOM: () => ['ul', 0] },
    ordered_list: { group: 'block', content: 'list_item+', parseDOM: [{ tag: 'ol' }], toDOM: () => ['ol', 0] },
    list_item: { content: 'paragraph block*', defining: true, parseDOM: [{ tag: 'li:not([data-task])' }], toDOM: () => ['li', 0] },
    task_list: { group: 'block', content: 'task_item+', parseDOM: [{ tag: 'ul[data-task]' }], toDOM: () => ['ul', { 'data-task': 'true', class: 'pm-task-list' }, 0] },
    task_item: {
      content: 'paragraph block*', defining: true, attrs: { checked: { default: false } },
      parseDOM: [{ tag: 'li[data-task]', getAttrs: d => ({ checked: (d as HTMLElement).dataset.checked === 'true' }) }],
      toDOM: n => ['li', { 'data-task': 'true', 'data-checked': String(n.attrs.checked) }, 0],
    },
    text: { group: 'inline' },
    hard_break: { inline: true, group: 'inline', selectable: false, parseDOM: [{ tag: 'br' }], toDOM: () => ['br'] },
    mention: {
      inline: true, group: 'inline', atom: true, selectable: true, attrs: { id: {}, label: { default: '' } },
      parseDOM: [{ tag: 'span[data-mention]', getAttrs: d => ({ id: (d as HTMLElement).dataset.id, label: (d as HTMLElement).textContent?.replace(/^@/, '') }) }],
      toDOM: n => ['span', { 'data-mention': 'true', 'data-id': n.attrs.id, class: 'pm-mention' }, `@${n.attrs.label}`],
    },
  },
  marks: {
    bold: { parseDOM: [{ tag: 'strong' }, { tag: 'b' }], toDOM: () => ['strong', 0] },
    italic: { parseDOM: [{ tag: 'em' }, { tag: 'i' }], toDOM: () => ['em', 0] },
    strike: { parseDOM: [{ tag: 's' }, { tag: 'del' }], toDOM: () => ['s', 0] },
    code: { parseDOM: [{ tag: 'code' }], toDOM: () => ['code', 0] },
    link: {
      attrs: { href: {} }, inclusive: false,
      parseDOM: [{ tag: 'a[href]', getAttrs: d => ({ href: (d as HTMLElement).getAttribute('href') }) }],
      toDOM: m => ['a', { href: m.attrs.href, target: '_blank', rel: 'noopener noreferrer' }, 0],
    },
  },
});

const S = taskSchema;
export const EMPTY_DOC: RichDoc = { type: 'doc', content: [{ type: 'paragraph' }] };

export function docFromJSON(json: RichDoc | null | undefined): PMNode {
  try {
    if (json && json.type === 'doc') return S.nodeFromJSON(json);
  } catch {
    // corpo inválido: começa vazio
  }
  return S.nodeFromJSON(EMPTY_DOC);
}

export function isDocEmpty(json: RichDoc | null | undefined): boolean {
  if (!json?.content?.length) return true;
  return docFromJSON(json).textContent.trim() === '' && !JSON.stringify(json).includes('"mention"');
}

/** Texto puro (pré-visualização). */
export function docText(json: RichDoc | null | undefined): string {
  return docFromJSON(json).textBetween(0, docFromJSON(json).content.size, ' ', ' ');
}

function isMarkActive(state: EditorState, type: MarkType) {
  const { from, $from, to, empty } = state.selection;
  if (empty) return !!type.isInSet(state.storedMarks || $from.marks());
  return state.doc.rangeHasMark(from, to, type);
}
function inNode(state: EditorState, type: NodeType) {
  const { $from } = state.selection;
  for (let d = $from.depth; d > 0; d--) if ($from.node(d).type === type) return true;
  return false;
}

const listKeys = (item: NodeType) => ({
  Enter: splitListItem(item),
  Tab: sinkListItem(item),
  'Shift-Tab': liftListItem(item),
});

function buildPlugins(onMentionQuery: (q: { text: string; from: number; to: number } | null) => void, onSubmit?: () => void) {
  const mentionTracker = new Plugin({
    view: () => ({
      update: view => {
        const { $from, empty } = view.state.selection;
        if (!empty) return onMentionQuery(null);
        const before = $from.parent.textBetween(0, $from.parentOffset, undefined, '\ufffc');
        const m = /(?:^|\s)@([\p{L}\d._-]{0,30})$/u.exec(before);
        if (!m) return onMentionQuery(null);
        onMentionQuery({ text: m[1]!, from: $from.pos - m[1]!.length - 1, to: $from.pos });
      },
    }),
  });
  return [
    history(),
    keymap({
      'Mod-z': undo, 'Shift-Mod-z': redo, 'Mod-y': redo,
      'Mod-b': toggleMark(S.marks.bold), 'Mod-i': toggleMark(S.marks.italic), 'Mod-e': toggleMark(S.marks.code),
      'Shift-Enter': chainCommands(exitCode, (state, dispatch) => {
        dispatch?.(state.tr.replaceSelectionWith(S.nodes.hard_break.create()).scrollIntoView());
        return true;
      }),
      ...(onSubmit ? { 'Mod-Enter': () => { onSubmit(); return true; } } : {}),
    }),
    keymap(listKeys(S.nodes.task_item)),
    keymap(listKeys(S.nodes.list_item)),
    keymap(baseKeymap),
    mentionTracker,
  ];
}

/** Checkbox clicável do item de checklist. */
class TaskItemView {
  dom: HTMLElement;
  contentDOM: HTMLElement;
  constructor(node: PMNode, view: EditorView, getPos: () => number | undefined, editable: boolean) {
    this.dom = document.createElement('li');
    this.dom.dataset.task = 'true';
    this.dom.className = 'pm-task-item';
    const box = document.createElement('input');
    box.type = 'checkbox';
    box.checked = node.attrs.checked;
    box.contentEditable = 'false';
    box.disabled = !editable;
    box.addEventListener('mousedown', e => e.preventDefault());
    box.addEventListener('click', () => {
      const pos = getPos();
      if (pos === undefined) return;
      view.dispatch(view.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, checked: !node.attrs.checked }));
    });
    this.contentDOM = document.createElement('div');
    this.dom.dataset.checked = String(node.attrs.checked);
    this.dom.append(box, this.contentDOM);
  }
}

interface Props {
  value: RichDoc | null | undefined;
  onChange?: (doc: RichDoc) => void;
  /** Chamado ao perder o foco (para salvar o corpo). */
  onBlur?: (doc: RichDoc) => void;
  onSubmit?: () => void;
  users?: TaskUser[];
  editable?: boolean;
  placeholder?: string;
  className?: string;
  compact?: boolean;
  /** Muda para reiniciar o conteúdo (ex.: id + versão). */
  resetKey?: string | number;
}

export default function TaskRichEditor({ value, onChange, onBlur, onSubmit, users = [], editable = true, placeholder, className, compact, resetKey }: Props) {
  const t = useTasksT();
  const host = useRef<HTMLDivElement>(null);
  const viewRef = useRef<EditorView | null>(null);
  const [, force] = useState(0);
  const [mention, setMention] = useState<{ text: string; from: number; to: number } | null>(null);
  const [mentionIdx, setMentionIdx] = useState(0);
  const cb = useRef({ onChange, onBlur, onSubmit });
  cb.current = { onChange, onBlur, onSubmit };
  const usersRef = useRef(users);
  usersRef.current = users;

  const candidates = useMemo(() => {
    if (!mention) return [];
    const q = mention.text.toLowerCase();
    return users.filter(u => userLabel(u).toLowerCase().includes(q)).slice(0, 6);
  }, [mention, users]);
  const candRef = useRef({ candidates, mentionIdx, mention });
  candRef.current = { candidates, mentionIdx, mention };

  const insertMention = (u: TaskUser) => {
    const view = viewRef.current;
    const m = candRef.current.mention;
    if (!view || !m) return;
    const node = S.nodes.mention.create({ id: u.id, label: userLabel(u) });
    view.dispatch(view.state.tr.replaceWith(m.from, m.to, [node, S.text(' ')]));
    view.focus();
    setMention(null);
  };

  useEffect(() => {
    if (!host.current) return;
    const mentionKeys = keymap({
      ArrowDown: () => { const c = candRef.current; if (!c.mention || !c.candidates.length) return false; setMentionIdx(i => (i + 1) % c.candidates.length); return true; },
      ArrowUp: () => { const c = candRef.current; if (!c.mention || !c.candidates.length) return false; setMentionIdx(i => (i - 1 + c.candidates.length) % c.candidates.length); return true; },
      Enter: () => { const c = candRef.current; if (!c.mention || !c.candidates.length) return false; insertMention(c.candidates[c.mentionIdx] ?? c.candidates[0]!); return true; },
      Escape: () => { if (!candRef.current.mention) return false; setMention(null); return true; },
    });
    const view = new EditorView(host.current, {
      state: EditorState.create({ doc: docFromJSON(value), plugins: [mentionKeys, ...buildPlugins(q => { setMention(q); setMentionIdx(0); }, () => cb.current.onSubmit?.())] }),
      editable: () => editable,
      nodeViews: { task_item: (node, v, getPos) => new TaskItemView(node, v, getPos, editable) },
      dispatchTransaction(tr: Transaction) {
        const next = view.state.apply(tr);
        view.updateState(next);
        if (tr.docChanged) cb.current.onChange?.(next.doc.toJSON() as RichDoc);
        force(x => x + 1);
      },
      handleDOMEvents: {
        blur: v => { cb.current.onBlur?.(v.state.doc.toJSON() as RichDoc); return false; },
      },
      attributes: { class: cn('pm-task-editor outline-none', compact ? 'min-h-16' : 'min-h-32'), 'data-placeholder': placeholder ?? '' },
    });
    viewRef.current = view;
    return () => { view.destroy(); viewRef.current = null; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resetKey, editable]);

  const view = viewRef.current;
  const run = (cmd: Command) => () => { if (view) { cmd(view.state, view.dispatch); view.focus(); } };
  const coords = mention && view ? (() => { try { return view.coordsAtPos(mention.from); } catch { return null; } })() : null;
  const hostRect = host.current?.getBoundingClientRect();
  const empty = view ? view.state.doc.textContent === '' && view.state.doc.childCount <= 1 : isDocEmpty(value);

  const tools: Array<{ key: string; icon: React.ReactNode; title: string; cmd: Command; active?: boolean }> = view ? [
    { key: 'b', icon: <Bold />, title: t('editor.bold'), cmd: toggleMark(S.marks.bold), active: isMarkActive(view.state, S.marks.bold) },
    { key: 'i', icon: <Italic />, title: t('editor.italic'), cmd: toggleMark(S.marks.italic), active: isMarkActive(view.state, S.marks.italic) },
    { key: 's', icon: <span className="text-xs line-through">S</span>, title: t('editor.strike'), cmd: toggleMark(S.marks.strike), active: isMarkActive(view.state, S.marks.strike) },
    { key: 'c', icon: <Code />, title: t('editor.code'), cmd: toggleMark(S.marks.code), active: isMarkActive(view.state, S.marks.code) },
    { key: 'h', icon: <Type />, title: t('editor.heading'), cmd: setBlockType(S.nodes.heading, { level: 2 }) },
    { key: 'p', icon: <span className="text-xs">¶</span>, title: t('editor.paragraph'), cmd: setBlockType(S.nodes.paragraph) },
    { key: 'ul', icon: <List />, title: t('editor.bulletList'), cmd: wrapInList(S.nodes.bullet_list), active: inNode(view.state, S.nodes.bullet_list) },
    { key: 'ol', icon: <ListTodo />, title: t('editor.orderedList'), cmd: wrapInList(S.nodes.ordered_list), active: inNode(view.state, S.nodes.ordered_list) },
    { key: 'tl', icon: <ListChecks />, title: t('editor.checklist'), cmd: wrapInList(S.nodes.task_list), active: inNode(view.state, S.nodes.task_list) },
    { key: 'q', icon: <span className="text-xs">“”</span>, title: t('editor.quote'), cmd: wrapIn(S.nodes.blockquote) },
    { key: 'pre', icon: <span className="font-mono text-xs">{'{}'}</span>, title: t('editor.codeBlock'), cmd: setBlockType(S.nodes.code_block) },
    { key: 'hr', icon: <Minus />, title: t('editor.divider'), cmd: (s, d) => { d?.(s.tr.replaceSelectionWith(S.nodes.horizontal_rule.create())); return true; } },
    {
      key: 'a', icon: <span className="text-xs underline">a</span>, title: t('editor.link'),
      cmd: (s, d) => {
        if (isMarkActive(s, S.marks.link)) return toggleMark(S.marks.link)(s, d);
        const href = window.prompt(t('editor.linkPrompt'), 'https://');
        if (!href || !/^(https?:|mailto:)/i.test(href)) return false;
        return toggleMark(S.marks.link, { href })(s, d);
      },
    },
  ] : [];

  return (
    <div className={cn('relative rounded-lg', editable && 'border bg-background', className)}>
      {editable && (
        <div className="flex flex-wrap gap-0.5 border-b px-1 py-1">
          {tools.map(tool => (
            <button
              key={tool.key}
              type="button"
              title={tool.title}
              aria-label={tool.title}
              onMouseDown={e => e.preventDefault()}
              onClick={run(tool.cmd)}
              className={cn('flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-accent [&_svg]:size-3.5', tool.active && 'bg-accent text-foreground')}
            >
              {tool.icon}
            </button>
          ))}
          {users.length > 0 && (
            <button type="button" title={t('editor.mention')} onMouseDown={e => e.preventDefault()} onClick={run((s, d) => { d?.(s.tr.insertText(' @')); return true; })} className="flex h-7 items-center rounded px-1.5 text-muted-foreground text-xs hover:bg-accent">@</button>
          )}
        </div>
      )}
      <div className={cn('relative px-3 py-2 text-sm', !editable && 'px-0 py-0')}>
        {empty && editable && placeholder && <span className="pointer-events-none absolute top-2 start-3 text-muted-foreground">{placeholder}</span>}
        <div ref={host} />
      </div>
      {mention && candidates.length > 0 && coords && hostRect && (
        <div
          className="absolute z-50 w-56 rounded-md border bg-popover p-1 shadow-lg"
          style={{ top: coords.bottom - hostRect.top + 40, left: Math.max(0, coords.left - hostRect.left) }}
        >
          {candidates.map((u, i) => (
            <button key={u.id} type="button" onMouseDown={e => { e.preventDefault(); insertMention(u); }} className={cn('flex w-full rounded px-2 py-1 text-start text-sm', i === mentionIdx && 'bg-accent')}>
              {userLabel(u)}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
