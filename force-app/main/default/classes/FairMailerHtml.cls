/** Turns rich text from the record composer into a small, safe set of email tags. */
public with sharing class FairMailerHtml {
    public static final Integer MAX_LENGTH = 60000;
    private static final Set<String> TAGS = new Set<String>{
        'p','div','br','b','strong','i','em','u','s','ul','ol','li','a','h1','h2','h3','blockquote'
    };
    private static final Pattern HIDDEN = Pattern.compile('(?is)<(script|style|title|iframe|object)\\b[^>]*>.*?</\\1\\s*>');
    private static final Pattern TAG = Pattern.compile('<(/?)([a-zA-Z][a-zA-Z0-9]*)([^<>]*)>');
    private static final Pattern HREF = Pattern.compile('(?i)\\shref\\s*=\\s*(["\'])(.*?)\\1');
    private static final Pattern SAFE_URL = Pattern.compile('(?i)(https?://|mailto:)[^\\s"\'<>]+');

    /** Known tags stay without their attributes, except a safe link. Everything else becomes text. */
    public static String clean(String input) {
        if (String.isBlank(input)) return '';
        String html = HIDDEN.matcher(input).replaceAll('').replaceAll('(?s)<!--.*?-->', '');
        List<String> parts = new List<String>();
        Matcher m = TAG.matcher(html);
        Integer pos = 0;
        while (m.find()) {
            parts.add(text(html.substring(pos, m.start())));
            pos = m.end();
            String name = m.group(2).toLowerCase();
            if (!TAGS.contains(name)) continue;
            if (m.group(1) == '/') parts.add(name == 'br' ? '' : '</' + name + '>');
            else if (name == 'a') parts.add('<a' + link(m.group(3)) + '>');
            else if (name == 'p') parts.add('<p style="margin:0">');
            else parts.add('<' + name + '>');
        }
        parts.add(text(html.substring(pos)));
        return String.join(parts, '').trim();
    }
    private static String text(String value) {
        return value.replace('<', '&lt;').replace('>', '&gt;');
    }
    private static String link(String attributes) {
        Matcher m = HREF.matcher(attributes);
        if (!m.find()) return '';
        String url = m.group(2).unescapeHtml4().trim();
        return SAFE_URL.matcher(url).matches() ? ' href="' + url.escapeHtml4() + '"' : '';
    }

    /** The plain text version that travels with every formatted email. */
    public static String plain(String html) {
        if (String.isBlank(html)) return '';
        return html
            .replaceAll('(?i)<a href="([^"]*)">\\s*\\1\\s*</a>', '$1')
            .replaceAll('(?i)<a href="([^"]*)">(.*?)</a>', '$2 ($1)')
            .replaceAll('(?i)<li>', '- ')
            .replaceAll('(?i)<p[^>]*>\\s*<br/?>\\s*</p>', '\n')
            .replaceAll('(?i)<br/?>|</(p|div|li|h1|h2|h3|blockquote)>', '\n')
            .replaceAll('<[^>]*>', '')
            .unescapeHtml4()
            .replace('\u00A0', ' ')
            .replaceAll('\n{3,}', '\n\n')
            .trim();
    }
    public static String wrap(String clean) {
        return '<div style="font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.55;color:#1f2937">' + clean + '</div>';
    }

    /** Applies the rules above to one composed message. */
    public static void apply(FairMailerSendEmail.Request req) {
        if (String.isBlank(req.htmlBody)) return;
        String body = req.htmlBody.length() > MAX_LENGTH ? '' : clean(req.htmlBody);
        req.textBody = plain(body);
        req.htmlBody = String.isBlank(req.textBody) ? null : wrap(body);
    }

    /** The signature people already keep in their Salesforce email settings. */
    public static String signature() {
        try {
            Id me = UserInfo.getUserId();
            String saved = (String) Database.query('SELECT Signature FROM User WHERE Id = :me')[0].get('Signature');
            if (String.isBlank(saved)) return '';
            return clean(saved.contains('<') ? saved : saved.escapeHtml4().replaceAll('\r?\n', '<br>'));
        } catch (Exception ignored) {
            return '';
        }
    }
}
