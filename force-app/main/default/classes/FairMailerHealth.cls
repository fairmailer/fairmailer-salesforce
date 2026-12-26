/** Settings and checks behind the Delivery health page. */
public with sharing class FairMailerHealth {
    private static final Map<String, SObjectField> LISTS = new Map<String, SObjectField>{
        'alerts' => FairMailer_Brand__c.Alert_Users__c, 'weekly' => FairMailer_Brand__c.Report_Users__c
    };
    private static void require(Boolean ok, String message) {
        if (ok == true) return;
        AuraHandledException error = new AuraHandledException(message);
        error.setMessage(message);
        throw error;
    }

    @AuraEnabled
    public static Map<String, Object> load() {
        List<FairMailer_Brand__c> rows = [SELECT Alert_Users__c, Report_Users__c, Store_Content__c
            FROM FairMailer_Brand__c WHERE Key__c = 'default' WITH USER_MODE LIMIT 1];
        FairMailer_Brand__c s = rows.isEmpty() ? new FairMailer_Brand__c(Store_Content__c = false) : rows[0];
        List<Map<String, Object>> reasons = new List<Map<String, Object>>();
        for (AggregateResult row : [SELECT ErrorCode__c code, COUNT(Id) n FROM FairMailer_Activity__c
            WHERE CreatedDate = LAST_N_DAYS:7 AND ErrorCode__c != null WITH USER_MODE
            GROUP BY ErrorCode__c ORDER BY COUNT(Id) DESC LIMIT 3])
            reasons.add(new Map<String, Object>{ 'code' => row.get('code'), 'count' => row.get('n') });
        return new Map<String, Object>{
            'alerts' => membership(s.Alert_Users__c),
            'weekly' => membership(s.Report_Users__c),
            'keepContent' => s.Store_Content__c == true,
            'sync' => FairMailerStatusSync.scheduleStatus(),
            'week' => FairMailerActivity.summary7d(),
            'reasons' => reasons,
            'tracking' => FairMailerTracking.status()
        };
    }
    private static Map<String, Object> membership(String ids) {
        String me = UserInfo.getUserId();
        Set<String> others = FairMailerAlerts.people(ids);
        Boolean mine = others.remove(me);
        List<String> names = new List<String>();
        for (User u : [SELECT Name FROM User WHERE Id IN :others WITH USER_MODE ORDER BY Name LIMIT 20]) names.add(u.Name);
        return new Map<String, Object>{ 'me' => mine, 'others' => names };
    }

    /** People turn alerts and the weekly summary on or off for themselves only. */
    @AuraEnabled
    public static Map<String, Object> save(String setting, Boolean enabled) {
        FairMailer_Brand__c s = FairMailerDesign.defaultRow();
        SObjectField field = LISTS.get(setting);
        if (field != null) {
            Set<String> ids = FairMailerAlerts.people(s.Id == null ? '' : (String) current(s.Id).get(field));
            if (enabled == true) ids.add(UserInfo.getUserId()); else ids.remove(UserInfo.getUserId());
            require(ids.size() <= 100, 'Up to 100 people can turn this on.');
            s.put(field, String.join(new List<String>(ids), ','));
        } else {
            require(setting == 'keepContent', 'Unknown setting.');
            s.Store_Content__c = enabled == true;
        }
        Database.upsert(s, FairMailer_Brand__c.Key__c, true, AccessLevel.USER_MODE);
        if (setting == 'weekly') {
            if (String.isBlank(s.Report_Users__c)) FairMailerReport.stop(); else FairMailerReport.ensureScheduled();
        }
        return load();
    }
    private static FairMailer_Brand__c current(Id key) {
        return [SELECT Alert_Users__c, Report_Users__c FROM FairMailer_Brand__c WHERE Id = :key WITH USER_MODE];
    }

    /** Two calls, because Salesforce does not let one transaction grant access and save app data. */
    @AuraEnabled
    public static Map<String, Object> enableTracking(Id siteId, String step) {
        try {
            if (step == 'access') FairMailerTracking.grant(siteId); else FairMailerTracking.initialize(siteId);
        } catch (Exception error) {
            require(false, error instanceof FairMailerTracking.TrackingException ? error.getMessage()
                : 'Salesforce did not allow this change. You need permission to manage sites and assign permission sets.');
        }
        return FairMailerTracking.status();
    }
}
