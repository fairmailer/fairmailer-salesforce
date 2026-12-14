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

## Switching from SendGrid

For a [SendGrid dynamic template](https://www.twilio.com/docs/sendgrid/api-reference/mail-send/mail-send), inventory the variables in each personalization. Recreate the design in Studio, map each value to an accessible field or JSON override, then compare the rendered messages with sample records. Test duplicate events and missing fields before switching the Flow. Enable one delivery path per event to avoid duplicate mail.

[Flow setup and Apex example](../README.md) · [Integration overview](https://fairmailer.com/integrations/salesforce)
