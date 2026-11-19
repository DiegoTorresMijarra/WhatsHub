import { Routes } from '@angular/router';
import { adminGuard, authGuard, sessionGuard } from './core/auth';

export const routes: Routes = [
  { path: 'login', loadComponent: () => import('./pages/login').then((m) => m.LoginPage) },
  { path: 'auth/verify', loadComponent: () => import('./pages/verify').then((m) => m.VerifyPage) },
  { path: 'join/:code', loadComponent: () => import('./pages/join').then((m) => m.JoinPage) },
  // Alias usado por la página de respaldo de metadatos (api/_lib/og.ts).
  { path: 'unirse/:code', loadComponent: () => import('./pages/join').then((m) => m.JoinPage) },
  { path: 'bienvenida', canActivate: [sessionGuard], loadComponent: () => import('./pages/welcome').then((m) => m.WelcomePage) },
  {
    path: '',
    canActivate: [authGuard],
    loadComponent: () => import('./pages/shell').then((m) => m.ShellPage),
    children: [
      { path: 'inicio', loadComponent: () => import('./pages/home').then((m) => m.HomePage) },
      { path: 'porra', loadComponent: () => import('./pages/my-prediction').then((m) => m.MyPredictionPage) },
      { path: 'ligas', loadComponent: () => import('./pages/leagues').then((m) => m.LeaguesPage) },
      { path: 'ajustes', loadComponent: () => import('./pages/settings').then((m) => m.SettingsPage) },
      // Pantallas internas dentro de las pestañas: la barra inferior sigue visible para poder volver.
      { path: 'ligas/:id', loadComponent: () => import('./pages/league-detail').then((m) => m.LeagueDetailPage) },
      { path: 'ligas/:id/porra/:userId', loadComponent: () => import('./pages/participant').then((m) => m.ParticipantPage) },
      { path: 'ajustes/admin', canActivate: [adminGuard], loadComponent: () => import('./pages/admin').then((m) => m.AdminPage) },
      { path: 'ajustes/admin/liga/:id', canActivate: [adminGuard], loadComponent: () => import('./pages/admin-league').then((m) => m.AdminLeaguePage) },
      { path: '', pathMatch: 'full', redirectTo: 'inicio' },
    ],
  },
  // Rutas antiguas (enlaces ya compartidos).
  { path: 'liga/:id', redirectTo: 'ligas/:id' },
  { path: 'liga/:id/porra/:userId', redirectTo: 'ligas/:id/porra/:userId' },
  { path: 'admin', redirectTo: 'ajustes/admin' },
  { path: 'admin/liga/:id', redirectTo: 'ajustes/admin/liga/:id' },
  { path: '**', redirectTo: '' },
];
