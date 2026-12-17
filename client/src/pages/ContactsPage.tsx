import React, { useEffect, useState } from 'react';
import { Plus, Upload, Search } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, Modal, StatusBadge, useToast } from '../components/UI';

export function ContactsPage() {
  const { toast } = useToast();
  const [contacts, setContacts] = useState<any[]>([]);
  const [groups, setGroups] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [filters, setFilters] = useState({
    search: '',
    recipientType: '',
    recipientGroup: '',
    smsConsentStatus: '',
    contactStatus: '',
  });

  const [addOpen, setAddOpen] = useState(false);
  const [csvOpen, setCsvOpen] = useState(false);
  const [form, setForm] = useState({
    fullName: '',
    phoneNumber: '',
    email: '',
    recipientType: 'CUSTOMER',
    recipientGroup: '',
    externalReferenceId: '',
  });
  const [csvText, setCsvText] = useState(
    'full_name,phone_number,email,recipient_type,recipient_group\nAlice Broker,+14155550191,alice@example.com,CUSTOMER,Residential\nBob Support,+447911123499,bob@brokerage.com,SUPPORT_EMPLOYEE,UK Desk'
  );

  const loadContacts = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams(
        Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
      ).toString();
      const res = await apiRequest<{ contacts: any[]; groups: string[] }>(
        `/contacts${qs ? `?${qs}` : ''}`
      );
      setContacts(res.contacts);
      setGroups(res.groups);
    } catch (err: any) {
      toast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadContacts();
  }, [filters.search, filters.recipientType, filters.recipientGroup, filters.smsConsentStatus, filters.contactStatus]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/contacts', { method: 'POST', body: JSON.stringify(form) });
      toast('Contact added', 'success');
      setAddOpen(false);
      setForm({ fullName: '', phoneNumber: '', email: '', recipientType: 'CUSTOMER', recipientGroup: '', externalReferenceId: '' });
      loadContacts();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const handleCsvImport = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ summary: any }>('/contacts/import-csv', {
        method: 'POST',
        body: JSON.stringify({ csvContent: csvText, updateDuplicates: true }),
      });
      toast(
        `Imported: ${res.summary.created} created, ${res.summary.updated} updated, ${res.summary.invalid} invalid`,
        'success'
      );
      setCsvOpen(false);
      loadContacts();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  const toggleConsent = async (c: any) => {
    const next = c.smsConsentStatus === 'OPTED_IN' ? 'OPTED_OUT' : 'OPTED_IN';
    await apiRequest(`/contacts/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ smsConsentStatus: next }),
    });
    toast(`Updated SMS consent to ${next}`, 'success');
    loadContacts();
  };

  const toggleActive = async (c: any) => {
    const next = c.contactStatus === 'ACTIVE' ? 'INACTIVE' : 'ACTIVE';
    await apiRequest(`/contacts/${c.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ contactStatus: next }),
    });
    loadContacts();
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">Contacts</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Centralized directory for customers and support employees with international E.164 validation.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setCsvOpen(true)}
            className="inline-flex items-center gap-1.5 px-5 h-11 rounded-full bg-[#EEF0F3] hover:bg-[#E2E5EA] text-sm font-semibold text-[#0A0B0D]"
          >
            <Upload className="w-4 h-4" /> Import CSV
          </button>
          <button
            onClick={() => setAddOpen(true)}
            className="inline-flex items-center gap-1.5 px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
          >
            <Plus className="w-4 h-4" /> Add Contact
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="bg-[#EEF0F3] rounded-3xl p-4 flex flex-wrap gap-3">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-[#8A919E] absolute left-4 top-3" />
          <input
            type="text"
            placeholder="Search name, phone, email..."
            value={filters.search}
            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
            className="w-full pl-10 pr-4 py-2.5 rounded-full bg-white border border-transparent text-sm text-[#0A0B0D] focus:outline-none focus:border-[#0052FF]"
          />
        </div>
        <select
          value={filters.recipientType}
          onChange={(e) => setFilters((f) => ({ ...f, recipientType: e.target.value }))}
          className="px-4 py-2.5 rounded-full bg-white text-sm font-medium text-[#0A0B0D]"
        >
          <option value="">All Audiences</option>
          <option value="CUSTOMER">Customers</option>
          <option value="SUPPORT_EMPLOYEE">Support Employees</option>
          <option value="OTHER">Other</option>
        </select>
        <select
          value={filters.recipientGroup}
          onChange={(e) => setFilters((f) => ({ ...f, recipientGroup: e.target.value }))}
          className="px-4 py-2.5 rounded-full bg-white text-sm font-medium text-[#0A0B0D]"
        >
          <option value="">All Groups</option>
          {groups.map((g) => (
            <option key={g} value={g}>{g}</option>
          ))}
        </select>
        <select
          value={filters.smsConsentStatus}
          onChange={(e) => setFilters((f) => ({ ...f, smsConsentStatus: e.target.value }))}
          className="px-4 py-2.5 rounded-full bg-white text-sm font-medium text-[#0A0B0D]"
        >
          <option value="">All Consent</option>
          <option value="OPTED_IN">Opted In</option>
          <option value="OPTED_OUT">Opted Out</option>
        </select>
      </div>

      {/* Table */}
      <div className="bg-white rounded-3xl border border-[#EEF0F3] overflow-x-auto">
        {loading ? (
          <LoadingSpinner />
        ) : (
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200 bg-slate-50">
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Phone (E.164)</th>
                <th className="px-4 py-3">Audience / Group</th>
                <th className="px-4 py-3">SMS Consent</th>
                <th className="px-4 py-3">Status</th>
                <th className="px-4 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {contacts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-slate-400">
                    No contacts found. Add a contact, import CSV, or sync from monday.com.
                  </td>
                </tr>
              ) : (
                contacts.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="px-4 py-3">
                      <div className="font-medium text-slate-900">{c.fullName}</div>
                      {c.email && <div className="text-xs text-slate-500">{c.email}</div>}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-700">
                      {c.phoneNumber} {c.countryCode && <span className="text-slate-400">({c.countryCode})</span>}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      <div className="font-medium text-slate-700">{c.recipientType.replace('_', ' ')}</div>
                      {c.recipientGroup && <div className="text-slate-500">{c.recipientGroup}</div>}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.smsConsentStatus} />
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge status={c.contactStatus} />
                    </td>
                    <td className="px-4 py-3 text-right space-x-3">
                      <button
                        onClick={() => toggleConsent(c)}
                        className="text-xs font-semibold text-[#0052FF] hover:underline"
                      >
                        {c.smsConsentStatus === 'OPTED_IN' ? 'Opt Out' : 'Opt In'}
                      </button>
                      <button
                        onClick={() => toggleActive(c)}
                        className="text-xs font-medium text-slate-600 hover:underline"
                      >
                        {c.contactStatus === 'ACTIVE' ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        )}
      </div>

      {/* Add Contact Modal */}
      <Modal open={addOpen} onClose={() => setAddOpen(false)} title="Add Contact">
        <form onSubmit={handleCreate} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Full Name</label>
            <input
              required
              value={form.fullName}
              onChange={(e) => setForm((f) => ({ ...f, fullName: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Mobile Number (International E.164, e.g. +14155552671 or +447911123456)
            </label>
            <input
              required
              placeholder="+14155552671"
              value={form.phoneNumber}
              onChange={(e) => setForm((f) => ({ ...f, phoneNumber: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Audience Type</label>
              <select
                value={form.recipientType}
                onChange={(e) => setForm((f) => ({ ...f, recipientType: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="CUSTOMER">Customer</option>
                <option value="SUPPORT_EMPLOYEE">Support Employee</option>
                <option value="OTHER">Other</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Group / Team</label>
              <input
                value={form.recipientGroup}
                onChange={(e) => setForm((f) => ({ ...f, recipientGroup: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Email (optional)</label>
            <input
              type="email"
              value={form.email}
              onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button type="button" onClick={() => setAddOpen(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Save Contact
            </button>
          </div>
        </form>
      </Modal>

      {/* CSV Import Modal */}
      <Modal open={csvOpen} onClose={() => setCsvOpen(false)} title="Import Contacts via CSV">
        <form onSubmit={handleCsvImport} className="space-y-4">
          <p className="text-xs text-slate-500">
            Paste CSV with headers: <code>full_name,phone_number,email,recipient_type,recipient_group</code>
          </p>
          <textarea
            rows={8}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
            className="w-full p-3 rounded-lg border border-slate-300 font-mono text-xs"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCsvOpen(false)} className="px-4 py-2 text-sm text-slate-600">
              Cancel
            </button>
            <button type="submit" className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold">
              Import CSV
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
