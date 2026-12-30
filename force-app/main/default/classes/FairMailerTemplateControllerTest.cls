@IsTest
private class FairMailerTemplateControllerTest {
    private class MockRouter implements HttpCalloutMock {
        public List<HttpRequest> seen = new List<HttpRequest>();
        public Integer postTemplateStatus = 200;
        public Integer patchTemplateStatus = 200;
        public Integer usageStatus = 200;
        public String usageCode = 'forbidden';

        public HttpResponse respond(HttpRequest req) {
            seen.add(req);
            HttpResponse res = new HttpResponse();
            String endpoint = req.getEndpoint();
            String method = req.getMethod();

            if (endpoint.endsWith('/v1/usage')) {
                res.setStatusCode(usageStatus);
                res.setBody(
                    usageStatus == 200
                        ? '{"key_kind":"test","key_scope":"manage","plan":"Indie","remaining":14900,"limit":15000}'
                        : '{"error":{"code":"' + usageCode + '","message":"manage scope required"}}'
                );
                return res;
            }
            if (endpoint.endsWith('/v1/domains')) {
                res.setStatusCode(200);
                res.setBody('{"data":[{"id":"acme.example","status":"verified"}]}');
                return res;
            }
            if (endpoint.endsWith('/v1/templates') && method == 'GET') {
                res.setStatusCode(200);
                res.setBody(
                    '{"data":[{"id":"remote-welcome","name":"Remote Welcome","subject":"Hi {{name}}","html":"<p>Hi {{name}}</p>","text":"Hi {{name}}","variables":["name"]}]}'
                );
                return res;
            }
            if (endpoint.endsWith('/v1/templates') && method == 'POST') {
                res.setStatusCode(postTemplateStatus);
                res.setBody(
                    postTemplateStatus == 200
                        ? '{"id":"order-receipt","name":"Order Receipt"}'
                        : '{"error":{"code":"conflict","message":"already exists"}}'
                );
                return res;
            }
            if (endpoint.contains('/v1/templates/') && method == 'PATCH') {
                res.setStatusCode(patchTemplateStatus);
                res.setBody(
                    patchTemplateStatus == 200
                        ? '{"id":"order-receipt","name":"Order Receipt"}'
                        : '{"error":{"code":"forbidden","message":"manage key required"}}'
                );
                return res;
            }
            if (endpoint.contains('/v1/templates/') && method == 'DELETE') {
                res.setStatusCode(200);
                res.setBody('{"deleted":true}');
                return res;
            }
            if (endpoint.endsWith('/v1/emails/test') && method == 'POST') {
                res.setStatusCode(202);
                res.setBody('{"id":"em_test_99","status":"queued"}');
                return res;
            }
            if (endpoint.endsWith('/v1/emails') && method == 'POST') {
                res.setStatusCode(202);
                res.setBody('{"id":"em_live_101","status":"queued"}');
                return res;
            }
            res.setStatusCode(404);
            res.setBody('{"error":{"code":"not_found","message":"unknown"}}');
            return res;
        }
    }

