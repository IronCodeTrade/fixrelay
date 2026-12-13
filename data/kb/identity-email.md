# Nimbus Identity & Email — Troubleshooting Guide

### Issue: SAML single sign-on redirect loop
FixID: KB-SSO-SKEW
Symptoms: sso saml login redirect loop keeps redirecting sign in okta azure identity provider assertion expired
Cause: the identity provider's clock is ahead of or behind Nimbus by more than 3 minutes, so assertions are rejected as expired and the user is sent back to log in.
Fix: Sync the identity provider's server clock with NTP, or raise "Allowed clock skew" to 5 minutes in Settings > Security > SSO, then clear browser cookies for nimbus.app.

### Issue: Payment receipts land in the spam folder
FixID: KB-EMAIL-DKIM
Symptoms: receipts emails spam junk folder not delivered email receipt deliverability domain
Cause: receipts are sent from the customer's own domain without DKIM and SPF records, so mail providers mark them as spam.
Fix: In Settings > Email > Sending domain, copy the DKIM CNAME records and the SPF include:spf.nimbus.app into the domain's DNS, then click "Verify domain".

### Issue: Two-factor codes not received by SMS
FixID: KB-2FA-SMS
Symptoms: two factor 2fa sms code not received phone
Cause: Some carriers block short-code SMS.
Fix: Switch the user to an authenticator app or e-mail codes in Profile > Security, and check the phone number format (+country code).

### Issue: User invited to the team cannot see invoices
FixID: KB-ROLE-PERMS
Symptoms: team member invite permission cannot see invoices role access
Cause: The invited user has the Developer role, which hides billing.
Fix: Change the role to Billing admin in Settings > Team.

### Issue: Password reset email never arrives
FixID: KB-RESET-EMAIL
Symptoms: password reset email not arriving forgot login
Cause: The address is on the suppression list after an earlier bounce.
Fix: Remove it in Settings > Email > Suppression list and send the reset again.

### Issue: Customer portal link expired
FixID: KB-PORTAL-LINK
Symptoms: customer portal link expired session manage subscription
Cause: Portal sessions expire after 24 hours.
Fix: Create a new portal session from Customer > Send portal link, or enable long-lived links.

### Issue: Account locked after failed logins
FixID: KB-ACCOUNT-LOCK
Symptoms: account locked failed login attempts blocked
Cause: Ten failed attempts lock the account for 30 minutes.
Fix: Wait 30 minutes or have an owner unlock it in Settings > Team > the user > Unlock.

### Issue: Audit log export is empty
FixID: KB-AUDIT-EXPORT
Symptoms: audit log export empty csv download
Cause: The export uses the account time zone and the selected range had no events in it.
Fix: Widen the date range in Settings > Security > Audit log and export again.
