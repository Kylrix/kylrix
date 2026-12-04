'use client';

import React, { useState } from 'react';
import {
    Box,
    Typography,
    Stack,
    Button,
    IconButton,
    Drawer,
    Paper,
    useTheme,
    useMediaQuery} from '@/lib/openbricks/primitives';
import { X, Shield, Fingerprint, Bell, ShieldCheck } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/context/auth/AuthContext';
import { useSetup } from '@/context/SetupContext';
import { useUnifiedDrawer } from '@/context/UnifiedDrawerContext';
import { TOPBAR_DRAWER_BACKDROP_SLOT } from '@/lib/ui/topbar-drawer-slot';
import { PasskeySetup } from '@/components/overlays/PasskeySetup';
import { useSudo } from '@/context/SudoContext';

const SURFACE = '#161412';
const EDGE = '#34322F';
const PRIMARY = '#6366F1';
const PRIMARY_HOVER = '#575CF0';

export function AccountHealthDrawers() {
    const router = useRouter();
    const { user } = useAuth();
    const { activeContent } = useUnifiedDrawer();
    const { currentStep, dismissStep, triggerCheck } = useSetup();
    const { requestSudo: _requestSudo } = useSudo();
    const theme = useTheme();
    const isMobile = useMediaQuery(theme.breakpoints.down('md'), { noSsr: true });

    const [showPasskeySetup, setShowPasskeySetup] = useState(false);

    const openVaultSetup = () => {
        // Direct users to Security settings where the full vault setup flow lives
        router.push('/settings?tab=security');
    };

    const handleSetupPasskeySuccess = async () => {
        setShowPasskeySetup(false);
        await triggerCheck();
    };

    const drawerPaperSx = {
        borderTopLeftRadius: '26px',
        borderTopRightRadius: '26px',
        bgcolor: SURFACE,
        borderTop: `1px solid ${EDGE}`,
        backgroundImage: 'none',
        maxHeight: 'min(520px, 92dvh)',
        boxShadow: '0 -12px 42px rgba(0, 0, 0, 0.52)',
        pb: 'calc(1rem + env(safe-area-inset-bottom))'};

    if (activeContent === 'login') {
        return null;
    }

    return (
        <>
            {/* MasterPass Setup Drawer */}
            {currentStep === 'masterpass' && (
                <Drawer
                    anchor={isMobile ? 'bottom' : 'right'}
                    open={true}
                    onClose={() => dismissStep('masterpass', 3)}
                    slotProps={TOPBAR_DRAWER_BACKDROP_SLOT}
                    ModalProps={{ keepMounted: false, disableScrollLock: false }}
                    PaperProps={{
                        sx: {
                            width: isMobile ? '100%' : 'min(100vw, 520px)',
                            maxWidth: '100%',
                            height: isMobile ? 'auto' : '100%',
                            maxHeight: isMobile ? '92dvh' : '100dvh',
                            bgcolor: SURFACE,
                            backgroundImage: 'none',
                            color: '#fff',
                            borderRadius: isMobile ? '26px 26px 0 0' : 0,
                            borderTop: isMobile ? `1px solid ${EDGE}` : 'none',
                            borderLeft: isMobile ? 'none' : `1px solid ${EDGE}`,
                            boxShadow: isMobile ? '0 -12px 42px rgba(0, 0, 0, 0.52)' : '-12px 0 42px rgba(0, 0, 0, 0.52)',
                            pb: isMobile ? 'calc(1rem + env(safe-area-inset-bottom))' : 0,
                        },
                    }}
                >
                    <Box
                        sx={{
                            width: '100%',
                            maxWidth: 560,
                            mx: 'auto',
                            p: { xs: 2.5, sm: 3 },
                            pt: { xs: 3, sm: 3.5 },
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 2.5,
                            minHeight: isMobile ? 0 : '100%',
                            fontFamily: 'var(--font-satoshi)',
                        }}
                    >
                        <Stack direction="row" justifyContent="space-between" alignItems="flex-start" gap={1.5}>
                            <Stack direction="row" spacing={1.5} alignItems="center" sx={{ minWidth: 0 }}>
                                <Box
                                    sx={{
                                        width: 46,
                                        height: 46,
                                        borderRadius: '14px',
                                        bgcolor: '#000000',
                                        border: `1px solid ${PRIMARY}`,
                                        display: 'grid',
                                        placeItems: 'center',
                                        flexShrink: 0,
                                    }}
                                >
                                    <Shield color={PRIMARY} size={23} strokeWidth={2.4} />
                                </Box>
                                <Box sx={{ minWidth: 0 }}>
                                    <Typography sx={{ fontFamily: 'var(--font-clash)', fontWeight: 900, color: '#fff', fontSize: '1.2rem', letterSpacing: '-0.01em' }}>
                                        Set up MasterPass
                                    </Typography>
                                    <Typography sx={{ color: '#fff', fontSize: '0.85rem', fontWeight: 600, mt: 0.25 }}>
                                        One password for everything private.
                                    </Typography>
                                </Box>
                            </Stack>
                            <IconButton onClick={() => dismissStep('masterpass', 3)} aria-label="Close" sx={{ color: '#fff', flexShrink: 0 }}>
                                <X size={20} />
                            </IconButton>
                        </Stack>

                        <Paper
                            elevation={0}
                            sx={{
                                p: 2.25,
                                borderRadius: '18px',
                                bgcolor: '#000000',
                                border: '1px solid rgba(255, 255, 255, 0.18)',
                                backgroundImage: 'none',
                            }}
                        >
                            <Typography sx={{ color: '#fff', fontWeight: 800, fontSize: '0.95rem', mb: 0.75 }}>
                                Locks your private items
                            </Typography>
                            <Typography sx={{ color: '#fff', fontSize: '0.9rem', fontWeight: 500, lineHeight: 1.55 }}>
                                MasterPass protects your saved passwords, secure notes, and private messages.
                                Set it up in the vault in under a minute.
                            </Typography>
                        </Paper>

                        {!isMobile && <Box sx={{ flex: 1 }} />}

                        <Stack spacing={1} sx={{ mt: isMobile ? 0.5 : 0 }}>
                            <Button
                                fullWidth
                                variant="contained"
                                onClick={openVaultSetup}
                                sx={{
                                    borderRadius: '14px',
                                    py: 1.4,
                                    fontWeight: 900,
                                    fontSize: '0.95rem',
                                    textTransform: 'none',
                                    bgcolor: PRIMARY,
                                    color: '#fff',
                                    boxShadow: 'none',
                                    '&:hover': { bgcolor: PRIMARY_HOVER, boxShadow: 'none' },
                                }}
                            >
                                Open vault setup
                            </Button>
                            <Button
                                fullWidth
                                variant="text"
                                onClick={() => dismissStep('masterpass', 3)}
                                sx={{
                                    borderRadius: '14px',
                                    py: 1.2,
                                    fontWeight: 700,
                                    textTransform: 'none',
                                    color: '#fff',
                                    '&:hover': { bgcolor: 'rgba(255, 255, 255, 0.06)', color: '#fff' },
                                }}
                            >
                                Remind me in 3 days
                            </Button>
                        </Stack>
                    </Box>
                </Drawer>
            )}

            {/* Passkey Setup Reminder Drawer */}
            {currentStep === 'passkey' && (
                <Drawer
                    anchor="bottom"
                    open={true}
                    onClose={() => dismissStep('passkey', 7)}
                    slotProps={TOPBAR_DRAWER_BACKDROP_SLOT}
                    ModalProps={{ keepMounted: false, disableScrollLock: false }}
                    PaperProps={{ sx: { ...drawerPaperSx, maxHeight: 'min(400px, 90dvh)' } }}
                >
                    <Box sx={{ p: 4, maxWidth: '600px', mx: 'auto', width: '100%' }}>
                        <Stack spacing={3}>
                            <Stack direction="row" justifyContent="space-between" alignItems="center">
                                <Box sx={{ p: 1.5, bgcolor: '#1C1A18', border: '1px solid #34322F', borderRadius: '14px', display: 'grid', placeItems: 'center' }}>
                                    <Fingerprint color="#6366F1" size={24} />
                                </Box>
                                <IconButton onClick={() => dismissStep('passkey', 7)} sx={{ color: '#9B9691' }}>
                                    <X size={20} />
                                </IconButton>
                            </Stack>

                            <Box>
                                <Typography variant="h5" sx={{ color: '#fff', fontWeight: 900, fontFamily: 'var(--font-clash)', letterSpacing: '-0.02em', mb: 1 }}>
                                    Upgrade to Biometric Access
                                </Typography>
                                <Typography sx={{ color: '#9B9691', fontSize: '0.95rem', fontFamily: 'var(--font-satoshi)', lineHeight: 1.6 }}>
                                    Enable Face ID, Touch ID, or Windows Hello for a faster, more secure way to authenticate.
                                </Typography>
                            </Box>

                            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ pt: 1 }}>
                                <Button
                                    fullWidth
                                    variant="contained"
                                    onClick={() => setShowPasskeySetup(true)}
                                    sx={{
                                        bgcolor: '#6366F1',
                                        color: '#fff',
                                        fontWeight: 900,
                                        borderRadius: '16px',
                                        py: 1.75,
                                        textTransform: 'none',
                                        '&:hover': { bgcolor: '#575CF0' }
                                    }}
                                    startIcon={<ShieldCheck size={18} />}
                                >
                                    Setup Passkey
                                </Button>
                                <Button
                                    fullWidth
                                    variant="text"
                                    onClick={() => dismissStep('passkey', 7)}
                                    sx={{
                                        color: '#9B9691',
                                        fontWeight: 700,
                                        borderRadius: '16px',
                                        py: 1.75,
                                        textTransform: 'none',
                                        '&:hover': { bgcolor: '#1C1A18', color: '#fff' }
                                    }}
                                    startIcon={<Bell size={18} />}
                                >
                                    Remind me in a week
                                </Button>
                            </Stack>
                        </Stack>
                    </Box>
                </Drawer>
            )}

            {showPasskeySetup && user && (
                <PasskeySetup
                    open={showPasskeySetup}
                    userId={user.$id}
                    onClose={() => setShowPasskeySetup(false)}
                    onSuccess={handleSetupPasskeySuccess}
                />
            )}
        </>
    );
}
