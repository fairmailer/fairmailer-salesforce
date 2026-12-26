@IsTest
private class FairMailerSendEmailTest {
    private class Server implements HttpCalloutMock {
        public List<HttpRequest> seen = new List<HttpRequest>();
        private final Integer status;
        private final String body;

        public Server(Integer status, String body) {
            this.status = status;
            this.body = body;
        }

        public HttpResponse respond(HttpRequest request) {
            seen.add(request);
            HttpResponse response = new HttpResponse();
            response.setStatusCode(status);
            response.setBody(body);
            return response;
        }
    }

    private class Unreachable implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest request) {
            CalloutException error = new CalloutException();
            error.setMessage('Read timed out');
            throw error;
        }
    }

    private static FairMailerSendEmail.Request receipt(String key) {
        FairMailerSendEmail.Request request = new FairMailerSendEmail.Request();
        request.sender = 'orders@example.com';
        request.recipient = 'customer@example.org';
        request.subject = 'Receipt';
        request.textBody = 'Thanks';
        request.idempotencyKey = key;
        return request;
    }

    private static List<FairMailerSendEmail.Result> run(
        HttpCalloutMock server,
        List<FairMailerSendEmail.Request> requests
    ) {
        Test.setMock(HttpCalloutMock.class, server);
        Test.startTest();
        List<FairMailerSendEmail.Result> results = FairMailerSendEmail.send(requests);
        Test.stopTest();
        return results;
    }

    @IsTest
    static void returnsTheIdAndKeepsTheKeyOutOfApex() {
        Server server = new Server(202, '{"id":"em_1","status":"queued"}');
        FairMailerSendEmail.Result result = run(
            server,
            new List<FairMailerSendEmail.Request>{ receipt('order-1') }
        )[0];

        System.assertEquals(true, result.accepted);
        System.assertEquals('em_1', result.emailId);
        HttpRequest sent = server.seen[0];
        System.assertEquals('order-1', sent.getHeader('Idempotency-Key'));
        System.assertEquals('callout:FairMailer/v1/emails', sent.getEndpoint());
        // The External Credential adds the key outside Apex.
        System.assertEquals(null, sent.getHeader('Authorization'));
    }

    @IsTest
    static void saysWhetherAFailureMayBeRetried() {
        Server limited = new Server(429, '{"error":{"code":"rate_limit_exceeded","message":"Slow down"}}');
        FairMailerSendEmail.Result result = run(
            limited,
            new List<FairMailerSendEmail.Request>{ receipt('order-2') }
        )[0];

        System.assertEquals(false, result.accepted);
        System.assertEquals('rate_limit_exceeded', result.errorCode);
        System.assertEquals(true, result.retryable);
    }

    @IsTest
    static void doesNotRetryARejectedRequest() {
        Server refused = new Server(403, '{"error":{"code":"domain_not_verified","message":"Verify it"}}');
        FairMailerSendEmail.Result result = run(
            refused,
            new List<FairMailerSendEmail.Request>{ receipt('order-3') }
        )[0];

        System.assertEquals(false, result.retryable);
    }

    @IsTest
    static void aTimeoutIsSafeToRetry() {
        FairMailerSendEmail.Result result = run(
            new Unreachable(),
            new List<FairMailerSendEmail.Request>{ receipt('order-4') }
        )[0];

        System.assertEquals('network_error', result.errorCode);
        System.assertEquals(true, result.retryable);
    }

    @IsTest
    static void needsABodyAndAKeyBeforeCalling() {
        Server server = new Server(202, '{"id":"em_1"}');
        FairMailerSendEmail.Request noBody = receipt('order-5');
        noBody.textBody = null;
        List<FairMailerSendEmail.Result> results = run(
            server,
            new List<FairMailerSendEmail.Request>{ noBody, receipt('') }
        );

        System.assertEquals('invalid_request', results[0].errorCode);
        System.assertEquals('invalid_request', results[1].errorCode);
        System.assertEquals(0, server.seen.size());
    }

    @IsTest
    static void sendsHostedTemplateWithAutoResolvedRecordFieldsAndOverrides() {
        Account acct = new Account(Name = 'Acme Industries');
        insert acct;
        Contact c = new Contact(FirstName = 'Ada', LastName = 'Lovelace', Email = 'ada@example.org', AccountId = acct.Id);
        insert c;
        FairMailer_Template__c tpl = new FairMailer_Template__c(
            Name = 'Welcome',
            Slug__c = 'welcome-flow',
            Subject__c = 'Welcome {{Contact.FirstName}}',
            Target_Object__c = 'Contact',
            Variables_JSON__c = '["Contact.FirstName","Contact.Account.Name","custom_note"]',
            Sync_Status__c = 'Synced'
        );
        insert tpl;

        FairMailerSendEmail.Request req = new FairMailerSendEmail.Request();
        req.sender = 'hello@example.com';
        req.recipient = 'ada@example.org';
        req.idempotencyKey = 'tpl-' + c.Id;
        req.templateSlug = 'welcome-flow';
        req.recordId = c.Id;
        req.variablesJson = '{"custom_note":"VIP"}';
        req.cc = 'ops@example.com, audit@example.com';
        req.bcc = 'archive@example.com';
        req.scheduledAt = '2026-12-15T10:00:00Z';
        req.tagsJson = '{"flow":"welcome"}';

        Server server = new Server(202, '{"id":"em_tpl_1","status":"queued"}');
        FairMailerSendEmail.Result res = run(server, new List<FairMailerSendEmail.Request>{ req })[0];

        System.assertEquals(true, res.accepted);
        System.assertEquals('em_tpl_1', res.emailId);
        Map<String, Object> sentBody = (Map<String, Object>) JSON.deserializeUntyped(server.seen[0].getBody());
        System.assertEquals('welcome-flow', sentBody.get('template_id'));
        Map<String, Object> vars = (Map<String, Object>) sentBody.get('variables');
        System.assertEquals('Ada', vars.get('Contact.FirstName'));
        System.assertEquals('Acme Industries', vars.get('Contact.Account.Name'));
        System.assertEquals('VIP', vars.get('custom_note'));
        System.assertEquals('2026-12-15T10:00:00Z', sentBody.get('scheduled_at'));
    }

    @IsTest
    static void rejectsInvalidVariablesOrTagsJson() {
        FairMailerSendEmail.Request badVars = new FairMailerSendEmail.Request();
        badVars.sender = 'hello@example.com';
        badVars.recipient = 'ada@example.org';
        badVars.idempotencyKey = 'bad-vars';
        badVars.templateSlug = 'welcome-flow';
        badVars.variablesJson = '{not-json}';

        FairMailerSendEmail.Request badTags = receipt('bad-tags');
        badTags.tagsJson = '[1,2,3]';

        Server server = new Server(202, '{"id":"em_x"}');
        List<FairMailerSendEmail.Result> results = run(
            server,
            new List<FairMailerSendEmail.Request>{ badVars, badTags }
        );

        System.assertEquals('invalid_request', results[0].errorCode);
        System.assertEquals('invalid_request', results[1].errorCode);
        System.assertEquals(0, server.seen.size());
    }

    @IsTest
    static void sendsMultipleRequestsViaBatchEndpoint() {
        List<FairMailerSendEmail.Request> requests = new List<FairMailerSendEmail.Request>();
        for (Integer i = 0; i < 120; i++) {
            requests.add(receipt('bulk-' + i));
        }
        Server server = new Server(202, '{"data":[{"id":"em_batch_1","status":"queued"}]}');
        List<FairMailerSendEmail.Result> results = run(server, requests);

        System.assertEquals(true, results[0].accepted);
        System.assertEquals(true, results[119].accepted);
        // 120 messages pack into 3 HTTP callouts (50 + 50 + 20) via POST /v1/emails/batch.
        System.assertEquals(3, server.seen.size());
        System.assertEquals('callout:FairMailer/v1/emails/batch', server.seen[0].getEndpoint());
        System.assert(server.seen[0].getHeader('Idempotency-Key').startsWith('batch-'));
    }

    @IsTest
    static void bulkifiesSoqlAcrossMultiRecordTemplateSends() {
        Account acct = new Account(Name = 'Batch Nonprofit');
        insert acct;
        List<Contact> contacts = new List<Contact>();
        for (Integer i = 0; i < 10; i++) {
            contacts.add(new Contact(FirstName = 'Donor' + i, LastName = 'Test', Email = 'donor' + i + '@example.org', AccountId = acct.Id));
        }
        insert contacts;
        FairMailer_Template__c tpl = new FairMailer_Template__c(
            Name = 'Donation Receipt',
            Slug__c = 'npsp-receipt',
            Subject__c = 'Thank you {{Contact.FirstName}}',
            Target_Object__c = 'Contact',
            Variables_JSON__c = '["Contact.FirstName","Contact.Account.Name"]',
            Sync_Status__c = 'Synced'
        );
        insert tpl;

        List<FairMailerSendEmail.Request> reqs = new List<FairMailerSendEmail.Request>();
        for (Contact c : contacts) {
            FairMailerSendEmail.Request req = new FairMailerSendEmail.Request();
            req.sender = 'giving@example.org';
            req.recipient = c.Email;
            req.templateSlug = 'npsp-receipt';
            req.recordId = c.Id;
            req.idempotencyKey = c.Id + '-npsp-receipt';
            reqs.add(req);
        }

        Server server = new Server(202, '{"data":[{"id":"em_b1","status":"queued"}]}');
        Test.setMock(HttpCalloutMock.class, server);
        Test.startTest();
        Integer queriesBefore = Limits.getQueries();
        List<FairMailerSendEmail.Result> results = FairMailerSendEmail.send(reqs);
        Integer queriesUsed = Limits.getQueries() - queriesBefore;
        Test.stopTest();

        System.assertEquals(10, results.size());
        System.assertEquals(true, results[0].accepted);
        System.assertEquals(1, server.seen.size(), 'All 10 emails should pack into 1 batch callout');
        System.assert(queriesUsed <= 5, 'Expected bulkified SOQL (<=5 queries), used ' + queriesUsed);
    }

    @IsTest
    static void batchesEnrichedPdfSummaries() {
        List<Contact> contacts = new List<Contact>();
        for (Integer i = 0; i < 3; i++) {
            contacts.add(new Contact(LastName = 'Pdf' + i, Email = 'pdf' + i + '@example.org'));
        }
        insert contacts;

        List<FairMailerSendEmail.Request> pdfReqs = new List<FairMailerSendEmail.Request>();
        for (Contact c : contacts) {
            FairMailerSendEmail.Request r = receipt('pdf-' + c.Id);
            r.recipient = c.Email;
            r.recordId = c.Id;
            r.attachPdf = true;
            pdfReqs.add(r);
        }
        Server pdfServer = new Server(202, '{"data":[{"id":"em_p0"},{"id":"em_p1"},{"id":"em_p2"}]}');
        List<FairMailerSendEmail.Result> pdfResults = run(pdfServer, pdfReqs);

        System.assertEquals(1, pdfServer.seen.size(), 'PDF summaries should pack into 1 batch callout');
        System.assertEquals('callout:FairMailer/v1/emails/batch', pdfServer.seen[0].getEndpoint());
        System.assertEquals(true, pdfResults[0].accepted);
        System.assertEquals('em_p2', pdfResults[2].emailId);
        System.assert(pdfServer.seen[0].getBody().contains('Summary.pdf'));
    }

    @IsTest
    static void splitsBatchesAtPayloadByteCap() {
        // Byte cap splits large inline bodies across multiple batch callouts safely under 2 MiB.
        String largeText = 'a'.repeat(500000);
        List<FairMailerSendEmail.Request> bigReqs = new List<FairMailerSendEmail.Request>();
        for (Integer i = 0; i < 4; i++) {
            FairMailerSendEmail.Request r = receipt('big-' + i);
            r.textBody = largeText;
            bigReqs.add(r);
        }
        Server bigServer = new Server(202, '{"data":[{"id":"em_b0"},{"id":"em_b1"}]}');
        List<FairMailerSendEmail.Result> bigResults = run(bigServer, bigReqs);

        System.assertEquals(2, bigServer.seen.size(), '4 x 500 KB messages should split into 2 batches under 1.4 MB');
        for (HttpRequest req : bigServer.seen) {
            System.assertEquals('callout:FairMailer/v1/emails/batch', req.getEndpoint());
            System.assert(Blob.valueOf(req.getBody()).size() <= 1450000);
        }
        System.assertEquals(true, bigResults[3].accepted);
    }

    @IsTest static void trackedFlowAction() {
        Server server=new Server(202,'{"id":"em_flow","status":"queued"}');
        FairMailerSendEmail.Request req=receipt('flow-event');
        req.recordId='003000000000001';
        req.tracking=true;
        req.textBody='https://example.org/a?x=1&y=2\nhttps://example.org/b';
        FairMailerSendEmail.Request copied=receipt('cc');
        copied.tracking=true;copied.recordId=req.recordId;copied.cc='cc@example.org';
        List<FairMailerSendEmail.Result> results=run(server,new List<FairMailerSendEmail.Request>{req,copied});
        System.assertEquals('tracking_unavailable',results[1].errorCode);
        System.assertEquals(1,server.seen.size());
        System.assertEquals(2,req.linkMap.split(',').size());
        System.assert(server.seen[0].getBody().contains('/fairmailer/events/'));
    }
}
