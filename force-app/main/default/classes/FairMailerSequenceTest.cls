@IsTest private class FairMailerSequenceTest {
    @TestSetup static void fixtures() {
        Id actor=UserInfo.getUserId();
        Id admin=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId=:actor AND PermissionSetId=:admin]==0)
            insert new PermissionSetAssignment(AssigneeId=actor,PermissionSetId=admin);
        System.runAs(new User(Id=actor)) {
            List<Contact> contacts=new List<Contact>();
            for(Integer i=0;i<5;i++) {
                String email='person'+i+'@example.org';
                contacts.add(new Contact(FirstName='Ana & Co',LastName='Buyer'+i,Email=email,
                    FairMailer_Opt_In_Email__c=i==2?null:i==3?'old@example.org':email,HasOptedOutOfEmail=i==4));
            }
            insert contacts;
            Campaign campaign=new Campaign(Name='Webinar',IsActive=true); insert campaign;
            List<CampaignMember> members=new List<CampaignMember>();
            for(Contact c:contacts) members.add(new CampaignMember(ContactId=c.Id,CampaignId=campaign.Id));
            insert members;
            insert new FairMailer_Template__c(Name='Intro',Subject__c='Hi {{Contact.FirstName}}',
                HTML_Body__c='<body>Hi {{Contact.FirstName}}</body>',Text_Body__c='Hi {{Contact.FirstName}}',
                Target_Object__c='Contact',Slug__c='intro',Variables_JSON__c='["Contact.FirstName"]');
        }
    }
    private static FairMailerSequence.Plan plan() {
        FairMailerSequence.Plan p=new FairMailerSequence.Plan();
        p.source=[SELECT Id FROM Campaign LIMIT 1].Id;
        p.audience='Contact'; p.run='Webinar 1';
        p.first=[SELECT Id FROM FairMailer_Template__c LIMIT 1].Id;
        p.followup=p.first; p.last=p.first; p.callTask=true;
        p.footer='QA address'; p.unsubscribe='optout@qa.apex.salesforce.com';
        FairMailerSequence.serviceCache=new List<String>{p.unsubscribe};
        return p;
    }
    private static void launch(FairMailerSequence.Plan p) {
        String body=JSON.serialize(p);
        Map<String,Object> preview=FairMailerSequence.prepare(body,null,null);
        FairMailerSequence.prepare(body,null,(String)preview.get('review'));
    }
    private static FairMailer_Sequence__c one() {
        return [SELECT Id,Person__c,Source__c,Plan__c,Sent__c,Due__c,State__c,Reason__c,CreatedDate,
            AddressHash__c,Variant__c,Token__c FROM FairMailer_Sequence__c LIMIT 1];
    }
    @IsTest static void verifiedJobInterest() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            p.jobUrl='https://jobs.example.org/roles/12'; p.callTask=false;
            Test.startTest();launch(p);Test.stopTest();
            FairMailer_Sequence__c entry=[SELECT Id,FairMailer_Job_Key__c,Person__c FROM FairMailer_Sequence__c LIMIT 1];
            System.assertNotEquals(null,entry.FairMailer_Job_Key__c);
            FairMailerSequence.recordInterest(entry.FairMailer_Job_Key__c);
            FairMailerSequence.recordInterest(entry.FairMailer_Job_Key__c);
            System.assertEquals(1,[SELECT COUNT() FROM Task WHERE Subject='Review job interest - Webinar 1']);
        }
    }
    @IsTest static void campaignAndBatch() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            Map<String,Object> summary=FairMailerSequence.prepare(JSON.serialize(p),null,null);
            System.assertEquals(5,summary.get('scanned'));
            System.assertEquals(2,summary.get('eligible'));
            System.assertEquals(0,[SELECT COUNT() FROM FairMailer_Sequence__c]);
            Test.startTest();
            launch(p);
            Test.stopTest();
            System.assertEquals(2,[SELECT COUNT() FROM FairMailer_Sequence__c WHERE Sent__c=1 AND State__c='Pending'],
                JSON.serialize([SELECT Reason__c FROM FairMailer_Sequence__c]));
            System.assertEquals(0,FairMailerSequence.prepare(JSON.serialize(p),null,null).get('eligible'));
            System.assertEquals(1,FairMailerSequence.report(p.source).size());
            System.assertEquals(2,FairMailerSequence.stop(p.source,p.run));
            System.assertEquals(0,FairMailerSequence.stop(p.source,p.run));
        }
    }
    @IsTest static void cadence() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            p.source=[SELECT Id FROM Contact WHERE LastName='Buyer0'].Id;
            Test.startTest();
            launch(p);
            FairMailer_Sequence__c row=one();
            Datetime now=System.now();
            Messaging.SingleEmailMessage mail=FairMailerSequence.advance(row,now);
            System.assertEquals('Hi Ana & Co',mail.getSubject());
            System.assert(mail.getHtmlBody().contains('Ana &amp; Co'));
            System.assert(mail.getPlainTextBody().contains(row.Token__c));
            System.assertEquals(now.addDays(3),row.Due__c);
            FairMailerSequence.advance(row,row.Due__c);
            System.assertEquals(now.addDays(7),row.Due__c);
            FairMailerSequence.advance(row,row.Due__c);
            System.assertEquals(now.addDays(14),row.Due__c);
            System.assertEquals(null,FairMailerSequence.advance(row,row.Due__c));
            System.assertEquals('Completed',row.State__c);
            System.assertEquals(1,[SELECT COUNT() FROM Task WHERE WhoId=:p.source]);
            Test.stopTest();
        }
    }
    @IsTest static void replyAndOptOut() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            Test.startTest();
            launch(p);
            FairMailer_Sequence__c row=one();
            Id who=Id.valueOf(row.Person__c);
            Contact c=[SELECT Email FROM Contact WHERE Id=:who];
            insert new EmailMessage(FromAddress=c.Email,ToAddress='test@example.org',Subject='Reply',Incoming=true,Status='0',TextBody='Thank you');
            System.assertEquals(null,FairMailerSequence.advance(row,System.now()));
            System.assertEquals('Replied',row.Reason__c);
            Messaging.InboundEmail email=new Messaging.InboundEmail();
            email.subject='Unsubscribe wrong';
            FairMailerUnsubscribe handler=new FairMailerUnsubscribe();
            handler.handleInboundEmail(email,null);
            System.assertEquals(false,[SELECT HasOptedOutOfEmail FROM Contact WHERE Id=:who].HasOptedOutOfEmail);
            email.subject='Unsubscribe '+row.Token__c;
            handler.handleInboundEmail(email,null);
            System.assertEquals(true,[SELECT HasOptedOutOfEmail FROM Contact WHERE Id=:who].HasOptedOutOfEmail);
            System.assertEquals('Unsubscribed',[SELECT Reason__c FROM FairMailer_Sequence__c WHERE Id=:row.Id].Reason__c);
            Test.stopTest();
        }
    }
    @IsTest static void staleAudience() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            String body=JSON.serialize(p);
            String proof=(String)FairMailerSequence.prepare(body,null,null).get('review');
            Contact c=[SELECT Id FROM Contact WHERE LastName='Buyer0'];
            c.Email='changed@example.org'; update c;
            try {FairMailerSequence.prepare(body,null,proof);System.assert(false);}
            catch(AuraHandledException expected){System.assertEquals(0,[SELECT COUNT() FROM FairMailer_Sequence__c]);}
            Test.startTest();
            launch(p);
            FairMailer_Sequence__c row=one();
            update new Contact(Id=row.Person__c,HasOptedOutOfEmail=true);
            System.assertEquals(null,FairMailerSequence.advance(row,System.now()));
            System.assertEquals('Consent or address changed',row.Reason__c);
            Test.stopTest();
        }
    }
    @IsTest static void splitAndSegment() {
        System.runAs(new User(Id=UserInfo.getUserId())) {
            FairMailerSequence.Plan p=plan();
            FairMailer_Template__c variant=new FairMailer_Template__c(Name='B',Subject__c='Alternate',Text_Body__c='B',
                Target_Object__c='Contact',Slug__c='alternate');
            insert variant;
            p.alternate=variant.Id;
            p.segment='Absent status';
            System.assertEquals(0,FairMailerSequence.prepare(JSON.serialize(p),null,null).get('eligible'));
            p.segment=[SELECT Status FROM CampaignMember LIMIT 1].Status;
            List<Contact> contacts=new List<Contact>();
            for(Integer i=0;i<24;i++){
                String email='extra'+i+'@example.org';
                contacts.add(new Contact(LastName='Buyer',Email=email,FairMailer_Opt_In_Email__c=email));
            }
            insert contacts;
            List<CampaignMember> groupMembers=new List<CampaignMember>();
            for(Contact c:contacts) groupMembers.add(new CampaignMember(CampaignId=p.source,ContactId=c.Id));
            insert groupMembers;
            Map<String,Object> first=FairMailerSequence.prepare(JSON.serialize(p),null,null);
            System.assertEquals(26,first.get('eligible'));
            System.assertEquals(first.get('review'),FairMailerSequence.prepare(JSON.serialize(p),null,null).get('review'));
            System.assert((Integer)first.get('variantB')>0 && (Integer)first.get('variantB')<26);
            p.unsubscribe='other@qa.apex.salesforce.com';
            try {FairMailerSequence.prepare(JSON.serialize(p),null,null);System.assert(false);}
            catch(AuraHandledException expected){System.assert(expected.getMessage().contains('FairMailerUnsubscribe'));}
        }
    }
    @IsTest static void badPlan() {
        try {FairMailerSequence.prepare('{}',null,null);System.assert(false);}
        catch(AuraHandledException expected){System.assertNotEquals(null,expected);}
    }
}
