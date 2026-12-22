// Signing in on the way to connecting an AI app. Kept apart from the consent page so the
// sign-in screen doesn't have to download that page.

/** The OAuth request's own parameters, as they appear on the page address. */
export const query = () => new URLSearchParams(window.location.search);

/** True on /app/ when the OAuth server sent someone here to sign in first. */
export function isOAuthSignIn(): boolean {
  const p = query();
  return p.has("client_id") && p.has("response_type") && p.has("sig");
}

/**
 * After signing in with GitHub or Google we come back to the same address: pick the
 * authorization up where it stopped (the server then shows the consent page).
 */
export function continueAuthorization() {
  const p = query();
  for (const key of ["sig", "exp", "ba_iat", "ba_param"]) p.delete(key);
  window.location.replace(`/api/auth/oauth2/authorize?${p}`);
}
