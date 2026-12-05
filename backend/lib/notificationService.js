import { getAuthEmailsMap } from './dbErrorHelper.js';

/**
 * Checks whether an outbound email transport (Resend API or custom email webhook)
 * is configured in environment variables.
 */
export const isEmailTransportConfigured = () => {
  return Boolean(process.env.RESEND_API_KEY || process.env.EMAIL_WEBHOOK_URL);
};

const escapeHtml = (value = '') =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const buildNotificationEmailHtml = ({ title, message, notificationType }) => `
  <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; background: #F5F8FC; color: #0B2A52;">
    <div style="background: #FFFFFF; border: 1px solid #EAF2FB; border-radius: 16px; padding: 24px;">
      <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: #18B7C9; margin-bottom: 8px;">
        CampusHire • ${escapeHtml(String(notificationType || 'Notification').replace(/_/g, ' '))}
      </div>
      <h2 style="margin: 0 0 12px 0; font-size: 18px; color: #0B2A52;">${escapeHtml(title)}</h2>
      <p style="margin: 0; font-size: 14px; line-height: 1.6; color: #334155; white-space: pre-line;">${escapeHtml(message)}</p>
    </div>
    <p style="font-size: 11px; color: #64748B; margin-top: 12px; text-align: center;">
      Log in to CampusHire to view full details and take action.
    </p>
  </div>
`;

export const sendViaConfiguredEmailTransport = async ({ to, subject, text, html }) => {
  if (process.env.RESEND_API_KEY) {
    const from = process.env.EMAIL_FROM || 'CampusHire <onboarding@resend.dev>';
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ from, to: [to], subject, text, html })
    });
    if (!response.ok) {
      const bodyText = await response.text().catch(() => '');
      throw new Error(`Resend API error (${response.status}): ${bodyText.slice(0, 200)}`);
    }
    return { provider: 'resend' };
  }

  if (process.env.EMAIL_WEBHOOK_URL) {
    const response = await fetch(process.env.EMAIL_WEBHOOK_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(process.env.EMAIL_WEBHOOK_SECRET
          ? { Authorization: `Bearer ${process.env.EMAIL_WEBHOOK_SECRET}` }
          : {})
      },
      body: JSON.stringify({ to, subject, text, html })
    });
    if (!response.ok) {
      throw new Error(`Email webhook failed (${response.status})`);
    }
    return { provider: 'webhook' };
  }

  return { skipped: true };
};

/**
 * Persists in-app notification row(s) to public.notifications and dispatches
 * optional transactional email, recording email_status, email_sent_at, and email_error.
 */
export const dispatchNotifications = async (
  db,
  {
    recipientProfileIds = [],
    notificationType,
    title,
    message,
    relatedEntityType = null,
    relatedEntityId = null,
    sendEmail = true,
    emailTransport = null
  }
) => {
  const uniqueRecipients = [...new Set((recipientProfileIds || []).filter(Boolean))];
  if (!db || uniqueRecipients.length === 0) {
    return { ok: true, count: 0, emailSummary: { attempted: 0, sent: 0, failed: 0 }, error: null };
  }

  const rows = uniqueRecipients.map((recipientId) => ({
    recipient_profile_id: recipientId,
    notification_type: notificationType,
    title,
    message,
    ...(relatedEntityType ? { related_entity_type: relatedEntityType } : {}),
    ...(relatedEntityId ? { related_entity_id: relatedEntityId } : {})
  }));

  const insertPayload = rows.length === 1 ? rows[0] : rows;
  const { error: insertErr } = await db.from('notifications').insert(insertPayload);
  if (insertErr) {
    return {
      ok: false,
      count: 0,
      emailSummary: { attempted: 0, sent: 0, failed: 0 },
      error: insertErr
    };
  }

  const emailSummary = { attempted: 0, sent: 0, failed: 0 };
  const canSendEmail = Boolean(sendEmail && (emailTransport || isEmailTransportConfigured()));
  if (!canSendEmail) {
    return { ok: true, count: rows.length, emailSummary, error: null };
  }

  const senderFn = emailTransport || sendViaConfiguredEmailTransport;
  const emailsMap = await getAuthEmailsMap(db, uniqueRecipients);
  const html = buildNotificationEmailHtml({ title, message, notificationType });

  await Promise.all(
    uniqueRecipients.map(async (recipientId) => {
      const email = emailsMap[recipientId];
      if (!email) return;

      emailSummary.attempted += 1;
      try {
        await senderFn({ to: email, subject: title, text: message, html });
        emailSummary.sent += 1;
        let upd = db
          .from('notifications')
          .update({
            email_status: 'sent',
            email_sent_at: new Date().toISOString(),
            email_error: null
          })
          .eq('recipient_profile_id', recipientId)
          .eq('title', title);
        if (relatedEntityId) upd = upd.eq('related_entity_id', relatedEntityId);
        await upd;
      } catch (err) {
        emailSummary.failed += 1;
        let upd = db
          .from('notifications')
          .update({
            email_status: 'failed',
            email_error: String(err?.message || 'Email delivery failed').slice(0, 500)
          })
          .eq('recipient_profile_id', recipientId)
          .eq('title', title);
        if (relatedEntityId) upd = upd.eq('related_entity_id', relatedEntityId);
        await upd;
      }
    })
  );

  return { ok: true, count: rows.length, emailSummary, error: null };
};
