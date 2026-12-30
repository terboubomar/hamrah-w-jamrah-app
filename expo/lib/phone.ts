// Same rule as the server: Saudi mobile, Arabic or Western digits, with or without +966.
export const validPhone = (value: string) => /^(00966|966|0)?5\d{8}$/.test(digitsOf(value));

/** Digits only, with Arabic digits turned into Western ones. */
export function digitsOf(value: string) {
  return value.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660)).replace(/\D/g, "");
}
