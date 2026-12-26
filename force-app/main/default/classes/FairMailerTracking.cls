/** Per-message, opt-in tracking. Keep retries byte-stable without retaining destination URLs. */
public without sharing class FairMailerTracking {
    private static final String EVENTS='FairMailer_Events';
    private static void checkSetupAccess() {
        if(!canSetUp()) throw new TrackingException('Ask an administrator who can customize this org to turn on tracking.');
    }
    private static Boolean canSetUp() {
        return [SELECT PermissionsCustomizeApplication FROM UserPermissionAccess LIMIT 1].PermissionsCustomizeApplication;
    }
    private static Site site(Id siteId) {
        List<Site> found=[SELECT Id,Name,GuestUserId FROM Site WHERE Id=:siteId AND Status='Active' LIMIT 1];
        if(found.isEmpty()) throw new TrackingException('Choose an active Salesforce site.');
        return found[0];
    }
    public static void initialize() {
        initialize(null);
    }
    // No key is returned to the caller. The key stays the same when the site changes, so sent links keep working.
    public static void initialize(Id siteId) {
        checkSetupAccess();
        List<FairMailer_EventSeed__c> rows=[SELECT Id,Site__c FROM FairMailer_EventSeed__c WHERE Name='v1' LIMIT 1];
        FairMailer_EventSeed__c row=rows.isEmpty()
            ?new FairMailer_EventSeed__c(Name='v1',Secret__c=EncodingUtil.convertToHex(Crypto.generateAesKey(256))):rows[0];
        if(siteId!=null) row.Site__c=site(siteId).Name;
        upsert row;
    }
    // The site's guest user may call one class. It accepts only links that FairMailer sent.
    public static void grant(Id siteId) {
        checkSetupAccess();
        Id guest=site(siteId).GuestUserId;
        Id events=[SELECT Id FROM PermissionSet WHERE Name=:EVENTS LIMIT 1].Id;
        if(!granted(guest)) insert as user new PermissionSetAssignment(AssigneeId=guest,PermissionSetId=events);
    }
    private static Boolean granted(Id guest) {
        return [SELECT COUNT() FROM PermissionSetAssignment WHERE AssigneeId=:guest AND PermissionSet.Name=:EVENTS]>0;
    }
    private static String siteName() {
        List<FairMailer_EventSeed__c> rows=[SELECT Site__c FROM FairMailer_EventSeed__c WHERE Name='v1' LIMIT 1];
        return rows.isEmpty()||String.isBlank(rows[0].Site__c)?'sfpwebhook':rows[0].Site__c;
    }
    public static Map<String,Object> status() {
        String chosen=siteName();
        Boolean seeded=[SELECT COUNT() FROM FairMailer_EventSeed__c WHERE Name='v1']>0;
        Boolean ready=false;
        List<Map<String,Object>> sites=new List<Map<String,Object>>();
        for(Site s:[SELECT Id,Name,MasterLabel,GuestUserId FROM Site WHERE Status='Active' ORDER BY MasterLabel LIMIT 50]) {
            if(s.Name==chosen && seeded && s.GuestUserId!=null && granted(s.GuestUserId)) ready=true;
            sites.add(new Map<String,Object>{'id'=>s.Id,'label'=>s.MasterLabel,'chosen'=>s.Name==chosen});
        }
        return new Map<String,Object>{'ready'=>ready,'sites'=>sites,'canSetUp'=>canSetUp()};
    }
    private static String base;
    private static Blob seed;
    public class TrackingException extends Exception {}
    public static String endpoint() {
        if (base!=null) return base;
        if (Test.isRunningTest()) return 'https://test.example.org/services/apexrest/fairmailer/events/';
        String chosen=siteName();
        List<Site> sites=[SELECT Id FROM Site WHERE Name=:chosen AND Status='Active' LIMIT 1];
        if(sites.isEmpty()) throw new TrackingException('Turn on tracking under Delivery health first.');
        String siteId=String.valueOf(sites[0].Id);
        SiteDetail info=[SELECT SecureUrl FROM SiteDetail WHERE DurableId=:siteId LIMIT 1];
        base=info.SecureUrl.removeEnd('/')+'/services/apexrest/fairmailer/events/';
        return base;
    }
    public static String token(String key) {
        if(seed==null) {
            if(Test.isRunningTest()) seed=Blob.valueOf('testing');
            else {
                List<FairMailer_EventSeed__c> keys=[SELECT Secret__c FROM FairMailer_EventSeed__c WHERE Name='v1' LIMIT 1]; FairMailer_EventSeed__c cfg=keys.isEmpty()?null:keys[0];
                if(cfg==null || String.isBlank(cfg.Secret__c)) throw new TrackingException('Initialize FairMailer tracking.');
                seed=EncodingUtil.convertFromHex(cfg.Secret__c);
            }
        }
        return EncodingUtil.convertToHex(Crypto.generateMac('HmacSHA256',Blob.valueOf(key),seed));
    }
    private static final Pattern HREF=Pattern.compile('(?i)\\shref\\s*=\\s*(["\'])(https://[^"\'<>\\s]{1,700})\\1');
    private static final Pattern LINK=Pattern.compile('https://[a-zA-Z0-9._/~%?&=+#:@-]+');
    public static String fromText(String text) {
        Matcher m=LINK.matcher(text);
        List<String> parts=new List<String>();
        Integer pos=0;
        while(m.find()) {
            String url=m.group(0).escapeHtml4();
            parts.add(text.substring(pos,m.start()).escapeHtml4()+'<a href="'+url+'">'+url+'</a>');
            pos=m.end();
        }
        return '<html><body>'+(String.join(parts,'')+text.substring(pos).escapeHtml4()).replace('\n','<br/>')+'</body></html>';
    }
    public String hash,click,body,linkMap;
    public FairMailerTracking(String token,String html) {
        if(String.isBlank(token)||!Pattern.matches('[0-9a-f]{64}',token)||String.isBlank(html))
            throw new TrackingException('Tracking requires a message.');
        String beacon=endpoint()+token;
        hash=FairMailerEngagement.digest(token);
        List<String> hashes=new List<String>(), parts=new List<String>();
        Matcher m=HREF.matcher(html);
        Integer pos=0;
        while(m.find()) {
            String dest=m.group(2).unescapeHtml4();
            String lower=dest.toLowerCase();
            if(!FairMailerEngagement.valid(dest)||lower.contains('unsubscribe')||lower.contains('/fairmailer/events/')) continue;
            String bound=FairMailerEngagement.digest(token+'|'+dest);
            if(!hashes.contains(bound)) {
                if(hashes.size()>=50) throw new TrackingException('Use at most 50 tracked destinations.');
                hashes.add(bound);
            }
            parts.add(html.substring(pos,m.start(2))+beacon+'?to='+EncodingUtil.urlEncode(dest,'UTF-8'));
            pos=m.end(2);
        }
        if(!hashes.isEmpty()) {
            click=hashes[0];
            linkMap=String.join(hashes,',');
        }
        html=String.join(parts,'')+html.substring(pos);
        String pixel='<img src="'+beacon+'" width="1" height="1" alt=""/>';
        Integer close=html.toLowerCase().lastIndexOf('</body>');
        body=close<0?html+pixel:html.left(close)+pixel+html.substring(close);
    }
}
