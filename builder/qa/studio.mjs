// Exercise the shipped Visualforce bundle at two origins with a recording LWC bridge.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
const assets = new URL(
  '../../force-app/main/default/staticresources/FairMailerTemplateBuilderApp/',
  import.meta.url,
);
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL || undefined });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 850 } });
  page.setDefaultTimeout(5000);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  let homeMode = false;
  let calmWeek = false;
  let dayCount = 8;
  let noTemplates = true;
  const operations = [];
  const savedPending = [];
  const savedBrands = [];
  let state = 'Missing';
  let retries = 0;
  let keyDialogs = 0;
  let syncCalls = 0;
  let syncScheduled = false;
  let bulkDispatches = 0;
  let audiences = [];
  let runStopped = false;
  const importedTemplates = [];
  const health = {
    alerts: { me: false, others: ['Grace Hopper'] },
    weekly: { me: false, others: [] },
    keepContent: false,
    sync: { scheduled: false, nextFireTime: null },
    week: { total7d: 100, issues7d: 8, queued7d: 0, delivered7d: 92 },
    reasons: [{ code: 'mailbox_unavailable', count: 6 }],
    tracking: { ready: false, canSetUp: true, sites: [{ id: 'site1', label: 'Help site', chosen: false }] },
  };
  const enrollments = [];
  let stopped = false;
  const tpl = {
    id: 'test',
    name: 'Confirm an inquiry',
    slug: 'lead-received',
    subject: 'Hello {{Lead.FirstName}}',
    variables: ['Lead.FirstName'],
    targetObject: 'Lead',
    syncStatus: 'Synced',
    designJson: '',
    text: 'Hello',
    html: 'Hello',
  };
  await page.exposeFunction('request', ({ action, payload }) => {
    switch (action) {
      case 'HEALTH':
        return health;
      case 'SAVE_HEALTH':
        if (payload.setting === 'keepContent') health.keepContent = payload.enabled;
        else health[payload.setting].me = payload.enabled;
        return health;
      case 'ENABLE_TRACKING':
        assert.equal(payload.siteId, 'site1');
        health.tracking.ready = true;
        return health.tracking;
      case 'SAVED_AUDIENCES':
        return audiences;
      case 'SAVE_AUDIENCE':
        audiences = [{ id: 'aud1', mine: true, ...payload }];
        return audiences;
      case 'REMOVE_AUDIENCE':
        audiences = [];
        return audiences;
      case 'SEARCH_SOURCES':
        assert.equal(payload.objectApiName, 'npe01__OppPayment__c');
        return [{ id: '00OQA0000000001', label: 'Overdue payments', detail: 'Report, Finance' }];
      case 'BULK_RUN':
        if (payload.stop) runStopped = true;
        return { state: runStopped ? 'Aborted' : 'Processing', done: 2, total: 6, errors: 0 };
      case 'SEARCH_SF_TEMPLATES':
        return [
          { id: 't1', name: 'Renewal', subject: 'Hi {!Contact.FirstName}', kind: 'Classic' },
          { id: 't2', name: 'Thanks', subject: 'Thanks', kind: 'Lightning' },
        ];
      case 'READ_SF_TEMPLATES':
        return [
          { name: 'Renewal', subject: 'Hi {!Contact.FirstName}', html: '<p>Hi {!Contact.FirstName}, {!User.Name}</p>' },
          { name: 'Thanks', subject: 'Thanks', text: 'Hello {{{Recipient.FirstName}}}' },
        ].slice(0, payload.ids.length);
      case 'SAVE_TEMPLATE':
        importedTemplates.push(payload);
        return { ...payload, id: 'new' + importedTemplates.length, syncStatus: 'Local' };
      case 'HOME_INSIGHTS': {
        const day='2026-12-22';
        const count=payload.scope==='mine'?dayCount:20;
        return {first:'2026-12-16',last:day,today:day,team:true,admin:true,name:'Ada',engagement:[{day,tracked:5,links:4,opens:3,clicks:2,extra:3}],recent:[],top:[{name:'welcome',count}],points:payload.previews?[]:[
          {day,status:'delivered',count},...(calmWeek ? [] : [{day,status:'bounced',count:1}]),{day,status:'sent',count:1}
        ]};
      }
      case 'READY':
        return {
          home:homeMode,
          lexOrigin: 'https://lex.example.org',
          orgName: 'Northwind QA Org',
          orgAddress: '100 Market St, San Francisco, CA',
          sampleRecord: {
            objectApiName: 'Lead',
            id: '00QQA000000001',
            label: 'Ada Lovelace',
            values: {
              'Lead.FirstName': 'Ada',
              'Lead.LastName': 'Lovelace',
              'Lead.Email': 'ada@northwind.example',
              'Lead.Company': 'Analytical Engines',
            },
          },
          activitySummary: { total7d: 14, issues7d: 1, queued7d: 2, delivered7d: 11 },
          templates: noTemplates?[]:[tpl],
          objects: [{ apiName: 'Lead', label: 'Lead' }],
          userId: 'user',
          currentUserEmail: 'qa@example.org',
        };
      case 'BRAND':
        return null;
      case 'SAVE_BRAND':
        savedBrands.push(payload);
        return null;
      case 'SAVE_PENDING_AUTOMATION':
        savedPending.push(payload);
        return null;
      case 'SAVE_DEFAULT_SENDER':
        return null;
      case 'TOAST':
        return null;
      case 'OPEN_KEY_DIALOG':
        assert.deepEqual(payload, {});
        keyDialogs++;
        return keyDialogs > 1;
      case 'CHECK_CONNECTION':
        if (keyDialogs < 2) return { connected: false, domains: [], issue: 'credential', accessUrl: keyDialogs ? null : 'https://lex.example.org/lightning/setup/PermSetGroups/page?address=%2F0PG' };
        return {
          connected: true,
          keyKind: 'test',
          keyScope: 'manage',
          domainsChecked: true,
          domains: [{ domain: 'example.org', status: 'verified' }],
        };
      case 'GET_OBJECT_FIELDS':
        return ['FirstName', 'Email', 'HasOptedOutOfEmail'].map((apiName, i) => ({
          apiName,
          label: apiName,
          type: ['STRING', 'EMAIL', 'BOOLEAN'][i],
          group: 'Direct',
          mergeToken: '{{Lead.' + apiName + '}}',
        }));
      case 'UNSUBSCRIBE_SERVICES':
        return ['optout@qa.apex.salesforce.com'];
      case 'SEARCH_RECORDS':
        return [{ id: 'campaign', label: 'Webinar' }];
      case 'PREPARE_SEQUENCE':
        if (payload.approval) enrollments.push(payload);
        return { review: 'proof', eligible: 5, scanned: 10, variantB: 2, sender: 'sender@example.org' };
      case 'REPORT_SEQUENCE':
        return [
          {
            runName: 'Run QA',
            members: 3,
            accepted: 2,
            variant: 'A',
            outcome: stopped ? 'Stopped' : 'Pending',
          },
        ];
      case 'STOP_SEQUENCE':
        stopped = true;
        return 3;
      case 'ACTIVITY':
        return [
          {
            id: 'log1',
            recordId: '00QQA000000001',
            recordLabel: 'Ada Lovelace',
            objectLabel: 'Lead',
            emailId: 'em_qa_log_1',
            at: '2026-01-01',
            slug: 'lead-received',
            status: retries ? 'queued' : 'retryable',
            error: retries ? '' : 'rate_limit_exceeded',
            retryable: !retries,
            refreshable: !!retries,
          },
        ];
      case 'RETRY_ACTIVITY':
        assert.deepEqual(payload, { id: 'log1', confirmed: true });
        retries++;
        return 'Queued';
      case 'REFRESH_ACTIVITY':
        return 'Delivered';
      case 'SYNC_SCHEDULE_STATUS':
        return { scheduled: syncScheduled, nextFireTime: syncScheduled ? '2026-01-01 01:00:00' : null };
      case 'SYNC_STATUS_NOW':
        syncCalls++;
        return { checked: 1, updated: 1, delivered: 1, bounced: 0 };
      case 'SYNC_SCHEDULE_HOURLY':
        syncScheduled = true;
        return { scheduled: true, nextFireTime: '2026-01-01 01:00:00' };
      case 'SYNC_STOP_HOURLY':
        syncScheduled = false;
        return { scheduled: false, nextFireTime: null };
      case 'SEARCH_OBJECTS':
        return [
          { apiName: 'Lead', label: 'Lead' },
          { apiName: 'npe01__OppPayment__c', label: 'Payment (NPSP)' },
        ];
      case 'BULK_PREVIEW':
        return {
          objectApiName: payload?.objectApiName || 'Lead',
          emailFieldPath: 'Email',
          optOutField: 'HasOptedOutOfEmail',
          background: payload.maxRows === 5000,
          review:'snapshot', scanned: payload.maxRows === 1 ? 1 : payload.maxRows === 5000 ? 4200 : 2,
          eligible: payload.maxRows === 1 ? 1 : payload.maxRows === 5000 ? 4000 : 2,
          skippedBlank: 0,
          sample: [
            { id: 'a01QA000000001', label: 'PMT-001', email: 'donor1@example.org' },
            { id: 'a01QA000000002', label: 'PMT-002', email: 'donor2@example.org' },
          ].slice(0, payload.maxRows),
        };
      case 'MARKETING':
        if(payload.operation==='build') assert.equal(payload.plan.tracking,true);
        if(payload.operation==='start') assert.equal(payload.approval,'proof-m');
        return {id:'marketing1',state:payload.operation==='start'?'Dispatching':'Review',
          pending:50000,accepted:0,review:'proof-m',sample:[],
          plan:{audience:'Lead',source:'campaign',run:'Test campaign',first:'test',mode:'test',sender:'verified@example.org',
            scanned:50000,eligible:50000,footer:'QA postal address'}};
      case 'SEARCH_CAMPAIGNS':
        return [{ id: '701QA000000001', name: 'Year-End Giving', status: 'In Progress', members: 120 }];
      case 'EXPORT_ISSUES':
        return [
          {
            id: 'log1',
            recordId: '00QQA000000001',
            recordLabel: 'Ada Lovelace',
            objectLabel: 'Lead',
            emailId: 'em_qa_log_1',
            at: '2026-01-01',
            slug: 'lead-received',
            status: 'bounced',
            error: 'mailbox_unavailable',
            retryable: false,
            refreshable: false,
          },
        ];
      case 'BULK_DISPATCH':
        assert.equal(payload.tracking,true);
        bulkDispatches++;
        if (payload.maxRows === 5000)
          return { runName: payload.runName, jobId: '707QA', totalSubmitted: 4000, accepted: 0, deferred: 4000, failed: 0, skipped: 0 };
        return {
          runName: payload?.runName || 'bulk-qa-1',
          accepted: 2,
          deferred: 0,
          failed: 0,
          skipped: 0,
        };
      case 'MANAGE_FLOW':
        operations.push(payload);
        state = { create: 'Draft', activate: 'Active', deactivate: 'Obsolete' }[payload.operation] || state;
        return { name: 'FM_QA', status: state, version: 1, versionId: '301QA', modified: 'revision1' };
      default:
        errors.push(action);
    }
  });
  await page.route('**/*', async (route) => {
    const url = new URL(route.request().url());
    if (url.pathname.endsWith('.js') || url.pathname.endsWith('.css')) {
      const css = url.pathname.endsWith('.css');
      return route.fulfill({
        contentType: css ? 'text/css' : 'application/javascript',
        body: await readFile(new URL(css ? 'builder.css' : 'builder.js', assets)),
      });
    }
    if (url.pathname !== '/') return route.abort();
    const body =
      url.host === 'lex.example.org'
        ? `<script>addEventListener('message',async e=>{
    const msg=e.data;
    if(msg.source!=='fairmailer-builder'||msg.token!=='qa')return;
    const data=await request(msg);
    e.source.postMessage({source:'fairmailer-lwc',requestId:msg.requestId,token:'qa',data,ok:true},e.origin);
   });</script><iframe style="width:100%;height:800px" src="https://vf.example.org/#token=qa"></iframe>`
        : '<link rel="stylesheet" href="/builder.css"><div id="root" data-lex-origin="https://lex.example.org"></div><script src="/builder.js"></script>';
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
  await page.goto('https://lex.example.org/');
  const app = page.frameLocator('iframe').first();
  const button = (name) => app.getByRole('button', { name });
  const nav = (name) => app.getByRole('navigation', { name: 'Main' }).getByRole('button', { name, exact: true });
  const choose = async (current, next) => {
    await button(current).click();
    await app.getByRole('dialog').getByRole('button', { name: next }).click();
  };
  // A new org sees its own record first, with no question in the way.
  await app.getByText('Welcome to Northwind QA Org, Ada!').waitFor();
  await choose('Change examples', /^Nonprofit/);
  await app.getByText('Thank you for your gift, Sarah!').waitFor();
  await page.reload();
  await button('Preview donation receipt').click();
  await app.getByText('Sample · Donation receipt').waitFor();
  await page.reload();
  await choose('Change examples', /^Staffing & recruiting/);
  await button('Preview placement follow-up').waitFor();
  await choose('Change examples', /^Customer operations/);
  await button('Preview case update').waitFor();
  await choose('Change examples', /^Other/);
  await page.reload();
  await button('Preview order confirmation').waitFor();
  for (const [starter, template] of [
    ['Order confirmation', 'Order Confirmation'],
    ['Welcome', 'Welcome Onboarding'],
    ['Payment receipt', 'Invoice & Payment Receipt'],
    ['Case update', 'Case Status Update'],
    ['Verification code', 'Verification / OTP Code'],
  ]) {
    await button('Browse all designs').click();
    await app.getByRole('dialog').getByRole('button', { name: starter }).first().click();
    assert.equal(await app.getByRole('complementary', { name: 'Properties' }).getByLabel('Template name').inputValue(), template);
    await page.reload();
  }
  await choose('Change examples', 'Use what fits my org');
  await app.getByText('Welcome to Northwind QA Org, Ada!').waitFor();
  await button('Connect FairMailer').click();
  // An admin without access gets a link straight to the assignment page.
  assert.match(await app.getByRole('link', { name: 'Assign FairMailer Admin Full' }).getAttribute('href'), /PermSetGroups\/page\?address=%2F0PG$/);
  await button('Paste API key').click();
  await app.getByText('Set it up manually in Salesforce').waitFor();
  await button('Paste API key').click();
  await button('Replace key').waitFor();
  assert.equal(keyDialogs, 2);
  await app.getByRole('dialog').getByLabel('Close').click();
  noTemplates = false;
  await page.reload();
  await nav('Automations').click();
  await button(/Confirm an inquiry/)
    .first()
    .click();
  const address = app.getByLabel('Sender address');
  assert.equal(await address.inputValue(), 'noreply@example.org');
  await address.fill('qa@wrong.org');
  const create = button('Create draft in Salesforce');
  assert(await create.isDisabled());
  await address.fill('qa@example.org');
  const track = app.getByRole('checkbox', {name:/Track opens and HTTPS links/});
  await app.getByText('More options').click();
  assert(!(await track.isChecked()));
  await track.check();
  await create.click();
  const activate = button(/^Activate Flow$/);
  await activate.waitFor();
  assert.equal(operations[0].recipe.tracking, true);
  assert(await activate.isDisabled());
  const confirm = app.getByRole('checkbox',{name: /I reviewed and tested|Stop future triggers/});
  await confirm.check();
  assert(await activate.isEnabled());
  await address.fill('other@example.org');
  assert.equal(await activate.count(), 0);
  await address.fill('qa@example.org');
  await button('Check Flow').click();
  await activate.waitFor();
  assert.equal(operations[0].recipe.tracking, true);
  assert(await activate.isDisabled());
  await confirm.check();
  await activate.click();
  const stop = button('Deactivate Flow');
  await stop.waitFor();
  assert(await stop.isDisabled());
  await confirm.check();
  await stop.click();
  await app.getByText('FM_QA, version 1').waitFor();
  await app.getByRole('region', { name: 'Salesforce Flow' }).getByText('Not active').waitFor();
  assert.deepEqual(
    operations.map((x) => x.operation),
    ['create', 'inspect', 'activate', 'deactivate'],
  );
  assert.equal(operations[2].versionId, '301QA');
  assert.equal(operations[2].keyKind, 'test');
  assert.equal(operations[2].confirmed, true);
  assert.equal(operations[2].recipe.entity, 'Lead');
  assert.equal(operations[2].recipe.body, undefined);
  assert(savedPending.length >= 1);
  await nav('Activity').click();
  await app.getByRole('link', { name: /Lead: Ada Lovelace/ }).waitFor();
  await app.getByRole('link', { name: /Delivery log/ }).waitFor();
  await button(/^Retry$/).click();
  await button('Cancel').click();
  assert.equal(retries, 0);
  await button(/^Retry$/).click();
  await button('Confirm retry').click();
  await button('Check delivery').click();
  await app.getByText('lead-received: Delivered').waitFor();
  assert.equal(retries, 1);
  await button('Refresh statuses').click();
  await app.getByText(/Checked 1/).waitFor();
  assert.equal(syncCalls, 1);
  const more = async (item) => {
    await button('More activity actions').click();
    await app.getByRole('menuitem', { name: item }).click();
  };
  await more('Refresh every hour');
  await more('Turn off hourly refresh');
  await button('More activity actions').click();
  await app.getByRole('menuitem', { name: 'Refresh every hour' }).waitFor();
  assert.equal(syncScheduled, false);
  await page.keyboard.press('Escape');
  await nav('Bulk send').click();
  await app.getByRole('heading', { name: /^Bulk send$/i }).waitFor();
  const bulk = app.locator('.fm-home');
  for (const width of [390, 940, 1280]) {
    await page.setViewportSize({width,height:850});
    await bulk.locator('.fm-ticket').waitFor();
    assert(await bulk.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(process.env.BULK_CAPTURE) await page.screenshot({path:process.env.BULK_CAPTURE+width+'.png'});
  }
  await bulk.getByLabel('Record limit').fill('50001');
  assert(await button('Preview recipients').isDisabled());
  await bulk.getByLabel('Record limit').fill('1');
  await button('Preview recipients').click();
  await bulk.getByText('1 eligible recipient',{exact:true}).waitFor();
  assert(await button('Simulate 1 email').isDisabled());
  await bulk.getByLabel('Record limit').fill('200');
  await bulk.getByRole('combobox', {name:'Salesforce object',exact:true}).selectOption('__search');
  await app.getByRole('searchbox',{name:'Search all objects'}).fill('Payment');
  await app.getByRole('dialog').getByRole('button',{name:/Payment .NPSP./}).click();
  assert.equal(await bulk.getByRole('combobox', {name:'Salesforce object',exact:true}).inputValue(),'npe01__OppPayment__c');
  await button('List view or report').click();
  await app.getByRole('dialog').getByRole('button', { name: /Overdue payments/ }).click();
  await bulk.getByText('Records in Overdue payments').waitFor();
  await button('Save this audience').click();
  assert.equal(await app.getByLabel('Audience name').inputValue(), 'Overdue payments');
  await button(/^Save$/).click();
  await app.getByText(/^Saved Overdue payments/).waitFor();
  assert.equal(JSON.parse(audiences[0].settings).audience.selection, '00OQA0000000001');
  await bulk.getByLabel('Saved audience').selectOption('');
  assert.equal(await bulk.getByText('Records in Overdue payments').count(), 0);
  await bulk.getByLabel('Saved audience').selectOption('aud1');
  await bulk.getByText('Records in Overdue payments').waitFor();
  await button('Delete saved audience').click();
  await app.getByText('Deleted Overdue payments.').waitFor();
  await button('Remove').click();
  await button('Opportunity contacts').click();
  await app.getByRole('dialog').getByRole('button', { name: 'Webinar' }).click();
  await bulk.getByText('Contact roles on Webinar').waitFor();
  assert.equal(await bulk.getByRole('combobox', {name:'Salesforce object',exact:true}).inputValue(),'OpportunityContactRole');
  await button('Remove').click();
  await bulk.getByText('Filters',{exact:true}).click();
  await button(/^Campaign$/).click();
  await button(/Year-End Giving/).click();
  await app.getByLabel(/Verified sender/i).fill('qa@example.org');
  await button('Preview recipients').click();
  await app.getByText(/2 eligible recipients/).waitFor();
  await app.getByText(/People who opted out are left out/).waitFor();
  const bulkSendBtn = button(/Simulate 2 emails/);
  assert(await bulkSendBtn.isDisabled());
  await app.getByLabel(/These recipients expect/).check();
  assert(await bulkSendBtn.isEnabled());
  await track.check();
  assert.equal(await bulkSendBtn.count(),0);
  await app.getByLabel(/Verified sender/i).fill('different@example.org');
  assert.equal(await bulkSendBtn.count(),0);
  await button('Preview recipients').click();
  assert(await bulkSendBtn.isDisabled());
  await app.getByLabel(/These recipients expect/).check();
  await app.getByLabel('Filter value').fill('Inactive');
  assert.equal(await bulkSendBtn.count(), 0);
  assert.equal(bulkDispatches, 0);
  await button('Preview recipients').click();
  assert(await bulkSendBtn.isDisabled());
  await app.getByLabel(/These recipients expect/).check();
  await bulkSendBtn.click();
  await app.getByText(/2 accepted/).waitFor();
  assert.equal(bulkDispatches, 1);
  // A large run is confirmed by size, reports progress and can stop.
  await bulk.getByLabel('Record limit').fill('5000');
  await button('Preview recipients').click();
  await app.getByText('4,000 eligible recipients').waitFor();
  await app.getByText(/sends in groups in the background/).waitFor();
  await app.getByLabel(/These recipients expect/).check();
  await button('Simulate 4,000 emails').click();
  await app.getByText(/2 of 6 groups done/).waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-bulk.png' });
  await button(/^Stop$/).click();
  await button('Stop run').click();
  await app.getByRole('heading', { name: 'Run stopped' }).waitFor();
  assert(runStopped);
  // The connection pill opens delivery health.
  await button(/Test key/).click();
  await app.getByRole('heading', { name: 'Delivery health' }).waitFor();
  await app.getByText('1 thing needs your attention.').waitFor();
  await app.getByText(/mailbox unavailable \(6\)/).waitFor();
  await app.getByLabel(/Notify me when emails fail/).check();
  await app.getByLabel(/Email me a summary/).check();
  await app.getByRole('checkbox', { name: /Email me a summary/, disabled: false }).waitFor();
  assert(health.alerts.me && health.weekly.me && !health.keepContent);
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 850 });
    assert(await bulk.evaluate((el) => el.scrollWidth <= el.clientWidth + 1));
    if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}-health-${width}.png` });
  }
  await button('Set up').click();
  await button('Turn on tracking').click();
  await app.getByRole('heading', { name: 'Tracking is ready' }).waitFor();
  await button('Done').click();
  await app.getByRole('listitem').filter({ hasText: 'Delivery updates' }).getByRole('button', { name: 'Turn on' }).click();
  await app.getByText('Every hour').waitFor();
  syncScheduled = false;
  // Salesforce and Mailchimp templates become drafts.
  await nav('Templates').click();
  await button('Import templates').click();
  await app.getByRole('menuitem', { name: 'From Salesforce email templates' }).click();
  await app.getByLabel(/Renewal/).check();
  await app.getByLabel(/Thanks/).check();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-import.png' });
  await button('Import 2 templates').click();
  await app.getByText('Replace by hand: User.Name.').waitFor();
  assert.equal(importedTemplates.length, 2);
  assert(importedTemplates[0].html.includes('{{Contact.FirstName}}'));
  assert.equal(importedTemplates[0].syncToFairMailer, false);
  await button('Done').click();
  await button('Import templates').click();
  await app.getByRole('menuitem', { name: /HTML file/ }).click();
  await app.getByLabel('HTML file', { exact: true }).setInputFiles({
    name: 'spring-news.html',
    mimeType: 'text/html',
    buffer: Buffer.from('<html><body><h1>Hi *|FNAME|*</h1><a href="*|UNSUB|*">Unsubscribe</a></body></html>'),
  });
  await app.getByText(/old unsubscribe link was removed/).waitFor();
  await button('Continue editing').click();
  assert.equal(await app.getByRole('complementary', { name: 'Properties' }).getByLabel('Template name').inputValue(), 'spring news');
  await page.reload();
  await nav('Brand').click();
  await app.getByLabel('Default sender').fill('hello@example.org');
  await button('Save brand').click();
  await app.getByText('Brand saved.').waitFor();
  assert.equal(savedBrands[0].defaultSender, 'hello@example.org');
  await nav('Bulk send').click();
  await button('Campaigns').click();
  const pickCampaign = async () => {
    await button('Choose a campaign').click();
    await app.getByRole('dialog').getByRole('button', { name: 'Webinar' }).click();
  };
  await pickCampaign();
  await app.getByRole('combobox', { name: 'Members' }).selectOption('Lead');
  await app.getByLabel('Run name', { exact: true }).fill('Run QA');
  await app.getByLabel('First email').selectOption('test');
  await app.getByLabel('Follow-up').selectOption('test');
  await app.getByLabel('Last email').selectOption('test');
  await app.getByLabel('Create a call task').check();
  assert.equal(
    await app.getByLabel('Unsubscribe address').inputValue(),
    'optout@qa.apex.salesforce.com',
  );
  await app.getByLabel(/postal address/).fill('Example Co');
  await button('Review audience').click();
  await app.getByText('5 of 10 eligible').waitFor();
  const start = button('Start sequence');
  assert(await start.isDisabled());
  await app.getByLabel(/I checked consent/).check();
  await app.getByLabel('Run name', { exact: true }).fill('Revised');
  assert.equal(await start.count(), 0);
  assert.equal(enrollments.length, 0);
  await button('Review audience').click();
  await app.getByLabel(/I checked consent/).check();
  await start.click();
  await button('Stop this run').click();
  assert.equal(stopped, false);
  await button('Stop all next steps').click();
  await app.getByText(/Stopped the next steps for 3 people/).waitFor();
  assert.equal(enrollments.length, 1);
  assert.equal(enrollments[0].approval, 'proof');
  assert.equal(enrollments[0].plan.callTask, true);
  assert.equal(enrollments[0].plan.audience, 'Lead');
  await button('Marketing').click();
  await pickCampaign();
  await app.getByLabel('Members').selectOption('Lead');
  await app.getByLabel('Broadcast name').fill('Test campaign');
  await app.getByLabel('Email template').selectOption('test');
  await app.getByLabel(/postal address/).fill('QA postal address');
  await app.getByRole('checkbox',{name:/Track opens and HTTPS links/}).check();
  await button('Prepare audience').click();
  await app.getByText(/50,000 eligible/).waitFor();
  assert(await button('Start simulation').isDisabled());
  assert.equal(await button('Send broadcast').count(),0);
  await app.getByLabel(/I reviewed the audience/).check();
  await button('Start simulation').click();
  await app.getByRole('region', { name: 'Broadcast', exact: true }).getByText('Sending').waitFor();
  homeMode=true;
  await page.reload();
  await app.getByRole('heading',{name:'Welcome, Ada'}).waitFor();
  await app.locator('.fm-kpis').getByText('80.0%').waitFor();
  assert.equal(await app.locator('.fm-bars>div').count(),7);
  await app.getByLabel('Daily metric').selectOption('opens');
  assert.equal(await app.locator('.fm-bars>div').last().getAttribute('aria-label'),'Dec 22: 3');
  await app.getByLabel('Daily metric').selectOption('clicks');
  assert.equal(await app.locator('.fm-bars>div').last().getAttribute('aria-label'),'Dec 22: 2');
  await app.getByLabel('Daily metric').selectOption('destinations');
  assert.equal(await app.locator('.fm-bars>div').last().getAttribute('aria-label'),'Dec 22: 5');
  await app.getByLabel('Daily metric').selectOption('bounced');
  assert.equal(await app.locator('.fm-bars>div').last().getAttribute('aria-label'),'Dec 22: 1');
  await app.getByLabel('Activity scope').selectOption('team');
  await app.locator('.fm-kpis').getByText('90.9%').waitFor();
  await app.getByLabel('Email type').selectOption('true');
  await app.getByText('No activity in this view').waitFor();
  await app.getByLabel('Time period').selectOption('-1');
  await app.getByText(/Choose up to 90/).waitFor();
  // One suggestion at a time: a problem, then an unfinished template, then the Monday summary, then a review.
  const next = app.getByRole('region', { name: 'Next for you' });
  const home = async () => {
    await page.reload();
    await app.getByRole('heading', { name: 'Welcome, Ada' }).waitFor();
  };
  await home();
  await next.getByText('1 address bounced').waitFor();
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-issues.png' });
  await next.getByRole('button', { name: 'Review now' }).click();
  await app.getByRole('heading', { name: 'Activity' }).first().waitFor();
  calmWeek = true;
  tpl.syncStatus = 'Local';
  await home();
  await next.getByRole('button', { name: 'Open template' }).click();
  await button('Send test').waitFor();
  tpl.syncStatus = 'Synced';
  health.weekly.me = false;
  await home();
  await next.getByRole('button', { name: 'Email me on Mondays' }).click();
  await app.getByText('Your first summary arrives next Monday.').waitFor();
  assert.equal(health.weekly.me, true);
  dayCount = 12;
  await home();
  assert.match(await next.getByRole('link', { name: 'Write a short review' }).getAttribute('href'), /support#salesforce-review$/);
  if (process.env.SHOTS) await page.screenshot({ path: process.env.SHOTS + '-review.png' });
  await next.getByRole('button', { name: 'Hide this suggestion' }).click();
  await next.waitFor({ state: 'detached' });
  await home();
  await app.locator('.fm-kpis').waitFor();
  assert.equal(await next.count(), 0);
  noTemplates=true;
  await page.reload();
  await nav('Bulk send').click();
  await bulk.getByRole('button',{name:'Go to templates'}).waitFor();
  assert(await bulk.getByRole('combobox', {name:'Email template',exact:true}).isDisabled());
  await button('Preview recipients').click();
  await bulk.getByText('Choose a synced template before sending.').waitFor();
  assert(await bulkSendBtn.isDisabled());
  assert.deepEqual(errors, []);
  console.log('Studio passed 10s-magic, sender prefill, draft, stale review, activation, rollback, activity links, brand kit, retry, sequence, large run, saved audience, delivery health, import and next step checks.');
} finally {
  await browser.close();
}
