/** "1 meta aberta" / "2 metas abertas": número + forma certa, sem "(s)". */
export function plural(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}
