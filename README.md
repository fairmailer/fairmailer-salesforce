# FairMailer for Salesforce

Design transactional email templates visually inside Salesforce and send them from Salesforce Flow without hitting the 5,000 external emails/day org limit.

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

## Before you start

- A [FairMailer](https://fairmailer.com) workspace with a verified sender domain (or use `onboarding@fairmailer.com` for quick test sends to your workspace owner email).
- A Salesforce org (Enterprise, Unlimited, or Developer Edition) and the Salesforce CLI (`sf`).
- A FairMailer API key from **Dashboard → API keys**:
  - Use **`manage`** scope if you want to sync templates, import remote templates, and check domains/quota from the Email Template Studio.
  - Use **`send`** scope if you only run the Flow Action (`Send Transactional Email`) without template sync.

---

## Install via Salesforce CLI

1. Deploy the metadata and run Apex tests:

   ```sh
   sf project deploy start \
     --source-dir force-app \
     --target-org my-sandbox \
     --test-level RunSpecifiedTests \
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

## Publish as a 2GP Unlocked Package (GitHub-friendly 1-click install)

To generate an upgradeable 1-click install URL (`04t...`) for Salesforce Admins using your Dev Hub:

```sh
# 1. Create the Unlocked Package once on your Dev Hub
sf package create \
  --name "FairMailer" \
  --description "Visual Email Template Studio and Flow Action for FairMailer" \
  --package-type Unlocked \
  --path force-app \
  --no-namespace \
  --target-dev-hub my-dev-hub

# 2. Build a new package version (runs Apex tests & checks coverage)
sf package version create \
  --package "FairMailer" \
  --installation-key-bypass \
  --code-coverage \
  --wait 20 \
  --target-dev-hub my-dev-hub

# 3. Promote when verified
sf package version promote --package "FairMailer@1.0.0-1" --target-dev-hub my-dev-hub
```

Share the resulting `https://login.salesforce.com/packaging/installPackage.apexp?p0=04t...` (and `test.salesforce.com` for sandboxes) directly in your GitHub README.

---

## Use Templates in Salesforce Flow

In a record-triggered Flow, place **Send Transactional Email** on an **asynchronous path** (callouts are not allowed in the same transaction as record save):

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
