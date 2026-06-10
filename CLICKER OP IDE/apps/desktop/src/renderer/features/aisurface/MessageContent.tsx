import { useStore } from '../../state/store';
import { Icon } from '../../components/Icon';

interface Segment {
  type: 'text' | 'code';
  lang?: string;
  content: string;
}

/** Minimal markdown segmenter: splits fenced code blocks from prose. */
function segment(md: string): Segment[] {
  const out: Segment[] = [];
  const re = /```(\w*)\n?([\s\S]*?)```/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(md))) {
    if (m.index > last) out.push({ type: 'text', content: md.slice(last, m.index) });
    out.push({ type: 'code', lang: m[1] || undefined, content: m[2].replace(/\n$/, '') });
    last = re.lastIndex;
  }
  if (last < md.length) out.push({ type: 'text', content: md.slice(last) });
  return out;
}

function renderInline(text: string): string {
  // very light inline formatting: `code`, **bold**
  return text;
}

export function MessageContent({ content }: { content: string }) {
  const insertAtCursor = useStore((s) => s.insertAtCursor);
  const toast = useStore((s) => s.toast);
  const segments = segment(content);

  return (
    <div className="msg__content">
      {segments.map((seg, i) =>
        seg.type === 'text' ? (
          <div key={i} className="msg__text">
            {seg.content.split('\n').map((line, j) => (
              <p key={j}>{renderInline(line)}</p>
            ))}
          </div>
        ) : (
          <div key={i} className="msg__code">
            <div className="msg__code-bar">
              <span className="msg__code-lang">{seg.lang ?? 'code'}</span>
              <div className="msg__code-actions">
                <button
                  onClick={() => {
                    void navigator.clipboard.writeText(seg.content);
                    toast('success', 'Copied');
                  }}
                >
                  <Icon name="file" size={12} /> Copy
                </button>
                <button onClick={() => insertAtCursor(seg.content)}>
                  <Icon name="plus" size={12} /> Insert
                </button>
              </div>
            </div>
            <pre className="mono">{seg.content}</pre>
          </div>
        ),
      )}
    </div>
  );
}
