/** One opted-in Campaign broadcast. Build a durable snapshot before approval.
 * IDs and hashes only on each staging row. Template content stays in Salesforce. */
public with sharing class FairMailerMarketing implements Database.Batchable<SObject>,Database.Stateful,Database.AllowsCallouts {
    public class Plan {
        public Id source,first;
        public Boolean tracking;
        public String segment,audience,run,footer,jobUrl,sender,workspace,mode;
        public Long version;
        public Integer scanned=0,eligible=0;
    }
    private transient Map<String,FairMailer_Activity__c> events;
    private transient List<FairMailer_Activity__c> accepted;
    private Id headerId;
    private Boolean staging;
    private Boolean throttled=false;
    private Boolean dailyLimit=false;
    private Boolean uncertain=false;
    private Integer scanned=0, eligible=0;
    public FairMailerMarketing(Id key,Boolean build) { headerId=key;staging=build; }
    private static String hash(String text) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(text)));
    }
    private static void guard(Boolean ok,String reason) {
        if(ok!=true) {
            AuraHandledException e=new AuraHandledException(reason); e.setMessage(reason); throw e;
        }
    }
    private static Map<String,Object> api(String path,Object payload) {
        HttpRequest req=new HttpRequest();
        req.setEndpoint('callout:FairMailerMarketing/v1/'+path);
        req.setHeader('X-Salesforce-Org',UserInfo.getOrganizationId());
        req.setTimeout(30000);
        req.setMethod(payload==null?'GET':'POST');
        if(payload!=null) {
            req.setHeader('Content-Type','application/json');
            req.setBody(JSON.serialize(payload));
        }
        HttpResponse res=new Http().send(req);
        guard(res.getStatusCode()==200,'Check FairMailer Marketing key, verified sender and principal access.');
        return (Map<String,Object>)JSON.deserializeUntyped(res.getBody());
    }
    // Workspace-scoped delivery events, never inferred from engagement or provider acceptance.
    public static Map<String,String> delivery(List<String> keys) {
        Map<String,String> states=new Map<String,String>();
        Set<String> allowed=new Set<String>{'delivered','bounced','complained','rejected','failed'};
        for(Integer i=0;i<keys.size();i+=100) {
            if(Limits.getCallouts()>=Limits.getLimitCallouts()-10) break;
            List<String> batch=new List<String>();
            for(Integer j=i;j<Math.min(i+100,keys.size());j++) batch.add(keys[j]);
            try {
                Map<String,Object> found=(Map<String,Object>)api('delivery',new Map<String,Object>{'keys'=>batch}).get('statuses');
                for(String key:batch) if(allowed.contains((String)found.get(key))) states.put(key,(String)found.get(key));
            } catch(Exception unavailable) {
                // Leave unresolved records pending and continue transactional status sync.
                break;
            }
        }
        return states;
    }
    private static FairMailer_Sequence__c header(Id key) {
        Id actor=UserInfo.getUserId();
        return [SELECT Id,Plan__c,State__c,Reason__c,Run__c,CreatedDate,EventKey__c FROM FairMailer_Sequence__c
            WHERE Id=:key AND Variant__c='M' AND OwnerId=:actor WITH USER_MODE];
    }
    private static FairMailer_Template__c design(Plan p) {
        FairMailer_Template__c tpl=[SELECT Id,Subject__c,Target_Object__c,LastModifiedDate,Text_Body__c,HTML_Body__c,Variables_JSON__c,Fields_JSON__c
            FROM FairMailer_Template__c WHERE Id=:p.first WITH USER_MODE];
        guard(tpl.Target_Object__c==p.audience && String.isNotBlank(tpl.Text_Body__c) && String.isNotBlank(tpl.Subject__c)
            && (p.version==null || tpl.LastModifiedDate.getTime()==p.version),'Review a matching, unchanged template with plain text.');
        return tpl;
    }
    private static Plan planOf(FairMailer_Sequence__c h) {return (Plan)JSON.deserialize(h.Plan__c,Plan.class);}
    private static void launch(FairMailer_Sequence__c h) {
        h.State__c='Dispatching';h.Reason__c=null;
        update as user h;
        Database.executeBatch(new FairMailerMarketing(h.Id,false),25);
    }
    public static void resumeDue() {
        Id actor=UserInfo.getUserId();
        Datetime now=System.now();
        for(FairMailer_Sequence__c h:[SELECT Id,State__c,Reason__c,CreatedDate FROM FairMailer_Sequence__c
            WHERE OwnerId=:actor AND Variant__c='M' AND State__c='Waiting' AND Due__c<=:now WITH USER_MODE LIMIT 1 FOR UPDATE]) {
            if(h.CreatedDate.addDays(7)>now) launch(h);
            else {h.State__c='Expired';update as user h;}
        }
    }
    @AuraEnabled public static Map<String,Object> manage(String operation,String payload,Id runId,String approval) {
        Id actor=UserInfo.getUserId();
        FairMailer_Sequence__c h;
        if(operation=='build') {
            Plan p=(Plan)JSON.deserializeStrict(payload,Plan.class);
            guard(p.source!=null && p.source.getSObjectType()==Campaign.SObjectType && p.first!=null &&
                new Set<String>{'Contact','Lead'}.contains(p.audience) && String.isNotBlank(p.run) &&
                Pattern.matches('[A-Za-z0-9][A-Za-z0-9 _-]{0,63}',p.run) && String.isNotBlank(p.footer) &&
                p.footer.trim().length()>=10 && p.footer.length()<=300 && (p.segment==null || p.segment.length()<=100),
                'Choose a Campaign, audience, template, unique run name and postal footer.');
            guard(String.isBlank(p.jobUrl) || (p.jobUrl.length()<=512 && Pattern.matches('https://[a-zA-Z0-9.-]+/[a-zA-Z0-9/_%-]+',p.jobUrl)),'Check the HTTPS job link.');
            guard([SELECT COUNT() FROM Campaign WHERE Id=:p.source AND IsActive=true WITH USER_MODE]==1,'Choose an active Campaign.');
            p.version=null;p.eligible=0;p.scanned=0;
            p.version=design(p).LastModifiedDate.getTime();
            Map<String,Object> sender=api('sender',null);
            p.sender=(String)sender.get('sender');p.mode=(String)sender.get('mode');p.workspace=(String)sender.get('workspace');
            guard(new Set<String>{'test','live'}.contains(p.mode) && String.isNotBlank(p.sender),'Sender unavailable.');
            h=new FairMailer_Sequence__c(Run__c=p.run,Source__c=p.source,Variant__c='M',Plan__c=JSON.serialize(p),State__c='Building',
                EventKey__c=hash('campaign|'+p.source+'|'+p.run.toLowerCase()));
            try {insert as user h;}
            catch(DmlException error) {
                guard(error.getDmlStatusCode(0)!='DUPLICATE_VALUE','Run name already used. Check Recent broadcasts before creating another.');
                throw error;
            }
            Database.executeBatch(new FairMailerMarketing(h.Id,true),200);
        } else if(operation=='list') {
            return new Map<String,Object>{'runs'=>[SELECT Id,Run__c,State__c FROM FairMailer_Sequence__c
                WHERE OwnerId=:actor AND Variant__c='M' WITH USER_MODE ORDER BY CreatedDate DESC LIMIT 30]};
        } else {
            h=header(runId);
            if(operation=='start') {
                Plan p=planOf(h);
                guard(h.State__c=='Review' && p.eligible>0 && h.CreatedDate.addDays(1)>System.now() &&
                    hash(h.Id+'|'+h.Plan__c).equals(approval),'Refresh the review or rebuild an expired audience.');
                design(p);
                Map<String,Object> sender=api('sender',null);
                guard(sender.get('mode')==p.mode && sender.get('sender')==p.sender && sender.get('workspace')==p.workspace,'Marketing connection changed. Rebuild.');
                h=[SELECT Id,State__c,Plan__c FROM FairMailer_Sequence__c WHERE Id=:runId AND OwnerId=:actor WITH USER_MODE FOR UPDATE];
                guard(h.State__c=='Review' && hash(h.Id+'|'+h.Plan__c).equals(approval),'Already started or changed.');
                FairMailerMarketingClock.ensureScheduled();
                launch(h);
            } else if(operation=='stop') {
                h=[SELECT Id,State__c FROM FairMailer_Sequence__c WHERE Id=:runId AND OwnerId=:actor WITH USER_MODE FOR UPDATE];
                guard(new Set<String>{'Building','Review','Waiting','Dispatching'}.contains(h.State__c),'Already ended. Refresh progress.');
                h.State__c='Stopped';update as user h;
            } else guard(operation=='status','Unknown campaign action.');
        }
        h=header(h.Id);
        String source=String.valueOf(h.Id);
        Integer pending=[SELECT COUNT() FROM FairMailer_Sequence__c WHERE Source__c=:source AND State__c='Ready' WITH USER_MODE];
        Integer sent=[SELECT COUNT() FROM FairMailer_Sequence__c WHERE Source__c=:source AND Sent__c=1 WITH USER_MODE];
        return new Map<String,Object>{'id'=>h.Id,'state'=>h.State__c,'reason'=>h.Reason__c,'plan'=>JSON.deserializeUntyped(h.Plan__c),'pending'=>pending,
            'accepted'=>sent,'review'=>hash(h.Id+'|'+h.Plan__c),'sample'=>[SELECT Person__c,State__c FROM FairMailer_Sequence__c
                WHERE Source__c=:source WITH USER_MODE ORDER BY Id LIMIT 5]};
    }
    public Database.QueryLocator start(Database.BatchableContext context) {
        Plan p=planOf(header(headerId));
        String source=String.valueOf(headerId);
        Id campaign=p.source;
        String segment=p.segment;
        // Bound live work to one day's maximum. An exhausted shared budget
        // suspends the run until the next UTC day, even if another org used it.
        Integer batchCap=p.mode=='live'?15000:50000;
        if(!staging) return Database.getQueryLocator([SELECT Id,Person__c,EventKey__c,AddressHash__c,State__c,FairMailer_Job_Key__c
            FROM FairMailer_Sequence__c WHERE Source__c=:source AND State__c='Ready' WITH USER_MODE ORDER BY Id LIMIT :batchCap]);
        return Database.getQueryLocator('SELECT Id,ContactId,LeadId FROM CampaignMember WHERE CampaignId=:campaign AND HasResponded=false AND '+
            p.audience+'Id!=null'+(String.isBlank(segment)?'':' AND Status=:segment')+' WITH USER_MODE ORDER BY Id LIMIT 50001');
    }
    public void execute(Database.BatchableContext context,List<SObject> scope) {
        if(throttled) return;
        FairMailer_Sequence__c h=header(headerId);
        if(h.State__c!=(staging?'Building':'Dispatching')) return;
        Plan p=planOf(h);
        Set<Id> ids=new Set<Id>();
        for(SObject item:scope) ids.add(Id.valueOf(String.valueOf(item.get(staging?p.audience+'Id':'Person__c'))));
        Map<Id,SObject> people=FairMailerSequence.people(ids,p.audience);
        if(staging) {
            scanned+=scope.size();
            Map<String,FairMailer_Sequence__c> selected=new Map<String,FairMailer_Sequence__c>();
            for(Id who:ids) {
                String email=FairMailerSequence.address(people.get(who));
                if(email==null) continue;
                String key=hash(headerId+'|'+email);
                selected.put(key,new FairMailer_Sequence__c(Run__c=p.run,Source__c=headerId,Person__c=who,AddressHash__c=hash(email),
                    State__c='Ready',EventKey__c=key,Sent__c=0,FairMailer_Job_Key__c=String.isBlank(p.jobUrl)?null:EncodingUtil.convertToHex(Crypto.generateAesKey(256))));
            }
            Set<String> keys=selected.keySet();
            for(FairMailer_Sequence__c old:[SELECT EventKey__c FROM FairMailer_Sequence__c WHERE EventKey__c IN :keys WITH USER_MODE])
                selected.remove(old.EventKey__c);
            List<FairMailer_Sequence__c> rows=selected.values();
            insert as user rows;eligible+=rows.size();return;
        }
        Set<Id> active=new Set<Id>();
        for(CampaignMember m:[SELECT ContactId,LeadId,Status FROM CampaignMember WHERE CampaignId=:p.source AND Campaign.IsActive=true
            AND (ContactId IN :ids OR LeadId IN :ids) AND HasResponded=false WITH USER_MODE]) {
            if(String.isBlank(p.segment)||p.segment==m.Status) active.add(p.audience=='Lead'?m.LeadId:m.ContactId);
        }
        FairMailer_Template__c tpl=design(p);
        List<String> vars=String.isBlank(tpl.Variables_JSON__c)?new List<String>():(List<String>)JSON.deserialize(tpl.Variables_JSON__c,List<String>.class);
        Map<Id,Map<String,Object>> values=FairMailerSchemaService.resolveRecordVariablesBulk(active,vars);
        events=new Map<String,FairMailer_Activity__c>();
        accepted=new List<FairMailer_Activity__c>();
        List<Object> messages=new List<Object>();
        List<FairMailer_Sequence__c> outgoing=new List<FairMailer_Sequence__c>();
        List<FairMailer_Sequence__c> changed=new List<FairMailer_Sequence__c>();
        Integer bytes=0;
        for(SObject item:scope) {
            FairMailer_Sequence__c row=(FairMailer_Sequence__c)item;
            Id who=Id.valueOf(row.Person__c);
            String email=FairMailerSequence.address(people.get(who));
            if(!active.contains(who)||email==null||hash(email)!=row.AddressHash__c || hash(headerId+'|'+email)!=row.EventKey__c) {
                row.State__c='Skipped';row.Reason__c='Audience or consent changed';changed.add(row);continue;
            }
            try {
                Map<String,Object> data=values.containsKey(who)?values.get(who):new Map<String,Object>();
                guard(FairMailerDesign.fillEmpty(data,tpl.Fields_JSON__c)==null,'Missing merge field');
                String job=String.isBlank(p.jobUrl)?null:p.jobUrl+'?fm_ref='+row.FairMailer_Job_Key__c;
                String body=FairMailerSequence.mergeFields(tpl.HTML_Body__c,data,true);
                if(job!=null && String.isNotBlank(body)) {
                    String link='<p><a href="'+job.escapeHtml4()+'">View job</a></p>';
                    Integer closing=body.toLowerCase().lastIndexOf('</body>');
                    body=closing<0?body+link:body.left(closing)+link+body.substring(closing);
                }
                Map<String,Object> msg=new Map<String,Object>{'to'=>email,'consent'=>true,'key'=>row.EventKey__c,'footer'=>p.footer,
                    'subject'=>FairMailerSequence.mergeFields(tpl.Subject__c,data,false),'html'=>body,
                    'text'=>FairMailerSequence.mergeFields(tpl.Text_Body__c,data,false)+(job==null?'':'\nView job: '+job)};
                if(p.tracking==true) {
                    String token=FairMailerTracking.token('campaign|'+row.EventKey__c);
                    if(String.isBlank(body)) body=FairMailerTracking.fromText((String)msg.get('text'));
                    FairMailerTracking t=new FairMailerTracking(token,body);
                    msg.put('html',t.body);
                    events.put(row.EventKey__c,new FairMailer_Activity__c(RecordId__c=row.Person__c,
                        Template__c='Campaign · '+p.run,EventKey__c=row.EventKey__c,
                        TrackingHash__c=t.hash,ClickHash__c=t.click,LinkMap__c=t.linkMap));
                }
                Integer size=Blob.valueOf(JSON.serialize(msg)).size();
                guard(size<350000,'Template too large');
                if(bytes+size>1400000) {
                    flush(messages,outgoing,changed,p);
                    bytes=0;
                    if(throttled) break;
                }
                bytes+=size;messages.add(msg);outgoing.add(row);
            } catch(FairMailerTracking.TrackingException e) {
                row.State__c='Failed';row.Reason__c=e.getMessage().left(95);changed.add(row);
            } catch(AuraHandledException e) {
                row.State__c='Failed';row.Reason__c=e.getMessage().left(95);changed.add(row);
            }
        }
        flush(messages,outgoing,changed,p);
        // Preserve provider outcomes even if a local activity cannot be logged.
        if(!accepted.isEmpty()) {
            Database.SaveResult[] saves=Database.insert(accepted,false,AccessLevel.USER_MODE);
            Set<String> missed=new Set<String>();
            for(Integer i=0;i<saves.size();i++) if(!saves[i].isSuccess()) missed.add(accepted[i].EventKey__c);
            for(FairMailer_Sequence__c item:changed)
                if(missed.contains(item.EventKey__c)) item.Reason__c='Accepted, tracking log unavailable';
        }
        update as user changed;
    }
    private void flush(List<Object> messages,List<FairMailer_Sequence__c> rows,List<FairMailer_Sequence__c> changed,Plan p) {
        if(rows.isEmpty()) return;
        List<Object> outcomes;
        try {
            outcomes=(List<Object>)api('campaigns',new Map<String,Object>{'mode'=>p.mode,'sender'=>p.sender,'workspace'=>p.workspace,'messages'=>messages}).get('results');
        } catch(Exception ex) {outcomes=null;}
        for(Integer i=0;i<rows.size();i++) {
            FairMailer_Sequence__c row=rows[i];
            String result=outcomes==null||outcomes.size()!=rows.size()?'check':String.valueOf(outcomes[i]);
            if(result=='daily' || result=='deferred') {
                throttled=true;
                if(result=='daily') dailyLimit=true;
                continue;
            }
            if(result=='accepted'||result=='test') {
                if(p.tracking==true) {
                    FairMailer_Activity__c entry=events.get(row.EventKey__c);
                    entry.Status__c=result=='test'?'Test · accepted':'accepted';
                    accepted.add(entry);
                }
                row.State__c=result=='test'?'Simulated':'Completed';row.Sent__c=1;
                if(String.isNotBlank(p.jobUrl)) row.Plan__c=JSON.serialize(new Map<String,Object>{'source'=>p.source,'audience'=>p.audience,'jobUrl'=>p.jobUrl});
            } else {
                row.State__c=result=='unsubscribed'?'Skipped':'Failed';
                if(result=='check') {throttled=true;uncertain=true;}
            }
            row.Reason__c=result.left(90);changed.add(row);
        }
        rows.clear();messages.clear();
    }
    public void finish(Database.BatchableContext context) {
        FairMailer_Sequence__c h=header(headerId);
        Plan p=planOf(h);
        Integer errors=context==null?0:[SELECT NumberOfErrors FROM AsyncApexJob WHERE Id=:context.getJobId()].NumberOfErrors;
        FairMailer_Sequence__c locked=[SELECT Id,State__c FROM FairMailer_Sequence__c WHERE Id=:headerId WITH USER_MODE FOR UPDATE];
        if(locked.State__c=='Stopped') return;
        if(errors>0 || scanned>50000) {
            h.State__c='Failed';h.Reason__c=errors>0?'Check Apex Jobs and template access':'Over 50,000 members. Split the segment.';
        } else if(staging) {
            p.scanned=scanned;p.eligible=eligible;h.Plan__c=JSON.serialize(p);h.State__c='Review';
        } else {
            String source=String.valueOf(headerId);
            h.State__c=[SELECT COUNT() FROM FairMailer_Sequence__c WHERE Source__c=:source AND State__c='Ready' WITH USER_MODE]>0?'Waiting':'Finished';
            h.Due__c=System.now().addMinutes(15);
            if(dailyLimit) {
                h.Due__c=Datetime.newInstanceGmt(System.now().dateGmt().addDays(1),Time.newInstance(0,0,0,0));
                h.Reason__c='Daily marketing limit reached. Retry after midnight UTC.';
            }
            if(uncertain) h.Reason__c='Check failed rows with FairMailer before retrying. Delivery may have occurred.';
        }
        update as user h;
    }
}
