export interface JavaClassSummary {
  className: string;
  superClass: string;
  javaVersion: string;
  methods: string[];
  fields: string[];
  stringsCount: number;
}

export interface JavaDecompileResult {
  source: string;
  summary?: JavaClassSummary;
  scanStrings: string[];
}

interface MemberRefInfo {
  className: string;
  name: string;
  descriptor: string;
  kind: 'field' | 'method' | 'interface';
}

interface ExceptionEntry {
  startPc: number;
  endPc: number;
  handlerPc: number;
  catchType: string;
}

interface LocalVarEntry {
  startPc: number;
  length: number;
  name: string;
  descriptor: string;
  slot: number;
}

interface DecodedInsn {
  pc: number;
  nextPc: number;
  op: number;
  operands: number[];
}

export function mapJavaVersion(major: number): string {
  if (major <= 45) return 'Java 1.1';
  if (major >= 46 && major <= 72) return `Java ${major - 44}`;
  return `Bytecode v${major}`;
}

function simplifyTypeName(fqcn: string): string {
  const clean = fqcn.replace(/\//g, '.').replace(/\$/g, '.');
  if (clean.startsWith('java.lang.') && !clean.slice(10).includes('.')) {
    return clean.slice(10);
  }
  const lastDot = clean.lastIndexOf('.');
  return lastDot >= 0 ? clean.slice(lastDot + 1) : clean;
}

function parseDescriptorType(desc: string, pos = 0): { type: string; nextPos: number } {
  if (pos >= desc.length) return { type: 'Object', nextPos: pos };
  const ch = desc[pos];
  switch (ch) {
    case 'V':
      return { type: 'void', nextPos: pos + 1 };
    case 'Z':
      return { type: 'boolean', nextPos: pos + 1 };
    case 'B':
      return { type: 'byte', nextPos: pos + 1 };
    case 'S':
      return { type: 'short', nextPos: pos + 1 };
    case 'C':
      return { type: 'char', nextPos: pos + 1 };
    case 'I':
      return { type: 'int', nextPos: pos + 1 };
    case 'J':
      return { type: 'long', nextPos: pos + 1 };
    case 'F':
      return { type: 'float', nextPos: pos + 1 };
    case 'D':
      return { type: 'double', nextPos: pos + 1 };
    case '[': {
      const inner = parseDescriptorType(desc, pos + 1);
      return { type: `${inner.type}[]`, nextPos: inner.nextPos };
    }
    case 'L': {
      const semi = desc.indexOf(';', pos + 1);
      if (semi < 0) return { type: 'Object', nextPos: desc.length };
      return { type: simplifyTypeName(desc.slice(pos + 1, semi)), nextPos: semi + 1 };
    }
    default:
      return { type: 'Object', nextPos: pos + 1 };
  }
}

function parseMethodDescriptor(desc: string): { params: string[]; returnType: string } {
  if (!desc.startsWith('(')) return { params: [], returnType: 'void' };
  const closeIdx = desc.indexOf(')');
  if (closeIdx < 0) return { params: [], returnType: 'void' };
  const params: string[] = [];
  let p = 1;
  while (p < closeIdx) {
    const parsed = parseDescriptorType(desc, p);
    params.push(parsed.type);
    p = Math.max(p + 1, parsed.nextPos);
  }
  const ret = parseDescriptorType(desc, closeIdx + 1);
  return { params, returnType: ret.type };
}

function formatAccessFlags(flags: number, isMethod: boolean): string {
  const parts: string[] = [];
  if (flags & 0x0001) parts.push('public');
  else if (flags & 0x0002) parts.push('private');
  else if (flags & 0x0004) parts.push('protected');
  if (flags & 0x0008) parts.push('static');
  if (flags & 0x0010) parts.push('final');
  if (isMethod) {
    if (flags & 0x0020) parts.push('synchronized');
    if (flags & 0x0100) parts.push('native');
    if (flags & 0x0400) parts.push('abstract');
  }
  return parts.join(' ');
}

function decodeInstructionAt(
  bytes: Uint8Array,
  view: DataView,
  bcStart: number,
  bcEnd: number,
  pc: number
): DecodedInsn | null {
  if (pc >= bcEnd) return null;
  const op = bytes[pc];
  const relPc = pc - bcStart;

  const readU8 = (off: number) => (pc + off < bcEnd ? bytes[pc + off] : 0);
  const readI8 = (off: number) => (pc + off < bcEnd ? view.getInt8(pc + off) : 0);
  const readU16 = (off: number) => (pc + off + 1 < bcEnd ? view.getUint16(pc + off, false) : 0);
  const readI16 = (off: number) => (pc + off + 1 < bcEnd ? view.getInt16(pc + off, false) : 0);
  const readI32 = (off: number) => (pc + off + 3 < bcEnd ? view.getInt32(pc + off, false) : 0);

  if (op === 0xaa) {
    // tableswitch
    const pad = (4 - ((relPc + 1) % 4)) % 4;
    const base = pc + 1 + pad;
    if (base + 12 > bcEnd) return null;
    const def = view.getInt32(base, false);
    const low = view.getInt32(base + 4, false);
    const high = view.getInt32(base + 8, false);
    const count = Math.max(0, Math.min(256, high - low + 1));
    const end = base + 12 + count * 4;
    if (end > bcEnd) return null;
    const ops = [def, low, high];
    for (let i = 0; i < count; i++) {
      ops.push(view.getInt32(base + 12 + i * 4, false));
    }
    return { pc, nextPc: end, op, operands: ops };
  }

  if (op === 0xab) {
    // lookupswitch
    const pad = (4 - ((relPc + 1) % 4)) % 4;
    const base = pc + 1 + pad;
    if (base + 8 > bcEnd) return null;
    const def = view.getInt32(base, false);
    const npairs = Math.max(0, Math.min(256, view.getInt32(base + 4, false)));
    const end = base + 8 + npairs * 8;
    if (end > bcEnd) return null;
    const ops = [def, npairs];
    for (let i = 0; i < npairs; i++) {
      ops.push(view.getInt32(base + 8 + i * 8, false));
      ops.push(view.getInt32(base + 12 + i * 8, false));
    }
    return { pc, nextPc: end, op, operands: ops };
  }

  if (op === 0xc4) {
    // wide
    const subOp = readU8(1);
    if (subOp === 0x84) {
      return { pc, nextPc: pc + 6, op: 0xc400 | subOp, operands: [readU16(2), readI16(4)] };
    }
    return { pc, nextPc: pc + 4, op: 0xc400 | subOp, operands: [readU16(2)] };
  }

  if (op === 0x10) return { pc, nextPc: pc + 2, op, operands: [readI8(1)] }; // bipush
  if (op === 0x11) return { pc, nextPc: pc + 3, op, operands: [readI16(1)] }; // sipush
  if (op === 0x12 || op === 0xbc) return { pc, nextPc: pc + 2, op, operands: [readU8(1)] }; // ldc, newarray
  if ((op >= 0x15 && op <= 0x19) || (op >= 0x36 && op <= 0x3a) || op === 0xa9) {
    return { pc, nextPc: pc + 2, op, operands: [readU8(1)] };
  }
  if (op === 0x84) return { pc, nextPc: pc + 3, op, operands: [readU8(1), readI8(2)] }; // iinc
  if (op === 0x13 || op === 0x14 || (op >= 0xb2 && op <= 0xb8) || op === 0xbb || op === 0xbd || op === 0xc0 || op === 0xc1) {
    return { pc, nextPc: pc + 3, op, operands: [readU16(1)] };
  }
  if ((op >= 0x99 && op <= 0xa8) || op === 0xc6 || op === 0xc7) {
    return { pc, nextPc: pc + 3, op, operands: [readI16(1)] }; // branch i16
  }
  if (op === 0xc5) return { pc, nextPc: pc + 4, op, operands: [readU16(1), readU8(3)] }; // multianewarray
  if (op === 0xb9 || op === 0xba) return { pc, nextPc: pc + 5, op, operands: [readU16(1), readU8(3)] }; // invokeinterface/dynamic
  if (op === 0xc8 || op === 0xc9) return { pc, nextPc: pc + 5, op, operands: [readI32(1)] }; // goto_w, jsr_w

  return { pc, nextPc: pc + 1, op, operands: [] };
}

interface StackExpr {
  code: string;
  isNewPending?: string;
  arrayInit?: { elemType: string; elements: string[] };
}

const INVERTED_COND: Record<number, string> = {
  0x99: '!= 0',
  0x9a: '== 0',
  0x9b: '>= 0',
  0x9c: '< 0',
  0x9d: '<= 0',
  0x9e: '> 0',
  0x9f: '!=',
  0xa0: '==',
  0xa1: '>=',
  0xa2: '<',
  0xa3: '<=',
  0xa4: '>',
  0xa5: '!=',
  0xa6: '==',
  0xc6: '!= null',
  0xc7: '== null',
};

const DIRECT_COND: Record<number, string> = {
  0x99: '== 0',
  0x9a: '!= 0',
  0x9b: '< 0',
  0x9c: '>= 0',
  0x9d: '> 0',
  0x9e: '<= 0',
  0x9f: '==',
  0xa0: '!=',
  0xa1: '<',
  0xa2: '>=',
  0xa3: '>',
  0xa4: '<=',
  0xa5: '==',
  0xa6: '!=',
  0xc6: '== null',
  0xc7: '!= null',
};

const NEWARRAY_TYPES: Record<number, string> = {
  4: 'boolean',
  5: 'char',
  6: 'float',
  7: 'double',
  8: 'byte',
  9: 'short',
  10: 'int',
  11: 'long',
};

function formatNumberLiteral(val: number): string {
  return `${val}`;
}

export function decompileJavaClass(bytes: Uint8Array, filePath: string): JavaDecompileResult {
  if (
    bytes.length < 16 ||
    bytes[0] !== 0xca ||
    bytes[1] !== 0xfe ||
    bytes[2] !== 0xba ||
    bytes[3] !== 0xbe
  ) {
    return { source: `// Invalid Java .class header: ${filePath}`, scanStrings: [] };
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const decoder = new TextDecoder('utf-8', { fatal: false });
  const majorVersion = view.getUint16(6, false);
  const cpCount = view.getUint16(8, false);

  const utf8Entries = new Map<number, string>();
  const intLits = new Map<number, number>();
  const floatLits = new Map<number, number>();
  const longLits = new Map<number, bigint>();
  const doubleLits = new Map<number, number>();
  const classNameIdx = new Map<number, number>();
  const stringLitIdx = new Map<number, number>();
  const nameAndType = new Map<number, { nameIdx: number; descIdx: number }>();
  const memberRefs: { cpIdx: number; classIdx: number; ntIdx: number; kind: 'field' | 'method' | 'interface' }[] = [];
  const cpMemberMap = new Map<number, { classIdx: number; ntIdx: number; kind: 'field' | 'method' | 'interface' }>();
  const invokeDynamicMap = new Map<number, { bsmIdx: number; ntIdx: number }>();

  let offset = 10;
  try {
    for (let i = 1; i < cpCount && offset < bytes.length; i++) {
      const tag = bytes[offset++];
      switch (tag) {
        case 1: {
          if (offset + 2 > bytes.length) throw new Error('EOF');
          const len = view.getUint16(offset, false);
          offset += 2;
          utf8Entries.set(i, decoder.decode(bytes.subarray(offset, offset + len)));
          offset += len;
          break;
        }
        case 3:
          intLits.set(i, view.getInt32(offset, false));
          offset += 4;
          break;
        case 4:
          floatLits.set(i, view.getFloat32(offset, false));
          offset += 4;
          break;
        case 5:
          if (offset + 8 <= bytes.length) {
            longLits.set(i, view.getBigInt64(offset, false));
          }
          offset += 8;
          i++;
          break;
        case 6:
          if (offset + 8 <= bytes.length) {
            doubleLits.set(i, view.getFloat64(offset, false));
          }
          offset += 8;
          i++;
          break;
        case 7:
          classNameIdx.set(i, view.getUint16(offset, false));
          offset += 2;
          break;
        case 8:
          stringLitIdx.set(i, view.getUint16(offset, false));
          offset += 2;
          break;
        case 9:
        case 10:
        case 11: {
          const cIdx = view.getUint16(offset, false);
          const ntIdx = view.getUint16(offset + 2, false);
          const kind = tag === 9 ? 'field' : tag === 11 ? 'interface' : 'method';
          memberRefs.push({ cpIdx: i, classIdx: cIdx, ntIdx, kind });
          cpMemberMap.set(i, { classIdx: cIdx, ntIdx, kind });
          offset += 4;
          break;
        }
        case 12: {
          const nIdx = view.getUint16(offset, false);
          const dIdx = view.getUint16(offset + 2, false);
          nameAndType.set(i, { nameIdx: nIdx, descIdx: dIdx });
          offset += 4;
          break;
        }
        case 15:
          offset += 3;
          break;
        case 16:
        case 19:
        case 20:
          offset += 2;
          break;
        case 17:
        case 18: {
          const bsmIdx = view.getUint16(offset, false);
          const ntIdx = view.getUint16(offset + 2, false);
          invokeDynamicMap.set(i, { bsmIdx, ntIdx });
          offset += 4;
          break;
        }
        default:
          i = cpCount;
          break;
      }
    }
  } catch {
    // Graceful constant pool recovery
  }

  const resolveClassRaw = (cpIdx: number): string => {
    const uIdx = classNameIdx.get(cpIdx);
    const raw = uIdx ? utf8Entries.get(uIdx) : undefined;
    if (!raw) return 'Object';
    if (raw.startsWith('[')) return parseDescriptorType(raw).type;
    return raw.replace(/\//g, '.');
  };

  const resolveClassSimple = (cpIdx: number): string => simplifyTypeName(resolveClassRaw(cpIdx));

  const resolveMember = (cpIdx: number): MemberRefInfo | null => {
    const m = cpMemberMap.get(cpIdx);
    if (!m) return null;
    const cls = resolveClassRaw(m.classIdx);
    const nt = nameAndType.get(m.ntIdx);
    const name = nt ? utf8Entries.get(nt.nameIdx) || 'member' : 'member';
    const desc = nt ? utf8Entries.get(nt.descIdx) || '()V' : '()V';
    return { className: cls, name, descriptor: desc, kind: m.kind };
  };

  const resolveLdc = (cpIdx: number): StackExpr => {
    const strU = stringLitIdx.get(cpIdx);
    if (strU !== undefined) {
      return { code: JSON.stringify(utf8Entries.get(strU) ?? '') };
    }
    if (intLits.has(cpIdx)) return { code: `${intLits.get(cpIdx)}` };
    if (floatLits.has(cpIdx)) return { code: `${Number(floatLits.get(cpIdx)).toFixed(2)}f` };
    if (longLits.has(cpIdx)) return { code: `${longLits.get(cpIdx)}L` };
    if (doubleLits.has(cpIdx)) return { code: `${doubleLits.get(cpIdx)}` };
    if (classNameIdx.has(cpIdx)) return { code: `${resolveClassSimple(cpIdx)}.class` };
    return { code: `cp_${cpIdx}` };
  };

  let thisClassRaw = filePath.replace(/\.class$/i, '').replace(/\//g, '.');
  let superClassRaw = 'java.lang.Object';
  let classFlags = 0;
  const interfaces: string[] = [];
  const fieldsOut: string[] = [];
  const methodSummaries: string[] = [];
  const decompiledMethods: {
    header: string;
    bodyLines: string[];
    isAbstractOrNative: boolean;
  }[] = [];

  const imports = new Set<string>();
  const addImport = (fqcn: string) => {
    if (
      fqcn.includes('.') &&
      !fqcn.startsWith('java.lang.') &&
      !fqcn.startsWith('[') &&
      !fqcn.includes('$')
    ) {
      imports.add(fqcn);
    }
  };

  interface RawMethodData {
    flags: number;
    name: string;
    desc: string;
    codeStart: number;
    codeEnd: number;
    bcStart: number;
    bcEnd: number;
    exceptions: ExceptionEntry[];
    localVars: LocalVarEntry[];
    hasCode: boolean;
  }

  const rawMethods: RawMethodData[] = [];
  const bootstrapConcatTemplates = new Map<number, string>();

  try {
    if (offset + 8 <= bytes.length) {
      classFlags = view.getUint16(offset, false);
      const thisIdx = view.getUint16(offset + 2, false);
      const superIdx = view.getUint16(offset + 4, false);
      const ifaceCount = view.getUint16(offset + 6, false);
      offset += 8;

      if (thisIdx) thisClassRaw = resolveClassRaw(thisIdx);
      if (superIdx) superClassRaw = resolveClassRaw(superIdx);

      for (let i = 0; i < ifaceCount && offset + 2 <= bytes.length; i++) {
        const iface = resolveClassRaw(view.getUint16(offset, false));
        addImport(iface);
        interfaces.push(simplifyTypeName(iface));
        offset += 2;
      }

      if (offset + 2 <= bytes.length) {
        const fieldsCount = view.getUint16(offset, false);
        offset += 2;
        for (let i = 0; i < fieldsCount && offset + 8 <= bytes.length; i++) {
          const fFlags = view.getUint16(offset, false);
          const fName = utf8Entries.get(view.getUint16(offset + 2, false)) || `field${i}`;
          const fDesc = utf8Entries.get(view.getUint16(offset + 4, false)) || 'Ljava/lang/Object;';
          const attrCount = view.getUint16(offset + 6, false);
          offset += 8;

          let constValStr = '';
          for (let a = 0; a < attrCount && offset + 6 <= bytes.length; a++) {
            const attrName = utf8Entries.get(view.getUint16(offset, false));
            const attrLen = view.getUint32(offset + 2, false);
            if (attrName === 'ConstantValue' && attrLen === 2 && offset + 8 <= bytes.length) {
              const cIdx = view.getUint16(offset + 6, false);
              if (stringLitIdx.has(cIdx)) {
                constValStr = ` = ${JSON.stringify(utf8Entries.get(stringLitIdx.get(cIdx)!) ?? '')}`;
              } else if (intLits.has(cIdx)) {
                constValStr = ` = ${intLits.get(cIdx)}`;
              } else if (longLits.has(cIdx)) {
                constValStr = ` = ${longLits.get(cIdx)}L`;
              }
            }
            offset += 6 + attrLen;
          }

          const mods = formatAccessFlags(fFlags, false);
          const fType = parseDescriptorType(fDesc).type;
          fieldsOut.push(`${mods ? `${mods} ` : ''}${fType} ${fName}${constValStr};`);
        }
      }

      if (offset + 2 <= bytes.length) {
        const methodsCount = view.getUint16(offset, false);
        offset += 2;
        for (let i = 0; i < methodsCount && offset + 8 <= bytes.length; i++) {
          const mFlags = view.getUint16(offset, false);
          const mName = utf8Entries.get(view.getUint16(offset + 2, false)) || `method${i}`;
          const mDesc = utf8Entries.get(view.getUint16(offset + 4, false)) || '()V';
          const attrCount = view.getUint16(offset + 6, false);
          offset += 8;

          let hasCode = false;
          let codeStart = 0;
          let codeEnd = 0;
          let bcStart = 0;
          let bcEnd = 0;
          const exceptions: ExceptionEntry[] = [];
          const localVars: LocalVarEntry[] = [];

          for (let a = 0; a < attrCount && offset + 6 <= bytes.length; a++) {
            const attrName = utf8Entries.get(view.getUint16(offset, false));
            const attrLen = view.getUint32(offset + 2, false);
            const aStart = offset + 6;
            const aEnd = Math.min(bytes.length, aStart + attrLen);

            if (attrName === 'Code' && aStart + 8 < aEnd) {
              hasCode = true;
              codeStart = aStart;
              codeEnd = aEnd;
              const codeLen = view.getUint32(aStart + 4, false);
              bcStart = aStart + 8;
              bcEnd = Math.min(aEnd, bcStart + codeLen);

              if (bcEnd + 2 <= aEnd) {
                const exTableLen = view.getUint16(bcEnd, false);
                let exPos = bcEnd + 2;
                for (let ex = 0; ex < exTableLen && exPos + 8 <= aEnd; ex++) {
                  const sPc = view.getUint16(exPos, false);
                  const ePc = view.getUint16(exPos + 2, false);
                  const hPc = view.getUint16(exPos + 4, false);
                  const cTypeIdx = view.getUint16(exPos + 6, false);
                  exceptions.push({
                    startPc: sPc,
                    endPc: ePc,
                    handlerPc: hPc,
                    catchType: cTypeIdx === 0 ? 'Throwable' : resolveClassSimple(cTypeIdx),
                  });
                  exPos += 8;
                }

                if (exPos + 2 <= aEnd) {
                  const subAttrCount = view.getUint16(exPos, false);
                  let subPos = exPos + 2;
                  for (let sa = 0; sa < subAttrCount && subPos + 6 <= aEnd; sa++) {
                    const saName = utf8Entries.get(view.getUint16(subPos, false));
                    const saLen = view.getUint32(subPos + 2, false);
                    const saData = subPos + 6;
                    if (saName === 'LocalVariableTable' && saData + 2 <= aEnd) {
                      const lvCount = view.getUint16(saData, false);
                      let lvPos = saData + 2;
                      for (let lv = 0; lv < lvCount && lvPos + 10 <= aEnd; lv++) {
                        const startPc = view.getUint16(lvPos, false);
                        const length = view.getUint16(lvPos + 2, false);
                        const lName = utf8Entries.get(view.getUint16(lvPos + 4, false)) || '';
                        const lDesc = utf8Entries.get(view.getUint16(lvPos + 6, false)) || '';
                        const slot = view.getUint16(lvPos + 8, false);
                        if (lName) {
                          localVars.push({ startPc, length, name: lName, descriptor: lDesc, slot });
                        }
                        lvPos += 10;
                      }
                    }
                    subPos += 6 + saLen;
                  }
                }
              }
            }
            offset += 6 + attrLen;
          }

          rawMethods.push({
            flags: mFlags,
            name: mName,
            desc: mDesc,
            codeStart,
            codeEnd,
            bcStart,
            bcEnd,
            exceptions,
            localVars,
            hasCode,
          });
        }
      }

      // Parse Class Attributes (BootstrapMethods for invokedynamic string concat)
      if (offset + 2 <= bytes.length) {
        const classAttrCount = view.getUint16(offset, false);
        offset += 2;
        for (let a = 0; a < classAttrCount && offset + 6 <= bytes.length; a++) {
          const attrName = utf8Entries.get(view.getUint16(offset, false));
          const attrLen = view.getUint32(offset + 2, false);
          const aStart = offset + 6;
          if (attrName === 'BootstrapMethods' && aStart + 2 <= bytes.length) {
            const numBsm = view.getUint16(aStart, false);
            let bPos = aStart + 2;
            for (let b = 0; b < numBsm && bPos + 4 <= bytes.length; b++) {
              const numArgs = view.getUint16(bPos + 2, false);
              bPos += 4;
              if (numArgs > 0 && bPos + 2 <= bytes.length) {
                const firstArgCp = view.getUint16(bPos, false);
                const strU = stringLitIdx.get(firstArgCp);
                if (strU !== undefined) {
                  const tmpl = utf8Entries.get(strU);
                  if (tmpl) bootstrapConcatTemplates.set(b, tmpl);
                }
              }
              bPos += numArgs * 2;
            }
          }
          offset += 6 + attrLen;
        }
      }
    }
  } catch {
    // Graceful truncation recovery
  }

  const thisSimpleName = simplifyTypeName(thisClassRaw);
  const pkgEnd = thisClassRaw.lastIndexOf('.');
  const pkgName = pkgEnd > 0 ? thisClassRaw.slice(0, pkgEnd) : '';

  for (const ref of memberRefs) {
    addImport(resolveClassRaw(ref.classIdx));
  }
  addImport(superClassRaw);

  // Decompile each method body
  for (const m of rawMethods) {
    const parsedDesc = parseMethodDescriptor(m.desc);
    const isStatic = (m.flags & 0x0008) !== 0;
    const isCtor = m.name === '<init>';
    const isClinit = m.name === '<clinit>';
    const mods = formatAccessFlags(m.flags, true);

    const slotNames = new Map<number, string>();
    const slotTypes = new Map<number, string>();
    let slotCursor = 0;
    if (!isStatic) {
      slotNames.set(0, 'this');
      slotTypes.set(0, thisSimpleName);
      slotCursor = 1;
    }

    const paramDecls: string[] = [];
    parsedDesc.params.forEach((pType, idx) => {
      const lvMatch = m.localVars.find((lv) => lv.slot === slotCursor && lv.startPc === 0);
      const pName = lvMatch?.name || `arg${idx}`;
      slotNames.set(slotCursor, pName);
      slotTypes.set(slotCursor, pType);
      paramDecls.push(`${pType} ${pName}`);
      slotCursor += pType === 'long' || pType === 'double' ? 2 : 1;
    });

    m.localVars.forEach((lv) => {
      if (!slotNames.has(lv.slot)) {
        slotNames.set(lv.slot, lv.name);
        slotTypes.set(lv.slot, parseDescriptorType(lv.descriptor).type);
      }
    });

    const getLocalName = (slot: number): string => {
      if (!slotNames.has(slot)) slotNames.set(slot, `var${slot}`);
      return slotNames.get(slot)!;
    };

    const header = isClinit
      ? 'static'
      : isCtor
        ? `${mods ? `${mods} ` : ''}${thisSimpleName}(${paramDecls.join(', ')})`
        : `${mods ? `${mods} ` : ''}${parsedDesc.returnType} ${m.name}(${paramDecls.join(', ')})`;

    methodSummaries.push(header);

    if (!m.hasCode) {
      decompiledMethods.push({ header, bodyLines: [], isAbstractOrNative: true });
      continue;
    }

    const insns: DecodedInsn[] = [];
    for (let pc = m.bcStart; pc < m.bcEnd && insns.length < 4000; ) {
      const insn = decodeInstructionAt(bytes, view, m.bcStart, m.bcEnd, pc);
      if (!insn) break;
      insns.push(insn);
      pc = insn.nextPc;
    }

    const bodyLines: string[] = [];
    const stack: StackExpr[] = [];
    const declaredLocals = new Set<string>(Array.from(slotNames.values()));
    const pop = (): StackExpr => stack.pop() ?? { code: '/* stack */' };

    const branchTargets = new Set<number>();
    const loopBackTargets = new Set<number>();
    for (const insn of insns) {
      const rel = insn.pc - m.bcStart;
      if ((insn.op >= 0x99 && insn.op <= 0xa8) || insn.op === 0xc6 || insn.op === 0xc7 || insn.op === 0xc8 || insn.op === 0xc9) {
        const target = rel + insn.operands[0];
        branchTargets.add(target);
        if (target < rel) loopBackTargets.add(target);
      }
    }

    const exceptionStarts = new Map<number, ExceptionEntry[]>();
    const exceptionHandlers = new Map<number, ExceptionEntry[]>();
    for (const ex of m.exceptions) {
      const sArr = exceptionStarts.get(ex.startPc) || [];
      sArr.push(ex);
      exceptionStarts.set(ex.startPc, sArr);
      const hArr = exceptionHandlers.get(ex.handlerPc) || [];
      hArr.push(ex);
      exceptionHandlers.set(ex.handlerPc, hArr);
    }

    let indent = 2;
    const pad = () => '  '.repeat(indent);
    const openBlocks: { endRelPc: number; isElse?: boolean; isLoop?: boolean }[] = [];

    const closeBlocksAt = (relPc: number) => {
      while (openBlocks.length > 0 && openBlocks[openBlocks.length - 1].endRelPc <= relPc) {
        openBlocks.pop();
        indent = Math.max(2, indent - 1);
        bodyLines.push(`${pad()}}`);
      }
    };

    for (let idx = 0; idx < insns.length; idx++) {
      const insn = insns[idx];
      const relPc = insn.pc - m.bcStart;
      closeBlocksAt(relPc);

      if (exceptionStarts.has(relPc)) {
        bodyLines.push(`${pad()}try {`);
        indent++;
      }
      if (exceptionHandlers.has(relPc)) {
        const handlers = exceptionHandlers.get(relPc)!;
        indent = Math.max(2, indent - 1);
        const catchExName = `ex_${relPc}`;
        bodyLines.push(`${pad()}} catch (${handlers[0].catchType} ${catchExName}) {`);
        indent++;
        stack.push({ code: catchExName });
      }
      if (loopBackTargets.has(relPc)) {
        bodyLines.push(`${pad()}while (true) { // loop @${relPc}`);
        indent++;
        openBlocks.push({ endRelPc: 999999, isLoop: true });
      }

      const op = insn.op;
      const actualOp = op > 0xff ? op & 0xff : op;

      switch (actualOp) {
        case 0x00:
          break; // nop
        case 0x01:
          stack.push({ code: 'null' });
          break;
        case 0x02:
        case 0x03:
        case 0x04:
        case 0x05:
        case 0x06:
        case 0x07:
        case 0x08:
          stack.push({ code: `${actualOp - 0x03}` });
          break;
        case 0x09:
        case 0x0a:
          stack.push({ code: `${actualOp - 0x09}L` });
          break;
        case 0x0b:
        case 0x0c:
        case 0x0d:
          stack.push({ code: `${actualOp - 0x0b}.0f` });
          break;
        case 0x0e:
        case 0x0f:
          stack.push({ code: `${actualOp - 0x0e}.0` });
          break;
        case 0x10:
        case 0x11:
          stack.push({ code: formatNumberLiteral(insn.operands[0]) });
          break;
        case 0x12:
        case 0x13:
        case 0x14:
          stack.push(resolveLdc(insn.operands[0]));
          break;

        // Loads
        case 0x15:
        case 0x16:
        case 0x17:
        case 0x18:
        case 0x19:
          stack.push({ code: getLocalName(insn.operands[0]) });
          break;
        case 0x1a:
        case 0x1b:
        case 0x1c:
        case 0x1d:
          stack.push({ code: getLocalName(actualOp - 0x1a) });
          break;
        case 0x1e:
        case 0x1f:
        case 0x20:
        case 0x21:
          stack.push({ code: getLocalName(actualOp - 0x1e) });
          break;
        case 0x22:
        case 0x23:
        case 0x24:
        case 0x25:
          stack.push({ code: getLocalName(actualOp - 0x22) });
          break;
        case 0x26:
        case 0x27:
        case 0x28:
        case 0x29:
          stack.push({ code: getLocalName(actualOp - 0x26) });
          break;
        case 0x2a:
        case 0x2b:
        case 0x2c:
        case 0x2d:
          stack.push({ code: getLocalName(actualOp - 0x2a) });
          break;

        // Array loads
        case 0x2e:
        case 0x2f:
        case 0x30:
        case 0x31:
        case 0x32:
        case 0x33:
        case 0x34:
        case 0x35: {
          const index = pop();
          const arr = pop();
          stack.push({ code: `${arr.code}[${index.code}]` });
          break;
        }

        // Stores
        case 0x36:
        case 0x37:
        case 0x38:
        case 0x39:
        case 0x3a: {
          const val = pop();
          const name = getLocalName(insn.operands[0]);
          const lType = slotTypes.get(insn.operands[0]) || 'var';
          const prefix = declaredLocals.has(name) ? '' : `${lType} `;
          declaredLocals.add(name);
          bodyLines.push(`${pad()}${prefix}${name} = ${val.code};`);
          break;
        }
        case 0x3b:
        case 0x3c:
        case 0x3d:
        case 0x3e:
        case 0x3f:
        case 0x40:
        case 0x41:
        case 0x42:
        case 0x43:
        case 0x44:
        case 0x45:
        case 0x46:
        case 0x47:
        case 0x48:
        case 0x49:
        case 0x4a:
        case 0x4b:
        case 0x4c:
        case 0x4d:
        case 0x4e:
        case 0x4f:
        case 0x50:
        case 0x51:
        case 0x52:
        case 0x53:
        case 0x54:
        case 0x55:
        case 0x56: {
          if (actualOp >= 0x4f) {
            const val = pop();
            const index = pop();
            const arr = pop();
            if (arr.arrayInit && stack.length > 0 && stack[stack.length - 1].arrayInit === arr.arrayInit) {
              const idxNum = Number(index.code);
              if (Number.isInteger(idxNum) && idxNum >= 0 && idxNum < 64) {
                arr.arrayInit.elements[idxNum] = val.code;
                const filled = arr.arrayInit.elements.map((e) => e ?? '0');
                const rendered = `new ${arr.arrayInit.elemType}[] { ${filled.join(', ')} }`;
                stack[stack.length - 1].code = rendered;
                break;
              }
            }
            bodyLines.push(`${pad()}${arr.code}[${index.code}] = ${val.code};`);
            break;
          }
          const groupSlot = (actualOp - 0x3b) % 4;
          const val = pop();
          const name = getLocalName(groupSlot);
          const inferredType =
            actualOp >= 0x4b ? 'var' : actualOp >= 0x47 ? 'double' : actualOp >= 0x43 ? 'float' : actualOp >= 0x3f ? 'long' : 'int';
          const prefix = declaredLocals.has(name) ? '' : `${slotTypes.get(groupSlot) || inferredType} `;
          declaredLocals.add(name);
          bodyLines.push(`${pad()}${prefix}${name} = ${val.code};`);
          break;
        }

        case 0x57: // pop
        case 0x58: {
          const top = pop();
          if (top.code && !top.code.startsWith('/*')) {
            bodyLines.push(`${pad()}${top.code};`);
          }
          break;
        }
        case 0x59: {
          // dup
          const top = stack[stack.length - 1] ?? { code: '/* dup */' };
          stack.push({ ...top });
          break;
        }
        case 0x5a:
        case 0x5b:
        case 0x5c: {
          const top = stack[stack.length - 1] ?? { code: '/* dup */' };
          stack.push({ ...top });
          break;
        }
        case 0x5f: {
          // swap
          if (stack.length >= 2) {
            const a = stack.pop()!;
            const b = stack.pop()!;
            stack.push(a, b);
          }
          break;
        }

        // Binary arithmetic & bitwise ops
        case 0x60:
        case 0x61:
        case 0x62:
        case 0x63: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} + ${b.code})` });
          break;
        }
        case 0x64:
        case 0x65:
        case 0x66:
        case 0x67: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} - ${b.code})` });
          break;
        }
        case 0x68:
        case 0x69:
        case 0x6a:
        case 0x6b: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} * ${b.code})` });
          break;
        }
        case 0x6c:
        case 0x6d:
        case 0x6e:
        case 0x6f: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} / ${b.code})` });
          break;
        }
        case 0x70:
        case 0x71:
        case 0x72:
        case 0x73: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} % ${b.code})` });
          break;
        }
        case 0x74:
        case 0x75:
        case 0x76:
        case 0x77: {
          const a = pop();
          stack.push({ code: `-${a.code}` });
          break;
        }
        case 0x78:
        case 0x79: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} << ${b.code})` });
          break;
        }
        case 0x7a:
        case 0x7b: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} >> ${b.code})` });
          break;
        }
        case 0x7c:
        case 0x7d: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} >>> ${b.code})` });
          break;
        }
        case 0x7e:
        case 0x7f: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} & ${b.code})` });
          break;
        }
        case 0x80:
        case 0x81: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} | ${b.code})` });
          break;
        }
        case 0x82:
        case 0x83: {
          const b = pop();
          const a = pop();
          stack.push({ code: `(${a.code} ^ ${b.code})` });
          break;
        }
        case 0x84: {
          const name = getLocalName(insn.operands[0]);
          const delta = insn.operands[1];
          if (delta === 1) bodyLines.push(`${pad()}${name}++;`);
          else if (delta === -1) bodyLines.push(`${pad()}${name}--;`);
          else bodyLines.push(`${pad()}${name} += ${delta};`);
          break;
        }
        case 0x91: {
          const a = pop();
          stack.push({ code: `(byte) ${a.code}` });
          break;
        }
        case 0x92: {
          const a = pop();
          stack.push({ code: `(char) ${a.code}` });
          break;
        }
        case 0x93: {
          const a = pop();
          stack.push({ code: `(short) ${a.code}` });
          break;
        }
        case 0x94:
        case 0x95:
        case 0x96:
        case 0x97:
        case 0x98: {
          const b = pop();
          const a = pop();
          stack.push({ code: `cmp(${a.code}, ${b.code})` });
          break;
        }

        // Branches
        case 0x99:
        case 0x9a:
        case 0x9b:
        case 0x9c:
        case 0x9d:
        case 0x9e:
        case 0xc6:
        case 0xc7: {
          const targetRel = relPc + insn.operands[0];
          const a = pop();
          if (targetRel < relPc) {
            bodyLines.push(`${pad()}if (${a.code} ${DIRECT_COND[actualOp]}) continue;`);
          } else {
            bodyLines.push(`${pad()}if (${a.code} ${INVERTED_COND[actualOp]}) {`);
            indent++;
            openBlocks.push({ endRelPc: targetRel });
          }
          break;
        }
        case 0x9f:
        case 0xa0:
        case 0xa1:
        case 0xa2:
        case 0xa3:
        case 0xa4:
        case 0xa5:
        case 0xa6: {
          const targetRel = relPc + insn.operands[0];
          const b = pop();
          const a = pop();
          if (targetRel < relPc) {
            bodyLines.push(`${pad()}if (${a.code} ${DIRECT_COND[actualOp]} ${b.code}) continue;`);
          } else {
            bodyLines.push(`${pad()}if (${a.code} ${INVERTED_COND[actualOp]} ${b.code}) {`);
            indent++;
            openBlocks.push({ endRelPc: targetRel });
          }
          break;
        }
        case 0xa7:
        case 0xc8: {
          const targetRel = relPc + insn.operands[0];
          if (targetRel < relPc) {
            // End of while loop body
            if (openBlocks.length > 0 && openBlocks[openBlocks.length - 1].isLoop) {
              openBlocks.pop();
              indent = Math.max(2, indent - 1);
              bodyLines.push(`${pad()}}`);
            }
          } else if (
            openBlocks.length > 0 &&
            openBlocks[openBlocks.length - 1].endRelPc === insn.nextPc - m.bcStart
          ) {
            openBlocks.pop();
            indent = Math.max(2, indent - 1);
            bodyLines.push(`${pad()}} else {`);
            indent++;
            openBlocks.push({ endRelPc: targetRel, isElse: true });
          }
          break;
        }

        // Returns & throw
        case 0xac:
        case 0xad:
        case 0xae:
        case 0xaf:
        case 0xb0: {
          const v = pop();
          bodyLines.push(`${pad()}return ${v.code};`);
          break;
        }
        case 0xb1:
          // Avoid printing trailing implicit void return at last instruction
          if (idx < insns.length - 1) {
            bodyLines.push(`${pad()}return;`);
          }
          break;
        case 0xbf: {
          const ex = pop();
          bodyLines.push(`${pad()}throw ${ex.code};`);
          break;
        }

        // Field accesses
        case 0xb2: {
          // getstatic
          const f = resolveMember(insn.operands[0]);
          stack.push({ code: f ? `${simplifyTypeName(f.className)}.${f.name}` : `field_${insn.operands[0]}` });
          break;
        }
        case 0xb3: {
          // putstatic
          const val = pop();
          const f = resolveMember(insn.operands[0]);
          bodyLines.push(
            `${pad()}${f ? `${simplifyTypeName(f.className)}.${f.name}` : `field_${insn.operands[0]}`} = ${val.code};`
          );
          break;
        }
        case 0xb4: {
          // getfield
          const obj = pop();
          const f = resolveMember(insn.operands[0]);
          stack.push({ code: f ? `${obj.code}.${f.name}` : `${obj.code}.field` });
          break;
        }
        case 0xb5: {
          // putfield
          const val = pop();
          const obj = pop();
          const f = resolveMember(insn.operands[0]);
          bodyLines.push(`${pad()}${obj.code}.${f ? f.name : 'field'} = ${val.code};`);
          break;
        }

        // Method invocations
        case 0xb6:
        case 0xb7:
        case 0xb8:
        case 0xb9: {
          const mem = resolveMember(insn.operands[0]);
          if (!mem) break;
          const sig = parseMethodDescriptor(mem.descriptor);
          const args: string[] = [];
          for (let p = 0; p < sig.params.length; p++) {
            args.unshift(pop().code);
          }

          if (actualOp === 0xb8) {
            // invokestatic
            const callExpr = `${simplifyTypeName(mem.className)}.${mem.name}(${args.join(', ')})`;
            if (sig.returnType === 'void') {
              bodyLines.push(`${pad()}${callExpr};`);
            } else {
              stack.push({ code: callExpr });
            }
          } else {
            const receiver = pop();
            if (actualOp === 0xb7 && mem.name === '<init>') {
              const targetClass = simplifyTypeName(mem.className);
              if (receiver.isNewPending) {
                const newExpr = `new ${receiver.isNewPending}(${args.join(', ')})`;
                // Replace duplicated pending marker if present on stack (new; dup; invokespecial <init>)
                if (stack.length > 0 && stack[stack.length - 1].isNewPending === receiver.isNewPending) {
                  stack[stack.length - 1] = { code: newExpr };
                } else {
                  bodyLines.push(`${pad()}${newExpr};`);
                }
              } else {
                const prefix = receiver.code === 'this' ? 'super' : `${receiver.code}.${targetClass}`;
                bodyLines.push(`${pad()}${prefix}(${args.join(', ')});`);
              }
            } else {
              const callExpr = `${receiver.code}.${mem.name}(${args.join(', ')})`;
              if (sig.returnType === 'void') {
                bodyLines.push(`${pad()}${callExpr};`);
              } else {
                stack.push({ code: callExpr });
              }
            }
          }
          break;
        }

        case 0xba: {
          // invokedynamic
          const indy = invokeDynamicMap.get(insn.operands[0]);
          const nt = indy ? nameAndType.get(indy.ntIdx) : undefined;
          const dynName = nt ? utf8Entries.get(nt.nameIdx) || 'dynamicCall' : 'dynamicCall';
          const dynDesc = nt ? utf8Entries.get(nt.descIdx) || '()Ljava/lang/Object;' : '()Ljava/lang/Object;';
          const sig = parseMethodDescriptor(dynDesc);
          const args: string[] = [];
          for (let p = 0; p < sig.params.length; p++) {
            args.unshift(pop().code);
          }
          const bsmTemplate = indy ? bootstrapConcatTemplates.get(indy.bsmIdx) : undefined;
          if (bsmTemplate && dynName === 'makeConcatWithConstants') {
            let argIdx = 0;
            const parts: string[] = [];
            let lit = '';
            for (const ch of bsmTemplate) {
              if (ch === '\u0001') {
                if (lit) {
                  parts.push(JSON.stringify(lit));
                  lit = '';
                }
                parts.push(args[argIdx++] || '""');
              } else {
                lit += ch;
              }
            }
            if (lit) parts.push(JSON.stringify(lit));
            stack.push({ code: parts.join(' + ') || '""' });
          } else {
            const callExpr = `/* invokedynamic */ ${dynName}(${args.join(', ')})`;
            if (sig.returnType === 'void') bodyLines.push(`${pad()}${callExpr};`);
            else stack.push({ code: callExpr });
          }
          break;
        }

        case 0xbb: {
          // new
          const cls = resolveClassSimple(insn.operands[0]);
          stack.push({ code: `new ${cls}()`, isNewPending: cls });
          break;
        }
        case 0xbc: {
          const count = pop();
          const elemType = NEWARRAY_TYPES[insn.operands[0]] || 'int';
          stack.push({
            code: `new ${elemType}[${count.code}]`,
            arrayInit: { elemType, elements: [] },
          });
          break;
        }
        case 0xbd: {
          const count = pop();
          const cls = resolveClassSimple(insn.operands[0]);
          stack.push({
            code: `new ${cls}[${count.code}]`,
            arrayInit: { elemType: cls, elements: [] },
          });
          break;
        }
        case 0xbe: {
          const arr = pop();
          stack.push({ code: `${arr.code}.length` });
          break;
        }
        case 0xc0: {
          const val = pop();
          const cls = resolveClassSimple(insn.operands[0]);
          stack.push({ code: `((${cls}) ${val.code})` });
          break;
        }
        case 0xc1: {
          const val = pop();
          const cls = resolveClassSimple(insn.operands[0]);
          stack.push({ code: `(${val.code} instanceof ${cls})` });
          break;
        }
        case 0xc2:
        case 0xc3:
          pop();
          break;
        case 0xc5: {
          const dims = insn.operands[1];
          const sizes: string[] = [];
          for (let d = 0; d < dims; d++) sizes.unshift(pop().code);
          const cls = resolveClassSimple(insn.operands[0]).replace(/\[\]/g, '');
          stack.push({ code: `new ${cls}${sizes.map((s) => `[${s}]`).join('')}` });
          break;
        }
        default:
          break;
      }
    }

    while (openBlocks.length > 0) {
      openBlocks.pop();
      indent = Math.max(2, indent - 1);
      bodyLines.push(`${pad()}}`);
    }

    decompiledMethods.push({ header, bodyLines, isAbstractOrNative: false });
  }

  // Collect all meaningful UTF-8 strings for malware signature rules & fallback visibility
  const stringLiterals: string[] = [];
  stringLitIdx.forEach((uIdx) => {
    const val = utf8Entries.get(uIdx);
    if (val && val.length > 0) stringLiterals.push(val);
  });

  const scanStrings: string[] = [...stringLiterals];
  const seenScan = new Set(scanStrings);
  utf8Entries.forEach((val) => {
    if (val.length >= 4 && !seenScan.has(val)) {
      seenScan.add(val);
      scanStrings.push(val);
    }
  });
  memberRefs.forEach((ref) => {
    const cls = resolveClassRaw(ref.classIdx);
    const nt = nameAndType.get(ref.ntIdx);
    const name = nt ? utf8Entries.get(nt.nameIdx) : '';
    const full = `${cls}.${name}`;
    if (!seenScan.has(full)) {
      seenScan.add(full);
      scanStrings.push(full);
    }
  });

  // Render clean Java source file
  const lines: string[] = [];
  lines.push(`// Decompiled ${mapJavaVersion(majorVersion)} class (${filePath})`);
  if (pkgName) {
    lines.push(`package ${pkgName};`);
    lines.push('');
  }

  const sortedImports = Array.from(imports)
    .filter((imp) => !pkgName || imp.slice(0, imp.lastIndexOf('.')) !== pkgName)
    .sort()
    .slice(0, 35);
  if (sortedImports.length > 0) {
    sortedImports.forEach((imp) => lines.push(`import ${imp};`));
    lines.push('');
  }

  const clsKeyword = classFlags & 0x0200 ? 'interface' : classFlags & 0x0400 ? 'abstract class' : 'class';
  const clsVis = classFlags & 0x0001 ? 'public ' : '';
  const extendsPart =
    superClassRaw && superClassRaw !== 'java.lang.Object'
      ? ` extends ${simplifyTypeName(superClassRaw)}`
      : '';
  const implPart = interfaces.length > 0 ? ` implements ${interfaces.join(', ')}` : '';
  lines.push(`${clsVis}${clsKeyword} ${thisSimpleName}${extendsPart}${implPart} {`);

  if (fieldsOut.length > 0) {
    lines.push('');
    fieldsOut.slice(0, 80).forEach((f) => lines.push(`  ${f}`));
  }

  for (const dm of decompiledMethods) {
    lines.push('');
    if (dm.isAbstractOrNative) {
      lines.push(`  ${dm.header};`);
    } else {
      lines.push(`  ${dm.header} {`);
      if (dm.bodyLines.length === 0) {
        lines.push('    // empty method');
      } else {
        dm.bodyLines.forEach((l) => lines.push(l));
      }
      lines.push('  }');
    }
  }

  lines.push('}');

  return {
    source: lines.join('\n'),
    summary: {
      className: thisClassRaw,
      superClass: superClassRaw,
      javaVersion: mapJavaVersion(majorVersion),
      methods: methodSummaries,
      fields: fieldsOut,
      stringsCount: scanStrings.length,
    },
    scanStrings,
  };
}
