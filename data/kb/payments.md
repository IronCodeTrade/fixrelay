# Nimbus Payments — Troubleshooting Guide

Nimbus is a subscription-billing and payments platform for SaaS companies. This guide is the tier-1 knowledge base for payment problems.

### Issue: EU card checkout fails at the 3-D Secure verification step
FixID: KB-3DS-WINDOW
Symptoms: checkout card payment fails verification 3ds secure challenge timeout bank popup europe eu issuer sca
Cause: Nimbus waits 60 seconds for the issuer's 3-D Secure challenge. Several EU issuers take longer under PSD2 SCA, so the payment times out.
Fix: In Dashboard > Settings > Payments > Strong Customer Authentication, raise "Challenge window" to 120 seconds and enable "Retry challenge once". Ask the customer to retry the payment.

### Issue: Duplicate charge after a card network retry
FixID: KB-DUPRETRY
Symptoms: charged twice double charged this month duplicate payment card retry
Cause: when the card network times out, the gateway may retry and capture twice. The second capture is voided automatically within 24 hours.
Fix: Tell the customer the second charge is a pending authorisation that disappears within 24 hours. No action needed.

### Issue: VAT is missing on invoices for EU business customers
FixID: KB-VAT-REVERSE
Symptoms: vat missing tax invoice eu business b2b reverse charge vat number
Cause: the customer's VAT ID was not saved, so Nimbus treats them as a consumer and the reverse-charge note is not printed.
Fix: Add the customer's VAT ID under Customer > Tax details, tick "Business customer", enable "EU reverse charge" in Settings > Tax, then re-issue the invoice.

### Issue: Refund stuck in "pending" for more than 10 days
FixID: KB-REFUND-PENDING
Symptoms: refund pending stuck days bank not received
Cause: Refunds to cards closed by the bank cannot be returned automatically.
Fix: Open Billing > Refunds > the refund, click "Return by bank transfer", and collect the customer's IBAN through the secure form.

### Issue: Apple Pay button does not appear at checkout
FixID: KB-APPLEPAY-DOMAIN
Symptoms: apple pay button missing checkout safari wallet
Cause: The checkout domain is not verified with Apple.
Fix: Download the domain association file from Settings > Payments > Wallets, host it at /.well-known/apple-developer-merchantid-domain-association and click Verify.

### Issue: Currency shown wrong on hosted checkout
FixID: KB-CURRENCY-LOCALE
Symptoms: currency wrong checkout price usd eur locale
Cause: The price list has no price in the visitor's currency, so the default currency is shown.
Fix: Add a price for each currency under Products > Prices, or turn on "Automatic currency conversion".

### Issue: SEPA Direct Debit payments fail with "mandate missing"
FixID: KB-SEPA-MANDATE
Symptoms: sepa direct debit mandate missing failed iban
Cause: The mandate was not accepted before the first charge.
Fix: Send the mandate link from Customer > Payment methods > SEPA > Request mandate and retry after acceptance.

### Issue: Coupon code not accepted
FixID: KB-COUPON-EXPIRED
Symptoms: coupon code discount not accepted invalid promo
Cause: The coupon is expired, limited to other plans, or has reached its redemption limit.
Fix: Check Products > Coupons > the coupon: extend the end date, add the plan to "Applies to" or raise the redemption limit.

### Issue: Payout to bank account delayed
FixID: KB-PAYOUT-HOLD
Symptoms: payout delayed bank transfer balance hold
Cause: New accounts have a 7-day rolling payout hold, and payouts pause when the bank details changed.
Fix: Explain the hold period; if the bank details changed, confirm them in Settings > Payouts > Verify.
