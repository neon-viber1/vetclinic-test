import { buildApp } from './app.js';
import { seedStore } from './seed.js';

const port = Number(process.env.PORT ?? 3001);
seedStore();
buildApp()
  .listen({ port, host: '0.0.0.0' })
  .catch((err) => {
    console.error(err);
    process.exit(1);
  });
