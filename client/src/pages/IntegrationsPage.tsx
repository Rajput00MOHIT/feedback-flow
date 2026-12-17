import React, { useEffect, useState } from 'react';
import { RefreshCw, CheckCircle2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, StatusBadge, useToast } from '../components/UI';

export function IntegrationsPage() {
  const { toast } = useToast();
  const [integrations, setIntegrations] = useState<any[]>([]);
  const [boards, setBoards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);

  const [mondayToken, setMondayToken] = useState('sandbox');
  const [selectedBoardId, setSelectedBoardId] = useState('');
  const [fieldMapping, setFieldMapping] = useState<Record<string, string>>({
    name: 'item.name',
    phone: 'phone_col',
    email: 'email_col',
    external_id: 'ref_col',
    status: 'status_col',
    team: 'team_col',
    recipient_type: 'type_col',
  });

  const [smsProvider, setSmsProvider] = useState('SANDBOX');
  const [smsFrom, setSmsFrom] = useState('+15550100000');

  const loadIntegrations = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ integrations: any[]; mondayTokenConfigured: boolean }>('/integrations');
      setIntegrations(res.integrations);
      const mon = res.integrations.find((i) => i.provider === 'MONDAY');
      if (mon?.configJson) {
        const cfg = JSON.parse(mon.configJson);
        if (cfg.boardId) setSelectedBoardId(cfg.boardId);
        if (cfg.fieldMapping) setFieldMapping(cfg.fieldMapping);
      }
      if (res.mondayTokenConfigured) {
        apiRequest<{ boards: any[] }>('/integrations/monday/boards')
          .then((b) => setBoards(b.boards))
          .catch(() => {});
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadIntegrations();
  }, []);

  const connectMonday = async () => {
    try {
      const res = await apiRequest<{ boards: any[] }>('/integrations/monday/connect', {
        method: 'POST',
        body: JSON.stringify({ apiToken: mondayToken }),
      });
      setBoards(res.boards);
      if (res.boards.length && !selectedBoardId) {
        setSelectedBoardId(res.boards[0].id);
      }
      toast('monday.com connected!', 'success');
      loadIntegrations();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveMondayMapping = async () => {
    try {
      const board = boards.find((b) => b.id === selectedBoardId);
      await apiRequest('/integrations/monday/config', {
        method: 'PUT',
        body: JSON.stringify({
          boardId: selectedBoardId,
          boardName: board?.name || '',
          fieldMapping,
          autoSyncEnabled: true,
          syncIntervalMin: 30,
        }),
      });
      toast('Board & field mapping saved', 'success');
      loadIntegrations();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const syncNow = async () => {
    try {
      const res = await apiRequest<{ result: any }>('/integrations/monday/sync', { method: 'POST' });
      toast(
        `Synced: ${res.result.recordsCreated} created, ${res.result.recordsUpdated} updated, ${res.result.recordsFailed} failed`,
        'success'
      );
      loadIntegrations();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const saveSmsConfig = async () => {
    try {
      await apiRequest('/integrations/sms/config', {
        method: 'PUT',
        body: JSON.stringify({
          provider: smsProvider,
          fromNumber: smsFrom,
          supportedRegions: ['US', 'CA', 'GB', 'AU', 'DE', 'FR', 'IN', 'SG'],
        }),
      });
      toast(`Active SMS gateway switched to ${smsProvider}`, 'success');
      loadIntegrations();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  if (loading) return <LoadingSpinner />;

  const monday = integrations.find((i) => i.provider === 'MONDAY');
  const selectedBoard = boards.find((b) => b.id === selectedBoardId);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#0A0B0D]">Integrations</h1>
        <p className="text-sm text-[#5B616E] mt-1">
          Connect monday.com boards with dynamic column mapping and configure your SMS gateway provider.
        </p>
      </div>

      {/* monday.com Card */}
      <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6 space-y-5">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">monday.com Workspace</h2>
            <p className="text-xs text-slate-500">
              Last synchronized: {monday?.lastSyncAt ? new Date(monday.lastSyncAt).toLocaleString() : 'Never'}
            </p>
          </div>
          <StatusBadge status={monday?.status || 'DISCONNECTED'} />
        </div>

        <div className="flex flex-wrap gap-2 items-end">
          <div className="flex-1 min-w-[240px]">
            <label className="block text-xs font-medium text-slate-700 mb-1">
              monday.com API Token (use <code>sandbox</code> for local test boards)
            </label>
            <input
              type="password"
              value={mondayToken}
              onChange={(e) => setMondayToken(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <button
            onClick={connectMonday}
            className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
          >
            Connect &amp; Fetch Boards
          </button>
        </div>

        {boards.length > 0 && (
          <div className="pt-4 border-t border-slate-200 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select Board</label>
              <select
                value={selectedBoardId}
                onChange={(e) => setSelectedBoardId(e.target.value)}
                className="w-full max-w-md px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Choose a board...</option>
                {boards.map((b) => (
                  <option key={b.id} value={b.id}>{b.name}</option>
                ))}
              </select>
            </div>

            {selectedBoard && (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {[
                  { key: 'name', label: 'Recipient Name' },
                  { key: 'phone', label: 'Mobile Number' },
                  { key: 'email', label: 'Email Address' },
                  { key: 'external_id', label: 'External Ref ID' },
                  { key: 'status', label: 'Recipient Status' },
                  { key: 'team', label: 'Recipient Group' },
                  { key: 'recipient_type', label: 'Audience Type' },
                ].map((f) => (
                  <div key={f.key}>
                    <label className="block text-xs font-medium text-slate-600 mb-1">{f.label}</label>
                    <select
                      value={fieldMapping[f.key] || ''}
                      onChange={(e) =>
                        setFieldMapping((prev) => ({ ...prev, [f.key]: e.target.value }))
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      <option value="">(Unmapped)</option>
                      {selectedBoard.columns.map((col: any) => (
                        <option key={col.id} value={col.id}>
                          {col.title} ({col.type})
                        </option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-2">
              <button
                onClick={saveMondayMapping}
                className="inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#EEF0F3] text-xs font-semibold text-[#0A0B0D] hover:bg-[#E2E5EA]"
              >
                <CheckCircle2 className="w-4 h-4 text-[#27AD75]" /> Save Mapping
              </button>
              <button
                onClick={syncNow}
                className="inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#0A0B0D] text-white text-xs font-semibold hover:bg-slate-800"
              >
                <RefreshCw className="w-4 h-4" /> Sync Now
              </button>
            </div>
          </div>
        )}

        {/* Sync Logs */}
        {monday?.syncLogs?.length > 0 && (
          <div className="pt-4 border-t border-slate-200">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-2">
              Recent Sync Logs
            </h3>
            <div className="space-y-2">
              {monday.syncLogs.slice(0, 5).map((log: any) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between text-xs bg-slate-50 px-3 py-2 rounded-lg border border-slate-200"
                >
                  <div>
                    <span className="font-medium">{log.triggerType}</span> &middot;{' '}
                    {new Date(log.startedAt).toLocaleString()}
                    {log.errorMessage && <span className="text-rose-600 ml-2">{log.errorMessage}</span>}
                  </div>
                  <div className="flex items-center gap-3">
                    <span>
                      +{log.recordsCreated} / ~{log.recordsUpdated} / !{log.recordsFailed}
                    </span>
                    <StatusBadge status={log.status} />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* SMS Gateway Card */}
      <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6 space-y-4">
        <h2 className="text-base font-semibold text-slate-900">SMS Gateway Provider</h2>
        <p className="text-xs text-slate-500">
          Provider-independent SMS layer. Live API credentials are read securely from server environment variables.
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Active Provider</label>
            <select
              value={smsProvider}
              onChange={(e) => setSmsProvider(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="SANDBOX">Sandbox (Local Simulator)</option>
              <option value="TWILIO">Twilio</option>
              <option value="VONAGE">Vonage</option>
              <option value="PLIVO">Plivo</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Sender Number (E.164)</label>
            <input
              value={smsFrom}
              onChange={(e) => setSmsFrom(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
        <button
          onClick={saveSmsConfig}
          className="px-6 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
        >
          Save SMS Provider
        </button>
      </div>
    </div>
  );
}
