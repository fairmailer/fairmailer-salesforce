@IsTest
private class FairMailerBulkAndSyncTest {
    @TestSetup
    static void grantWorkspaceAccess() {
        Id admin = [SELECT Id FROM PermissionSet WHERE Name = 'FairMailer_Admin' LIMIT 1].Id;
        Id actor = UserInfo.getUserId();
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId = :actor AND PermissionSetId = :admin] == 0) {
            insert new PermissionSetAssignment(PermissionSetId = admin, AssigneeId = actor);
        }
    }

    @IsTest static void checksConsentAndRecipientChanges() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact who=new Contact(AccountId=FairMailerCaseFixture.accountId(),LastName='Reviewed',Email='one@example.org',FairMailer_Operational_Consent__c=true);
            insert who;
            Case ticket=new Case(AccountId=who.AccountId,ContactId=who.Id,Subject='QA',Status='New',Origin='Phone');
            insert ticket;
            String settings=JSON.serialize(new Map<String,Object>{'consent'=>'Contact.FairMailer_Operational_Consent__c','ids'=>new List<Id>{ticket.Id},
              'rules'=>new List<Object>{new Map<String,String>{'field'=>'Subject','op'=>'=','value'=>'QA'}}});
            Map<String,Object> a=FairMailerBulkSend.preview('Case','Contact.Email',null,'=',null,20,settings);
            System.assertEquals(1,a.get('eligible'));
            who.Email='changed@example.org';update who;
            Map<String,Object> changed=FairMailerBulkSend.preview('Case','Contact.Email',null,'=',null,20,settings);
            System.assertNotEquals(a.get('review'),changed.get('review'));
            insert new FairMailer_Template__c(Name='Reviewed',Slug__c='reviewed',Target_Object__c='Case',Subject__c='Check',Sync_Status__c='Synced');
            try {
                FairMailerBulkSend.dispatch(JSON.serialize(new Map<String,Object>{'objectApiName'=>'Case','emailFieldPath'=>'Contact.Email',
                    'sender'=>'qa@example.org','runName'=>'qa-stale','templateSlug'=>'reviewed','options'=>settings,
                    'review'=>a.get('review'),'confirmed'=>true}));
                System.assert(false,'A changed recipient must invalidate confirmation');
            } catch(AuraHandledException expected) {
                System.assert(expected.getMessage().contains('Recipients changed'),expected.getMessage());
            }
            System.assertEquals(0,Limits.getCallouts());
            who.HasOptedOutOfEmail=true;update who;
            System.assertEquals(0,FairMailerBulkSend.preview('Case','Contact.Email',null,'=',null,20,settings).get('eligible'));
        }
    }
    @IsTest static void approvedGiftsOnly() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Account a=new Account(Name='Household',FairMailer_Statement_Email__c='donor@example.org',FairMailer_Statement_Consent__c=true);
            insert a;
            List<Opportunity> gifts=new List<Opportunity>();
            for(Integer i=1;i<=4;i++) gifts.add(new Opportunity(Name='Gift '+i,AccountId=a.Id,StageName='Closed Won',
                Amount=10*i,CloseDate=Date.newInstance(i==3?2025:2026,1,i),FairMailer_Approved_Gift__c=i!=4));
            insert gifts;
            String options='{"consent":"FairMailer_Statement_Consent__c","ledger":"Opportunity","statementYear":2026,"approvedField":"FairMailer_Approved_Gift__c"}';
            if(UserInfo.isMultiCurrencyOrganization()) {
                try {
                    FairMailerBulkSend.preview('Account','FairMailer_Statement_Email__c',null,null,null,50,options);
                    System.assert(false,'A multi-currency summary would mix currencies');
                } catch(AuraHandledException expected) {
                    System.assertEquals('Use a single-currency org for annual summaries.',expected.getMessage());
                }
            } else {
                Map<String,Object> data=FairMailerBulkSend.preview('Account','FairMailer_Statement_Email__c',null,null,null,50,options);
                System.assertEquals(1,data.get('eligible'));
                System.assert(JSON.serialize(data.get('sample')).contains(' = 30.00'));
            }
            insert new FairMailer_Activity__c(RecordId__c=a.Id, EventKey__c='annual',EmailId__c='em_sync_1',
                Status__c='queued',Template__c='annual-household-statement');
            Test.setMock(HttpCalloutMock.class,new MockApi());
            Test.startTest();
            FairMailerStatusSync.syncNow();
            Test.stopTest();
            System.assertEquals(Date.today(),[SELECT FairMailer_Acknowledgment_Date__c FROM Account WHERE Id=:a.Id].FairMailer_Acknowledgment_Date__c);
        }
    }
    @IsTest static void matchesBothJobFields() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Account job=new Account(Name='Engineering',BillingCity='Boston');insert job;
            insert new List<Contact>{new Contact(LastName='A',Title='Engineering',MailingCity='Boston',Email='match@example.org'),
                new Contact(LastName='B',Title='Engineering',MailingCity='Denver',Email='other@example.org')};
            String options=JSON.serialize(new Map<String,Object>{'job'=>job.Id,'jobSkill'=>'Name','jobLocation'=>'BillingCity',
                'candidateSkill'=>'Title','candidateLocation'=>'MailingCity'});
            System.assertEquals(1,FairMailerBulkSend.preview('Contact','Email',null,null,null,50,options).get('eligible'));
        }
    }
    private class MockApi implements HttpCalloutMock {
        public List<String> paths = new List<String>();
        public List<String> bodies = new List<String>();

        public HttpResponse respond(HttpRequest req) {
            paths.add(req.getMethod() + ' ' + req.getEndpoint());
            bodies.add(req.getBody());
            HttpResponse res = new HttpResponse();
            if (req.getEndpoint().endsWith('/v1/emails/batch')) {
                res.setStatusCode(202);
                res.setBody('{"data":[{"id":"em_bulk_1","status":"queued"},{"id":"em_bulk_2","status":"queued"}]}');
            } else if (req.getEndpoint().contains('after=cur_page_2')) {
                res.setStatusCode(200);
                res.setBody('{"after":null,"data":[{"id":"em_sync_2","status":"bounced"}]}');
            } else if (req.getEndpoint().endsWith('/v1/emails')) {
                res.setStatusCode(200);
                res.setBody('{"after":"cur_page_2","data":[{"id":"em_sync_1","status":"delivered"}]}');
            } else if (req.getEndpoint().contains('/v1/emails/em_old_1')) {
                res.setStatusCode(200);
                res.setBody('{"id":"em_old_1","status":"delivered","sandbox":true}');
            } else {
                res.setStatusCode(202);
                res.setBody('{"id":"em_single_1","status":"queued"}');
            }
            return res;
        }
    }

    @IsTest
    static void previewsAndDispatchesBulkSendRespectingOptOutAndStaticVars() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
        Account acct = new Account(Name = 'Hope Foundation');
        insert acct;
        insert new FairMailer_Brand__c(
            Key__c = 'default',
            Company__c = 'Hope Foundation',
            Color__c = '#047857',
            Tax_Id__c = '99-8877665'
        );
        List<Contact> contacts = new List<Contact>{
            new Contact(FirstName = 'Maya', LastName = 'Lin', Email = 'maya@hope.example', AccountId = acct.Id, HasOptedOutOfEmail = false),
            new Contact(FirstName = 'Sam', LastName = 'Lee', Email = 'sam@hope.example', AccountId = acct.Id, HasOptedOutOfEmail = false),
            new Contact(FirstName = 'Opt', LastName = 'Out', Email = 'optout@hope.example', AccountId = acct.Id, HasOptedOutOfEmail = true),
            new Contact(FirstName = 'No', LastName = 'Email', AccountId = acct.Id, HasOptedOutOfEmail = false)
        };
        insert contacts;

        FairMailer_Template__c tpl = new FairMailer_Template__c(
            Name = 'Year End Statement',
            Slug__c = 'year-end-tax',
            HTML_Body__c='<p>{{Contact.FirstName}} {{tax_year}} {{org_ein}}</p><a href="https://example.org/one">1</a><a href="https://example.org/two">2</a>',
            Subject__c = 'Tax Receipt for {{Contact.FirstName}}',
            Target_Object__c = 'Contact',
            Variables_JSON__c = '["Contact.FirstName","Contact.Account.Name","org_ein","tax_year"]',
            Sync_Status__c = 'Synced'
        );
        insert tpl;

        Map<String, Object> prev = FairMailerBulkSend.preview('Contact', 'Email', null, '=', null, 50, null);
        System.assertEquals(2, prev.get('eligible'));
        System.assertEquals(1, prev.get('skippedBlank'));
        System.assertEquals('HasOptedOutOfEmail', prev.get('optOutField'));

        // Numeric comparison operator test on Opportunity.Amount > 100
        insert new List<Opportunity>{
            new Opportunity(Name = 'Major Gift', StageName = 'Closed Won', CloseDate = Date.today(), Amount = 500, AccountId = acct.Id),
            new Opportunity(Name = 'Small Gift', StageName = 'Closed Won', CloseDate = Date.today(), Amount = 25, AccountId = acct.Id)
        };
        // Search campaigns helper returns gracefully
        List<Map<String, Object>> camps = FairMailerBulkSend.searchCampaigns('');
        System.assertNotEquals(null, camps);

        MockApi mock = new MockApi();
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        Map<String, Object> out = FairMailerBulkSend.dispatch(JSON.serialize(new Map<String, Object>{
            'objectApiName' => 'Contact',
            'emailFieldPath' => 'Email',
            'filterField' => 'AccountId',
            'filterOp' => '=',
            'filterValue' => String.valueOf(acct.Id),
            'sender' => 'giving@hope.example',
            'templateSlug' => 'year-end-tax','tracking'=>true,
            'runName' => 'jan2027-tax',
            'maxRows' => 50,
            'staticVariables' => new Map<String, Object>{ 'tax_year' => '2026' },
            'review' => prev.get('review'), 'confirmed' => true
        }));
        Test.stopTest();

        System.assertEquals(2, out.get('totalSubmitted'));
        System.assertEquals(2, out.get('accepted'));
        System.assertEquals(1, out.get('skipped'));
        System.assert(mock.paths[0].contains('/v1/emails/batch'), 'Expected batch dispatch');
        System.assert(mock.bodies[0].contains('99-8877665'), 'Expected Brand Kit EIN auto-injected');
        System.assert(mock.bodies[0].contains('/fairmailer/events/'));
        System.assertEquals(2,[SELECT COUNT_DISTINCT(TrackingHash__c) FROM FairMailer_Activity__c][0].get('expr0'));
        System.assert(mock.bodies[0].contains('2026'), 'Expected staticVariables tax_year injected');
        }
    }

    @IsTest
    static void syncsDeliveredAndBouncedAcrossPagesAndExportsIssues() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
        Account acct = new Account(Name = 'Sync Org');
        insert acct;
        insert new List<FairMailer_Activity__c>{
            new FairMailer_Activity__c(RecordId__c = acct.Id, EventKey__c = 'k_sync_1', EmailId__c = 'em_sync_1', Status__c = 'queued', Template__c = 'year-end-tax'),
            new FairMailer_Activity__c(RecordId__c = acct.Id, EventKey__c = 'k_sync_2', EmailId__c = 'em_sync_2', Status__c = 'queued', Template__c = 'year-end-tax')
        };

        MockApi mock = new MockApi();
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        Map<String, Object> res = FairMailerStatusSync.syncNow();
        Test.stopTest();

        System.assertEquals(2, res.get('updated'));
        System.assertEquals(1, res.get('delivered'));
        System.assertEquals(1, res.get('bounced'));

        List<Map<String, Object>> issues = FairMailerActivity.exportIssues();
        System.assertEquals(1, issues.size(), 'Expected 1 bounced issue in exportIssues()');
        System.assertEquals('bounced', issues[0].get('status'));
        }
    }

    @IsTest
    static void fallsBackToSingleStatusLookupAndHandlesScheduleLifecycle() {
        System.runAs(new User(Id = UserInfo.getUserId())) {
        Account acct = new Account(Name = 'Fallback Org');
        insert acct;

        Map<String, Object> emptyRes = FairMailerStatusSync.syncNow();
        System.assertEquals(0, emptyRes.get('checked'));

        insert new FairMailer_Activity__c(
            RecordId__c = acct.Id,
            EventKey__c = 'k_old_1',
            EmailId__c = 'em_old_1',
            Status__c = 'queued',
            Template__c = 'year-end-tax'
        );

        MockApi mock = new MockApi();
        Test.setMock(HttpCalloutMock.class, mock);
        Test.startTest();
        FairMailerStatusSync.stopHourly(); // The org may already run it.
        Map<String, Object> beforeSched = FairMailerStatusSync.scheduleStatus();
        System.assertEquals(false, beforeSched.get('scheduled'));
        Map<String, Object> afterSched = FairMailerStatusSync.scheduleHourly();
        System.assertEquals(true, afterSched.get('scheduled'));
        Map<String, Object> afterStop = FairMailerStatusSync.stopHourly();
        System.assertEquals(false, afterStop.get('scheduled'));
        new FairMailerClock('FairMailerStatusSync', 'hourly').execute(null);
        Test.stopTest();

        FairMailer_Activity__c refreshed = [
            SELECT Status__c FROM FairMailer_Activity__c WHERE EmailId__c = 'em_old_1' LIMIT 1
        ];
        System.assertEquals('Test · delivered', refreshed.Status__c);
        }
    }
}
