// Only change leading whitespace. Preserve comments, line endings and literal text.
export function formatSource(source: string, spaces = 4): string {
  const stack: string[] = [];
  let continuation = 0;
  return source.split(/(\r\n|\r|\n)/).map((raw, index) => {
    if (index % 2) return raw;
    const text = raw.trimStart();
    if (!text) return '';
    const code = text.replace(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|#.*/g, '');
    const branch = /^(otherwise|else|when)\b/i.test(code);
    const end = /^end\b/i.test(code);
    if (end) stack.pop();
    const depth = stack.length - Number(branch) + continuation - Number(/^[\])]/.test(code));
    if (/^(?:if|match|for|repeat|until|while|(?:define|create)\s+(?:a\s+)?function)\b/i.test(code)) {
      stack.push(text);
    }
    for (const ch of code) {
      if ('[('.includes(ch)) continuation++;
      if ('])'.includes(ch)) continuation = Math.max(0, continuation - 1);
    }
    return ' '.repeat(spaces * Math.max(0, depth)) + text;
  }).join('');
}
