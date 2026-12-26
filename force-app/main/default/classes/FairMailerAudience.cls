/** Named recipient filters, and list views and reports to pick by name. */
public with sharing class FairMailerAudience {
    private static void require(Boolean ok, String message) {
        if (ok == true) return;
        AuraHandledException error = new AuraHandledException(message);
        error.setMessage(message);
        throw error;
    }

    @AuraEnabled
    public static List<Map<String, Object>> saved() {
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        for (FairMailer_Audience__c a : [SELECT Id, Name, Object__c, Settings__c, CreatedById
            FROM FairMailer_Audience__c WITH USER_MODE ORDER BY Name LIMIT 200])
            out.add(new Map<String, Object>{ 'id' => a.Id, 'name' => a.Name, 'object' => a.Object__c, 'settings' => a.Settings__c,
                'mine' => a.CreatedById == UserInfo.getUserId() });
        return out;
    }
    @AuraEnabled
    public static List<Map<String, Object>> save(String name, String objectApiName, String settings) {
        require(String.isNotBlank(name) && name.trim().length() <= 80, 'Name the audience in up to 80 characters.');
        require(String.isNotBlank(objectApiName) && String.isNotBlank(settings) && settings.length() <= 32000, 'These filters are too long to save.');
        JSON.deserializeUntyped(settings);
        String clean = name.trim();
        Id me = UserInfo.getUserId();
        List<FairMailer_Audience__c> same = [SELECT Id FROM FairMailer_Audience__c WHERE Name = :clean AND Object__c = :objectApiName
            AND CreatedById = :me WITH USER_MODE LIMIT 1];
        FairMailer_Audience__c row = same.isEmpty() ? new FairMailer_Audience__c() : same[0];
        row.Name = clean;
        row.Object__c = objectApiName;
        row.Settings__c = settings;
        upsert as user row;
        return saved();
    }
    @AuraEnabled
    public static List<Map<String, Object>> remove(Id audienceId) {
        require(audienceId != null && audienceId.getSObjectType() == FairMailer_Audience__c.SObjectType, 'Choose a saved audience.');
        delete as user new FairMailer_Audience__c(Id = audienceId);
        return saved();
    }

    @AuraEnabled
    public static List<Map<String, Object>> sources(String objectApiName, String searchTerm) {
        String term = '%' + String.escapeSingleQuotes(searchTerm == null ? '' : searchTerm.trim()) + '%';
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        for (ListView v : [SELECT Id, Name FROM ListView WHERE SobjectType = :objectApiName AND Name LIKE :term
            WITH USER_MODE ORDER BY Name LIMIT 25])
            out.add(new Map<String, Object>{ 'id' => v.Id, 'label' => v.Name, 'detail' => 'List view' });
        try {
            for (Report r : [SELECT Id, Name, FolderName FROM Report WHERE Format = 'Tabular' AND Name LIKE :term
                WITH USER_MODE ORDER BY LastRunDate DESC NULLS LAST LIMIT 25])
                out.add(new Map<String, Object>{ 'id' => r.Id, 'label' => r.Name,
                    'detail' => 'Report' + (String.isBlank(r.FolderName) ? '' : ', ' + r.FolderName) });
        } catch (Exception ignored) {
            // People without report access still get list views.
        }
        return out;
    }
}
