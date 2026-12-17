import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-app.js';
import { initializeAuth, inMemoryPersistence, browserPopupRedirectResolver, GoogleAuthProvider, GithubAuthProvider, signInWithPopup, linkWithCredential, signOut } from 'https://www.gstatic.com/firebasejs/13.1.0/firebase-auth.js';

const PROVIDERS = {'google.com': GoogleAuthProvider, 'github.com': GithubAuthProvider};
export const providerLabel = id => ({'google.com': 'Google', 'github.com': 'GitHub', password: 'email and password'})[id] || id;

// Provider tokens stay in memory. The server session remains the HttpOnly cookie.
// When a provider's email already belongs to an account made another way, its credential is kept in memory
// until the person signs in with that account in this page; it is then linked, so either sign-in works afterwards.
export function prepareSocialSignIn(config) {
  const auth = initializeAuth(initializeApp({apiKey:config.apiKey,authDomain:config.authDomain,projectId:config.projectId},'toolindex-social'), {
    persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver
  });
  let pending = null; // {providerId, credential, email}
  const sameEmail = email => Boolean(pending?.email && email && pending.email.toLowerCase() === email.toLowerCase());

  async function connect(providerId, consumeToken) {
    if (!config.signInProviders.includes(providerId) || !PROVIDERS[providerId]) throw new Error('This sign-in method is unavailable.');
    const provider = new PROVIDERS[providerId]();
    if (providerId==='github.com') provider.addScope('user:email');
    let result;
    try { result = await signInWithPopup(auth,provider); }
    catch (error) {
      if (error.code==='auth/account-exists-with-different-credential') {
        const credential = PROVIDERS[providerId].credentialFromError(error), email = error.customData?.email || '';
        pending = credential && email ? {providerId, credential, email} : null;
        error.linkPending = pending ? providerId : '';
      }
      throw error;
    }
    let linked = '';
    try {
      if (pending && pending.providerId !== providerId) {
        if (!sameEmail(result.user.email)) { const skipped = pending.providerId; pending = null; throw Object.assign(new Error(`That ${providerLabel(providerId)} account uses a different email, so ${providerLabel(skipped)} was not linked. Sign in with the account that uses the same email.`), {status: 409}); }
        try { await linkWithCredential(result.user, pending.credential); linked = pending.providerId; }
        catch (e) { if (e.code !== 'auth/provider-already-linked') throw e; }
        pending = null;
      }
      await consumeToken(await result.user.getIdToken(true));
    } finally { await signOut(auth); }
    return {linked};
  }

  // For an email-and-password sign-in in this page: the waiting provider's linking request, or null.
  // The caller sends it to Firebase with the account's ID token (accounts:signInWithIdp).
  connect.pendingLinkFor = email => {
    if (!sameEmail(email)) return null;
    const {providerId, credential} = pending;
    const postBody = new URLSearchParams({providerId, ...(credential.accessToken ? {access_token: credential.accessToken} : {}), ...(credential.idToken ? {id_token: credential.idToken} : {})}).toString();
    return {providerId, postBody};
  };
  connect.clearPending = () => { pending = null; };
  return connect;
}

export function socialError(error) {
  const code=error.code || '';
  if (code==='auth/popup-closed-by-user' || code==='auth/cancelled-popup-request') return 'Sign-in cancelled. You can try again.';
  if (code==='auth/popup-blocked') return 'Allow the sign-in popup, then choose your provider again.';
  if (code==='auth/account-exists-with-different-credential') return error.linkPending
    ? `This email already has a ToolIndex account. Sign in the way you did before (another provider above, or email and password), and ${providerLabel(error.linkPending)} will be linked to it.`
    : 'This email already uses another sign-in method. Use that method to keep your existing account.';
  if (code==='auth/credential-already-in-use') return 'That account is already linked to another ToolIndex account.';
  if (code==='auth/unauthorized-domain' || code==='auth/operation-not-allowed' || code==='auth/invalid-oauth-client-id') return 'This sign-in provider is being configured. Please use email sign-in for now.';
  return 'Could not complete provider sign-in. Please try again or use email sign-in.';
}
