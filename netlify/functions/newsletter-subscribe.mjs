// Step 1 of the newsletter double opt-in: validates the footer signup form and
// emails a signed confirmation link. Nobody is added to Resend at this stage.

import { confirmationEmail, createToken, getConfig, normaliseEmail, resend } from "../lib/newsletter.mjs";

const CHECK_INBOX = "Almost done. Check your inbox and click the link to confirm your subscription.";

async function readFields(req) {
  const type = req.headers.get("content-type") || "";
  if (type.includes("application/json")) {
    return await req.json();
  }
  const form = await req.formData();
  return Object.fromEntries(form.entries());
}

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }

  // Without JavaScript the form posts normally, so answer with a redirect to the status page.
  const wantsJson = (req.headers.get("accept") || "").includes("application/json");
  const reply = function (status, ok, message, pageStatus) {
    if (wantsJson) {
      return Response.json({ ok: ok, message: message }, { status: status });
    }
    return Response.redirect(new URL("/newsletter.html?status=" + pageStatus, req.url), 303);
  };

  let fields;
  try {
    fields = await readFields(req);
  } catch (error) {
    return reply(400, false, "We could not read your signup. Please try again.", "error");
  }

  // Honeypot: bots fill the hidden field. Pretend it worked so they learn nothing.
  if (fields.website) {
    return reply(200, true, CHECK_INBOX, "check");
  }

  const email = normaliseEmail(fields.email);
  if (!email) {
    return reply(400, false, "Please enter a valid email address.", "error");
  }
  if (fields.consent !== "yes") {
    return reply(400, false, "Please tick the box to agree to receive the newsletter.", "error");
  }

  let config;
  try {
    config = getConfig(req);
  } catch (error) {
    console.error(error.message);
    return reply(500, false, "Newsletter signup is temporarily unavailable. Please try again later.", "error");
  }

  // The link opens a page with a Confirm button rather than confirming directly,
  // so email security scanners that open links cannot subscribe anyone.
  const confirmUrl = config.siteUrl + "/newsletter.html?status=confirm&token=" +
    encodeURIComponent(createToken(email, config.secret));
  const message = confirmationEmail(confirmUrl, config.siteUrl);

  const sent = await resend(config, "POST", "/emails", {
    from: config.from,
    to: [email],
    reply_to: config.replyTo,
    subject: message.subject,
    html: message.html,
    text: message.text
  });

  if (!sent.ok) {
    console.error("Resend confirmation email failed", sent.status, JSON.stringify(sent.data));
    return reply(502, false, "We could not send the confirmation email. Please try again later.", "error");
  }

  // The same reply is given whether or not the address is already subscribed.
  return reply(200, true, CHECK_INBOX, "check");
};

export const config = {
  path: "/api/newsletter/subscribe",
  rateLimit: {
    windowLimit: 5,
    windowSize: 60,
    aggregateBy: ["ip", "domain"]
  }
};
