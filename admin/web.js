import {adminStore} from './access.js';
import {openDashboard} from './dashboard.js';

const style=document.createElement('link');
style.rel='stylesheet';
style.href=new URL('./admin.css',import.meta.url).href;
document.head.append(style);
window.CircleAdmin={adminStore,open:openDashboard};
await import('../app.js?v=134');
