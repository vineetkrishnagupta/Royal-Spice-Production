import { describe, expect, it } from 'vitest';
import {
  isValidEmail,
  isValidFssai,
  isValidIndianGstin,
  isValidIndianMobile,
  isValidIndianPhone,
  isValidIndianPinCode,
  indianMobileSchema,
  optionalEmailSchema,
  optionalFssaiSchema,
  optionalGstinSchema,
  optionalIndianMobileSchema,
  optionalIndianPhoneSchema,
  optionalPinCodeSchema
} from '../utils/validators.js';

describe('Indian Input Validators & Zod Schemas', () => {
  it('validates Indian 6-digit PIN codes correctly', () => {
    expect(isValidIndianPinCode('560001')).toBe(true);
    expect(isValidIndianPinCode('110001')).toBe(true);
    expect(isValidIndianPinCode('313001')).toBe(true);

    expect(isValidIndianPinCode('056001')).toBe(false);
    expect(isValidIndianPinCode('56001')).toBe(false);
    expect(isValidIndianPinCode('5600011')).toBe(false);
    expect(isValidIndianPinCode('5600A1')).toBe(false);

    expect(optionalPinCodeSchema.parse('')).toBeNull();
    expect(optionalPinCodeSchema.parse(undefined)).toBeUndefined();
    expect(optionalPinCodeSchema.parse('560001')).toBe('560001');
    expect(() => optionalPinCodeSchema.parse('012345')).toThrow();
  });

  it('validates Indian mobile numbers and STD landline numbers', () => {
    expect(isValidIndianMobile('9876543210')).toBe(true);
    expect(isValidIndianMobile('+91 9876543210')).toBe(true);
    expect(isValidIndianMobile('+91-6000000001')).toBe(true);
    expect(isValidIndianMobile('5876543210')).toBe(false);
    expect(isValidIndianMobile('987654321')).toBe(false);

    expect(isValidIndianPhone('9876543210')).toBe(true);
    expect(isValidIndianPhone('080-41234567')).toBe(true);
    expect(isValidIndianPhone('011 23456789')).toBe(true);
    expect(isValidIndianPhone('12345')).toBe(false);

    expect(indianMobileSchema.parse('9800000001')).toBe('9800000001');
    expect(() => indianMobileSchema.parse('1234567890')).toThrow();
    expect(optionalIndianMobileSchema.parse('')).toBeNull();
    expect(optionalIndianPhoneSchema.parse('080-41234567')).toBe('080-41234567');
  });

  it('validates Indian GSTIN and 14-digit FSSAI license numbers', () => {
    expect(isValidIndianGstin('29ABCDE1234F1Z5')).toBe(true);
    expect(isValidIndianGstin('27ABCDE1234F1Z2')).toBe(true);
    expect(isValidIndianGstin('29ABCDE1234F1X5')).toBe(false);
    expect(isValidIndianGstin('INVALID')).toBe(false);

    expect(optionalGstinSchema.parse('27abcde1234f1z2')).toBe('27ABCDE1234F1Z2');
    expect(optionalGstinSchema.parse('')).toBeNull();
    expect(() => optionalGstinSchema.parse('BADGSTIN')).toThrow();

    expect(isValidFssai('11223344556677')).toBe(true);
    expect(isValidFssai('1122334455667')).toBe(false);
    expect(optionalFssaiSchema.parse('')).toBeNull();
    expect(optionalFssaiSchema.parse('11223344556677')).toBe('11223344556677');
    expect(() => optionalFssaiSchema.parse('12345')).toThrow();
  });

  it('validates emails and normalizes optional empty emails to null', () => {
    expect(isValidEmail('owner@restaurant.in')).toBe(true);
    expect(isValidEmail('not-an-email')).toBe(false);

    expect(optionalEmailSchema.parse('')).toBeNull();
    expect(optionalEmailSchema.parse('aarav@alpha.example')).toBe('aarav@alpha.example');
    expect(() => optionalEmailSchema.parse('bad@')).toThrow();
  });
});
