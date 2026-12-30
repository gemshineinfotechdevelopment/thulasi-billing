/**
 * Flexible 1-word / token-based Excel & CSV header matcher for bulk uploads.
 * Allows uploaded spreadsheets with partial/reordered header labels
 * (e.g. "Name of the Product" <-> "Product Name", "Case Content" <-> "Case")
 * to match expected bulk upload columns as long as at least one key word matches.
 */

export interface MatchedColumns {
  headerRowIdx: number;
  slCol: number;
  nameCol: number;
  engNameCol: number;
  catCol: number;
  unitCol: number;
  qtyCol: number;
  caseCol: number;
  pcsCol: number;
  mrpCol: number;
  rateCol: number;
  estCol: number;
  whCol: number;
  discCol: number;
  typeCol: number;
}

const PLURAL_TO_SINGULAR: Record<string, string> = {
  products: 'product',
  items: 'item',
  names: 'name',
  particulars: 'particular',
  descriptions: 'description',
  goods: 'goods',
  crackers: 'cracker',
  articles: 'article',
  cases: 'case',
  contents: 'content',
  boxes: 'box',
  quantities: 'quantity',
  units: 'unit',
  categories: 'category',
  groups: 'group',
  rates: 'rate',
  prices: 'price',
  amounts: 'amount',
  discounts: 'discount',
  pieces: 'piece',
  numbers: 'number',
  codes: 'code',
};

const NON_PRODUCT_ENTITY_WORDS = new Set([
  'shop',
  'customer',
  'client',
  'supplier',
  'vendor',
  'party',
  'company',
  'agent',
]);

const NON_SL_NUMBER_CONTEXT = new Set([
  'case',
  'box',
  'qty',
  'quantity',
  'pcs',
  'piece',
  'gst',
  'gstin',
  'phone',
  'mobile',
  'aadhar',
  'invoice',
  'bill',
  'ref',
]);

export function tokenizeHeader(cell: unknown): {
  raw: string;
  compact: string;
  words: string[];
  wordSet: Set<string>;
} {
  const raw = String(cell ?? '').trim();
  const lower = raw.toLowerCase();
  const compact = lower.replace(/[^a-z0-9%]/g, '');

  const splitWords = lower
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/[^a-z0-9%]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((w) => PLURAL_TO_SINGULAR[w] || w);

  return {
    raw,
    compact,
    words: splitWords,
    wordSet: new Set(splitWords),
  };
}

/**
 * Extracts the first numeric value from a spreadsheet cell (avoids concatenating digits like "1 x 10" -> 110).
 */
export function parseFirstNumber(val: unknown, fallback: number): number {
  if (val === undefined || val === null) return fallback;
  const str = String(val).trim();
  if (!str) return fallback;
  const cleaned = str.replace(/,/g, '');
  const match = cleaned.match(/-?\d+(?:\.\d+)?/);
  if (!match) return fallback;
  const num = parseFloat(match[0]);
  return Number.isNaN(num) ? fallback : num;
}

type ColumnRole =
  | 'sl'
  | 'type'
  | 'est'
  | 'wh'
  | 'disc'
  | 'mrp'
  | 'rate'
  | 'cat'
  | 'pcs'
  | 'qty'
  | 'case'
  | 'unit'
  | 'engName'
  | 'name'
  | 'tamilName';

