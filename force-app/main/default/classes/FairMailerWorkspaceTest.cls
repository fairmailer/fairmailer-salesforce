@IsTest
private class FairMailerWorkspaceTest {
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
        Contact c=new Contact(LastName='Sample',Email='user@example.org'); insert c;
        ContentVersion f=new ContentVersion(Title='terms',PathOnClient='terms.pdf',VersionData=Blob.valueOf('sample'),FirstPublishLocationId=c.Id);
        insert f;
        Test.setMock(HttpCalloutMock.class,new Mock());
        Test.startTest();
        Map<String,Object> view=FairMailerActivity.load(c.Id);
        System.assertEquals(c.Email,view.get('recipient'));
        Map<String,Object> res=FairMailerActivity.compose(c.Id,JSON.serialize(new Map<String,Object>{
            'sender'=>'owner@example.org','recipient'=>c.Email,'subject'=>'Test','textBody'=>'sample',
            'idempotencyKey'=>'key1','fileVersionId'=>f.Id,'attachPdf'=>true
        }));
        System.assertEquals(true,res.get('accepted'),String.valueOf(res));
        FairMailer_Activity__c log=[SELECT EmailId__c FROM FairMailer_Activity__c LIMIT 1];
        System.assertEquals('em_sample',log.EmailId__c);
        Test.stopTest();
    }
    @IsTest static void refreshAndReplay() {
        Contact c=new Contact(LastName='Sample'); insert c;
        FairMailerSendEmail.Request req=new FairMailerSendEmail.Request();
        req.recordId=c.Id;
        req.idempotencyKey='key1';
        FairMailerSendEmail.Result accepted=new FairMailerSendEmail.Result();
        accepted.accepted=true;
        accepted.emailId='em_sample';
        FairMailer_Activity__c log=FairMailerActivity.logEntry(req,accepted);
        insert log;
        Test.setMock(HttpCalloutMock.class,new Mock());
        Test.startTest();
        System.assertEquals('bounced',FairMailerActivity.refreshStatus(c.Id,log.Id));
        FairMailerActivity.logAll(new List<FairMailer_Activity__c>{FairMailerActivity.logEntry(req,new FairMailerSendEmail.Result())});
        Test.stopTest();
        FairMailer_Activity__c saved=[SELECT EmailId__c,Status__c FROM FairMailer_Activity__c WHERE Id=:log.Id];
        System.assertEquals('em_sample',saved.EmailId__c);
        System.assertEquals('bounced',saved.Status__c);
    }
    @IsTest static void settings() {
        Test.setMock(HttpCalloutMock.class,new Mock());
        FairMailerDesign.saveBrand('Store','','#113355','Support');
        System.assertEquals('Store',FairMailerDesign.brand().get('company'));
        Test.startTest();
        System.assertEquals('Test draft',FairMailerDesign.draft('Write a receipt'));
        Test.stopTest();
    }

    @IsTest static void itemsAndIsolation(){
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
        Boolean rejected=false;
        try {FairMailerActivity.enrich(req,new Map<String,Object>());}
        catch(AuraHandledException expected){rejected=true;}
        System.assert(rejected);
        req.idempotencyKey='same-event';
        FairMailerSendEmail.Result failed=new FairMailerSendEmail.Result();
        failed.retryable=true;
        FairMailer_Activity__c row=FairMailerActivity.logEntry(req,failed);
        FairMailerActivity.logAll(new List<FairMailer_Activity__c>{row,row});
        System.assertEquals(1,[SELECT COUNT() FROM FairMailer_Activity__c WHERE Status__c='retryable']);
    }
}
