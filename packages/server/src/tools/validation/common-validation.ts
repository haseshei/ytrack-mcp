/**
 * Common validation utilities and error handling for tool parameters
 */

import { VALIDATION } from "../../config/index.js";

/**
 * Custom validation error with structured details and suggestions
 */
export class ValidationError extends Error {
  constructor(
    message: string,
    public code: string,
    public details?: Record<string, any>,
    public suggestions?: string[]
  ) {
    super(message);
    this.name = "ValidationError";
  }
}

/**
 * Validation result interface for complex validations
 */
export interface ValidationResult {
  isValid: boolean;
  errors: ValidationErrorDetail[];
  warnings: ValidationWarning[];
}

/**
 * Detailed validation error information
 */
export interface ValidationErrorDetail {
  field: string;
  message: string;
  code: string;
  suggestions?: string[] | undefined;
  details?: Record<string, any> | undefined;
}

/**
 * Validation warning information
 */
export interface ValidationWarning {
  field: string;
  message: string;
  fallback?: any;
}

/**
 * Validate string length within specified bounds
 */
export function validateStringLength(
  value: string,
  fieldName: string,
  minLength?: number,
  maxLength?: number
): void {
  if (minLength !== undefined && value.length < minLength) {
    throw new ValidationError(
      `${fieldName} is too short (${value.length} characters). Minimum length is ${minLength} characters.`,
      "STRING_TOO_SHORT",
      { field: fieldName, actualLength: value.length, minLength, value: value.substring(0, VALIDATION.PREVIEW_LENGTH) },
      [
        `Provide a ${fieldName} with at least ${minLength} characters`,
        `Current length: ${value.length}, required: ${minLength}`
      ]
    );
  }

  if (maxLength !== undefined && value.length > maxLength) {
    throw new ValidationError(
      `${fieldName} is too long (${value.length} characters). Maximum length is ${maxLength} characters.`,
      "STRING_TOO_LONG",
      { field: fieldName, actualLength: value.length, maxLength, preview: value.substring(0, VALIDATION.PREVIEW_LENGTH) + '...' },
      [
        `Shorten the ${fieldName} to ${maxLength} characters or less`,
        `Current length: ${value.length}, maximum: ${maxLength}`,
        `Consider moving excess content to a description or comment field`
      ]
    );
  }
}

/**
 * Validate string matches a pattern
 */
export function validatePattern(
  value: string,
  fieldName: string,
  pattern: RegExp,
  patternDescription: string
): void {
  if (!pattern.test(value)) {
    throw new ValidationError(
      `${fieldName} '${value}' does not match the required format: ${patternDescription}`,
      "PATTERN_MISMATCH",
      { field: fieldName, value, pattern: pattern.source, expectedFormat: patternDescription },
      [
        `Ensure ${fieldName} follows the format: ${patternDescription}`,
        `Current value: '${value}'`,
        `Check for typos, extra spaces, or incorrect characters`
      ]
    );
  }
}

/**
 * Validate value is one of allowed enum values
 */
export function validateEnum<T extends string>(
  value: T,
  fieldName: string,
  allowedValues: readonly T[],
  caseSensitive: boolean = true
): void {
  const compareValue = caseSensitive ? value : value.toLowerCase();
  const compareAllowed = caseSensitive
    ? allowedValues
    : allowedValues.map((v) => v.toLowerCase());

  if (!compareAllowed.includes(compareValue as T)) {
    const exampleValues = allowedValues.slice(0, 3).map(v => `"${v}"`).join(', ');
    throw new ValidationError(
      `Invalid ${fieldName} value: '${value}'. Must be one of: ${allowedValues.join(", ")}`,
      "INVALID_ENUM_VALUE",
      { field: fieldName, value, allowedValues: [...allowedValues], caseSensitive },
      [
        `Use one of the allowed values: ${exampleValues}${allowedValues.length > 3 ? ', ...' : ''}`,
        `Check the spelling and ${caseSensitive ? 'capitalization' : 'format'} of ${fieldName}`,
        `Current value: '${value}'`
      ]
    );
  }
}

/**
 * Validate required field is present and not empty
 */
export function validateRequired(
  value: any,
  fieldName: string
): void {
  if (value === undefined || value === null || value === "") {
    throw new ValidationError(
      `${fieldName} is required but was not provided`,
      "REQUIRED_FIELD_MISSING",
      { field: fieldName, receivedValue: value },
      [
        `Provide a value for ${fieldName}`,
        `${fieldName} cannot be empty, null, or undefined`,
        `Check that ${fieldName} is included in your request`
      ]
    );
  }
}

/**
 * Validate array has elements within specified bounds
 */
export function validateArrayLength(
  array: any[],
  fieldName: string,
  minLength?: number,
  maxLength?: number
): void {
  if (minLength !== undefined && array.length < minLength) {
    throw new ValidationError(
      `${fieldName} has too few items (${array.length}). Minimum required is ${minLength} items.`,
      "ARRAY_TOO_SHORT",
      { field: fieldName, actualLength: array.length, minLength },
      [
        `Add at least ${minLength} items to ${fieldName}`,
        `Current count: ${array.length}, required: ${minLength}`,
        `Ensure ${fieldName} is properly populated`
      ]
    );
  }

  if (maxLength !== undefined && array.length > maxLength) {
    throw new ValidationError(
      `${fieldName} has too many items (${array.length}). Maximum allowed is ${maxLength} items.`,
      "ARRAY_TOO_LONG",
      { field: fieldName, actualLength: array.length, maxLength },
      [
        `Reduce ${fieldName} to ${maxLength} items or less`,
        `Current count: ${array.length}, maximum: ${maxLength}`,
        `Consider splitting into multiple requests or using a different approach`
      ]
    );
  }
}

/**
 * Validate number is within specified range
 */
export function validateNumberRange(
  value: number,
  fieldName: string,
  min?: number,
  max?: number
): void {
  if (min !== undefined && value < min) {
    throw new ValidationError(
      `${fieldName} is too small (${value}). Minimum allowed value is ${min}.`,
      "NUMBER_TOO_SMALL",
      { field: fieldName, value, min },
      [
        `Provide a ${fieldName} of ${min} or greater`,
        `Current value: ${value}, minimum: ${min}`,
        `Adjust ${fieldName} to be within the valid range`
      ]
    );
  }

  if (max !== undefined && value > max) {
    throw new ValidationError(
      `${fieldName} is too large (${value}). Maximum allowed value is ${max}.`,
      "NUMBER_TOO_LARGE",
      { field: fieldName, value, max },
      [
        `Provide a ${fieldName} of ${max} or less`,
        `Current value: ${value}, maximum: ${max}`,
        `Adjust ${fieldName} to be within the valid range`
      ]
    );
  }
}

/**
 * Create a validation result with no errors
 */
export function createValidResult(): ValidationResult {
  return {
    isValid: true,
    errors: [],
    warnings: [],
  };
}

/**
 * Create a validation result with errors
 */
export function createInvalidResult(
  errors: ValidationErrorDetail[],
  warnings: ValidationWarning[] = []
): ValidationResult {
  return {
    isValid: false,
    errors,
    warnings,
  };
}

/**
 * Add error to validation result
 */
export function addError(
  result: ValidationResult,
  field: string,
  message: string,
  code: string,
  suggestions?: string[],
  details?: Record<string, any>
): void {
  result.errors.push({ field, message, code, suggestions, details });
  result.isValid = false;
}

/**
 * Add warning to validation result
 */
export function addWarning(
  result: ValidationResult,
  field: string,
  message: string,
  fallback?: any
): void {
  result.warnings.push({ field, message, fallback });
}
