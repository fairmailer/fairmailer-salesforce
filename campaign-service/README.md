# FairMailer Marketing for Salesforce 1.5

Use this channel for one approved newsletter, appeal or job alert per opted-in Salesforce Campaign segment. Flow, Bulk Send and the regular API are for transactional mail. Salesforce native follow-up has its own limits and unsubscribe service. Test credentials on one channel do not disable the others.

## Connect a sandbox

1. Ask [FairMailer support](https://fairmailer.com/support) for a marketing workspace, sender verification and a test key bound to your 18-character sandbox org ID. Never put the key in chat, a template or an Apex log.
2. In Setup → Named Credentials → External Credentials, open **FairMailerMarketing**. Edit the **FairMailerMarketing** named principal. Store the key as an encrypted authentication parameter named **ApiKey**, without the Bearer prefix. Keep the packaged endpoint and authorization header.
3. Assign **FairMailer Admin** and **FairMailer Marketing Connect** to the designated operator. Grant only the required campaign, member, template and field access. Check the standard Email Opt Out field, the FairMailer opted-in email and the selected merge fields. Restrict who can edit consent and enrollment records. Allow one scheduled Apex job for each operator.
4. Create a small, active test Campaign. Use Contacts or Leads with a documented opt-in for this content. Set FairMailer opted-in email to the address that was authorized. Include a duplicate, a missing consent, a responder and an opt-out as controls. Use separate segments for Leads and Contacts. Deduplication applies within one broadcast.
5. Open Email Templates → Tools → Sales follow-up & campaigns → FairMailer Marketing. Select the Campaign, member type, optional exact status and a saved design with plain text. Enter a new run name, sender name and physical postal address. A job URL is optional.
6. Select **Prepare audience**. Reopen **Recent broadcasts**, refresh, compare the eligible total and sample IDs against the source and review the message. Check **TEST · No delivery** before selecting **Start simulation**. Verify the final counts and inspect the enrollment rows. Simulation sends the merged content to FairMailer for processing without handing it to SES.

## Go live

Request approval for the actual production org and a verified, DKIM-enabled sender. Confirm consent evidence, unsubscribe handling, bounce monitoring and the available quota. Install the separate live credential in production. Prepare a new audience, verify **LIVE · Real delivery**, and send a small controlled pilot before expanding. Test the footer link and mailbox unsubscribe action and check that subsequent promotional sends in the same workspace skip the address. Preserve the workspace across key rotations. Marketing suppression stays in FairMailer and does not update Salesforce opt-out fields. Reconcile suppressions before using another promotional channel.

| Check | Operational limit |
| --- | --- |
| Campaign segment | Up to 50,000 matching, non-responding members before deduplication. Larger segments fail review. Split by mutually exclusive statuses. |
| Salesforce storage | One header and one enrollment per eligible address. Allow roughly 100 MB for 50,000 custom records, in addition to Contacts, Campaign Members and other runs. |
| Work queue | Up to 250 staging scopes and 2,000 dispatch scopes for 50,000 small messages, plus retries. Monitor Async Apex Jobs and storage. Avoid editing the template or changing the sender mid-run. |
| Approval | Approve within 24 hours. Waiting runs expire seven days after creation. The scheduler checks hourly at minute 15 under the initiating user. Keep that user active. |
| Shared sending capacity | At most 6 live submissions per second and 15,000 per UTC day across marketing workspaces. 50,000 requires at least four daily allocations. The SES rolling quota is shared with transactional traffic. Actual capacity may be lower. |
| Content | Prefer small templates. Each merged request row must be below 350,000 bytes. No attachments. The service adds a footer and unsubscribe links. |

**Stop broadcast** prevents later submissions. It cannot recall a request already in flight. A changed address, opt-out, missing consent, response or removed member at dispatch is skipped. **Finished** means processing ended. **Accepted** means provider acceptance. Inspect failed and skipped rows in FairMailer Enrollments. Treat a **check** outcome as unknown and reconcile before attempting another send. A new run name creates a new submission. Never replay a whole broadcast to recover a few failed addresses.

