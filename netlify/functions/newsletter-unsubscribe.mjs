// Removes an address from the A&T newsletter segment. The Unsubscribe link in
// every A&T newsletter opens newsletter.html?status=unsubscribe, whose button
// posts here. Only the A&T segment membership changes: the contact stays
// subscribed in Resend, so other emails from the account (such as LedgrFlow
// product updates) are not affected.

import { getConfig, normaliseEmail, resend } from "../lib/newsletter.mjs";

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

  let email = null;
  try {
    email = normaliseEmail((await req.formData()).get("email"));
  } catch (error) {
    email = null;
  }
  if (!email) {
    return redirect(req, "unsubscribe-invalid");
  }

  const removed = await resend(
    config,
    "DELETE",
    "/contacts/" + encodeURIComponent(email) + "/segments/" + encodeURIComponent(config.segmentId)
  );

  // 404 means the address was not on the list. Answer the same way, so the
  // page never reveals who is subscribed.
  if (!removed.ok && removed.status !== 404) {
    console.error("Resend remove from segment failed", removed.status, JSON.stringify(removed.data));
    return redirect(req, "error");
  }

  return redirect(req, "unsubscribed");
};

export const config = {
  path: "/api/newsletter/unsubscribe",
  rateLimit: {
    windowLimit: 10,
    windowSize: 60,
    aggregateBy: ["ip", "domain"]
  }
};
