# Salesforce native email vs FairMailer vs SendGrid

For an order confirmation, first decide where to manage the template, which system may receive customer data and how to track a failed send.

| Decision | Salesforce native email | FairMailer for Salesforce | SendGrid Mail Send API |
| --- | --- | --- | --- |
| How to send | Salesforce Send Email action or Apex Messaging | Install the source and use Send Transactional Email or its Apex method | Call the v3 Mail Send endpoint through an integration |
| How to personalize | Salesforce email templates and merge fields | Visual builder, template slug and record ID, or explicit JSON variables | Dynamic template ID and dynamic_template_data |
| Good fit | Keep delivery in Salesforce when native capabilities and quotas fit | Design in Salesforce and track external sends by FairMailer email ID | Reuse existing SendGrid templates and delivery infrastructure |

## How does the 5,000-address limit work?

[Salesforce documents](https://help.salesforce.com/s/articleView?id=000004727&language=en_US&type=1) a daily limit of 5,000 external addresses for single emails sent via API or Apex in licensed orgs. Check your edition and sending method. This is not a universal limit on every Flow.

FairMailer submits an HTTP request to an external provider. It does not increase the native allowance. Salesforce callout, execution and asynchronous limits still apply, along with [FairMailer quotas](https://fairmailer.com/pricing). Check both peak event rates and monthly totals. At 6,000 one-recipient confirmations per day for 30 days, budget for 180,000 messages before retries or copies.

## Check capacity before a send

Read the [Salesforce REST limits resource](https://developer.salesforce.com/docs/platform/api-rest/guide/resources-limits.html) from an authenticated Salesforce CLI session. Replace the alias with your sandbox alias. This read-only command needs no API key from FairMailer.

```sh
sf api request rest /services/data/v62.0/limits --target-org my-sandbox
```

| Planned delivery | Value to check |
| --- | --- |
| Apex single email to external addresses | `SingleEmail.Remaining` |
| Flow email alert | `DailyWorkflowEmails.Remaining` and the applicable external single email allowance |
| List Email | `MassEmail.Remaining` |

For 80 orders with one buyer and one external CC each, count 160 addresses. A balance of 120 covers 60 complete orders. Save the remaining 20 as pending before the sending transaction, then reconcile accepted sends before retrying. The balance can change while other jobs run. For another batch size, use the [Salesforce email limits calculator](https://fairmailer.com/salesforce/email-limits#calculator). Enter counts only. Keep recipient addresses and credentials in Salesforce.

## Evaluating a change from MassMailer

[Download the Salesforce email provider evaluation worksheet](email-provider-evaluation.csv) to compare the current system with a candidate in ten scenarios. Use synthetic records and mock the send action. No live campaign or account is required. The prices and volumes are test inputs.

For each system, record Pass, Fail, Untested or Out of scope. Agree on required controls before running the tests. An untested opt-out, attachment or duplicate-send control should block a live pilot if it applies to the workflow. Keep customer records and provider credentials out of the worksheet. Compare costs only after checking the required controls.

Compare one real workflow in a sandbox before switching. Try a duplicate event, a recipient who opted out of marketing and a simulated delivery failure. Decide who owns suppression history and how your team will find prior delivery records. Keep only one live trigger for each event.

Separate the base subscription, sender and reporting licenses, onboarding and sandbox charges. The [FairMailer comparison of MassMailer alternatives](https://fairmailer.com/compare/massmailer#alternatives) covers four options and includes a USD quote calculator. Verify that a proposed replacement supports your reporting and journey requirements before comparing prices.

For attachment workflows, run the [quote approval sandbox lab](quote-flow-sandbox.md). It includes ten dry-run cases for stale versions, duplicate attempts and file size boundaries.

## Switching from SendGrid

For a [SendGrid dynamic template](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send), inventory the variables in each personalization. Recreate the design in Studio, map each value to an accessible field or JSON override, then compare the rendered messages with sample records. Test duplicate events and missing fields before switching the Flow. Enable one delivery path per event to avoid duplicate mail.

[Flow setup and Apex example](../README.md) · [Integration overview](https://fairmailer.com/integrations/salesforce)
