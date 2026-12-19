export const formatInr = (value: number | string | undefined | null): string => {
  const num = Number(value) || 0;
  return `₹${num.toLocaleString('en-IN', {
    minimumFractionDigits: num % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  })}`;
};

export const formatInrPlain = (value: number | string | undefined | null): string => {
  const num = Number(value) || 0;
  return num.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
};

export const formatDisplayDate = (isoOrDate?: string | null): string => {
  if (!isoOrDate) return '-';
  const raw = String(isoOrDate).trim();
  const ymd = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (ymd) {
    return `${ymd[3].padStart(2, '0')}-${ymd[2].padStart(2, '0')}-${ymd[1]}`;
  }
  const dmy = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{4})/);
  if (dmy) {
    return `${dmy[1].padStart(2, '0')}-${dmy[2].padStart(2, '0')}-${dmy[3]}`;
  }
  return raw;
};

export const getTodayIsoDate = (): string => new Date().toISOString().split('T')[0];

export interface BalanceMeta {
  status: 'DEBIT' | 'SETTLED' | 'CREDIT';
  label: string;
  formattedAmount: string;
  textColor: string;
  bgColor: string;
  borderColor: string;
}

export const getBalanceMeta = (signedBalance: number | undefined | null): BalanceMeta => {
  const val = Number(signedBalance) || 0;
  if (val > 0.005) {
    return {
      status: 'DEBIT',
      label: `${formatInr(val)} Dr`,
      formattedAmount: formatInr(val),
      textColor: '#B91C1C',
      bgColor: '#FEF2F2',
      borderColor: '#FECACA',
    };
  }
  if (val < -0.005) {
    const absVal = Math.abs(val);
    return {
      status: 'CREDIT',
      label: `${formatInr(absVal)} Cr`,
      formattedAmount: formatInr(absVal),
      textColor: '#1D4ED8',
      bgColor: '#EFF6FF',
      borderColor: '#BFDBFE',
    };
  }
  return {
    status: 'SETTLED',
    label: '₹0 (Settled)',
    formattedAmount: '₹0',
    textColor: '#15803D',
    bgColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  };
};
