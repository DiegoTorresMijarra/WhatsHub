import { Component, OnInit, inject } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { Auth } from '../core/auth';
import { IONIC } from '../core/ionic';

/** /join/CÓDIGO: enlace de invitación. Guarda el código, pide login si hace falta y canjea. */
@Component({
  selector: 'page-join',
  imports: [...IONIC],
  template: `<ion-content class="ion-padding"><div class="flex h-full items-center justify-center"><ion-spinner /></div></ion-content>`,
})
export class JoinPage implements OnInit {
  private route = inject(ActivatedRoute);
  private router = inject(Router);
  private auth = inject(Auth);

  async ngOnInit() {
    this.auth.setPendingJoin(this.route.snapshot.paramMap.get('code')!.toUpperCase());
    if (await this.auth.load()) await this.auth.afterLogin(); // canjea el código pendiente
    else await this.router.navigate(['/login'], { replaceUrl: true });
  }
}