function classifyHeaderCell(cell: unknown): { role: ColumnRole; score: number } | null {
  const { compact, words, wordSet } = tokenizeHeader(cell);
  if (!compact || words.length === 0) return null;

  const hasAny = (list: string[]) => list.some((w) => wordSet.has(w));
  const countMatches = (list: string[]) => list.filter((w) => wordSet.has(w)).length;

  // 1. Serial / Code / ID
  if (
    compact === 'sno' ||
    compact === 'slno' ||
    compact === 'srno' ||
    compact === '#' ||
    hasAny(['sl', 'sno', 'slno', 'srno', 'serial', 'code', 'id', '#']) ||
    ((wordSet.has('no') || wordSet.has('number')) &&
      !hasAny(Array.from(NON_SL_NUMBER_CONTEXT)) &&
      !hasAny(['name', 'particular', 'description']))
  ) {
    return { role: 'sl', score: 3 };
  }

  // 2. Product Type (Retail / Wholesale / Both) - check before product name
  if (
    wordSet.has('mode') ||
    (wordSet.has('type') && !hasAny(['unit', 'packing', 'pkg', 'tax', 'gst']))
  ) {
    return { role: 'type', score: 3 };
  }

  // 3. Estimate Rate
  if (hasAny(['estimate', 'est'])) {
    return { role: 'est', score: 3 };
  }

  // 4. Wholesale Rate
  if (hasAny(['wholesale', 'wh', 'ws', 'dealer'])) {
    return { role: 'wh', score: 3 };
  }

  // 5. Discount %
  if (hasAny(['discount', 'disc', '%']) || compact.includes('%')) {
    return { role: 'disc', score: 3 };
  }

  // 6. MRP / Gross
  if (
    hasAny(['mrp', 'gross']) ||
    compact.includes('mrp') ||
    (wordSet.has('box') && hasAny(['rate', 'price', 'amount']))
  ) {
    return { role: 'mrp', score: 3 };
  }

  // 7. Generic Rate / Price / Amount / Value (checked before name/unit/case so "Product Rate", "Case Rate", "Unit Price" map to rate)
  if (hasAny(['rate', 'price', 'amount', 'amt', 'selling', 'net', 'value', 'final'])) {
    // Retail Rate acts as estimate/rate fallback
    return { role: 'rate', score: 2 };
  }

  // 8. Category / Group (checked before name so "Category Name" / "Product Category" maps to cat)
  if (hasAny(['category', 'cat', 'group', 'section', 'brand'])) {
    return { role: 'cat', score: 3 };
  }

  // 9. Pcs / Piece
  if (hasAny(['pcs', 'piece', 'pc'])) {
    return { role: 'pcs', score: 3 };
  }

  // 10. Explicit Qty / Quantity / Stock
  if (hasAny(['qty', 'quantity', 'stock', 'count', 'available', 'avail'])) {
    return { role: 'qty', score: 3 };
  }

  // 11. Case / Case Content / Box (matches 1 word e.g. "Case" <-> "Case Content")
  if (hasAny(['case', 'content', 'box'])) {
    return { role: 'case', score: wordSet.has('case') ? 3 : 2 };
  }

  // 12. Unit / Packing
  if (hasAny(['unit', 'packing', 'pkg', 'uom', 'per'])) {
    return { role: 'unit', score: 3 };
  }

  // 13. Product / Item Name (matches 1 word e.g. "Name of the Product" <-> "Product Name" <-> "Product" <-> "Name")
  const nameWords = ['product', 'name', 'item', 'particular', 'description', 'desc', 'goods', 'cracker', 'article', 'english', 'eng'];
  const nameMatches = countMatches(nameWords);
  if (nameMatches > 0) {
    if (wordSet.has('tamil')) {
      return { role: 'tamilName', score: 1 };
    }
    if (hasAny(Array.from(NON_PRODUCT_ENTITY_WORDS)) && !hasAny(['product', 'item', 'particular', 'cracker', 'goods'])) {
      return null;
    }
    if (hasAny(['eng', 'english'])) {
      return { role: 'engName', score: 3 + nameMatches };
    }
    return { role: 'name', score: nameMatches };
  }

  return null;
}

/**
 * Scans up to `maxScanRows` rows in `rawRows` to locate the best header row
 * using 1-word header matching, and returns mapped column indices.
 */
