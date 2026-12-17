import React, { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { apiRequest, downloadReport } from '../lib/api';
import { LoadingSpinner, MetricCard, useToast } from '../components/UI';

export function ReportsPage() {
  const { toast } = useToast();
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({ from: '', to: '' });

  const loadReports = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const res = await apiRequest(`/reports${qs ? `?${qs}` : ''}`);
      setData(res);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
  }, [filters.from, filters.to]);

  const handleExport = async (format: 'csv' | 'xlsx') => {
    try {
      await downloadReport(format, filters);
      toast(`Exported ${format.toUpperCase()} report`, 'success');
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  if (loading && !data) return <LoadingSpinner />;

  const m = data?.metrics || {};

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">Analytics &amp; Reports</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Delivery metrics, group comparisons, and downloadable CSV / Excel reports.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <input
            type="date"
            value={filters.from}
            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
            className="px-4 py-2 rounded-full bg-[#EEF0F3] text-xs font-medium text-[#0A0B0D]"
          />
          <input
            type="date"
            value={filters.to}
            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
            className="px-4 py-2 rounded-full bg-[#EEF0F3] text-xs font-medium text-[#0A0B0D]"
          />
          <button
            onClick={() => handleExport('csv')}
            className="inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#EEF0F3] hover:bg-[#E2E5EA] text-xs font-semibold text-[#0A0B0D]"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            onClick={() => handleExport('xlsx')}
            className="inline-flex items-center gap-1.5 px-5 h-10 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard label="Total Sent" value={m.totalSent ?? 0} />
        <MetricCard label="Successful Deliveries" value={m.successfulDeliveries ?? 0} highlight="success" />
        <MetricCard label="Failed Deliveries" value={m.failedDeliveries ?? 0} highlight={m.failedDeliveries > 0 ? 'danger' : 'default'} />
        <MetricCard label="Response Rate" value={`${m.responseRate ?? 0}%`} />
      </div>

      <div className="bg-white rounded-3xl border border-[#EEF0F3] p-6">
        <h3 className="text-base font-semibold text-[#0A0B0D] mb-3">Feedback by Recipient Group</h3>
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500 border-b border-slate-200">
              <th className="pb-2">Group / Audience</th>
              <th className="pb-2">Responses</th>
              <th className="pb-2">Average Rating</th>
              <th className="pb-2">Negative Feedback</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {(data?.byGroup || []).length === 0 ? (
              <tr>
                <td colSpan={4} className="py-6 text-center text-slate-400 text-xs">No group data yet.</td>
              </tr>
            ) : (
              data.byGroup.map((g: any) => (
                <tr key={g.group}>
                  <td className="py-2.5 font-medium text-slate-900">{g.group}</td>
                  <td className="py-2.5">{g.responses}</td>
                  <td className="py-2.5">{g.avgRating || 'N/A'}</td>
                  <td className="py-2.5 text-rose-600 font-medium">{g.negativeCount}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
