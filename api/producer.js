import { produce } from '../server/producer.js';
import { publicRequest, hostedEnv } from '../server/hosted.js';

export default { fetch: request => produce(publicRequest(request), hostedEnv()) };
