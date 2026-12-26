public with sharing class FairMailerRunner implements Schedulable,Database.Batchable<FairMailer_Sequence__c> {
    public static void ensureScheduled() {
        String name='FairMailer follow-up '+UserInfo.getUserId();
        if ([SELECT COUNT() FROM CronTrigger WHERE CronJobDetail.Name=:name AND State IN ('WAITING','ACQUIRED','EXECUTING')]==0)
            System.schedule(name,'0 0 * * * ?',new FairMailerRunner());
    }
    public void execute(SchedulableContext context) {
        Id actor=UserInfo.getUserId();
        Datetime now=System.now();
        if ([SELECT COUNT() FROM FairMailer_Sequence__c WHERE OwnerId=:actor AND State__c='Pending' AND Due__c<=:now WITH USER_MODE LIMIT 1]>0)
            Database.executeBatch(new FairMailerRunner(),5);
    }
    public Iterable<FairMailer_Sequence__c> start(Database.BatchableContext context) {
        Id actor=UserInfo.getUserId();
        Datetime now=System.now();
        return [SELECT Id FROM FairMailer_Sequence__c WHERE OwnerId=:actor AND State__c='Pending'
            AND Due__c<=:now WITH USER_MODE ORDER BY Due__c LIMIT 5000];
    }
    public void execute(Database.BatchableContext context,List<FairMailer_Sequence__c> scope) {
        FairMailerSequence.processDue(new Map<Id,FairMailer_Sequence__c>(scope).keySet());
    }
    public void finish(Database.BatchableContext context) {}
}
