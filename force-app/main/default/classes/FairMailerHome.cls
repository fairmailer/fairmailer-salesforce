public with sharing class FairMailerHome {
    @AuraEnabled
    public static Map<String,Object> trackedCompose(Id source,String payload) {
        Map<String,Object> config=(Map<String,Object>)JSON.deserializeUntyped(payload);
        if(source==null || (source.getSObjectType()!=Contact.SObjectType && source.getSObjectType()!=Lead.SObjectType))
            throw new AuraHandledException('Choose a Contact or Lead.');
        String entity=source.getSObjectType().getDescribe().getName();
        SObject who=Database.query('SELECT Id,Email,HasOptedOutOfEmail FROM '+entity+' WHERE Id=:source WITH USER_MODE');
        FairMailerSendEmail.Request req=(FairMailerSendEmail.Request)JSON.deserialize(payload,FairMailerSendEmail.Request.class);
        FairMailerActivity.prepare(source,req);
        if(String.isBlank(req.recipient)||req.recipient!=who.get('Email')||who.get('HasOptedOutOfEmail')==true||
           String.isBlank(req.textBody)||String.isBlank(req.sender)||String.isBlank(req.idempotencyKey)||
           String.isNotBlank(req.templateSlug)||String.isNotBlank(req.cc)||String.isNotBlank(req.bcc)||
           req.sender.toLowerCase().contains('onboarding@fairmailer.com')||config.get('tracking')!=true)
            throw new AuraHandledException('Use a direct message to the selected record.');
        req.idempotencyKey='sf-record-'+source+'-'+req.idempotencyKey;
        FairMailerTracking t=new FairMailerTracking((String)config.get('eventToken'),String.isBlank(req.htmlBody)?FairMailerTracking.fromText(req.textBody):req.htmlBody);
        // Compose supplies its own token and already rendered the beacon.
        req.tracking=false;
        req.htmlBody=t.body;
        FairMailerSendEmail.Result r=FairMailerSendEmail.send(new List<FairMailerSendEmail.Request>{req})[0];
        Boolean logged=false;
        if(r.accepted && r.emailId!=null) {
            try {
                String key=FairMailerActivity.logEntry(req,r).EventKey__c;
                Id actor=UserInfo.getUserId();
                FairMailer_Activity__c entry=[SELECT Id,TrackingHash__c FROM FairMailer_Activity__c
                    WHERE EventKey__c=:key AND EmailId__c=:r.emailId AND CreatedById=:actor WITH USER_MODE LIMIT 1];
                if(entry.TrackingHash__c==null) {
                    entry.TrackingHash__c=t.hash;
                    entry.ClickHash__c=t.click;
                    entry.LinkMap__c=t.linkMap;
                    update as user entry;
                }
                logged=entry.TrackingHash__c==t.hash;
            } catch(Exception ignored) { /* Never retry an accepted delivery for a logging failure. */ }
        }
        return new Map<String,Object>{'accepted'=>r.accepted,'emailId'=>r.emailId,'retryable'=>r.retryable,
            'logUnavailable'=>!logged,'code'=>r.errorCode,'deferred'=>r.deferred};
    }
    // Studio previews can be real deliveries. Keep them separate even after provider sync.
    @AuraEnabled
    public static Map<String,Object> preview(String payloadJson) {
        Map<String,Object> input = (Map<String,Object>)JSON.deserializeUntyped(payloadJson);
        FairMailerTracking t;
        if(input.get('tracking')==true && input.get('delivery')=='live') {
            t=new FairMailerTracking(EncodingUtil.convertToHex(Crypto.generateAesKey(256)),(String)input.get('html'));
            input.put('html',t.body);
            payloadJson=JSON.serialize(input);
        }
        Map<String,Object> response = FairMailerTemplateController.sendTestEmail(payloadJson);
        String mail = (String)response.get('emailId');
        if (response.get('accepted') == true && String.isNotBlank(mail)) {
            try {

                String state = input.get('delivery') == 'test' ? 'Test · queued' : 'queued';
                insert as user new FairMailer_Activity__c(Template__c='[Studio preview]', EmailId__c=mail,
                    TrackingHash__c=t?.hash, ClickHash__c=t?.click, LinkMap__c=t?.linkMap, EventKey__c='preview-'+mail, Status__c=state);
            } catch (Exception ignored) {
                // An accepted message must never be resent because local logging failed.
                response.put('logUnavailable', true);
            }
        }
        return response;
    }

    @AuraEnabled
    public static Map<String,Object> insights(Integer days, String scope, Boolean previews, String startDay, String endDay) {
        Date last = Date.today();
        Date first = last.addDays(-6);
        if (days == -1) {
            first = Date.valueOf(startDay);
            last = Date.valueOf(endDay);
        } else if (days == 0) first = last.toStartOfMonth();
        else if (days == 1 || days == 30) first = last.addDays(1-days);
        if (last < first || last > Date.today() || first.daysBetween(last) >= 90)
            throw new AuraHandledException('Choose up to 90 days ending today or earlier.');
        Time midnight = Time.newInstance(0,0,0,0);
        Id actor = UserInfo.getUserId();
        Boolean admin = [SELECT PermissionsViewAllData FROM UserPermissionAccess LIMIT 1].PermissionsViewAllData;
        Set<Id> people = new Set<Id>{actor};
        for (User report : [SELECT Id FROM User WHERE ManagerId=:actor WITH USER_MODE]) people.add(report.Id);
        Boolean team = people.size()>1;
        if (scope != 'team') people = new Set<Id>{actor};
        if (scope == 'all' && !admin) throw new AuraHandledException('Workspace reporting is restricted.');
        Map<String,Object> binds = new Map<String,Object>{
            'lo'=>Datetime.newInstance(first,midnight), 'hi'=>Datetime.newInstance(last.addDays(1),midnight)
        };
        String filter = ' FROM FairMailer_Activity__c WHERE CreatedDate >= :lo AND CreatedDate < :hi';
        if (scope != 'all') {
            filter += ' AND CreatedById IN :people';
            binds.put('people',people);
        }
        filter += previews == true
            ? ' AND (Template__c = \'[Studio preview]\' OR Status__c LIKE \'Test · %\')'
            : ' AND (Template__c = null OR Template__c != \'[Studio preview]\') AND (NOT Status__c LIKE \'Test · %\')';
        String day = 'DAY_ONLY(convertTimezone(CreatedDate))';
        List<Map<String,Object>> points = new List<Map<String,Object>>();
        for (SObject item : Database.queryWithBinds('SELECT '+day+' bucket, Status__c, COUNT(Id) amount'+filter+
            ' GROUP BY '+day+', Status__c',binds,AccessLevel.USER_MODE)) {
            points.add(new Map<String,Object>{'day'=>item.get('bucket'),'status'=>item.get('Status__c'),'count'=>item.get('amount')});
        }
        List<Map<String,Object>> top = new List<Map<String,Object>>();
        for (SObject item : Database.queryWithBinds('SELECT Template__c, COUNT(Id) amount'+filter+
            ' GROUP BY Template__c ORDER BY COUNT(Id) DESC LIMIT 5',binds,AccessLevel.USER_MODE)) {
            top.add(new Map<String,Object>{'name'=>item.get('Template__c'),'count'=>item.get('amount')});
        }
        Map<String,Integer> sources = new Map<String,Integer>();
        Map<String,String> prefixes = new Map<String,String>{'Contact'=>'003','Lead'=>'00Q','Opportunity'=>'006','Account'=>'001','Case'=>'500'};
        if (!points.isEmpty() && previews != true) for (String kind : prefixes.keySet()) {
            String prefix=prefixes.get(kind);
            Integer records=(Integer)Database.queryWithBinds('SELECT COUNT(Id) amount'+filter+
                ' AND RecordId__c LIKE \''+prefix+'%\'',binds,AccessLevel.USER_MODE)[0].get('amount');
            if(records>0) sources.put(kind,records);
        }
        Map<String,Integer> topics = new Map<String,Integer>();
        if (previews != true) {
            for (SObject item : Database.queryWithBinds('SELECT Template__c, COUNT(Id) amount'+filter+
                ' AND Template__c IN (\'npsp-donation-receipt\',\'npsp-payment-receipt\',\'afnp-gift-receipt\',\'annual-household-statement\',\'staffing-placement-redeploy\',\'staffing-job-redeploy-alert\') GROUP BY Template__c',
                binds,AccessLevel.USER_MODE)) {
                String slug = (String)item.get('Template__c');
                String topic = slug.startsWith('staffing') ? 'Placement follow-ups' :
                    slug=='annual-household-statement' ? 'Annual statements' : 'Gift receipts';
                topics.put(topic,(topics.containsKey(topic)?topics.get(topic):0)+(Integer)item.get('amount'));
            }
            try {
                String interest = 'SELECT COUNT(Id) amount FROM FairMailer_Sequence__c WHERE FairMailer_Job_Clicked__c >= :lo AND FairMailer_Job_Clicked__c < :hi';
                if (scope!='all') interest += ' AND OwnerId IN :people';
                topics.put('Confirmed job interest',(Integer)Database.queryWithBinds(interest,binds,AccessLevel.USER_MODE)[0].get('amount'));
            } catch(QueryException ignored) {
                // Sequence access is optional. Absence of access is not a zero count.
            }
        }
        List<SObject> scheduled=Database.queryWithBinds('SELECT Id,Template__c,Scheduled__c'+filter+
            ' AND Status__c = \'scheduled\' ORDER BY Scheduled__c LIMIT 10',binds,AccessLevel.USER_MODE);
        List<Map<String,Object>> engagement = new List<Map<String,Object>>();
        for(SObject item:Database.queryWithBinds('SELECT '+day+' bucket,COUNT(Id) tracked, COUNT(FirstOpen__c) opens, COUNT(FirstClick__c) clicks, COUNT(ClickHash__c) links, SUM(ExtraClicks__c) extra'+filter+
            ' AND TrackingHash__c != null GROUP BY '+day,binds,AccessLevel.USER_MODE)) {
            engagement.add(new Map<String,Object>{'day'=>item.get('bucket'),'tracked'=>item.get('tracked'),
                'opens'=>item.get('opens'),'clicks'=>item.get('clicks'),'links'=>item.get('links'),'extra'=>item.get('extra')});
        }
        return new Map<String,Object>{'engagement'=>engagement,'sources'=>sources,'topics'=>topics,'scheduled'=>scheduled,'first'=>first,'last'=>last,'today'=>Date.today(),'points'=>points,
            'top'=>top,'admin'=>admin,'team'=>team,'name'=>UserInfo.getFirstName(),
            'recent'=>Database.queryWithBinds('SELECT Id,Template__c,Status__c,CreatedDate,RecordId__c,ErrorCode__c'+filter+
                ' ORDER BY CreatedDate DESC, Id DESC LIMIT 10',binds,AccessLevel.USER_MODE)};
    }
}
