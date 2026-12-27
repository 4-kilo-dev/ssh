/**
 * Shared domain validation helpers.
 */

export function validateEtbNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value < 0) {
    throw new Error(`${field} must be a non-negative integer (ETB)`);
  }
  return value;
}
