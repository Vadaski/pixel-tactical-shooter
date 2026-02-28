import { AppController } from './app/AppController';

const appRoot = document.querySelector<HTMLElement>('#app');
if (!appRoot) {
  throw new Error('Unable to initialize application: missing #app root');
}

const app = new AppController(appRoot);
app.mount();

window.addEventListener('error', (event) => {
  app.handleFatal({
    scope: 'window-error',
    error: event.error ?? event.message
  });
});

window.addEventListener('unhandledrejection', (event) => {
  app.handleFatal({
    scope: 'unhandled-rejection',
    error: event.reason
  });
});
