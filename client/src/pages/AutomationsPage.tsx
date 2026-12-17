import React, { useEffect, useState } from 'react';
import { Plus, Zap, Play, Trash2 } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, Modal, StatusBadge, useToast } from '../components/UI';

export function AutomationsPage() {
  const { toast } = useToast();
  const [rules, setRules] = useState<any[]>([]);
  const [surveys, setSurveys] = useState<any[]>([]);
  const [contacts, setContacts] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [createOpen, setCreateOpen] = useState(false);

  const [form, setForm] = useState({
    name: '',
    description: '',
    triggerType: 'MONDAY_STATUS_CHANGED',
    actionType: 'SEND_SURVEY_SMS',
    surveyId: '',
    smsTemplate: 'Hi {{first_name}}, thanks for working with us! Please reply to this quick survey:',
    statusEquals: 'Closed',
  });

  const loadData = async () => {
    setLoading(true);
    try {
      const [rRes, sRes, cRes] = await Promise.all([
        apiRequest<{ rules: any[] }>('/automations'),
        apiRequest<{ surveys: any[] }>('/surveys'),
        apiRequest<{ contacts: any[] }>('/contacts?limit=50'),
      ]);
      setRules(rRes.rules);
      setSurveys(sRes.surveys.filter((s) => s.status === 'PUBLISHED'));
      setContacts(cRes.contacts);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const createRule = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/automations', {
        method: 'POST',
        body: JSON.stringify({
          name: form.name,
          description: form.description,
          triggerType: form.triggerType,
          actionType: form.actionType,
          surveyId: form.surveyId || null,
          smsTemplate: form.smsTemplate,
          conditionJson: form.statusEquals ? JSON.stringify({ statusEquals: form.statusEquals }) : '{}',
          isEnabled: true,
        }),
      });
      toast('Automation rule created', 'success');
      setCreateOpen(false);
      loadData();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const toggleRule = async (rule: any) => {
    await apiRequest(`/automations/${rule.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isEnabled: !rule.isEnabled }),
    });
    loadData();
  };

  const testTrigger = async (rule: any) => {
    const contact = contacts[0];
    if (!contact) {
      toast('Add at least one contact first to test-fire', 'error');
      return;
    }
    const res = await apiRequest<any>('/automations/test-trigger', {
      method: 'POST',
      body: JSON.stringify({
        contactId: contact.id,
        eventType: rule.triggerType === 'NEGATIVE_FEEDBACK' ? 'MONDAY_SYNC' : rule.triggerType,
      }),
    });
    toast(`Triggered ${res.triggered || 0} SMS survey(s) for ${contact.fullName}`, 'success');
    loadData();
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">Automations</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Configure monday.com event triggers for automatic SMS survey distribution and negative feedback alerts.
          </p>
        </div>
        <button
          onClick={() => setCreateOpen(true)}
          className="inline-flex items-center gap-1.5 px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> New Automation Rule
        </button>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="space-y-3">
          {rules.length === 0 ? (
            <div className="bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
              No automation rules yet. Create a rule to automatically send SMS surveys when monday.com items update.
            </div>
          ) : (
            rules.map((r) => (
              <div
                key={r.id}
                className="bg-[#EEF0F3] rounded-3xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <Zap className="w-4 h-4 text-[#0052FF]" />
                    <span className="font-semibold text-[#0A0B0D]">{r.name}</span>
                    <StatusBadge status={r.isEnabled ? 'ACTIVE' : 'INACTIVE'} />
                  </div>
                  <div className="text-xs text-slate-500">
                    Trigger: <strong>{r.triggerType.replace(/_/g, ' ')}</strong> &rarr; Action:{' '}
                    <strong>{r.actionType.replace(/_/g, ' ')}</strong>
                    {r.survey && <> &middot; Survey: <strong>{r.survey.name}</strong></>}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    Runs: {r.runCount} {r.lastRunAt ? `· Last run: ${new Date(r.lastRunAt).toLocaleString()}` : ''}
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => testTrigger(r)}
                    className="inline-flex items-center gap-1 px-4 h-9 rounded-full bg-white text-xs font-semibold text-[#0A0B0D] hover:bg-slate-50"
                  >
                    <Play className="w-3.5 h-3.5" /> Test Trigger
                  </button>
                  <button
                    onClick={() => toggleRule(r)}
                    className="px-4 h-9 rounded-full bg-white text-xs font-semibold text-[#0A0B0D] hover:bg-slate-50"
                  >
                    {r.isEnabled ? 'Disable' : 'Enable'}
                  </button>
                  <button
                    onClick={async () => {
                      await apiRequest(`/automations/${r.id}`, { method: 'DELETE' });
                      loadData();
                    }}
                    className="p-1.5 text-rose-600 hover:bg-rose-50 rounded-lg"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      <Modal open={createOpen} onClose={() => setCreateOpen(false)} title="Create Automation Rule">
        <form onSubmit={createRule} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Rule Name</label>
            <input
              required
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Send CSAT SMS when Ticket Closed"
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Trigger Event</label>
              <select
                value={form.triggerType}
                onChange={(e) => setForm((f) => ({ ...f, triggerType: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="MONDAY_STATUS_CHANGED">monday.com Status Changed</option>
                <option value="MONDAY_ITEM_CREATED">monday.com Item Created</option>
                <option value="MONDAY_SYNC">monday.com Sync</option>
                <option value="NEGATIVE_FEEDBACK">Negative Feedback Alert</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Action</label>
              <select
                value={form.actionType}
                onChange={(e) => setForm((f) => ({ ...f, actionType: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="SEND_SURVEY_SMS">Send Survey SMS</option>
                <option value="NOTIFY_MANAGER">Notify Manager</option>
              </select>
            </div>
          </div>
          {form.actionType === 'SEND_SURVEY_SMS' && (
            <>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Published Survey</label>
                <select
                  required
                  value={form.surveyId}
                  onChange={(e) => setForm((f) => ({ ...f, surveyId: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select survey...</option>
                  {surveys.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Optional Status Condition (e.g. Closed)
                </label>
                <input
                  value={form.statusEquals}
                  onChange={(e) => setForm((f) => ({ ...f, statusEquals: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Save Rule
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
