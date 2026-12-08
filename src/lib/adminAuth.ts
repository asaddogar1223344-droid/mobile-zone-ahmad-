export interface AdminTokenClaims {
  email?: string | null;
  email_verified?: boolean | null;
  uid?: string | null;
}

export type AdminDenialReason =
  | 'env_missing'
  | 'unauthenticated'
  | 'unauthorized_email'
  | 'email_unverified';

export interface AdminEvaluationResult {
  authorized: boolean;
  status: 200 | 401 | 403 | 503;
  reason?: AdminDenialReason;
  error?: string;
  normalizedOwnerEmail?: string;
}

export interface AdminAuthUiError {
  message: string;
  showSetupGuide: boolean;
}

export function normalizeEmail(value: string | null | undefined): string {
  return (value ?? '').trim().toLowerCase();
}

/**
 * Backend-only owner authorization evaluator.
 * Fails closed whenever ADMIN_OWNER_EMAIL is unset, user is unauthenticated,
 * token email does not strictly match ADMIN_OWNER_EMAIL, or email_verified is not true.
 */
export function evaluateAdminClaims(
  claims: AdminTokenClaims | null | undefined,
  ownerEmailEnv: string | undefined,
): AdminEvaluationResult {
  const configuredOwner = normalizeEmail(ownerEmailEnv);
  if (!configuredOwner) {
    return {
      authorized: false,
      status: 503,
      reason: 'env_missing',
      error:
        'ADMIN_OWNER_EMAIL is not configured in server environment variables. Configure ADMIN_OWNER_EMAIL in your Secrets/environment before signing in.',
    };
  }

  if (!claims) {
    return {
      authorized: false,
      status: 401,
      reason: 'unauthenticated',
      error: 'Authentication required. Please sign in with the authorized owner credentials.',
    };
  }

  const claimEmail = normalizeEmail(claims.email);
  if (!claimEmail || claimEmail !== configuredOwner) {
    return {
      authorized: false,
      status: 403,
      reason: 'unauthorized_email',
      error: 'Forbidden: Only the exact authorized owner account (ADMIN_OWNER_EMAIL) can access admin operations.',
    };
  }

  if (claims.email_verified !== true) {
    return {
      authorized: false,
      status: 403,
      reason: 'email_unverified',
      error:
        'Owner email address is not verified yet in Firebase Authentication. Verify your email address and refresh your session.',
    };
  }

  return {
    authorized: true,
    status: 200,
    normalizedOwnerEmail: configuredOwner,
  };
}

/**
 * Maps Firebase Email/Password sign-in error codes into actionable UI guidance
 * without exposing sensitive internals or suggesting password env vars.
 */
export function mapFirebaseAdminAuthError(
  errorOrCode: unknown,
  ownerEmailConfigured: boolean,
): AdminAuthUiError {
  const code =
    typeof errorOrCode === 'object' && errorOrCode !== null && 'code' in errorOrCode
      ? String((errorOrCode as { code?: unknown }).code || '')
      : typeof errorOrCode === 'string'
      ? errorOrCode
      : '';

  if (!ownerEmailConfigured) {
    return {
      message:
        'Server owner configuration (ADMIN_OWNER_EMAIL) is missing. Configure ADMIN_OWNER_EMAIL in server Secrets/environment variables first.',
      showSetupGuide: true,
    };
  }

  switch (code) {
    case 'auth/user-not-found':
      return {
        message:
          'No Firebase Authentication account was found for that email. Create the owner user manually in Firebase Console → Authentication → Users → Add User.',
        showSetupGuide: true,
      };
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
      return {
        message:
          'Sign-in failed: the email/password combination did not match, or the owner user has not been created yet in Firebase Console → Authentication → Users → Add User.',
        showSetupGuide: true,
      };
    case 'auth/operation-not-allowed':
      return {
        message:
          'Email/Password sign-in is disabled for this Firebase project. Enable Email/Password in Firebase Console → Authentication → Sign-in method.',
        showSetupGuide: true,
      };
    case 'auth/invalid-email':
      return {
        message: 'Please enter a valid email address.',
        showSetupGuide: false,
      };
    case 'auth/too-many-requests':
      return {
        message: 'Too many failed sign-in attempts. Wait a moment and try again.',
        showSetupGuide: false,
      };
    case 'auth/network-request-failed':
      return {
        message: 'Network error while contacting Firebase Authentication. Check your connection and try again.',
        showSetupGuide: false,
      };
    default: {
      const fallbackMsg =
        errorOrCode instanceof Error && errorOrCode.message
          ? errorOrCode.message
          : 'Unable to sign in with Email/Password. Verify your Firebase Authentication setup and credentials.';
      return {
        message: fallbackMsg,
        showSetupGuide: true,
      };
    }
  }
}
