import { arrange } from '../server/arrange.js';
import { publicRequest, hostedEnv } from '../server/hosted.js';

export default { fetch: request => arrange(publicRequest(request), hostedEnv()) };
