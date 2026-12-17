import React, { useEffect, useState } from 'react';
import { Search, AlertTriangle } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, Modal, StatusBadge, useToast } from '../components/UI';

const FEEDBACK_STATUSES = ['NEW', 'UNDER_REVIEW', 'IN_PROGRESS', 'RESOLVED', 'ARCHIVED'];

export function FeedbackPage() {
  const { toast } = useToast();
  const [responses, setResponses] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ search: '', feedbackStatus: '', isNegative: '' });
  const [selected, setSelected] = useState<any>(null);
  const [note, setNote] = useState('');
  const [assignedToId, setAssignedToId] = useState('');

  const loadFeedback = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const res = await apiRequest<{ responses: any[] }>(`/feedback${qs ? `?${qs}` : ''}`);
      setResponses(res.responses);
      if (selected) {
        const refreshed = res.responses.find((r) => r.id === selected.id);
        if (refreshed) setSelected(refreshed);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    apiRequest<{ users: any[] }>('/settings/users')
      .then((res) => setUsers(res.users))
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadFeedback();
  }, [filters.search, filters.feedbackStatus, filters.isNegative]);

  const updateStatus = async (id: string, feedbackStatus: string) => {
    await apiRequest(`/feedback/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ feedbackStatus }),
    });
    toast('Feedback status updated', 'success');
    loadFeedback();
  };

  const addFollowup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selected || !note.trim()) return;
    await apiRequest(`/feedback/${selected.id}/followups`, {
      method: 'POST',
      body: JSON.stringify({ note, assignedToId: assignedToId || null }),
    });
    setNote('');
    toast('Follow-up note added', 'success');
    loadFeedback();
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold text-[#0A0B0D]">Feedback Management</h1>
        <p className="text-sm text-[#5B616E] mt-1">
          Review survey responses, triage negative feedback, and assign follow-up ownership.
        </p>
      </div>

      <div className="bg-[#EEF0F3] rounded-3xl p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#8A919E] absolute left-4 top-3" />
          <input
            type="text"
            placeholder="Search recipient or answer text..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white text-sm text-[#0A0B0D]"
          />
        </div>
        <select
          value={filters.feedbackStatus}
          onChange={(e) => setFilters((f) => ({ ...f, feedbackStatus: e.target.value }))}
          className="px-4 py-2.5 rounded-full bg-white text-sm font-medium text-[#0A0B0D]"
        >
          <option value="">All Statuses</option>
          {FEEDBACK_STATUSES.map((st) => (
            <option key={st} value={st}>{st.replace('_', ' ')}</option>
          ))}
        </select>
        <select
          value={filters.isNegative}
          onChange={(e) => setFilters((f) => ({ ...f, isNegative: e.target.value }))}
          className="px-4 py-2.5 rounded-full bg-white text-sm font-medium text-[#0A0B0D]"
        >
          <option value="">All Sentiment</option>
          <option value="true">Negative Only</option>
          <option value="false">Positive / Neutral</option>
        </select>
      </div>

      <div className="bg-white rounded-3xl border border-[#EEF0F3] overflow-x-auto">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-3">Recipient</th>
                <th className="px-4 py-3">Survey / Campaign</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3">Submitted</th>
                <th className="px-4 py-3 text-right">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {responses.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No feedback responses match your filters.
                  </td>
                </tr>
              ) : (
                responses.map((r) => (
                  <tr
                    key={r.id}
                    className={r.isNegative ? 'bg-rose-50/40 hover:bg-rose-50/70' : 'hover:bg-slate-50'}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-1.5 font-medium text-slate-900">
                        {r.isNegative && <AlertTriangle className="w-3.5 h-3.5 text-rose-600" />}
                        {r.contact?.fullName}
                      </div>
                      <div className="text-xs text-slate-500">{r.contact?.phoneNumber}</div>
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-800">{r.survey?.name}</div>
                      <div className="text-slate-500">{r.campaign?.name || 'Direct'}</div>
                    </td>
                    <td className="px-4 py-3 text-xs font-semibold">
                      {r.overallRating !== null ? `${r.overallRating} / 5` : 'Text'}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={r.feedbackStatus} />
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-500">
                      {new Date(r.submittedAt).toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        onClick={() => setSelected(r)}
                        className="text-xs font-semibold text-[#0052FF] hover:underline"
                      >
                        Review
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Response Detail Modal */}
      <Modal
        open={Boolean(selected)}
        onClose={() => setSelected(null)}
        title={`Feedback from ${selected?.contact?.fullName || ''}`}
        maxWidth="max-w-2xl"
      >
        {selected && (
          <div className="space-y-5">
            <div className="flex items-center justify-between bg-slate-50 p-3 rounded-lg border border-slate-200">
              <div className="text-xs">
                <span className="text-slate-500">Survey:</span>{' '}
                <strong className="text-slate-900">{selected.survey?.name}</strong>
              </div>
              <select
                value={selected.feedbackStatus}
                onChange={(e) => updateStatus(selected.id, e.target.value)}
                className="px-2.5 py-1 rounded-md border border-slate-300 text-xs bg-white font-medium"
              >
                {FEEDBACK_STATUSES.map((st) => (
                  <option key={st} value={st}>{st.replace('_', ' ')}</option>
                ))}
              </select>
            </div>

            <div className="space-y-3">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">Answers</h4>
              {selected.answers?.map((a: any) => (
                <div key={a.id} className="p-3 rounded-lg border border-slate-200 text-sm">
                  <div className="text-xs font-medium text-slate-500">{a.question?.prompt}</div>
                  <div className="mt-1 font-medium text-slate-900">{a.answerText || '—'}</div>
                </div>
              ))}
            </div>

            <div className="space-y-3 pt-2 border-t border-slate-200">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Internal Follow-up Notes
              </h4>
              <form onSubmit={addFollowup} className="space-y-2">
                <textarea
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="Add an internal follow-up note..."
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <div className="flex items-center justify-between gap-2">
                  <select
                    value={assignedToId}
                    onChange={(e) => setAssignedToId(e.target.value)}
                    className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    <option value="">Assign owner (optional)...</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name} ({u.role})</option>
                    ))}
                  </select>
                  <button
                    type="submit"
                    className="px-5 h-9 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
                  >
                    Save Note
                  </button>
                </div>
              </form>

              <div className="space-y-2">
                {selected.followups?.map((f: any) => (
                  <div key={f.id} className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs">
                    <div className="flex justify-between text-slate-500">
                      <span>By {f.author?.name || 'System'}</span>
                      <span>{f.assignedTo ? `Assigned: ${f.assignedTo.name}` : ''}</span>
                    </div>
                    <p className="mt-1 text-slate-800">{f.note}</p>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
