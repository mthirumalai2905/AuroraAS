import "server-only";
import { sendEmail } from "@/lib/email";
import type { ForumEmail } from "@/lib/data/forum-emails";
import { isTestInbox, testInboxList } from "@/lib/data/test-inboxes";

function escapeHtml(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

function render(email: ForumEmail, url: string) {
  const text = [email.headline, "", ...email.lines, "", `${email.cta}: ${url}`, "", "— Aurora AS shareholder forum"].join("\n");
  const html = `<!doctype html>
<html><body style="margin:0;background:#f5f5f7;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1d1d1f">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
    <tr><td align="center">
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background:#ffffff;border-radius:16px;border:1px solid rgba(0,0,0,0.06)">
        <tr><td style="padding:28px 28px 8px">
          <div style="font-size:12px;letter-spacing:.04em;text-transform:uppercase;color:#86868b">Aurora AS · Shareholder forum</div>
          <h1 style="margin:10px 0 0;font-size:20px;line-height:1.3;font-weight:600">${escapeHtml(email.headline)}</h1>
        </td></tr>
        <tr><td style="padding:8px 28px 4px;font-size:14px;line-height:1.6;color:#424245">
          ${email.lines.map((l) => `<p style="margin:10px 0">${escapeHtml(l)}</p>`).join("")}
        </td></tr>
        <tr><td style="padding:12px 28px 28px">
          <a href="${escapeHtml(url)}" style="display:inline-block;background:#0a84ff;color:#ffffff;text-decoration:none;font-size:14px;font-weight:600;padding:11px 18px;border-radius:10px">${escapeHtml(email.cta)}</a>
        </td></tr>
      </table>
      <div style="max-width:520px;padding:14px 8px;font-size:11.5px;color:#86868b">You receive this because you are a shareholder on this register.</div>
    </td></tr>
  </table>
</body></html>`;
  return { text, html };
}

/** Sends each forum notification to each recipient separately (no shared To/CC lists). */
export async function sendForumEmails(emails: ForumEmail[] | undefined, url: string) {
  for (const email of emails ?? []) {
    if (!email.to.length) continue;
    const { text, html } = render(email, url);
    for (const to of email.to) {
      if (!to || to.endsWith("@example.com")) continue;
      if (testInboxList().length && !isTestInbox(to)) {
        console.warn("[forum-mail] skipped a non-test recipient");
        continue;
      }
      try {
        await sendEmail({ to, subject: email.subject, text, html });
        console.log(`[forum-mail] sent "${email.subject}"`);
      } catch (error) {
        console.error(`[forum-mail] failed:`, error instanceof Error ? error.message : error);
      }
    }
  }
}
