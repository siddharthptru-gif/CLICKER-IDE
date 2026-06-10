import { useStore } from '../state/store';

export interface Command {
  id: string;
  title: string;
  keybinding?: string;
  category: string;
  run: () => void;
}

/** Build the command registry against the live store. */
export function getCommands(): Command[] {
  const s = useStore.getState();
  return [
    {
      id: 'file.openFolder',
      title: 'Open Folder…',
      category: 'File',
      run: () => void s.openFolder(),
    },
    {
      id: 'file.save',
      title: 'Save',
      keybinding: 'Ctrl+S',
      category: 'File',
      run: () => void s.saveActive(),
    },
    {
      id: 'file.closeTab',
      title: 'Close Active Tab',
      category: 'File',
      run: () => s.activePath && s.closeTab(s.activePath),
    },
    {
      id: 'view.quickOpen',
      title: 'Go to File…',
      keybinding: 'Ctrl+P',
      category: 'View',
      run: () => s.setQuickOpen(true),
    },
    {
      id: 'view.toggleSidePanel',
      title: 'Toggle Side Panel',
      keybinding: 'Ctrl+B',
      category: 'View',
      run: () => s.toggleSidePanel(),
    },
    {
      id: 'view.toggleBottomDock',
      title: 'Toggle Bottom Dock',
      keybinding: 'Ctrl+J',
      category: 'View',
      run: () => s.toggleBottomDock(),
    },
    {
      id: 'view.toggleAiSurface',
      title: 'Toggle AI Surface',
      keybinding: 'Ctrl+Alt+I',
      category: 'View',
      run: () => s.toggleAiSurface(),
    },
    { id: 'view.explorer', title: 'Show Explorer', category: 'View', run: () => s.setActivity('explorer') },
    { id: 'view.search', title: 'Show Search', category: 'View', run: () => s.setActivity('search') },
    { id: 'view.git', title: 'Show Source Control', category: 'View', run: () => s.setActivity('git') },
    {
      id: 'terminal.new',
      title: 'New Terminal',
      keybinding: 'Ctrl+`',
      category: 'Terminal',
      run: () => {
        if (!s.bottomDockVisible) s.toggleBottomDock();
      },
    },
    {
      id: 'index.build',
      title: 'Build / Refresh Search Index',
      category: 'Search',
      run: () => void window.clicker.index.build(true),
    },
    {
      id: 'git.commitAll',
      title: 'Source Control: Open',
      category: 'Git',
      run: () => s.setActivity('git'),
    },
    { id: 'view.agents', title: 'Show Agents', category: 'View', run: () => s.setActivity('agents') },
    { id: 'view.memory', title: 'Show Memory', category: 'View', run: () => s.setActivity('memory') },
    {
      id: 'ai.chat',
      title: 'AI: Focus Chat',
      keybinding: 'Ctrl+L',
      category: 'AI',
      run: () => {
        s.setAiMode('chat');
        if (!s.aiSurfaceVisible) s.toggleAiSurface();
      },
    },
    {
      id: 'ai.agent',
      title: 'AI: Start Agent',
      keybinding: 'Ctrl+I',
      category: 'AI',
      run: () => {
        s.setAiMode('agent');
        if (!s.aiSurfaceVisible) s.toggleAiSurface();
      },
    },
    {
      id: 'ai.composer',
      title: 'AI: Open Composer',
      category: 'AI',
      run: () => s.setRoute('composer'),
    },
    {
      id: 'ai.providers',
      title: 'AI: Open Providers Hub',
      category: 'AI',
      run: () => s.setRoute('providers'),
    },
    {
      id: 'ai.models',
      title: 'AI: Models & Endpoints (legacy)',
      category: 'AI',
      run: () => s.setRoute('models'),
    },
    {
      id: 'agent.ops',
      title: 'Agents: Operations Dashboard',
      category: 'Agents',
      run: () => s.setRoute('agentops'),
    },
    {
      id: 'memory.center',
      title: 'Memory: Open Memory Center',
      category: 'Memory',
      run: () => s.setRoute('memorycenter'),
    },
    {
      id: 'ext.marketplace',
      title: 'Extensions: Open Marketplace',
      category: 'Extensions',
      run: () => s.setRoute('marketplace'),
    },
    {
      id: 'ext.manage',
      title: 'Extensions: Manage Installed',
      category: 'Extensions',
      run: () => s.setActivity('extensions'),
    },
    {
      id: 'view.debug',
      title: 'View: Debug Panel',
      category: 'View',
      run: () => {
        if (!s.bottomDockVisible) s.toggleBottomDock();
      },
    },
    {
      id: 'view.test',
      title: 'View: Test Explorer',
      category: 'View',
      run: () => {
        if (!s.bottomDockVisible) s.toggleBottomDock();
      },
    },
    {
      id: 'ai.usage',
      title: 'AI: Usage Dashboard',
      category: 'AI',
      run: () => s.setRoute('usage'),
    },
    {
      id: 'go.billing',
      title: 'Open Billing',
      category: 'Account',
      run: () => s.setRoute('billing'),
    },
    {
      id: 'help.about',
      title: 'About CLICKER & Send Feedback',
      category: 'Help',
      run: () => s.setRoute('about'),
    },
    {
      id: 'system.diagnostics',
      title: 'Run Diagnostics',
      category: 'System',
      run: () => s.setRoute('diagnostics'),
    },
    {
      id: 'enterprise.open',
      title: 'Enterprise: Control Plane (Policy / Audit / Cloud)',
      category: 'Enterprise',
      run: () => s.setRoute('enterprise'),
    },
    {
      id: 'go.settings',
      title: 'Open Settings',
      category: 'Preferences',
      run: () => s.setRoute('settings'),
    },
    {
      id: 'go.profile',
      title: 'Open Profile',
      category: 'Account',
      run: () => s.setRoute('profile'),
    },
    {
      id: 'account.signOut',
      title: 'Sign Out',
      category: 'Account',
      run: () => void s.signOut(),
    },
  ];
}
