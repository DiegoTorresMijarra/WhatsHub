import { registerLocaleData } from '@angular/common';
import es from '@angular/common/locales/es';
import { bootstrapApplication } from '@angular/platform-browser';
import { App } from './app/app';
import { appConfig } from './app/app.config';
import { registerIcons } from './app/core/ionic';

registerLocaleData(es);
registerIcons();
bootstrapApplication(App, appConfig).catch((err) => console.error(err));
