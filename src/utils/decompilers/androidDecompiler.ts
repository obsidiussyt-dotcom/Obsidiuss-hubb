export interface AndroidClassFile {
  path: string;
  source: string;
}

export interface DexDecompileResult {
  classes: AndroidClassFile[];
  allStrings: string[];
}

export function decodeBinaryAndroidXml(bytes: Uint8Array): string {
  if (bytes.length < 16) return '// Invalid AXML file';
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const rootType = view.getUint16(0, true);
  if (rootType !== 0x0003) {
    // Plain text XML fallback
    const txt = new TextDecoder('utf-8', { fatal: false }).decode(bytes);
    if (txt.trimStart().startsWith('<')) return txt;
    return '// Not a recognized binary AndroidManifest.xml';
  }

  const utf8Decoder = new TextDecoder('utf-8', { fatal: false });
  const utf16Decoder = new TextDecoder('utf-16le', { fatal: false });
  const stringPool: string[] = [];
  const namespaces = new Map<string, string>();
  const lines: string[] = ['<?xml version="1.0" encoding="utf-8"?>'];
  let indent = 0;

  let pos = view.getUint16(2, true);
  while (pos + 8 <= bytes.length) {
    const chunkType = view.getUint16(pos, true);
    const hdrSize = view.getUint16(pos + 2, true);
    const chunkSize = view.getUint32(pos + 4, true);
    if (chunkSize < 8 || pos + chunkSize > bytes.length) break;

    if (chunkType === 0x0001 && pos + 28 <= bytes.length) {
      // RES_STRING_POOL_TYPE
      const stringCount = view.getUint32(pos + 8, true);
      const flags = view.getUint32(pos + 16, true);
      const stringsStart = view.getUint32(pos + 20, true);
      const isUtf8 = (flags & 0x0100) !== 0;
      const offsetsBase = pos + hdrSize;
      const poolBase = pos + stringsStart;

      for (let i = 0; i < stringCount && offsetsBase + i * 4 + 4 <= pos + chunkSize; i++) {
        const strOff = poolBase + view.getUint32(offsetsBase + i * 4, true);
        if (strOff < poolBase || strOff >= pos + chunkSize) {
          stringPool.push('');
          continue;
        }
        if (isUtf8) {
          let p = strOff;
          // Skip UTF-16 char len
          if ((bytes[p++] & 0x80) !== 0 && p < bytes.length) p++;
          // Read UTF-8 byte len
          let bLen = bytes[p++] || 0;
          if ((bLen & 0x80) !== 0 && p < bytes.length) {
            bLen = ((bLen & 0x7f) << 8) | bytes[p++];
          }
          const end = Math.min(pos + chunkSize, p + bLen);
          stringPool.push(utf8Decoder.decode(bytes.subarray(p, end)));
        } else {
          let p = strOff;
          let cLen = p + 2 <= bytes.length ? view.getUint16(p, true) : 0;
          p += 2;
          if ((cLen & 0x8000) !== 0 && p + 2 <= bytes.length) {
            cLen = ((cLen & 0x7fff) << 16) | view.getUint16(p, true);
            p += 2;
          }
          const end = Math.min(pos + chunkSize, p + cLen * 2);
          stringPool.push(utf16Decoder.decode(bytes.subarray(p, end)));
        }
      }
    } else if (chunkType === 0x0100 && pos + hdrSize + 8 <= pos + chunkSize) {
      // START_NAMESPACE
      const pfx = stringPool[view.getInt32(pos + hdrSize, true)] || 'android';
      const uri = stringPool[view.getInt32(pos + hdrSize + 4, true)] || '';
      if (uri) namespaces.set(uri, pfx);
    } else if (chunkType === 0x0102 && pos + hdrSize + 20 <= pos + chunkSize) {
      // START_ELEMENT
      const nameIdx = view.getInt32(pos + hdrSize + 4, true);
      const attrStart = view.getUint16(pos + hdrSize + 8, true);
      const attrSize = Math.max(20, view.getUint16(pos + hdrSize + 10, true));
      const attrCount = view.getUint16(pos + hdrSize + 12, true);
      const tagName = stringPool[nameIdx] || 'element';

      const attrs: string[] = [];
      if (indent === 0) {
        namespaces.forEach((pfx, uri) => {
          attrs.push(`xmlns:${pfx}="${uri}"`);
        });
      }

      let aPos = pos + hdrSize + attrStart;
      for (let a = 0; a < attrCount && aPos + 20 <= pos + chunkSize; a++) {
        const aNsIdx = view.getInt32(aPos, true);
        const aNameIdx = view.getInt32(aPos + 4, true);
        const rawValIdx = view.getInt32(aPos + 8, true);
        const valType = bytes[aPos + 15];
        const valData = view.getUint32(aPos + 16, true);
        aPos += attrSize;

        const aName = stringPool[aNameIdx] || `attr${a}`;
        const aNsUri = aNsIdx >= 0 ? stringPool[aNsIdx] || '' : '';
        const aPfx = aNsUri ? namespaces.get(aNsUri) || 'android' : '';
        const fullAttrName = aPfx ? `${aPfx}:${aName}` : aName;

        let valStr = '';
        if (rawValIdx >= 0 && rawValIdx < stringPool.length) {
          valStr = stringPool[rawValIdx];
        } else if (valType === 0x03) {
          valStr = stringPool[valData] ?? '';
        } else if (valType === 0x12) {
          valStr = valData !== 0 ? 'true' : 'false';
        } else if (valType === 0x10) {
          valStr = `${valData | 0}`;
        } else if (valType === 0x11) {
          valStr = `0x${valData.toString(16)}`;
        } else if (valType === 0x01) {
          valStr = `@0x${valData.toString(16)}`;
        } else {
          valStr = `${valData}`;
        }

        attrs.push(`${fullAttrName}="${valStr}"`);
      }

      const pad = '  '.repeat(indent);
      if (attrs.length === 0) {
        lines.push(`${pad}<${tagName}>`);
      } else if (attrs.length <= 2) {
        lines.push(`${pad}<${tagName} ${attrs.join(' ')}>`);
      } else {
        lines.push(`${pad}<${tagName}`);
        attrs.forEach((at, i) => {
          lines.push(`${pad}  ${at}${i === attrs.length - 1 ? '>' : ''}`);
        });
      }
      indent++;
    } else if (chunkType === 0x0103 && pos + hdrSize + 8 <= pos + chunkSize) {
      // END_ELEMENT
      indent = Math.max(0, indent - 1);
      const nameIdx = view.getInt32(pos + hdrSize + 4, true);
      const tagName = stringPool[nameIdx] || 'element';
      lines.push(`${'  '.repeat(indent)}</${tagName}>`);
    }

    pos += chunkSize;
  }

  return lines.join('\n');
}

