import { bootstrapApplication } from '@angular/platform-browser';
import { AppComponent } from './app/app.component';

bootstrapApplication(AppComponent).catch(error => {
  console.error('Unable to start Chinese Chess', error);
  const root = document.querySelector('app-root');
  if (root) root.textContent = 'Unable to start Chinese Chess. Please reopen the app.';
});
