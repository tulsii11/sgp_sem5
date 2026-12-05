import { Calendar, Clock, ExternalLink, Info, MapPin } from 'lucide-react';
import { formatNotificationTime } from './notificationMeta';

export const NotificationDetailsCard = ({ notification, compact = false }) => {
  const d = notification?.details;
  if (!d) return null;

  const boxClass = `${compact ? 'p-2.5 text-[11px]' : 'p-4 text-xs'} rounded-2xl bg-[#F5F8FC] border border-[#EAF2FB]`;

  if (d.kind === 'interview') {
    return (
      <div className={`${boxClass} space-y-1.5`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-extrabold text-[#0B2A52]">
            {d.company_name ? `${d.company_name} • ` : ''}
            {d.job_title || 'Campus Interview'}
          </span>
          {d.status && (
            <span className="px-2 py-0.5 rounded-full bg-white border border-[#EAF2FB] text-[10px] font-bold uppercase text-[#0B2A52]">
              {d.status}
            </span>
          )}
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-slate-600 font-semibold">
          <span className="inline-flex items-center gap-1">
            <Calendar className="w-3.5 h-3.5 text-[#18B7C9]" />
            <span>{d.round_name} ({d.interview_mode})</span>
          </span>
          {d.scheduled_at && (
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#18B7C9]" />
              <span>{formatNotificationTime(d.scheduled_at)}</span>
            </span>
          )}
        </div>
        {d.meeting_link && (
          <div className="pt-1">
            <a
              href={d.meeting_link}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1 text-[#0B2A52] font-extrabold underline hover:text-[#18B7C9] break-all"
            >
              <ExternalLink className="w-3.5 h-3.5 text-[#18B7C9] shrink-0" />
              <span>Join Meeting: {d.meeting_link}</span>
            </a>
          </div>
        )}
        {d.venue && (
          <div className="flex items-start gap-1 text-slate-600 font-semibold">
            <MapPin className="w-3.5 h-3.5 text-[#18B7C9] shrink-0 mt-0.5" />
            <span>Venue: {d.venue}</span>
          </div>
        )}
        {d.instructions && (
          <div className="flex items-start gap-1 text-slate-600">
            <Info className="w-3.5 h-3.5 text-[#18B7C9] shrink-0 mt-0.5" />
            <span className="whitespace-pre-line">Instructions: {d.instructions}</span>
          </div>
        )}
      </div>
    );
  }

  if (d.kind === 'application') {
    return (
      <div className={`${boxClass} space-y-1`}>
        <div className="font-extrabold text-[#0B2A52]">
          {d.company_name ? `${d.company_name} • ` : ''}
          {d.job_title || 'Application Update'}
        </div>
        <div className="text-slate-600 font-semibold">
          Current Status: <span className="text-[#18B7C9] font-extrabold">{d.status}</span>
          {d.location ? ` • ${d.location}` : ''}
        </div>
      </div>
    );
  }

  if (d.kind === 'placement_report') {
    return (
      <div className={`${boxClass} space-y-1`}>
        <div className="font-extrabold text-[#0B2A52]">
          {d.company_name ? `${d.company_name} • ` : ''}
          {d.job_title}
        </div>
        <div className="text-slate-600 font-semibold">
          Type: {d.placement_type}
          {d.salary_amount ? ` • Package: ${d.salary_amount} LPA` : ''} • Status:{' '}
          <span className="uppercase font-extrabold text-[#18B7C9]">{d.status}</span>
        </div>
        {d.review_notes && <div className="text-slate-500">Notes: {d.review_notes}</div>}
      </div>
    );
  }

  return null;
};

export default NotificationDetailsCard;
