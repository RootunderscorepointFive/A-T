// Step 2 of the newsletter double opt-in: the Confirm button on newsletter.html
// posts the signed token here. A valid token adds the address to the Resend
// newsletter segment. Only POST is accepted, so links opened by email scanners
// never subscribe anyone.

import { getConfig, resend, verifyToken } from "../lib/newsletter.mjs";

function redirect(req, status) {
  return Response.redirect(new URL("/newsletter.html?status=" + status, req.url), 303);
}

export default async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405, headers: { Allow: "POST" } });
  }

  let config;
  try {
    config = getConfig(req);
  } catch (error) {
    console.error(error.message);
    return redirect(req, "error");
  }

  let token = null;
  try {
    token = (await req.formData()).get("token");
  } catch (error) {
    token = null;
  }

  const email = verifyToken(token, config.secret);
  if (!email) {
    return redirect(req, "invalid");
  }

  const contactPath = "/contacts/" + encodeURIComponent(email);

  // Re-subscribe an existing contact (they have just confirmed), or create a new one.
  let contact = await resend(config, "PATCH", contactPath, { unsubscribed: false });
  if (contact.status === 404) {
    contact = await resend(config, "POST", "/contacts", { email: email, unsubscribed: false });
  }
  if (!contact.ok) {
    console.error("Resend contact upsert failed", contact.status, JSON.stringify(contact.data));
    return redirect(req, "error");
  }

  const segment = await resend(
    config,
    "POST",
    contactPath + "/segments/" + encodeURIComponent(config.segmentId)
  );
  if (!segment.ok && segment.status !== 409) {
    console.error("Resend add to segment failed", segment.status, JSON.stringify(segment.data));
    return redirect(req, "error");
  }

  return redirect(req, "confirmed");
};

export const config = {
  path: "/api/newsletter/confirm",
  rateLimit: {
    windowLimit: 10,
    windowSize: 60,
    aggregateBy: ["ip", "domain"]
  }
};
