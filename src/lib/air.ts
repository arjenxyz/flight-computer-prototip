/** Simple ISA helpers for display values. */
export function isaTempK(altFt: number): number {
  return Math.max(216.65, 288.15 - 0.0019812 * altFt);
}
export function iasFromTas(tas: number, altFt: number): number {
  return tas / (1 + 0.02 * Math.max(0, altFt) / 1000);
}
export function machFromTas(tas: number, altFt: number): number {
  return tas / (38.967854 * Math.sqrt(isaTempK(altFt)));
}
export function satC(altFt: number): number {
  return isaTempK(altFt) - 273.15;
}
