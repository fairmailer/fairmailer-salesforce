@IsTest
private class FairMailerTemplateControllerTest {
    private class MockRouter implements HttpCalloutMock {
        public List<HttpRequest> seen = new List<HttpRequest>();
        public Integer postTemplateStatus = 200;
        public Integer patchTemplateStatus = 200;
        public Integer usageStatus = 200;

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
                        : '{"error":{"code":"forbidden","message":"manage scope required"}}'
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
}
