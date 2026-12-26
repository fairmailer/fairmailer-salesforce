@IsTest private class FairMailerEngagementTest {
    static Integer hit(String token,String url) {
        RestContext.request=new RestRequest();
        RestContext.response=new RestResponse();
        RestContext.request.requestURI='/services/apexrest/fairmailer/events/'+token;
        if(url!=null) RestContext.request.addParameter('to',url);
        FairMailerEngagement.record();
        return RestContext.response.statusCode;
    }
    @IsTest static void events() {
        String token='a'.repeat(64), link='https://fairmailer.com/salesforce/';
        insert new FairMailer_Activity__c(TrackingHash__c=FairMailerEngagement.digest(token),
            ClickHash__c=FairMailerEngagement.digest(token+'|'+link),Status__c='delivered');
        System.assertEquals(404,hit('invalid',null));
        System.assertEquals(404,hit('b'.repeat(64),null));
        System.assertEquals(404,hit(token,'https://example.org/'));
        System.assertEquals(200,hit(token,null));
        System.assertEquals(302,hit(token,link));
        Integer writes=Limits.getDmlStatements();
        hit(token,null);hit(token,link);
        System.assertEquals(writes,Limits.getDmlStatements());
        FairMailer_Activity__c row=[SELECT FirstOpen__c,FirstClick__c,Status__c FROM FairMailer_Activity__c LIMIT 1];
        System.assertNotEquals(null,row.FirstOpen__c);
        System.assertNotEquals(null,row.FirstClick__c);
        System.assertEquals('delivered',row.Status__c);
    }

    @IsTest static void multipleDestinations() {
        FairMailerTracking.initialize();
        String token=FairMailerTracking.token('same');
        System.assertEquals(token,FairMailerTracking.token('same'));
        String a='https://example.org/a?i=1&b=2',b='https://example.org/b';
        String html='<a href="'+a.escapeHtml4()+'">A</a><a HREF = "'+b+'">B</a><a href="'+b+'">B</a><a href="https://example.org/unsubscribe">Exit</a>';
        FairMailerTracking t=new FairMailerTracking(token,html);
        System.assertEquals(2,t.linkMap.split(',').size());
        System.assert(t.body.contains('https://example.org/unsubscribe'));
        System.assertEquals(4,t.body.split('to=').size());
        insert new FairMailer_Activity__c(TrackingHash__c=t.hash,ClickHash__c=t.click,LinkMap__c=t.linkMap,Status__c='sent');
        System.assertEquals(302,hit(token,b));
        System.assertEquals(302,hit(token,a));
        System.assertEquals(302,hit(token,b));
        System.assertEquals(404,hit(token,'https://example.org/c'));
        FairMailer_Activity__c row=[SELECT FirstClick__c,ExtraClicks__c,FirstOpen__c FROM FairMailer_Activity__c LIMIT 1];
        System.assertEquals(1,row.ExtraClicks__c);
        System.assertEquals(null,row.FirstOpen__c);
        System.assertNotEquals(null,row.FirstClick__c);
    }

    @IsTest static void linkLimit() {
        String token='e'.repeat(64);
        List<String> urls=new List<String>();
        for(Integer i=0;i<50;i++) urls.add('https://example.org/page?x=1&n='+i);
        String html=FairMailerTracking.fromText(String.join(urls,'\n'));
        FairMailerTracking t=new FairMailerTracking(token,html);
        System.assertEquals(50,t.linkMap.split(',').size());
        System.assert(t.body.contains(EncodingUtil.urlEncode(urls[49],'UTF-8')));
        try {
            FairMailerTracking invalid=new FairMailerTracking(token,html+'<a href="https://example.org/last">last</a>');
            System.assert(false);
        } catch(FairMailerTracking.TrackingException expected) {
            System.assert(expected.getMessage().contains('50'));
        }
    }
}