    @IsTest
    static void bootstrapAndPageControllerReturnValidOrigins() {
        FairMailerBuilderPageController pageCtrl = new FairMailerBuilderPageController();
        System.assert(pageCtrl.getLexOrigin().startsWith('https://'));

        Map<String, Object> bootEmpty = FairMailerTemplateController.getBootstrapData();
        System.assert(((String) bootEmpty.get('vfOrigin')).startsWith('https://'));
        System.assert(((String) bootEmpty.get('vfPageUrl')).contains('/apex/FairMailerTemplateBuilder'));
        System.assert(((String) bootEmpty.get('lexOrigin')).startsWith('https://'));
        System.assertNotEquals(null, bootEmpty.get('objects'));
        System.assertEquals(UserInfo.getOrganizationName(), bootEmpty.get('orgName'));
        System.assertNotEquals(null, bootEmpty.get('orgAddress'));
        System.assertEquals(null, bootEmpty.get('sampleRecord'));
        System.assertNotEquals(null, bootEmpty.get('activitySummary'));
        System.assert(!FairMailerTemplateController.getObjectFields('Contact').isEmpty());

        // Lead fallback when no Contact exists.
        Lead lead = new Lead(FirstName = 'Ada', LastName = 'Lovelace', Company = 'Analytical Engines', Email = 'ada@example.org');
        insert lead;
        Map<String, Object> bootLead = FairMailerTemplateController.getBootstrapData();
        Map<String, Object> leadSample = (Map<String, Object>) bootLead.get('sampleRecord');
        System.assertNotEquals(null, leadSample);
        System.assertEquals('Lead', leadSample.get('objectApiName'));
        System.assertEquals(String.valueOf(lead.Id), leadSample.get('id'));
        Map<String, String> leadVals = (Map<String, String>) leadSample.get('values');
        System.assertEquals('Analytical Engines', leadVals.get('Lead.Company'));

        Account acct = new Account(Name = 'Studio Test Co');
        insert acct;
        Contact con = new Contact(FirstName = 'Linus', LastName = 'Torvalds', Email = 'linus@example.org', AccountId = acct.Id);
        insert con;

        Map<String, Object> boot = FairMailerTemplateController.getBootstrapData();
        Map<String, Object> sample = (Map<String, Object>) boot.get('sampleRecord');
        System.assertNotEquals(null, sample);
        System.assertEquals('Contact', sample.get('objectApiName'));
        System.assertEquals(String.valueOf(con.Id), sample.get('id'));
        Map<String, String> sampleVals = (Map<String, String>) sample.get('values');
        System.assertEquals('Linus', sampleVals.get('Contact.FirstName'));
        System.assertEquals('Studio Test Co', sampleVals.get('Contact.Account.Name'));

        List<Map<String, Object>> recs = FairMailerTemplateController.searchRecentRecords('Contact', 'Linus');
        System.assert(!recs.isEmpty());
        Map<String, Object> preview = FairMailerTemplateController.previewRecordVariables(
            con.Id,
            new List<String>{ 'Contact.FirstName', 'Contact.Account.Name' }
        );
        System.assertEquals('Linus', preview.get('Contact.FirstName'));
        System.assertEquals('Studio Test Co', preview.get('Contact.Account.Name'));
    }

    @IsTest
    static void savesLocalDraftWithoutCallout() {
        Map<String, Object> draftPayload = new Map<String, Object>{
            'name' => 'Local Draft',
            'slug' => 'local-draft',
            'subject' => 'Receipt #{{Order.OrderNumber}}',
            'preheader' => 'Thanks for your order',
            'targetObject' => 'Order',
            'designJson' => '{"version":1,"blocks":[]}',
            'html' => '<p>Receipt</p>',
            'text' => 'Receipt',
            'variables' => new List<String>{ 'Order.OrderNumber' },
            'syncToFairMailer' => false
        };

        Test.startTest();
        Map<String, Object> draft = FairMailerTemplateController.saveTemplate(JSON.serialize(draftPayload));
        Test.stopTest();

        System.assertEquals('Local', draft.get('syncStatus'));
        System.assertEquals('local-draft', draft.get('slug'));
    }

    @IsTest
    static void syncsTemplateWithConflictFallbackToPatch() {
        MockRouter mock = new MockRouter();
        mock.postTemplateStatus = 409;
        mock.patchTemplateStatus = 200;
        Test.setMock(HttpCalloutMock.class, mock);

        Map<String, Object> syncPayload = new Map<String, Object>{
            'name' => 'Order Receipt',
            'slug' => 'order-receipt',
            'subject' => 'Receipt #{{Order.OrderNumber}}',
            'preheader' => 'Thanks for your order',
            'targetObject' => 'Order',
            'designJson' => '{"version":1,"blocks":[]}',
            'html' => '<p>Receipt</p>',
            'text' => 'Receipt',
            'variables' => new List<String>{ 'Order.OrderNumber' },
            'syncToFairMailer' => true
        };

        Test.startTest();
        Map<String, Object> synced = FairMailerTemplateController.saveTemplate(JSON.serialize(syncPayload));
        Test.stopTest();

        System.assertEquals('Synced', synced.get('syncStatus'));
        System.assertEquals(2, mock.seen.size(), 'Expected POST 409 then PATCH 200');
        System.assertEquals('POST', mock.seen[0].getMethod());
        System.assertEquals('PATCH', mock.seen[1].getMethod());
    }

    @IsTest
    static void recordsSyncErrorWithoutBlockingLocalSave() {
        MockRouter mock = new MockRouter();
        mock.postTemplateStatus = 403;
        Test.setMock(HttpCalloutMock.class, mock);

        Map<String, Object> payload = new Map<String, Object>{
            'name' => 'Forbidden Sync',
            'slug' => 'forbidden-sync',
            'subject' => 'Hello',
            'html' => '<p>Hello</p>',
            'text' => 'Hello',
            'syncToFairMailer' => true
        };

        Test.startTest();
        Map<String, Object> saved = FairMailerTemplateController.saveTemplate(JSON.serialize(payload));
        Test.stopTest();

        System.assertEquals('Error', saved.get('syncStatus'));
        System.assert(((String) saved.get('lastSyncError')).contains('manage scope'));
    }

