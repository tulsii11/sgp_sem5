export const NOTIFICATION_TYPE_BADGES = {
  interview_scheduled: { label: 'Interview', style: 'bg-emerald-100 text-emerald-800' },
  application_status: { label: 'Application', style: 'bg-blue-100 text-blue-800' },
  placement_report: { label: 'Placement', style: 'bg-purple-100 text-purple-800' },
  urgent_alert: { label: 'Urgent Alert', style: 'bg-rose-100 text-rose-800' },
  drive_alert: { label: 'Drive Alert', style: 'bg-cyan-100 text-cyan-800' },
  announcement: { label: 'Announcement', style: 'bg-amber-100 text-amber-800' },
  company_approval: { label: 'Company Status', style: 'bg-indigo-100 text-indigo-800' }
};

export const getNotificationBadge = (type) =>
  NOTIFICATION_TYPE_BADGES[type] || {
    label: String(type || 'Notification').replace(/_/g, ' '),
    style: 'bg-slate-100 text-slate-700'
  };

export const formatNotificationTime = (iso) => {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString();
  } catch {
    return String(iso);
  }
};

export const getEmailDeliveryBadge = (notif) => {
  if (notif?.email_status === 'sent') {
    return { label: 'Email Sent', style: 'bg-emerald-50 text-emerald-700 border-emerald-200' };
  }
  if (notif?.email_status === 'failed') {
    return { label: 'Email Failed', style: 'bg-rose-50 text-rose-700 border-rose-200' };
  }
  return { label: 'In-App', style: 'bg-slate-100 text-slate-600 border-slate-200' };
};
