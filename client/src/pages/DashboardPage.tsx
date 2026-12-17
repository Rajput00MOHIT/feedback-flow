import React, { useEffect, useState } from 'react';
import {
  Send,
  MessageSquare,
  Percent,
  Star,
  Clock,
  AlertTriangle,
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, MetricCard, StatusBadge } from '../components/UI';

export function DashboardPage() {
  const [data, setData] = useState<any>(null);
  const [campaigns, setCampaigns] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ from: '', to: '', campaignId: '' });

  const loadDashboard = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const [dash, cmp] = await Promise.all([
        apiRequest(`/dashboard${qs ? `?${qs}` : ''}`),
        apiRequest<{ campaigns: any[] }>('/campaigns'),
      ]);
      setData(dash);
      setCampaigns(cmp.campaigns || []);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadDashboard();
  }, [filters.from, filters.to, filters.campaignId]);

  if (loading && !data) return <LoadingSpinner label="Loading dashboard metrics..." />;

  const summary = data?.summary || {};
  const analytics = data?.analytics || {};
  const recent = data?.recentActivity || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">Dashboard</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Live feedback metrics calculated from actual survey dispatches and SMS responses.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            className="px-4 py-2 rounded-full border border-[#EEF0F3] bg-[#EEF0F3] text-xs font-medium text-[#0A0B0D]"
          />
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            className="px-4 py-2 rounded-full border border-[#EEF0F3] bg-[#EEF0F3] text-xs font-medium text-[#0A0B0D]"
          />
          <select
            value={filters.campaignId}
            onChange={(e) => setFilters((f) => ({ ...f, campaignId: e.target.value }))}
            className="px-4 py-2 rounded-full border border-[#EEF0F3] bg-[#EEF0F3] text-xs font-medium text-[#0A0B0D]"
          >
            <option value="">All Campaigns</option>
            {campaigns.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <MetricCard
          label="Surveys Sent"
          value={summary.totalSurveysSent ?? 0}
          icon={<Send className="w-4 h-4" />}
        />
        <MetricCard
          label="Total Responses"
          value={summary.totalResponses ?? 0}
          icon={<MessageSquare className="w-4 h-4" />}
        />
        <MetricCard
          label="Response Rate"
          value={`${summary.responseRate ?? 0}%`}
          icon={<Percent className="w-4 h-4" />}
        />
        <MetricCard
          label="Average Rating"
          value={summary.averageRating ? `${summary.averageRating} / 5` : 'N/A'}
          icon={<Star className="w-4 h-4" />}
          highlight="success"
        />
        <MetricCard
          label="Pending"
          value={summary.pendingResponses ?? 0}
          icon={<Clock className="w-4 h-4" />}
        />
        <MetricCard
          label="Negative Feedback"
          value={summary.negativeFeedback ?? 0}
          icon={<AlertTriangle className="w-4 h-4" />}
          highlight={summary.negativeFeedback > 0 ? 'danger' : 'default'}
        />
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-4">Response Volume Trend</h3>
          {analytics.trends?.length ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={analytics.trends}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#5B616E' }} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5B616E' }} />
                  <Tooltip />
                  <Area type="monotone" dataKey="responses" stroke="#0052FF" fill="#0052FF" fillOpacity={0.12} name="Responses" />
                  <Area type="monotone" dataKey="negative" stroke="#e11d48" fill="#ffe4e6" name="Negative" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-[#8A919E]">
              No survey responses recorded yet.
            </div>
          )}
        </div>

        <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-4">Positive vs Negative</h3>
          {summary.totalResponses > 0 ? (
            <div className="h-64">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={analytics.sentimentSplit}
                    dataKey="value"
                    nameKey="name"
                    cx="50%"
                    cy="50%"
                    innerRadius={50}
                    outerRadius={80}
                    label
                  >
                    <Cell fill="#27AD75" />
                    <Cell fill="#e11d48" />
                  </Pie>
                  <Tooltip />
                </PieChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <div className="h-64 flex items-center justify-center text-xs text-[#8A919E]">
              No responses yet.
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-4">Rating Distribution</h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={analytics.ratingDistribution || []}>
                <CartesianGrid strokeDasharray="3 3" stroke="#EEF0F3" />
                <XAxis dataKey="rating" tick={{ fontSize: 11, fill: '#5B616E' }} />
                <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#5B616E' }} />
                <Tooltip />
                <Bar dataKey="count" fill="#0052FF" radius={[12, 12, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-4">Campaign Performance</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="text-left text-[#5B616E] border-b border-[#EEF0F3]">
                  <th className="pb-2 font-semibold">Campaign</th>
                  <th className="pb-2 font-semibold">Sent</th>
                  <th className="pb-2 font-semibold">Responses</th>
                  <th className="pb-2 font-semibold">Rate</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EEF0F3]">
                {(analytics.campaignComparison || []).length === 0 ? (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-[#8A919E]">
                      No campaigns yet
                    </td>
                  </tr>
                ) : (
                  analytics.campaignComparison.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-2.5 font-semibold text-[#0A0B0D]">{c.name}</td>
                      <td className="py-2.5">{c.sent}</td>
                      <td className="py-2.5">{c.responses}</td>
                      <td className="py-2.5 font-semibold text-[#0052FF]">{c.responseRate}%</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      {/* Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-3">Latest Responses</h3>
          <div className="divide-y divide-[#EEF0F3]">
            {(recent.latestResponses || []).length === 0 ? (
              <p className="text-xs text-[#8A919E] py-4">No responses received yet.</p>
            ) : (
              recent.latestResponses.map((r: any) => (
                <div key={r.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#0A0B0D]">{r.contact?.fullName}</div>
                    <div className="text-[#5B616E]">{r.survey?.name}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    {r.overallRating && (
                      <span className="font-semibold text-[#0A0B0D]">{r.overallRating}/5</span>
                    )}
                    {r.isNegative && <StatusBadge status="NEGATIVE" />}
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
          <h3 className="text-base font-semibold text-[#0A0B0D] mb-3">Recent SMS &amp; Delivery Failures</h3>
          <div className="divide-y divide-[#EEF0F3]">
            {(recent.recentSent || []).length === 0 ? (
              <p className="text-xs text-[#8A919E] py-4">No SMS messages sent yet.</p>
            ) : (
              recent.recentSent.map((m: any) => (
                <div key={m.id} className="py-3 flex items-center justify-between text-xs">
                  <div>
                    <div className="font-semibold text-[#0A0B0D]">
                      {m.contact?.fullName} ({m.toNumber})
                    </div>
                    <div className="text-[#5B616E] truncate max-w-xs">{m.body}</div>
                  </div>
                  <StatusBadge status={m.status} />
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
