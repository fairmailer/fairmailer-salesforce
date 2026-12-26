# FairMailer Home

Open **FairMailer** in the Salesforce App Launcher. The default navigation order is **FairMailer Home**, **FairMailer Email Templates**, **Leads**, **Contacts**. Existing user navigation preferences can change this order. The app respects Salesforce access to Leads and Contacts.

The Home tab uses the existing Studio permission set, **FairMailer Admin**. Use the existing **FairMailer Connect** assignment for the shared credential. Personalization is saved per Salesforce user in browser storage. In **Templates**, select **Change examples** to change the recommendations or use what fits your org.

## Compose a message

Choose **New email**, select a contact or a lead and look up a record. Click **New email** and review the address, sender, content and optional delivery date. Confirm only when ready to send. A live key can deliver real mail. Use **New template** on the Templates page for layout design.

## Read the charts

- **My emails** groups Salesforce activity by the user who created the log. Background automation can run as a different user.
- **Me and my team** includes accessible logs for the current user and their direct reports. **Everyone** requires View All Data. All activity queries enforce Salesforce sharing and field access.
- Dates use the Salesforce user's time zone. The last seven days include today. Custom reports accept up to 90 calendar days.
- **Delivery rate** divides records marked delivered by all selected records, including pending and scheduled records. Sent alone does not establish delivery. Choose **Bounced** in By day to see the bounce trend.
- **Tests and previews** includes new Studio previews even when sent to an inbox, and logs marked Test by the status sync. Existing unlogged previews have no historical backfill. A sandbox send outside Studio can appear as pending before provider sync identifies it.
- The schedule shows up to ten scheduled records created within the filter period. Recent activity shows the latest ten. The template chart ranks up to five templates by volume.
- The record type chart uses linked Salesforce record IDs. Workflow counts use standard receipt, statement and placement template slugs. Confirmed job interest uses the recruiting portal confirmation time and sequence owner.
- The current user's latest marketing broadcasts are in **Bulk send**, **Campaigns**, **Marketing**, **Recent broadcasts**. Accepted means accepted by the gateway. The header shows how many emails the connected FairMailer account has left.
- The Activity page uses the existing shared activity feed. Retry is restricted to eligible records and requires confirmation. Refreshing the chart rereads Salesforce. Use Activity for provider status synchronization.

## Verify

Run `npm run test:builder`, `npm run typecheck:builder`, and `PW_CHANNEL=chrome npm run qa:studio`. Run `sf apex run test -o ORG -n FairMailerHomeTest --synchronous --code-coverage` for per-user isolation, date ranges, scheduling and mocked preview delivery. The test transactions roll back.

Run `node builder/qa/home.mjs ORG` with an authorized CLI alias to check the Lightning app in a fresh Chrome profile. It opens and closes the composer without submitting. To check a known fixture, set `HOME_EXPECTED='1|0|0.0%|1'` for one failed record and no deliveries.

## Optional open and click tracking

Tracking is off by default. Enable it only with recipient permission.

1. Activate any Salesforce Site. Keep the site and the activity records available for redirects.
2. As an administrator open **Delivery health**, select **Set up** next to Open and click tracking, choose the site and turn it on. This assigns FairMailer Public Events to the site's guest user and creates a private signing secret for repeatable message references. Do not grant users access to the seed object or include its contents in logs. `scripts/initialize-tracking.apex` still creates the secret for scripted setups that use a site named `sfpwebhook`.
3. Select **Track opens and HTTPS links** before previewing a Bulk Send, preparing a Marketing Campaign audience or creating a Flow draft. Existing Flows keep their settings. For custom Flows pass the tracking Boolean, source record ID and a stable idempotency key unique to that send. Use a synced Salesforce template for template-based transactional sends. Tracked transactional sends support one recipient without CC, BCC or dynamic product rows.
4. For **New email** on Home, select a Contact or Lead and add links with the link button. Tracking is unavailable when the email has a Cc address. Studio live previews can also opt in. Check **Tests and previews** for Studio previews and simulated marketing activity.
5. In **FairMailer Home** select **Daily activity** and choose **Unique opens**, **Unique clicks** or **Distinct links clicked**. Set `HOME_TRACK='1|1|2'` when running the browser check to assert those three totals for the current user's live records.

The HTML part supports up to 50 distinct eligible HTTPS destinations per email. Use quoted href attributes and simple URLs up to 700 characters. Plain text stays unchanged. URLs containing `unsubscribe` are skipped. Avoid confidential parameters because the redirect carries the URL. The endpoint checks each destination against a digest bound to that message. FairMailer activity stores no visitor IP or user agent. After 90 days redirects continue but events no longer update the record.

Unique opens count tracked emails with an image request. Unique clicks count emails with a tracked link request. Their denominators are tracked emails and emails containing tracked links, respectively. Two different links clicked in one email count as one unique click and two distinct links. Repeated clicks on the same destination in that email add nothing. A click can occur without an open. Blocked images, scanners and proxies affect these signals.

Counts use the creation date of the send record in the viewer's time zone. Home refreshes visible tracked data every minute. A tracked marketing acceptance stays pending until Activity sync retrieves a delivery event. Use **Activity → Sync all statuses** or enable hourly sync with access to FairMailer Marketing Connect. The broadcast counter reports acceptance separately from the delivery chart.
