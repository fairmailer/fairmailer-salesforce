@IsTest private class FairMailerMarketingTest implements HttpCalloutMock {
    private String outcome='test';
    public HttpResponse respond(HttpRequest r) {
        HttpResponse res=new HttpResponse();res.setStatusCode(200);
        if(r.getEndpoint().endsWith('/delivery')) {
            res.setBody(JSON.serialize(new Map<String,Object>{'statuses'=>new Map<String,String>{
                'a'.repeat(64)=>'delivered','b'.repeat(64)=>'bounced','c'.repeat(64)=>'unknown'}}));
        } else if(r.getMethod()=='GET') res.setBody('{"sender":"qa@example.org","mode":"test","workspace":"qa"}');
        else {
            System.assert(r.getBody().contains('Ada'));
            System.assert(r.getBody().contains('/fairmailer/events/'));
            System.assert(!r.getBody().contains('optout@example.org'));
            List<Object> messages=(List<Object>)((Map<String,Object>)JSON.deserializeUntyped(r.getBody())).get('messages');
            List<String> results=new List<String>();
            for(Object item:messages) results.add(outcome);
            res.setBody(JSON.serialize(new Map<String,Object>{'results'=>results}));
        }
        return res;
    }
    @TestSetup static void fixture() {
        Id actor=UserInfo.getUserId();
        Id admin=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        if([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId=:actor AND PermissionSetId=:admin]==0)
            insert new PermissionSetAssignment(AssigneeId=actor,PermissionSetId=admin);
        System.runAs(new User(Id=actor)) {
            Campaign c=new Campaign(Name='Marketing',IsActive=true);insert c;
            List<Contact> contacts=new List<Contact>();
            for(Integer i=0;i<6;i++){
                String email=i==4?'optout@example.org':'person'+Math.min(i,4)+'@example.org';
                if(i==5)email='person1@example.org';
                contacts.add(new Contact(FirstName='Ada',LastName='Test'+i,Email=email,HasOptedOutOfEmail=i==4,FairMailer_Opt_In_Email__c=i==3?null:email));
            }
            insert contacts;
            List<CampaignMember> members=new List<CampaignMember>();
            for(Contact person:contacts) members.add(new CampaignMember(ContactId=person.Id,CampaignId=c.Id));
            insert members;
            insert new FairMailer_Template__c(Name='Marketing',Slug__c='marketing',Subject__c='Hi {{Contact.FirstName}}',Text_Body__c='Hi {{Contact.FirstName}}',
                HTML_Body__c='<p>{{Contact.FirstName}}</p>',Target_Object__c='Contact',Variables_JSON__c='["Contact.FirstName"]');
            Test.setMock(HttpCalloutMock.class,new FairMailerMarketingTest());
            Test.startTest();build();Test.stopTest();
            Contact contact=[SELECT Id FROM Contact WHERE LastName='Test0'];contact.HasOptedOutOfEmail=true;update contact;
        }
    }
    private static Id build() {
        Map<String,Object> req=new Map<String,Object>{'source'=>[SELECT Id FROM Campaign LIMIT 1].Id,'first'=>[SELECT Id FROM FairMailer_Template__c LIMIT 1].Id,
            'audience'=>'Contact','footer'=>'Example, 123 Main Street','tracking'=>true,'run'=>'qa campaign','jobUrl'=>'https://jobs.example.org/123'};
        return (Id)FairMailerMarketing.manage('build',JSON.serialize(req),null,null).get('id');
    }
    @IsTest static void reviewAndSend() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Test.setMock(HttpCalloutMock.class,new FairMailerMarketingTest());
            Id id=[SELECT Id FROM FairMailer_Sequence__c WHERE Variant__c='M'].Id;
            Test.startTest();
            Map<String,Object> status=FairMailerMarketing.manage('status',null,id,null);
            System.assertEquals('Review',status.get('state'));
            Map<String,Object> plan=(Map<String,Object>)status.get('plan');
            System.assertEquals(3,plan.get('eligible'));
            System.assertEquals('test',plan.get('mode'));
            System.assertEquals(3,status.get('pending'));
            try {FairMailerMarketing.manage('start',null,id,'bad');System.assert(false);}catch(AuraHandledException ignored){}
            System.assertEquals('Dispatching',FairMailerMarketing.manage('start',null,id,(String)status.get('review')).get('state'));
            Test.stopTest();
            status=FairMailerMarketing.manage('status',null,id,null);
            System.assertEquals('Finished',status.get('state'));
            System.assertEquals(2,status.get('accepted'));
            System.assertEquals(2,[SELECT COUNT() FROM FairMailer_Activity__c WHERE TrackingHash__c!=null AND Status__c='Test · accepted']);
            System.assertEquals(1,[SELECT COUNT() FROM FairMailer_Sequence__c WHERE State__c='Skipped']);
            System.assert(FairMailerMarketing.manage('list',null,null,null).containsKey('runs'));
            new FairMailerMarketingClock().execute(null);
        }
    }
    @IsTest static void dailyQuotaResumes() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerMarketingTest mock=new FairMailerMarketingTest();mock.outcome='daily';
            Test.setMock(HttpCalloutMock.class,mock);
            Id id=[SELECT Id FROM FairMailer_Sequence__c WHERE Variant__c='M'].Id;
            Map<String,Object> status=FairMailerMarketing.manage('status',null,id,null);
            Test.startTest();
            FairMailerMarketing.manage('start',null,id,(String)status.get('review'));
            Test.stopTest();
            FairMailer_Sequence__c h=[SELECT State__c,Due__c FROM FairMailer_Sequence__c WHERE Id=:id];
            System.assertEquals('Waiting',h.State__c);
            System.assertEquals(System.now().dateGmt().addDays(1),h.Due__c.dateGmt());
            FairMailerMarketing.resumeDue();
            System.assertEquals('Waiting',FairMailerMarketing.manage('status',null,id,null).get('state'));
        }
    }
    // Each asynchronous dispatch must run inside a separate startTest/stopTest boundary.
    @IsTest static void retryDueRows() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            Test.setMock(HttpCalloutMock.class,new FairMailerMarketingTest());
            FairMailer_Sequence__c h=[SELECT Id FROM FairMailer_Sequence__c WHERE Variant__c='M'];
            h.State__c='Waiting';h.Due__c=System.now().addMinutes(-2);update h;
            Test.startTest();
            new FairMailerMarketingClock().execute(null);
            System.assertEquals('Dispatching',FairMailerMarketing.manage('status',null,h.Id,null).get('state'));
            Test.stopTest();
            Map<String,Object> status=FairMailerMarketing.manage('status',null,h.Id,null);
            System.assertEquals('Finished',status.get('state'));
            System.assertEquals(2,status.get('accepted'));
        }
    }
    @IsTest static void pausesAndStops() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerMarketingTest mock=new FairMailerMarketingTest();mock.outcome='deferred';
            Test.setMock(HttpCalloutMock.class,mock);
            Id id=[SELECT Id FROM FairMailer_Sequence__c WHERE Variant__c='M'].Id;
            Test.startTest();
            Map<String,Object> status=FairMailerMarketing.manage('status',null,id,null);
            FairMailerMarketing.manage('start',null,id,(String)status.get('review'));
            Test.stopTest();
            System.assertEquals('Waiting',FairMailerMarketing.manage('status',null,id,null).get('state'));
            System.assertEquals('Stopped',FairMailerMarketing.manage('stop',null,id,null).get('state'));
        }
    }

    @IsTest static void campaignDelivery() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            List<FairMailer_Activity__c> items=new List<FairMailer_Activity__c>();
            for(String letter:new List<String>{'a','b','c','d'})
                items.add(new FairMailer_Activity__c(Template__c='Campaign · status',EventKey__c=letter.repeat(64),
                    Status__c=letter=='d'?'Test · accepted':'accepted'));
            insert items;
            Test.setMock(HttpCalloutMock.class,new FairMailerMarketingTest());
            Test.startTest();
            Map<String,Object> report=FairMailerStatusSync.syncNow();
            Test.stopTest();
            System.assertEquals(2,report.get('updated'));
            System.assertEquals(1,report.get('delivered'));
            System.assertEquals(1,report.get('bounced'));
            List<FairMailer_Activity__c> rows=[SELECT Status__c FROM FairMailer_Activity__c ORDER BY EventKey__c];
            System.assertEquals('delivered',rows[0].Status__c);
            System.assertEquals('bounced',rows[1].Status__c);
            System.assertEquals('accepted',rows[2].Status__c);
            System.assertEquals('Test · accepted',rows[3].Status__c);
        }
    }
}
