/** User-owned Salesforce email sequences. Promotional messages never use the transactional API. */
@RestResource(urlMapping='/fairmailer/job-interest')
global with sharing class FairMailerSequence {
    public class Plan {
        public Id source, first, alternate, followup, last;
        public String audience, segment, run, unsubscribe, footer, jobUrl;
        public Boolean callTask;
        public Long approvedAt;
    }
    public class AudiencePage {
        public List<FairMailer_Sequence__c> rows=new List<FairMailer_Sequence__c>();
        public Integer scanned=0;
        public Id more;
    }
    private static void check(Boolean ok,String reason) {
        if (ok!=true) {
            AuraHandledException ex=new AuraHandledException(reason);
            ex.setMessage(reason);
            throw ex;
        }
    }
    private static String digest(String value) {
        return EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(value)));
    }
    public static String address(SObject row) {
        if (row==null || row.get('HasOptedOutOfEmail')!=false ||
            (row instanceof Lead && row.get('IsConverted')==true)) return null;
        String email=(String)row.get('Email');
        if (String.isBlank(email) || email!=(String)row.get('FairMailer_Opt_In_Email__c')) return null;
        return email.toLowerCase();
    }
    public static Map<Id,SObject> people(Set<Id> ids,String audience) {
        Map<Id,SObject> rows=new Map<Id,SObject>();
        if (ids.isEmpty()) return rows;
        if (audience=='Lead') {
            for (Lead l:[SELECT Id,Email,HasOptedOutOfEmail,FairMailer_Opt_In_Email__c,IsConverted FROM Lead
                WHERE Id IN :ids WITH USER_MODE]) rows.put(l.Id,l);
        } else {
            for (Contact c:[SELECT Id,Email,HasOptedOutOfEmail,FairMailer_Opt_In_Email__c FROM Contact
                WHERE Id IN :ids WITH USER_MODE]) rows.put(c.Id,c);
        }
        return rows;
    }
    private static AudiencePage audience(Plan p,Id cursorId) {
        AudiencePage chunk=new AudiencePage();
        List<Id> ids=new List<Id>();
        if (p.source.getSObjectType()==Campaign.SObjectType) {
            String segment=p.segment;
            Id source=p.source;
            String q='SELECT Id,LeadId,ContactId,HasResponded,Campaign.IsActive FROM CampaignMember WHERE CampaignId=:source'+
                (p.audience=='Lead'?' AND LeadId!=null':' AND ContactId!=null')+
                (cursorId==null?'':' AND Id>:cursorId')+(String.isBlank(segment)?'':' AND Status=:segment')+
                ' WITH USER_MODE ORDER BY Id LIMIT 201';
            List<CampaignMember> members=Database.query(q);
            if(members.size()>200) {chunk.more=members[199].Id; members.remove(200);}
            for(CampaignMember member:members) {
                chunk.scanned++;
                if(member.Campaign.IsActive && !member.HasResponded)
                    ids.add(p.audience=='Lead'?member.LeadId:member.ContactId);
            }
        } else {
            check(p.source.getSObjectType().getDescribe().getName()==p.audience,'Choose a matching Lead or Contact.');
            chunk.scanned=1;
            ids.add(p.source);
        }
        Map<Id,SObject> data=people(new Set<Id>(ids),p.audience);
        Map<String,FairMailer_Sequence__c> candidates=new Map<String,FairMailer_Sequence__c>();
        String settings=JSON.serialize(p);
        for (Id who:ids) {
            String email=address(data.get(who));
            if (email==null) continue;
            String key=digest(p.source+'|'+p.run.toLowerCase()+'|'+email);
            if (candidates.containsKey(key)) continue;
            String variant=p.alternate!=null && '89abcdef'.contains(key.left(1))?'B':'A';
            candidates.put(key,new FairMailer_Sequence__c(Person__c=who,Source__c=p.source,Run__c=p.run,
                AddressHash__c=digest(email),EventKey__c=key,Variant__c=variant,Plan__c=settings,
                State__c='Pending',Sent__c=0,Due__c=System.now()));
        }
        Set<String> keys=candidates.keySet();
        if(!keys.isEmpty()) {
            for (FairMailer_Sequence__c old:[SELECT EventKey__c FROM FairMailer_Sequence__c WHERE EventKey__c IN :keys WITH USER_MODE])
                candidates.remove(old.EventKey__c);
        }
        chunk.rows=candidates.values();
        return chunk;
    }
    private static String review(Plan p,AudiencePage chunk) {
        Set<Id> ids=new Set<Id>{p.first,p.alternate,p.followup,p.last};
        ids.remove(null);
        List<String> evidence=new List<String>{JSON.serialize(p),UserInfo.getUserEmail()};
        for (FairMailer_Template__c tpl:[SELECT Id,LastModifiedDate,Target_Object__c FROM FairMailer_Template__c
            WHERE Id IN :ids WITH USER_MODE ORDER BY Id]) {
            check(tpl.Target_Object__c==p.audience,'Choose templates for this audience.');
            evidence.add(tpl.Id+'-'+tpl.LastModifiedDate.getTime());
            ids.remove(tpl.Id);
        }
        check(ids.isEmpty(),'Template access required.');
        for(FairMailer_Sequence__c entry:chunk.rows) evidence.add(entry.EventKey__c+'|'+entry.Person__c);
        return digest(JSON.serialize(evidence));
    }
    @TestVisible private static List<String> serviceCache;
    @AuraEnabled
    public static List<String> unsubscribeServices() {
        if (serviceCache==null) {
            serviceCache=new List<String>();
            List<ApexClass> handlers=[SELECT Id FROM ApexClass WHERE Name='FairMailerUnsubscribe' AND NamespacePrefix=null LIMIT 1];
            if (!handlers.isEmpty()) {
                Id handler=handlers[0].Id;
                for (EmailServicesAddress endpoint:[SELECT LocalPart,EmailDomainName,AuthorizedSenders,Function.AuthorizedSenders
                    FROM EmailServicesAddress WHERE IsActive=true AND Function.IsActive=true AND Function.ApexClassId=:handler]) {
                    if (String.isBlank(endpoint.AuthorizedSenders) && String.isBlank(endpoint.Function.AuthorizedSenders))
                        serviceCache.add(endpoint.LocalPart+'@'+endpoint.EmailDomainName);
                }
            }
        }
        return serviceCache;
    }
    @AuraEnabled
    public static Map<String,Object> prepare(String payload,Id cursorId,String approval) {
        Plan p=(Plan)JSON.deserializeStrict(payload,Plan.class);
        check(p!=null && p.source!=null && p.first!=null && new Set<String>{'Lead','Contact'}.contains(p.audience)
            && p.run!=null && Pattern.matches('[a-zA-Z0-9][a-zA-Z0-9 _-]{0,63}',p.run) &&
            String.isNotBlank(p.footer) && p.footer.length()<=300 && (p.last==null || p.followup!=null),
            'Review name, audience, templates and sender footer.');
        check(unsubscribeServices().contains(p.unsubscribe),'Select an active FairMailerUnsubscribe service address.');
        check(String.isBlank(p.jobUrl) || (p.jobUrl.length()<=512 && Pattern.matches('https://[a-zA-Z0-9.-]+/[a-zA-Z0-9/_%-]+',p.jobUrl) && p.callTask!=true),
            'Use a direct HTTPS job URL without a query or fragment. Choose either click follow-up or day 14.');
        check(p.first!=p.alternate,'Choose different A/B templates.');
        p.approvedAt=null;
        AudiencePage chunk=audience(p,cursorId);
        String proof=review(p,chunk);
        Integer b=0;
        for(FairMailer_Sequence__c entry:chunk.rows) if(entry.Variant__c=='B') b++;
        if (String.isNotBlank(approval)) {
            check(proof.equals(approval) && !chunk.rows.isEmpty(),'Audience or templates changed. Review again.');
            p.approvedAt=System.now().getTime();
            for(FairMailer_Sequence__c entry:chunk.rows) {
                entry.Plan__c=JSON.serialize(p);
                if(String.isNotBlank(p.jobUrl)) entry.FairMailer_Job_Key__c=EncodingUtil.convertToHex(Crypto.generateAesKey(256));
                entry.Token__c=EncodingUtil.convertToHex(Crypto.generateAesKey(256));
            }
            insert as user chunk.rows;
            FairMailerRunner.ensureScheduled();
            Database.executeBatch(new FairMailerRunner(),5);
        }
        return new Map<String,Object>{'review'=>proof,'scanned'=>chunk.scanned,'eligible'=>chunk.rows.size(),
            'next'=>chunk.more,'variantB'=>b,'sender'=>UserInfo.getUserEmail()};
    }
    @AuraEnabled
    public static List<AggregateResult> report(Id source) {
        String ref=String.valueOf(source);
        Id actor=UserInfo.getUserId();
        return [SELECT Run__c runName,Variant__c variant,State__c outcome,Reason__c reason,
            COUNT(Id) members,SUM(Sent__c) accepted,MIN(Due__c) upcoming FROM FairMailer_Sequence__c
            WHERE Source__c=:ref AND OwnerId=:actor WITH USER_MODE
            GROUP BY Run__c,Variant__c,State__c,Reason__c ORDER BY Run__c LIMIT 500];
    }
    @AuraEnabled
    public static Integer stop(Id source,String run) {
        String ref=String.valueOf(source);
        Id actor=UserInfo.getUserId();
        List<FairMailer_Sequence__c> rows=[SELECT Id FROM FairMailer_Sequence__c
            WHERE Source__c=:ref AND OwnerId=:actor AND Run__c=:run AND State__c='Pending' WITH USER_MODE LIMIT 1000 FOR UPDATE];
        for(FairMailer_Sequence__c entry:rows) finish(entry,'Stopped','Manual');
        update as user rows;
        return rows.size();
    }
    private static void finish(FairMailer_Sequence__c entry,String state,String reason) {
        entry.State__c=state;
        entry.Reason__c=reason;
        entry.Due__c=null;
    }
    public static String mergeFields(String body,Map<String,Object> data,Boolean html) {
        if(body==null) return '';
        body=body.replace(FairMailerDesign.ITEMS_MARK,'');
        Matcher tokens=Pattern.compile('[{]{2,3}\\s*([a-zA-Z0-9_.-]+)\\s*[}]{2,3}').matcher(body);
        Integer pos=0;
        List<String> parts=new List<String>();
        while(tokens.find()) {
            String key=tokens.group(1);
            check(data.get(key)!=null,'Missing merge field');
            String value=String.valueOf(data.get(key));
            parts.add(body.substring(pos,tokens.start()));
            parts.add(html?value.escapeHtml4():value);
            pos=tokens.end();
        }
        parts.add(body.substring(pos));
        return String.join(parts,'');
    }
    private static Messaging.SingleEmailMessage compose(FairMailer_Sequence__c entry,Plan p,Id who,Id templateId) {
        FairMailer_Template__c tpl=[SELECT Id,Subject__c,HTML_Body__c,Text_Body__c,Variables_JSON__c,Fields_JSON__c,Target_Object__c,LastModifiedDate
            FROM FairMailer_Template__c WHERE Id=:templateId WITH USER_MODE];
        check(tpl.Target_Object__c==p.audience && tpl.LastModifiedDate.getTime()<=p.approvedAt,'Template changed');
        List<String> vars=String.isBlank(tpl.Variables_JSON__c)?new List<String>():
            (List<String>)JSON.deserialize(tpl.Variables_JSON__c,List<String>.class);
        Map<String,Object> data=FairMailerSchemaService.resolveRecordVariables(who,vars);
        check(FairMailerDesign.fillEmpty(data,tpl.Fields_JSON__c)==null,'Missing merge field');
        String subject=mergeFields(tpl.Subject__c,data,false);
        check(!subject.contains('\r') && !subject.contains('\n') && subject.length()<=255,'Check subject');
        check(String.isNotBlank(tpl.Text_Body__c),'Add plain text');
        String link='mailto:'+p.unsubscribe+'?subject=Unsubscribe%20'+entry.Token__c;
        Messaging.SingleEmailMessage message=new Messaging.SingleEmailMessage();
        message.setTargetObjectId(who);
        message.setOptOutPolicy('REJECT');
        message.setSaveAsActivity(true);
        message.setUseSignature(false);
        message.setSubject(subject);
        String job=String.isBlank(p.jobUrl)?null:p.jobUrl+'?fm_ref='+entry.FairMailer_Job_Key__c;
        message.setPlainTextBody(mergeFields(tpl.Text_Body__c,data,false)+(job==null?'':'\n\nView job: '+job)+'\n\n'+p.footer+'\nUnsubscribe: '+link);
        if(String.isNotBlank(tpl.HTML_Body__c)) {
            String html=mergeFields(tpl.HTML_Body__c,data,true);
            String footer='<p>'+p.footer.escapeHtml4()+' · <a href="'+link.escapeHtml4()+'">Unsubscribe</a></p>';
            if(job!=null) footer='<p><a href="'+job.escapeHtml4()+'">View job</a></p>'+footer;
            Integer closing=html.toLowerCase().lastIndexOf('</body>');
            message.setHtmlBody(closing<0?html+footer:html.left(closing)+footer+html.substring(closing));
        }
        return message;
    }
    @TestVisible private static Messaging.SingleEmailMessage advance(FairMailer_Sequence__c entry,Datetime now) {
        Plan p=(Plan)JSON.deserialize(entry.Plan__c,Plan.class);
        check(unsubscribeServices().contains(p.unsubscribe),'Unsubscribe service disabled');
        Id who=Id.valueOf(entry.Person__c);
        String email=address(people(new Set<Id>{who},p.audience).get(who));
        if (email==null || digest(email)!=entry.AddressHash__c) {
            finish(entry,'Stopped','Consent or address changed');
            return null;
        }
        if(p.source.getSObjectType()==Campaign.SObjectType) {
            List<CampaignMember> members=[SELECT Status,HasResponded,Campaign.IsActive FROM CampaignMember
                WHERE CampaignId=:p.source AND (LeadId=:who OR ContactId=:who) WITH USER_MODE LIMIT 1];
            if(members.isEmpty() || !members[0].Campaign.IsActive || members[0].HasResponded ||
                (String.isNotBlank(p.segment) && members[0].Status!=p.segment)) {
                finish(entry,'Stopped',!members.isEmpty() && members[0].HasResponded?'Responded':'Left segment');
                return null;
            }
        }
        if ([SELECT COUNT() FROM EmailMessage WHERE Incoming=true AND FromAddress=:email
            AND CreatedDate>=:entry.CreatedDate WITH USER_MODE LIMIT 1]>0) {
            finish(entry,'Stopped','Replied');
            return null;
        }
        Integer step=entry.Sent__c.intValue();
        if(step==0 && now>entry.CreatedDate.addDays(1)) {
            finish(entry,'Stopped','First send expired');
            return null;
        }
        Id tpl=step==0?(entry.Variant__c=='B'?p.alternate:p.first):step==1?p.followup:step==2?p.last:null;
        if(tpl==null) {
            if(p.callTask==true) {
                Task task=new Task(WhoId=who,ActivityDate=now.date(),Subject='Follow up by phone - '+p.run);
                insert as user task;
            }
            finish(entry,'Completed',p.callTask==true?'Call task created':'Sent');
            return null;
        }
        Messaging.SingleEmailMessage message=compose(entry,p,who,tpl);
        entry.Sent__c++;
        if(step==0 && p.followup!=null) entry.Due__c=now.addDays(3);
        else if(step==1 && p.last!=null) entry.Due__c=now.addDays(4);
        else if(p.callTask==true) entry.Due__c=now.addDays(step==0 ? 14 : step==1 ? 11 : 7);
        else finish(entry,'Completed','Sent');
        return message;
    }
    // Called by an authenticated recruiting portal after human confirmation, never by a GET or email scanner.
    @HttpPost
    global static void recordInterest(String reference) {
        if(String.isBlank(reference) || !Pattern.matches('[a-f0-9]{64}',reference)) return;
        List<FairMailer_Sequence__c> entries=[SELECT Id,Person__c,OwnerId,Run__c,State__c,Sent__c,
            Plan__c,AddressHash__c,FairMailer_Job_Clicked__c FROM FairMailer_Sequence__c
            WHERE FairMailer_Job_Key__c=:reference AND CreatedDate=LAST_N_DAYS:30 WITH USER_MODE FOR UPDATE];
        if(entries.isEmpty()) return;
        FairMailer_Sequence__c entry=entries[0];
        if(entry.FairMailer_Job_Clicked__c!=null || entry.Sent__c<1 ||
            !new Set<String>{'Pending','Completed'}.contains(entry.State__c)) return;
        Id who=Id.valueOf(entry.Person__c);
        Plan plan=(Plan)JSON.deserialize(entry.Plan__c,Plan.class);
        String email=address(people(new Set<Id>{who},plan.audience).get(who));
        if(email==null || digest(email)!=entry.AddressHash__c || String.isBlank(plan.jobUrl)) return;
        if(plan.source.getSObjectType()==Campaign.SObjectType &&
            [SELECT COUNT() FROM CampaignMember WHERE CampaignId=:plan.source AND Campaign.IsActive=true
             AND (ContactId=:who OR LeadId=:who) AND HasResponded=false WITH USER_MODE]==0) return;
        entry.FairMailer_Job_Clicked__c=System.now();
        finish(entry,'Completed','Job interest');
        update as user entry;
        Task task=new Task(WhoId=who,OwnerId=entry.OwnerId,ActivityDate=Date.today(),
            Subject='Review job interest - '+entry.Run__c,Description=plan.jobUrl);
        insert as user task;
    }
    public static void processDue(Set<Id> ids) {
        Datetime now=System.now();
        Id actor=UserInfo.getUserId();
        List<FairMailer_Sequence__c> entries=[SELECT Id,CreatedDate,State__c,Reason__c,AddressHash__c,Person__c,
            Sent__c,Token__c,FairMailer_Job_Key__c,Plan__c,Due__c,Variant__c FROM FairMailer_Sequence__c
            WHERE Id IN :ids AND OwnerId=:actor AND State__c='Pending' AND Due__c<=:now
            WITH USER_MODE LIMIT 5 FOR UPDATE];
        List<Messaging.SingleEmailMessage> outbound=new List<Messaging.SingleEmailMessage>();
        List<FairMailer_Sequence__c> sending=new List<FairMailer_Sequence__c>();
        for(FairMailer_Sequence__c entry:entries) {
            try {
                Messaging.SingleEmailMessage message=advance(entry,now);
                if(message!=null) {outbound.add(message);sending.add(entry);}
            } catch(Exception error) {
                finish(entry,'Failed',error instanceof AuraHandledException?error.getMessage():'Check access and data');
            }
        }
        if(!outbound.isEmpty()) {
            Messaging.SendEmailResult[] results=Messaging.sendEmail(outbound,false);
            for(Integer i=0;i<results.size();i++) {
                if (!results[i].isSuccess()) {
                    sending[i].Sent__c--;
                    finish(sending[i],'Failed',String.valueOf(results[i].getErrors()[0].getStatusCode()));
                }
            }
        }
        if(!entries.isEmpty()) update as user entries;
    }
}
