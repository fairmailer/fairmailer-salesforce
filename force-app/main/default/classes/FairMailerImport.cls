/** Reads Salesforce email templates so Studio can convert them. It changes nothing in Salesforce. */
public with sharing class FairMailerImport {
    @AuraEnabled
    public static List<Map<String, Object>> search(String searchTerm) {
        String term = '%' + String.escapeSingleQuotes(searchTerm == null ? '' : searchTerm.trim()) + '%';
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        for (EmailTemplate t : [SELECT Id, Name, Subject, UiType, TemplateType FROM EmailTemplate
            WHERE Name LIKE :term AND TemplateType IN ('text', 'html', 'custom') WITH USER_MODE ORDER BY LastModifiedDate DESC LIMIT 100])
            out.add(new Map<String, Object>{ 'id' => t.Id, 'name' => t.Name, 'subject' => t.Subject,
                'kind' => t.UiType == 'SFX' ? 'Lightning' : 'Classic' });
        return out;
    }
    @AuraEnabled
    public static List<Map<String, Object>> read(List<Id> ids) {
        if (ids == null || ids.isEmpty() || ids.size() > 20) {
            AuraHandledException error = new AuraHandledException('Choose 1 to 20 templates.');
            error.setMessage('Choose 1 to 20 templates.');
            throw error;
        }
        List<Map<String, Object>> out = new List<Map<String, Object>>();
        for (EmailTemplate t : [SELECT Id, Name, Subject, HtmlValue, Body, RelatedEntityType FROM EmailTemplate WHERE Id IN :ids WITH USER_MODE])
            out.add(new Map<String, Object>{ 'name' => t.Name, 'subject' => t.Subject, 'html' => t.HtmlValue, 'text' => t.Body,
                'object' => t.RelatedEntityType });
        return out;
    }
}
