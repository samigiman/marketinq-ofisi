/**
 * Safe HTML escaping and Markdown renderer for agent outputs and chat.
 */

const SAFE_URL_RE = /^https?:\/\/\S+$/i;

/**
 * Escapes HTML special characters (`&`, `<`, `>`, `"`).
 * @param {unknown} s
 * @returns {string}
 */
export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, c => ({
    '&': '&amp;',
    '<': '&lt;',
    '>': '&gt;',
    '"': '&quot;',
  }[c]));
}

function renderInline(text) {
  const inlineCode = [];
  let s = text.replace(/`([^`\n]+)`/g, (_, code) => {
    const idx = inlineCode.length;
    inlineCode.push(`<code>${code}</code>`);
    return `\x00IC_${idx}\x00`;
  });

  const links = [];
  s = s.replace(/\[([^\]]+)\]\(((?:\([^)\s]*\)|[^)\s])+)\)/g, (full, label, url) => {
    const cleanUrl = url.trim();
    // Əlavə qoruma: dırnaq və ya bucaq mötərizəsi olan (escape olunmuş) ünvan link olmur.
    if (!SAFE_URL_RE.test(cleanUrl) || /&(?:quot|lt|gt|#0*3[49]|#x0*2[27]);|['"<>]/i.test(cleanUrl)) {
      return formatEmphasis(label);
    }
    const idx = links.length;
    links.push(
      `<a href="${cleanUrl}" target="_blank" rel="noopener noreferrer">${formatEmphasis(label)}</a>`,
    );
    return `\x00LN_${idx}\x00`;
  });

  s = formatEmphasis(s);
  s = s.replace(/\x00LN_(\d+)\x00/g, (_, i) => links[Number(i)]);
  s = s.replace(/\x00IC_(\d+)\x00/g, (_, i) => inlineCode[Number(i)]);
  return s;
}

function formatEmphasis(s) {
  let out = s.replace(/\*\*([^*\n]+?)\*\*/g, '<strong>$1</strong>');
  out = out.replace(/\*([^\s*](?:[^*\n]*?[^\s*])?)\*/g, '<em>$1</em>');
  return out;
}

function isTableSeparator(line) {
  return /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?:\s*:?-{2,}:?\s*\|?)?\s*$/.test(line);
}

function splitTableRow(line) {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map(cell => cell.trim());
}

function parseAlignments(sepLine) {
  return splitTableRow(sepLine).map(cell => {
    const left = cell.startsWith(':');
    const right = cell.endsWith(':');
    if (left && right) return 'center';
    if (right) return 'right';
    if (left) return 'left';
    return '';
  });
}

/**
 * Safely renders Markdown text to HTML.
 * Escapes all raw HTML first so untrusted markup or `javascript:` links cannot execute.
 * @param {string} text
 * @returns {string}
 */
export function renderMarkdown(text) {
  if (text == null || text === '') return '';

  const normalized = String(text).replace(/\0/g, '').replace(/\r\n?/g, '\n');
  const escaped = escapeHtml(normalized);

  // Extract fenced code blocks before block/inline parsing.
  const codeBlocks = [];
  const withPlaceholders = escaped.replace(
    /^```([a-zA-Z0-9_-]*)[ \t]*\n([\s\S]*?)^```[ \t]*$/gm,
    (_, lang, code) => {
      const idx = codeBlocks.length;
      const cls = lang ? ` class="language-${lang}"` : '';
      const body = code.replace(/\n$/, '');
      codeBlocks.push(`<pre><code${cls}>${body}</code></pre>`);
      return `\x00CB_${idx}\x00`;
    },
  );

  const lines = withPlaceholders.split('\n');
  const out = [];
  let para = [];

  const flushPara = () => {
    if (!para.length) return;
    out.push(`<p>${para.map(renderInline).join('<br>')}</p>`);
    para = [];
  };

  let i = 0;
  while (i < lines.length) {
    const line = lines[i];

    // Standalone fenced code block placeholder.
    const cbMatch = line.match(/^\x00CB_(\d+)\x00$/);
    if (cbMatch) {
      flushPara();
      out.push(codeBlocks[Number(cbMatch[1])]);
      i++;
      continue;
    }

    // Blank line.
    if (/^\s*$/.test(line)) {
      flushPara();
      i++;
      continue;
    }

    // Horizontal rule.
    if (/^\s*(?:---+|___+|\*\*\*+)\s*$/.test(line)) {
      flushPara();
      out.push('<hr>');
      i++;
      continue;
    }

    // Headings (#, ##, ###).
    const hMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (hMatch) {
      flushPara();
      const level = hMatch[1].length;
      out.push(`<h${level}>${renderInline(hMatch[2].trim())}</h${level}>`);
      i++;
      continue;
    }

    // Blockquote (note '>' was escaped to '&gt;').
    if (/^\s*&gt;(?: ?(.*))$/.test(line)) {
      flushPara();
      const quoteLines = [];
      while (i < lines.length && /^\s*&gt;(?: ?(.*))$/.test(lines[i])) {
        const m = lines[i].match(/^\s*&gt;(?: ?(.*))$/);
        quoteLines.push(m[1] || '');
        i++;
      }
      out.push(`<blockquote>${quoteLines.map(renderInline).join('<br>')}</blockquote>`);
      continue;
    }

    // Markdown table: header row followed by separator row.
    if (
      i + 1 < lines.length &&
      line.includes('|') &&
      isTableSeparator(lines[i + 1])
    ) {
      flushPara();
      const headers = splitTableRow(line);
      const aligns = parseAlignments(lines[i + 1]);
      i += 2;
      const rows = [];
      while (i < lines.length && lines[i].includes('|') && !/^\s*$/.test(lines[i])) {
        rows.push(splitTableRow(lines[i]));
        i++;
      }
      const thHtml = headers
        .map((cell, col) => {
          const style = aligns[col] ? ` style="text-align:${aligns[col]}"` : '';
          return `<th${style}>${renderInline(cell)}</th>`;
        })
        .join('');
      const bodyHtml = rows
        .map(row => {
          const tds = headers
            .map((_, col) => {
              const style = aligns[col] ? ` style="text-align:${aligns[col]}"` : '';
              return `<td${style}>${renderInline(row[col] ?? '')}</td>`;
            })
            .join('');
          return `<tr>${tds}</tr>`;
        })
        .join('');
      out.push(`<table><thead><tr>${thHtml}</tr></thead><tbody>${bodyHtml}</tbody></table>`);
      continue;
    }

    // Unordered list (- or *).
    if (/^\s*[-*]\s+(.+)$/.test(line)) {
      flushPara();
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*[-*]\s+(.+)$/);
        if (!m) break;
        items.push(`<li>${renderInline(m[1])}</li>`);
        i++;
      }
      out.push(`<ul>${items.join('')}</ul>`);
      continue;
    }

    // Ordered list (1. ...).
    if (/^\s*\d+\.\s+(.+)$/.test(line)) {
      flushPara();
      const items = [];
      while (i < lines.length) {
        const m = lines[i].match(/^\s*\d+\.\s+(.+)$/);
        if (!m) break;
        items.push(`<li>${renderInline(m[1])}</li>`);
        i++;
      }
      out.push(`<ol>${items.join('')}</ol>`);
      continue;
    }

    para.push(line);
    i++;
  }

  flushPara();
  return out.join('\n').replace(/\x00CB_(\d+)\x00/g, (_, idx) => codeBlocks[Number(idx)]);
}
