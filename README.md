# FairMailer for Salesforce

**Open-source transactional email integration for Salesforce Flow and Apex.** Design responsive emails in a drag-and-drop editor, personalize them with Salesforce fields and send them through the FairMailer Email API.

[1-Click Install](#1-click-install-unlocked-package) · [CLI & Source Install](#install-from-source-via-salesforce-cli) · [Automation workspace](#automation-workspace) · [Flow example](#use-templates-in-salesforce-flow) · [Apex example](#send-email-from-apex) · [Compare delivery options](docs/delivery-options.md) · [FairMailer for Salesforce](https://fairmailer.com/integrations/salesforce)

**Unlocked Package (2GP) v1.7.0 (`04tgK000000mj7hQAA`)** · MIT license · Install directly in Sandbox or Production without cloning Git (no Quotes prerequisite required). Includes the visual email builder, 24 starter Flows (including Nonprofit NPSP, Agentforce Nonprofit, and Staffing ATS), 10 starter templates, Custom Object & Campaign Bulk Send (up to 2,000 records/run via `POST /v1/emails/batch` with parent opt-out checks, `=`/`!=`/`>`/`>=`/`<`/`<=` filters, and Brand Kit EIN), 3-level merge lookups (`{{Object.Parent.Grandparent.Field}}`), record Quick Actions, and automatic hourly delivery & bounce sync with CSV export (up to 2,000 issues). Open-source (not yet on AppExchange). The standalone builder uses sample data and needs no API key. Transactional API sends require a FairMailer workspace.

[![Order confirmation in the visual email editor with Salesforce merge fields](docs/studio.png)](https://fairmailer.com/integrations/salesforce)

[Try the live demo](https://fairmailer.com/integrations/salesforce/demo) · It opens on a filled order confirmation. Edit it, inspect merge fields and preview desktop and phone layouts. No signup, and no email is sent.

## What is included

- **FairMailer Lightning App** (`FairMailer`) with an **Email Templates** tab (`FairMailer_Templates`).
- **Visual Email Template Studio**: a ReactJS + TypeScript drag-and-drop email builder hosted in a Visualforce `<iframe>` (`FairMailerTemplateBuilder.page`) and wrapped by a native LWC shell (`fairMailerTemplateStudio`) with strict origin-checked + token-verified `postMessage`.
  - 12 transactional email blocks (Header, Heading, Text, Outlook-safe VML CTA Button, Image, 2-Column Responsive Layout, Order/Invoice Summary Table, Callout / OTP Code box, Divider, Spacer, Custom HTML, Footer).
  - Live **Salesforce Merge Field Picker** (`{{Contact.FirstName}}`, `{{Order.TotalAmount}}`, up to 3-level parent lookups like `{{npe01__OppPayment__c.npe01__Opportunity__r.npsp__Primary_Contact__r.Email}}`) plus unlimited Custom Object search across managed/namespaced schemas (`npe01__`, `npsp__`, `GiftTransaction`, `TR1__`, etc.).
  - 16 built-in Salesforce starter templates: six with pictures (Merry Christmas, Happy New Year, Warm Welcome, Monthly Newsletter, Event Invitation, Happy Birthday) and ten for records (Order Confirmation, Payment Receipt, Welcome Onboarding, Case Status Update, Verification / OTP Code, Nonprofit NPSP Donation Receipt, Agentforce Nonprofit Gift Receipt, Year-End 501(c)(3) Tax Statement, Annual household statement, Staffing & Recruiting Job Redeployment Alert) — auto-prioritized by detected org profile (NPSP, Agentforce Nonprofit, Staffing ATS, or B2B).
  - Click any heading, text, button or callout and type in place. Changes save by themselves as a draft. A template that Flows, sequences or campaigns already use stays exactly as it is until you choose **Publish**.
  - **Data** sets what people see when a Salesforce field is empty, or stops the email when the field is required. Flows, bulk sends, sequences and campaigns all follow it.
  - Desktop and phone previews side by side with sample data, a real record, long values, missing values and dark mode, plus the compiled HTML and plain text.
  - **Publish** lists what still needs attention, with a Fix button for each. The last 20 published versions stay in **Version history**.
  - A **Products** block lists the products of an Order, Quote or Opportunity, and **Turn into blocks** makes imported HTML editable.
  - 1-click **Send test**, and 2-way sync with FairMailer Hosted Templates.
- **Template import**: bring Salesforce Classic and Lightning email templates, or an HTML file exported from Mailchimp, into Studio as drafts. Merge fields are converted, and Studio lists what to replace by hand. Visualforce templates are not supported.
- **Bulk Send from any Custom Object (`FairMailerBulkSend`)**: query up to 50,000 records on any Standard or Custom/Namespaced SObject (`npe01__OppPayment__c`, `GiftTransaction`, `Placement__c`, etc.), automatically filter email opt-outs, preview eligible recipients, and dispatch in 50:1 API batches.
- **Custom Object (`FairMailer_Template__c`)**: stores visual design JSON, compiled email-safe HTML/Text, detected variables, empty-field rules, and sync status. `FairMailer_Template_Version__c` keeps the draft and earlier versions of each template.
- **Salesforce Flow Action (`Send Transactional Email`)**: sends inline emails or synced FairMailer Hosted Templates (`templateSlug`), with bulkified SOQL record merge resolution (`recordId`, 1 query per SObjectType), 50-message `POST /v1/emails/batch` packing for multi-record runs, `variablesJson` overrides, `cc`/`bcc`, `scheduledAt`, `tagsJson`, exact per-record `Idempotency-Key`, and automatic `Queueable` overflow.
- **Automatic Delivery & Bounce Sync (`FairMailerStatusSync`)**: 1-click **Refresh statuses** and optional **Refresh every hour** (`Schedulable` + `Queueable`) that updates `FairMailer_Activity__c` delivery/bounce states in bulk via `GET /v1/emails`, plus **Export issues to CSV** for hard-bounced paper follow-up.
- **Encrypted key storage**: your FairMailer API key is stored encrypted in a Salesforce **External Credential** (`FairMailer`).

---

## Salesforce 1.5 workflows

[Try the 1.5 workflow guide](docs/workflows-1.5.md) for reviewed audiences, annual household statements, the 60/30/7 reminder series and confirmed job interest. See the [campaign setup and limits](campaign-service/README.md) for FairMailer Marketing. Each approved broadcast processes up to 50,000 opted-in Campaign Members across multiple daily allocations.

## Automation workspace

Included in the released v1.7.0 Unlocked Package (`04tgK000000mj7hQAA`) and the [source install](#install-from-source-via-salesforce-cli) (no Quotes prerequisite required).

[![Starter automations in Email Templates](docs/automation-workspace.png)](https://fairmailer.com/integrations/salesforce#use-cases)

### Build a draft

1. Open **FairMailer → Email Templates**. Choose **Brand** to set the company name, HTTPS logo, accent color and footer for new automation designs. This is shared across the org. Existing designs stay unchanged.
2. Select a [starter workflow](https://fairmailer.com/integrations/salesforce#use-cases) or choose **Custom automation**. Check the object, recipient field, trigger, sender and unique template slug. For an invoice, map your billing address field, due date, status and optional amount to your own schema. For appointments choose a custom object, Event with a Contact, or ServiceAppointment where available. Use per-record HTTPS links from your scheduling provider for confirmation and rescheduling. Choose readable fields from the suggestions and check merge tokens after changing objects. The Opportunity starter uses the primary contact role. The quote example requires Quotes.
3. Choose **Design the email**, review merge fields, preview with a controlled record and publish. Edits wait as a draft until you publish them, so running Flows keep sending the live version. Generated Flows skip unsynced templates and log `template_not_synced`. After syncing, return to **Automations** and choose **Continue**.
4. Choose **Check Flow** or **Create draft in Salesforce**. The latter requires the admin connection below. Inspect and debug the draft in Flow Builder. Check the version and sending key in Studio before confirming **Activate Flow**. To stop future triggers, review the active version and choose **Deactivate Flow**. Review already scheduled actions separately. If a request times out, check the latest status first.
5. Drafts skip null addresses. Lead, Contact and primary Opportunity recipients also check the standard email opt-out flag. Cases fall back to SuppliedEmail. In Flow Builder review other eligibility checks, existing auto-response rules and fault paths. Closing a Case includes ClosedDate in the event key. Review keys for other repeat events. Check any scheduled path after a date change or cancellation. Test with controlled records and a Test key before authorizing live delivery.

### Direct Flow setup

The optional admin connection uses the [Salesforce API from Apex](https://developer.salesforce.com/docs/platform/lwc/guide/data-api-calls-apex.html). Set up a Salesforce OAuth provider for the same org and a per-user External Credential with API, identity and refresh access. Grant its principal only to authorized admins. Create a Named Credential named `FairMailer_Salesforce` pointing to the org’s HTTPS My Domain URL, without any API path. Enable callouts and authenticate as the current admin. Users need FairMailer Admin, API access and Manage Flow. The app checks the returned org and user IDs before calling Tooling API. Do not use the FairMailer email API key for this connection.

Studio checks for the generated Flow name before creating a draft. Reusing the same configuration retrieves that version. If the signature differs or another version is active, review the Flow in Salesforce Setup. Only activate after checking the actual draft and testing the trigger. Salesforce permissions, email sender and synced template access must also work for the users running the automation.

Alternatively choose **Download draft Flow**, put the XML in `force-app/main/default/flows/` and validate with `sf project deploy start --dry-run -d force-app/main/default/flows -o my-sandbox`. Use one installation method per workflow to avoid duplicate triggers.

### Activity and retries

Expand **Email activity** to review up to 100 recent accessible requests, filter issues and check delivery. New generated Flows supply a recipient field path for retries. For eligible transient errors the activity stores the generated event identifier, field path, sender, optional routing address and request digest. It does not store the recipient or body. Check the delivery log before retrying. The original actor can confirm a retry within 23 hours, inside the 24-hour idempotency window. Changes to the record, template or resolved payload can block the attempt. Accepted and permanently rejected requests are excluded.

For Cases, enable [Lightning threading](https://help.salesforce.com/s/articleView?id=sf.support_email_to_case_threading.htm&language=en_US&type=5) and enter the support address connected to Email-to-Case in the starter or record composer. The Flow input is `caseReplyTo`. This sets Reply-To and appends Salesforce’s threading token to the subject. Hosted sends use the locally synced subject. Confirm a reply appears on the correct Case in a test org before enabling live traffic.

### Delivery health

Select the connection status in the header, or **Delivery health** on Activity. The page checks the key, sender domains, monthly quota, the last seven days, hourly delivery updates and tracking setup. Each person can turn on:

- **Notify me when emails fail or bounces rise.** Salesforce bell and mobile notifications for Flow, Apex and bulk failures, at most one an hour. Bounce alerts need hourly delivery updates, at least five bounces and a 5% bounce rate over seven days. They arrive at most once a day. Logged requests need a record ID.
- **Email me a summary every Monday.** Sent by Salesforce at 8:00 in the time zone of the person who first turned it on. It uses no FairMailer quota. People with View All Data see org totals. Others see their own emails.

### Send from a record

An admin can add **FairMailer Email Activity** to a Lightning record page or add **FairMailer Email** to the Salesforce Mobile and Lightning Experience Actions section of a Contact, Lead, Account, Case, Opportunity, Order or Contract layout. Quote Flows and merge fields are available in orgs with Quotes enabled. Review access with the **FairMailer Send** or **FairMailer Admin** permission set and approved credential principal access.

- Select **New email**, review the recipient and sender, then choose a synced template or write a formatted message with your Salesforce signature. Add up to 10 Cc addresses, or pick people from the opportunity or account. Choose **Log on another record** to show the email on a different record. You can schedule up to 72 hours ahead. Review the confirmation before sending.
- Attach up to 5 linked Salesforce Files, or upload new ones. Inline messages and hosted templates can include a PDF summary and 1–50 accessible product lines from an Order, Quote or Opportunity. Hosted PDF summaries use the synced Salesforce plain text copy. Deploy the API with structured `line_items` support before using product rows in hosted emails. The combined attachment limit is 1,572,864 bytes. Messages over 700,000 bytes send in the background. In Flow, pass several file version IDs separated by commas. The Flow inputs are `fileVersionId`, `attachPdf` and `includeItems`. Add them explicitly to the action when needed. For a Quote, `latestQuotePdf` selects the most recently modified linked PDF instead of a specific version. Only enable it if every linked PDF is approved for customer delivery.
- When permissions permit, accepted requests create a completed Task on the record timeline for the queue or scheduling action. It contains no message body or recipient. An admin can turn on **Keep a copy of each email on its record** under Delivery health, which stores the recipient, subject and text of new emails in the private activity object. It is off by default. The component shows up to 30 accessible FairMailer activity entries for the record. Flow requests need a record ID and idempotency key. The private activity object stores delivery metadata and a hashed event key. By default it omits recipients, message bodies and file contents.
- Choose **Refresh status** to check delivery or bounce status. This requires API read access. Check the delivery log before retrying an uncertain send. An unchanged retry keeps its request ID while the editor stays open. **Resend template** starts a new request with the current design and record data. Review the address and select attachments again.

### Sales follow-up and campaigns

Choose the **native Salesforce** channel in **Email Templates → Sales follow-up & campaigns** for an individual Lead, Contact or a segment of an active Campaign. These sends use **Salesforce native email**, the initiating Salesforce user and Salesforce sending limits. The FairMailer API is for transactional email only. A FairMailer Test key does **not** disable native Salesforce delivery.

1. In Salesforce Setup, configure an active **Email Service** for the Apex class `FairMailerUnsubscribe`. Enable a service address that accepts recipient mail, test it and monitor inbound processing. Grant the sending admin access to the relevant people, Campaign Members, EmailMessage records and Tasks. Enable Enhanced Email and ensure inbound replies are logged and readable by that admin.
2. Populate **FairMailer opted-in email** on each Lead or Contact only after obtaining and recording consent for this purpose. Its value must match the recipient’s current address. An existing **Email Opt Out** overrides it. Keep consent evidence in your CRM. Do not populate this field from an unverified mailing list.
3. Publish templates in Studio for the selected audience. Without a FairMailer key, choose **Publish → Save it without FairMailer**. Include a plain text version. Choose a source record, optionally filter by Campaign Member status and set a unique run name. Reusing that name on the same source skips already enrolled addresses. An optional second first-email design assigns recipients deterministically to A or B. Choose only day 0 for a newsletter. Add day 3 and day 7 for a drip campaign and day 14 for a call task.
4. Select an active unsubscribe service address and enter a sender footer with postal address. **Review audience** counts eligible people and test groups in pages of up to 200. Review all selected templates before confirming. Starting a run schedules immediate batch processing plus an hourly job for that user. Review subsequent groups separately. Disable the job in Scheduled Jobs when no longer needed, after stopping pending runs.
5. Use **View performance** to inspect enrollment outcomes and Salesforce acceptances by group. Acceptance does not establish inbox delivery. **Stop run** stops up to 1,000 pending enrollments per confirmation. Repeat if more remain. Messages already submitted cannot be recalled.

The worker checks the current address, consent, opt-out, campaign status and responses before every step. It stops on accessible inbound EmailMessage records from that address since enrollment, including unrelated replies. Replies outside Salesforce are invisible to it. A change to a reviewed template blocks that send. Unsubscribe links open a prefilled email containing a random token. Sending the email opts the original record out if its address still matches and stops pending sequences for that address. Test with a controlled mailbox before live use.

### Optional AI drafts

An admin can configure a separate Salesforce Named Credential named `FairMailer_AI` at `https://api.openai.com` with bearer authentication via an External Credential. Restrict principal access to approved users. Keep secrets out of the repository, Studio and prompts. **Draft with AI** sends the entered brief to the OpenAI Responses API using `gpt-4.1-mini` with `store: false`. Provider charges and data handling terms apply. Use a generic brief without customer data. Review the subject and body before saving. Manual drafting works without this credential.

## Architecture

```text
Salesforce Lightning App ("FairMailer")
  └─ Tab: Email Templates (LWC: fairMailerTemplateStudio)
       ├─ Apex: FairMailerTemplateController / FairMailerSchemaService
       │    ├─ Custom Object: FairMailer_Template__c
       │    └─ FairMailerClient ──► Named Credential ("FairMailer" → https://fairmailer.com)
       │                               └─ External Credential (encrypted Bearer ApiKey)
       └─ Visualforce iframe (FairMailerTemplateBuilder.page)
            └─ Static Resource (FairMailerTemplateBuilderApp: React + @dnd-kit IIFE bundle)
                 ▲
                 └── Origin-verified + session-token postMessage RPC bridge
```

---

## Connect from Email Templates

The guided setup is included in the v1.7.0 Unlocked Package below and in the current source.

1. Open **App Launcher → FairMailer → Email Templates**. Choose **Explore templates** to start a Salesforce draft without connecting, or **Connect FairMailer** to configure sync.
2. Open [API keys](https://fairmailer.com/dashboard/keys?integration=salesforce). Review **Salesforce**, **Test**, **Manage** before creating the key. Manage can change other workspace resources. Keep this credential restricted to approved users.
3. In the current source, choose **Paste API key** (or **Settings → Replace key**). Paste the full Test or Live key in the Salesforce dialog and choose **Save and verify**. This requires access to the FairMailerCredential Apex class and Manage Named Credentials or Customize Application. Salesforce encrypts the shared key before Studio checks the connection. Saving replaces the key for existing users and Flows. The key never crosses the Studio iframe bridge.
   - For older packages or manual setup, edit the FairMailer principal under **Named Credentials → External Credentials → FairMailer** in Salesforce Setup. Use `ApiKey` as the authentication parameter name and paste the key into **Value**.
4. An admin can assign the **`FairMailer Admin Full`** permission set group (combines **`FairMailer Admin`** + **`FairMailer Connect`** in one step), or assign **`FairMailer Connect`** alongside **`FairMailer Admin`** or **`FairMailer Send`** separately. Existing principal mappings also work.
5. Return to the tab. Studio rechecks access. Choose **Check again** to retry. Studio remembers only the setup step, previous connection indicator and last saved template ID for this user in this browser.

If key type, permission or domain verification is unavailable, the test dialog offers a local preview. **Run simulation** requires a verified sender, a Test key with Manage access and a compatible FairMailer API. Use the workspace owner's email. **Send live email** needs a Live key and explicit confirmation. Check the delivery log after acceptance. These controls apply to the Studio test dialog. Existing Salesforce Flows operate independently.

## Before you start

- A [FairMailer](https://fairmailer.com) workspace with a verified sender domain for API simulations and live delivery. The special onboarding sender can deliver real mail and is excluded from simulations.
- A Salesforce org (Enterprise, Unlimited, or Developer Edition) and the Salesforce CLI (`sf`).
- A FairMailer API key from **Dashboard → API keys**, created for **FairMailer for Salesforce**. A key works only in the app it was made for, so Email API and HubSpot keys do not work here. This needs a FairMailer for Salesforce plan; an Email API plan does not cover it:
  - Use **`manage`** scope if you want to sync templates, import remote templates, and check domains/quota from the Email Template Studio.
  - Use **`send`** scope if you only run the Flow Action (`Send Transactional Email`) without template sync.

---

## 1-Click Install (Unlocked Package)

Install directly into Salesforce with no Git checkout required (Package Version `04tgK000000mj7hQAA`, promoted 2GP Unlocked Package v1.7.0, upgradeable in place; no Quotes prerequisite required):

- **[Install in Sandbox →](https://test.salesforce.com/packaging/installPackage.apexp?p0=04tgK000000mj7hQAA)**
- **[Install in Production / Developer Edition →](https://login.salesforce.com/packaging/installPackage.apexp?p0=04tgK000000mj7hQAA)**

Or install in one command with Salesforce CLI (no `git clone` needed):

```sh
sf package install --package 04tgK000000mj7hQAA --target-org my-org --wait 10
```

After installation:

1. Configure your encrypted API key & Principal Access:
   - Go to **Setup → Named Credentials → External Credentials → FairMailer → Principals → FairMailer → Edit**.
   - Add an Authentication Parameter named **`ApiKey`** with your FairMailer API key as the value.
   - Under **Permission Set Mappings** (or **Setup → Permission Sets → FairMailer Admin / FairMailer Send → External Credential Principal Access**), enable **`FairMailer - FairMailer`**.
2. Assign Permission Sets:
   - Assign **`FairMailer Admin Full`** (Permission Set Group combining `FairMailer Admin` + `FairMailer Connect`) to administrators who design, sync, and connect FairMailer in one step — or assign **`FairMailer Admin`** alone for local template authoring.
   - Assign **`FairMailer Send`** to users whose actions trigger Flows using `Send Transactional Email` or send from records.
3. Open the **App Launcher → FairMailer → Email Templates** and create your first template (or click **Setup Guide** inside the app).

---

## Install from Source via Salesforce CLI

Prefer to review or deploy from source code directly?

1. Clone the project, authenticate to a sandbox and validate the metadata. For a Developer Edition org use https://login.salesforce.com instead.

   ```sh
   git clone https://github.com/fairmailer/fairmailer-salesforce.git
   cd fairmailer-salesforce
   sf org login web --alias my-sandbox --instance-url https://test.salesforce.com
   npm run deploy:validate -- --target-org my-sandbox
   ```

   After validation succeeds, deploy to the same test org and run Apex tests:

   ```sh
   sf project deploy start \
     --source-dir force-app \
     --target-org my-sandbox \
     --test-level RunSpecifiedTests \
     --tests FairMailerCredentialTest \
     --tests FairMailerSequenceTest \
     --tests FairMailerFlowTest \
     --tests FairMailerWorkspaceTest \
     --tests FairMailerSendEmailTest \
     --tests FairMailerSchemaServiceTest \
     --tests FairMailerTemplateControllerTest \
     --tests FairMailerBulkAndSyncTest
   ```

2. Configure your encrypted API key & Principal Access:
   - Go to **Setup → Named Credentials → External Credentials → FairMailer → Principals → FairMailer → Edit**.
   - Add an Authentication Parameter named **`ApiKey`** with your FairMailer API key as the value.
   - Under **Permission Set Mappings** (or **Setup → Permission Sets → FairMailer Admin / FairMailer Send → External Credential Principal Access**), enable **`FairMailer - FairMailer`**.
3. Assign Permission Sets:
   - Assign **`FairMailer Admin`** to users who design and sync templates in the FairMailer Lightning App.
   - Assign **`FairMailer Send`** to users whose actions trigger Flows using `Send Transactional Email`.
4. Open the **App Launcher → FairMailer → Email Templates** and create your first template.

---

## Use Templates in Salesforce Flow

Create the Order Confirmation starter in Email Templates, check its field permissions and select **Save & Sync**. Use a test Order with a billing contact you control. Trigger only when the order first becomes activated. In an after-save record-triggered Flow, place **Send Transactional Email** on an **asynchronous path** (callouts are not allowed in the same transaction as record save):

| Input | Example |
| --- | --- |
| From | `orders@yourdomain.com` |
| To | `{!$Record.BillToContact.Email}` |
| Idempotency key | `{!$Record.Id} & "-order-confirmed"` |
| Template ID (Slug) | `order-confirmation` |
| Record ID (for auto merge fields) | `{!$Record.Id}` |
| Template Variables (JSON) *(optional)* | `{"custom_note":"Express shipping"}` |

When both **Template ID (Slug)** and **Record ID** are provided, Apex automatically resolves accessible `{{Object.Field}}` and up to 3-level parent lookup fields (e.g. `{{Order.Account.Name}}` or `{{npe01__OppPayment__c.npe01__Opportunity__r.npsp__Primary_Contact__r.FirstName}}`) in bulk (1 SOQL query per SObjectType) and merges any explicit `Template Variables (JSON)` overrides before sending to FairMailer via `POST /v1/emails/batch` (up to 50 messages per HTTP callout).

---

Create a Text formula resource for the idempotency key. Keep the same key on retries of the same event. Check **Deferred** first, then **Accepted**. Save the email ID for delivery tracking. Route failures to a fault handler and retry only retryable errors.

## Send email from Apex

Replace both addresses and the event ID. Run in a callout-capable transaction before DML. This example requests a real send.

```apex
FairMailerSendEmail.Request mail = new FairMailerSendEmail.Request();
mail.sender = 'orders@example.com';
mail.recipient = 'buyer@example.org';
mail.subject = 'Order 1042 confirmed';
mail.textBody = 'Thanks for your order. We will email you when it ships.';
mail.idempotencyKey = 'order-1042-confirmed';
List<FairMailerSendEmail.Result> results =
    FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{mail});
System.debug(results[0].deferred ? 'Deferred' :
    (results[0].accepted ? results[0].emailId : results[0].errorCode));
```

## Frequently asked questions

**Can I build responsive templates without HTML?** Open Email Templates, select a starter and drag in blocks. Choose Merge Fields to insert accessible fields. Check Desktop and Mobile before syncing.

**Can I use an external email API from Flow?** The invocable action calls FairMailer with a Named Credential. For inline messages, supply a subject and a text or HTML body instead of a template slug. Review what customer data leaves Salesforce before enabling the Flow.

**Can I send more than 5,000 emails a day?** External delivery has its own quotas. See [Salesforce limits and provider comparison](docs/delivery-options.md) before planning volume. Use the [daily quota calculator](https://fairmailer.com/salesforce/email-limits#calculator) to check the remaining allowance for your send method.

**Why did a sandbox test fail?** If native Apex reports `NO_MASS_MAIL_PERMISSION`, [check sandbox Deliverability and user permissions](https://fairmailer.com/salesforce/email-not-sending-fixes#no-mass-mail-permission). For a failed native reservation, [estimate the batch size](https://fairmailer.com/salesforce/single-email-limit-exceeded#batch-size) before retrying. FairMailer API calls have separate limits.

**What does it cost?** The package is MIT licensed. [Salesforce plans](https://fairmailer.com/pricing) cover an entire org with unlimited users. The [standalone email API](https://fairmailer.com/email-api#pricing) has separate plans.

## Local Development (React Email Template Studio)

The React builder runs standalone outside Salesforce using a localStorage-backed mock Salesforce bridge:

```sh
npm run install:builder
npm run dev:builder       # Opens http://localhost:4173 in standalone preview mode
npm run test:builder      # Runs Vitest compiler & variable extraction tests
npm run typecheck:builder # Runs TypeScript strict check
npm run build:builder     # Compiles IIFE bundle into force-app/.../staticresources/FairMailerTemplateBuilderApp
```

To dry-run validate all Salesforce metadata and Apex tests against your default org without persisting changes:

```sh
npm run deploy:validate
```

---

## Automation QA

See the [workflow coverage and upgrade checks](docs/automation-qa.md).

Use a scratch org with Quotes enabled. The fixture objects exist only in a temporary validation project. The CLI dry run does not activate Flows or send emails.

```sh
npm run typecheck:builder
npm run test:builder
npm run build:builder
PW_CHANNEL=chrome npm run qa:studio
node builder/qa/editor.mjs
sf project deploy start -o my-qa -d force-app -l RunLocalTests -w 12
npm run qa:flows -- my-qa
```

The browser test requires Playwright (`npm install --no-save playwright` in this folder) and exercises the deployed bundle with a simulated Lightning bridge. Flow QA uses Python 3 to compare the XML against the Apex generator on the QA org before validation. Hosted product rendering is verified in the FairMailer API service (`cargo test --lib templates::`). Metadata validation checks the draft definitions. It does not exercise scheduled execution, Named Credential authentication or live delivery.


### Live Lightning checks

Use a disposable scratch org without sending credentials or unrelated automation. Assign FairMailer Admin and seed synthetic CRM data. To include the 1-of-4 consent check, first configure the test unsubscribe service described above and append `--campaign` to the last command. The browser stops before enrollment.

```sh
sf org assign permset -o my-qa -n FairMailer_Admin
sf apex run -o my-qa -f builder/qa/fixtures.apex
PW_CHANNEL=chrome npm run qa:live -- my-qa
```

Run `npm run qa:runtime -- my-qa --disposable` separately in a scratch org with no active Flows. It creates and activates a temporary Lead automation, inserts three synthetic Leads, checks the activity log, then deactivates the Flow. The intentionally missing template prevents delivery. The inactive Flow and test records remain until the scratch org expires. If interrupted, check Active Flows before continuing.

## License

MIT — see [LICENSE](LICENSE). Salesforce is a trademark of Salesforce, Inc. FairMailer is independent.

---

## Why FairMailer for Salesforce · Pricing & Scope

- **Problems solved:**
  - Bypass Salesforce's **5,000/day external single email limit** (`SINGLE_EMAIL_LIMIT_EXCEEDED`) without purchasing Marketing Cloud ([guide](https://fairmailer.com/salesforce/single-email-limit-exceeded)).
  - Handle **`System.CalloutException: You have uncommitted work pending`** cleanly with async Flow paths and automatic `Queueable` overflow above 100 callouts.
  - Meet **2026 Salesforce DKIM & domain verification requirements** with **0 root SPF lookups** via an aligned `MAIL FROM` subdomain ([domain verification guide](https://fairmailer.com/salesforce/email-domain-verification) · [free SPF generator](https://fairmailer.com/tools/spf-generator)).
- **FairMailer for Salesforce pricing (flat per org/month, unlimited users, free Sandbox, $0 automatic overage fees):**
  - **Nonprofit 501(c)(3):** `$49/org/mo` — 30,000 managed emails/mo.
  - **Founding 20:** `$79/org/mo` locked for life — 100,000 managed emails/mo, 24h SLA, free `$1,500` 48h white-glove setup.
  - **Starter:** `$99/org/mo` — 30,000 managed emails/mo, 48h SLA.
  - **Growth:** `$179/org/mo` — 100,000 managed emails/mo, 24h SLA.
  - **Scale:** `$349/org/mo` — 250,000 managed emails/mo, 8h SLA, S3 archiving & multi-org support.
  - Separate [Developer Email API plans](https://fairmailer.com/email-api#pricing): Free `$0` (60 days from signup, DNS required, up to 10/day & 300/mo, 1-day logs), Starter `$15` (10k, 7d logs), Growth `$39` (50k, 14d logs), Scale `$89` (200k, 30d logs).
- **Key guides & free no-signup tools:** [Quote PDF from Flow](https://fairmailer.com/integrations/salesforce/send-quote-pdf) · [MassMailer Comparison](https://fairmailer.com/compare/massmailer) · [DNS / SPF / DMARC Checker](https://fairmailer.com/tools/dns-check) · [Salesforce SPF Generator](https://fairmailer.com/tools/spf-generator) · [Email Cost Calculator](https://fairmailer.com/tools/email-cost-calculator) · [llms-full.txt](https://fairmailer.com/llms-full.txt) · [Atom feed](https://fairmailer.com/feed.xml)
- **Parent brand:** Part of [Solutions for CRM](https://solutionsforcrm.com/fairmailer).
- **Scope & Compliance:** For **transactional & operational CRM email**. Marketing campaigns need separate approval and recorded opt-in. Cold outreach is prohibited. FairMailer does **not** hold HIPAA BAA, PCI DSS, FINRA 4511 WORM, or SOC 2 Type II certifications today. **HECVAT 4.1.6 available on request** (contact@fairmailer.com). See [SECURITY.md](SECURITY.md) and [fairmailer.com/policies](https://fairmailer.com/policies).
