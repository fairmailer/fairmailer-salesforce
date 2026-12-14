/**
 * Exposes accessible Salesforce SObjects and merge fields for the Email Template Studio,
 * and safely resolves {{Object.Field}} / {{Object.Parent.Field}} tokens from a Record Id.
 */
public with sharing class FairMailerSchemaService {
    private static final List<String> FEATURED_OBJECTS = new List<String>{
        'Contact',
        'Lead',
        'Account',
        'Opportunity',
        'Case',
        'Order',
        'Contract',
        'User',
        'Task'
    };

    private static final List<String> PARENT_PREFERRED_FIELDS = new List<String>{
        'Name',
        'FirstName',
        'LastName',
        'Email',
        'Title'
    };

    public class ObjectOption {
        @AuraEnabled public String apiName;
        @AuraEnabled public String label;
        @AuraEnabled public Boolean isCustom;
    }

    public class MergeFieldOption {
        @AuraEnabled public String apiName;
        @AuraEnabled public String label;
        @AuraEnabled public String type;
        @AuraEnabled public String mergeToken;
        @AuraEnabled public String groupName;
    }

    public static List<ObjectOption> getQueryableObjects() {
        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        List<ObjectOption> featured = new List<ObjectOption>();
        Set<String> seen = new Set<String>();

        for (String name : FEATURED_OBJECTS) {
            Schema.SObjectType t = globalMap.get(name);
            if (t == null) continue;
            Schema.DescribeSObjectResult d = t.getDescribe();
            if (d.isAccessible() && d.isQueryable()) {
                ObjectOption opt = new ObjectOption();
                opt.apiName = d.getName();
                opt.label = d.getLabel();
                opt.isCustom = d.isCustom();
                featured.add(opt);
                seen.add(d.getName());
            }
        }

        List<ObjectOption> customObjs = new List<ObjectOption>();
        for (String key : globalMap.keySet()) {
            Schema.DescribeSObjectResult d = globalMap.get(key).getDescribe();
            String api = d.getName();
            if (seen.contains(api) || api == 'FairMailer_Template__c') continue;
            if (!d.isCustom() || !d.isAccessible() || !d.isQueryable() || d.isCustomSetting()) continue;
            if (api.endsWith('__mdt') || api.endsWith('__e') || api.endsWith('__x')) continue;
            ObjectOption opt = new ObjectOption();
            opt.apiName = api;
            opt.label = d.getLabel();
            opt.isCustom = true;
            customObjs.add(opt);
            if (customObjs.size() >= 60) break;
        }

        featured.addAll(customObjs);
        return featured;
    }

    public static List<Map<String, Object>> getMergeFields(String objectApiName) {
        List<Map<String, Object>> results = new List<Map<String, Object>>();
        if (String.isBlank(objectApiName)) return results;

        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        Schema.SObjectType objType = globalMap.get(objectApiName);
        if (objType == null) return results;

        Schema.DescribeSObjectResult objDesc = objType.getDescribe();
        if (!objDesc.isAccessible() || !objDesc.isQueryable()) return results;

        String canonicalObj = objDesc.getName();
        Map<String, Schema.SObjectField> fieldMap = objDesc.fields.getMap();
        List<String> fieldNames = new List<String>(fieldMap.keySet());
        fieldNames.sort();

        Integer relatedAdded = 0;
        for (String fKey : fieldNames) {
            Schema.DescribeFieldResult fd = fieldMap.get(fKey).getDescribe();
            if (!fd.isAccessible()) continue;
            Schema.DisplayType dt = fd.getType();
            if (dt == Schema.DisplayType.ADDRESS || dt == Schema.DisplayType.LOCATION || dt == Schema.DisplayType.BASE64) {
                continue;
            }
            if (dt == Schema.DisplayType.REFERENCE) {
                if (relatedAdded >= 30) continue;
                String relName = fd.getRelationshipName();
                List<Schema.SObjectType> refs = fd.getReferenceTo();
                if (String.isBlank(relName) || refs == null || refs.size() != 1) continue;
                Schema.DescribeSObjectResult parentDesc = refs[0].getDescribe();
                if (!parentDesc.isAccessible()) continue;
                Map<String, Schema.SObjectField> parentFields = parentDesc.fields.getMap();
                for (String pfName : PARENT_PREFERRED_FIELDS) {
                    if (!parentFields.containsKey(pfName.toLowerCase())) continue;
                    Schema.DescribeFieldResult pfd = parentFields.get(pfName.toLowerCase()).getDescribe();
                    if (!pfd.isAccessible()) continue;
                    String path = relName + '.' + pfd.getName();
                    results.add(new Map<String, Object>{
                        'apiName' => path,
                        'label' => fd.getLabel().removeEnd(' ID') + ' > ' + pfd.getLabel(),
                        'type' => String.valueOf(pfd.getType()),
                        'mergeToken' => '{{' + canonicalObj + '.' + path + '}}',
                        'group' => 'Related'
                    });
                    relatedAdded += 1;
                    if (relatedAdded >= 30) break;
                }
                continue;
            }

            results.add(new Map<String, Object>{
                'apiName' => fd.getName(),
                'label' => fd.getLabel(),
                'type' => String.valueOf(dt),
                'mergeToken' => '{{' + canonicalObj + '.' + fd.getName() + '}}',
                'group' => 'Direct'
            });
        }

        return results;
    }

    /**
     * Safely resolves template variable tokens (e.g. "Contact.FirstName", "Contact.Account.Name",
     * or shorthand "FirstName") from a Salesforce record using schema-validated SOQL.
     */
    public static Map<String, Object> resolveRecordVariables(Id recordId, List<String> variableNames) {
        Map<String, Object> resolved = new Map<String, Object>();
        if (recordId == null || variableNames == null || variableNames.isEmpty()) {
            return resolved;
        }

        Schema.SObjectType objType = recordId.getSObjectType();
        Schema.DescribeSObjectResult objDesc = objType.getDescribe();
        if (!objDesc.isAccessible() || !objDesc.isQueryable()) {
            return resolved;
        }

        String canonicalObj = objDesc.getName();
        Map<String, Schema.SObjectField> fieldMap = objDesc.fields.getMap();
        Map<String, String> relNameToFieldKey = new Map<String, String>();
        for (String fk : fieldMap.keySet()) {
            Schema.DescribeFieldResult fd = fieldMap.get(fk).getDescribe();
            if (fd.isAccessible() && String.isNotBlank(fd.getRelationshipName())) {
                relNameToFieldKey.put(fd.getRelationshipName().toLowerCase(), fk);
            }
        }

        // Map original variable token -> validated SOQL path
        Map<String, String> tokenToSoqlPath = new Map<String, String>();
        Set<String> soqlFields = new Set<String>{ 'Id' };

        for (String rawVar : variableNames) {
            if (String.isBlank(rawVar)) continue;
            String trimmed = rawVar.trim();
            String relativePath = trimmed;
            if (trimmed.startsWithIgnoreCase(canonicalObj + '.')) {
                relativePath = trimmed.substring(canonicalObj.length() + 1);
            }
            List<String> segments = relativePath.split('\\.');
            if (segments.size() == 1) {
                String fKey = segments[0].toLowerCase();
                if (fieldMap.containsKey(fKey)) {
                    Schema.DescribeFieldResult fd = fieldMap.get(fKey).getDescribe();
                    if (fd.isAccessible()) {
                        String validPath = fd.getName();
                        tokenToSoqlPath.put(trimmed, validPath);
                        soqlFields.add(validPath);
                    }
                }
            } else if (segments.size() == 2) {
                String relKey = segments[0].toLowerCase();
                String parentFieldKey = segments[1].toLowerCase();
                if (relNameToFieldKey.containsKey(relKey)) {
                    Schema.DescribeFieldResult refFd = fieldMap.get(relNameToFieldKey.get(relKey)).getDescribe();
                    List<Schema.SObjectType> refs = refFd.getReferenceTo();
                    if (refs != null && refs.size() == 1) {
                        Schema.DescribeSObjectResult parentDesc = refs[0].getDescribe();
                        if (parentDesc.isAccessible()) {
                            Map<String, Schema.SObjectField> parentFields = parentDesc.fields.getMap();
                            if (parentFields.containsKey(parentFieldKey)) {
                                Schema.DescribeFieldResult pfd = parentFields.get(parentFieldKey).getDescribe();
                                if (pfd.isAccessible()) {
                                    String validPath = refFd.getRelationshipName() + '.' + pfd.getName();
                                    tokenToSoqlPath.put(trimmed, validPath);
                                    soqlFields.add(validPath);
                                }
                            }
                        }
                    }
                }
            }
        }

        if (tokenToSoqlPath.isEmpty()) {
            return resolved;
        }

        List<String> selectList = new List<String>(soqlFields);
        String soql = 'SELECT ' + String.join(selectList, ', ') +
            ' FROM ' + canonicalObj +
            ' WHERE Id = :recordId LIMIT 1';

        List<SObject> rows = Database.query(soql);
        if (rows.isEmpty()) {
            return resolved;
        }
        SObject rec = rows[0];

        for (String token : tokenToSoqlPath.keySet()) {
            String path = tokenToSoqlPath.get(token);
            Object val = readFieldPath(rec, path);
            if (val != null) {
                resolved.put(token, String.valueOf(val));
            }
        }
        return resolved;
    }

    private static Object readFieldPath(SObject rec, String path) {
        if (rec == null || String.isBlank(path)) return null;
        if (!path.contains('.')) {
            return rec.get(path);
        }
        List<String> parts = path.split('\\.');
        SObject parent = rec.getSObject(parts[0]);
        if (parent == null) return null;
        return parent.get(parts[1]);
    }

    /**
     * Searches recent accessible records for any queryable Salesforce SObject using
     * its dynamically discovered Name field (e.g. Name, CaseNumber, OrderNumber, Subject).
     */
    public static List<Map<String, Object>> searchRecentRecords(String objectApiName, String searchTerm) {
        List<Map<String, Object>> results = new List<Map<String, Object>>();
        if (String.isBlank(objectApiName)) return results;

        Map<String, Schema.SObjectType> globalMap = Schema.getGlobalDescribe();
        Schema.SObjectType objType = globalMap.get(objectApiName);
        if (objType == null) return results;

        Schema.DescribeSObjectResult objDesc = objType.getDescribe();
        if (!objDesc.isAccessible() || !objDesc.isQueryable()) return results;

        String canonicalObj = objDesc.getName();
        Map<String, Schema.SObjectField> fieldMap = objDesc.fields.getMap();

        String nameField = null;
        Boolean nameFilterable = false;
        for (String fk : fieldMap.keySet()) {
            Schema.DescribeFieldResult fd = fieldMap.get(fk).getDescribe();
            if (fd.isNameField() && fd.isAccessible()) {
                nameField = fd.getName();
                nameFilterable = fd.isFilterable();
                break;
            }
        }
        if (nameField == null && fieldMap.containsKey('name')) {
            Schema.DescribeFieldResult fd = fieldMap.get('name').getDescribe();
            if (fd.isAccessible()) {
                nameField = fd.getName();
                nameFilterable = fd.isFilterable();
            }
        }

        String subtitleField = null;
        for (String candidate : new List<String>{ 'email', 'subject', 'status' }) {
            if (fieldMap.containsKey(candidate)) {
                Schema.DescribeFieldResult sfd = fieldMap.get(candidate).getDescribe();
                if (sfd.isAccessible() && sfd.getName() != nameField) {
                    subtitleField = sfd.getName();
                    break;
                }
            }
        }

        List<String> selectFields = new List<String>{ 'Id' };
        if (nameField != null) selectFields.add(nameField);
        if (subtitleField != null) selectFields.add(subtitleField);

        String soql = 'SELECT ' + String.join(selectFields, ', ') + ' FROM ' + canonicalObj;
        String likePattern = null;
        if (String.isNotBlank(searchTerm) && nameField != null && nameFilterable) {
            likePattern = '%' + String.escapeSingleQuotes(searchTerm.trim()) + '%';
            soql += ' WHERE ' + nameField + ' LIKE :likePattern';
        }
        if (fieldMap.containsKey('lastmodifieddate')) {
            Schema.DescribeFieldResult lmd = fieldMap.get('lastmodifieddate').getDescribe();
            if (lmd.isAccessible() && lmd.isSortable()) {
                soql += ' ORDER BY LastModifiedDate DESC';
            }
        }
        soql += ' LIMIT 10';

        for (SObject row : Database.query(soql)) {
            Object rawLabel = nameField != null ? row.get(nameField) : row.get('Id');
            Object rawSub = subtitleField != null ? row.get(subtitleField) : null;
            results.add(new Map<String, Object>{
                'id' => String.valueOf(row.get('Id')),
                'label' => rawLabel != null ? String.valueOf(rawLabel) : String.valueOf(row.get('Id')),
                'subtitle' => rawSub != null ? String.valueOf(rawSub) : ''
            });
        }
        return results;
    }
}
