import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Bell,
  CheckCheck,
  Mail,
  RefreshCw,
  Sparkles,
  X
} from 'lucide-react';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../../lib/api';
import {
  formatNotificationTime,
  getEmailDeliveryBadge,
  getNotificationBadge
} from './notificationMeta';
import NotificationDetailsCard from './NotificationDetailsCard';

export const NotificationsCenter = ({
  accessToken,
  notifications: externalNotifications,
  onNotificationsSync,
  onOpenFeedTab
}) => {
  const [internalNotifications, setInternalNotifications] = useState([]);
  const notifications = externalNotifications ?? internalNotifications;

  const setNotifications = useCallback(
    (updater) => {
      if (onNotificationsSync) {
        onNotificationsSync(updater);
      } else {
        setInternalNotifications(updater);
      }
    },
    [onNotificationsSync]
  );

  const [showDropdown, setShowDropdown] = useState(false);
  const [selectedNotif, setSelectedNotif] = useState(null);
  const [loading, setLoading] = useState(false);
  const [dismissedIds, setDismissedIds] = useState(() => new Set());
  const dropdownRef = useRef(null);

  const loadNotifications = useCallback(async () => {
    if (!accessToken) {
      setNotifications([]);
      return;
    }
    setLoading(true);
    try {
      const res = await getMyNotifications();
      const rows = Array.isArray(res?.notifications) ? res.notifications : [];
      setNotifications(rows);
    } catch {
      // Best-effort polling; avoid interrupting UI
    } finally {
      setLoading(false);
    }
  }, [accessToken, setNotifications]);

  // Initial fetch + 15-second live polling + window focus sync
  useEffect(() => {
    if (!accessToken) return undefined;
    loadNotifications();

    const intervalId = setInterval(loadNotifications, 15000);
    const handleFocus = () => loadNotifications();
    window.addEventListener('focus', handleFocus);

    return () => {
      clearInterval(intervalId);
      window.removeEventListener('focus', handleFocus);
    };
  }, [accessToken, loadNotifications]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!showDropdown) return undefined;
    const handleOutside = (e) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setShowDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [showDropdown]);

  const unreadList = useMemo(
    () => notifications.filter((n) => !n.is_read),
    [notifications]
  );

  const popupQueue = useMemo(
    () => unreadList.filter((n) => !dismissedIds.has(n.id)),
    [unreadList, dismissedIds]
  );

  const activePopup = popupQueue[0] || null;

  const handleMarkRead = async (notifId) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === notifId ? { ...n, is_read: true, read_at: new Date().toISOString() } : n))
    );
    try {
      await markNotificationRead(notifId);
    } catch {
      await loadNotifications();
    }
  };

  const handleMarkAllRead = async () => {
    setNotifications((prev) =>
      prev.map((n) => ({ ...n, is_read: true, read_at: n.read_at || new Date().toISOString() }))
    );
    try {
      await markAllNotificationsRead();
    } catch {
      await loadNotifications();
    }
  };

  const handleOpenDetails = async (notif) => {
    setSelectedNotif(notif);
    setShowDropdown(false);
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(notif.id);
      return next;
    });
    if (!notif.is_read) {
      await handleMarkRead(notif.id);
    }
  };

  const handleDismissPopup = (notifId) => {
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(notifId);
      return next;
    });
  };

  return (
    <>
      {/* TOP BAR BELL & DROPDOWN */}
      <div className="relative" ref={dropdownRef}>
        <button
          type="button"
          onClick={() => setShowDropdown((prev) => !prev)}
          className="p-2.5 rounded-xl bg-white border border-[#EAF2FB] text-[#0B2A52] hover:bg-[#EAF2FB] transition-colors relative cursor-pointer shadow-xs"
          title="Notifications"
          aria-label="Notifications"
        >
          <Bell className="w-5 h-5" />
          {unreadList.length > 0 && (
            <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 rounded-full bg-[#18B7C9] text-white text-[10px] font-extrabold flex items-center justify-center shadow-sm border-2 border-white">
              {unreadList.length > 9 ? '9+' : unreadList.length}
            </span>
          )}
        </button>

        {showDropdown && (
          <div className="absolute right-0 mt-2 w-96 max-w-[calc(100vw-2rem)] bg-white rounded-3xl border border-[#EAF2FB] shadow-2xl p-4 z-50 space-y-3">
            <div className="flex items-center justify-between pb-2.5 border-b border-[#EAF2FB]">
              <div>
                <span className="text-xs font-extrabold text-[#0B2A52] block">
                  Notifications ({notifications.length})
                </span>
                <span className="text-[10px] font-semibold text-slate-400">
                  {unreadList.length} unread
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                {unreadList.length > 0 && (
                  <button
                    type="button"
                    onClick={handleMarkAllRead}
                    className="inline-flex items-center gap-1 text-[11px] font-bold text-[#0B2A52] hover:text-[#18B7C9] cursor-pointer"
                  >
                    <CheckCheck className="w-3.5 h-3.5 text-[#18B7C9]" />
                    <span>Mark all read</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={loadNotifications}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[#18B7C9] hover:underline cursor-pointer"
                >
                  <RefreshCw className={`w-3 h-3 ${loading ? 'animate-spin' : ''}`} />
                  <span>Refresh</span>
                </button>
              </div>
            </div>

            {notifications.length === 0 ? (
              <p className="text-xs text-slate-400 py-6 text-center">No notifications yet.</p>
            ) : (
              <div className="max-h-[24rem] overflow-y-auto space-y-2.5 pr-1">
                {notifications.map((n) => {
                  const badge = getNotificationBadge(n.notification_type);
                  return (
                    <div
                      key={n.id}
                      onClick={() => handleOpenDetails(n)}
                      className={`p-3 rounded-2xl border text-xs cursor-pointer transition-all hover:shadow-xs space-y-1.5 ${
                        n.is_read
                          ? 'bg-slate-50/80 border-slate-100 text-slate-600'
                          : 'bg-[#F5F8FC] border-[#18B7C9]/40 text-[#0B2A52]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {!n.is_read && <span className="w-2 h-2 rounded-full bg-[#18B7C9] shrink-0" />}
                          <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${badge.style}`}>
                            {badge.label}
                          </span>
                        </div>
                        <span className="text-[10px] text-slate-400 font-medium shrink-0">
                          {formatNotificationTime(n.created_at)}
                        </span>
                      </div>

                      <div className="font-extrabold text-[#0B2A52]">{n.title}</div>
                      <div className="text-[11px] leading-relaxed whitespace-pre-line break-words">
                        {n.message}
                      </div>

                      <NotificationDetailsCard notification={n} compact={true} />

                      <div className="pt-1 flex items-center justify-between text-[10px] font-bold text-[#18B7C9]">
                        <span>Click for full details &rarr;</span>
                        {!n.is_read && <span className="uppercase">Unread</span>}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {onOpenFeedTab && (
              <button
                type="button"
                onClick={() => {
                  setShowDropdown(false);
                  onOpenFeedTab();
                }}
                className="w-full py-2 rounded-xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs font-extrabold text-[#0B2A52] hover:bg-[#EAF2FB] transition-colors cursor-pointer"
              >
                Open Full Notifications &amp; Announcements &rarr;
              </button>
            )}
          </div>
        )}
      </div>

      {/* ON-SCREEN POPUP ALERT BOX FOR NEW UNREAD NOTIFICATIONS */}
      <AnimatePresence>
        {activePopup && !selectedNotif && (
          <motion.div
            key={activePopup.id}
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 16, scale: 0.96 }}
            className="fixed bottom-5 right-5 z-50 w-[26rem] max-w-[calc(100vw-2rem)] bg-white rounded-3xl border-2 border-[#18B7C9] shadow-2xl p-5 space-y-3"
            role="dialog"
            aria-live="polite"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#0B2A52] text-white text-[10px] font-extrabold uppercase tracking-wider">
                  <Sparkles className="w-3 h-3 text-[#18B7C9]" />
                  <span>New Notification</span>
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${getNotificationBadge(activePopup.notification_type).style}`}>
                  {getNotificationBadge(activePopup.notification_type).label}
                </span>
                {popupQueue.length > 1 && (
                  <span className="text-[10px] font-bold text-slate-400">
                    1 of {popupQueue.length}
                  </span>
                )}
              </div>

              <button
                type="button"
                onClick={() => handleDismissPopup(activePopup.id)}
                className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
                title="Dismiss popup"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div>
              <h4 className="text-sm font-extrabold text-[#0B2A52]">{activePopup.title}</h4>
              <p className="text-[10px] text-slate-400 font-semibold mt-0.5">
                {formatNotificationTime(activePopup.created_at)}
              </p>
              <p className="text-xs text-slate-700 mt-2 leading-relaxed whitespace-pre-line break-words">
                {activePopup.message}
              </p>
            </div>

            <NotificationDetailsCard notification={activePopup} compact={true} />

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleOpenDetails(activePopup)}
                className="flex-1 py-2 px-3 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] transition-colors cursor-pointer"
              >
                View Full Details
              </button>
              <button
                type="button"
                onClick={() => handleMarkRead(activePopup.id)}
                className="flex-1 py-2 px-3 bg-[#18B7C9] text-white text-xs font-extrabold rounded-xl hover:bg-[#159FB0] transition-colors cursor-pointer"
              >
                {popupQueue.length > 1 ? 'Mark Read & Next' : 'Got it'}
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* FULL NOTIFICATION DETAIL MODAL */}
      {selectedNotif && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <motion.div
            initial={{ scale: 0.95, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            className="bg-white rounded-3xl max-w-lg w-full p-6 shadow-2xl border border-slate-100 max-h-[90vh] overflow-y-auto space-y-4"
          >
            <div className="flex items-start justify-between gap-3 pb-3 border-b border-[#EAF2FB]">
              <div>
                <div className="flex items-center gap-2 flex-wrap mb-1">
                  <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold capitalize ${getNotificationBadge(selectedNotif.notification_type).style}`}>
                    {getNotificationBadge(selectedNotif.notification_type).label}
                  </span>
                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold border inline-flex items-center gap-1 ${getEmailDeliveryBadge(selectedNotif).style}`}>
                    <Mail className="w-3 h-3" />
                    <span>{getEmailDeliveryBadge(selectedNotif).label}</span>
                  </span>
                  <span className="text-[11px] text-slate-400 font-semibold">
                    {formatNotificationTime(selectedNotif.created_at)}
                  </span>
                </div>
                <h3 className="text-base font-extrabold text-[#0B2A52]">{selectedNotif.title}</h3>
              </div>
              <button
                type="button"
                onClick={() => setSelectedNotif(null)}
                className="p-1.5 rounded-xl text-slate-400 hover:text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-4 rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB] text-xs text-slate-700 leading-relaxed whitespace-pre-line break-words">
              {selectedNotif.message}
            </div>

            <NotificationDetailsCard notification={selectedNotif} compact={false} />

            <div className="flex justify-end gap-2 pt-2 border-t border-[#EAF2FB]">
              <button
                type="button"
                onClick={() => setSelectedNotif(null)}
                className="px-5 py-2 bg-[#0B2A52] text-white text-xs font-bold rounded-xl hover:bg-[#071D3A] cursor-pointer"
              >
                Close
              </button>
            </div>
          </motion.div>
        </div>
      )}
    </>
  );
};

export default NotificationsCenter;
