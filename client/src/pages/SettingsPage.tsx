import React, { useEffect, useState } from 'react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, StatusBadge, useToast } from '../components/UI';

const TABS = [
  'General',
  'Team Management',
  'SMS Configuration',
  'Notifications',
  'monday.com Connection',
  'Data & Privacy',
];

export function SettingsPage() {
  const { toast } = useToast();
  const [tab, setTab] = useState('General');
  const [settings, setSettings] = useState<Record<string, string>>({});
  const [users, setUsers] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [newUser, setNewUser] = useState({
    name: '',
    email: '',
    password: 'FeedbackFlow123!',
    role: 'SUPPORT_STAFF',
  });

  const loadAll = async () => {
    setLoading(true);
    try {
      const [sRes, uRes, aRes] = await Promise.all([
        apiRequest<{ settings: Record<string, string> }>('/settings'),
        apiRequest<{ users: any[] }>('/settings/users').catch(() => ({ users: [] })),
        apiRequest<{ logs: any[] }>('/settings/audit-logs').catch(() => ({ logs: [] })),
      ]);
      setSettings(sRes.settings);
      setUsers(uRes.users);
      setAuditLogs(aRes.logs);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const saveSettings = async (patch: Record<string, string>) => {
    try {
      await apiRequest('/settings', { method: 'PUT', body: JSON.stringify(patch) });
      setSettings((prev) => ({ ...prev, ...patch }));
      toast('Settings saved', 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const createUser = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/settings/users', { method: 'POST', body: JSON.stringify(newUser) });
      toast('Team member added', 'success');
      setNewUser({ name: '', email: '', password: 'FeedbackFlow123!', role: 'SUPPORT_STAFF' });
      loadAll();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#0A0B0D]">Settings</h1>
        <p className="text-sm text-[#5B616E] mt-1">
          Workspace configuration, team roles, SMS regions, notifications, and privacy policies.
        </p>
      </div>

      <div className="flex flex-wrap gap-2 border-b border-[#EEF0F3] pb-4">
        {TABS.map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={`px-4 py-2 rounded-full text-xs font-semibold ${
              tab === t ? 'bg-[#0052FF] text-white' : 'bg-[#EEF0F3] text-[#0A0B0D] hover:bg-[#E2E5EA]'
            }`}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === 'General' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-xl space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Company / Brokerage Name</label>
            <input
              value={settings.companyName || ''}
              onChange={(e) => setSettings((s) => ({ ...s, companyName: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Default Timezone</label>
            <input
              value={settings.defaultTimezone || 'UTC'}
              onChange={(e) => setSettings((s) => ({ ...s, defaultTimezone: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            onClick={() =>
              saveSettings({
                companyName: settings.companyName || '',
                defaultTimezone: settings.defaultTimezone || 'UTC',
              })
            }
            className="px-6 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
          >
            Save General Settings
          </button>
        </div>
      )}

      {tab === 'Team Management' && (
        <div className="space-y-6">
          <form onSubmit={createUser} className="bg-white rounded-xl border border-slate-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Name</label>
              <input
                required
                value={newUser.name}
                onChange={(e) => setNewUser((u) => ({ ...u, name: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Email</label>
              <input
                required
                type="email"
                value={newUser.email}
                onChange={(e) => setNewUser((u) => ({ ...u, email: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Role</label>
              <select
                value={newUser.role}
                onChange={(e) => setNewUser((u) => ({ ...u, role: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="ADMIN">Admin</option>
                <option value="MANAGER">Manager</option>
                <option value="SUPPORT_STAFF">Support Staff</option>
              </select>
            </div>
            <button type="submit" className="px-5 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Add Team Member
            </button>
          </form>

          <div className="bg-white rounded-xl border border-slate-200 overflow-hidden">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-slate-500 bg-slate-50 border-b border-slate-200">
                  <th className="px-4 py-3">Name</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Role</th>
                  <th className="px-4 py-3">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {users.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-3 font-medium text-slate-900">{u.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{u.email}</td>
                    <td className="px-4 py-3 text-xs">{u.role}</td>
                    <td className="px-4 py-3">
                      <StatusBadge status={u.isActive ? 'ACTIVE' : 'INACTIVE'} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'SMS Configuration' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-xl space-y-4">
          <div className="text-sm text-slate-700">
            Active SMS Provider: <strong>{settings.activeSmsProvider || 'SANDBOX'}</strong>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Supported International Regions (JSON ISO codes)
            </label>
            <input
              value={settings.supportedCountries || '["US","CA","GB","AU"]'}
              onChange={(e) => setSettings((s) => ({ ...s, supportedCountries: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm font-mono"
            />
          </div>
          <button
            onClick={() => saveSettings({ supportedCountries: settings.supportedCountries || '["US"]' })}
            className="px-6 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
          >
            Save Regions
          </button>
        </div>
      )}

      {tab === 'Notifications' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-xl space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Negative Rating Threshold (1–5)
            </label>
            <input
              type="number"
              min={1}
              max={4}
              value={settings.negativeRatingThreshold || '2'}
              onChange={(e) => setSettings((s) => ({ ...s, negativeRatingThreshold: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            onClick={() =>
              saveSettings({ negativeRatingThreshold: settings.negativeRatingThreshold || '2' })
            }
            className="px-6 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
          >
            Save Notification Rules
          </button>
        </div>
      )}

      {tab === 'monday.com Connection' && (
        <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-xl text-sm text-slate-600">
          Manage your monday.com API token, board selection, and column field mapping from the{' '}
          <a href="/integrations" className="text-indigo-600 font-medium underline">
            Integrations
          </a>{' '}
          page.
        </div>
      )}

      {tab === 'Data & Privacy' && (
        <div className="space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 p-6 max-w-xl space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Data Retention Policy (Days)
              </label>
              <input
                type="number"
                value={settings.dataRetentionDays || '365'}
                onChange={(e) => setSettings((s) => ({ ...s, dataRetentionDays: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <button
              onClick={() => saveSettings({ dataRetentionDays: settings.dataRetentionDays || '365' })}
              className="px-6 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
            >
              Save Retention Policy
            </button>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 p-5">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
              Recent Security Audit Logs
            </h3>
            <div className="space-y-1.5 text-xs">
              {auditLogs.slice(0, 15).map((l) => (
                <div key={l.id} className="flex justify-between py-1.5 border-b border-slate-100">
                  <span>
                    <strong>{l.action}</strong> ({l.entityType}) — {l.user?.email || 'System'}
                  </span>
                  <span className="text-slate-400">{new Date(l.createdAt).toLocaleString()}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
