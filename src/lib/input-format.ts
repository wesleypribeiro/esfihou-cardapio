export function digitsOnly(value: string, maxLength = Number.POSITIVE_INFINITY) {
  return value.replace(/\D/g, "").slice(0, maxLength);
}

export function formatBrazilPhone(value: string) {
  const digits = digitsOnly(value, 11);
  if (!digits) return "";
  if (digits.length <= 2) return `(${digits}`;
  if (digits.length <= 6) return `(${digits.slice(0, 2)}) ${digits.slice(2)}`;
  if (digits.length <= 10) {
    return `(${digits.slice(0, 2)}) ${digits.slice(2, 6)}-${digits.slice(6)}`;
  }
  return `(${digits.slice(0, 2)}) ${digits.slice(2, 7)}-${digits.slice(7)}`;
}

export function normalizeBrazilPhone(value: string) {
  return digitsOnly(value, 11);
}

export function isValidBrazilPhone(value: string) {
  return /^\d{10,11}$/.test(normalizeBrazilPhone(value));
}

export function formatCnpj(value: string) {
  const digits = digitsOnly(value, 14);
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2");
}

export function normalizeEmail(value: string) {
  return value.trim().toLowerCase();
}

export function isValidEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmail(value));
}
