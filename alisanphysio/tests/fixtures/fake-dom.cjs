/* A tiny fake DOM shared by the rich-text tests (CommonJS test fixture). */
// ---------------------------------------------------------------------------
// A tiny fake DOM (just what rich-text-dom reads and writes) + an HTML parser
// good enough for clipboard snippets from Chrome, Google Docs and Word.
// ---------------------------------------------------------------------------

class FakeText {
  constructor(text) {
    this.nodeType = 3;
    this.nodeName = "#text";
    this.nodeValue = text;
    this.childNodes = [];
  }
}
class FakeComment {
  constructor(text) {
    this.nodeType = 8;
    this.nodeName = "#comment";
    this.nodeValue = text;
    this.childNodes = [];
  }
}
class FakeElement {
  constructor(tag) {
    this.nodeType = 1;
    this.nodeName = tag.toUpperCase();
    this.nodeValue = null;
    this.childNodes = [];
    this.attrs = new Map();
  }
  getAttribute(name) {
    return this.attrs.has(name) ? this.attrs.get(name) : null;
  }
  setAttribute(name, value) {
    this.attrs.set(name, String(value));
  }
  appendChild(child) {
    this.childNodes.push(child);
    return child;
  }
}
const fakeDoc = {
  createElement: (tag) => new FakeElement(tag),
  createTextNode: (text) => new FakeText(text),
};

function el(tag, attrs, ...children) {
  const node = new FakeElement(tag);
  for (const [k, v] of Object.entries(attrs ?? {})) node.setAttribute(k, v);
  for (const child of children) node.appendChild(typeof child === "string" ? new FakeText(child) : child);
  return node;
}

const VOID = new Set(["BR", "IMG", "META", "LINK", "HR", "INPUT", "SOURCE", "WBR"]);
const ENTITIES = { nbsp: "\u00a0", amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", "#39": "'" };
const decode = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, name) => {
    if (name[0] === "#") return String.fromCodePoint(name[1] === "x" || name[1] === "X" ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10));
    return ENTITIES[name.toLowerCase()] ?? m;
  });

/** Parses an HTML snippet into a fake <body>. */
function parseHtml(html) {
  const body = new FakeElement("body");
  const stack = [body];
  const top = () => stack[stack.length - 1];
  let i = 0;
  while (i < html.length) {
    if (html.startsWith("<!--", i)) {
      const end = html.indexOf("-->", i + 4);
      const stop = end < 0 ? html.length : end;
      top().appendChild(new FakeComment(html.slice(i + 4, stop)));
      i = stop + 3;
    } else if (html.startsWith("<!", i) || html.startsWith("<?", i)) {
      const end = html.indexOf(">", i);
      top().appendChild(new FakeComment(html.slice(i + 2, end)));
      i = end + 1;
    } else if (html.startsWith("</", i)) {
      const end = html.indexOf(">", i);
      const name = html.slice(i + 2, end).trim().toUpperCase();
      const at = stack.map((n) => n.nodeName).lastIndexOf(name);
      if (at > 0) stack.length = at;
      i = end + 1;
    } else if (html[i] === "<" && /[a-z]/i.test(html[i + 1] ?? "")) {
      const m = /^<([a-z][\w:-]*)/i.exec(html.slice(i));
      const node = new FakeElement(m[1]);
      let j = i + m[0].length;
      const attrRe = /\s*([^\s=>/]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/y;
      for (;;) {
        attrRe.lastIndex = j;
        const a = attrRe.exec(html);
        if (!a || a[0].trim() === "") break;
        node.setAttribute(a[1].toLowerCase(), decode(a[2] ?? a[3] ?? a[4] ?? ""));
        j = attrRe.lastIndex;
      }
      const end = html.indexOf(">", j);
      const selfClosing = html[end - 1] === "/";
      top().appendChild(node);
      if (["HTML", "HEAD", "BODY"].includes(node.nodeName)) {
        // Flatten document wrappers into our body (like a parser would).
        top().childNodes.pop();
        if (node.nodeName === "HEAD") stack.push(node);
      } else if (!VOID.has(node.nodeName) && !selfClosing) stack.push(node);
      i = end + 1;
    } else {
      const next = html.indexOf("<", i + 1);
      const stop = next < 0 ? html.length : next;
      top().appendChild(new FakeText(decode(html.slice(i, stop))));
      i = stop;
    }
  }
  return body;
}
const fakeParser = { parseFromString: (html) => ({ body: parseHtml(html) }) };

module.exports = { FakeText, FakeComment, FakeElement, fakeDoc, el, parseHtml, fakeParser };
