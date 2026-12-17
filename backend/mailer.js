// Sends queued approval emails through Microsoft Graph (app-only, Mail.Send limited to one mailbox).
// Each record is claimed in a transaction first, so parallel instances never send the same mail twice.
import { nowISO } from './domain.js';

export function approvalMessage({name, url, author, update}) {
  const subject = update ? `Your ToolIndex listing update is live: ${name}` : `Your tool is live on ToolIndex: ${name}`;
  const opening = update ? `Your update to ${name} has been reviewed and is now live on ToolIndex:` : `Good news: ${name} has been reviewed and is now listed on ToolIndex:`;
  const body = [
    `Hi ${author || 'there'},`, '', opening, url, '',
    'Thank you for sharing it. People and their agents can now find it, see how to set it up, and go straight to your source.', '',
    'If the tool changes, you can edit the listing from your account at https://toolindex.org/account/. Edits are reviewed again, and the current version stays visible in the meantime.', '',
    'Thanks,', 'ToolIndex', 'https://toolindex.org'
  ].join('\n');
  return {subject, body};
}

export function revisionMessage({name, feedback, author, accountUrl}) {
  const subject = `Changes requested for your ToolIndex submission: ${name}`;
  const body = [
    `Hi ${author || 'there'},`, '',
    `Thanks for submitting ${name} to ToolIndex. Before we can publish it, please make an update:`, '',
    feedback, '',
    `You can edit your submission and click Request review at ${accountUrl || 'https://toolindex.org/account/'}. Your draft and previous notes are saved there.`, '',
    'Thanks,', 'ToolIndex', 'https://toolindex.org'
  ].join('\n');
  return {subject, body};
}

// How long a claimed job may stay in "sending" before it is treated as interrupted and retried.
export const CLAIM_LEASE_MS = 10 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function mailer({store, auth, env = process.env, fetchImpl = fetch, log = console}) {
  const config = {tenant: env.MAIL_TENANT_ID, client: env.MAIL_CLIENT_ID, secret: env.MAIL_CLIENT_SECRET, sender: env.MAIL_SENDER};
  const enabled = Boolean(config.tenant && config.client && config.secret && config.sender);
  let token = null;

  async function accessToken() {
    if (token && token.expires > Date.now() + 60000) return token.value;
    const res = await fetchImpl(`https://login.microsoftonline.com/${encodeURIComponent(config.tenant)}/oauth2/v2.0/token`, {
      method: 'POST', headers: {'Content-Type': 'application/x-www-form-urlencoded'},
      body: new URLSearchParams({client_id: config.client, client_secret: config.secret, scope: 'https://graph.microsoft.com/.default', grant_type: 'client_credentials'})
    });
    if (!res.ok) throw new Error('Mail sign-in failed: ' + res.status);
    const data = await res.json();
    token = {value: data.access_token, expires: Date.now() + (data.expires_in || 3600) * 1000};
    return token.value;
  }

  async function send(to, {subject, body}) {
    const res = await fetchImpl(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(config.sender)}/sendMail`, {
      method: 'POST', headers: {Authorization: 'Bearer ' + await accessToken(), 'Content-Type': 'application/json'},
      body: JSON.stringify({message: {subject, body: {contentType: 'Text', content: body}, toRecipients: [{emailAddress: {address: to}}]}, saveToSentItems: true})
    });
    if (!res.ok) throw new Error('Mail send failed: ' + res.status);
  }

  async function claim(key) {
    return store.atomic(async tx => {
      const row = await tx.get('mailOutbox', key);
      if (!row || row.status !== 'pending') return null;
      tx.set('mailOutbox', key, {...row, status: 'sending', claimedAt: nowISO()});
      return row;
    });
  }
  const finish = (key, row, fields) => store.atomic(async tx => tx.set('mailOutbox', key, {...row, ...fields}));

  // A claim acts as a lease. If the process stops after claim() and before finish(), the job stays in
  // "sending"; once its claim is older than the lease it goes back to "pending" so flush() can retry it.
  // The interrupted attempt counts, so a job that keeps failing the process eventually ends as "failed".
  async function recoverStale() {
    const staleBefore = Date.now() - CLAIM_LEASE_MS;
    for (const {_key, claimedAt} of await store.list('mailOutbox', {filters: [['status', 'sending']]})) {
      const claimed = Date.parse(claimedAt);
      // A claim without a readable time cannot be dated, so treat it as expired.
      if (Number.isFinite(claimed) && claimed > staleBefore) continue;
      await store.atomic(async tx => {
        const row = await tx.get('mailOutbox', _key);
        if (!row || row.status !== 'sending' || row.claimedAt !== claimedAt) return;
        const {claimedAt: _expired, ...rest} = row;
        const attempts = (row.attempts || 0) + 1;
        tx.set('mailOutbox', _key, {...rest, status: attempts >= MAX_ATTEMPTS ? 'failed' : 'pending', attempts,
          lastError: 'Send was interrupted before it finished', recoveredAt: nowISO()});
      });
    }
  }

  async function deliver(key) {
    const row = await claim(key);
    if (!row) return {status: 'unclaimed'};
    try {
      const user = await auth.getUser(row.ownerUid);
      if (!user?.email || !user?.emailVerified) {
        const note = 'No verified email';
        await finish(key, row, {status: 'skipped', note, finishedAt: nowISO()});
        return {status: 'skipped', note};
      }
      const message = row.kind === 'tool-revision' ? revisionMessage(row) : approvalMessage(row);
      await send(user.email, message);
      await finish(key, row, {status: 'sent', sentAt: nowISO()});
      return {status: 'sent'};
    } catch (err) {
      const attempts = (row.attempts || 0) + 1;
      const lastError = String(err.message).slice(0, 200);
      const status = attempts >= MAX_ATTEMPTS ? 'failed' : 'pending';
      await finish(key, row, {status, attempts, lastError, lastTriedAt: nowISO()});
      log.error('ToolIndex mail failed', key, lastError);
      return {status, note: lastError};
    }
  }

  return {
    enabled,
    // Sends one pending email immediately. Never throws; failures stay visible on the record.
    async flushOne(key) {
      if (!enabled) return {status: 'pending', note: 'not configured'};
      await recoverStale();
      const res = await deliver(key);
      if (res.status === 'unclaimed') {
        const current = await store.get('mailOutbox', key);
        return current ? {status: current.status, note: current.note || current.lastError || ''} : {status: 'missing'};
      }
      return res;
    },
    // Sends up to `limit` pending emails. Never throws; failures stay visible on the record.
    async flush(limit = 20) {
      if (!enabled) return {sent: 0, skipped: 'not configured'};
      await recoverStale();
      let sent = 0;
      for (const {_key} of await store.list('mailOutbox', {filters: [['status', 'pending']], limit})) {
        const res = await deliver(_key);
        if (res.status === 'sent') sent++;
      }
      return {sent};
    }
  };
}
