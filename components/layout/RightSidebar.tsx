'use client';

import React from 'react';
import { Drawer, Box } from '@/lib/openbricks/primitives';
import { useLayout } from '@/context/LayoutContext';
import TaskDetails from '@/components/tasks/TaskDetails';
import EventDetails from '@/components/events/EventDetails';
import WorkspaceSwitcherPanel from '@/components/workspace/WorkspaceSwitcherPanel';
import { NotificationContent } from '@/components/layout/NotificationDrawer';

export default function RightSidebar() {
  const { secondarySidebar, closeSecondarySidebar } = useLayout();

  const getContent = () => {
    switch (secondarySidebar.type) {
      case 'task':
        return <TaskDetails taskId={secondarySidebar.itemId || ''} />;
      case 'event':
        return <EventDetails eventId={secondarySidebar.itemId || ''} initialData={secondarySidebar.data} />;
      case 'workspace':
        return <WorkspaceSwitcherPanel onClose={closeSecondarySidebar} />;
      case 'notification':
      case 'notifications':
        return (
          <Box sx={{ height: '100%', boxSizing: 'border-box', bgcolor: '#000000', overflow: 'hidden' }}>
            <NotificationContent onClose={closeSecondarySidebar} isDesktop={true} />
          </Box>
        );
      default:
        return null;
    }
  };

  return (
    <Drawer
      anchor="right"
      open={secondarySidebar.isOpen}
      onClose={closeSecondarySidebar}
      variant="temporary"
      ModalProps={{
        keepMounted: false,
        disableScrollLock: false}}
      PaperProps={{
        sx: {
          width: { xs: '100%', sm: 400, md: 500 },
          bgcolor: '#161412',
          borderLeft: '1px solid #34322F',
          backgroundImage: 'none',
          boxShadow: '-20px 0 50px rgba(0,0,0,0.5)'}}}
    >
      <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
        {getContent()}
      </Box>
    </Drawer>
  );
}
