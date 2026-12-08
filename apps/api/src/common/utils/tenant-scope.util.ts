import { ForbiddenException } from '@nestjs/common';
import { UserRole } from '@fulfillio/contracts';

export function isStaffRole(role?: string | null): boolean {
  return (
    role === UserRole.SUPER_ADMIN ||
    role === UserRole.WAREHOUSE_OPERATOR
  );
}

export function isCourierRole(role?: string | null): boolean {
  return role === UserRole.COURIER_AGENT;
}

export function isSuperAdminRole(role?: string | null): boolean {
  return role === UserRole.SUPER_ADMIN;
}

/**
 * Returns the authenticated merchant ID for merchant callers, or an optional
 * requested merchant identifier for staff/admin callers.
 *
 * SECURITY: Never trusts x-merchant-code, query params, or request body for
 * non-staff callers — tenant identity is strictly bound to verified JWT / API Key.
 */
export function resolveOptionalScopedMerchant(
  req: any,
  requestedIdentifier?: string,
): string | undefined {
  if (isStaffRole(req?.user?.role)) {
    const clean = typeof requestedIdentifier === 'string' ? requestedIdentifier.trim() : '';
    return clean || undefined;
  }

  const verifiedMerchantId = req?.merchant?.id || req?.user?.merchantId;
  if (!verifiedMerchantId) {
    throw new ForbiddenException('Authenticated merchant context is required for this resource.');
  }
  return String(verifiedMerchantId);
}

/**
 * Same as resolveOptionalScopedMerchant, but requires a resolved merchant identifier
 * even for staff callers (e.g. when creating a merchant-scoped resource).
 */
export function requireScopedMerchant(
  req: any,
  requestedIdentifier?: string,
): string {
  if (isStaffRole(req?.user?.role)) {
    const clean =
      (typeof requestedIdentifier === 'string' ? requestedIdentifier.trim() : '') ||
      req?.merchant?.id ||
      req?.user?.merchantId;
    if (!clean) {
      throw new ForbiddenException('A target merchantId or merchantCode is required.');
    }
    return String(clean);
  }

  const verifiedMerchantId = req?.merchant?.id || req?.user?.merchantId;
  if (!verifiedMerchantId) {
    throw new ForbiddenException('Authenticated merchant context is required for this action.');
  }
  return String(verifiedMerchantId);
}