    @IsTest
    static void samplesOnlyCompleteRecords() {
        insert new Case(Subject = 'No contact yet', Status = 'New');
        System.assertEquals(null, FairMailerTemplateController.getBootstrapData().get('sampleRecord'));

        // The newer lead has no first name, so the complete one is used.
        Lead good = new Lead(FirstName = 'Ada', LastName = 'Lovelace', Company = 'Engines', Email = 'ada@example.org');
        insert good;
        Lead partial = new Lead(LastName = 'Unknown', Company = 'Engines', Email = 'info@example.org');
        insert partial;
        Test.setCreatedDate(good.Id, System.now().addDays(-1));
        Map<String, Object> sample = (Map<String, Object>) FairMailerTemplateController.getBootstrapData().get('sampleRecord');
        System.assertEquals(String.valueOf(good.Id), sample.get('id'));
    }

    @IsTest
    static void linksToAccessUntilAssigned() {
        Profile p = [SELECT Id FROM Profile WHERE Name IN ('System Administrator', 'Standard User') ORDER BY Name DESC LIMIT 1];
        User fresh = new User(LastName = 'NoAccess', Alias = 'fmnone', Email = 'none@example.org', ProfileId = p.Id,
            Username = 'fmnone' + System.now().getTime() + UserInfo.getOrganizationId() + '@example.org',
            TimeZoneSidKey = 'America/New_York', LocaleSidKey = 'en_US', LanguageLocaleKey = 'en_US', EmailEncodingKey = 'UTF-8');
        insert fresh;
        PermissionSetGroup full = [SELECT Id FROM PermissionSetGroup WHERE DeveloperName = 'FairMailer_Admin_Full' LIMIT 1];
        System.runAs(fresh) {
            System.assert(FairMailerTemplateController.accessUrl().endsWith('%2F' + full.Id));
        }
        insert new PermissionSetAssignment(AssigneeId = fresh.Id, PermissionSetId = [SELECT Id FROM PermissionSet WHERE Name = 'FairMailer_Connect' LIMIT 1].Id);
        System.runAs(fresh) {
            System.assertEquals(null, FairMailerTemplateController.accessUrl());
        }
    }

    @IsTest
    static void checksConnectionAndSendsTestEmail() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        Map<String, Object> conn = FairMailerTemplateController.checkConnection();
        Map<String, Object> testSend = FairMailerTemplateController.sendTestEmail(
            JSON.serialize(new Map<String, Object>{
                'fromEmail' => 'noreply@acme.example',
                'toEmail' => 'admin@acme.example',
                'delivery' => 'test',
                'subject' => 'Test',
                'html' => '<p>Hi</p>',
                'text' => 'Hi'
            })
        );
        Test.stopTest();

