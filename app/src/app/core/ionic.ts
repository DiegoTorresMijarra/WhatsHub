import {
  IonAlert, IonBackButton, IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonCheckbox, IonContent,
  IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonNote, IonRefresher, IonRefresherContent, IonSegment,
  IonSegmentButton, IonSelect, IonSelectOption, IonSpinner, IonTabBar, IonTabButton, IonTabs, IonTextarea,
  IonTitle, IonToolbar, IonRouterOutlet, IonApp, IonSearchbar, IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  add, addOutline, alertCircleOutline, arrowForward, checkmark, checkmarkCircle, chevronBack, chevronForward, copyOutline, createOutline,
  documentTextOutline, eyeOutline, globeOutline, gridOutline, homeOutline, informationCircleOutline, listOutline, lockClosedOutline, logOutOutline,
  mailOutline, peopleOutline, personCircleOutline, personOutline, refreshOutline, removeOutline, shareOutline, shieldCheckmarkOutline,
  statsChartOutline, timeOutline, trophyOutline,
} from 'ionicons/icons';

export function registerIcons() {
  addIcons({
    add, addOutline, alertCircleOutline, arrowForward, checkmark, checkmarkCircle, chevronBack, chevronForward, copyOutline, createOutline,
    documentTextOutline, eyeOutline, globeOutline, gridOutline, homeOutline, informationCircleOutline, listOutline, lockClosedOutline, logOutOutline,
    mailOutline, peopleOutline, personCircleOutline, personOutline, refreshOutline, removeOutline, shareOutline, shieldCheckmarkOutline,
    statsChartOutline, timeOutline, trophyOutline,
  });
}

export const IONIC = [
  IonAlert, IonBackButton, IonBadge, IonButton, IonButtons, IonCard, IonCardContent, IonCheckbox, IonContent,
  IonFooter, IonHeader, IonIcon, IonInput, IonItem, IonLabel, IonList, IonNote, IonRefresher, IonRefresherContent, IonSegment,
  IonSegmentButton, IonSelect, IonSelectOption, IonSpinner, IonTabBar, IonTabButton, IonTabs, IonTextarea,
  IonTitle, IonToolbar, IonRouterOutlet, IonApp, IonSearchbar, IonToggle,
] as const;
