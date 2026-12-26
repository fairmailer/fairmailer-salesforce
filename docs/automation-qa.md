# Salesforce automation QA

The promoted v1.5.0 release (`04tgK000000jjFVQAY`, `1.5.0.2`) was built with 89% Apex coverage. Use the [QA commands](../README.md#automation-qa) to repeat the checks. All CRM data in these checks is synthetic.

| Workflow | Automated checks | Verify in the target org |
| --- | --- | --- |
| Lead inquiry | Lead merge preview in Lightning, Flow conditions, sender and template guards | Existing auto-response rules |
| Sales follow-up | Day 0, 3 and 7 sends, day 14 task, stop on logged reply or opt-out | Inbound email capture, sender limits |
| Support | New, working and closed Case definitions, fallback address and threading token | Reply routing to the original Case |
| Customer onboarding | Closed-won primary role lookup, contact welcome and account owner handoff | Primary role and object access |
| Order | Activation definition, product rows, escaping, attachments and record isolation | Hosted API deployment and totals |
| Quote | Ready and expiration definitions, linked PDF selection | Approved documents and Quote access |
| Invoice | Payment receipt and reminder definitions, field mapping | Billing schema, statuses and time zone |
| Appointments | Custom appointment, Event and ServiceAppointment definitions | Scheduling provider links and cancellations |
| Contract | Renewal definitions at 30, 14, 7 and 1 days | Date changes, signer and renewal exclusions |
| Campaign | Audience review, consent, duplicate enrollment, segmentation, A/B, unsubscribe handler | Inbound service, permission scope and consent evidence |

All 24 definitions matched between Apex and XML. Salesforce validated 22 drafts including both Quote recipes, the 60/30/7 series and temporary Invoice, Appointment and Placement schemas. The scratch org lacked GiftTransaction and npe01__OppPayment__c. Apex and downloaded XML were compared before deployment. This checks configuration, including scheduled paths. It does not simulate the passage of calendar days.

The local browser suite uses a simulated Lightning bridge to exercise draft review, activation, deactivation, retry and sequences. The live browser suite opens Lightning and previews real Salesforce records in a scratch org. Campaign review selected one of four synthetic contacts and submitted no enrollment. Apex tests use HTTP mocks for provider responses. The local Rust suite runs separately against DynamoDB Local.

A live asynchronous Lead Flow processed three records. Only the eligible Lead reached the unsynced template guard. The test verified deactivation afterward. The upgrade from 1.4.0.1 preserved the template ID, subject and body. All 62 local Apex tests passed after upgrade. The source validation ran 57 specified Apex tests. All 22 builder and eight gateway tests passed.

## Marketing volume checks on December 22, 2026

The [volume fixture](../builder/qa/volume/README.md) ran against a pre-release source deployment in a separate scratch org. Salesforce completed 250 preparation scopes and 2,000 dispatch scopes with no job errors. All 50,000 enrollments were simulated. A separate gateway test submitted 50,000 synthetic messages and replayed one batch in about 480 seconds. The installed 1.5.0.2 upgrade opened the review in Lightning, simulated two contacts and submitted one restricted SES simulator message. Both Salesforce and the gateway recorded provider acceptance. The temporary simulator credential was revoked. No customer mailing was performed.

See [marketing operations](../campaign-service/README.md) for daily limits, consent checks and unsubscribe scope. Multi-day delivery, inbox placement and actual customer configurations still require monitoring.

## Upgrade check

1. Install an earlier release (e.g. `0.2.0` or `0.3.0`) in an empty scratch org with Quotes enabled. Create a Lead template with a unique slug. Record its ID, subject and target object.
2. Install v1.5.0 (`04tgK000000jjFVQAY`) over the earlier release in that org. Query the same slug and compare all three values.
3. Assign `FairMailer_Admin_Full` (or `FairMailer_Admin`). Run the live fixture and browser check, then run `sf apex run test -o my-qa -l RunLocalTests --code-coverage --result-format human -w 12`.

## Before live use

Authenticate the per-user Salesforce connection in the destination org. Confirm that Studio creates, activates and deactivates a controlled draft using that identity. Verify the FairMailer Test key and API version before attempting hosted product emails. Verify delivery, Email-to-Case routing and unsubscribe processing using approved test mailboxes. Salesforce-native sequences can deliver real email independently of the FairMailer Test key.
