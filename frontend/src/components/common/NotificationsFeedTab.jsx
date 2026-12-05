import { useMemo, useState } from 'react';
import { motion } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  Mail,
  RefreshCw,
  Search,
  Trash2
} from 'lucide-react';
import {
  deleteMyNotification,
  markAllNotificationsRead,
  markNotificationRead
} from '../../lib/api';
import {
  formatNotificationTime,
  getEmailDeliveryBadge,
  getNotificationBadge
} from './notificationMeta';
import NotificationDetailsCard from './NotificationDetailsCard';

const ANNOUNCEMENT_TYPES = new Set(['announcement', 'drive_alert', 'urgent_alert']);

export const NotificationsFeedTab = ({ notifications = [], onRefresh }) => {
  const [filterMode, setFilterMode] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const [busy, setBusy] = useState(false);

  const unreadCount = useMemo(
    () => notifications.filter((n) => !n.is_read).length,
    [notifications]
  );

  const filtered = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return notifications.filter((n) => {
      if (filterMode === 'unread' && n.is_read) return false;
      if (filterMode === 'announcements' && !ANNOUNCEMENT_TYPES.has(n.notification_type)) return false;
      if (filterMode === 'recruitment' && ANNOUNCEMENT_TYPES.has(n.notification_type)) return false;
      if (!term) return true;
      return (
        (n.title || '').toLowerCase().includes(term) ||
        (n.message || '').toLowerCase().includes(term) ||
        (n.details?.company_name || '').toLowerCase().includes(term) ||
        (n.details?.job_title || '').toLowerCase().includes(term)
      );
    });
  }, [notifications, filterMode, searchTerm]);

  const handleMarkRead = async (id) => {
    setBusy(true);
    try {
      await markNotificationRead(id);
      if (onRefresh) await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleMarkAll = async () => {
    setBusy(true);
    try {
      await markAllNotificationsRead();
      if (onRefresh) await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  const handleDelete = async (id) => {
    setBusy(true);
    try {
      await deleteMyNotification(id);
      if (onRefresh) await onRefresh();
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} className="space-y-6">
      <div className="bg-white rounded-3xl p-6 sm:p-8 border border-[#EAF2FB] shadow-xs flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="px-2.5 py-0.5 rounded-full bg-[#18B7C9]/15 text-[#0B2A52] text-[10px] font-extrabold uppercase tracking-wider">
              Live Feed • public.notifications
            </span>
            <span className="text-xs font-semibold text-slate-400">
              {unreadCount} unread of {notifications.length}
            </span>
          </div>
          <h2 className="text-xl sm:text-2xl font-extrabold text-[#0B2A52]">
            Notifications &amp; Campus Announcements
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Track TPO broadcast alerts, interview schedules, application updates, and placement verification notices.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {unreadCount > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={handleMarkAll}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] disabled:opacity-50 cursor-pointer"
            >
              <CheckCheck className="w-4 h-4 text-[#18B7C9]" />
              <span>Mark All Read</span>
            </button>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-[#F5F8FC] border border-[#EAF2FB] text-[#0B2A52] text-xs font-bold rounded-xl hover:bg-[#EAF2FB] cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#18B7C9] ${busy ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="bg-white rounded-2xl p-4 border border-[#EAF2FB] shadow-xs flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
        <div className="flex flex-wrap gap-2">
          {[
            { id: 'all', label: `All (${notifications.length})` },
            { id: 'unread', label: `Unread (${unreadCount})` },
            { id: 'announcements', label: 'Announcements & Alerts' },
            { id: 'recruitment', label: 'Interviews & Applications' }
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFilterMode(tab.id)}
              className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                filterMode === tab.id
                  ? 'bg-[#18B7C9] text-white shadow-xs'
                  : 'bg-[#F5F8FC] text-[#0B2A52] border border-[#EAF2FB] hover:bg-[#EAF2FB]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[240px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Search notifications or announcements..."
            className="w-full pl-9 pr-3 py-2 bg-[#F5F8FC] border border-[#EAF2FB] rounded-xl text-xs font-semibold text-[#0B2A52]"
          />
        </div>
      </div>

      {/* Feed List */}
      {filtered.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-[#EAF2FB] shadow-xs text-center flex flex-col items-center">
          <div className="w-14 h-14 rounded-2xl bg-[#F5F8FC] text-[#18B7C9] flex items-center justify-center mb-3">
            <Bell className="w-7 h-7" />
          </div>
          <h3 className="text-base font-extrabold text-[#0B2A52]">No notifications found</h3>
          <p className="text-xs text-slate-400 mt-1">
            {filterMode === 'unread'
              ? 'All notifications are marked as read.'
              : 'New announcements, interview schedules, and status updates will appear here.'}
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((n) => {
            const typeBadge = getNotificationBadge(n.notification_type);
            const emailBadge = getEmailDeliveryBadge(n);
            return (
              <div
                key={n.id}
                className={`rounded-3xl p-5 sm:p-6 border shadow-xs space-y-3 transition-all ${
                  n.is_read
                    ? 'bg-white border-[#EAF2FB]'
                    : 'bg-[#F5F8FC] border-[#18B7C9]/50'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    {!n.is_read && <span className="w-2.5 h-2.5 rounded-full bg-[#18B7C9]" />}
                    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${typeBadge.style}`}>
                      {typeBadge.label}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${emailBadge.style}`}>
                      <Mail className="w-3 h-3" />
                      <span>{emailBadge.label}</span>
                    </span>
                    <span className="text-[11px] text-slate-400 font-semibold">
                      {formatNotificationTime(n.created_at)}
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    {!n.is_read && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleMarkRead(n.id)}
                        className="px-3 py-1 bg-white border border-[#EAF2FB] text-[#0B2A52] text-[11px] font-bold rounded-lg hover:bg-[#EAF2FB] cursor-pointer"
                      >
                        Mark Read
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleDelete(n.id)}
                      className="p-1.5 text-slate-400 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                      title="Delete notification"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                <div>
                  <h3 className="text-sm sm:text-base font-extrabold text-[#0B2A52]">{n.title}</h3>
                  <p className="text-xs text-slate-700 mt-1.5 leading-relaxed whitespace-pre-line break-words">
                    {n.message}
                  </p>
                </div>

                <NotificationDetailsCard notification={n} compact={false} />

                {n.email_error && (
                  <p className="text-[11px] text-rose-600 font-semibold">
                    Email delivery note: {n.email_error}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}
    </motion.div>
  );
};

export default NotificationsFeedTab;