        System.assertEquals(true, conn.get('connected'));
        System.assertEquals('Indie', conn.get('plan'));
        System.assertEquals('test', conn.get('keyKind'));
        System.assertEquals('manage', conn.get('keyScope'));
        System.assertEquals('acme.example', ((List<Map<String,Object>>)conn.get('domains'))[0].get('domain'));
        System.assertEquals(true, testSend.get('accepted'));
        System.assertEquals('em_test_99', testSend.get('emailId'));
    }

    @IsTest
    static void detectsForbiddenScopeOnConnectionCheck() {
        MockRouter mock = new MockRouter();
        mock.usageStatus = 403;
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        Map<String, Object> conn = FairMailerTemplateController.checkConnection();
        Test.stopTest();

        System.assertEquals(false, conn.get('connected'));
        System.assertEquals(true, conn.get('needsManageScope'));
    }

    @IsTest
    static void namesAKeyMadeForAnotherApp() {
        MockRouter mock = new MockRouter();
        mock.usageStatus = 403;
        mock.usageCode = 'wrong_app';
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        Map<String, Object> other = FairMailerTemplateController.checkConnection();
        mock.usageCode = 'app_plan_required';
        Map<String, Object> plan = FairMailerTemplateController.checkConnection();
        Test.stopTest();
        System.assertEquals('wrong_app', other.get('issue'));
        System.assertEquals(false, other.get('needsManageScope'));
        System.assertEquals('plan', plan.get('issue'));
    }

    @IsTest
    static void importsRemoteTemplates() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        Map<String, Object> imported = FairMailerTemplateController.importRemoteTemplates();
        Test.stopTest();

        System.assertEquals(1, imported.get('importedCount'));
        List<Map<String, Object>> listed = FairMailerTemplateController.listTemplates();
        System.assertEquals(1, listed.size());
        System.assertEquals('remote-welcome', listed[0].get('slug'));
    }

    @IsTest
    static void deletesTemplateLocallyAndRemotely() {
        FairMailer_Template__c existing = new FairMailer_Template__c(
            Name = 'To Delete',
            Slug__c = 'to-delete',
            Subject__c = 'Bye',
            Sync_Status__c = 'Synced'
        );
        insert existing;

        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        Map<String, Object> delRes = FairMailerTemplateController.deleteTemplate(existing.Id, 'to-delete', true);
        Test.stopTest();

        System.assertEquals(true, delRes.get('deleted'));
        System.assertEquals('DELETE', mock.seen[0].getMethod());
        System.assertEquals(0, [SELECT COUNT() FROM FairMailer_Template__c WHERE Id = :existing.Id]);
    }

    @IsTest
    static void neverSendWithoutExplicitAction() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);
        Map<String,Object> result = FairMailerTemplateController.sendTestEmail(
            '{"fromEmail":"a@example.org","toEmail":"b@example.org","delivery":"live"}');
        System.assertEquals('confirmation_required', result.get('errorCode'));
        Map<String,Object> unconfirmedOnboarding = FairMailerTemplateController.sendTestEmail(
            '{"delivery":"onboarding","subject":"Preview"}');
        System.assertEquals('confirmation_required', unconfirmedOnboarding.get('errorCode'));
        System.assertEquals(0, mock.seen.size());
        mock.usageStatus = 401;
        System.assertEquals('invalid', FairMailerTemplateController.checkConnection().get('issue'));
        mock.usageStatus = 503;
        System.assertEquals('unavailable', FairMailerTemplateController.checkConnection().get('issue'));
    }

    @IsTest
    static void onboardingDeliveryHardcodesSenderAndCurrentUserInbox() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);

        Test.startTest();
        Map<String, Object> res = FairMailerTemplateController.sendTestEmail(
            JSON.serialize(new Map<String, Object>{
                'delivery' => 'onboarding',
                'confirmed' => true,
                'fromEmail' => 'spoof@evil.example',
                'toEmail' => 'victim@evil.example',
                'subject' => 'Onboarding Preview',
                'html' => '<p>Hello</p>',
                'text' => 'Hello'
            })
        );
        Test.stopTest();

        System.assertEquals(true, res.get('accepted'));
        System.assertEquals('em_live_101', res.get('emailId'));
        System.assertEquals(1, mock.seen.size());
        System.assert(mock.seen[0].getEndpoint().endsWith('/v1/emails'));
        Map<String, Object> sent = (Map<String, Object>) JSON.deserializeUntyped(mock.seen[0].getBody());
        System.assertEquals('onboarding@fairmailer.com', sent.get('from'));
        System.assertEquals(UserInfo.getUserEmail(), sent.get('to'));
    }

    private static Map<String, Object> receipt(String subject) {
        return new Map<String, Object>{
            'name' => 'Receipt', 'slug' => 'receipt', 'subject' => subject, 'preheader' => '',
            'targetObject' => 'Contact', 'designJson' => '{"version":1,"blocks":[],"mark":"' + subject + '"}',
            'html' => '<p>Hi {{Contact.FirstName}}</p>', 'text' => 'Hi {{Contact.FirstName}}',
            'variables' => new List<String>{ 'Contact.FirstName' },
            'fields' => new Map<String, Object>{ 'Contact.FirstName' => new Map<String, Object>{ 'fallback' => 'there' } }
        };
    }

    private static Map<String, Object> save(Map<String, Object> input, String flag) {
        input.put(flag, true);
        return FairMailerTemplateController.saveTemplate(JSON.serialize(input));
    }

    @IsTest
    static void editingNeverChangesThePublishedEmail() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        Map<String, Object> live = save(receipt('First'), 'syncToFairMailer');
        String key = (String) live.get('id');
        Integer calls = mock.seen.size();
        Datetime stamp = [SELECT SystemModstamp FROM FairMailer_Template__c WHERE Id = :key].SystemModstamp;

        Map<String, Object> edit = receipt('Second');
        edit.put('id', key);
        Map<String, Object> drafted = save(edit, 'draft');
        System.assertEquals('Synced', drafted.get('syncStatus'));
        System.assertEquals('First', drafted.get('subject'), 'The published email must stay as it was.');
        System.assertEquals(true, drafted.get('hasDraft'));
        System.assertEquals(calls, mock.seen.size(), 'A draft must not call FairMailer.');
        System.assertEquals(stamp, [SELECT SystemModstamp FROM FairMailer_Template__c WHERE Id = :key].SystemModstamp,
            'Running campaigns stop when the template record changes.');

        // An older Studio that saves without syncing is just as safe.
        Map<String, Object> plain = receipt('Third');
        plain.put('id', key);
        System.assertEquals('Synced', FairMailerTemplateController.saveTemplate(JSON.serialize(plain)).get('syncStatus'));
        Map<String, Object> history = FairMailerTemplateController.templateHistory(key);
        System.assertEquals('Third', ((Map<String, Object>) history.get('draft')).get('subject'));
        System.assertEquals(1, ((List<Object>) history.get('versions')).size());
        System.assertEquals(true, FairMailerTemplateController.listTemplates()[0].get('hasDraft'));

        System.assertEquals(false, FairMailerTemplateController.discardTemplateDraft(key).get('hasDraft'));
        System.assertEquals(null, FairMailerTemplateController.templateHistory(key).get('draft'));
        Test.stopTest();
    }

    @IsTest
    static void publishesDraftsAndKeepsEarlierVersions() {
        Test.setMock(HttpCalloutMock.class, new MockRouter());
        FairMailer_Template__c old = new FairMailer_Template__c(
            Name = 'Receipt', Slug__c = 'receipt', Subject__c = 'Before versions', Text_Body__c = 'Hi',
            Design_JSON__c = '{"version":1,"blocks":[]}', Sync_Status__c = 'Synced'
        );
        insert old;
        List<FairMailer_Template_Version__c> many = new List<FairMailer_Template_Version__c>();
        Test.startTest();
        Map<String, Object> next = receipt('New');
        next.put('id', old.Id);
        Map<String, Object> live = save(next, 'syncToFairMailer');
        Test.stopTest();
        System.assertEquals('New', live.get('subject'));
        System.assertEquals(false, live.get('hasDraft'));
        System.assertEquals('{"Contact.FirstName":{"fallback":"there"}}',
            [SELECT Fields_JSON__c FROM FairMailer_Template__c WHERE Id = :old.Id].Fields_JSON__c);
        List<Object> versions = (List<Object>) FairMailerTemplateController.templateHistory(old.Id).get('versions');
        System.assertEquals(2, versions.size());
        String first = (String) ((Map<String, Object>) versions[1]).get('id');
        System.assertEquals('Before versions', FairMailerTemplateController.readTemplateVersion(first).get('subject'));

        for (Integer i = 0; i < 25; i++) {
            many.add(new FairMailer_Template_Version__c(Template__c = old.Id, Kind__c = 'Version', Details_JSON__c = '{}'));
        }
        insert many;
        FairMailer_Template__c local = [SELECT Id, Sync_Status__c FROM FairMailer_Template__c WHERE Id = :old.Id];
        local.Sync_Status__c = 'Local';
        update local;
        FairMailerTemplateController.saveTemplate(JSON.serialize(next).replace('"syncToFairMailer":true', '"syncToFairMailer":false'));
        System.assertEquals(20, [SELECT COUNT() FROM FairMailer_Template_Version__c WHERE Kind__c = 'Version']);
    }

    @IsTest
    static void failedPublishKeepsThePublishedEmail() {
        MockRouter mock = new MockRouter();
        mock.patchTemplateStatus = 403;
        Test.setMock(HttpCalloutMock.class, mock);
        FairMailer_Template__c old = new FairMailer_Template__c(
            Name = 'Receipt', Slug__c = 'receipt', Subject__c = 'Live', Text_Body__c = 'Hi', Sync_Status__c = 'Synced'
        );
        insert old;
        Test.startTest();
        Map<String, Object> next = receipt('New');
        next.put('id', old.Id);
        Map<String, Object> kept = save(next, 'syncToFairMailer');
        Test.stopTest();
        System.assertEquals('Synced', kept.get('syncStatus'));
        System.assertEquals('Live', kept.get('subject'));
        System.assertEquals(true, kept.get('hasDraft'));
        System.assert(((String) kept.get('publishError')).contains('manage scope'));
    }

    @IsTest
    static void newDraftsCannotBeSentOrReplaceAnotherTemplate() {
        Map<String, Object> input = receipt('');
        Map<String, Object> made = save(input, 'draft');
        System.assertEquals('', made.get('subject'));
        System.assertEquals(false, made.get('released'));
        System.assertEquals(null, [SELECT Text_Body__c FROM FairMailer_Template__c].Text_Body__c);
        input.put('id', made.get('id'));
        input.put('subject', 'Ready');
        System.assertEquals('Ready', save(input, 'draft').get('subject'));
        System.assertEquals(0, [SELECT COUNT() FROM FairMailer_Template_Version__c]);
        try {
            save(receipt('Other'), 'draft');
            System.assert(false, 'A new template must not replace one with the same ID.');
        } catch (AuraHandledException e) {
            System.assertEquals('Ready', [SELECT Subject__c FROM FairMailer_Template__c].Subject__c);
        }
    }

    @IsTest
    static void emptyFieldsUseTheirOwnWords() {
        String rules = '{"Contact.FirstName":{"fallback":"there"},"Contact.Title":{"required":true},"line_items":{}}';
        Map<String, Object> data = new Map<String, Object>{ 'Contact.FirstName' => ' ', 'Contact.Title' => 'CTO' };
        System.assertEquals(null, FairMailerDesign.fillEmpty(data, rules));
        System.assertEquals('there', data.get('Contact.FirstName'));
        data.remove('Contact.Title');
        System.assertEquals('Contact.Title', FairMailerDesign.fillEmpty(data, rules));
        System.assertEquals(null, FairMailerDesign.fillEmpty(data, 'not json'));
        System.assert(FairMailerDesign.listsItems(rules));
        System.assert(!FairMailerDesign.listsItems('{"Contact.FirstName":{}}'));
        System.assertEquals('Hi ', FairMailerActivity.mergeText('Hi <!--line_items-->', data));
        System.assertEquals('Hi ', FairMailerSequence.mergeFields('Hi <!--line_items-->', data, true));
    }

    @IsTest
    static void sendsFallbacksAndStopsOnRequiredFields() {
        MockRouter mock = new MockRouter();
        Test.setMock(HttpCalloutMock.class, mock);
        Contact person = new Contact(LastName = 'Hopper', Email = 'grace@example.com');
        insert person;
        insert new FairMailer_Template__c(
            Name = 'Receipt', Slug__c = 'receipt', Subject__c = 'Hi', Text_Body__c = 'Hi', Sync_Status__c = 'Synced',
            Target_Object__c = 'Contact', Variables_JSON__c = '["Contact.FirstName"]',
            Fields_JSON__c = '{"Contact.FirstName":{"fallback":"there"}}'
        );
        insert new FairMailer_Template__c(
            Name = 'Strict', Slug__c = 'strict', Subject__c = 'Hi', Text_Body__c = 'Hi', Sync_Status__c = 'Synced',
            Target_Object__c = 'Contact', Variables_JSON__c = '["Contact.FirstName"]',
            Fields_JSON__c = '{"Contact.FirstName":{"required":true}}'
        );
        insert new FairMailer_Template__c(
            Name = 'Products', Slug__c = 'products', Subject__c = 'Hi', Text_Body__c = 'Hi', Sync_Status__c = 'Synced',
            Target_Object__c = 'Contact', Fields_JSON__c = '{"line_items":{}}'
        );
        List<FairMailerSendEmail.Request> requests = new List<FairMailerSendEmail.Request>();
        for (String slug : new List<String>{ 'receipt', 'strict', 'products' }) {
            FairMailerSendEmail.Request r = new FairMailerSendEmail.Request();
            r.sender = 'hello@acme.example';
            r.recipient = person.Email;
            r.templateSlug = slug;
            r.recordId = person.Id;
            r.idempotencyKey = 'fallback-' + slug;
            requests.add(r);
        }
        Test.startTest();
        List<FairMailerSendEmail.Result> results = FairMailerSendEmail.send(requests);
        Test.stopTest();
        System.assertEquals('missing_variable', results[1].errorCode);
        System.assertEquals('invalid_attachment', results[2].errorCode, 'A product list reads the record, and a Contact has none.');
        String sent = '';
        for (HttpRequest req : mock.seen) sent += req.getBody();
        System.assert(sent.contains('"Contact.FirstName":"there"'), sent);
        System.assert(!sent.contains('"strict"'), 'A required field is empty, so nothing is sent.');
    }
}
