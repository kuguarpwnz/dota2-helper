export type VdfValue = string | VdfObject;
export type VdfObject = { [key: string]: VdfValue };

type Token = { kind: 'open' } | { kind: 'close' } | { kind: 'string'; value: string };

const ESCAPES: Record<string, string> = { '\\': '\\', '"': '"', n: '\n', t: '\t' };

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const char = text[i];
    if (/\s/.test(char)) {
      i++;
    } else if (char === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i++;
    } else if (char === '{' || char === '}') {
      tokens.push({ kind: char === '{' ? 'open' : 'close' });
      i++;
    } else if (char === '"') {
      let value = '';
      i++;
      while (i < text.length && text[i] !== '"') {
        if (text[i] === '\\' && i + 1 < text.length) {
          const escaped = ESCAPES[text[i + 1]];
          value += escaped ?? text.slice(i, i + 2);
          i += 2;
        } else {
          value += text[i++];
        }
      }
      if (i >= text.length) throw new Error('VDF has an unterminated string');
      i++;
      tokens.push({ kind: 'string', value });
    } else {
      const start = i;
      while (i < text.length && !/[\s{}"]/.test(text[i])) i++;
      tokens.push({ kind: 'string', value: text.slice(start, i) });
    }
  }
  return tokens;
}

export function parseVdf(text: string): VdfObject {
  const tokens = tokenize(text);
  let i = 0;

  function parseObject(depth: number): VdfObject {
    const obj = Object.create(null) as VdfObject;
    while (i < tokens.length) {
      const token = tokens[i++];
      if (token.kind === 'close') {
        if (depth === 0) throw new Error('VDF has an unbalanced "}"');
        return obj;
      }
      if (token.kind === 'open') throw new Error('VDF has a "{" with no key');
      const value = tokens[i++];
      if (value === undefined) throw new Error(`VDF key "${token.value}" has no value`);
      if (value.kind === 'close') throw new Error(`VDF key "${token.value}" has no value`);
      obj[token.value] = value.kind === 'open' ? parseObject(depth + 1) : value.value;
    }
    if (depth > 0) throw new Error('VDF has an unbalanced "{"');
    return obj;
  }

  return parseObject(0);
}

export function vdfGet(obj: VdfObject, ...keys: string[]): VdfValue | undefined {
  let current: VdfValue = obj;
  for (const key of keys) {
    if (typeof current === 'string') return undefined;
    const wanted = key.toLowerCase();
    const match: string | undefined = Object.keys(current).find((k) => k.toLowerCase() === wanted);
    if (match === undefined) return undefined;
    current = current[match];
  }
  return current;
}
