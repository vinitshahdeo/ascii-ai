import { useEffect, useRef } from 'react';
import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { lintGutter, setDiagnostics, type Diagnostic as CmDiagnostic } from '@codemirror/lint';
import { EditorState } from '@codemirror/state';
import { EditorView, drawSelection, highlightActiveLine, highlightActiveLineGutter, keymap, lineNumbers, placeholder } from '@codemirror/view';
import type { Diagnostic } from '@ascii-ai/core';

const theme = EditorView.theme({
  '&': { height: '100%', fontSize: '13px', backgroundColor: 'var(--editor-bg)', color: 'var(--text)' },
  '.cm-scroller': { fontFamily: "'JetBrains Mono', 'SF Mono', ui-monospace, Menlo, Consolas, 'Liberation Mono', monospace", lineHeight: '1.3' },
  '.cm-content': { caretColor: 'var(--accent)', padding: '12px 0' },
  '.cm-gutters': { backgroundColor: 'var(--editor-gutter)', color: 'var(--muted)', border: 'none' },
  '.cm-lineNumbers .cm-gutterElement': { minWidth: '27px', padding: '0 3px 0 16px' },
  // drawSelection() paints its own caret, which is black (invisible in dark mode) unless set here
  '&.cm-focused .cm-cursor': { borderLeftColor: 'var(--accent-fg)' },
  '.cm-activeLine': { backgroundColor: 'var(--editor-active)' },
  '.cm-activeLineGutter': { backgroundColor: 'var(--editor-active)' },
  '&.cm-focused': { outline: 'none' },
  '.cm-selectionBackground, &.cm-focused .cm-selectionBackground': { backgroundColor: 'var(--selection) !important' },
  '.cm-lintRange-warning': { backgroundImage: 'none', textDecoration: 'underline wavy #f59e0b', textUnderlineOffset: '3px' },
  '.cm-lintRange-info': { backgroundImage: 'none', textDecoration: 'underline dotted #60a5fa', textUnderlineOffset: '3px' },
  '.cm-tooltip': { border: '1px solid var(--border)', backgroundColor: 'var(--surface)', color: 'var(--text)', borderRadius: '8px', overflow: 'hidden' },
  '.cm-placeholder': { color: 'var(--muted)' },
});

function toCm(state: EditorState, diags: Diagnostic[]): CmDiagnostic[] {
  const out: CmDiagnostic[] = [];
  for (const d of diags) {
    if (d.line + 1 > state.doc.lines) continue;
    const line = state.doc.line(d.line + 1);
    const from = Math.min(line.from + d.start, line.to);
    const to = Math.min(line.from + Math.max(d.end, d.start + 1), line.to);
    out.push({ from, to: Math.max(to, from), severity: d.severity, message: d.message, source: 'parser' });
  }
  return out;
}

export function Editor({
  value,
  onChange,
  diagnostics,
  label,
}: {
  value: string;
  onChange: (v: string) => void;
  diagnostics: Diagnostic[];
  label: string;
}) {
  const host = useRef<HTMLDivElement>(null);
  const view = useRef<EditorView | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  useEffect(() => {
    const v = new EditorView({
      parent: host.current!,
      state: EditorState.create({
        doc: value,
        extensions: [
          lineNumbers(),
          history(),
          drawSelection(),
          highlightActiveLine(),
          highlightActiveLineGutter(),
          keymap.of([...defaultKeymap, ...historyKeymap]),
          lintGutter(),
          placeholder('Paste the ASCII diagram from ChatGPT, Claude or Gemini, or drop a .txt file here'),
          theme,
          EditorView.contentAttributes.of({ 'aria-label': label, spellcheck: 'false', autocapitalize: 'off', autocorrect: 'off' }),
          EditorView.updateListener.of((u) => {
            if (u.docChanged) onChangeRef.current(u.state.doc.toString());
          }),
          EditorView.domEventHandlers({
            drop(event, ev) {
              const file = event.dataTransfer?.files?.[0];
              if (!file) return false;
              event.preventDefault();
              void file.text().then((t) => ev.dispatch({ changes: { from: 0, to: ev.state.doc.length, insert: t } }));
              return true;
            },
          }),
        ],
      }),
    });
    view.current = v;
    return () => v.destroy();
    // the editor owns its document after creation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // external replacements (examples, deep links)
  useEffect(() => {
    const v = view.current;
    if (v && v.state.doc.toString() !== value) {
      v.dispatch({ changes: { from: 0, to: v.state.doc.length, insert: value } });
    }
  }, [value]);

  useEffect(() => {
    const v = view.current;
    if (v) v.dispatch(setDiagnostics(v.state, toCm(v.state, diagnostics)));
  }, [diagnostics, value]);

  return <div className="editor" ref={host} data-testid="editor" />;
}