export function matchSpreadsheetHeaders(
  rawRows: unknown[][],
  options: { maxScanRows?: number; requireRate?: boolean } = {}
): MatchedColumns {
  const maxScan = Math.min(rawRows.length, options.maxScanRows ?? 30);

  const emptyResult: MatchedColumns = {
    headerRowIdx: -1,
    slCol: -1,
    nameCol: -1,
    engNameCol: -1,
    catCol: -1,
    unitCol: -1,
    qtyCol: -1,
    caseCol: -1,
    pcsCol: -1,
    mrpCol: -1,
    rateCol: -1,
    estCol: -1,
    whCol: -1,
    discCol: -1,
    typeCol: -1,
  };

  let bestMultiColMatch: { result: MatchedColumns; colCount: number } | null = null;
  let bestSingleColMatch: MatchedColumns | null = null;

  for (let r = 0; r < maxScan; r++) {
    const row = rawRows[r];
    if (!Array.isArray(row)) continue;

    const nonEmptyCount = row.filter((c) => String(c ?? '').trim() !== '').length;
    if (nonEmptyCount === 0) continue;

    const candidate: MatchedColumns = { ...emptyResult, headerRowIdx: r };
    let bestNameScore = -1;
    let bestTamilNameCol = -1;
    let matchedCols = 0;

    row.forEach((cell, idx) => {
      const match = classifyHeaderCell(cell);
      if (!match) return;
      matchedCols++;

      switch (match.role) {
        case 'sl':
          if (candidate.slCol === -1) candidate.slCol = idx;
          break;
        case 'type':
          if (candidate.typeCol === -1) candidate.typeCol = idx;
          break;
        case 'est':
          if (candidate.estCol === -1) candidate.estCol = idx;
          break;
        case 'wh':
          if (candidate.whCol === -1) candidate.whCol = idx;
          break;
        case 'disc':
          if (candidate.discCol === -1) candidate.discCol = idx;
          break;
        case 'mrp':
          if (candidate.mrpCol === -1) candidate.mrpCol = idx;
          break;
        case 'rate':
          if (candidate.rateCol === -1) candidate.rateCol = idx;
          break;
        case 'cat':
          if (candidate.catCol === -1) candidate.catCol = idx;
          break;
        case 'pcs':
          if (candidate.pcsCol === -1) candidate.pcsCol = idx;
          break;
        case 'qty':
          if (candidate.qtyCol === -1) candidate.qtyCol = idx;
          break;
        case 'case':
          if (candidate.caseCol === -1) candidate.caseCol = idx;
          break;
        case 'unit':
          if (candidate.unitCol === -1) candidate.unitCol = idx;
          break;
        case 'engName':
          if (candidate.engNameCol === -1) candidate.engNameCol = idx;
          if (match.score > bestNameScore) {
            bestNameScore = match.score;
            candidate.nameCol = idx;
          }
          break;
        case 'name':
          if (match.score > bestNameScore) {
            bestNameScore = match.score;
            candidate.nameCol = idx;
          }
          break;
        case 'tamilName':
          if (bestTamilNameCol === -1) bestTamilNameCol = idx;
          break;
      }
    });

    if (candidate.nameCol === -1 && bestTamilNameCol !== -1) {
      candidate.nameCol = bestTamilNameCol;
    }

    // If no explicit Qty column exists, map "Case" / "Case Content" to qtyCol as well
    if (candidate.qtyCol === -1 && candidate.caseCol !== -1) {
      candidate.qtyCol = candidate.caseCol;
    }

    const hasName = candidate.nameCol !== -1;
    const hasRate =
      candidate.rateCol !== -1 ||
      candidate.estCol !== -1 ||
      candidate.whCol !== -1 ||
      candidate.mrpCol !== -1;

    if (options.requireRate && !(hasName && hasRate)) {
      continue;
    }

    // Prefer rows with a Name column and >= 2 matched/non-empty columns so title banners are skipped
    if (hasName && nonEmptyCount >= 2 && matchedCols >= 2) {
      if (!bestMultiColMatch || matchedCols > bestMultiColMatch.colCount) {
        bestMultiColMatch = { result: candidate, colCount: matchedCols };
      }
      // First strong multi-column header match with >= 2 columns is almost always the table header
      if (matchedCols >= 2) {
        return candidate;
      }
    } else if (hasName && !bestSingleColMatch) {
      bestSingleColMatch = candidate;
    }
  }

  if (bestMultiColMatch) return bestMultiColMatch.result;
  if (bestSingleColMatch) return bestSingleColMatch;
  return emptyResult;
}
