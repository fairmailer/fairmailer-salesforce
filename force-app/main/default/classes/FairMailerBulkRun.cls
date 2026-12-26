/** Sends a run of more than 2,000 records in the background, checking consent again for each group. */
public with sharing class FairMailerBulkRun implements Database.Batchable<SObject>, Database.AllowsCallouts, Database.Stateful {
    private final String payload;
    private final List<Id> pool;
    private Integer accepted = 0, deferred = 0, failed = 0;

    public FairMailerBulkRun(String payload, List<Id> pool) {
        this.payload = payload;
        this.pool = pool;
    }
    public Database.QueryLocator start(Database.BatchableContext context) {
        return FairMailerBulkSend.locator(payload, pool);
    }
    public void execute(Database.BatchableContext context, List<SObject> scope) {
        Map<String, Object> result = FairMailerBulkSend.sendGroup(payload, new List<Id>(new Map<Id, SObject>(scope).keySet()));
        accepted += (Integer) result.get('accepted');
        deferred += (Integer) result.get('deferred');
        failed += (Integer) result.get('failed');
    }
    public void finish(Database.BatchableContext context) {
        Integer total = accepted + deferred;
        FairMailerAlerts.tell(new Set<String>{ UserInfo.getUserId() }, 'Bulk send finished',
            total.format() + ' emails accepted' + (failed > 0 ? ', ' + failed.format() + ' not sent. Open Activity to review.' : '.'));
    }

    private static AsyncApexJob job(Id jobId) {
        Id me = UserInfo.getUserId();
        List<AsyncApexJob> jobs = [SELECT Id, Status, JobItemsProcessed, TotalJobItems, NumberOfErrors FROM AsyncApexJob
            WHERE Id = :jobId AND CreatedById = :me AND ApexClass.Name = 'FairMailerBulkRun' LIMIT 1];
        if (jobs.isEmpty()) throw new AuraHandledException('Run unavailable.');
        return jobs[0];
    }
    @AuraEnabled
    public static Map<String, Object> status(Id jobId, Boolean stop) {
        AsyncApexJob found = job(jobId);
        if (stop == true && !new Set<String>{ 'Completed', 'Aborted', 'Failed' }.contains(found.Status)) {
            System.abortJob(jobId);
            found = job(jobId);
        }
        return new Map<String, Object>{ 'state' => found.Status, 'done' => found.JobItemsProcessed, 'total' => found.TotalJobItems,
            'errors' => found.NumberOfErrors };
    }
}
