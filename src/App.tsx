import { ActionComposeDrawer } from './components/ActionComposeDrawer';
import { ActionsPanel } from './components/ActionsPanel';
import { ActionDetail } from './components/ActionDetail';
import { AdminPanel } from './components/admin/AdminPanel';
import { ActionFormDialog } from './components/admin/ActionFormDialog';
import { ComposeDrawer } from './components/ComposeDrawer';
import { ConsentBanner } from './components/ConsentBanner';
import { DiscoveryPanel } from './components/DiscoveryPanel';
import { FirstVisitGuide } from './components/FirstVisitGuide';
import { Header } from './components/Header';
import { MapCanvas } from './components/MapCanvas';
import { MobileTabBar } from './components/MobileTabBar';
import { ModerationPanel } from './components/moderation/ModerationPanel';
import { MyReportsPanel } from './components/my/MyReportsPanel';
import { ReportDetail } from './components/ReportDetail';
import { Toasts } from './components/Toasts';
import { AuthDialog } from './components/modals/AuthDialog';
import { FlagDialog } from './components/modals/FlagDialog';
import { InfoDialog } from './components/modals/InfoDialog';
import { Lightbox } from './components/modals/Lightbox';
import { ProfileDialog } from './components/modals/ProfileDialog';
import { ResolveDialog } from './components/modals/ResolveDialog';
import { AppProvider } from './state/AppProvider';
import { useApp } from './state/app-context';

function ModalHost() {
  const { modal, closeModal } = useApp();
  if (!modal) return null;

  switch (modal.kind) {
    case 'auth':
      return <AuthDialog intent={modal.intent} />;
    case 'flag':
      return <FlagDialog reportId={modal.reportId} />;
    case 'info':
      return <InfoDialog />;
    case 'admin':
      return <AdminPanel />;
    case 'action-form':
      return <ActionFormDialog />;
    case 'moderation':
      return <ModerationPanel />;
    case 'profile':
      return <ProfileDialog mode={modal.mode} />;
    case 'my-reports':
      return <MyReportsPanel />;
    case 'resolve':
      return <ResolveDialog reportId={modal.reportId} />;
    case 'lightbox':
      return (
        <Lightbox
          images={modal.images}
          initialIndex={modal.index}
          onClose={closeModal}
        />
      );
    default:
      return null;
  }
}

function AppShell() {
  const {
    layer,
    mobileTab,
    selectedReport,
    selectedAction,
    composeOpen,
    composeKind,
    composeEditing,
    composeEditingAction,
  } = useApp();
  const drawerOpen = composeOpen || Boolean(selectedReport) || Boolean(selectedAction);

  return (
    <div className={`app${drawerOpen ? ' has-drawer' : ''}`}>
      <Header />

      <main className="workspace">
        <div className={`discovery${mobileTab === 'map' ? ' is-hidden-mobile' : ''}`}>
          {layer === 'actions' ? <ActionsPanel /> : <DiscoveryPanel />}
        </div>

        <div className="map-slot">
          <MapCanvas />
        </div>

        {composeOpen && composeKind === 'action' ? (
          <ActionComposeDrawer key={composeEditingAction?.id ?? 'new-action'} />
        ) : composeOpen ? (
          // Keyed so switching between a new report and an edit starts fresh.
          <ComposeDrawer key={composeEditing?.id ?? 'new'} />
        ) : selectedReport ? (
          <ReportDetail />
        ) : selectedAction ? (
          <ActionDetail />
        ) : null}
      </main>

      <MobileTabBar />
      <FirstVisitGuide />
      <ConsentBanner />
      <Toasts />
      <ModalHost />
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <AppShell />
    </AppProvider>
  );
}
