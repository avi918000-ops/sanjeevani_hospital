export const INTERNAL_EMAIL_DOMAIN = 'nimact-hospital.app';

export function normalizeUsername(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateUsername(raw: string): string | null {
  const username = normalizeUsername(raw);
  if (username.length < 3 || username.length > 32) {
    return 'Username must be between 3 and 32 characters.';
  }
  if (!/^[a-z0-9._-]+$/.test(username)) {
    return 'Username can only contain letters, numbers, dots (.), underscores (_), or hyphens (-).';
  }
  return null;
}

export function validatePassword(password: string): string | null {
  if (!password || password.length < 8) {
    return 'Password must be at least 8 characters long.';
  }
  if (password.length > 128) {
    return 'Password cannot exceed 128 characters.';
  }
  return null;
}

export function usernameToInternalEmail(rawUsername: string): string {
  const normalized = normalizeUsername(rawUsername);
  return `${normalized}@${INTERNAL_EMAIL_DOMAIN}`;
}

export interface MappedAuthError {
  message: string;
  isProviderDisabled: boolean;
}

export function mapFirebaseAuthError(error: unknown): MappedAuthError {
  const code =
    typeof error === 'object' && error !== null && 'code' in error
      ? String((error as { code: unknown }).code)
      : '';
  const rawMessage = error instanceof Error ? error.message : String(error);

  if (
    code === 'auth/operation-not-allowed' ||
    rawMessage.includes('operation-not-allowed')
  ) {
    return {
      isProviderDisabled: true,
      message:
        'Email/Password sign-in is not yet enabled in Firebase Authentication for this project. Please enable it in Firebase Console -> Authentication -> Sign-in method -> Email/Password.',
    };
  }

  if (
    code === 'auth/invalid-credential' ||
    code === 'auth/wrong-password' ||
    code === 'auth/user-not-found'
  ) {
    return {
      isProviderDisabled: false,
      message: 'Invalid username or password. Please verify your credentials and try again.',
    };
  }

  if (code === 'auth/email-already-in-use') {
    return {
      isProviderDisabled: false,
      message: 'That username is already registered. Please choose a different username.',
    };
  }

  if (code === 'auth/weak-password') {
    return {
      isProviderDisabled: false,
      message: 'Password is too weak. Please use at least 8 characters.',
    };
  }

  if (code === 'auth/too-many-requests') {
    return {
      isProviderDisabled: false,
      message: 'Too many sign-in attempts. Please wait a moment before trying again.',
    };
  }

  if (code === 'auth/requires-recent-login') {
    return {
      isProviderDisabled: false,
      message: 'Please verify your current password to complete this security action.',
    };
  }

  if (code === 'auth/network-request-failed') {
    return {
      isProviderDisabled: false,
      message: 'Network error while contacting authentication service. Check your connection.',
    };
  }

  return {
    isProviderDisabled: false,
    message: rawMessage || 'Authentication failed. Please try again.',
  };
}
