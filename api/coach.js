import { coach } from '../server/coach.js';
import { publicRequest, hostedEnv } from '../server/hosted.js';

export default { fetch: request => coach(publicRequest(request), hostedEnv()) };
