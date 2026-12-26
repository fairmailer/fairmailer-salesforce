/** Alerts, health settings, composer extras, saved audiences, large runs, imports and the weekly summary. */
@IsTest
private class FairMailerCareTest {
    private class Api implements HttpCalloutMock {
        Integer code = 202;
        List<Map<String, Object>> bodies = new List<Map<String, Object>>();
        public HttpResponse respond(HttpRequest req) {
            HttpResponse res = new HttpResponse();
            res.setStatusCode(code);
            Object body = String.isBlank(req.getBody()) ? null : JSON.deserializeUntyped(req.getBody());
            if (body instanceof Map<String, Object>) bodies.add((Map<String, Object>) body);
            if (code != 202) res.setBody('{"error":{"code":"domain_not_verified"}}');
            else if (body instanceof List<Object>) {
                List<Object> data = new List<Object>();
                for (Object item : (List<Object>) body) data.add(new Map<String, Object>{ 'id' => 'em_b' + data.size() });
                res.setBody(JSON.serialize(new Map<String, Object>{ 'data' => data }));
            } else res.setBody('{"id":"em_care"}');
            return res;
        }
    }

    @TestSetup static void access() {
        Id actor = UserInfo.getUserId();
        Id admin = [SELECT Id FROM PermissionSet WHERE Name = 'FairMailer_Admin' LIMIT 1].Id;
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId = :actor AND PermissionSetId = :admin] == 0)
            insert new PermissionSetAssignment(PermissionSetId = admin, AssigneeId = actor);
        System.runAs(new User(Id = actor)) {
            Account a = new Account(Name = 'Care Co');
            insert a;
            insert new List<Contact>{
                new Contact(AccountId = a.Id, LastName = 'One', Email = 'one@example.org'),
                new Contact(AccountId = a.Id, LastName = 'Two', Email = 'two@example.org'),
                new Contact(AccountId = a.Id, LastName = 'Out', Email = 'out@example.org', HasOptedOutOfEmail = true)
            };
            insert new FairMailer_Template__c(Name = 'Care', Slug__c = 'care', Subject__c = 'Hi {{Contact.LastName}}',
                Text_Body__c = 'Dear {{Contact.LastName}}', HTML_Body__c = '<p>Dear</p>', Variables_JSON__c = '["Contact.LastName"]',
                Target_Object__c = 'Contact', Sync_Status__c = 'Synced');
        }
    }
    private static Contact person(String name) {
        return [SELECT Id, AccountId, Email FROM Contact WHERE LastName = :name AND Account.Name = 'Care Co'];
    }
    private static FairMailerSendEmail.Request flow(Contact c) {
        FairMailerSendEmail.Request req = new FairMailerSendEmail.Request();
        req.sender = 'qa@example.org';
        req.recipient = c.Email;
        req.recordId = c.Id;
        req.templateSlug = 'care';
        req.idempotencyKey = c.Id + '-care';
        return req;
    }

    @IsTest static void cleansRichText() {
        String html = FairMailerHtml.clean('<p class="x" onclick="a()">Hi <strong>Ada</strong> &amp; co</p><script>bad()</script>' +
            '<p><a href="https://example.org/a?b=1&amp;c=2" onclick="x">Plan</a> <a href="javascript:alert(1)">no</a></p><img src=x onerror=y>' +
            '<ul><li>One</li></ul> 1 < 2');
        System.assertEquals('<p style="margin:0">Hi <strong>Ada</strong> &amp; co</p><p style="margin:0">' +
            '<a href="https://example.org/a?b=1&amp;c=2">Plan</a> <a>no</a></p><ul><li>One</li></ul> 1 &lt; 2', html);
        String text = FairMailerHtml.plain(html);
        System.assert(text.contains('Hi Ada & co\nPlan (https://example.org/a?b=1&c=2)'), text);
        System.assert(text.contains('- One'), text);
        System.assertEquals('', FairMailerHtml.clean(null));
    }

    @IsTest static void composesWithCopiesAndLogsElsewhere() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            FairMailerHealth.save('keepContent', true);
            Contact c = person('One');
            Api api = new Api();
            Test.setMock(HttpCalloutMock.class, api);
            Test.startTest();
            Map<String, Object> result = FairMailerActivity.compose(c.Id, JSON.serialize(new Map<String, Object>{
                'sender' => 'qa@example.org', 'recipient' => c.Email, 'cc' => 'two@example.org; boss@example.org', 'subject' => 'Plan',
                'htmlBody' => '<p>Hello <em>you</em></p>', 'logRecordId' => c.AccountId, 'idempotencyKey' => 'k1' }));
            Test.stopTest();
            System.assertEquals(true, result.get('accepted'), String.valueOf(result));
            System.assertEquals(2, ((List<Object>) api.bodies[0].get('cc')).size());
            System.assertEquals('Hello you', api.bodies[0].get('text'));
            System.assert(((String) api.bodies[0].get('html')).contains('<em>you</em>'));
            FairMailer_Activity__c row = [SELECT RecordId__c, Subject__c, Body__c, Recipient__c FROM FairMailer_Activity__c];
            System.assertEquals(String.valueOf(c.AccountId), row.RecordId__c);
            System.assertEquals('Plan', row.Subject__c);
            System.assertEquals('Hello you', row.Body__c);
            System.assert(row.Recipient__c.contains('boss@example.org'));
            Task t = [SELECT WhoId, WhatId FROM Task WHERE WhatId = :c.AccountId];
            System.assertEquals(c.Id, t.WhoId);
            try {
                FairMailerActivity.compose(c.Id, '{"sender":"qa@example.org","recipient":"a@example.org","cc":"wrong","idempotencyKey":"k2"}');
                System.assert(false, 'A broken Cc address must stop the send');
            } catch (AuraHandledException expected) {
                System.assert(expected.getMessage().contains('wrong'));
            }
        }
    }

    @IsTest static void keepsNothingByDefaultAndSuggestsPeople() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Contact c = person('One');
            Opportunity deal = new Opportunity(Name = 'Deal', StageName = 'Prospecting', CloseDate = Date.today(), AccountId = c.AccountId);
            insert deal;
            insert new List<OpportunityContactRole>{
                new OpportunityContactRole(OpportunityId = deal.Id, ContactId = c.Id, Role = 'Decision Maker', IsPrimary = true),
                new OpportunityContactRole(OpportunityId = deal.Id, ContactId = person('Out').Id)
            };
            System.assertEquals(1, ((List<Object>) FairMailerActivity.load(deal.Id).get('people')).size());
            System.assertEquals(2, ((List<Object>) FairMailerActivity.load(c.AccountId).get('people')).size());
            // Contact roles also work as a bulk audience.
            Map<String, Object> roles = FairMailerBulkSend.preview('OpportunityContactRole', 'Contact.Email', 'OpportunityId', '=', deal.Id, 50, '{}');
            System.assertEquals(1, roles.get('eligible'));
            System.assertEquals('One', ((List<Map<String, String>>) roles.get('sample'))[0].get('label'));
            Test.setMock(HttpCalloutMock.class, new Api());
            Test.startTest();
            FairMailerSendEmail.Request req = flow(c);
            req.logRecordId = deal.Id;
            FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{ req });
            Test.stopTest();
            FairMailer_Activity__c row = [SELECT RecordId__c, Body__c FROM FairMailer_Activity__c];
            System.assertEquals(String.valueOf(deal.Id), row.RecordId__c);
            System.assertEquals(null, row.Body__c);
        }
    }

    @IsTest static void keepsTemplateText() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            FairMailerHealth.save('keepContent', true);
            Test.setMock(HttpCalloutMock.class, new Api());
            Test.startTest();
            FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{ flow(person('One')) });
            Test.stopTest();
            FairMailer_Activity__c row = [SELECT Subject__c, Body__c FROM FairMailer_Activity__c];
            System.assertEquals('Hi One', row.Subject__c);
            System.assertEquals('Dear One', row.Body__c);
        }
    }

    @IsTest static void alertsOncePerHour() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            System.assertEquals(true, ((Map<String, Object>) FairMailerHealth.save('alerts', true).get('alerts')).get('me'));
            Api api = new Api();
            api.code = 422;
            Test.setMock(HttpCalloutMock.class, api);
            Test.startTest();
            FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{ flow(person('One')), flow(person('Two')) });
            System.assertEquals(new List<String>{ '2 emails were not sent' }, FairMailerAlerts.sent);
            FairMailerAlerts.failures(new List<FairMailerSendEmail.Request>{ flow(person('One')) }, 'x');
            Test.stopTest();
            System.assertEquals(1, FairMailerAlerts.sent.size());
            Map<String, Object> health = FairMailerHealth.load();
            System.assertEquals('domain_not_verified', ((List<Map<String, Object>>) health.get('reasons'))[0].get('code'));
            System.assertEquals(false, ((Map<String, Object>) FairMailerHealth.save('alerts', false).get('alerts')).get('me'));
        }
    }

    @IsTest static void alertsOnBounceSpike() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            FairMailerHealth.save('alerts', true);
            List<FairMailer_Activity__c> rows = new List<FairMailer_Activity__c>();
            for (Integer i = 0; i < 10; i++) rows.add(new FairMailer_Activity__c(EventKey__c = 'b' + i, Status__c = i < 4 ? 'bounced' : 'delivered'));
            insert rows;
            FairMailerAlerts.bounces();
            System.assertEquals(0, FairMailerAlerts.sent.size());
            insert new FairMailer_Activity__c(EventKey__c = 'b10', Status__c = 'bounced');
            FairMailerAlerts.bounces();
            FairMailerAlerts.bounces();
            System.assertEquals(new List<String>{ 'More emails are bouncing' }, FairMailerAlerts.sent);
        }
    }

    @IsTest static void largeFilesGoToTheBackground() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Contact c = person('One');
            List<ContentVersion> files = new List<ContentVersion>();
            for (Integer i = 0; i < 2; i++) files.add(new ContentVersion(Title = 'File ' + i, PathOnClient = 'f' + i + '.txt',
                FirstPublishLocationId = c.Id, VersionData = Blob.valueOf('x'.repeat(400000))));
            insert files;
            Api api = new Api();
            Test.setMock(HttpCalloutMock.class, api);
            Map<String, Object> message = new Map<String, Object>{ 'sender' => 'qa@example.org', 'recipient' => c.Email,
                'subject' => 'Files', 'textBody' => 'Attached', 'idempotencyKey' => 'files', 'fileVersionId' => files[0].Id + ',' + files[1].Id };
            Test.startTest();
            System.assertEquals(true, FairMailerActivity.compose(c.Id, JSON.serialize(message)).get('deferred'));
            Test.stopTest();
            System.assertEquals(2, ((List<Object>) api.bodies[0].get('attachments')).size());
            System.assertEquals('em_care', [SELECT EmailId__c FROM FairMailer_Activity__c].EmailId__c);
        }
    }

    @IsTest static void savesAudiences() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            FairMailerAudience.save('Clients', 'Contact', '{"email":"Email"}');
            List<Map<String, Object>> saved = FairMailerAudience.save(' Clients ', 'Contact', '{"email":"Other"}');
            System.assertEquals(1, saved.size());
            System.assertEquals('{"email":"Other"}', saved[0].get('settings'));
            System.assertEquals(0, FairMailerAudience.remove((Id) saved[0].get('id')).size());
            System.assertNotEquals(null, FairMailerAudience.sources('Contact', ''));
        }
    }

    @IsTest static void sendsGroupsAndChecksConsentAgain() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Contact one = person('One'), two = person('Two');
            String payload = JSON.serialize(new Map<String, Object>{ 'confirmed' => true, 'objectApiName' => 'Contact', 'emailFieldPath' => 'Email',
                'sender' => 'qa@example.org', 'templateSlug' => 'care', 'runName' => 'large-run', 'maxRows' => 5000, 'options' => '{}' });
            Api api = new Api();
            Test.setMock(HttpCalloutMock.class, api);
            List<Id> pool = new List<Id>{ one.Id, two.Id, person('Out').Id };
            Test.startTest();
            Id job = Database.executeBatch(new FairMailerBulkRun(payload, pool), 200);
            System.assertNotEquals(null, FairMailerBulkRun.status(job, false).get('state'));
            Test.stopTest();
            System.assertEquals(2, [SELECT COUNT() FROM FairMailer_Activity__c WHERE Status__c = 'queued']);
            System.assertEquals('Completed', FairMailerBulkRun.status(job, false).get('state'));
        }
    }

    @IsTest static void weeklySummary() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            FairMailer_Activity__c row = new FairMailer_Activity__c(EventKey__c = 'w1', Status__c = 'delivered', Template__c = 'care');
            insert row;
            Test.setCreatedDate(row.Id, System.now().addDays(-2));
            Test.startTest();
            Map<String, Object> health = FairMailerHealth.save('weekly', true);
            System.assertEquals(true, ((Map<String, Object>) health.get('weekly')).get('me'));
            System.assertEquals(1, [SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name = :FairMailerReport.JOB_NAME]);
            List<Messaging.SingleEmailMessage> mails = FairMailerReport.compose();
            System.assertEquals(1, mails.size());
            System.assert(mails[0].getSubject().contains('100.0% delivered'), mails[0].getSubject());
            System.assert(mails[0].getHtmlBody().contains('care'));
            new FairMailerReport().call('weekly', null);
            FairMailerHealth.save('weekly', false);
            Test.stopTest();
            System.assertEquals(0, FairMailerReport.compose().size());
        }
    }

    @IsTest static void readsSalesforceTemplates() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            EmailTemplate t = new EmailTemplate(Name = 'Care import', DeveloperName = 'FairMailer_Care_Import', TemplateType = 'text',
                FolderId = UserInfo.getUserId(), Subject = 'Hi {!Contact.FirstName}', Body = 'Hello', IsActive = true);
            insert t;
            System.assertEquals(1, FairMailerImport.search('Care import').size());
            System.assertEquals('Hi {!Contact.FirstName}', FairMailerImport.read(new List<Id>{ t.Id })[0].get('subject'));
            try {
                FairMailerImport.read(new List<Id>());
                System.assert(false);
            } catch (AuraHandledException expected) {
                System.assert(expected.getMessage().contains('1 to 20'));
            }
        }
    }

    @IsTest static void trackingSetup() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
            Map<String, Object> status = FairMailerTracking.status();
            System.assertNotEquals(null, status.get('sites'));
            List<Site> sites = [SELECT Id, Name FROM Site WHERE Status = 'Active' LIMIT 1];
            if (sites.isEmpty()) {
                try {
                    FairMailerHealth.enableTracking(null, 'key');
                    FairMailerHealth.enableTracking(UserInfo.getOrganizationId(), 'access');
                    System.assert(false);
                } catch (AuraHandledException expected) {
                    System.assert(expected.getMessage().contains('site'), expected.getMessage());
                }
            } else {
                FairMailerHealth.enableTracking(sites[0].Id, 'key');
                System.assertEquals(sites[0].Name, [SELECT Site__c FROM FairMailer_EventSeed__c WHERE Name = 'v1'].Site__c);
            }
        }
    }
}
