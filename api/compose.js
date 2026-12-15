import { compose } from '../server/compose.js';
import { publicRequest, hostedEnv } from '../server/hosted.js';

export default { fetch: request => compose(publicRequest(request), hostedEnv()) };
