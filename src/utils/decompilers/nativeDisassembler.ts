export interface DisassemblySection {
  name: string;
  virtualAddress: number;
  virtualSize: number;
  rawSize: number;
  rawOffset: number;
}

export interface IatAddressEntry {
  va: number;
  name: string;
}

const REG64 = ['rax', 'rcx', 'rdx', 'rbx', 'rsp', 'rbp', 'rsi', 'rdi', 'r8', 'r9', 'r10', 'r11', 'r12', 'r13', 'r14', 'r15'];
const REG32 = ['eax', 'ecx', 'edx', 'ebx', 'esp', 'ebp', 'esi', 'edi', 'r8d', 'r9d', 'r10d', 'r11d', 'r12d', 'r13d', 'r14d', 'r15d'];

function rvaToOff(rva: number, sections: DisassemblySection[]): number {
  for (const s of sections) {
    const span = Math.max(s.virtualSize, s.rawSize);
    if (rva >= s.virtualAddress && rva < s.virtualAddress + span) {
      const off = s.rawOffset + (rva - s.virtualAddress);
      return off >= 0 ? off : -1;
    }
  }
  return -1;
}

function tryReadStringAtRva(bytes: Uint8Array, rva: number, sections: DisassemblySection[]): string {
  const off = rvaToOff(rva, sections);
  if (off < 0 || off + 3 >= bytes.length) return '';

  // Check UTF-16LE first if second byte is 0
  if (bytes[off] >= 32 && bytes[off] <= 126 && bytes[off + 1] === 0) {
    let u = '';
    for (let i = off; i + 1 < bytes.length && u.length < 70; i += 2) {
      if (bytes[i] === 0 && bytes[i + 1] === 0) break;
      if (bytes[i + 1] === 0 && bytes[i] >= 32 && bytes[i] <= 126) u += String.fromCharCode(bytes[i]);
      else { u = ''; break; }
    }
    if (u.length >= 4) return `L${JSON.stringify(u)}`;
  }

  let a = '';
  for (let i = off; i < bytes.length && a.length < 80; i++) {
    if (bytes[i] === 0) break;
    if (bytes[i] >= 32 && bytes[i] <= 126) a += String.fromCharCode(bytes[i]);
    else return '';
  }
  return a.length >= 4 ? JSON.stringify(a) : '';
}

function decodeModRm(
  bytes: Uint8Array,
  view: DataView,
  pos: number,
  is64: boolean,
  rexB: number,
  rexX: number,
  instrEndRva: number,
  regNames: string[]
): { operand: string; nextPos: number; memVa?: number; ripTargetRva?: number } {
  if (pos >= bytes.length) return { operand: '[?]', nextPos: pos };
  const modrm = bytes[pos++];
  const mod = (modrm >>> 6) & 3;
  const rm = (modrm & 7) | (rexB << 3);

  if (mod === 3) {
    return { operand: regNames[rm] || 'reg', nextPos: pos };
  }

  let baseStr = '';
  let memVa: number | undefined;
  let ripTargetRva: number | undefined;
  const rmBase3 = modrm & 7;

  if (rmBase3 === 4 && pos < bytes.length) {
    // SIB byte
    const sib = bytes[pos++];
    const scale = 1 << ((sib >>> 6) & 3);
    const index = ((sib >>> 3) & 7) | (rexX << 3);
    const base = (sib & 7) | (rexB << 3);
    const parts: string[] = [];
    if ((base & 7) !== 5 || mod !== 0) parts.push(regNames[base] || 'rsp');
    if (index !== 4) parts.push(scale > 1 ? `${regNames[index]}*${scale}` : regNames[index]);
    baseStr = parts.join('+') || '0';
  } else if (mod === 0 && rmBase3 === 5) {
    if (pos + 4 <= bytes.length) {
      const disp = view.getInt32(pos, true);
      pos += 4;
      if (is64) {
        ripTargetRva = instrEndRva + disp;
        return { operand: `[rip+0x${(disp >>> 0).toString(16)}]`, nextPos: pos, ripTargetRva };
      }
      memVa = disp >>> 0;
      return { operand: `[0x${memVa.toString(16)}]`, nextPos: pos, memVa };
    }
  } else {
    baseStr = regNames[rm] || 'reg';
  }

  if (mod === 1 && pos < bytes.length) {
    const d8 = view.getInt8(pos++);
    const sign = d8 < 0 ? '-' : '+';
    baseStr += `${sign}0x${Math.abs(d8).toString(16)}`;
  } else if (mod === 2 && pos + 4 <= bytes.length) {
    const d32 = view.getInt32(pos, true);
    pos += 4;
    const sign = d32 < 0 ? '-' : '+';
    baseStr += `${sign}0x${Math.abs(d32).toString(16)}`;
  }

  return { operand: `[${baseStr}]`, nextPos: pos, memVa, ripTargetRva };
}

