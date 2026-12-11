import { escapeHtml } from '@helpers4/string';

export { escapeHtml };

function renderInline(escaped: string): string {
  return escaped
    .replace(/`([^`]+)`/g, '<code>$1</code>')
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/\*([^*]+)\*/g, '<em>$1</em>')
    .replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
}

export function renderMarkdownSafe(source: string): string {
  if (!source.trim()) return '<p class="muted">No notes yet.</p>';
  const lines = escapeHtml(source).split(/\r?\n/);
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const h3 = line.match(/^###\s+(.+)$/);
    const h2 = line.match(/^##\s+(.+)$/);
    const h1 = line.match(/^#\s+(.+)$/);
    const chk = line.match(/^[-*]\s+\[( |x|X)\]\s+(.+)$/);
    const li = line.match(/^[-*]\s+(.+)$/);

    if (h1) {
      closeList();
      out.push(`<h3>${renderInline(h1[1])}</h3>`);
    } else if (h2) {
      closeList();
      out.push(`<h4>${renderInline(h2[1])}</h4>`);
    } else if (h3) {
      closeList();
      out.push(`<h5>${renderInline(h3[1])}</h5>`);
    } else if (chk) {
      if (!inList) {
        out.push('<ul class="md-list">');
        inList = true;
      }
      const checked = chk[1].toLowerCase() === 'x' ? 'checked disabled' : 'disabled';
      out.push(`<li class="md-check"><input type="checkbox" ${checked} /> ${renderInline(chk[2])}</li>`);
    } else if (li) {
      if (!inList) {
        out.push('<ul class="md-list">');
        inList = true;
      }
      out.push(`<li>${renderInline(li[1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else {
      closeList();
      out.push(`<p>${renderInline(line)}</p>`);
    }
  }
  closeList();
  return out.join('');
}
