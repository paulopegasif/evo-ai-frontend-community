import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import ConfirmDialog from '@/components/base/ConfirmDialog';
import { toast } from 'sonner';
import { Header, Sidebar } from './components';
import {
  getCustomerMenuItems,
  MenuItem as MenuItemType,
  filterMenuItemsByPermissions,
} from './config/menuItems';

import { useLanguage } from '../../hooks/useLanguage';
import { useAuth } from '../../contexts/AuthContext';
import { usePermissions } from '@/contexts/PermissionsContext';
import { useMenuState } from '@/hooks/useMenuState';
import { useDashboardApps } from '@/hooks/useDashboardApps';
import { injectDashboardAppsIntoMenu } from '@/utils/injectDashboardApps';
import { WelcomeTourModal } from '@/components/WelcomeTourModal';
import { useGlobalConfig } from '@/contexts/GlobalConfigContext';
import { injectTasksMenu } from '@/components/tasks/menu';
import { useTasksStore } from '@/components/tasks/store';
import { TasksGlobalLayer } from '@/components/tasks/TaskOverlays';

interface MainLayoutProps {
  children: React.ReactNode;
}

export default function MainLayout({ children }: MainLayoutProps) {
  const { t } = useLanguage('layout');
  const { user, logout } = useAuth();
  const { can, canAny, canAll } = usePermissions();
  const navigate = useNavigate();
  const location = useLocation();
  const pathname = location.pathname;

  // Estados do layout
  const [isCollapsed, setIsCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [logoutDialogOpen, setLogoutDialogOpen] = useState(false);

  // Load dashboard apps for sidebar integration
  const { apps: dashboardApps } = useDashboardApps({
    autoLoad: true,
    loadDelay: 1000, // Defer slightly to not block initial render
  });

  // Load saved sidebar state
  useEffect(() => {
    const savedState = localStorage.getItem('sidebar-collapsed');
    if (savedState) {
      setIsCollapsed(JSON.parse(savedState));
    }
  }, []);

  // Save sidebar state
  useEffect(() => {
    localStorage.setItem('sidebar-collapsed', JSON.stringify(isCollapsed));
  }, [isCollapsed]);

  // Menu items baseado no tipo de usuário e rota atual
  const getMenuItems = useCallback((): MenuItemType[] => {
    return getCustomerMenuItems(t);
  }, [t]);

  const { tasksEnabled } = useGlobalConfig();
  const taskSpaces = useTasksStore(s => s.spaces);

  const menuItems = useMemo(() => {
    const rawMenuItems = injectTasksMenu(getMenuItems(), tasksEnabled === true, taskSpaces, {
      group: t('tasks:menu.group'),
      my: t('tasks:menu.my'),
    });
    let finalItems = filterMenuItemsByPermissions(rawMenuItems, can, canAny, canAll, user?.role?.key);

    if (dashboardApps.length > 0) {
      finalItems = injectDashboardAppsIntoMenu(finalItems, dashboardApps);
    }

    return finalItems;
  }, [getMenuItems, can, canAny, canAll, dashboardApps, user?.role?.key, tasksEnabled, taskSpaces, t]);

  // Use the custom menu state hook
  const menuState = useMenuState(menuItems, setIsMobileMenuOpen);

  const handleLogout = async () => {
    setLogoutDialogOpen(false);

    toast.loading(t('logout.loggingOut'), { id: 'logout' });

    await new Promise(resolve => setTimeout(resolve, 800));

    try {
      await logout(); // Now await the async logout function
      toast.success(t('logout.success'), { id: 'logout' });
      await new Promise(resolve => setTimeout(resolve, 500));
      navigate('/login');
    } catch {
      toast.error(t('logout.error'), { id: 'logout' });
    }
  };

  const toggleSidebar = () => {
    setIsCollapsed(!isCollapsed);
  };

  // Se não há usuário, não renderizar o layout
  if (!user) {
    return <div className="flex h-screen items-center justify-center">{t('common.loading')}</div>;
  }

  return (
    <div className="flex flex-col h-dvh bg-sidebar transition-colors duration-150 ease-in-out">

      {/* Header */}
      <Header
        user={user}
        isCollapsed={isCollapsed}
        isMobileMenuOpen={isMobileMenuOpen}
        menuItems={menuItems}
        activeMenu={menuState.activeMenu}
        pathname={pathname}
        toggleSidebar={toggleSidebar}
        setIsMobileMenuOpen={setIsMobileMenuOpen}
        setLogoutDialogOpen={setLogoutDialogOpen}
        isMenuItemActive={menuState.isMenuItemActive}
        isMenuWithSubItemsActive={menuState.isMenuWithSubItemsActive}
        handleMenuClick={menuState.handleMenuClick}
      />

      {/* Main Layout Container — `relative` is the positioning anchor for the collapsed sidebar flyout */}
      <div className="flex flex-1 min-h-0 relative transition-colors duration-150 ease-in-out">
        {/* Sidebar */}
        <Sidebar
          isCollapsed={isCollapsed}
          menuItems={menuItems}
          activeSubmenu={menuState.activeSubmenu}
          activeMenu={menuState.activeMenu}
          isMenuWithSubItemsActive={menuState.isMenuWithSubItemsActive}
          handleMenuClick={menuState.handleMenuClick}
          setActiveSubmenu={menuState.setActiveSubmenu}
        />

        {/* Main Content */}
        <main className="relative flex-1 min-h-0 overflow-auto bg-background transition-colors duration-150 ease-in-out md:mb-2 md:me-2 md:rounded-xl md:border md:border-border md:shadow-xs/5 dark:md:bg-[color-mix(in_srgb,var(--background)_98%,white)]">
          <div className="h-full">{children}</div>
        </main>

      </div>

      {/* Tour */}
      <WelcomeTourModal />
      {tasksEnabled === true && <TasksGlobalLayer />}

      {/* Logout Dialog */}
      <ConfirmDialog
        open={logoutDialogOpen}
        onOpenChange={setLogoutDialogOpen}
        title={t('logout.title')}
        description={t('logout.description')}
        cancelLabel={t('logout.cancel')}
        confirmLabel={t('logout.confirm')}
        onConfirm={handleLogout}
        variant="default"
      />
    </div>
  );
}
