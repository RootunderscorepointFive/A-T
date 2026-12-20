// Shared helpers for the newsletter double opt-in functions.
// Required environment variables (set in Netlify, never committed):
//   RESEND_API_KEY      Resend API key with permission to send email and manage contacts
//   RESEND_SEGMENT_ID   ID of the Resend segment that holds newsletter subscribers
//   NEWSLETTER_FROM     Sender, e.g. "A&T Business Services <news@aandtgroup.co.za>"
//   NEWSLETTER_SECRET   Long random string used to sign confirmation links
// Optional:
//   NEWSLETTER_REPLY_TO Reply-to address (defaults to info@aandtgroup.co.za)
//   SITE_URL            Fixed site URL for confirmation links. By default production
//                       uses Netlify's primary domain (URL) and deploy previews use
//                       their own address, so previews can be tested end to end.

import { createHmac, timingSafeEqual } from "node:crypto";

const RESEND_API = "https://api.resend.com";
const TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Production links use the primary domain; previews and branch deploys link
// back to the address the visitor is on, which has the matching code.
function siteUrlFor(req) {
  if (process.env.SITE_URL) {
    return process.env.SITE_URL;
  }
  if (process.env.CONTEXT === "production" && process.env.URL) {
    return process.env.URL;
  }
  return new URL(req.url).origin;
}

export function getConfig(req) {
  const config = {
    apiKey: process.env.RESEND_API_KEY,
    segmentId: process.env.RESEND_SEGMENT_ID,
    from: process.env.NEWSLETTER_FROM,
    secret: process.env.NEWSLETTER_SECRET,
    replyTo: process.env.NEWSLETTER_REPLY_TO || "info@aandtgroup.co.za",
    siteUrl: siteUrlFor(req).replace(/\/+$/, "")
  };

  const missing = ["apiKey", "segmentId", "from", "secret", "siteUrl"].filter(function (key) {
    return !config[key];
  });
  if (missing.length) {
    throw new Error("Newsletter is not configured. Missing: " + missing.join(", "));
  }
  if (config.secret.length < 32) {
    throw new Error("NEWSLETTER_SECRET must be at least 32 characters.");
  }
  return config;
}

export function normaliseEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    return null;
  }
  return email;
}

function sign(payload, secret) {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}

export function createToken(email, secret) {
  const payload = Buffer.from(JSON.stringify({ e: email, t: Date.now() })).toString("base64url");
  return payload + "." + sign(payload, secret);
}

// Returns the email address for a valid, unexpired token, otherwise null.
export function verifyToken(token, secret) {
  const parts = String(token || "").split(".");
  if (parts.length !== 2) {
    return null;
  }

  const expected = Buffer.from(sign(parts[0], secret));
  const given = Buffer.from(parts[1]);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return null;
  }

  try {
    const data = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
    if (typeof data.t !== "number" || Date.now() - data.t > TOKEN_TTL_MS) {
      return null;
    }
    return normaliseEmail(data.e);
  } catch (error) {
    return null;
  }
}

export async function resend(config, method, path, body) {
  const response = await fetch(RESEND_API + path, {
    method: method,
    headers: {
      Authorization: "Bearer " + config.apiKey,
      "Content-Type": "application/json"
    },
    body: body ? JSON.stringify(body) : undefined
  });

  let data = null;
  try {
    data = await response.json();
  } catch (error) {
    data = null;
  }
  return { ok: response.ok, status: response.status, data: data };
}

export function confirmationEmail(confirmUrl) {
  const text = [
    "Please confirm your subscription to the A&T Business Services newsletter.",
    "",
    "Confirm here: " + confirmUrl,
    "",
    "This link expires in 7 days. If you did not request this, ignore this email and you will not be subscribed.",
    "",
    "A&T Business Services (Pty) Ltd",
    "Olea View Houses, 15 Elm Avenue, Fourways, Sandton, Gauteng, 2191"
  ].join("\n");

  const html = `<!DOCTYPE html>
<html lang="en">
<body style="margin:0;padding:0;background:#f7f5f2;font-family:Arial,Helvetica,sans-serif;color:#1a2e32;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f7f5f2;padding:32px 16px;">
    <tr><td align="center">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-top:4px solid #009aaa;">
        <tr><td style="padding:32px;">
          <p style="margin:0 0 8px;font-size:12px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#009aaa;">A&amp;T Business Services</p>
          <h1 style="margin:0 0 16px;font-size:22px;color:#0b1f22;">Confirm your subscription</h1>
          <p style="margin:0 0 24px;font-size:15px;line-height:1.6;color:#4a5c60;">Thanks for signing up for the A&amp;T newsletter. Please confirm that you would like to receive occasional updates from us.</p>
          <p style="margin:0 0 24px;"><a href="${confirmUrl}" style="display:inline-block;background:#009aaa;color:#0b1f22;font-size:14px;font-weight:bold;text-decoration:none;padding:14px 28px;border-radius:2px;">Confirm subscription</a></p>
          <p style="margin:0 0 8px;font-size:13px;line-height:1.6;color:#4a5c60;">This link expires in 7 days. If you did not request this, ignore this email and you will not be subscribed.</p>
        </td></tr>
        <tr><td style="padding:16px 32px;background:#0b1f22;font-size:12px;line-height:1.6;color:rgba(245,240,234,0.6);">
          A&amp;T Business Services (Pty) Ltd<br>Olea View Houses, 15 Elm Avenue, Fourways, Sandton, Gauteng, 2191
        </td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;

  return { subject: "Confirm your A&T newsletter subscription", html: html, text: text };
}
