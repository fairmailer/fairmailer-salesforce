@IsTest private class FairMailerVolumeTest implements HttpCalloutMock {
    private Integer calls=0;
    public HttpResponse respond(HttpRequest req) {
        HttpResponse res=new HttpResponse();res.setStatusCode(202);
        List<Object> data=new List<Object>();
        for(Integer j=0;j<50;j++)data.add(new Map<String,Object>{'id'=>'em_'+calls+'_'+j});
        calls++;res.setBody(JSON.serialize(new Map<String,Object>{'data'=>data}));return res;
    }
    @IsTest static void fullBatch(){
        Id actor=UserInfo.getUserId();
        Id admin=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        if([SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId=:actor AND PermissionSetId=:admin]==0)
            insert new PermissionSetAssignment(AssigneeId=actor,PermissionSetId=admin);
        System.runAs(new User(Id=actor)) {
            List<Contact> contacts=new List<Contact>();
            for(Integer i=0;i<2000;i++) contacts.add(new Contact(LastName='QA'+i,FirstName='A',Email='qa'+i+'@example.org'));
            insert contacts;
            insert new FairMailer_Template__c(Name='Load',Slug__c='load',Target_Object__c='Contact',Subject__c='Load',
                Variables_JSON__c='["Contact.FirstName"]',Sync_Status__c='Synced');
            Map<String,Object> review=FairMailerBulkSend.preview('Contact','Email',null,null,null,2000,null);
            System.assertEquals(2000,review.get('eligible'));
            FairMailerVolumeTest mock=new FairMailerVolumeTest();Test.setMock(HttpCalloutMock.class,mock);
            Test.startTest();
            Map<String,Object> result=FairMailerBulkSend.dispatch(JSON.serialize(new Map<String,Object>{'objectApiName'=>'Contact','emailFieldPath'=>'Email','sender'=>'qa@example.org','runName'=>'load-test','maxRows'=>2000,'templateSlug'=>'load','confirmed'=>true,'review'=>review.get('review')}));
            Test.stopTest();
            System.assertEquals(2000,result.get('accepted')); System.assertEquals(40,mock.calls);
            System.assertEquals(2000,[SELECT COUNT() FROM FairMailer_Activity__c WHERE EmailId__c!=null]);
        }
    }
}
