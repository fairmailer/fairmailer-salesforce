import LightningModal from 'lightning/modal';
import saveKey from '@salesforce/apex/FairMailerCredential.saveKey';

export default class FairMailerKeyModal extends LightningModal {
    saving = false;
    error = '';

    cancel() {
        this.close(false);
    }

    async save(event) {
        event.preventDefault();
        if (this.saving) return;
        const input = this.template.querySelector('input');
        const apiKey = input.value.trim();
        if (!/^ce_(test|live)_[0-9a-f]{64}$/.test(apiKey)) {
            this.error = 'Paste the full FairMailer key, starting with ce_test_ or ce_live_.';
            input.select();
            return;
        }
        this.saving = true;
        this.error = '';
        input.value = '';
        try {
            if (await saveKey({ apiKey })) {
                this.close(true);
                return;
            }
        } catch {
            // Keep Salesforce error details out of the UI and the iframe.
        } finally {
            this.saving = false;
        }
        this.error = 'Salesforce could not save this key. In Setup, open Named Credentials, then External Credentials, and check your access to the FairMailer principal. If a key already exists, edit it there.';
    }
}
