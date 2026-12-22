# Connect your own email

Laurels sends sale emails (after a Stripe purchase), **Ask by email** requests, reminders, thank-you emails and team invites. By default they go through the server's sender, within a monthly limit. Connect your own sender to send without a limit, from your own domain.

Open your project → **Connections** → **Connect your own email**, then **Send a test email** to check it works.

## Resend

1. At [resend.com](https://resend.com), add and verify your domain (Resend shows the DNS records to add).
2. Create an API key. Sending access is enough.
3. In Laurels, choose **Resend**, and enter a from address on your verified domain (like `hello@your-domain.com`) and the API key (it starts with `re_`).

## Amazon SES

1. In Amazon SES, in the region you want (like `eu-west-1`), verify your domain as an identity (SES shows the DNS records to add).
2. New SES accounts start in the sandbox, where they can only send to verified addresses. Request production access before sending to customers.
3. In IAM, create a user with a policy allowing `ses:SendEmail`, and create an access key for it.
4. In Laurels, choose **Amazon SES**, and enter the from address, the region's code, and the access key ID and secret.

## Good to know

- The sender name in emails is your project's name (or the name you set in **Sale emails**); the address is the from address you enter here.
- To change only the from address or the region, leave the key empty: the saved one is kept.
- Disconnecting goes back to the server's sender, within its monthly limit.
- Every request email has an unsubscribe link, and people who already left a testimonial aren't asked again.
