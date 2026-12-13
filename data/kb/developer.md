# Nimbus Developer Platform — Troubleshooting Guide

### Issue: Webhooks rejected with "signature mismatch"
FixID: KB-WEBHOOK-SECRET
Symptoms: webhook signature mismatch invalid signature rejected 400 endpoint secret rotated rotation
Cause: after a signing secret is rotated, the receiving server still verifies with the old secret.
Fix: Copy the new signing secret from Developers > Webhooks > Endpoint > Reveal secret, update the server's NIMBUS_WEBHOOK_SECRET, and during the 24-hour overlap accept both the old and new secrets. Then use "Resend failed events".

### Issue: HTTP 429 Too Many Requests during bulk sync
FixID: KB-API-BATCH
Symptoms: 429 too many requests rate limit api bulk sync throttled import customers
Cause: the REST API allows 100 requests per second per key. Bulk syncs that send one request per record exceed it.
Fix: Switch to the batch endpoint POST /v2/batch (up to 500 records per call) and honour the Retry-After header with exponential back-off.

### Issue: CSV import shifts dates by one day
FixID: KB-CSV-TZ
Symptoms: csv import dates shifted one day earlier wrong date timezone upload spreadsheet
Cause: dates without a time are read as midnight UTC and then shown in the account's local time zone.
Fix: In Import > Advanced, set "Date column time zone" to the account time zone (or add T12:00 to dates) and run the import again.

### Issue: API returns 401 Unauthorized
FixID: KB-API-KEY-MODE
Symptoms: 401 unauthorized api key invalid live test mode
Cause: A test-mode key is used against live data, or the key was rolled.
Fix: Use the key that matches the mode (sk_live_ vs sk_test_) from Developers > API keys; roll and redeploy if leaked.

### Issue: Idempotency conflict error 409
FixID: KB-IDEMPOTENCY
Symptoms: 409 conflict idempotency key reused different parameters
Cause: The same Idempotency-Key was sent with different request parameters.
Fix: Generate a fresh UUID per logical operation and reuse it only for retries of the identical request.

### Issue: Webhook events arrive out of order
FixID: KB-WEBHOOK-ORDER
Symptoms: webhook events order out of sequence older newer
Cause: Delivery order is not guaranteed.
Fix: Use the event's created timestamp and fetch the latest object state from the API before acting.

### Issue: Sandbox data reset unexpectedly
FixID: KB-SANDBOX-RESET
Symptoms: sandbox test data deleted reset missing
Cause: Sandboxes inactive for 90 days are reset.
Fix: Re-seed with the sample-data script from Developers > Sandbox, or keep the sandbox active with a weekly API call.

### Issue: SDK throws "unsupported Node version"
FixID: KB-SDK-NODE
Symptoms: sdk error node version unsupported install npm
Cause: The Nimbus SDK 5.x needs Node.js 20 or newer.
Fix: Upgrade Node.js to 20 LTS or pin @nimbus/sdk to 4.x.

### Issue: Pagination returns duplicate records
FixID: KB-PAGINATION
Symptoms: pagination duplicate records list cursor page
Cause: Offset pagination shifts when new records are created during the export.
Fix: Use cursor pagination with starting_after=<last id> instead of page numbers.
