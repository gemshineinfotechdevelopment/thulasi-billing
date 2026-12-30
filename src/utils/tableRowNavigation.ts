import type { KeyboardEvent, MutableRefObject } from 'react';

/**
 * Distinct active/cursor row highlight styling for billing product tables.
 */
export const BILLING_ACTIVE_ROW_SX = {
  bgcolor: '#FEF3C7',
  '& td:first-of-type': {
    boxShadow: 'inset 4px 0 0 #D97706',
  },
  '&:hover': { bgcolor: '#FDE68A' },
  '& td': { borderBottom: '1px solid #F59E0B', py: 0.35 },
};

export const BILLING_INACTIVE_ROW_SX = {
  bgcolor: 'transparent',
  '&:hover': { bgcolor: '#E0F2FE' },
  '& td': { borderBottom: '1px solid #E2E8F0', py: 0.35 },
};

/**
 * Handles ArrowUp / ArrowDown keyboard navigation across rows in billing product tables,
 * moving focus to the same column in the previous/next product row without altering numbers.
 */
export function handleBillingTableArrowNavigation<T extends { id: string }>(
  e: KeyboardEvent<HTMLInputElement>,
  rowIdx: number,
  colKey: string,
  rows: T[],
  inputRefs: MutableRefObject<Record<string, HTMLInputElement | null>>,
  setSelectedRowId: (id: string) => void
): void {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  e.preventDefault();
  const targetIdx = e.key === 'ArrowDown' ? rowIdx + 1 : rowIdx - 1;
  if (targetIdx < 0 || targetIdx >= rows.length) return;
  const targetRow = rows[targetIdx];
  if (!targetRow) return;

  setSelectedRowId(targetRow.id);
  const nextInput = inputRefs.current[`${targetRow.id}:${colKey}`];
  if (nextInput) {
    nextInput.focus();
    if (nextInput.type !== 'number' && typeof nextInput.select === 'function') {
      nextInput.select();
    }
    nextInput.scrollIntoView({ block: 'nearest' });
  }
}
