import LightningModal from 'lightning/modal';

export default class FairMailerCompose extends LightningModal {
    entity = 'Contact';
    recordId;
    options = [{label:'A contact',value:'Contact'},{label:'A lead',value:'Lead'}];
    get pickerLabel() {
        return this.entity === 'Lead' ? 'Lead' : 'Contact';
    }
    changeEntity(event) {
        this.recordId = null;
        this.entity = event.detail.value;
    }
    select(event) {
        this.recordId = event.detail.recordId;
    }
    done() {
        this.close();
    }
}