function readUleb128(bytes: Uint8Array, pos: number): { val: number; nextPos: number } {
  let result = 0;
  let shift = 0;
  let p = pos;
  while (p < bytes.length && shift < 35) {
    const b = bytes[p++];
    result |= (b & 0x7f) << shift;
    if ((b & 0x80) === 0) break;
    shift += 7;
  }
  return { val: result >>> 0, nextPos: p };
}

function formatDexType(desc: string): string {
  if (!desc) return 'Object';
  switch (desc[0]) {
    case 'V': return 'void';
    case 'Z': return 'boolean';
    case 'B': return 'byte';
    case 'S': return 'short';
    case 'C': return 'char';
    case 'I': return 'int';
    case 'J': return 'long';
    case 'F': return 'float';
    case 'D': return 'double';
    case '[': return `${formatDexType(desc.slice(1))}[]`;
    case 'L': {
      const inner = desc.slice(1, desc.endsWith(';') ? -1 : undefined).replace(/\//g, '.');
      if (inner.startsWith('java.lang.') && !inner.slice(10).includes('.')) return inner.slice(10);
      const dot = inner.lastIndexOf('.');
      return dot >= 0 ? inner.slice(dot + 1) : inner;
    }
    default:
      return desc;
  }
}

function formatDexAccess(flags: number, isMethod: boolean): string {
  const parts: string[] = [];
  if (flags & 0x0001) parts.push('public');
  else if (flags & 0x0002) parts.push('private');
  else if (flags & 0x0004) parts.push('protected');
  if (flags & 0x0008) parts.push('static');
  if (flags & 0x0010) parts.push('final');
  if (isMethod && (flags & 0x0400)) parts.push('abstract');
  if (isMethod && (flags & 0x0100)) parts.push('native');
  return parts.join(' ');
}

function getDalvikInsnUnits(op: number): number {
  if (op === 0x00 || op === 0x01 || op === 0x04 || op === 0x07 || (op >= 0x0a && op <= 0x12) || op === 0x1d || op === 0x1e || op === 0x21 || op === 0x27 || op === 0x28 || (op >= 0x7b && op <= 0x8f) || (op >= 0xb0 && op <= 0xcf)) {
    return 1;
  }
  if ((op >= 0x02 && op <= 0x09) || op === 0x13 || op === 0x15 || op === 0x16 || op === 0x19 || op === 0x1a || op === 0x1c || op === 0x1f || op === 0x20 || op === 0x22 || op === 0x23 || op === 0x29 || (op >= 0x2d && op <= 0x3d) || (op >= 0x44 && op <= 0x6d) || (op >= 0x90 && op <= 0xaf) || (op >= 0xd0 && op <= 0xe2)) {
    return 2;
  }
  if (op === 0x14 || op === 0x17 || op === 0x1b || op === 0x24 || op === 0x25 || op === 0x26 || op === 0x2a || op === 0x2b || op === 0x2c || (op >= 0x6e && op <= 0x78)) {
    return 3;
  }
  if (op === 0x18) return 5;
  return 1;
}

export function decompileDexBytecode(bytes: Uint8Array): DexDecompileResult {
  if (
    bytes.length < 112 ||
    bytes[0] !== 0x64 ||
    bytes[1] !== 0x65 ||
    bytes[2] !== 0x78 ||
    bytes[3] !== 0x0a
  ) {
    return { classes: [], allStrings: [] };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });

  const strSize = Math.min(view.getUint32(56, true), 45000);
  const strOff = view.getUint32(60, true);
  const typeSize = Math.min(view.getUint32(64, true), 16000);
  const typeOff = view.getUint32(68, true);
  const protoSize = Math.min(view.getUint32(72, true), 16000);
  const protoOff = view.getUint32(76, true);
  const fieldSize = Math.min(view.getUint32(80, true), 30000);
  const fieldOff = view.getUint32(84, true);
  const methodSize = Math.min(view.getUint32(88, true), 35000);
  const methodOff = view.getUint32(92, true);
  const classSize = Math.min(view.getUint32(96, true), 12000);
  const classOff = view.getUint32(100, true);

  const strings: string[] = [];
  if (strOff > 0 && strOff + strSize * 4 <= bytes.length) {
    for (let i = 0; i < strSize; i++) {
      const dataOff = view.getUint32(strOff + i * 4, true);
      if (dataOff <= 0 || dataOff >= bytes.length) {
        strings.push('');
        continue;
      }
      const { nextPos } = readUleb128(bytes, dataOff);
      let end = nextPos;
      while (end < bytes.length && bytes[end] !== 0 && end - nextPos < 512) end++;
      strings.push(decoder.decode(bytes.subarray(nextPos, end)));
    }
  }

  const types: string[] = [];
  if (typeOff > 0 && typeOff + typeSize * 4 <= bytes.length) {
    for (let i = 0; i < typeSize; i++) {
      types.push(strings[view.getUint32(typeOff + i * 4, true)] || 'Ljava/lang/Object;');
    }
  }

  const protos: { ret: string; params: string[] }[] = [];
  if (protoOff > 0 && protoOff + protoSize * 12 <= bytes.length) {
    for (let i = 0; i < protoSize; i++) {
      const pOff = protoOff + i * 12;
      const retType = formatDexType(types[view.getUint32(pOff + 4, true)] || 'V');
      const paramsOff = view.getUint32(pOff + 8, true);
      const params: string[] = [];
      if (paramsOff > 0 && paramsOff + 4 <= bytes.length) {
        const len = Math.min(view.getUint32(paramsOff, true), 20);
        for (let k = 0; k < len && paramsOff + 4 + k * 2 + 2 <= bytes.length; k++) {
          const tIdx = view.getUint16(paramsOff + 4 + k * 2, true);
          params.push(formatDexType(types[tIdx] || 'Ljava/lang/Object;'));
        }
      }
      protos.push({ ret: retType, params });
    }
  }

  const fields: { owner: string; type: string; name: string }[] = [];
  if (fieldOff > 0 && fieldOff + fieldSize * 8 <= bytes.length) {
    for (let i = 0; i < fieldSize; i++) {
      const fOff = fieldOff + i * 8;
      const cls = formatDexType(types[view.getUint16(fOff, true)] || '');
      const t = formatDexType(types[view.getUint16(fOff + 2, true)] || '');
      const n = strings[view.getUint32(fOff + 4, true)] || `f${i}`;
      fields.push({ owner: cls, type: t, name: n });
    }
  }

  const methods: { owner: string; name: string; ret: string; params: string[] }[] = [];
  if (methodOff > 0 && methodOff + methodSize * 8 <= bytes.length) {
    for (let i = 0; i < methodSize; i++) {
      const mOff = methodOff + i * 8;
      const cls = formatDexType(types[view.getUint16(mOff, true)] || '');
      const pr = protos[view.getUint16(mOff + 2, true)] || { ret: 'void', params: [] };
      const n = strings[view.getUint32(mOff + 4, true)] || `m${i}`;
      methods.push({ owner: cls, name: n, ret: pr.ret, params: pr.params });
    }
  }

  const isFrameworkClass = (rawDesc: string): boolean =>
    /^L(android\/support|androidx\/|kotlin\/|kotlinx\/|com\/google\/android\/gms|org\/apache\/)/.test(
      rawDesc
    );

  const decompileMethodCode = (
    codeOff: number,
    isStatic: boolean,
    paramCount: number
  ): string[] => {
    if (codeOff <= 0 || codeOff + 16 > bytes.length) return [];
    const regsSize = view.getUint16(codeOff, true);
    const insSize = view.getUint16(codeOff + 2, true);
    const insnsCount = Math.min(view.getUint32(codeOff + 12, true), 4000);
    const insnsStart = codeOff + 16;
    if (insnsStart + insnsCount * 2 > bytes.length) return [];

    const regExprs = new Map<number, string>();
    const firstParamReg = Math.max(0, regsSize - insSize);
    if (!isStatic) regExprs.set(firstParamReg, 'this');
    let pReg = isStatic ? firstParamReg : firstParamReg + 1;
    for (let i = 0; i < paramCount; i++) {
      regExprs.set(pReg++, `p${i}`);
    }

    const regName = (r: number) => regExprs.get(r) || `v${r}`;
    const setReg = (r: number, expr: string) => regExprs.set(r, expr);
    let lastResult = 'result';
    const out: string[] = [];

    for (let u = 0; u < insnsCount; ) {
      const unitOff = insnsStart + u * 2;
      const w0 = view.getUint16(unitOff, true);
      const op = w0 & 0xff;
      const hi = (w0 >>> 8) & 0xff;
      const len = getDalvikInsnUnits(op);
      if (u + len > insnsCount) break;

      const w1 = len >= 2 ? view.getUint16(unitOff + 2, true) : 0;
      const w2 = len >= 3 ? view.getUint16(unitOff + 4, true) : 0;

      if (op === 0x0a || op === 0x0b || op === 0x0c || op === 0x0d) {
        // move-result* / move-exception
        const dst = hi;
        if (op === 0x0d) setReg(dst, 'ex');
        else if (lastResult) {
          out.push(`    var v${dst} = ${lastResult};`);
          setReg(dst, `v${dst}`);
        }
      } else if (op === 0x01 || op === 0x04 || op === 0x07) {
        // move vA, vB
        const vA = hi & 0x0f;
        const vB = (hi >>> 4) & 0x0f;
        setReg(vA, regName(vB));
      } else if (op === 0x0e) {
        if (u + 1 < insnsCount) out.push('    return;');
      } else if (op === 0x0f || op === 0x10 || op === 0x11) {
        out.push(`    return ${regName(hi)};`);
      } else if (op === 0x12) {
        // const/4 vA, #+B
        const vA = hi & 0x0f;
        let lit = (hi >>> 4) & 0x0f;
        if (lit >= 8) lit -= 16;
        setReg(vA, `${lit}`);
      } else if (op === 0x13 || op === 0x16) {
        setReg(hi, `${(w1 << 16) >> 16}`);
      } else if (op === 0x14 || op === 0x17) {
        const val = view.getInt32(unitOff + 2, true);
        setReg(hi, `${val}`);
      } else if (op === 0x1a) {
        // const-string vAA, string@BBBB
        const s = strings[w1] ?? '';
        setReg(hi, JSON.stringify(s));
      } else if (op === 0x1b) {
        // const-string/jumbo
        const idx = view.getUint32(unitOff + 2, true);
        setReg(hi, JSON.stringify(strings[idx] ?? ''));
      } else if (op === 0x1c) {
        setReg(hi, `${formatDexType(types[w1] || 'Object')}.class`);
      } else if (op === 0x22) {
        // new-instance
        const tName = formatDexType(types[w1] || 'Object');
        setReg(hi, `new ${tName}()`);
        out.push(`    var v${hi} = new ${tName}();`);
      } else if (op === 0x23) {
        const vA = hi & 0x0f;
        const vB = (hi >>> 4) & 0x0f;
        const tName = formatDexType(types[w2] || 'Object[]');
        setReg(vA, `new ${tName.replace(/\[\]$/, '')}[${regName(vB)}]`);
      } else if (op === 0x27) {
        out.push(`    throw ${regName(hi)};`);
      } else if (op >= 0x32 && op <= 0x3d) {
        // if-*
        const disp = (w1 << 16) >> 16;
        out.push(`    if (/* cond_${op.toString(16)} ${regName(hi & 0x0f)} */) goto L_${u + disp};`);
      } else if (op >= 0x52 && op <= 0x58) {
        // iget*
        const vA = hi & 0x0f;
        const vB = (hi >>> 4) & 0x0f;
        const f = fields[w1];
        setReg(vA, f ? `${regName(vB)}.${f.name}` : `${regName(vB)}.field`);
      } else if (op >= 0x59 && op <= 0x5f) {
        // iput*
        const vA = hi & 0x0f;
        const vB = (hi >>> 4) & 0x0f;
        const f = fields[w1];
        out.push(`    ${regName(vB)}.${f ? f.name : 'field'} = ${regName(vA)};`);
      } else if (op >= 0x60 && op <= 0x66) {
        // sget*
        const f = fields[w1];
        setReg(hi, f ? `${f.owner}.${f.name}` : `field_${w1}`);
      } else if (op >= 0x67 && op <= 0x6d) {
        // sput*
        const f = fields[w1];
        out.push(`    ${f ? `${f.owner}.${f.name}` : `field_${w1}`} = ${regName(hi)};`);
      } else if (op >= 0x6e && op <= 0x72) {
        // invoke-{virtual, super, direct, static, interface}
        const m = methods[w1];
        const argCount = (hi >>> 4) & 0x0f;
        const regs = [w2 & 0x0f, (w2 >>> 4) & 0x0f, (w2 >>> 8) & 0x0f, (w2 >>> 12) & 0x0f, hi & 0x0f];
        const selected = regs.slice(0, Math.min(5, argCount));
        if (m) {
          const isStaticCall = op === 0x71;
          const receiver = isStaticCall ? m.owner : regName(selected[0] ?? 0);
          const args = (isStaticCall ? selected : selected.slice(1)).map((r) => regName(r));
          const callName = m.name === '<init>' ? m.owner : m.name;
          const expr = `${receiver}.${callName}(${args.join(', ')})`;
          if (m.ret === 'void') {
            out.push(`    ${expr};`);
            lastResult = '';
          } else {
            lastResult = expr;
            // Also record in case move-result isn't immediately used
            if (u + len >= insnsCount) out.push(`    ${expr};`);
          }
        }
      } else if (op >= 0x74 && op <= 0x78) {
        // invoke-*/range
        const m = methods[w1];
        const argCount = hi;
        const startReg = w2;
        if (m) {
          const isStaticCall = op === 0x77;
          const selected: number[] = [];
          for (let k = 0; k < argCount && k < 12; k++) selected.push(startReg + k);
          const receiver = isStaticCall ? m.owner : regName(selected[0] ?? startReg);
          const args = (isStaticCall ? selected : selected.slice(1)).map((r) => regName(r));
          const expr = `${receiver}.${m.name}(${args.join(', ')})`;
          if (m.ret === 'void') {
            out.push(`    ${expr};`);
            lastResult = '';
          } else {
            lastResult = expr;
          }
        }
      }

      u += len;
    }

    return out;
  };

  const classes: AndroidClassFile[] = [];
  if (classOff > 0 && classOff + classSize * 32 <= bytes.length) {
    // Prioritize non-framework classes first
    const indices: number[] = [];
    const fallbackIndices: number[] = [];
    for (let c = 0; c < classSize; c++) {
      const cOff = classOff + c * 32;
      const rawDesc = types[view.getUint32(cOff, true)] || '';
      if (isFrameworkClass(rawDesc)) fallbackIndices.push(c);
      else indices.push(c);
    }
    const ordered = [...indices, ...fallbackIndices];

    for (const c of ordered) {
      if (classes.length >= 160) break;
      const cOff = classOff + c * 32;
      const rawDesc = types[view.getUint32(cOff, true)] || 'Ljava/lang/Object;';
      const cFlags = view.getUint32(cOff + 4, true);
      const superIdx = view.getUint32(cOff + 8, true);
      const classDataOff = view.getUint32(cOff + 24, true);

      const fqcn = rawDesc.slice(1, rawDesc.endsWith(';') ? -1 : undefined).replace(/\//g, '.');
      const lastDot = fqcn.lastIndexOf('.');
      const pkg = lastDot > 0 ? fqcn.slice(0, lastDot) : '';
      const simple = lastDot > 0 ? fqcn.slice(lastDot + 1) : fqcn;
      const superName = superIdx !== 0xffffffff ? formatDexType(types[superIdx] || '') : '';

      const lines: string[] = [];
      lines.push(`// Decompiled Dalvik DEX class`);
      if (pkg) {
        lines.push(`package ${pkg};`);
        lines.push('');
      }
      const cVis = formatDexAccess(cFlags, false);
      const ext = superName && superName !== 'Object' ? ` extends ${superName}` : '';
      lines.push(`${cVis ? `${cVis} ` : ''}class ${simple}${ext} {`);

      if (classDataOff > 0 && classDataOff < bytes.length) {
        let p = classDataOff;
        const sf = readUleb128(bytes, p); p = sf.nextPos;
        const inf = readUleb128(bytes, p); p = inf.nextPos;
        const dm = readUleb128(bytes, p); p = dm.nextPos;
        const vm = readUleb128(bytes, p); p = vm.nextPos;

        let fIdx = 0;
        for (let k = 0; k < sf.val + inf.val && p < bytes.length; k++) {
          if (k === sf.val) fIdx = 0;
          const diff = readUleb128(bytes, p); p = diff.nextPos;
          const fl = readUleb128(bytes, p); p = fl.nextPos;
          fIdx += diff.val;
          const f = fields[fIdx];
          if (f) {
            const fm = formatDexAccess(fl.val, false);
            lines.push(`  ${fm ? `${fm} ` : ''}${f.type} ${f.name};`);
          }
        }

        let mIdx = 0;
        for (let k = 0; k < dm.val + vm.val && p < bytes.length; k++) {
          if (k === dm.val) mIdx = 0;
          const diff = readUleb128(bytes, p); p = diff.nextPos;
          const fl = readUleb128(bytes, p); p = fl.nextPos;
          const co = readUleb128(bytes, p); p = co.nextPos;
          mIdx += diff.val;
          const m = methods[mIdx];
          if (!m) continue;

          const mm = formatDexAccess(fl.val, true);
          const isStatic = (fl.val & 0x0008) !== 0;
          const paramList = m.params.map((pt, pi) => `${pt} p${pi}`).join(', ');
          const mHeader = m.name === '<init>' ? `${mm ? `${mm} ` : ''}${simple}(${paramList})` : `${mm ? `${mm} ` : ''}${m.ret} ${m.name}(${paramList})`;

          lines.push('');
          if (co.val === 0) {
            lines.push(`  ${mHeader};`);
          } else {
            lines.push(`  ${mHeader} {`);
            const body = decompileMethodCode(co.val, isStatic, m.params.length);
            if (body.length === 0) lines.push('    // empty method');
            else body.forEach((l) => lines.push(l));
            lines.push('  }');
          }
        }
      }

      lines.push('}');
      classes.push({
        path: `${fqcn.replace(/\./g, '/')}.java`,
        source: lines.join('\n'),
      });
    }
  }

  return {
    classes,
    allStrings: strings.filter((s) => s.length >= 3),
  };
}
