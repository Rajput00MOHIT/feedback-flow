import React, { useEffect, useState } from 'react';
import { Plus, MessageSquareReply, Send } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, Modal, StatusBadge, useToast } from '../components/UI';

export function CampaignsPage() {
  const { toast } = useToast();
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [surveys, setSurveys] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);
  const [simOpen, setSimOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    surveyId: '',
    triggerType: 'MONDAY_EVENT',
    smsTemplate: 'Hi {{first_name}}, we would appreciate your feedback on {{campaign_name}}.',
    contactIds: [] as string[],
    sendImmediately: true,
  });

  const [simForm, setSimForm] = useState({ fromNumber: '', body: '5' });

  const loadData = async () => {
    setLoading(true);
    try {
      const [cmpRes, srvRes, cntRes] = await Promise.all([
        apiRequest<{ campaigns: any[] }>('/campaigns'),
        apiRequest<{ surveys: any[] }>('/surveys'),
        apiRequest<{ contacts: any[] }>('/contacts?limit=100'),
      ]);
      setCampaigns(cmpRes.campaigns);
      setSurveys(srvRes.surveys.filter((s) => s.status === 'PUBLISHED'));
      setContacts(cntRes.contacts.filter((c) => c.smsConsentStatus === 'OPTED_IN' && c.contactStatus === 'ACTIVE'));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const createCampaign = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/campaigns', { method: 'POST', body: JSON.stringify(form) });
      toast('Campaign created and dispatched', 'success');
      setCreateOpen(false);
      loadData();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const simulateInboundSms = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<any>('/webhooks/sms/inbound', {
        method: 'POST',
        body: JSON.stringify(simForm),
      });
      toast(`Inbound SMS processed: ${res.action || res.reason || 'OK'}`, res.handled ? 'success' : 'info');
      setSimOpen(false);
      loadData();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">SMS Campaigns</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Monitor automated monday.com-triggered and direct SMS reply survey campaigns.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => {
              setSimForm({ fromNumber: contacts[0]?.phoneNumber || '', body: '5' });
              setSimOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-5 h-11 rounded-full bg-[#EEF0F3] hover:bg-[#E2E5EA] text-sm font-semibold text-[#0A0B0D]"
          >
            <MessageSquareReply className="w-4 h-4" /> Simulate SMS Reply
          </button>
          <button
            onClick={() => setCreateOpen(true)}
            className="inline-flex items-center gap-1.5 px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> New Campaign
          </button>
        </div>
      </div>

      <div className="bg-white rounded-3xl border border-[#EEF0F3] overflow-x-auto">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-3">Campaign</th>
                <th className="px-4 py-3">Survey</th>
                <th className="px-4 py-3">Trigger</th>
                <th className="px-4 py-3">Recipients / Delivered</th>
                <th className="px-4 py-3">Responses</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {campaigns.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-slate-400">
                    No campaigns yet. Campaigns are created automatically by monday.com triggers or manually here.
                  </td>
                </tr>
              ) : (
                campaigns.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3 font-medium text-slate-900">{c.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-600">{c.survey?.name}</td>
                    <td className="px-4 py-3 text-xs text-slate-500">{c.triggerType.replace('_', ' ')}</td>
                    <td className="px-4 py-3 text-xs">
                      {c.stats?.delivered || 0} / {c.stats?.totalRecipients || 0}
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold text-indigo-600">
                      {c.stats?.responded || 0} ({c.stats?.responseRate || 0}%)
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.status} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      {c.status === 'DRAFT' && (
                        <button
                          onClick={async () => {
                            await apiRequest(`/campaigns/${c.id}/dispatch`, { method: 'POST' });
                            toast('Campaign dispatched', 'success');
                            loadData();
                          }}
                          className="inline-flex items-center gap-1 text-xs font-medium text-indigo-600 hover:underline"
                        >
                          <Send className="w-3 h-3" /> Send
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Create Campaign Modal */}
      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create SMS Campaign">
        <form onSubmit={createCampaign} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Campaign Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Published Survey</label>
            <select
              required
              value={form.surveyId}
              onChange={(e) => setForm((f) => ({ ...f, surveyId: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="">Select a survey...</option>
              {surveys.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Eligible Opted-In Recipients ({form.contactIds.length} selected)
            </label>
            <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-lg p-2 space-y-1">
              {contacts.map((c) => (
                <label key={c.id} className="flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={form.contactIds.includes(c.id)}
                    onChange={(e) => {
                      setForm((f) => ({
                        ...f,
                        contactIds: e.target.checked
                          ? [...f.contactIds, c.id]
                          : f.contactIds.filter((id) => id !== c.id),
                      }));
                    }}
                  />
                  <span>{c.fullName} ({c.phoneNumber})</span>
                </label>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">SMS Intro Template</label>
            <textarea
              rows={2}
              value={form.smsTemplate}
              onChange={(e) => setForm((f) => ({ ...f, smsTemplate: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Create &amp; Send
            </button>
          </div>
        </form>
      </Modal>

      {/* Inbound SMS Reply Simulator Modal */}
      <Modal open={simOpen} onClose={() => setSimOpen(false)} title="Simulate Inbound SMS Reply">
        <form onSubmit={simulateInboundSms} className="space-y-4">
          <p className="text-xs text-slate-500">
            Test the Direct SMS Reply Engine by simulating an incoming SMS from any opted-in contact.
          </p>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">From Phone Number (E.164)</label>
            <input
              required
              value={simForm.fromNumber}
              onChange={(e) => setSimForm((f) => ({ ...f, fromNumber: e.target.value }))}
              placeholder="+14155550188"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">SMS Reply Body</label>
            <input
              required
              value={simForm.body}
              onChange={(e) => setSimForm((f) => ({ ...f, body: e.target.value }))}
              placeholder="e.g. 5, 2, YES, Great service!, or STOP"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setSimOpen(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Send Inbound Reply
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
