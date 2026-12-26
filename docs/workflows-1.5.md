# FairMailer 1.5 sandbox walkthrough

Install [the current version in a sandbox](https://test.salesforce.com/packaging/installPackage.apexp?p0=04tgK000000lIntQAE). Assign FairMailer Admin to the evaluator, review field access and connect a test key for transactional checks. Salesforce native sequences can still deliver real mail, so use only controlled addresses.

## Choose the right channel

| Task | Start here | Delivery |
| --- | --- | --- |
| Receipt for an individual gift | Automations → NPSP or Agentforce Nonprofit | Transactional API |
| One annual statement per account | Annual household statement → Bulk Send | Transactional API |
| Contract reminders | Automations → Contract renewal · 60, 30 and 7 days | Transactional API |
| Expected placement notice | Bulk Send → Match a job by skill and location | Transactional API |
| Fundraising appeal or promotional job alert | Sales follow-up & campaigns → FairMailer Marketing | [Separate approval and credentials](../campaign-service/README.md), up to 50,000 per broadcast |

## Review a batch

Pick a list view or an ungrouped report by name, a Campaign, the contact roles of an Opportunity, or paste record IDs. Choose one source. A report needs a column that links to the chosen object, such as its name. A report can supply up to 2,000 records and a list view up to 10,000. Conditions are combined with AND. **Save this audience** stores the filters, not the people. Everyone who sends can use it. Select Contact.Email or Lead.Email when targeting Campaign Members. Use separate runs for each type.

A standard opt-out field on the recipient relationship excludes opt-outs. A mapped consent checkbox must be true. Where no readable standard opt-out field is available, maintain a positive consent checkbox that includes current suppression rules. Review the actual recipient and consent mappings with the data owner. Only 25 sample rows are shown. When a selection or address changes, preview again.

A run can hold up to 50,000 records. Up to 2,000 records are confirmed one by one. A larger run is confirmed by its filters and size, sends in groups in the background, and checks consent again before each group. Watch the progress or stop it on the same page. Records that start to match during a run can be included, so keep the filters stable. Use mutually exclusive groups for separate runs. Record the run name before submission. Inspect Activity and the provider log before retrying a timeout. A new run name represents a new submission. Hourly sync follows queued pages. Enable it under a user with API read access and access to the target records. Monitor Async Apex Jobs for errors.

## Verify one household

1. Set FairMailer statement email and FairMailer statement consent on a test Account. Make sure the account recipient is authorized to see every included gift.
2. Select won Opportunities reconciled by CloseDate and Amount or paid GiftTransactions reconciled by TransactionDate and CurrentAmount. Only use a calendar year and a single currency. Mark eligible Opportunities with FairMailer approved gift. On GiftTransaction, map the equivalent custom approval checkbox.
3. Sync the Annual household statement design with its original slug. Open Bulk Send, select that template and review the Account address, ledger, year and checkbox. Supply organization, EIN, currency and the approved acknowledgment text.
4. Verify two approved gifts, one unapproved gift and one gift from a different year. The preview should include only the two approved gifts in the selected year. Split selections above 3,000 qualifying gifts. Do not use this summary for unreconciled payments, soft credits, installments or adjustments.
5. Live delivery sync writes FairMailer acknowledgment status and date on Account for annual-household-statement and Opportunity for npsp-donation-receipt. The date is the observation date. Test statuses do not update donor records. Reconcile with Activity. Package-specific gift records and native NPSP acknowledgment fields require a separate mapping.

## Verify contract timing

Use an Activated Contract with CustomerSigned.Email and EndDate. Sync the renewal series template. Debug the draft before activation. Inspect all three scheduled paths, event keys, opt-out decisions and the signer address. Test changing EndDate, cancelling and renewing. Add a renewal exclusion if your original contract stays Activated. Deactivation alone does not recall messages already submitted.

## Verify recruiter follow-up

Exact skill and location comparisons use the specified job and candidate fields. For promotional alerts, curate an active Campaign of opted-in Contacts or Leads in Salesforce. Choose FairMailer Marketing, a saved design with plain text and a postal footer. For the alternative native channel, configure a Salesforce unsubscribe service first. Enter a direct job URL with an HTTPS path and no query parameters. Leave the day 14 task off.

The View job link carries a random fm_ref. Configure the recruiting portal to remove the parameter from the visible URL, exclude it from analytics and logs, and send a server-side callback only on confirmed interest. Do not trigger on link previews or crawlers. Use an authenticated integration identity that can access the enrollment, recipient and Campaign and create Tasks. Keep Salesforce credentials off the browser.

```http
POST /services/apexrest/fairmailer/job-interest
Content-Type: application/json
Authorization: Bearer <integration-access-token>

{"reference":"<fm_ref>"}
```

Check the resulting Task on the Lead or Contact and verify the sequence owner is the assignee. Repeat the same event and check that no second Task appears. Confirmed interest completes the sequence. Expired, stopped or opted-out enrollments do not qualify. The endpoint accepts enrollments created in the last 30 days.

## Reproduce verification

```sh
npm run typecheck:builder
npm run test:builder
PW_CHANNEL=chrome npm run qa:studio
npm run deploy:validate -- --target-org my-qa
npm run qa:flows -- my-qa --available
```

The last command compares generated metadata for every recipe, then validates XML against installed schemas and the temporary Invoice, Appointment and Placement fixtures. Run the strict version without --available when all managed schemas are present.

## Verification record for build 1.5.0.1

- Salesforce built the beta with 89% Apex coverage. Installation and permission assignment succeeded in a fresh Developer scratch org.
- The final source validation passed 53 Apex tests. The volume regression added after packaging used 2,000 synthetic Contacts, 40 mock HTTP responses and 2,000 activity logs. It does not measure external delivery or peak throughput.
- All 24 Apex definitions matched XML. Salesforce accepted 20 drafts including temporary Invoice, Appointment and Placement objects. Two Quote drafts, the NPSP Payment draft and GiftTransaction draft still require the corresponding org features.
- Chrome passed the simulated Studio checks and a live Lightning Lead lookup with desktop and mobile merge previews. A disposable Lead Flow excluded opted-out and missing addresses and was deactivated afterward. A tabular report and a list view returned the same two eligible test Leads.
- The tests did not send live customer emails, exercise an external recruiting portal or validate a 50,000-recipient campaign.
