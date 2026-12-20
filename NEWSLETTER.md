# Newsletter setup (Resend)

Visitors subscribe from the signup form in the footer of every page. Signup uses double opt-in:

1. The form posts to `/api/newsletter/subscribe` (`netlify/functions/newsletter-subscribe.mjs`). Nobody is added yet. The visitor gets a confirmation email with a signed link that expires in 7 days.
2. The link opens `newsletter.html`, which has a **Confirm subscription** button. Only pressing it posts to `/api/newsletter/confirm` (`netlify/functions/newsletter-confirm.mjs`), which adds the address to the Resend newsletter segment. Email security scanners open links, so the link alone never subscribes anyone.

Formspree still handles the contact form and the readiness assessment.

## One-time setup

### 1. Resend

1. **Domains → Add domain:** `aandtgroup.co.za`. Add the DNS records Resend shows (SPF/MX on the `send` subdomain and DKIM) at your DNS provider, then press Verify. This does not touch the MX records for `info@aandtgroup.co.za`.
2. If the domain has no DMARC record, add a TXT record named `_dmarc` with the value `v=DMARC1; p=none;`.
3. **Audience → Segments → Create segment:** "A&T Newsletter". Copy its ID.
4. **API Keys → Create API key** with **Full access**. The function sends email and creates contacts, and a sending-only key cannot manage contacts. Copy it once and store it only in Netlify.
5. **Import your existing list:** Audience → Contacts → Import CSV, and add the contacts to the "A&T Newsletter" segment. Only import people who agreed to receive the newsletter.

### 2. Netlify environment variables

In **Site configuration → Environment variables**, add:

| Variable | Value |
| --- | --- |
| `RESEND_API_KEY` | The API key from step 1.4 |
| `RESEND_SEGMENT_ID` | The segment ID from step 1.3 |
| `NEWSLETTER_FROM` | `A&T Business Services <news@aandtgroup.co.za>` |
| `NEWSLETTER_SECRET` | A random string of at least 32 characters, e.g. from `openssl rand -hex 32`. Changing it invalidates unconfirmed links. |
| `NEWSLETTER_REPLY_TO` | Optional. Defaults to `info@aandtgroup.co.za`. |
| `SITE_URL` | Optional. Leave unset: production links use the primary domain and deploy previews link to themselves. |

Redeploy after adding them.

## Sending a newsletter

Every A&T email uses the approved design in `emails/newsletter-template.html`. Build each issue from a copy of it, editing only the parts marked EDIT. The subscription confirmation email (`netlify/lib/newsletter.mjs`) uses the same header and footer.

In Resend, go to **Broadcasts → Create broadcast**, choose the "A&T Newsletter" segment and send from `news@aandtgroup.co.za`. Every broadcast must keep the template footer: the A&T postal address and the Unsubscribe link to `newsletter.html?status=unsubscribe&email={{{EMAIL}}}`. That A&T page (`/api/newsletter/unsubscribe`) only removes the reader from the A&T Newsletter segment, so LedgrFlow emails from the same Resend account are not affected. Send a test to yourself before sending to the segment.

## Publishing an issue on Insights

Every newsletter is also published on the website at `/insights/`.

1. Copy `insights/_template.html` to `insights/YYYY-MM-short-title.html` and fill in every part marked EDIT. Remove the `noindex` line.
2. Add a card for the issue at the top of `insights/index.html` (copy the commented example card). Remove the "Our first issue is on the way" block when the first issue goes live.
3. Add the page to `sitemap.xml`.
4. In the newsletter email, point each story's "Read more" link at the Insights page.

## Testing on a deploy preview

1. Subscribe with your own address from the footer and check that you see "Almost done…".
2. Open the confirmation email, follow the link and press **Confirm subscription**. You should land on "You are subscribed".
3. Check that the contact appears in the "A&T Newsletter" segment in Resend.
4. Send a test broadcast to yourself and check that unsubscribe works.
5. If anything fails, the function logs in Netlify (**Logs → Functions**) show the Resend error.
