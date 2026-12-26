@IsTest
private class FairMailerFlowTest {
    private static final String VERSION='301000000000001';
    private static final String MODIFIED='2026-01-01T00:00:00.000+0000';
    private static FairMailerFlow.Recipe lead() {
        FairMailerFlow.Recipe r=new FairMailerFlow.Recipe();
        r.name='Welcome'; r.slug='welcome'; r.sender='test@example.org';
        r.entity='Lead'; r.recipient='Email'; r.timing='create';
        return r;
    }
    @IsTest static void renewalPaths() {
        FairMailerFlow.Recipe r=lead();
        r.entity='Contract'; r.field='Status'; r.value='Activated'; r.recipient='CustomerSigned.Email';
        r.tracking=true; r.cadence=true; r.timing='scheduled'; r.days=60; r.dateField='EndDate';
        String result=JSON.serialize(FairMailerFlow.definition(r));
        System.assert(result.contains('"name":"tracking"'));
        for(Integer days:new List<Integer>{60,30,7}) {
            System.assert(result.contains('EventKey'+days) && result.contains('Eligible'+days) && result.contains('SendFairMailer'+days));
        }
    }
    private static String input(String op) {
        return JSON.serialize(new Map<String,Object>{'operation'=>op,'keyKind'=>'test','recipe'=>lead(),'confirmed'=>true,
            'versionId'=>VERSION,'modified'=>MODIFIED});
    }
    private class Server implements HttpCalloutMock {
        Boolean wrongUser=false;
        Boolean verified=true;
        Boolean active=false;
        Integer writes=0;
        Object marker;
        public HttpResponse respond(HttpRequest req) {
            HttpResponse res=new HttpResponse();
            res.setStatusCode(200);
            String url=req.getEndpoint();
            Object body;
            if (url.endsWith('/userinfo')) {
                body=new Map<String,Object>{'organization_id'=>UserInfo.getOrganizationId(),
                    'user_id'=>wrongUser?'005000000000001':UserInfo.getUserId()};
            } else if (url.contains('tooling/query?')) {
                List<Object> rows=new List<Object>();
                if (marker!=null) rows.add(new Map<String,Object>{'Id'=>VERSION,'Description'=>marker,'Status'=>active?'Active':'Draft',
                    'LastModifiedDate'=>MODIFIED,'DefinitionId'=>'300000000000001','VersionNumber'=>1,
                    'Definition'=>new Map<String,Object>{'ActiveVersionId'=>active?VERSION:null}});
                body=new Map<String,Object>{'records'=>rows};
            } else if (url.endsWith('/sobjects/Flow')) {
                System.assertEquals('POST',req.getMethod());
                Map<String,Object> model=(Map<String,Object>)JSON.deserializeUntyped(req.getBody());
                Map<String,Object> meta=(Map<String,Object>)model.get('Metadata');
                System.assertEquals('Draft',meta.get('status'));
                marker=meta.get('description'); writes++;
                body=new Map<String,Object>{'id'=>VERSION};
            } else if (url.contains('/sobjects/FlowDefinition/')) {
                System.assertEquals('PATCH',req.getMethod());
                active=req.getBody().contains('"activeVersionNumber":1');
                res.setStatusCode(204); writes++;
                return res;
            } else if (url.endsWith('/usage')) body=new Map<String,Object>{'key_scope'=>'manage','key_kind'=>'test'};
            else {
                System.assert(url.endsWith('/domains'));
                body=new Map<String,Object>{'data'=>new List<Object>{new Map<String,Object>{'domain'=>'example.org','verified'=>verified}}};
            }
            res.setBody(JSON.serialize(body));
            return res;
        }
    }
    @IsTest static void lifecycle() {
        Id admin=[SELECT Id FROM PermissionSet WHERE Name='FairMailer_Admin' LIMIT 1].Id;
        Id actor=UserInfo.getUserId();
        if ([SELECT COUNT() FROM PermissionSetAssignment WHERE PermissionSetId=:admin AND AssigneeId=:actor]==0)
            insert new PermissionSetAssignment(AssigneeId=actor,PermissionSetId=admin);
        System.runAs(new User(Id=actor)) {
            insert new FairMailer_Template__c(Name='Welcome',Subject__c='Hello',Target_Object__c='Lead',
                Slug__c='welcome',Sync_Status__c='Synced');
            Server mock=new Server();
            Test.setMock(HttpCalloutMock.class,mock);
            Test.startTest();
            System.assertEquals('Missing',FairMailerFlow.manage(input('inspect')).get('status'));
            System.assertEquals('Draft',FairMailerFlow.manage(input('create')).get('status'));
            FairMailerFlow.manage(input('create'));
            reject(input('activate').replace(MODIFIED,'stale'));
            reject(input('activate').replace('true','false'));
            reject(input('activate').replace('"test"','"live"'));
            mock.verified=false;
            reject(input('activate'));
            System.assertEquals(1,mock.writes);
            mock.verified=true;
            System.assertEquals('Active',FairMailerFlow.manage(input('activate')).get('status'));
            System.assertEquals('Draft',FairMailerFlow.manage(input('deactivate')).get('status'));
            mock.wrongUser=true;
            reject(input('create'));
            System.assertEquals(3,mock.writes);
            Test.stopTest();
        }
    }
    private static void reject(String request) {
        try { FairMailerFlow.manage(request); System.assert(false,'Expected refusal'); }
        catch(AuraHandledException expected) {System.assertNotEquals(null,expected.getMessage());}
    }
    @IsTest static void guardsAndPaths() {
        reject(input('create').replace('Lead','Lead WHERE'));
        reject(input('create').replace('Email','Email FROM Lead'));
        reject(input('delete'));
        FairMailerFlow.Recipe r=lead();
        r.entity='Case';r.recipient='Contact.Email';
        System.assert(JSON.serialize(FairMailerFlow.definition(r)).contains('SuppliedEmail'));
        r.entity='Opportunity';r.recipient='PrimaryContact.Email';r.timing='update';r.field='IsWon';r.value='true';
        System.assert(JSON.serialize(FairMailerFlow.definition(r)).contains('OpportunityContactRole'));
        r.timing='scheduled';
        r.entity='Event';r.recipient='Who.Email';r.field='IsAllDayEvent';r.value='false';r.dateField='StartDateTime';r.days=1;
        System.assert(JSON.serialize(FairMailerFlow.definition(r)).contains('FindContact.HasOptedOutOfEmail'));
        r.entity='Contract';r.recipient='CustomerSigned.Email';r.field='Status';r.value='Activated';
        r.dateField='EndDate';r.days=30;
        System.assert(JSON.serialize(FairMailerFlow.definition(r)).contains('"offsetNumber":-30'));
    }
}
