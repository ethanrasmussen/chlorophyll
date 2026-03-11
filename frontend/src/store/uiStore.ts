import { create } from 'zustand'

type View = 'chat' | 'tree'

interface UIStore {
  sidebarOpen: boolean
  activeView: View
  settingsPanelOpen: boolean
  deleteModalConvId: string | null
  searchQuery: string
  isSearching: boolean

  setSidebarOpen: (open: boolean) => void
  toggleSidebar: () => void
  setActiveView: (view: View) => void
  toggleView: () => void
  setSettingsPanelOpen: (open: boolean) => void
  setDeleteModalConvId: (id: string | null) => void
  setSearchQuery: (q: string) => void
  setIsSearching: (v: boolean) => void
}

export const useUIStore = create<UIStore>((set, get) => ({
  sidebarOpen: true,
  activeView: 'chat',
  settingsPanelOpen: false,
  deleteModalConvId: null,
  searchQuery: '',
  isSearching: false,

  setSidebarOpen: (open) => set({ sidebarOpen: open }),
  toggleSidebar: () => set(s => ({ sidebarOpen: !s.sidebarOpen })),
  setActiveView: (view) => set({ activeView: view }),
  toggleView: () => set(s => ({ activeView: s.activeView === 'chat' ? 'tree' : 'chat' })),
  setSettingsPanelOpen: (open) => set({ settingsPanelOpen: open }),
  setDeleteModalConvId: (id) => set({ deleteModalConvId: id }),
  setSearchQuery: (q) => set({ searchQuery: q }),
  setIsSearching: (v) => set({ isSearching: v }),
}))
