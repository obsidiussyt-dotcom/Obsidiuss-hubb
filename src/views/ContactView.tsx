import React, { useState, useEffect } from 'react';
import {
  Mail,
  Send,
  MessageSquare,
  CheckCircle2,
  ExternalLink,
  BookOpen,
} from 'lucide-react';
import { useData } from '../context/DataContext';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { NavigateOptions } from '../App';

interface ContactViewProps {
  onNavigate?: (tab: string, options?: NavigateOptions) => void;
  onOpenRules?: () => void;
}

export const ContactView: React.FC<ContactViewProps> = ({ onOpenRules }) => {
  const { submitFeedback } = useData();
  const { user, displayName: authName, email: authEmail } = useAuth();
  const { showToast } = useToast();

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  useEffect(() => {
    if (user) {
      setName((prev) => (prev ? prev : authName !== 'Guest' ? authName : ''));
      setEmail((prev) => (prev ? prev : authEmail || ''));
    }
  }, [user, authName, authEmail]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim() || !email.trim() || !subject.trim() || !message.trim()) {
      showToast('Please complete all fields.', 'error');
      return;
    }

    setSubmitting(true);
    try {
      await submitFeedback({
        name: name.trim(),
        email: email.trim(),
        subject: subject.trim(),
        message: message.trim(),
      });
      setSubmitted(true);
      showToast('Message sent to Obsidiuss.', 'success');
      setName('');
      setEmail('');
      setSubject('');
      setMessage('');
    } catch {
      showToast('Could not send message. Try again or reach out on Discord.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14 space-y-10">
      <div className="border-b border-slate-200 pb-4">
        <h1 className="font-display text-3xl font-bold text-zinc-950 tracking-tight">
          Contact
        </h1>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 sm:gap-8">
        <div className="lg:col-span-3 rounded-lg border border-slate-200 bg-white p-6 sm:p-8">
          {submitted ? (
            <div className="py-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 flex items-center justify-center mx-auto">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="font-display text-lg font-bold text-zinc-950">Message Sent</h3>
              <p className="text-sm text-slate-600 max-w-sm mx-auto">
                Your message has been delivered to Obsidiuss.
              </p>
              <button
                type="button"
                onClick={() => setSubmitted(false)}
                className="min-h-[40px] px-4 py-2 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors"
              >
                Send Another Message
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Your Name
                  </label>
                  <input
                    type="text"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Name"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-700"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1.5">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    required
                    className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-700"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Subject
                </label>
                <input
                  type="text"
                  value={subject}
                  onChange={(e) => setSubject(e.target.value)}
                  placeholder="Subject"
                  required
                  className="w-full min-h-[40px] px-3.5 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 placeholder-slate-400 text-sm focus:outline-none focus:border-blue-700"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Message
                </label>
                <textarea
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={5}
                  placeholder="Describe your inquiry"
                  required
                  className="w-full px-3.5 py-2 rounded-md bg-white border border-slate-300 text-zinc-950 text-sm placeholder-slate-400 focus:outline-none focus:border-blue-700 resize-none"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[42px] inline-flex items-center justify-center gap-2 py-2.5 rounded-md bg-zinc-950 hover:bg-blue-700 text-white text-xs font-semibold transition-colors disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{submitting ? 'Sending...' : 'Send Message'}</span>
              </button>
            </form>
          )}
        </div>

        <div className="lg:col-span-2 space-y-4">
          <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-3">
            <div className="flex items-center gap-2 text-zinc-950">
              <MessageSquare className="w-4 h-4 text-blue-700" />
              <h3 className="text-sm font-bold">Discord Community</h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              Community server for discussions and support.
            </p>
            <a
              href="https://discord.com/invite/aAgf7bnCNd"
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-blue-700 hover:bg-blue-800 text-white text-xs font-semibold transition-colors"
            >
              <span>Join Discord</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="p-6 rounded-lg border border-slate-200 bg-white space-y-3 text-xs text-slate-600">
            <h4 className="font-bold text-zinc-950 text-sm">Direct Contact</h4>
            <p className="flex items-center gap-2 text-zinc-900 font-medium">
              <Mail className="w-4 h-4 text-blue-700 shrink-0" />
              <span>Obsidiuss</span>
            </p>
            {onOpenRules && (
              <button
                type="button"
                onClick={onOpenRules}
                className="min-h-[38px] w-full inline-flex items-center gap-2 px-3 py-2 rounded-md bg-slate-50 hover:bg-slate-100 border border-slate-200 text-zinc-900 font-semibold transition-colors text-left"
              >
                <BookOpen className="w-3.5 h-3.5 text-blue-700" />
                <span>Community Rules</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
