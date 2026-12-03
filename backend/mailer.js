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

  return {
    enabled,
    // Sends up to `limit` pending approval emails. Never throws; failures stay visible on the record.
    async flush(limit = 20) {
      if (!enabled) return {sent: 0, skipped: 'not configured'};
      let sent = 0;
      for (const {_key} of await store.list('mailOutbox', {filters: [['status', 'pending']], limit})) {
        const row = await claim(_key);
        if (!row) continue;
        try {
          const user = await auth.getUser(row.ownerUid);
          if (!user.email || !user.emailVerified) { await finish(_key, row, {status: 'skipped', note: 'No verified email', finishedAt: nowISO()}); continue; }
          await send(user.email, approvalMessage(row));
          await finish(_key, row, {status: 'sent', sentAt: nowISO()}); sent++;
        } catch (err) {
          const attempts = (row.attempts || 0) + 1;
          await finish(_key, row, {status: attempts >= 5 ? 'failed' : 'pending', attempts, lastError: String(err.message).slice(0, 200), lastTriedAt: nowISO()});
          log.error('Approval mail failed', _key, String(err.message).slice(0, 200));
        }
      }
      return {sent};
    }
  };
}
