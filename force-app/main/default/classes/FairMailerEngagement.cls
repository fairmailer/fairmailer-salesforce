// Public beacon. No CRM identifiers or recipient information are returned.
// Only URLs bound to the opaque per-message reference at send time are valid.
@RestResource(urlMapping='/fairmailer/events/*')
global without sharing class FairMailerEngagement {
    public static String digest(String value) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256', Blob.valueOf(value)));
    }
    public static Boolean valid(String url) {
        return String.isNotBlank(url) && url.length()<=700 &&
            Pattern.matches('https://[a-zA-Z0-9.-]+[.][a-zA-Z]{2,63}(/[a-zA-Z0-9_./~%?&=+#:@-]*)?',url);
    }
    @HttpGet global static void record() {
        RestResponse res=RestContext.response;
        res.addHeader('Cache-Control','no-store, private');
        res.addHeader('Referrer-Policy','no-referrer');
        res.statusCode=404;
        String token=RestContext.request.requestURI.substringAfterLast('/');
        if(String.isBlank(token)||!Pattern.matches('[a-f0-9]{64}',token)) return;
        String hash=digest(token);
        List<FairMailer_Activity__c> rows=[SELECT Id,CreatedDate,FirstClick__c,FirstOpen__c,ClickHash__c,LinkMap__c,ExtraClicks__c
            FROM FairMailer_Activity__c WHERE TrackingHash__c=:hash LIMIT 1 FOR UPDATE];
        if(rows.isEmpty()) return;
        FairMailer_Activity__c row=rows[0];
        Boolean fresh=row.CreatedDate.addDays(90)>System.now();
        String url=RestContext.request.params.get('to');
        if(url!=null) {
            if(!valid(url)) return;
            String bound=digest(token+'|'+url);
            // Legacy messages have a single hash. A plus sign marks a visited destination.
            List<String> links=String.isBlank(row.LinkMap__c)?new List<String>{row.ClickHash__c}:row.LinkMap__c.split(',');
            Integer index=links.indexOf(bound);
            if(index<0 && !links.contains('+'+bound)) return;
            res.statusCode=302;
            res.addHeader('Location',url);
            if(fresh && index>=0 && (row.FirstClick__c==null || row.LinkMap__c!=null)) {
                links[index]='+'+bound;
                FairMailer_Activity__c change=new FairMailer_Activity__c(Id=row.Id,LinkMap__c=String.join(links,','));
                if(row.FirstClick__c==null) change.FirstClick__c=System.now();
                else change.ExtraClicks__c=(row.ExtraClicks__c==null?0:row.ExtraClicks__c)+1;
                Database.update(change,false);
            }
        } else {
            res.statusCode=200;
            res.addHeader('Content-Type','image/gif');
            res.responseBody=EncodingUtil.base64Decode('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7');
            if(fresh && row.FirstOpen__c==null)
                Database.update(new FairMailer_Activity__c(Id=row.Id,FirstOpen__c=System.now()),false);
        }
    }
}
