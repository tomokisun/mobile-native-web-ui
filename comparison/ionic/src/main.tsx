import '@ionic/react/css/core.css';
import '@ionic/react/css/normalize.css';
import '@ionic/react/css/structure.css';
import '@ionic/react/css/typography.css';
import {
  IonApp, IonBackButton, IonButtons, IonContent, IonHeader, IonItem, IonLabel, IonList, IonNote, IonPage,
  IonRouterOutlet, IonTitle, IonToolbar, setupIonicReact,
} from '@ionic/react';
import { IonReactRouter } from '@ionic/react-router';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { Route } from 'react-router-dom';
import { Virtuoso } from 'react-virtuoso';
import { color, detailRows, detailText, homeRows, longRows } from '../../content/content.ts';

setupIonicReact({ mode: 'md' });

const Band = ({ color }: { color: string }) => <div style={{ height: 40, background: color }} />;

function Row({ mark, title, subtitle, to }: { mark: string; title: string; subtitle: string; to: string }) {
  return (
    <IonItem button detail={false} routerLink={to}>
      <span slot="start" style={{ width: 40, height: 40, background: mark }} />
      <IonLabel>
        <h2>{title}</h2>
        <p>{subtitle}</p>
      </IonLabel>
    </IonItem>
  );
}

function Page({ title, back, scrollY = true, children }: { title: string; back?: boolean; scrollY?: boolean; children: ReactNode }) {
  return (
    <IonPage>
      <IonHeader>
        <IonToolbar>
          {back && <IonButtons slot="start"><IonBackButton defaultHref="/" /></IonButtons>}
          <IonTitle>{title}</IonTitle>
        </IonToolbar>
      </IonHeader>
      <IonContent scrollY={scrollY}>{children}</IonContent>
    </IonPage>
  );
}

const Home = () => (
  <Page title="ホーム">
    <Band color={color.home} />
    <IonList>
      <Row mark={color.toDetail} title="詳細" subtitle="補足の文" to="/detail" />
      <Row mark={color.toLong} title="長い一覧" subtitle="補足の文" to="/long" />
      {homeRows.map((row) => <Row key={row.id} mark="#ccc" title={row.title} subtitle={row.subtitle} to="/detail" />)}
    </IonList>
  </Page>
);

const Detail = () => (
  <Page title="詳細" back>
    <Band color={color.opened} />
    <p style={{ margin: 16 }}>{detailText}</p>
    <IonList>
      {detailRows.map((row) => <IonItem key={row.id}><IonLabel>{row.title}</IonLabel><IonNote slot="end">{row.value}</IonNote></IonItem>)}
    </IonList>
  </Page>
);

const longParts = { Header: () => <Band color={color.opened} /> };

/** The way Ionic documents for long lists: https://ionicframework.com/docs/react/virtual-scroll */
const Long = () => (
  <Page title="長い一覧" back scrollY={false}>
    <Virtuoso
      className="ion-content-scroll-host"
      style={{ height: '100%' }}
      data={longRows}
      components={longParts}
      itemContent={(_, row) => <Row mark={color.avatar} title={row.title} subtitle={row.subtitle} to="/detail" />}
    />
  </Page>
);

createRoot(document.getElementById('root')!).render(
  <IonApp>
    <IonReactRouter>
      <IonRouterOutlet>
        <Route path="/" element={<Home />} />
        <Route path="/detail" element={<Detail />} />
        <Route path="/long" element={<Long />} />
      </IonRouterOutlet>
    </IonReactRouter>
  </IonApp>,
);
