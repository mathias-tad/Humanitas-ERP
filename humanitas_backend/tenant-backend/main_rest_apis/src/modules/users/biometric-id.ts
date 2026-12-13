import { BadRequestException } from '@nestjs/common';

/**
 * Employee Biometric ID: the number an employee has on every biometric terminal (ZKTeco "PIN").
 * Terminals take digits only; 9 digits is the longest every ZKTeco firmware accepts.
 * Leading zeros are dropped ("007" and "7" are the same user on a terminal).
 */
export const BIOMETRIC_ID_PATTERN = /^[0-9]{1,9}$/;

export function normalizeBiometricId(value: unknown): string {
  const raw = String(value ?? '').trim();
  if (!BIOMETRIC_ID_PATTERN.test(raw)) {
    throw new BadRequestException('Biometric ID must be a number of 1 to 9 digits');
  }
  const pin = String(Number(raw));
  if (pin === '0') {
    throw new BadRequestException('Biometric ID must be 1 or more');
  }
  return pin;
}