export function disassemblePEEntry(params: {
  bytes: Uint8Array;
  is64: boolean;
  imageBase: bigint;
  entryRva: number;
  sections: DisassemblySection[];
  iatMap: Map<number, string>;
  maxInstructions?: number;
}): string {
  const { bytes, is64, imageBase, entryRva, sections, iatMap, maxInstructions = 130 } = params;
  const startOff = rvaToOff(entryRva, sections);
  if (startOff < 0 || startOff >= bytes.length) {
    return '// Entry point RVA could not be mapped to a file section.';
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const lines: string[] = [
    `; Disassembled ${is64 ? 'x86-64 (AMD64)' : 'x86 (32-bit)'} Machine Code @ EntryPoint RVA 0x${entryRva.toString(16)}`,
  ];

  let pos = startOff;
  for (let count = 0; count < maxInstructions && pos < bytes.length; count++) {
    const insnStart = pos;
    const insnRva = entryRva + (insnStart - startOff);
    const vaHex = (imageBase + BigInt(insnRva)).toString(16).padStart(is64 ? 12 : 8, '0');

    let rexW = 0;
    let rexR = 0;
    let rexX = 0;
    let rexB = 0;
    let opsize66 = false;

    while (pos < bytes.length) {
      const b = bytes[pos];
      if (b === 0x66) { opsize66 = true; pos++; continue; }
      if (b === 0xf2 || b === 0xf3 || b === 0x2e || b === 0x3e) { pos++; continue; }
      if (is64 && b >= 0x40 && b <= 0x4f) {
        rexW = (b >>> 3) & 1;
        rexR = (b >>> 2) & 1;
        rexX = (b >>> 1) & 1;
        rexB = b & 1;
        pos++;
        continue;
      }
      break;
    }

    if (pos >= bytes.length) break;
    const op = bytes[pos++];
    const regs = is64 && rexW ? REG64 : REG32;
    const ptrRegs = is64 ? REG64 : REG32;

    let asm = `db 0x${op.toString(16).padStart(2, '0')}`;
    let comment = '';

    if (op === 0x90) asm = 'nop';
    else if (op === 0xcc) asm = 'int3';
    else if (op === 0xc3) asm = 'ret';
    else if (op === 0xc2 && pos + 2 <= bytes.length) {
      asm = `ret 0x${view.getUint16(pos, true).toString(16)}`;
      pos += 2;
    } else if (op >= 0x50 && op <= 0x57) {
      asm = `push ${ptrRegs[(op - 0x50) | (rexB << 3)]}`;
    } else if (op >= 0x58 && op <= 0x5f) {
      asm = `pop ${ptrRegs[(op - 0x58) | (rexB << 3)]}`;
    } else if (op === 0x68 && pos + 4 <= bytes.length) {
      const imm = view.getUint32(pos, true);
      pos += 4;
      asm = `push 0x${imm.toString(16)}`;
      if (!is64) {
        const str = tryReadStringAtRva(bytes, imm - Number(imageBase), sections);
        if (str) comment = str;
      }
    } else if (op === 0x6a && pos < bytes.length) {
      asm = `push 0x${(bytes[pos++] & 0xff).toString(16)}`;
    } else if (op >= 0xb8 && op <= 0xbf) {
      const reg = ptrRegs[(op - 0xb8) | (rexB << 3)];
      if (is64 && rexW && pos + 8 <= bytes.length) {
        const imm64 = view.getBigUint64(pos, true);
        pos += 8;
        asm = `mov ${reg}, 0x${imm64.toString(16)}`;
      } else if (pos + 4 <= bytes.length) {
        const imm32 = view.getUint32(pos, true);
        pos += 4;
        asm = `mov ${REG32[(op - 0xb8) | (rexB << 3)]}, 0x${imm32.toString(16)}`;
      }
    } else if (op === 0xe8 && pos + 4 <= bytes.length) {
      const rel = view.getInt32(pos, true);
      pos += 4;
      const targetRva = insnRva + (pos - insnStart) + rel;
      asm = `call 0x${(imageBase + BigInt(targetRva)).toString(16)}`;
    } else if (op === 0xe9 && pos + 4 <= bytes.length) {
      const rel = view.getInt32(pos, true);
      pos += 4;
      const targetRva = insnRva + (pos - insnStart) + rel;
      asm = `jmp 0x${(imageBase + BigInt(targetRva)).toString(16)}`;
    } else if (op === 0xeb && pos < bytes.length) {
      const rel = view.getInt8(pos++);
      const targetRva = insnRva + (pos - insnStart) + rel;
      asm = `jmp short 0x${(imageBase + BigInt(targetRva)).toString(16)}`;
    } else if (op >= 0x70 && op <= 0x7f && pos < bytes.length) {
      const jcc = ['jo', 'jno', 'jb', 'jae', 'je', 'jne', 'jbe', 'ja', 'js', 'jns', 'jp', 'jnp', 'jl', 'jge', 'jle', 'jg'][op - 0x70];
      const rel = view.getInt8(pos++);
      const targetRva = insnRva + (pos - insnStart) + rel;
      asm = `${jcc} short 0x${(imageBase + BigInt(targetRva)).toString(16)}`;
    } else if ((op === 0x89 || op === 0x8b || op === 0x8d || op === 0x33 || op === 0x31 || op === 0x85 || op === 0x39 || op === 0x3b || op === 0x01 || op === 0x03 || op === 0x29 || op === 0x2b) && pos < bytes.length) {
      const mnemMap: Record<number, string> = {
        0x89: 'mov', 0x8b: 'mov', 0x8d: 'lea', 0x33: 'xor', 0x31: 'xor',
        0x85: 'test', 0x39: 'cmp', 0x3b: 'cmp', 0x01: 'add', 0x03: 'add', 0x29: 'sub', 0x2b: 'sub',
      };
      const modrmByte = bytes[pos];
      const regIdx = ((modrmByte >>> 3) & 7) | (rexR << 3);
      const regOp = (opsize66 && !rexW ? REG32 : regs)[regIdx] || 'rax';
      const estEndRva = insnRva + (pos - insnStart) + 5;
      const decoded = decodeModRm(bytes, view, pos, is64, rexB, rexX, estEndRva, regs);
      pos = decoded.nextPos;
      const actualEndRva = insnRva + (pos - insnStart);
      if (decoded.ripTargetRva !== undefined) {
        const fixedRva = decoded.ripTargetRva - estEndRva + actualEndRva;
        const s = tryReadStringAtRva(bytes, fixedRva, sections);
        if (s) comment = s;
        else {
          const iatHit = iatMap.get(fixedRva);
          if (iatHit) comment = `[IAT] ${iatHit}`;
        }
      } else if (decoded.memVa !== undefined) {
        const iatHit = iatMap.get(decoded.memVa - Number(imageBase));
        if (iatHit) comment = `[IAT] ${iatHit}`;
      }
      const isLoad = op === 0x8b || op === 0x8d || op === 0x33 || op === 0x3b || op === 0x03 || op === 0x2b;
      asm = isLoad ? `${mnemMap[op]} ${regOp}, ${decoded.operand}` : `${mnemMap[op]} ${decoded.operand}, ${regOp}`;
    } else if ((op === 0x83 || op === 0x81) && pos < bytes.length) {
      const sub = (bytes[pos] >>> 3) & 7;
      const mn = ['add', 'or', 'adc', 'sbb', 'and', 'sub', 'xor', 'cmp'][sub];
      const decoded = decodeModRm(bytes, view, pos, is64, rexB, rexX, insnRva + 4, regs);
      pos = decoded.nextPos;
      if (op === 0x83 && pos < bytes.length) {
        const imm = view.getInt8(pos++);
        asm = `${mn} ${decoded.operand}, ${imm < 0 ? `-0x${(-imm).toString(16)}` : `0x${imm.toString(16)}`}`;
      } else if (op === 0x81 && pos + 4 <= bytes.length) {
        const imm = view.getUint32(pos, true);
        pos += 4;
        asm = `${mn} ${decoded.operand}, 0x${imm.toString(16)}`;
      }
    } else if (op === 0xff && pos < bytes.length) {
      const sub = (bytes[pos] >>> 3) & 7;
      const mn = ['inc', 'dec', 'call', 'call far', 'jmp', 'jmp far', 'push', 'db'][sub];
      const estEndRva = insnRva + (pos - insnStart) + 5;
      const decoded = decodeModRm(bytes, view, pos, is64, rexB, rexX, estEndRva, ptrRegs);
      pos = decoded.nextPos;
      const actualEndRva = insnRva + (pos - insnStart);
      let targetStr = decoded.operand;
      if (decoded.ripTargetRva !== undefined) {
        const fixedRva = decoded.ripTargetRva - estEndRva + actualEndRva;
        const api = iatMap.get(fixedRva);
        if (api) {
          targetStr = `[${api}]`;
          comment = `Import API call`;
        }
      } else if (decoded.memVa !== undefined) {
        const api = iatMap.get(decoded.memVa - Number(imageBase));
        if (api) {
          targetStr = `[${api}]`;
          comment = `Import API call`;
        }
      }
      asm = `${mn} ${targetStr}`;
    } else if (op === 0x0f && pos < bytes.length) {
      const op2 = bytes[pos++];
      if (op2 >= 0x80 && op2 <= 0x8f && pos + 4 <= bytes.length) {
        const jcc = ['jo', 'jno', 'jb', 'jae', 'je', 'jne', 'jbe', 'ja', 'js', 'jns', 'jp', 'jnp', 'jl', 'jge', 'jle', 'jg'][op2 - 0x80];
        const rel = view.getInt32(pos, true);
        pos += 4;
        const targetRva = insnRva + (pos - insnStart) + rel;
        asm = `${jcc} 0x${(imageBase + BigInt(targetRva)).toString(16)}`;
      } else if (op2 === 0x05) {
        asm = 'syscall';
      } else {
        asm = `op_0f_${op2.toString(16)}`;
      }
    }

    const byteSlice = Array.from(bytes.subarray(insnStart, pos))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join(' ')
      .padEnd(24, ' ');
    lines.push(`0x${vaHex}:  ${byteSlice}  ${asm}${comment ? `   ; ${comment}` : ''}`);
    if (op === 0xc3 || op === 0xc2) {
      lines.push('');
      break;
    }
  }

  return lines.join('\n');
}

export function parseWindowsLnkShortcut(bytes: Uint8Array): string {
  if (bytes.length < 76 || bytes[0] !== 0x4c || bytes[1] !== 0x00) {
    return '// Invalid Windows Shell Link (.lnk)';
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const linkFlags = view.getUint32(0x14, true);
  const fileSize = view.getUint32(0x34, true);
  const showCmd = view.getUint32(0x3c, true);
  const isUnicode = (linkFlags & 0x80) !== 0;

  const showLabels: Record<number, string> = {
    0: 'SW_HIDE (0 - Silent/Hidden Window)',
    1: 'SW_SHOWNORMAL (1)',
    3: 'SW_SHOWMAXIMIZED (3)',
    7: 'SW_SHOWMINNOACTIVE (7 - Minimized/Stealth)',
  };

  const out: string[] = [
    '// Parsed Windows Shortcut (.LNK) Binary Structure',
    `ShowWindow: ${showLabels[showCmd] || `0x${showCmd.toString(16)}`}`,
    `TargetFileSize: ${fileSize} bytes`,
    '',
  ];

  let pos = 76;
  // HasLinkTargetIDList (0x01)
  if ((linkFlags & 0x01) !== 0 && pos + 2 <= bytes.length) {
    const idListSize = view.getUint16(pos, true);
    pos += 2 + idListSize;
  }

  // HasLinkInfo (0x02)
  if ((linkFlags & 0x02) !== 0 && pos + 28 <= bytes.length) {
    const infoSize = view.getUint32(pos, true);
    const localBasePathOff = view.getUint32(pos + 16, true);
    if (localBasePathOff > 0 && pos + localBasePathOff < bytes.length) {
      let end = pos + localBasePathOff;
      while (end < bytes.length && bytes[end] !== 0 && end - (pos + localBasePathOff) < 400) end++;
      const localPath = new TextDecoder('utf-8', { fatal: false }).decode(
        bytes.subarray(pos + localBasePathOff, end)
      );
      if (localPath) out.push(`LocalBasePath: ${localPath}`);
    }
    pos += infoSize;
  }

  const readCountedStr = (label: string) => {
    if (pos + 2 > bytes.length) return;
    const chCount = view.getUint16(pos, true);
    pos += 2;
    const byteLen = isUnicode ? chCount * 2 : chCount;
    const slice = bytes.subarray(pos, Math.min(bytes.length, pos + byteLen));
    pos += byteLen;
    const text = new TextDecoder(isUnicode ? 'utf-16le' : 'utf-8', { fatal: false }).decode(slice);
    if (text) out.push(`${label}: ${text}`);
  };

  if (linkFlags & 0x04) readCountedStr('Name');
  if (linkFlags & 0x08) readCountedStr('RelativePath');
  if (linkFlags & 0x10) readCountedStr('WorkingDir');
  if (linkFlags & 0x20) readCountedStr('CommandLineArguments');
  if (linkFlags & 0x40) readCountedStr('IconLocation');

  return out.join('\n');
}
