import {
  IonAlert, IonBackButton, IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonCheckbox, IonContent,
  IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonNote, IonRefresher, IonRefresherContent, IonSegment,
  IonSegmentButton, IonSelect, IonSelectOption, IonSpinner, IonTabBar, IonTabButton, IonTabs, IonTextarea,
  IonTitle, IonToolbar, IonRouterOutlet, IonApp,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import { add, checkmarkCircle, copyOutline, listOutline, logOutOutline, peopleOutline, personCircleOutline, shareOutline, trophyOutline, lockClosedOutline, removeCircleOutline, addCircleOutline, shieldCheckmarkOutline } from 'ionicons/icons';

export function registerIcons() {
  addIcons({ add, checkmarkCircle, copyOutline, listOutline, logOutOutline, peopleOutline, personCircleOutline, shareOutline, trophyOutline, lockClosedOutline, removeCircleOutline, addCircleOutline, shieldCheckmarkOutline });
}

export const IONIC = [
  IonAlert, IonBackButton, IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonCheckbox, IonContent,
  IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonNote, IonRefresher, IonRefresherContent, IonSegment,
  IonSegmentButton, IonSelect, IonSelectOption, IonSpinner, IonTabBar, IonTabButton, IonTabs, IonTextarea,
  IonTitle, IonToolbar, IonRouterOutlet, IonApp,
] as const;
