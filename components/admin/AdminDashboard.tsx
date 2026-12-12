"use client";

import React, { useState, useEffect, useCallback } from 'react';
import { getPublicProductName } from '@/lib/config/product-client';
import Link from 'next/link';
import { 
  Users, 
  Activity, 
  Cpu, 
  TrendingUp, 
  ChevronRight,
  Zap,
  RefreshCw
} from 'lucide-react';
import AdminLayout from '@/components/admin/components/AdminLayout';
import { getAdminStatsAction } from '@/lib/actions/billing/admin';
import { useAuth } from '@/context/auth/AuthContext';
import { LocalEngine } from '@/lib/services/LocalEngine';
import { getAdminStatsCacheKey } from '@/lib/admin/admin-cache';

function formatCount(value: unknown): string {
  const n = Number(value || 0);
  if (!Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1_000).toFixed(1)}k`;
  return n.toLocaleString('en-US');
}

export default function AdminDashboard() {
  const [stats, setStats] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const { user } = useAuth();

  const fetchStats = useCallback(async (force = false) => {
    const cacheKey = getAdminStatsCacheKey(user?.$id);
    if (!cacheKey) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const data = await LocalEngine.query(
        cacheKey,
        async () => await getAdminStatsAction(),
        { ttl: 5 * 60 * 1000, force }
      );
      setStats(data);
    } catch (error: any) {
      console.error('Failed to fetch stats:', error);
      setStats({ error: error.message });
    } finally {
      setLoading(false);
    }
  }, [user?.$id]);

  useEffect(() => {
    fetchStats();
  }, [fetchStats]);

  const statCards = [
    {
      label: 'Total Users',
      value: stats ? formatCount(stats.totalUsers) : '0',
      icon: Users,
      color: 'text-[#818CF8]',
      bgColor: 'bg-[#6366F1]/15 border-2 border-[#6366F1]/30',
      borderColor: 'hover:border-[#6366F1]/60',
      trend: stats ? `+${formatCount(stats.newUsers7d)} · 7d` : '+0 · 7d',
    },
    {
      label: 'Active Sessions',
      value: stats ? formatCount(stats.activeSessions) : '0',
      icon: Activity,
      color: 'text-emerald-400',
      bgColor: 'bg-emerald-500/15 border-2 border-emerald-500/30',
      borderColor: 'hover:border-emerald-500/60',
      trend: 'live',
    },
    {
      label: 'API Requests Today',
      value: stats ? formatCount(stats.apiRequestsToday) : '0',
      icon: Zap,
      color: 'text-amber-400',
      bgColor: 'bg-amber-500/15 border-2 border-amber-500/30',
      borderColor: 'hover:border-amber-500/60',
      trend: stats ? `${formatCount(stats.auditEvents24h)} audit · 24h` : '0 audit · 24h',
    },
    {
      label: 'Paid Accounts',
      value: stats ? formatCount(stats.paidUsers) : '0',
      icon: Cpu,
      color: 'text-pink-400',
      bgColor: 'bg-pink-500/15 border-2 border-pink-500/30',
      borderColor: 'hover:border-pink-500/60',
      trend: stats ? `${formatCount(stats.proUsers)} pro · ${formatCount(stats.teamsUsers)} teams` : '0 pro · 0 teams',
    },
  ];

  const detailCards = stats
    ? [
        { label: 'Workspaces', value: stats.workspaces },
        { label: 'Workspace objects', value: stats.workspaceObjects },
        { label: 'Notes', value: stats.notes },
        { label: 'Goals', value: stats.goals },
        { label: 'Events', value: stats.events },
        { label: 'Forms', value: stats.forms },
        { label: 'Vault items', value: stats.vaultItems },
        { label: 'New users · 30d', value: stats.newUsers30d },
      ]
    : [];

  return (
    <AdminLayout>
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
        <div>
          <h2 className="text-2xl md:text-3xl font-black font-clash text-white tracking-tight leading-tight mb-1">
            System Overview
          </h2>
          <p className="text-sm font-bold text-white/60 font-satoshi">
            Real-time analytics and management across the {getPublicProductName()} Ecosystem.
          </p>
        </div>
        <button 
          type="button"
          onClick={() => fetchStats(true)}
          disabled={loading}
          className="px-4 py-2.5 rounded-xl bg-[#000000] border-2 border-white/20 hover:border-white/40 text-white font-extrabold text-xs transition-all duration-200 cursor-pointer disabled:opacity-50 flex items-center justify-center gap-2 self-start sm:self-auto shadow-lg"
        >
          <RefreshCw size={16} className={loading ? 'animate-spin' : ''} />
          <span>Refresh Analytics</span>
        </button>
      </div>

      {/* Grid container for Stats cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-8">
        {statCards.map((stat) => (
          <div 
            key={stat.label}
            className={`p-6 rounded-[28px] bg-[#000000] border-2 border-white/20 flex flex-col gap-4 relative overflow-hidden transition-all duration-300 transform hover:-translate-y-1 shadow-2xl ${stat.borderColor}`}
          >
            <div className={`p-3 rounded-2xl ${stat.bgColor} ${stat.color} w-fit`}>
              <stat.icon size={22} strokeWidth={2.5} />
            </div>
            <div>
              <span className="text-[10px] font-black font-mono text-white/50 uppercase tracking-wider block mb-1">
                {stat.label}
              </span>
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-black text-white font-satoshi tracking-tight">
                  {loading && !stats ? (
                    <div className="animate-pulse w-16 h-8 bg-white/20 rounded-lg" />
                  ) : (
                    stat.value
                  )}
                </span>
                <span className={`text-[10px] font-black font-mono tracking-wider px-2 py-0.5 rounded-md border ${
                  stat.trend.includes('+')
                    ? 'bg-emerald-500/15 border-emerald-500/30 text-emerald-400'
                    : 'bg-white/10 border-white/20 text-white/60'
                }`}>
                  {stat.trend}
                </span>
              </div>
            </div>
          </div>
        ))}
      </div>

      {detailCards.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mb-8">
          {detailCards.map((item) => (
            <div key={item.label} className="p-4 rounded-2xl bg-[#000000] border-2 border-white/10">
              <span className="text-[9px] font-black font-mono text-white/40 uppercase tracking-wider block mb-1">
                {item.label}
              </span>
              <span className="text-xl font-black text-white font-satoshi tracking-tight">
                {formatCount(item.value)}
              </span>
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Analytics Chart */}
        <div className="lg:col-span-2 p-6 md:p-8 rounded-[28px] bg-[#000000] border-2 border-white/20 flex flex-col gap-6 min-h-[400px] shadow-2xl">
          <div className="flex justify-between items-center">
            <h3 className="text-lg font-black font-clash text-white tracking-tight leading-tight">
              Daily Signups · Last 7 Days
            </h3>
            <button 
              type="button"
              className="flex items-center gap-1 text-xs font-black text-[#818CF8] hover:text-white transition-colors cursor-pointer uppercase tracking-wider"
            >
              <span>Full Analytics</span>
              <ChevronRight size={16} />
            </button>
          </div>
          
          <div className="h-[280px] w-full flex items-end justify-between p-4 border-2 border-white/15 rounded-2xl bg-[#000000] gap-2">
            {stats?.analytics?.length ? stats.analytics.map((day: any, i: number) => {
              const peak = Math.max(1, ...stats.analytics.map((d: any) => Number(d.users) || 0));
              const height = ((Number(day.users) || 0) / peak) * 100;
              return (
                <div key={i} className="flex flex-col items-center gap-2 flex-1 h-full justify-end">
                  <div className="group relative w-full flex items-end justify-center h-[90%]">
                    <div 
                      className={`w-full max-w-[24px] rounded-lg transition-all duration-300 hover:bg-[#6366F1] shadow-[0_0_12px_rgba(99,102,241,0.5)] ${
                        i === 6 ? 'bg-[#6366F1]' : 'bg-[#6366F1]/30'
                      }`}
                      style={{ height: `${Math.max(12, height)}%` }}
                    />
                    <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2 hidden group-hover:block bg-[#000000] border-2 border-white/20 text-white text-xs px-2.5 py-1.5 rounded-xl whitespace-nowrap shadow-2xl z-20 font-black">
                      {formatCount(day.users)} signups
                    </div>
                  </div>
                  <span className="text-[10px] text-white/50 font-black font-mono uppercase tracking-wider block">
                    {day.name}
                  </span>
                </div>
              );
            }) : (
              <div className="text-center w-full py-16 flex flex-col items-center gap-3">
                <TrendingUp size={48} className="text-[#6366F1]/40" strokeWidth={2} />
                <span className="text-xs text-white/40 font-black font-mono">
                  Loading Chart Data...
                </span>
              </div>
            )}
          </div>
        </div>

        {/* Recent Signups */}
        <div className="p-6 md:p-8 rounded-[28px] bg-[#000000] border-2 border-white/20 flex flex-col gap-6 justify-between shadow-2xl">
          <div>
            <h3 className="text-lg font-black font-clash text-white tracking-tight leading-tight mb-4">
              Recent Signups
            </h3>
            
            <div className="flex flex-col gap-4">
              {stats?.recentUsers?.length ? stats.recentUsers.slice(0, 4).map((u: any, idx: number) => (
                <div key={idx} className="flex items-center gap-3 p-3 rounded-2xl bg-[#000000] border-2 border-white/10 hover:border-white/30 transition-all">
                  <div className="w-10 h-10 rounded-xl bg-[#6366F1] text-white flex items-center justify-center font-black text-sm flex-shrink-0 border-2 border-[#6366F1] shadow-md">
                    {u.name.charAt(0).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <h4 className="text-xs font-black text-white truncate">
                      {u.name}
                    </h4>
                    <p className="text-[11px] font-mono text-white/50 truncate">
                      {u.email}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <span className="text-[10px] font-mono font-bold text-white/60 block">
                      {new Date(u.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}
                    </span>
                    <span className="text-[9px] text-[#10B981] font-black uppercase tracking-wider block mt-0.5">NEW</span>
                  </div>
                </div>
              )) : (
                <p className="text-xs font-bold text-white/50 text-center py-6">
                  No recent users to show yet.
                </p>
              )}
            </div>
          </div>

          <Link
            href="/settings?section=admin-users"
            className="w-full text-center py-3.5 rounded-xl bg-[#000000] border-2 border-white/20 text-white hover:bg-white/[0.06] hover:border-white/40 transition-all font-black text-xs cursor-pointer block mt-6 shadow-md"
          >
            Manage All Users
          </Link>
        </div>
      </div>
    </AdminLayout>
  );
}
