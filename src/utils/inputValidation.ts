export const sanitizeMobileInput = (value: string): string =>
  String(value || '').replace(/\D/g, '').slice(0, 10);

export const sanitizeAadharInput = (value: string): string =>
  String(value || '').replace(/\D/g, '').slice(0, 12);

export const validateMobileNumber = (value?: string | null): string | null => {
  const raw = String(value || '').trim();
  if (!raw || raw === 'N/A' || raw === '-') return null;
  if (!/^\d{10}$/.test(raw)) {
    return 'Mobile Number must be exactly 10 digits (numbers only).';
  }
  return null;
};

export const validateAadharNumber = (value?: string | null): string | null => {
  const raw = String(value || '').trim();
  if (!raw || raw === 'N/A' || raw === '-') return null;
  if (!/^\d{12}$/.test(raw)) {
    return 'Aadhar Number must be exactly 12 digits (numbers only).';
  }
  return null;
};
