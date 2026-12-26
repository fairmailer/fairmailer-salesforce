/** A random per-enrollment token can only suppress messages to the original address. */
global without sharing class FairMailerUnsubscribe implements Messaging.InboundEmailHandler {
    global Messaging.InboundEmailResult handleInboundEmail(Messaging.InboundEmail email,Messaging.InboundEnvelope envelope) {
        Messaging.InboundEmailResult result=new Messaging.InboundEmailResult();
        result.success=true;
        Matcher m=Pattern.compile('(?i)^unsubscribe\\s+([a-f0-9]{64})$').matcher(email.subject==null?'':email.subject.trim());
        if(!m.matches()) return result;
        String token=m.group(1);
        List<FairMailer_Sequence__c> rows=[SELECT Person__c,AddressHash__c FROM FairMailer_Sequence__c WHERE Token__c=:token LIMIT 1];
        if(rows.isEmpty()) return result;
        Id who=Id.valueOf(rows[0].Person__c);
        String fingerprint=rows[0].AddressHash__c;
        String entity=who.getSObjectType().getDescribe().getName();
        if(entity!='Lead' && entity!='Contact') return result;
        List<SObject> people=Database.query('SELECT Id,Email FROM '+entity+' WHERE Id=:who FOR UPDATE');
        if(!people.isEmpty() && people[0].get('Email')!=null &&
            EncodingUtil.convertToHex(Crypto.generateDigest('SHA-256',Blob.valueOf(((String)people[0].get('Email')).toLowerCase())))==fingerprint){
            people[0].put('HasOptedOutOfEmail',true);
            people[0].put('FairMailer_Opt_In_Email__c',null);
            update people;
        }
        List<FairMailer_Sequence__c> pending=[SELECT Id FROM FairMailer_Sequence__c WHERE AddressHash__c=:fingerprint AND State__c='Pending' FOR UPDATE];
        for(FairMailer_Sequence__c row:pending){
            row.State__c='Stopped';row.Reason__c='Unsubscribed';row.Due__c=null;
        }
        update pending;
        return result;
    }
}
