import 'dotenv/config';
import { serverEnv } from './config/env';
import { createConnectlyServer } from './app';

const { httpServer } = createConnectlyServer();

httpServer.listen(serverEnv.port, '0.0.0.0', () => {
  console.log(`Connectly standalone realtime server listening on port ${serverEnv.port}`);
});
