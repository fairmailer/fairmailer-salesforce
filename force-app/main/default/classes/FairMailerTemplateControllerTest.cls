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
            res.setStatusCode(404);
            res.setBody('{"error":{"code":"not_found","message":"unknown"}}');
            return res;
        }
    }

    @IsTest
    static void bootstrapAndPageControllerReturnValidOrigins() {
        FairMailerBuilderPageController pageCtrl = new FairMailerBuilderPageController();
        System.assert(pageCtrl.getLexOrigin().startsWith('https://'));

        Map<String, Object> boot = FairMailerTemplateController.getBootstrapData();
        System.assert(((String) boot.get('vfOrigin')).startsWith('https://'));
        System.assert(((String) boot.get('vfPageUrl')).contains('/apex/FairMailerTemplateBuilder'));
        System.assert(((String) boot.get('lexOrigin')).startsWith('https://'));
        System.assertNotEquals(null, boot.get('objects'));
        System.assert(!FairMailerTemplateController.getObjectFields('Contact').isEmpty());

        Account acct = new Account(Name = 'Studio Test Co');
        insert acct;
        Contact con = new Contact(FirstName = 'Linus', LastName = 'Torvalds', Email = 'linus@example.org', AccountId = acct.Id);
        insert con;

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
        System.assertEquals(0, mock.seen.size());
        mock.usageStatus = 401;
        System.assertEquals('invalid', FairMailerTemplateController.checkConnection().get('issue'));
        mock.usageStatus = 503;
        System.assertEquals('unavailable', FairMailerTemplateController.checkConnection().get('issue'));
    }
}
