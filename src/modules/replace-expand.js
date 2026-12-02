/* 正则替换的替换串展开：支持 $&、$1–$99、$$ 与 \n、\t、\\。
   普通（非正则）模式不调用本函数，保持字面量替换语义。 */
export function expandReplacement(rep, match, groups = []) {
  let out = '';
  for (let i = 0; i < rep.length; i++) {
    const ch = rep[i];
    if (ch === '\\') {
      const n = rep[i + 1];
      if (n === 'n') { out += '\n'; i++; }
      else if (n === 't') { out += '\t'; i++; }
      else if (n === '\\') { out += '\\'; i++; }
      else out += ch;
      continue;
    }
    if (ch !== '$') { out += ch; continue; }
    const n = rep[i + 1];
    if (n === '$') { out += '$'; i++; continue; }
    if (n === '&') { out += match; i++; continue; }
    if (n >= '0' && n <= '9') {
      const two = rep.slice(i + 1, i + 3);
      if (/^\d\d$/.test(two) && Number(two) >= 1 && Number(two) <= groups.length) {
        out += groups[Number(two) - 1] ?? '';
        i += 2;
        continue;
      }
      const one = Number(n);
      if (one >= 1 && one <= groups.length) {
        out += groups[one - 1] ?? '';
        i += 1;
        continue;
      }
    }
    out += ch;
  }
  return out;
}
