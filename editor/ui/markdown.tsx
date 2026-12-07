import { parser } from '@lezer/markdown';
import { type ComponentChildren, h } from 'preact';

type Node = ReturnType<typeof parser.parse>['topNode'];

const TAGS: Record<string, string> = {
  Paragraph: 'p',
  BulletList: 'ul',
  OrderedList: 'ol',
  ListItem: 'li',
  StrongEmphasis: 'strong',
  Emphasis: 'em',
  Blockquote: 'blockquote',
};
const HEADINGS = /^(ATXHeading|SetextHeading)[1-6]$/;
/** Parts of the syntax that only mark where formatting starts and ends. */
const MARKS = new Set(['EmphasisMark', 'CodeMark', 'CodeInfo', 'ListMark', 'HeaderMark', 'LinkMark', 'QuoteMark', 'URL', 'LinkTitle']);
/** Blocks whose children sit on their own lines, so the whitespace between them is dropped. */
const BLOCKS = new Set(['Document', 'BulletList', 'OrderedList', 'ListItem', 'Blockquote']);

/** Claude's Markdown as Preact elements. Builds elements, never an HTML string, so text in a reply can't add markup to the page. */
export function markdown(text: string): ComponentChildren {
  return children(parser.parse(text).topNode, text);
}

/** A node's children in order, with the source text between them. */
function children(node: Node, text: string): ComponentChildren[] {
  const out: ComponentChildren[] = [];
  const block = BLOCKS.has(node.name);
  let at = node.from;
  const gap = (to: number) => {
    const between = text.slice(at, to);
    if (between && !(block && !between.trim())) out.push(between);
  };
  for (let child = node.firstChild; child; child = child.nextSibling) {
    gap(child.from);
    out.push(element(child, text));
    at = child.to;
  }
  gap(node.to);
  return out;
}

function element(node: Node, text: string): ComponentChildren {
  const tag = TAGS[node.name];
  if (tag) return h(tag, null, children(node, text));
  if (HEADINGS.test(node.name)) return <p><strong>{children(node, text)}</strong></p>;
  switch (node.name) {
    case 'Link':
      return link(node, text);
    case 'InlineCode':
      return <code>{inside(node, text, 'CodeMark')}</code>;
    case 'FencedCode':
    case 'CodeBlock':
      return <pre><code>{codeText(node, text)}</code></pre>;
    case 'HardBreak':
      return <br />;
    case 'HorizontalRule':
      return <hr />;
    case 'Escape':
      return text.slice(node.from + 1, node.to);
  }
  if (MARKS.has(node.name)) return null;
  return text.slice(node.from, node.to);
}

/** Only web links become links, since a reply is untrusted text. */
function link(node: Node, text: string): ComponentChildren {
  const url = node.getChild('URL');
  const href = url ? text.slice(url.from, url.to) : '';
  const label = children(node, text);
  if (!/^https?:\/\//i.test(href)) return label;
  return <a href={href} target="_blank" rel="noreferrer">{label}</a>;
}

/** The text between a node's first and last marks (eg inline code between its backticks). */
function inside(node: Node, text: string, mark: string): string {
  const marks = node.getChildren(mark);
  const from = marks[0]?.to ?? node.from;
  const to = marks.length > 1 ? marks[marks.length - 1]!.from : node.to;
  return text.slice(from, to);
}

function codeText(node: Node, text: string): string {
  return node.getChildren('CodeText').map((c) => text.slice(c.from, c.to)).join('\n');
}
