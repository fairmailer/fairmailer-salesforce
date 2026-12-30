@IsTest
private class FairMailerHomeTest {
    private class Mock implements HttpCalloutMock {
        public HttpResponse respond(HttpRequest req) {
            System.assertEquals('salesforce',req.getHeader('X-FairMailer-App'),'FairMailer knows the calling app');
            if(req.getBody().contains('fairmailer.com/salesforce/'))
                System.assertEquals(2,req.getBody().split('<img ').size(),'Only one tracking pixel');
            HttpResponse res=new HttpResponse();
            res.setStatusCode(202);
            res.setBody('{"id":"em_preview"}');
            return res;
        }
    }
    @TestSetup static void setupUsers() {
        User second=new User(LastName='HomeFixture', Alias='fmtest', Email='fixture@example.org',
            Username='fm'+System.now().getTime()+UserInfo.getOrganizationId()+'@example.org',
            TimeZoneSidKey='America/New_York',LocaleSidKey='en_US',LanguageLocaleKey='en_US',
            EmailEncodingKey='UTF-8',ManagerId=UserInfo.getUserId(),ProfileId=UserInfo.getProfileId());
        insert second;
        Id ps=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        for(Id who:new Set<Id>{second.Id,UserInfo.getUserId()}) {
            if([SELECT count() FROM PermissionSetAssignment WHERE AssigneeId=:who AND PermissionSetId=:ps]==0)
                insert new PermissionSetAssignment(AssigneeId=who,PermissionSetId=ps);
        }
    }
    /** Package builds run tests as a user with no access of their own, so reload it with the permission set. */
    static User admin() {
        return [SELECT Id FROM User WHERE Id=:UserInfo.getUserId()];
    }
    static Integer countRows(Map<String,Object> data) {
        Integer n=0;
        for(Map<String,Object> point:(List<Map<String,Object>>)data.get('points')) n+=(Integer)point.get('count');
        return n;
    }
    @IsTest static void isolation() {
        System.runAs(admin()) {
            User second=[SELECT Id FROM User WHERE LastName='HomeFixture' AND ManagerId=:UserInfo.getUserId() ORDER BY CreatedDate DESC LIMIT 1];
            System.runAs(second) {
                insert new FairMailer_Activity__c(Status__c='delivered',Template__c='welcome');
                System.assertEquals(1,countRows(FairMailerHome.insights(1,'mine',false,null,null)));
            }
            insert new List<FairMailer_Activity__c>{
                new FairMailer_Activity__c(Status__c='sent',RecordId__c='003000000000001',Template__c='npsp-donation-receipt'),
                new FairMailer_Activity__c(Status__c='Test · delivered'),
                new FairMailer_Activity__c(Status__c='bounced')
            };
            Test.startTest();
            Map<String,Object> mine=FairMailerHome.insights(7,'mine',false,null,null);
            System.assertEquals(1,((Map<String,Integer>)mine.get('topics')).get('Gift receipts'));
            System.assertEquals(1,((Map<String,Integer>)mine.get('sources')).get('Contact'));
            System.assertEquals(2,countRows(mine));
            System.assertEquals(1,countRows(FairMailerHome.insights(0,'mine',true,null,null)));
            System.assertEquals(3,countRows(FairMailerHome.insights(30,'team',false,null,null)));
            System.assertEquals(3,countRows(FairMailerHome.insights(-1,'all',false,String.valueOf(Date.today().addDays(-2)),String.valueOf(Date.today()))));
            Test.stopTest();
            System.runAs(second) {
                System.assertEquals(1,countRows(FairMailerHome.insights(7,'mine',false,null,null)));
                System.assertEquals(0,countRows(FairMailerHome.insights(7,'mine',true,null,null)));
            }
        }
    }
    @IsTest static void datesAndSchedule() {
        System.runAs(admin()) {
            FairMailer_Activity__c earlier = new FairMailer_Activity__c(Status__c='bounced');
            insert earlier;
            Test.setCreatedDate(earlier.Id,System.now().addDays(-9));
            insert new FairMailer_Activity__c(Status__c='scheduled',Scheduled__c='2026-12-25T01:00:00Z');
            Map<String,Object> week = FairMailerHome.insights(7,'mine',false,null,null);
            System.assertEquals(1,countRows(week));
            System.assertEquals(1,((List<SObject>)week.get('scheduled')).size());
            System.assertEquals(2,countRows(FairMailerHome.insights(30,'mine',false,null,null)));
            try {
                FairMailerHome.insights(-1,'mine',false,String.valueOf(Date.today().addDays(-90)),String.valueOf(Date.today()));
                System.assert(false,'Expected date guard');
            } catch(AuraHandledException expected) {}
        }
    }
    @IsTest static void trackedDirect() {
        System.runAs(admin()) {
            Contact c=new Contact(LastName='Tracker',Email='qa@example.org');insert c;
            Test.startTest();
            Test.setMock(HttpCalloutMock.class,new Mock());
            Map<String,Object> r=FairMailerHome.trackedCompose(c.Id,JSON.serialize(new Map<String,Object>{
                'tracking'=>true,'eventToken'=>'a'.repeat(64),'sender'=>'qa@example.org','recipient'=>c.Email,
                'subject'=>'Test','textBody'=>'View https://fairmailer.com/salesforce/','idempotencyKey'=>'tracked-test'}));
            Test.stopTest();
            System.assertEquals(true,r.get('accepted'),JSON.serialize(r));
            System.assertEquals(false,r.get('logUnavailable'));
            FairMailer_Activity__c row=[SELECT Id,ClickHash__c FROM FairMailer_Activity__c WHERE TrackingHash__c!=null LIMIT 1];
            System.assertNotEquals(null,row.ClickHash__c);
            row.FirstOpen__c=System.now();update row;
            List<Map<String,Object>> stats=(List<Map<String,Object>>)FairMailerHome.insights(7,'mine',false,null,null).get('engagement');
            System.assertEquals(1,stats[0].get('opens'));
            System.assertEquals(0,stats[0].get('clicks'));
        }
    }
    @IsTest static void previews() {
        System.runAs(admin()) {
            Test.startTest();
            Test.setMock(HttpCalloutMock.class,new Mock());
            Map<String,Object> res=FairMailerHome.preview('{"tracking":true,"html":"<p>Sample</p>","delivery":"live","confirmed":true,"fromEmail":"qa@example.org","toEmail":"qa@example.org"}');
            Test.stopTest();
            System.assertEquals(true,res.get('accepted'),JSON.serialize(res));
            System.assertEquals(1,countRows(FairMailerHome.insights(7,'mine',true,null,null)));
            System.assertEquals(0,countRows(FairMailerHome.insights(7,'mine',false,null,null)));
        }
    }
}
