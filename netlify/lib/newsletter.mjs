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

// Uses the approved A&T email design (emails/newsletter-template.html): header
// with the brand marks, teal strip, white body and dark footer. Images load
// from the site that sent the link, so deploy previews show them too.
export function confirmationEmail(confirmUrl, siteUrl) {
  const text = [
    "Please confirm your subscription to the A&T Business Services newsletter.",
    "",
    "Confirm here: " + confirmUrl,
    "",
    "This link expires in 7 days. If you did not request this, ignore this email and you will not be subscribed.",
    "",
    "A&T Business Services (Pty) Ltd",
    "Olea View Houses, 15 Elm Avenue, Fourways, Sandton, Gauteng, 2191",
    "+27 65 762 8284 | info@aandtgroup.co.za | aandtgroup.co.za"
  ].join("\n");

  const font = "font-family:'DM Sans',Arial,Helvetica,sans-serif;";
  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>Confirm your subscription</title>
</head>
<body style="margin:0;padding:0;background-color:#f7f5f2;">
  <div style="display:none;max-height:0;overflow:hidden;font-size:1px;line-height:1px;color:#f7f5f2;">One click to confirm your A&amp;T newsletter subscription.</div>
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#f7f5f2" style="background-color:#f7f5f2;">
    <tr>
      <td align="center" style="padding-top:32px;padding-right:16px;padding-bottom:32px;padding-left:16px;">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;">
          <tr>
            <td bgcolor="#0b1f22" style="background-color:#0b1f22;padding-top:28px;padding-right:40px;padding-bottom:24px;padding-left:40px;">
              <a href="${siteUrl}" style="text-decoration:none;">
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td valign="middle" style="padding-right:14px;"><img src="${siteUrl}/assets/brand/at-mark-cream.png" width="40" height="40" alt="" border="0" style="display:block;width:40px;height:40px;border:0;"></td>
                    <td valign="middle"><img src="${siteUrl}/assets/at-logo.png" width="75" height="40" alt="A&amp;T Business Services" border="0" style="display:block;width:75px;height:40px;border:0;"></td>
                  </tr>
                </table>
              </a>
            </td>
          </tr>
          <tr>
            <td bgcolor="#009aaa" height="4" style="background-color:#009aaa;height:4px;font-size:1px;line-height:4px;">&nbsp;</td>
          </tr>
          <tr>
            <td bgcolor="#ffffff" style="background-color:#ffffff;padding-top:40px;padding-right:40px;padding-bottom:40px;padding-left:40px;">
              <p style="margin-top:0;margin-bottom:10px;${font}font-size:11px;line-height:16px;font-weight:bold;letter-spacing:2px;text-transform:uppercase;color:#009aaa;">A&amp;T Newsletter</p>
              <h1 style="margin-top:0;margin-bottom:16px;${font}font-size:28px;line-height:34px;font-weight:bold;color:#0b1f22;">Confirm your subscription</h1>
              <p style="margin-top:0;margin-bottom:28px;${font}font-size:16px;line-height:26px;color:#4a5c60;">Thanks for signing up for the A&amp;T newsletter. Please confirm that you would like to receive occasional updates and practical insights from us.</p>
              <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                <tr>
                  <td bgcolor="#009aaa" style="background-color:#009aaa;border-radius:2px;">
                    <a href="${confirmUrl}" style="display:inline-block;padding-top:13px;padding-right:26px;padding-bottom:13px;padding-left:26px;${font}font-size:13px;line-height:16px;font-weight:bold;letter-spacing:1.5px;text-transform:uppercase;color:#0b1f22;text-decoration:none;">Confirm subscription</a>
                  </td>
                </tr>
              </table>
              <p style="margin-top:28px;margin-bottom:0;${font}font-size:13px;line-height:21px;color:#4a5c60;">This link expires in 7 days. If you did not request this, ignore this email and you will not be subscribed.</p>
            </td>
          </tr>
          <tr>
            <td bgcolor="#0b1f22" style="background-color:#0b1f22;padding-top:32px;padding-right:40px;padding-bottom:32px;padding-left:40px;">
              <table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin-bottom:14px;">
                <tr>
                  <td valign="middle" style="padding-right:12px;"><img src="${siteUrl}/assets/brand/at-mark-teal.png" width="28" height="28" alt="" border="0" style="display:block;width:28px;height:28px;border:0;"></td>
                  <td valign="middle" style="${font}font-size:14px;line-height:20px;font-weight:bold;color:#f5f0ea;">A&amp;T Business Services (Pty) Ltd</td>
                </tr>
              </table>
              <p style="margin-top:0;margin-bottom:0;${font}font-size:13px;line-height:21px;color:#a8b3b5;">
                Olea View Houses, 15 Elm Avenue, Fourways, Sandton, Gauteng, 2191<br>
                <a href="tel:+27657628284" style="color:#a8b3b5;text-decoration:none;">+27 65 762 8284</a> &middot;
                <a href="mailto:info@aandtgroup.co.za" style="color:#a8b3b5;text-decoration:none;">info@aandtgroup.co.za</a> &middot;
                <a href="https://aandtgroup.co.za" style="color:#a8b3b5;text-decoration:none;">aandtgroup.co.za</a>
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return { subject: "Confirm your A&T newsletter subscription", html: html, text: text };
}
