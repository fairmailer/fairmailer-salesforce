# FairMailer for Salesforce

**Open-source transactional email integration for Salesforce Flow and Apex.** Design responsive emails in a drag-and-drop editor, personalize them with Salesforce fields and send them through the FairMailer Email API.

[1-Click Install](#1-click-install-unlocked-package) · [CLI & Source Install](#install-from-source-via-salesforce-cli) · [Automation workspace](#automation-workspace) · [Flow example](#use-templates-in-salesforce-flow) · [Apex example](#send-email-from-apex) · [Compare delivery options](docs/delivery-options.md) · [FairMailer for Salesforce](https://fairmailer.com/integrations/salesforce)

**Unlocked Package (2GP) v1.5.0 (`04tgK000000jjFVQAY`)** · MIT license · Install directly in Sandbox or Production without cloning Git. Open-source (not yet on AppExchange). The standalone builder uses sample data and needs no API key. Live sends require a FairMailer workspace.

[![Order confirmation in the visual email editor with Salesforce merge fields](docs/studio.png)](https://fairmailer.com/integrations/salesforce)

[Watch the local demo (MP4)](https://raw.githubusercontent.com/fairmailer/fairmailer-salesforce/main/docs/studio.mp4) · Open an order confirmation, inspect merge fields, preview desktop and mobile layouts, then copy the Flow inputs. No live email is sent.

## What is included

- **FairMailer Lightning App** (`FairMailer`) with an **Email Templates** tab (`FairMailer_Templates`).
- **Visual Email Template Studio**: a ReactJS + TypeScript drag-and-drop email builder hosted in a Visualforce `<iframe>` (`FairMailerTemplateBuilder.page`) and wrapped by a native LWC shell (`fairMailerTemplateStudio`) with strict origin-checked + token-verified `postMessage`.
  - 12 transactional email blocks (Header, Heading, Text, Outlook-safe VML CTA Button, Image, 2-Column Responsive Layout, Order/Invoice Summary Table, Callout / OTP Code box, Divider, Spacer, Custom HTML, Footer).
  - Live **Salesforce Merge Field Picker** (`{{Contact.FirstName}}`, `{{Order.TotalAmount}}`, 1-level parent lookups like `{{Contact.Account.Name}}`).
  - 5 built-in Salesforce starter templates (Order Confirmation, Payment Receipt, Welcome Onboarding, Case Status Update, Verification / OTP Code).
  - Desktop & Mobile sandboxed preview, Sample Data preview, compiled HTML & auto-generated Plain Text views, 1-click **Send Test Email**, and 2-way sync with FairMailer `/v1/templates`.
- **Custom Object (`FairMailer_Template__c`)**: stores visual design JSON, compiled email-safe HTML/Text, detected variables, and sync status.
- **Salesforce Flow Action (`Send Transactional Email`)**: sends inline emails or synced FairMailer Hosted Templates (`templateSlug`), with optional automatic Salesforce record merge resolution (`recordId`), `variablesJson` overrides, `cc`/`bcc`, `scheduledAt`, `tagsJson`, exact per-record `Idempotency-Key`, and automatic `Queueable` overflow above 100 callouts.
- **Zero secrets in Apex or Flow**: your FairMailer API key is stored encrypted in a Salesforce **External Credential** (`FairMailer`).

---

## Automation workspace

Use the [source install](#install-from-source-via-salesforce-cli) for this workspace. For the current v1.5.0 installer, follow the [package setup guide](https://fairmailer.com/integrations/salesforce). The source snapshot here targets an earlier version.

[![Twelve starter automations in Email Templates](docs/automation-workspace.png)](https://fairmailer.com/integrations/salesforce#use-cases)

### Build a draft

1. Open **FairMailer → Email Templates**. Choose **Brand** to set the company name, HTTPS logo, accent color and footer for new automation designs. This is shared across the org. Existing designs stay unchanged.
2. Open **Automations**, then select a [starter workflow](https://fairmailer.com/integrations/salesforce#use-cases) or choose **New automation**. Select an underlined word in the sentence to change it. Check the object, recipient field, trigger, sender and unique template slug. The invoice, appointment and opportunity contact examples assume custom fields. The quote example requires Quotes.
3. Choose **Download draft Flow** before opening the editor. The XML references the slug. Select **Design the email**, review merge fields and preview with sample data. Save and sync using the same slug.
4. Put the downloaded file under `force-app/main/default/flows/` in your Salesforce project. Validate it in a sandbox with `sf project deploy start --dry-run --source-dir force-app/main/default/flows --target-org my-sandbox`. Deploy the reviewed file to that sandbox as a draft. The gallery never installs or activates Flows.
5. In Flow Builder add eligibility checks, a fault path and handling for empty addresses. Adjust the event key for repeat events such as reopening and resolving the same case. Check any scheduled path after a date change or cancellation. Test with controlled records and a Test key before authorizing live delivery.

### Send from a record

An admin can add **FairMailer Email Activity** to a Lightning record page or add **FairMailer Email** to the Salesforce Mobile and Lightning Experience Actions section of a Contact, Lead, Account, Case, Opportunity or Order layout. Review access with the **FairMailer Send** or **FairMailer Admin** permission set and approved credential principal access.

- Select **New email**, review the recipient and sender, then choose a synced template or write a message. You can schedule up to 72 hours ahead. Review the confirmation before sending.
- Attach the latest version of a linked Salesforce File. An inline message can also include a PDF summary and 1–50 accessible product lines from an Order, Quote or Opportunity. The combined attachment limit is 500,000 bytes. The Flow inputs are `fileVersionId`, `attachPdf` and `includeItems`. Add them explicitly to the action when needed.
- The component shows up to 30 accessible FairMailer activity entries for the record. Flow requests need a record ID and idempotency key. The private activity object stores delivery metadata and a hashed event key. It omits recipients, message bodies and file contents.
- Select an email, then choose **Refresh status** to check delivery or bounce status. This requires API read access. Check the delivery log before retrying an uncertain send. An unchanged retry keeps its request ID while the editor stays open. **Send again** starts a new request with the current design and record data. Review the address and select attachments again.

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

The guided setup is included in the v1.5.0 Unlocked Package below and in the current source.

1. Open **App Launcher → FairMailer → Email Templates**. Choose **Explore templates** to start a Salesforce draft without connecting, or **Connect FairMailer** to configure sync.
2. Open [API keys](https://fairmailer.com/dashboard/keys?integration=salesforce). Review **Salesforce**, **Test**, **Manage** before creating the key. Manage can change other workspace resources. Keep this credential restricted to approved users.
3. In Salesforce Setup, edit the FairMailer principal under **Named Credentials → External Credentials → FairMailer**. Save the key as the value of the authentication parameter named `ApiKey`. Do not paste secrets in Studio. Changing a shared credential affects existing users and Flows.
4. An admin can assign **FairMailer Connect** to approved users who need access to the shared principal. Retain the **FairMailer Admin** or **FairMailer Send** permission set for the relevant actions. Existing principal mappings also work.
5. Return to the tab. Studio rechecks access. Choose **Verify connection** to retry and **Try a sample email** to preview an order. Studio remembers only the setup step, previous connection indicator and last saved template ID for this user in this browser.

If key type, permission or domain verification is unavailable, the test dialog offers a local preview. **Run simulation** requires a verified sender, a Test key with Manage access and a compatible FairMailer API. Use the workspace owner's email. **Send live email** needs a Live key and explicit confirmation. Check the delivery log after acceptance. These controls apply to the Studio test dialog. Existing Salesforce Flows operate independently.

## Before you start

- A [FairMailer](https://fairmailer.com) workspace with a verified sender domain for API simulations and live delivery. The special onboarding sender can deliver real mail and is excluded from simulations.
- A Salesforce org (Enterprise, Unlimited, or Developer Edition) and the Salesforce CLI (`sf`).
- A FairMailer API key from **Dashboard → API keys**:
  - Use **`manage`** scope if you want to sync templates, import remote templates, and check domains/quota from the Email Template Studio.
  - Use **`send`** scope if you only run the Flow Action (`Send Transactional Email`) without template sync.

---

## 1-Click Install (Unlocked Package)

Install directly into Salesforce with no Git checkout required (Package Version `04tgK000000jjFVQAY`, promoted 2GP Unlocked Package, upgradeable in place):

- **[Install in Sandbox →](https://test.salesforce.com/packaging/installPackage.apexp?p0=04tgK000000jjFVQAY)**
- **[Install in Production / Developer Edition →](https://login.salesforce.com/packaging/installPackage.apexp?p0=04tgK000000jjFVQAY)**

Or install in one command with Salesforce CLI (no `git clone` needed):

```sh
sf package install --package 04tgK000000jjFVQAY --target-org my-org --wait 10
```

After installation:

1. Configure your encrypted API key & Principal Access:
   - Go to **Setup → Named Credentials → External Credentials → FairMailer → Principals → FairMailer → Edit**.
   - Add an Authentication Parameter named **`ApiKey`** with your FairMailer API key as the value.
   - Under **Permission Set Mappings** (or **Setup → Permission Sets → FairMailer Admin / FairMailer Send → External Credential Principal Access**), enable **`FairMailer - FairMailer`**.
2. Assign Permission Sets:
   - Assign **`FairMailer Admin`** to users who design and sync templates in the FairMailer Lightning App.
   - Assign **`FairMailer Send`** to users whose actions trigger Flows using `Send Transactional Email`.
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
     --tests FairMailerWorkspaceTest \
     --tests FairMailerSendEmailTest \
     --tests FairMailerSchemaServiceTest \
     --tests FairMailerTemplateControllerTest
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

Create the Order Confirmation starter in Email Templates, check its field permissions and select **Save & sync**. Use a test Order with a billing contact you control. Trigger only when the order first becomes activated. In an after-save record-triggered Flow, place **Send Transactional Email** on an **asynchronous path** (callouts are not allowed in the same transaction as record save):

| Input | Example |
| --- | --- |
| From | `orders@yourdomain.com` |
| To | `{!$Record.BillToContact.Email}` |
| Idempotency key | `{!$Record.Id} & "-order-confirmed"` |
| Template ID (Slug) | `order-confirmation` |
| Record ID (for auto merge fields) | `{!$Record.Id}` |
| Template Variables (JSON) *(optional)* | `{"custom_note":"Express shipping"}` |

When both **Template ID (Slug)** and **Record ID** are provided, Apex automatically resolves accessible `{{Object.Field}}` and 1-level parent lookup fields (e.g. `{{Order.Account.Name}}`) from the record and merges any explicit `Template Variables (JSON)` overrides before sending to FairMailer.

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

**Can I build responsive templates without HTML?** Open Email Templates, select a starter and drag in blocks. Select a block, then insert accessible Salesforce fields from the panel on the right. Check Desktop and Phone in Preview before syncing.

**Can I use an external email API from Flow?** The invocable action calls FairMailer with a Named Credential. For inline messages, supply a subject and a text or HTML body instead of a template slug. Review what customer data leaves Salesforce before enabling the Flow.

**Can I send more than 5,000 emails a day?** External delivery has its own quotas. See [Salesforce limits and provider comparison](docs/delivery-options.md) before planning volume. Use the [daily quota calculator](https://fairmailer.com/salesforce/email-limits#calculator) to check the remaining allowance for your send method.

**What does it cost?** The integration is MIT licensed. [FairMailer plans and quotas](https://fairmailer.com/pricing) apply to live sends.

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

## License

MIT — see [LICENSE](LICENSE). Salesforce is a trademark of Salesforce, Inc. FairMailer is independent.

---

## Why FairMailer for Salesforce · Pricing & Scope

- **Problems solved:**
  - Bypass Salesforce's **5,000/day external single email limit** (`SINGLE_EMAIL_LIMIT_EXCEEDED`) without purchasing Marketing Cloud ([guide](https://fairmailer.com/salesforce/single-email-limit-exceeded)).
  - Handle **`System.CalloutException: You have uncommitted work pending`** cleanly with async Flow paths and automatic `Queueable` overflow above 100 callouts.
  - Meet **2026 Salesforce DKIM & domain verification requirements** with **0 root SPF lookups** via an aligned `MAIL FROM` subdomain ([domain verification guide](https://fairmailer.com/salesforce/email-domain-verification) · [free SPF generator](https://fairmailer.com/tools/spf-generator)).
- **Latest promoted Salesforce 2GP installer:** v1.5 (`04tgK000000jjFVQAY`) — documented at [fairmailer.com/integrations/salesforce](https://fairmailer.com/integrations/salesforce) (the `sfdx-project.json` source alias in this repository currently tracks `0.2.0-1` / `04tgK000000gbCrQAI`).
- **FairMailer for Salesforce pricing (flat per org/month, unlimited users, free Sandbox, $0 automatic overage fees):**
  - **Nonprofit 501(c)(3):** `$49/org/mo` — 30,000 managed emails/mo.
  - **Founding 20:** `$79/org/mo` locked for life — 100,000 managed emails/mo, 24h SLA, free `$1,500` 48h white-glove setup.
  - **Starter:** `$99/org/mo` — 30,000 managed emails/mo, 48h SLA.
  - **Growth:** `$179/org/mo` — 100,000 managed emails/mo, 24h SLA.
  - **Scale:** `$349/org/mo` — 250,000 managed emails/mo, 8h SLA, S3 archiving & multi-org support.
  - Separate [Developer Email API plans](https://fairmailer.com/email-api#pricing): Free `$0` (60 days from signup, DNS required, up to 10/day & 300/mo, 1-day logs), Starter `$15` (50k, 7d logs), Growth `$39` (150k, 14d logs), Scale `$89` (300k, 30d logs).
- **Key guides & free no-signup tools:** [Quote PDF from Flow](https://fairmailer.com/integrations/salesforce/send-quote-pdf) · [MassMailer Comparison](https://fairmailer.com/compare/massmailer) · [DNS / SPF / DMARC Checker](https://fairmailer.com/tools/dns-check) · [Salesforce SPF Generator](https://fairmailer.com/tools/spf-generator) · [Email Cost Calculator](https://fairmailer.com/tools/email-cost-calculator) · [llms-full.txt](https://fairmailer.com/llms-full.txt) · [Atom feed](https://fairmailer.com/feed.xml)
- **Parent brand:** Part of [Solutions for CRM](https://solutionsforcrm.com/fairmailer).
- **Scope & Compliance:** Strictly for **transactional & operational CRM email** (no bulk marketing blasts or cold outreach). FairMailer does **not** hold HIPAA BAA, PCI DSS, FINRA 4511 WORM, HECVAT, or SOC 2 Type II certifications today. See [SECURITY.md](SECURITY.md) and [fairmailer.com/policies](https://fairmailer.com/policies).
