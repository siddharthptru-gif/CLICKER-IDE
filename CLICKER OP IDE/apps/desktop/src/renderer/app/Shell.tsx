import { lazy, Suspense, useEffect, useState } from 'react';
import { useStore } from '../state/store';
import { TitleBar } from '../features/titlebar/TitleBar';
import { ActivityBar } from '../features/activitybar/ActivityBar';
import { SidePanel } from '../features/sidepanel/SidePanel';
import { EditorGroup } from '../features/editor/EditorGroup';
import { AiSurface } from '../features/aisurface/AiSurface';
import { BottomDock } from '../features/bottomdock/BottomDock';
import { StatusBar } from '../features/statusbar/StatusBar';
import { CommandPalette } from '../features/palette/CommandPalette';
import { QuickOpen } from '../features/quickopen/QuickOpen';
import { UpdateBanner } from '../features/update/UpdateBanner';
import { Resizer } from '../components/Resizer';
import { ErrorBoundary } from '../components/ErrorBoundary';
import './Shell.css';

// Heavy, route-only screens are code-split to keep the cold-start bundle lean (PRD §12).
const SettingsScreen = lazy(() => import('../features/settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen })));
const ProfileScreen = lazy(() => import('../features/profile/ProfileScreen').then((m) => ({ default: m.ProfileScreen })));
const ModelManagement = lazy(() => import('../features/models/ModelManagement').then((m) => ({ default: m.ModelManagement })));
const AIProvidersHub = lazy(() => import('../features/providers/AIProvidersHub').then((m) => ({ default: m.AIProvidersHub })));
const Composer = lazy(() => import('../features/composer/Composer').then((m) => ({ default: m.Composer })));
const AgentOps = lazy(() => import('../features/agentops/AgentOps').then((m) => ({ default: m.AgentOps })));
const MemoryCenter = lazy(() => import('../features/memory/MemoryCenter').then((m) => ({ default: m.MemoryCenter })));
const Marketplace = lazy(() => import('../features/extensions/Marketplace').then((m) => ({ default: m.Marketplace })));
const RecoveryScreen = lazy(() => import('../features/recovery/RecoveryScreen').then((m) => ({ default: m.RecoveryScreen })));
const UsageDashboard = lazy(() => import('../features/usage/UsageDashboard').then((m) => ({ default: m.UsageDashboard })));
const BillingScreen = lazy(() => import('../features/billing/BillingScreen').then((m) => ({ default: m.BillingScreen })));
const AboutScreen = lazy(() => import('../features/about/AboutScreen').then((m) => ({ default: m.AboutScreen })));
const EnterpriseScreen = lazy(() => import('../features/enterprise/EnterpriseScreen').then((m) => ({ default: m.EnterpriseScreen })));
const WorkspaceManagement = lazy(() => import('../features/workspaces/WorkspaceManagement').then((m) => ({ default: m.WorkspaceManagement })));
const DiagnosticsScreen = lazy(() => import('../features/diagnostics/DiagnosticsScreen').then((m) => ({ default: m.DiagnosticsScreen })));
const CodeSpace = lazy(() => import('../features/codespace/CodeSpace').then((m) => ({ default: m.CodeSpace })));

const SIDE_MIN = 200;
const SIDE_MAX = 480;
const SIDE_DEFAULT = 280;
const AI_MIN = 360;
const AI_MAX = 720;
const AI_DEFAULT = 400;
const DOCK_MIN = 120;
const DOCK_MAX = 600;
const DOCK_DEFAULT = 220;

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

// Default keybindings (PRD §7.3); overridable via settings.keymap (Phase 26).
const DEFAULT_KEYMAP: Record<string, string> = {
  'palette.open': 'Ctrl+Shift+P',
  'quickopen.open': 'Ctrl+P',
  'panel.side': 'Ctrl+B',
  'panel.bottom': 'Ctrl+J',
  'panel.ai': 'Ctrl+Alt+I',
  'ai.agent': 'Ctrl+I',
  'ai.chat': 'Ctrl+L',
  'terminal.new': 'Ctrl+`',
  'file.save': 'Ctrl+S',
  'app.settings': 'Ctrl+,',
};

function matchAccel(e: KeyboardEvent, accel: string): boolean {
  const parts = accel.split('+').map((p) => p.trim().toLowerCase());
  const ctrl = parts.includes('ctrl') || parts.includes('cmd') || parts.includes('meta');
  const shift = parts.includes('shift');
  const alt = parts.includes('alt');
  const key = parts[parts.length - 1];
  if (ctrl !== (e.ctrlKey || e.metaKey)) return false;
  if (shift !== e.shiftKey) return false;
  if (alt !== e.altKey) return false;
  // Map common accelerator keys to KeyboardEvent.code/key
  if (key === '`') return e.code === 'Backquote';
  if (key === ',') return e.code === 'Comma';
  if (key.length === 1) return e.code === `Key${key.toUpperCase()}`;
  return e.key.toLowerCase() === key;
}

export function Shell() {
  const route = useStore((s) => s.route);
  const sideVisible = useStore((s) => s.sidePanelVisible);
  const aiVisible = useStore((s) => s.aiSurfaceVisible);
  const dockVisible = useStore((s) => s.bottomDockVisible);
  const paletteOpen = useStore((s) => s.paletteOpen);
  const quickOpenOpen = useStore((s) => s.quickOpenOpen);
  const keymap = useStore((s) => s.settings.keymap);

  const [sideW, setSideW] = useState(SIDE_DEFAULT);
  const [aiW, setAiW] = useState(AI_DEFAULT);
  const [dockH, setDockH] = useState(DOCK_DEFAULT);

  useEffect(() => {
    const accel = (id: string) => keymap[id] ?? DEFAULT_KEYMAP[id];
    const onKey = (e: KeyboardEvent) => {
      const s = useStore.getState();
      if (matchAccel(e, accel('palette.open'))) {
        e.preventDefault();
        s.setPalette(!s.paletteOpen);
      } else if (matchAccel(e, accel('quickopen.open'))) {
        e.preventDefault();
        s.setQuickOpen(!s.quickOpenOpen);
      } else if (matchAccel(e, accel('panel.side'))) {
        e.preventDefault();
        s.toggleSidePanel();
      } else if (matchAccel(e, accel('panel.bottom'))) {
        e.preventDefault();
        s.toggleBottomDock();
      } else if (matchAccel(e, accel('panel.ai'))) {
        e.preventDefault();
        s.toggleAiSurface();
      } else if (matchAccel(e, accel('ai.agent'))) {
        e.preventDefault();
        s.setAiMode('agent');
        if (!s.aiSurfaceVisible) s.toggleAiSurface();
      } else if (matchAccel(e, accel('ai.chat'))) {
        e.preventDefault();
        s.setAiMode('chat');
        if (!s.aiSurfaceVisible) s.toggleAiSurface();
      } else if (matchAccel(e, accel('terminal.new'))) {
        e.preventDefault();
        if (!s.bottomDockVisible) s.toggleBottomDock();
      } else if (matchAccel(e, accel('file.save'))) {
        e.preventDefault();
        void s.saveActive();
      } else if (matchAccel(e, accel('app.settings'))) {
        e.preventDefault();
        s.setRoute('settings');
      } else if (e.key === 'Escape') {
        if (s.paletteOpen) s.setPalette(false);
        if (s.quickOpenOpen) s.setQuickOpen(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keymap]);

  return (
    <div className="shell">
      <TitleBar />
      <UpdateBanner />

      <div className="shell__body">
        <ActivityBar />

        <div className="shell__workbench">
          <div className="shell__upper">
            {sideVisible && (
              <>
                <div className="shell__side" style={{ width: sideW }}>
                  <ErrorBoundary scope="Side panel">
                    <SidePanel />
                  </ErrorBoundary>
                </div>
                <Resizer
                  orientation="vertical"
                  onResize={(d) => setSideW((w) => clamp(w + d, SIDE_MIN, SIDE_MAX))}
                  onReset={() => setSideW(SIDE_DEFAULT)}
                />
              </>
            )}

            <main className="shell__center">
              <ErrorBoundary scope="Editor">
                {route === 'editor' && <EditorGroup />}
                <Suspense fallback={<div className="shell__loading">Loading…</div>}>
                  {route === 'settings' && <SettingsScreen />}
                  {route === 'profile' && <ProfileScreen />}
                  {route === 'models' && <ModelManagement />}
                  {route === 'providers' && <AIProvidersHub />}
                  {route === 'composer' && <Composer />}
                  {route === 'agentops' && <AgentOps />}
                  {route === 'memorycenter' && <MemoryCenter />}
                  {route === 'marketplace' && <Marketplace />}
                  {route === 'recovery' && <RecoveryScreen />}
                  {route === 'usage' && <UsageDashboard />}
                  {route === 'billing' && <BillingScreen />}
                  {route === 'about' && <AboutScreen />}
                  {route === 'enterprise' && <EnterpriseScreen />}
                  {route === 'workspaces' && <WorkspaceManagement />}
                  {route === 'diagnostics' && <DiagnosticsScreen />}
                  {route === 'codespace' && <CodeSpace />}
                </Suspense>
              </ErrorBoundary>
            </main>

            {aiVisible && (
              <>
                <Resizer
                  orientation="vertical"
                  onResize={(d) => setAiW((w) => clamp(w - d, AI_MIN, AI_MAX))}
                  onReset={() => setAiW(AI_DEFAULT)}
                />
                <div className="shell__ai" style={{ width: aiW }}>
                  <ErrorBoundary
                    scope="Chat"
                    onReset={() => {
                      const s = useStore.getState();
                      s.stopAi();
                      s.stopAgent();
                    }}
                  >
                    <AiSurface />
                  </ErrorBoundary>
                </div>
              </>
            )}
          </div>

          {dockVisible && (
            <>
              <Resizer
                orientation="horizontal"
                onResize={(d) => setDockH((h) => clamp(h - d, DOCK_MIN, DOCK_MAX))}
                onReset={() => setDockH(DOCK_DEFAULT)}
              />
              <div className="shell__dock" style={{ height: dockH }}>
                <ErrorBoundary scope="Bottom panel">
                  <BottomDock />
                </ErrorBoundary>
              </div>
            </>
          )}
        </div>
      </div>

      <StatusBar />

      {paletteOpen && <CommandPalette />}
      {quickOpenOpen && <QuickOpen />}
    </div>
  );
}
