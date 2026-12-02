// ============================================================================
// DOMÍNIO PURO: PARSERS ISOLADOS DE EXTRATO BANCÁRIO (.OFX E .CSV)
// ============================================================================

import type { TransactionType } from '@/types/finance';
import { toCents } from './money';
import { createDedupHash } from './rules';
import { getTodayISO } from './billing';

export interface ParsedStatementItem {
  date: string; // YYYY-MM-DD
  description: string;
  amount_cents: number;
  type: TransactionType;
  dedup_hash: string;
  source: 'IMPORT_OFX' | 'IMPORT_CSV';
}

function normalizeCSVDate(raw: string): string {
  const clean = raw.trim().replace(/["']/g, '');
  // Formato YYYY-MM-DD
  if (/^\d{4}-\d{2}-\d{2}$/.test(clean)) {
    return clean;
  }
  // Formato DD/MM/YYYY ou DD-MM-YYYY
  const brMatch = clean.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{2,4})$/);
  if (brMatch) {
    const day = brMatch[1].padStart(2, '0');
    const month = brMatch[2].padStart(2, '0');
    const year = brMatch[3].length === 2 ? `20${brMatch[3]}` : brMatch[3];
    return `${year}-${month}-${day}`;
  }
  return getTodayISO();
}

export function parseOFXContent(content: string): ParsedStatementItem[] {
  const results: ParsedStatementItem[] = [];
  const blocks = content.split(/<STMTTRN>/i).slice(1);

  for (const block of blocks) {
    const getTag = (tag: string): string => {
      const regex = new RegExp(`<${tag}>([^<\\r\\n]+)`, 'i');
      const m = block.match(regex);
      return m ? m[1].trim() : '';
    };

    const fitId = getTag('FITID');
    const rawAmtStr = getTag('TRNAMT');
    if (!rawAmtStr) continue;

    const isNegative = rawAmtStr.trim().startsWith('-');
    const absCents = Math.abs(toCents(rawAmtStr));
    if (absCents <= 0) continue;

    const rawDate = getTag('DTPOSTED').replace(/\D/g, '').slice(0, 8);
    const date =
      rawDate.length === 8
        ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
        : getTodayISO();

    const description =
      getTag('MEMO') || getTag('NAME') || 'Movimentação Bancária (OFX)';
    const type: TransactionType = isNegative ? 'DESPESA' : 'RECEITA';
    const dedup_hash = createDedupHash(date, absCents, description, fitId);

    results.push({
      date,
      description,
      amount_cents: absCents,
      type,
      dedup_hash,
      source: 'IMPORT_OFX',
    });
  }

  return results;
}

export function parseCSVContent(content: string): ParsedStatementItem[] {
  const results: ParsedStatementItem[] = [];
  const lines = content
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    const separator = line.includes(';') ? ';' : ',';
    const cols = line.split(separator).map((c) => c.trim().replace(/^"|"$/g, ''));

    if (cols.length < 3) continue;

    const [rawDate, rawDesc, rawVal] = cols;
    // Ignora cabeçalho (ex: data,descricao,valor)
    if (idx === 0 && !/\d/.test(rawVal)) continue;

    const isNegative = rawVal.trim().startsWith('-');
    const absCents = Math.abs(toCents(rawVal));
    if (absCents <= 0) continue;

    const date = normalizeCSVDate(rawDate);
    const description = rawDesc || 'Movimentação Extrato (CSV)';
    const type: TransactionType = isNegative ? 'DESPESA' : 'RECEITA';
    const dedup_hash = createDedupHash(date, absCents, description);

    results.push({
      date,
      description,
      amount_cents: absCents,
      type,
      dedup_hash,
      source: 'IMPORT_CSV',
    });
  }

  return results;
}

export function parseStatementFile(
  fileName: string,
  content: string
): ParsedStatementItem[] {
  if (fileName.toLowerCase().endsWith('.ofx')) {
    return parseOFXContent(content);
  }
  return parseCSVContent(content);
}
