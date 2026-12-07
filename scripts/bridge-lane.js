import { startBridge, holdOpen } from '../mochi_modules/bridge/server.js';
import { mount } from '../mochi/app/routes.js';

const port = 18723;
const secret = '';

const started = await startBridge({ port, secret, mount, debug: true });
console.log('mochi lane listening on', started.address);

await holdOpen();
