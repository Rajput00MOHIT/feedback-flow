import React, { useEffect, useState } from 'react';
import { Plus, Trash2, Eye } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { LoadingSpinner, Modal, StatusBadge, useToast } from '../components/UI';

const QUESTION_TYPES = [
  { value: 'RATING_1_5', label: 'Rating Scale (1–5)' },
  { value: 'YES_NO', label: 'Yes / No' },
  { value: 'SINGLE_CHOICE', label: 'Single Choice' },
  { value: 'MULTIPLE_CHOICE', label: 'Multiple Choice' },
  { value: 'SHORT_TEXT', label: 'Short Text' },
  { value: 'LONG_TEXT', label: 'Long Text' },
];

export function SurveysPage() {
  const { toast } = useToast();
  const [surveys, setSurveys] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [builderOpen, setBuilderOpen] = useState(false);
  const [step, setStep] = useState(1);

  const [form, setForm] = useState({
    id: '',
    name: '',
    description: '',
    internalRef: '',
    category: 'Customer Support',
    introMessage: 'Hi {{first_name}}, we would appreciate your feedback on your recent support experience.',
    thankYouMessage: 'Thank you for your feedback! Your response has been recorded.',
    status: 'PUBLISHED',
    isActive: true,
    questions: [
      {
        orderIndex: 0,
        type: 'RATING_1_5',
        prompt: 'How satisfied were you with our support team?',
        options: [] as string[],
        isRequired: true,
      },
      {
        orderIndex: 1,
        type: 'SHORT_TEXT',
        prompt: 'What could we improve?',
        options: [] as string[],
        isRequired: false,
      },
    ],
  });

  const loadSurveys = async () => {
    setLoading(true);
    try {
      const res = await apiRequest<{ surveys: any[] }>('/surveys');
      setSurveys(res.surveys);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadSurveys();
  }, []);

  const addQuestion = () => {
    setForm((f) => ({
      ...f,
      questions: [
        ...f.questions,
        {
          orderIndex: f.questions.length,
          type: 'RATING_1_5',
          prompt: '',
          options: [],
          isRequired: true,
        },
      ],
    }));
  };

  const updateQuestion = (idx: number, patch: any) => {
    setForm((f) => ({
      ...f,
      questions: f.questions.map((q, i) => (i === idx ? { ...q, ...patch } : q)),
    }));
  };

  const removeQuestion = (idx: number) => {
    setForm((f) => ({
      ...f,
      questions: f.questions
        .filter((_, i) => i !== idx)
        .map((q, i) => ({ ...q, orderIndex: i })),
    }));
  };

  const saveSurvey = async (status: 'DRAFT' | 'PUBLISHED') => {
    try {
      const payload = { ...form, status };
      if (form.id) {
        await apiRequest(`/surveys/${form.id}`, { method: 'PUT', body: JSON.stringify(payload) });
      } else {
        await apiRequest('/surveys', { method: 'POST', body: JSON.stringify(payload) });
      }
      toast(`Survey ${status === 'PUBLISHED' ? 'published' : 'saved as draft'}`, 'success');
      setBuilderOpen(false);
      loadSurveys();
    } catch (err: any) {
      toast(err.message, 'error');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-semibold text-[#0A0B0D]">Surveys</h1>
          <p className="text-sm text-[#5B616E] mt-1">
            Create multi-step SMS surveys completed via direct SMS replies.
          </p>
        </div>
        <button
          onClick={() => {
            setStep(1);
            setForm({
              id: '',
              name: '',
              description: '',
              internalRef: '',
              category: 'Customer Support',
              introMessage: 'Hi {{first_name}}, please share your quick feedback:',
              thankYouMessage: 'Thank you for your feedback! Your response has been recorded.',
              status: 'PUBLISHED',
              isActive: true,
              questions: [
                {
                  orderIndex: 0,
                  type: 'RATING_1_5',
                  prompt: 'How satisfied were you with our support team?',
                  options: [],
                  isRequired: true,
                },
              ],
            });
            setBuilderOpen(true);
          }}
          className="inline-flex items-center gap-1.5 px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
        >
          <Plus className="w-4 h-4" /> New Survey
        </button>
      </div>

      {loading ? (
        <LoadingSpinner />
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {surveys.length === 0 ? (
            <div className="col-span-full bg-white rounded-xl border border-dashed border-slate-300 p-10 text-center text-sm text-slate-500">
              No surveys created yet. Click "New Survey" to build your first SMS survey.
            </div>
          ) : (
            surveys.map((s) => (
              <div key={s.id} className="bg-[#EEF0F3] rounded-3xl p-6 flex flex-col justify-between">
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-semibold text-slate-900">{s.name}</h3>
                    <StatusBadge status={s.status} />
                  </div>
                  <p className="text-xs text-slate-500 mt-1">{s.description || s.category}</p>
                  <div className="mt-3 text-xs text-slate-600">
                    {s.questions?.length || 0} question(s) &middot; {s._count?.surveyResponses || 0} response(s)
                  </div>
                </div>
                <div className="mt-4 pt-3 border-t border-slate-100 flex justify-between items-center">
                  <span className="text-[11px] text-slate-400">{s.internalRef || 'No Ref'}</span>
                  <button
                    onClick={() => {
                      setStep(1);
                      setForm({
                        id: s.id,
                        name: s.name,
                        description: s.description || '',
                        internalRef: s.internalRef || '',
                        category: s.category,
                        introMessage: s.introMessage || '',
                        thankYouMessage: s.thankYouMessage,
                        status: s.status,
                        isActive: s.isActive,
                        questions: (s.questions || []).map((q: any) => ({
                          orderIndex: q.orderIndex,
                          type: q.type,
                          prompt: q.prompt,
                          options: q.optionsJson ? JSON.parse(q.optionsJson) : [],
                          isRequired: q.isRequired,
                        })),
                      });
                      setBuilderOpen(true);
                    }}
                    className="text-xs font-semibold text-[#0052FF] hover:underline"
                  >
                    Edit / Preview
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* 5-Step Survey Builder Modal */}
      <Modal
        open={builderOpen}
        onClose={() => setBuilderOpen(false)}
        title="Survey Builder"
        maxWidth="max-w-2xl"
      >
        <div className="space-y-5">
          {/* Stepper */}
          <div className="flex items-center gap-2 text-xs font-medium border-b border-slate-200 pb-3">
            {[
              { n: 1, label: '1. Basic Info' },
              { n: 2, label: '2. Questions' },
              { n: 3, label: '3. Config' },
              { n: 4, label: '4. SMS Preview' },
              { n: 5, label: '5. Publish' },
            ].map((st) => (
              <button
                key={st.n}
                onClick={() => setStep(st.n)}
                className={`px-3.5 py-1.5 rounded-full ${
                  step === st.n ? 'bg-[#0052FF] text-white' : 'bg-[#EEF0F3] text-[#5B616E]'
                }`}
              >
                {st.label}
              </button>
            ))}
          </div>

          {step === 1 && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Survey Name</label>
                <input
                  value={form.name}
                  onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  placeholder="e.g. Post-Ticket Support Satisfaction"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Description</label>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Internal Reference</label>
                  <input
                    value={form.internalRef}
                    onChange={(e) => setForm((f) => ({ ...f, internalRef: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Category</label>
                  <input
                    value={form.category}
                    onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              {form.questions.map((q, idx) => (
                <div key={idx} className="p-4 rounded-lg border border-slate-200 bg-slate-50 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-slate-700">Question {idx + 1}</span>
                    {form.questions.length > 1 && (
                      <button
                        onClick={() => removeQuestion(idx)}
                        className="text-rose-600 hover:text-rose-800"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                  <select
                    value={q.type}
                    onChange={(e) => updateQuestion(idx, { type: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    {QUESTION_TYPES.map((qt) => (
                      <option key={qt.value} value={qt.value}>{qt.label}</option>
                    ))}
                  </select>
                  <input
                    value={q.prompt}
                    onChange={(e) => updateQuestion(idx, { prompt: e.target.value })}
                    placeholder="Enter question text..."
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
                  {['SINGLE_CHOICE', 'MULTIPLE_CHOICE'].includes(q.type) && (
                    <input
                      value={(q.options || []).join(', ')}
                      onChange={(e) =>
                        updateQuestion(idx, {
                          options: e.target.value.split(',').map((s) => s.trim()).filter(Boolean),
                        })
                      }
                      placeholder="Comma-separated options (e.g. Fast, Helpful, Courteous)"
                      className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                    />
                  )}
                </div>
              ))}
              <button
                type="button"
                onClick={addQuestion}
                className="text-xs font-medium text-indigo-600 hover:underline"
              >
                + Add Question
              </button>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">SMS Introduction</label>
                <textarea
                  rows={2}
                  value={form.introMessage}
                  onChange={(e) => setForm((f) => ({ ...f, introMessage: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Thank-You SMS Message</label>
                <textarea
                  rows={2}
                  value={form.thankYouMessage}
                  onChange={(e) => setForm((f) => ({ ...f, thankYouMessage: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="bg-slate-900 text-slate-100 rounded-xl p-4 space-y-3 text-xs font-mono">
              <div className="flex items-center gap-1.5 text-slate-400">
                <Eye className="w-3.5 h-3.5" /> Direct SMS Reply Conversation Preview
              </div>
              <div className="bg-slate-800 rounded-lg p-3 whitespace-pre-wrap">
                {form.introMessage.replace('{{first_name}}', 'Clara')}
                {'\n\n'}
                {form.questions[0]?.prompt || '(Question 1)'}
                {'\n'}
                {form.questions[0]?.type === 'RATING_1_5'
                  ? 'Reply with a number from 1 (Poor) to 5 (Excellent).'
                  : form.questions[0]?.type === 'YES_NO'
                    ? 'Reply YES or NO.'
                    : 'Reply with your feedback.'}
                {'\n(Reply STOP to opt out)'}
              </div>
              <div className="text-right text-indigo-300">Recipient replies: "5"</div>
              <div className="bg-slate-800 rounded-lg p-3">{form.thankYouMessage}</div>
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3 text-sm text-slate-700">
              <p>
                Ready to save <strong>{form.name || 'Untitled Survey'}</strong> with{' '}
                <strong>{form.questions.length}</strong> question(s)?
              </p>
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => saveSurvey('DRAFT')}
                  className="px-5 h-11 rounded-full bg-[#EEF0F3] text-[#0A0B0D] text-sm font-semibold"
                >
                  Save as Draft
                </button>
                <button
                  onClick={() => saveSurvey('PUBLISHED')}
                  className="px-6 h-11 rounded-full bg-[#0052FF] hover:bg-[#0048E0] text-white text-sm font-semibold"
                >
                  Save &amp; Publish
                </button>
              </div>
            </div>
          )}

          <div className="flex justify-between pt-3 border-t border-slate-200">
            <button
              disabled={step === 1}
              onClick={() => setStep((s) => Math.max(1, s - 1))}
              className="px-3 py-1.5 text-xs font-medium text-slate-600 disabled:opacity-40"
            >
              Previous
            </button>
            {step < 5 && (
              <button
                onClick={() => setStep((s) => Math.min(5, s + 1))}
                className="px-5 h-9 rounded-full bg-[#0A0B0D] text-white text-xs font-semibold"
              >
                Next
              </button>
            )}
          </div>
        </div>
      </Modal>
    </div>
  );
}
