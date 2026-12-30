@IsTest
private class FairMailerWorkspaceTest {
    @TestSetup static void grantWorkspaceAccess() {
        Id admin=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        Id actor=UserInfo.getUserId();
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId=:actor AND PermissionSetId=:admin]==0)
            insert new PermissionSetAssignment(PermissionSetId=admin,AssigneeId=actor);
        System.runAs(new User(Id=actor)) {
            Contact c=new Contact(LastName='Reader',Email='user@example.org'); insert c;
            insert new FairMailer_Template__c(Name='Welcome',Slug__c='hello',Subject__c='Hi',
                Target_Object__c='Contact',Sync_Status__c='Synced');
        }
    }

    class Transient implements HttpCalloutMock {
        String key;
        Integer calls=0;
        public HttpResponse respond(HttpRequest req) {
            calls++;
            HttpResponse res=new HttpResponse();
            if (calls==1) {
                key=req.getHeader('Idempotency-Key');
                res.setStatusCode(429); res.setBody('{"error":{"code":"rate_limit_exceeded"}}');
            } else {
                System.assertEquals(key,req.getHeader('Idempotency-Key'));
                res.setStatusCode(202); res.setBody('{"id":"em_retried"}');
            }
            return res;
        }
    }
    @IsTest static void onlyPublishedTemplatesRunGeneratedFlows() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=[SELECT Id,Email FROM Contact WHERE LastName='Reader' LIMIT 1];
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=c.Id; req.sender='qa@example.org'; req.recipient=c.Email; req.retryPath='Email';
            req.templateSlug='hello'; req.idempotencyKey=c.Id+'-hello';
            Map<String,Object> draft=FairMailerTemplateController.saveTemplate(JSON.serialize(new Map<String,Object>{
                'id'=>[SELECT Id FROM FairMailer_Template__c WHERE Slug__c='hello'].Id,
                'slug'=>'hello','name'=>'Welcome','subject'=>'Edited','targetObject'=>'Contact','syncToFairMailer'=>false
            }));
            System.assertEquals('Synced',draft.get('syncStatus'),'Editing must not stop a running Flow.');
            System.assertEquals(true,draft.get('hasDraft'));
            update new FairMailer_Template__c(Id=(Id)draft.get('id'),Sync_Status__c='Local');
            System.assertEquals('template_not_synced',
                FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req})[0].errorCode);
            System.assertEquals(0,Limits.getCallouts());
        }
    }

    @IsTest static void transientLogged() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=[SELECT Id,Email FROM Contact WHERE LastName='Reader' LIMIT 1];
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=c.Id; req.sender='qa@example.org'; req.recipient=c.Email; req.retryPath='Email';
            req.templateSlug='hello'; req.idempotencyKey=c.Id+'-hello';
            Test.setMock(HttpCalloutMock.class,new Transient());
            Test.startTest();
            FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req});
            Map<String,Object> entry=FairMailerActivity.dashboard()[0];
            System.assertEquals('rate_limit_exceeded',entry.get('error'));
            System.assertEquals(true,entry.get('retryable'));
            String info=[SELECT RetryInfo__c FROM FairMailer_Activity__c LIMIT 1].RetryInfo__c;
            System.assert(!info.contains(c.Email));
            Test.stopTest();
        }
    }
    @IsTest static void retryGuard() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=[SELECT Id,Email FROM Contact WHERE LastName='Reader' LIMIT 1];
            Transient mock=new Transient();
            Test.setMock(HttpCalloutMock.class,mock);
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=c.Id; req.sender='qa@example.org'; req.recipient=c.Email; req.retryPath='Email';
            req.templateSlug='hello'; req.idempotencyKey=c.Id+'-hello';
            // Model a previous transaction. An Apex test cannot call out again after logging DML.
            FairMailerSendEmail.Result failure=new FairMailerSendEmail.Result();
            failure.retryable=true; failure.errorCode='rate_limit_exceeded';
            failure.requestHash=EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',
                Blob.valueOf(JSON.serialize(new Map<String,Object>{'from'=>req.sender,'to'=>c.Email,'template_id'=>'hello'}))));
            insert FairMailerActivity.logEntry(req,failure);
            mock.key=req.idempotencyKey;
            mock.calls=1;
            Test.startTest();
            Map<String,Object> entry=FairMailerActivity.dashboard()[0];
            System.assertEquals('rate_limit_exceeded',entry.get('error'));
            System.assertEquals(true,entry.get('retryable'));
            System.assert(!JSON.serialize(entry).contains(c.Email));
            Id entryId=(Id)entry.get('id');
            try {FairMailerActivity.retryAutomation(entryId,false);System.assert(false);}
            catch(AuraHandledException expected){System.assertEquals(1,mock.calls);}
            System.assertEquals('Queued',FairMailerActivity.retryAutomation(entryId,true));
            System.assertEquals(false,FairMailerActivity.dashboard()[0].get('retryable'));
            try {FairMailerActivity.retryAutomation(entryId,true);System.assert(false);}
            catch(AuraHandledException expected){System.assertEquals(2,mock.calls);}
            Test.stopTest();
        }
    }
    class Mock implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest req) {
            HttpResponse r=new HttpResponse();
            r.setStatusCode(200);
            if(req.getEndpoint().endsWith('/responses')){
                System.assertEquals(false,((Map<String,Object>)JSON.deserializeUntyped(req.getBody())).get('store'));
                r.setBody('{"output":[{"type":"message","content":[{"type":"output_text","text":"Test draft"}]}]}');
            } else if(req.getMethod()=='GET') r.setBody('{"status":"bounced"}');
            else {
                System.assert(req.getBody().contains('Summary.pdf'));
                System.assert(req.getBody().contains('terms.pdf'));
                r.setStatusCode(202);
                r.setBody('{"id":"em_sample"}');
            }
            return r;
        }
    }
    @IsTest static void recordSend() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=new Contact(LastName='Sample',Email='user@example.org'); insert c;
            ContentVersion f=new ContentVersion(Title='terms',PathOnClient='terms.pdf',VersionData=Blob.valueOf('sample'),FirstPublishLocationId=c.Id);
            insert f;
            FairMailerDesign.saveDefaultSender('sender@example.org');
            Test.setMock(HttpCalloutMock.class,new Mock());
            Test.startTest();
            Map<String,Object> view=FairMailerActivity.load(c.Id);
            System.assertEquals(c.Email,view.get('recipient'));
            System.assertEquals('sender@example.org',view.get('defaultSender'));
            Map<String,Object> res=FairMailerActivity.compose(c.Id,JSON.serialize(new Map<String,Object>{
                'sender'=>'owner@example.org','recipient'=>c.Email,'subject'=>'Test','textBody'=>'sample',
                'idempotencyKey'=>'key1','fileVersionId'=>f.Id,'attachPdf'=>true
            }));
            System.assertEquals(true,res.get('accepted'),String.valueOf(res));
            FairMailer_Activity__c log=[SELECT EmailId__c FROM FairMailer_Activity__c LIMIT 1];
            System.assertEquals('em_sample',log.EmailId__c);
            System.assertEquals(1,[SELECT COUNT() FROM Task WHERE WhoId=:c.Id AND Subject='FairMailer email queued']);
            Test.stopTest();
        }
    }
    @IsTest static void refreshAndReplay() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=new Contact(LastName='Sample'); insert c;
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=c.Id;
            req.idempotencyKey='key1';
            FairMailerSendEmail.Result accepted=new FairMailerSendEmail.Result();
            accepted.accepted=true;
            accepted.emailId='em_sample';
            FairMailer_Activity__c log=FairMailerActivity.logEntry(req,accepted);
            FairMailerActivity.logAll(new List<FairMailer_Activity__c>{log});
            System.assertNotEquals(null,log.Id);
            Test.setMock(HttpCalloutMock.class,new Mock());
            Test.startTest();
            System.assertEquals('bounced',FairMailerActivity.refreshStatus(c.Id,log.Id));
            FairMailerActivity.logAll(new List<FairMailer_Activity__c>{FairMailerActivity.logEntry(req,new FairMailerSendEmail.Result())});
            Test.stopTest();
            FairMailer_Activity__c saved=[SELECT EmailId__c,Status__c FROM FairMailer_Activity__c WHERE Id=:log.Id];
            System.assertEquals('em_sample',saved.EmailId__c);
            System.assertEquals('bounced',saved.Status__c);
            System.assertEquals(1,[SELECT COUNT() FROM Task WHERE WhoId=:c.Id]);
        }
    }
    @IsTest static void settings() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Test.setMock(HttpCalloutMock.class,new Mock());
            // Default brand seeded from Organization before any row exists.
            Map<String,String> seeded=FairMailerDesign.brand();
            System.assertEquals(UserInfo.getOrganizationName(),seeded.get('company'));
            System.assertEquals('#2563eb',seeded.get('color'));
            System.assertEquals('',seeded.get('defaultSender'));
            System.assertEquals('',seeded.get('pendingAutomation'));
            System.assertEquals(
                '100 Main St, Suite 2, Austin, TX 78701, US',
                FairMailerDesign.formatAddress('100 Main St\nSuite 2','Austin','TX','78701','US')
            );

            // Persisting pending automation before saveBrand seeds row and saves JSON.
            String pending='{"starter":"order-confirmation","slug":"order-conf"}';
            FairMailerDesign.savePendingAutomation(pending);
            System.assertEquals(pending,FairMailerDesign.brand().get('pendingAutomation'));

            // Reject oversized pending automation (>4000 chars).
            Boolean tooBig=false;
            try { FairMailerDesign.savePendingAutomation('x'.repeat(4001)); }
            catch(AuraHandledException expected){ tooBig=true; }
            System.assert(tooBig);

            // Save default sender preserves pending automation.
            FairMailerDesign.saveDefaultSender('orders@example.org');
            Map<String,String> afterSender=FairMailerDesign.brand();
            System.assertEquals('orders@example.org',afterSender.get('defaultSender'));
            System.assertEquals(pending,afterSender.get('pendingAutomation'));

            // Reject invalid default sender.
            Boolean badEmail=false;
            try { FairMailerDesign.saveDefaultSender('not-an-email'); }
            catch(AuraHandledException expected){ badEmail=true; }
            System.assert(badEmail);

            // saveBrand updates brand fields + defaultSender + taxId while preserving pendingAutomation.
            FairMailerDesign.saveBrand('Store','','#113355','Support','billing@example.org','12-3456789');
            Map<String,String> saved=FairMailerDesign.brand();
            System.assertEquals('Store',saved.get('company'));
            System.assertEquals('billing@example.org',saved.get('defaultSender'));
            System.assertEquals('12-3456789',saved.get('taxId'));
            System.assertEquals(pending,saved.get('pendingAutomation'));

            // Clearing pending automation and default sender keeps brand intact.
            FairMailerDesign.savePendingAutomation('');
            FairMailerDesign.saveDefaultSender('');
            Map<String,String> cleared=FairMailerDesign.brand();
            System.assertEquals('Store',cleared.get('company'));
            System.assertEquals('',cleared.get('defaultSender'));
            System.assertEquals('',cleared.get('pendingAutomation'));

            Test.startTest();
            System.assertEquals('Test draft',FairMailerDesign.draft('Write a receipt'));
            Test.stopTest();
        }
    }

    @IsTest static void dashboardResolvesLabelsAndSummary() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=[SELECT Id,Name,Email FROM Contact WHERE LastName='Reader' LIMIT 1];
            Case cs=new Case(AccountId=FairMailerCaseFixture.accountId(),Subject='Shipment delayed',Status='New');
            insert cs;
            cs=[SELECT Id,CaseNumber,Subject FROM Case WHERE Id=:cs.Id];

            Contact doomed=new Contact(LastName='Deleted');
            insert doomed;
            Id deletedId=doomed.Id;
            delete doomed;

            insert new List<FairMailer_Activity__c>{
                new FairMailer_Activity__c(
                    RecordId__c=String.valueOf(c.Id), EventKey__c='ev_dash_1',
                    Template__c='hello', EmailId__c='em_1', Status__c='delivered'
                ),
                new FairMailer_Activity__c(
                    RecordId__c=String.valueOf(cs.Id), EventKey__c='ev_dash_2',
                    Template__c='case-update', EmailId__c='em_2', Status__c='queued'
                ),
                new FairMailer_Activity__c(
                    RecordId__c=String.valueOf(deletedId), EventKey__c='ev_dash_3',
                    Template__c='hello', EmailId__c='em_3', Status__c='Test · bounced'
                ),
                new FairMailer_Activity__c(
                    RecordId__c='not-an-id', EventKey__c='ev_dash_4',
                    Template__c='hello', Status__c='failed'
                )
            };

            List<Map<String,Object>> rows=FairMailerActivity.dashboard();
            Map<String,Map<String,Object>> byRec=new Map<String,Map<String,Object>>();
            for (Map<String,Object> r : rows) {
                byRec.put((String)r.get('recordId'), r);
                System.assert(!JSON.serialize(r).contains(c.Email));
            }
            System.assertEquals('em_1', byRec.get(String.valueOf(c.Id)).get('emailId'));
            System.assertEquals('Contact', byRec.get(String.valueOf(c.Id)).get('objectLabel'));
            System.assertEquals('Reader', byRec.get(String.valueOf(c.Id)).get('recordLabel'));

            System.assertEquals('em_2', byRec.get(String.valueOf(cs.Id)).get('emailId'));
            System.assertEquals('Case', byRec.get(String.valueOf(cs.Id)).get('objectLabel'));
            String caseLabel=(String)byRec.get(String.valueOf(cs.Id)).get('recordLabel');
            System.assert(caseLabel.contains(cs.CaseNumber) && caseLabel.contains('Shipment delayed'), caseLabel);

            // Deleted record falls back to its RecordId__c while keeping objectLabel.
            System.assertEquals('Contact', byRec.get(String.valueOf(deletedId)).get('objectLabel'));
            System.assertEquals(String.valueOf(deletedId), byRec.get(String.valueOf(deletedId)).get('recordLabel'));
            // Non-ID falls back cleanly.
            System.assertEquals('', byRec.get('not-an-id').get('objectLabel'));
            System.assertEquals('not-an-id', byRec.get('not-an-id').get('recordLabel'));

            Map<String,Integer> summary=FairMailerActivity.summary7d();
            System.assertEquals(4, summary.get('total7d'));
            System.assertEquals(1, summary.get('delivered7d'));
            System.assertEquals(1, summary.get('queued7d'));
            System.assertEquals(2, summary.get('issues7d'));
        }
    }

    @IsTest static void linkedQuotePdf() {
        if (!Schema.getGlobalDescribe().containsKey('Quote')) return;
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Opportunity deal=new Opportunity(Name='Sale',StageName='Prospecting',CloseDate=Date.today()); insert deal;
            SObject quote=Schema.getGlobalDescribe().get('Quote').newSObject();
            quote.put('OpportunityId',deal.Id);
            quote.put('Name','Offer');
            insert quote;
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.latestQuotePdf=true;
            req.recordId=quote.Id;
            Boolean refused=false;
            try {FairMailerActivity.enrich(req,new Map<String,Object>());}
            catch(AuraHandledException expected){refused=true;}
            System.assert(refused);
            ContentVersion file=new ContentVersion(Title='Offer',PathOnClient='Offer.pdf',FirstPublishLocationId=quote.Id,VersionData=Blob.valueOf('QA'));
            insert file;
            Map<String,Object> payload=new Map<String,Object>();
            FairMailerActivity.enrich(req,payload);
            System.assertEquals(String.valueOf(file.Id),req.fileVersionId);
            System.assert(JSON.serialize(payload).contains('Offer.pdf'));
        }
    }

    @IsTest static void recipients() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=new Contact(LastName='Buyer',Email='buyer@example.org'); insert c;
            Opportunity deal=new Opportunity(Name='Sale',StageName='Prospecting',CloseDate=Date.today()); insert deal;
            System.assertEquals(null,FairMailerActivity.primaryContact(deal.Id));
            insert new OpportunityContactRole(ContactId=c.Id,OpportunityId=deal.Id,IsPrimary=true);
            System.assertEquals(c.Email,FairMailerActivity.load(deal.Id).get('recipient'));
            Case ticket=new Case(AccountId=FairMailerCaseFixture.accountId(),Subject='Question',Origin='Email',SuppliedEmail='support@example.org'); insert ticket;
            System.assertEquals(ticket.SuppliedEmail,FairMailerActivity.load(ticket.Id).get('recipient'));
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=ticket.Id; req.caseReplyTo='support@example.org'; req.subject='Re: question';
            Map<String,Object> payload=new Map<String,Object>();
            FairMailerActivity.threadCase(req,payload);
            String token=EmailMessages.getFormattedThreadingToken(ticket.Id);
            System.assertEquals(req.subject+' '+token,payload.get('subject'));
            System.assertEquals(req.caseReplyTo,payload.get('reply_to'));
            insert new FairMailer_Template__c(Name='Case',Slug__c='case-email',Subject__c='Case {{Case.CaseNumber}}',
                Target_Object__c='Case',Sync_Status__c='Synced');
            req.subject=null; req.templateSlug='case-email';
            payload.put('variables',new Map<String,Object>{'Case.CaseNumber'=>'123'});
            FairMailerActivity.threadCase(req,payload);
            System.assertEquals('Case 123 '+token,payload.get('subject'));
            req.recordId=c.Id;
            try {FairMailerActivity.threadCase(req,payload); System.assert(false);}
            catch(AuraHandledException expected){System.assertNotEquals(null,expected);}
        }
    }

    @IsTest static void itemsAndIsolation(){
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Product2 product = new Product2(Name='Example & Co',IsActive=true);
            insert product;
            Id book=Test.getStandardPricebookId();
            PricebookEntry pe=new PricebookEntry(Pricebook2Id=book,Product2Id=product.Id,UnitPrice=50,IsActive=true);
            insert pe;
            Opportunity o=new Opportunity(Name='Test',StageName='Prospecting',CloseDate=Date.today(),Pricebook2Id=book);
            insert o;
            insert new OpportunityLineItem(OpportunityId=o.Id,PricebookEntryId=pe.Id,Quantity=2,UnitPrice=50);
            String html=FairMailerActivity.lineItems(o.Id);
            System.assert(html.contains('Example &amp; Co'));
            System.assert(html.contains('100'));
            FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
            req.recordId=o.Id; req.includeItems=true; req.templateSlug='hosted';
            insert new FairMailer_Template__c(Name='Hosted',Slug__c='hosted',Subject__c='Hello {{name}}',
                Text_Body__c='Order {{name}}',Sync_Status__c='Synced');
            req.attachPdf=true;
            Map<String,Object> payload=new Map<String,Object>{'template_id'=>'hosted','variables'=>new Map<String,Object>{'name'=>'A&B'}};
            FairMailerActivity.enrich(req,payload);
            System.assertEquals(false,payload.containsKey('html'));
            System.assertEquals('hosted',payload.get('template_id'));
            System.assertEquals(1,((List<Object>)payload.get('line_items')).size());
            System.assert(JSON.serialize(payload.get('attachments')).contains('Summary.pdf'));
            req.templateSlug='unsynced';
            Boolean rejected=false;
            try {FairMailerActivity.enrich(req,new Map<String,Object>());}
            catch(QueryException expected){rejected=true;}
            System.assert(rejected);
            req.idempotencyKey='same-event';
            FairMailerSendEmail.Result failed=new FairMailerSendEmail.Result();
            failed.retryable=true;
            FairMailer_Activity__c row=FairMailerActivity.logEntry(req,failed);
            FairMailerActivity.logAll(new List<FairMailer_Activity__c>{row,row});
            System.assertEquals(1,[SELECT COUNT() FROM FairMailer_Activity__c WHERE Status__c='retryable']);
            System.assertEquals('Q1-Q2-Summary.pdf',FairMailerActivity.safeFilename('Q1/Q2\\Summary.pdf','pdf'));
            System.assertEquals('notes.txt',FairMailerActivity.safeFilename('..notes','txt'));
        }
    }

    class CaseThreadDeferredMock implements HttpCalloutMock {
        Boolean blockedOnce=false;
        public List<String> keys=new List<String>();
        public HttpResponse respond(HttpRequest req) {
            String idem=req.getHeader('Idempotency-Key');
            if (idem!=null && idem.startsWith('case-thread-') && !System.isQueueable() && !blockedOnce) {
                blockedOnce=true;
                CalloutException ex=new CalloutException();
                ex.setMessage('You have uncommitted work pending. Please commit or rollback before calling out');
                throw ex;
            }
            keys.add(idem);
            HttpResponse r=new HttpResponse();
            r.setStatusCode(202);
            r.setBody('{"id":"em_'+idem+'"}');
            return r;
        }
    }

    @IsTest static void caseThreadDefersUncommittedWorkAndPreservesOrder() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Contact c=[SELECT Id,Email FROM Contact WHERE LastName='Reader' LIMIT 1];
            Id accountId=FairMailerCaseFixture.accountId();
            Case cs1=new Case(AccountId=accountId,Subject='First Ticket',ContactId=c.Id,Status='New');
            Case cs2=new Case(AccountId=accountId,Subject='Second Ticket',ContactId=c.Id,Status='New');
            insert new List<Case>{cs1,cs2};

            FairMailerSendEmail.Request rCase1=new FairMailerSendEmail.Request();
            rCase1.sender='support@example.org'; rCase1.recipient=c.Email; rCase1.recordId=cs1.Id;
            rCase1.caseReplyTo='support@example.org'; rCase1.subject='Case 1'; rCase1.textBody='Body 1';
            rCase1.idempotencyKey='case-thread-1';

            FairMailerSendEmail.Request rPlain=new FairMailerSendEmail.Request();
            rPlain.sender='support@example.org'; rPlain.recipient=c.Email; rPlain.recordId=c.Id;
            rPlain.subject='Plain'; rPlain.textBody='Plain body'; rPlain.idempotencyKey='plain-1';

            FairMailerSendEmail.Request rCase2=new FairMailerSendEmail.Request();
            rCase2.sender='support@example.org'; rCase2.recipient=c.Email; rCase2.recordId=cs2.Id;
            rCase2.caseReplyTo='support@example.org'; rCase2.subject='Case 2'; rCase2.textBody='Body 2';
            rCase2.idempotencyKey='case-thread-2';

            CaseThreadDeferredMock mock=new CaseThreadDeferredMock();
            Test.setMock(HttpCalloutMock.class,mock);
            Test.startTest();
            List<FairMailerSendEmail.Result> results=FairMailerSendEmail.send(
                new List<FairMailerSendEmail.Request>{rCase1,rPlain,rCase2}
            );
            // Index order preserved: Cases deferred, plain Contact sent synchronously before Cases.
            System.assertEquals(true,results[0].deferred);
            System.assertEquals(false,results[0].accepted);
            System.assertEquals(true,results[1].accepted);
            System.assertEquals('em_plain-1',results[1].emailId);
            System.assertEquals(true,results[2].deferred);
            Test.stopTest();

            // Background Queueable delivered both deferred Cases cleanly with zero retryable error rows.
            System.assertEquals(0,[SELECT COUNT() FROM FairMailer_Activity__c WHERE Status__c='retryable']);
            System.assertEquals(3,[SELECT COUNT() FROM FairMailer_Activity__c WHERE Status__c='queued']);
            System.assertEquals(1,[SELECT COUNT() FROM FairMailer_Activity__c WHERE RecordId__c=:String.valueOf(cs1.Id) AND EmailId__c='em_case-thread-1']);
            System.assertEquals(1,[SELECT COUNT() FROM FairMailer_Activity__c WHERE RecordId__c=:String.valueOf(cs2.Id) AND EmailId__c='em_case-thread-2']);
        }
    }
}
