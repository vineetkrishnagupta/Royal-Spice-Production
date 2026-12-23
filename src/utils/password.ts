/** Generates a readable, high-entropy 12-character password using Web Crypto. */
export function generateStrongPassword(length = 12): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  const lower = 'abcdefghijkmnpqrstuvwxyz';
  const digits = '23456789';
  const symbols = '@#$%&*!';
  const all = upper + lower + digits + symbols;

  const pickChar = (pool: string): string => {
    if (typeof crypto !== 'undefined' && crypto.getRandomValues) {
      const buf = new Uint32Array(1);
      crypto.getRandomValues(buf);
      return pool[buf[0] % pool.length];
    }
    return pool[Math.floor(Math.random() * pool.length)];
  };

  const chars = [pickChar(upper), pickChar(lower), pickChar(digits), pickChar(symbols)];
  while (chars.length < length) {
    chars.push(pickChar(all));
  }

  for (let i = chars.length - 1; i > 0; i--) {
    const buf = new Uint32Array(1);
    const j =
      typeof crypto !== 'undefined' && crypto.getRandomValues
        ? (crypto.getRandomValues(buf), buf[0] % (i + 1))
        : Math.floor(Math.random() * (i + 1));
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join('');
}
